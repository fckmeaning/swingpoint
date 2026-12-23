"""Optimize SwingPoint 3D models and textures for fast first-load (A2).

What this does (reproducibly, with zero visible quality loss):
1. Hero GLBs (public/models/*_{male,female}.glb):
   - Extracts the 8 shared animations into public/models/clips_male.glb and clips_female.glb
     (identical across the 4 roles per gender, removing 6 redundant copies).
   - Strips unused TEXCOORD_* attributes (actors.js discards UVs and uses vertex colors).
   - Promotes COLOR_1 (baked AO + paint) to COLOR_0 and packs COLOR_0 as normalized UBYTE VEC4.
   - Packs JOINTS_0 as UBYTE VEC4 (65 bones < 256) and WEIGHTS_0 as normalized UBYTE VEC4 (sum = 255).
   - Packs NORMAL as normalized BYTE VEC3 via KHR_mesh_quantization (4-byte aligned stride).
   - Deduplicates vertices that became identical after removing UV seams (100% lossless).
2. Textures (public/tex/):
   - Removes 5 unreferenced textures (concrete_floor_worn_001_*, plastered_wall_04_{arm,nor}).
   - Resizes plastered_wall_04_diff.jpg from 1024x1024 to 512x512 JPEG q82 (used only as subtle grit).
   - Downsamples sky.hdr from 1024x512 to 512x256 RLE Radiance RGBE (PMREM samples at 256px).

Usage: python art/optimize_assets.py
"""
import glob
import json
import os
import struct
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MODELS = ROOT / "public" / "models"
TEX = ROOT / "public" / "tex"

COMP_DTYPE = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_N = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def read_glb(path: Path):
    data = path.read_bytes()
    magic, ver, length = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67 and ver == 2, f"Not a glTF 2.0 GLB: {path}"
    off = 12
    jlen, jtype = struct.unpack_from("<II", data, off)
    assert jtype == 0x4E4F534A
    gltf = json.loads(data[off + 8 : off + 8 + jlen].decode("utf-8"))
    off += 8 + jlen
    bin_data = b""
    if off < len(data):
        blen, btype = struct.unpack_from("<II", data, off)
        assert btype == 0x004E4942
        bin_data = data[off + 8 : off + 8 + blen]
    return gltf, bin_data


def write_glb(path: Path, gltf: dict, bin_data: bytes):
    # Pad BIN to 4 bytes
    bin_pad = (-len(bin_data)) % 4
    bin_bytes = bin_data + (b"\x00" * bin_pad)
    gltf["buffers"] = [{"byteLength": len(bin_bytes)}]
    j_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    j_pad = (-len(j_bytes)) % 4
    j_bytes += b" " * j_pad
    total = 12 + 8 + len(j_bytes) + 8 + len(bin_bytes)
    out = bytearray()
    out += struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(j_bytes), 0x4E4F534A)
    out += j_bytes
    out += struct.pack("<II", len(bin_bytes), 0x004E4942)
    out += bin_bytes
    path.write_bytes(bytes(out))


def read_accessor(gltf, bin_data, idx):
    acc = gltf["accessors"][idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    dtype = COMP_DTYPE[acc["componentType"]]
    ncomp = TYPE_N[acc["type"]]
    count = acc["count"]
    item_bytes = np.dtype(dtype).itemsize * ncomp
    stride = bv.get("byteStride", item_bytes)
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    if stride == item_bytes:
        arr = np.frombuffer(bin_data, dtype=dtype, count=count * ncomp, offset=base).copy()
    else:
        raw = np.frombuffer(bin_data, dtype=np.uint8, count=stride * count, offset=base).reshape(count, stride)
        arr = np.frombuffer(raw[:, :item_bytes].tobytes(), dtype=dtype).copy()
    if ncomp > 1:
        arr = arr.reshape(count, ncomp)
    if acc.get("normalized"):
        if dtype == np.uint8:
            arr = arr.astype(np.float32) / 255.0
        elif dtype == np.uint16:
            arr = arr.astype(np.float32) / 65535.0
        elif dtype == np.int8:
            arr = np.maximum(arr.astype(np.float32) / 127.0, -1.0)
        elif dtype == np.int16:
            arr = np.maximum(arr.astype(np.float32) / 32767.0, -1.0)
    return arr


class BinBuilder:
    def __init__(self):
        self.buf = bytearray()
        self.views = []
        self.accessors = []

    def _align4(self):
        pad = (-len(self.buf)) % 4
        if pad:
            self.buf.extend(b"\x00" * pad)

    def add_accessor(self, raw_bytes: bytes, component_type: int, acc_type: str, count: int,
                     normalized: bool = False, target: int = None, byte_stride: int = None,
                     minmax=None):
        self._align4()
        bv = {"buffer": 0, "byteOffset": len(self.buf), "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        if byte_stride is not None:
            bv["byteStride"] = byte_stride
        bv_idx = len(self.views)
        self.views.append(bv)
        self.buf.extend(raw_bytes)
        acc = {
            "bufferView": bv_idx,
            "componentType": component_type,
            "count": int(count),
            "type": acc_type,
        }
        if normalized:
            acc["normalized"] = True
        if minmax is not None:
            acc["min"] = [float(x) for x in minmax[0]]
            acc["max"] = [float(x) for x in minmax[1]]
        idx = len(self.accessors)
        self.accessors.append(acc)
        return idx


def extract_clips(src_path: Path, out_path: Path):
    gltf, bin_data = read_glb(src_path)
    # Build minimal animation-only GLB: keep skeleton nodes + animations only
    bb = BinBuilder()
    # Collect node indices referenced by animations
    anim_nodes = set()
    for a in gltf.get("animations", []):
        for ch in a["channels"]:
            anim_nodes.add(ch["target"]["node"])
    # Keep node hierarchy (strip mesh/skin references)
    nodes = []
    for n in gltf["nodes"]:
        nn = {k: v for k, v in n.items() if k not in ("mesh", "skin")}
        nodes.append(nn)

    acc_map = {}
    new_anims = []
    for a in gltf.get("animations", []):
        new_samplers = []
        for s in a["samplers"]:
            ns = dict(s)
            for key in ("input", "output"):
                old_i = s[key]
                if old_i not in acc_map:
                    old_acc = gltf["accessors"][old_i]
                    arr = read_accessor(gltf, bin_data, old_i)
                    # Store raw original component type (float32)
                    dt = COMP_DTYPE[old_acc["componentType"]]
                    raw = np.ascontiguousarray(arr, dtype=dt).tobytes()
                    minmax = None
                    if "min" in old_acc and "max" in old_acc:
                        minmax = (old_acc["min"], old_acc["max"])
                    acc_map[old_i] = bb.add_accessor(
                        raw, old_acc["componentType"], old_acc["type"], old_acc["count"], minmax=minmax
                    )
                ns[key] = acc_map[old_i]
            new_samplers.append(ns)
        new_anims.append({"name": a["name"], "channels": a["channels"], "samplers": new_samplers})

    out_gltf = {
        "asset": {"version": "2.0", "generator": "SwingPoint optimize_assets.py"},
        "scene": 0,
        "scenes": gltf["scenes"],
        "nodes": nodes,
        "animations": new_anims,
        "accessors": bb.accessors,
        "bufferViews": bb.views,
    }
    write_glb(out_path, out_gltf, bytes(bb.buf))


def pack_weights_u8(w: np.ndarray) -> np.ndarray:
    w = np.clip(w.astype(np.float64), 0.0, 1.0)
    s = w.sum(axis=1, keepdims=True)
    w = np.where(s > 0, w / np.maximum(s, 1e-12), np.array([1.0, 0.0, 0.0, 0.0]))
    scaled = w * 255.0
    q = np.floor(scaled).astype(np.int32)
    rem = 255 - q.sum(axis=1)
    frac = scaled - q
    # Distribute rounding remainder to components with largest fractional parts
    order = np.argsort(-frac, axis=1)
    for k in range(4):
        add = (rem > k).astype(np.int32)
        if not add.any():
            break
        rows = np.nonzero(add)[0]
        q[rows, order[rows, k]] += 1
    return q.astype(np.uint8)


def pack_normals_i8_padded(n: np.ndarray) -> bytes:
    n = n.astype(np.float32)
    lens = np.linalg.norm(n, axis=1, keepdims=True)
    n = np.where(lens > 1e-6, n / np.maximum(lens, 1e-6), np.array([0.0, 1.0, 0.0], dtype=np.float32))
    q = np.clip(np.round(n * 127.0), -127, 127).astype(np.int8)
    padded = np.zeros((len(q), 4), dtype=np.int8)
    padded[:, :3] = q
    return padded.tobytes()


def optimize_hero_glb(path: Path):
    gltf, bin_data = read_glb(path)
    bb = BinBuilder()

    # Rebuild skins (inverseBindMatrices)
    new_skins = []
    for sk in gltf.get("skins", []):
        nsk = dict(sk)
        if "inverseBindMatrices" in sk:
            arr = read_accessor(gltf, bin_data, sk["inverseBindMatrices"]).astype(np.float32)
            nsk["inverseBindMatrices"] = bb.add_accessor(
                np.ascontiguousarray(arr).tobytes(), 5126, "MAT4", len(arr)
            )
        new_skins.append(nsk)

    # Rebuild meshes
    new_meshes = []
    for m in gltf.get("meshes", []):
        new_prims = []
        for pr in m["primitives"]:
            attrs = pr["attributes"]
            pos = read_accessor(gltf, bin_data, attrs["POSITION"]).astype(np.float32)
            nor = read_accessor(gltf, bin_data, attrs["NORMAL"]).astype(np.float32)
            col_key = "COLOR_1" if "COLOR_1" in attrs else ("COLOR_0" if "COLOR_0" in attrs else None)
            if col_key is not None:
                col_f = read_accessor(gltf, bin_data, attrs[col_key]).astype(np.float32)
                if col_f.shape[1] == 3:
                    col_f = np.concatenate([col_f, np.ones((len(col_f), 1), dtype=np.float32)], axis=1)
                col = np.clip(np.round(col_f * 255.0), 0, 255).astype(np.uint8)
            else:
                col = np.full((len(pos), 4), 255, dtype=np.uint8)

            has_skin = "JOINTS_0" in attrs and "WEIGHTS_0" in attrs
            if has_skin:
                jnt = read_accessor(gltf, bin_data, attrs["JOINTS_0"]).astype(np.uint8)
                wgt = pack_weights_u8(read_accessor(gltf, bin_data, attrs["WEIGHTS_0"]))
            else:
                jnt = None
                wgt = None

            idx = read_accessor(gltf, bin_data, pr["indices"]).astype(np.uint32)

            # Quantize normals to int8 BEFORE dedup so vertices with identical packed values merge
            nor_i8 = np.clip(
                np.round(
                    (nor / np.maximum(np.linalg.norm(nor, axis=1, keepdims=True), 1e-6)) * 127.0
                ),
                -127,
                127,
            ).astype(np.int8)

            # Exact vertex deduplication after dropping UVs
            parts_key = [
                np.ascontiguousarray(pos).view(np.uint8).reshape(len(pos), -1),
                np.ascontiguousarray(nor_i8).view(np.uint8).reshape(len(pos), -1),
                np.ascontiguousarray(col).reshape(len(pos), -1),
            ]
            if has_skin:
                parts_key.append(np.ascontiguousarray(jnt).reshape(len(pos), -1))
                parts_key.append(np.ascontiguousarray(wgt).reshape(len(pos), -1))
            key_bytes = np.ascontiguousarray(np.concatenate(parts_key, axis=1))
            row_view = key_bytes.view(np.dtype((np.void, key_bytes.shape[1]))).ravel()
            _, first_idx, inv = np.unique(row_view, return_index=True, return_inverse=True)
            # Keep deterministic order of first appearance
            order = np.argsort(first_idx)
            remap = np.empty_like(order)
            remap[order] = np.arange(len(order))
            keep = first_idx[order]
            new_idx = remap[inv[idx]]

            pos = pos[keep]
            nor_i8 = nor_i8[keep]
            col = col[keep]
            if has_skin:
                jnt = jnt[keep]
                wgt = wgt[keep]

            new_attrs = {}
            new_attrs["POSITION"] = bb.add_accessor(
                np.ascontiguousarray(pos, dtype=np.float32).tobytes(),
                5126,
                "VEC3",
                len(pos),
                target=34962,
                minmax=(pos.min(axis=0), pos.max(axis=0)),
            )
            nor_pad = np.zeros((len(nor_i8), 4), dtype=np.int8)
            nor_pad[:, :3] = nor_i8
            new_attrs["NORMAL"] = bb.add_accessor(
                nor_pad.tobytes(),
                5120,
                "VEC3",
                len(nor_i8),
                normalized=True,
                target=34962,
                byte_stride=4,
            )
            new_attrs["COLOR_0"] = bb.add_accessor(
                np.ascontiguousarray(col, dtype=np.uint8).tobytes(),
                5121,
                "VEC4",
                len(col),
                normalized=True,
                target=34962,
            )
            if has_skin:
                new_attrs["JOINTS_0"] = bb.add_accessor(
                    np.ascontiguousarray(jnt, dtype=np.uint8).tobytes(),
                    5121,
                    "VEC4",
                    len(jnt),
                    target=34962,
                )
                new_attrs["WEIGHTS_0"] = bb.add_accessor(
                    np.ascontiguousarray(wgt, dtype=np.uint8).tobytes(),
                    5121,
                    "VEC4",
                    len(wgt),
                    normalized=True,
                    target=34962,
                )

            if len(pos) <= 65535:
                idx_acc = bb.add_accessor(
                    np.ascontiguousarray(new_idx, dtype=np.uint16).tobytes(),
                    5123,
                    "SCALAR",
                    len(new_idx),
                    target=34963,
                )
            else:
                idx_acc = bb.add_accessor(
                    np.ascontiguousarray(new_idx, dtype=np.uint32).tobytes(),
                    5125,
                    "SCALAR",
                    len(new_idx),
                    target=34963,
                )

            npr = {"attributes": new_attrs, "indices": idx_acc}
            if "material" in pr:
                npr["material"] = pr["material"]
            new_prims.append(npr)
        new_meshes.append({"name": m["name"], "primitives": new_prims})

    out_gltf = {
        "asset": {"version": "2.0", "generator": "SwingPoint optimize_assets.py"},
        "extensionsUsed": ["KHR_mesh_quantization"],
        "extensionsRequired": ["KHR_mesh_quantization"],
        "scene": gltf.get("scene", 0),
        "scenes": gltf["scenes"],
        "nodes": gltf["nodes"],
        "materials": gltf["materials"],
        "meshes": new_meshes,
        "skins": new_skins,
        "accessors": bb.accessors,
        "bufferViews": bb.views,
    }
    write_glb(path, out_gltf, bytes(bb.buf))


def decode_hdr(path: Path) -> np.ndarray:
    """Decode Radiance RGBE .hdr (RLE or uncompressed) into float32 (H, W, 3)."""
    data = path.read_bytes()
    pos = 0
    while True:
        nl = data.index(b"\n", pos)
        line = data[pos:nl]
        pos = nl + 1
        if line == b"":
            break
    nl = data.index(b"\n", pos)
    res_line = data[pos:nl].decode("ascii").split()
    pos = nl + 1
    assert res_line[0] == "-Y" and res_line[2] == "+X", f"Unexpected HDR orientation: {res_line}"
    h, w = int(res_line[1]), int(res_line[3])
    rgbe = np.empty((h, w, 4), dtype=np.uint8)
    for y in range(h):
        if data[pos] == 2 and data[pos + 1] == 2 and (data[pos + 2] & 0x80) == 0:
            sw = (data[pos + 2] << 8) | data[pos + 3]
            assert sw == w
            pos += 4
            for ch in range(4):
                x = 0
                while x < w:
                    code = data[pos]
                    pos += 1
                    if code > 128:
                        cnt = code - 128
                        val = data[pos]
                        pos += 1
                        rgbe[y, x : x + cnt, ch] = val
                        x += cnt
                    else:
                        cnt = code
                        rgbe[y, x : x + cnt, ch] = np.frombuffer(data, dtype=np.uint8, count=cnt, offset=pos)
                        pos += cnt
                        x += cnt
        else:
            row = np.frombuffer(data, dtype=np.uint8, count=w * 4, offset=pos).reshape(w, 4)
            rgbe[y] = row
            pos += w * 4
    exp = rgbe[..., 3].astype(np.int32)
    scale = np.where(exp > 0, np.ldexp(1.0, exp - (128 + 8)), 0.0)[..., None]
    return rgbe[..., :3].astype(np.float32) * scale


def encode_hdr(path: Path, rgb: np.ndarray):
    """Encode float32 (H, W, 3) into RLE Radiance RGBE .hdr."""
    h, w, _ = rgb.shape
    v = np.maximum(rgb.max(axis=2), 0.0)
    rgbe = np.zeros((h, w, 4), dtype=np.uint8)
    mask = v >= 1e-32
    mant, exp = np.frexp(v[mask])
    scale = (mant * 256.0) / v[mask]
    rgbe[mask, 0] = np.clip(rgb[mask, 0] * scale, 0, 255).astype(np.uint8)
    rgbe[mask, 1] = np.clip(rgb[mask, 1] * scale, 0, 255).astype(np.uint8)
    rgbe[mask, 2] = np.clip(rgb[mask, 2] * scale, 0, 255).astype(np.uint8)
    rgbe[mask, 3] = np.clip(exp + 128, 0, 255).astype(np.uint8)

    out = bytearray(f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {h} +X {w}\n".encode("ascii"))
    for y in range(h):
        out += bytes([2, 2, (w >> 8) & 0xFF, w & 0xFF])
        for ch in range(4):
            row = rgbe[y, :, ch].tolist()
            x = 0
            while x < w:
                # Look for run >= 4
                run = 1
                while x + run < w and run < 127 and row[x + run] == row[x]:
                    run += 1
                if run >= 4:
                    out.append(128 + run)
                    out.append(row[x])
                    x += run
                else:
                    start = x
                    while x < w and (x - start) < 128:
                        # Stop before a run of 4
                        if x + 3 < w and row[x] == row[x + 1] == row[x + 2] == row[x + 3]:
                            break
                        x += 1
                    cnt = x - start
                    out.append(cnt)
                    out.extend(row[start:x])
    path.write_bytes(bytes(out))


def optimize_textures():
    unused = [
        "concrete_floor_worn_001_arm.jpg",
        "concrete_floor_worn_001_diff.jpg",
        "concrete_floor_worn_001_nor.jpg",
        "plastered_wall_04_arm.jpg",
        "plastered_wall_04_nor.jpg",
    ]
    for name in unused:
        p = TEX / name
        if p.exists():
            p.unlink()
            print(f"removed unused texture: {name}")

    wall = TEX / "plastered_wall_04_diff.jpg"
    if wall.exists():
        before = wall.stat().st_size
        im = Image.open(wall).convert("RGB")
        if im.size[0] > 512 or im.size[1] > 512:
            im = im.resize((512, 512), Image.Resampling.LANCZOS)
        im.save(wall, format="JPEG", quality=82, optimize=True, progressive=True)
        print(f"plastered_wall_04_diff.jpg: {before/1024:.1f} KB -> {wall.stat().st_size/1024:.1f} KB")

    hdr = TEX / "sky.hdr"
    if hdr.exists():
        before = hdr.stat().st_size
        img = decode_hdr(hdr)
        h, w, _ = img.shape
        if w > 512 and h > 256:
            # 2x2 box downsample preserves total radiance energy accurately for IBL
            small = img.reshape(h // 2, 2, w // 2, 2, 3).mean(axis=(1, 3))
            encode_hdr(hdr, small)
            print(f"sky.hdr: {before/1024:.1f} KB -> {hdr.stat().st_size/1024:.1f} KB ({w}x{h} -> {w//2}x{h//2})")


def main():
    before_total = sum(p.stat().st_size for p in (ROOT / "public").rglob("*") if p.is_file())
    # 1. Extract shared animations once per gender
    male_src = MODELS / "duelist_male.glb"
    female_src = MODELS / "duelist_female.glb"
    if not (MODELS / "clips_male.glb").exists():
        extract_clips(male_src, MODELS / "clips_male.glb")
        print(f"extracted clips_male.glb: {(MODELS / 'clips_male.glb').stat().st_size/1024:.1f} KB")
    if not (MODELS / "clips_female.glb").exists():
        extract_clips(female_src, MODELS / "clips_female.glb")
        print(f"extracted clips_female.glb: {(MODELS / 'clips_female.glb').stat().st_size/1024:.1f} KB")

    # 2. Optimize all 8 hero GLBs
    for p in sorted(MODELS.glob("*_*.glb")):
        if p.name.startswith("clips_"):
            continue
        b = p.stat().st_size
        optimize_hero_glb(p)
        a = p.stat().st_size
        print(f"{p.name:24s} {b/1024:7.1f} KB -> {a/1024:7.1f} KB ({(1 - a/b)*100:4.1f}% smaller)")

    # 3. Optimize textures
    optimize_textures()

    after_total = sum(p.stat().st_size for p in (ROOT / "public").rglob("*") if p.is_file())
    print(f"\nTOTAL public/: {before_total/1024/1024:.2f} MB -> {after_total/1024/1024:.2f} MB ({(1 - after_total/before_total)*100:.1f}% smaller)")


if __name__ == "__main__":
    main()

# Wardrobe kit for the replay heroes: body, garments, plates, hair. Run through art/hero.py inside Blender.
# Base body and clips are CC0 (Quaternius); everything worn on top is original.
import bpy, bmesh, math, os, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index("--") + 1:]
ROLE, KIND, OUT = ARGS[:3]
PREVIEW = (ARGS + [None])[3]
MALE = KIND == "male"
SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "assets-src", "q")
files = [os.path.join(d, f) for d, _, fs in os.walk(SRC) for f in fs]

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
for f in files:
    if f.endswith("_Standard.glb"):
        bpy.ops.import_scene.gltf(filepath=f)
for a in bpy.data.actions:
    a.use_fake_user = True
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=next(f for f in files if f.lower().endswith("superhero_%s_fullbody.gltf" % KIND)))
arm = next(o for o in bpy.data.objects if o.type == "ARMATURE")
body = max((o for o in bpy.data.objects if o.type == "MESH" and "superhero" in o.name.lower()), key=lambda o: len(o.data.polygons))
arm.animation_data_clear()
for o in [o for o in bpy.data.objects if o.type == "MESH" and o is not body]:
    bpy.data.objects.remove(o)  # eyes and brows: every hero wears a visor, a mask or a hood


def mat(name, color, rough, metal=0.0, emit=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Roughness"].default_value, b.inputs["Metallic"].default_value = rough, metal
    if emit:
        b.inputs["Emission Color"].default_value, b.inputs["Emission Strength"].default_value = (*color, 1), emit
    return m


TEAM = mat("Team", (0.8, 0.8, 0.8), 0.45, 0.1)    # tinted per team by the viewer
GLOW = mat("Glow", (1.0, 1.0, 1.0), 0.4, 0, 1.0)  # tinted per team by the viewer
# Everything else ends up as vertex colour on two materials: Paint (cloth, leather, skin) and Metal.
P = {
    ("duelist", "male"): dict(shirt=(.60, .57, .52), pants=(.075, .08, .10), coat=(.10, .105, .13), trim=(.80, .62, .22), boot=(.50, .47, .43), hair=(.78, .72, .62), skin=(.62, .36, .24), puff=(.012, .016)),
    ("duelist", "female"): dict(shirt=(.09, .09, .11), pants=(.50, .47, .43), coat=(.58, .55, .50), trim=(.80, .62, .22), boot=(.08, .08, .10), hair=(.16, .045, .05), skin=(.40, .21, .14), puff=(.010, .014)),
    ("initiator", "male"): dict(shirt=(.20, .21, .15), pants=(.27, .22, .15), coat=(.36, .31, .20), trim=(.55, .30, .12), boot=(.15, .095, .06), hair=(.06, .04, .03), skin=(.50, .29, .19), puff=(.030, .040)),
    ("initiator", "female"): dict(shirt=(.30, .26, .18), pants=(.15, .17, .13), coat=(.20, .23, .16), trim=(.62, .36, .14), boot=(.19, .12, .075), hair=(.48, .20, .07), skin=(.70, .44, .32), puff=(.026, .036)),
    ("controller", "male"): dict(shirt=(.085, .065, .13), pants=(.06, .05, .09), coat=(.13, .09, .23), trim=(.55, .46, .75), boot=(.07, .055, .10), hair=(.05, .05, .07), skin=(.012, .010, .018), puff=(.012, .016)),
    ("controller", "female"): dict(shirt=(.07, .10, .12), pants=(.05, .07, .08), coat=(.08, .17, .18), trim=(.66, .62, .42), boot=(.06, .08, .09), hair=(.70, .74, .76), skin=(.58, .40, .33), puff=(.010, .014)),
    ("sentinel", "male"): dict(shirt=(.13, .14, .16), pants=(.16, .17, .19), coat=(.40, .42, .45), trim=(.85, .56, .10), boot=(.22, .23, .25), hair=(.05, .05, .05), skin=(.45, .28, .20), puff=(.026, .034)),
    ("sentinel", "female"): dict(shirt=(.15, .13, .13), pants=(.12, .12, .14), coat=(.58, .57, .55), trim=(.80, .55, .20), boot=(.30, .30, .31), hair=(.55, .42, .24), skin=(.55, .34, .24), puff=(.018, .026)),
}[ROLE, KIND]
SHIRT, PANTS, COAT, BOOT, HAIR, SKIN = (mat(k.title(), P[k], 0.8) for k in ("shirt", "pants", "coat", "boot", "hair", "skin"))
TRIM = mat("MetalTrim", P["trim"], 0.35, 0.7)
DARK = mat("MetalDark", (.045, .048, .055), 0.4, 0.5)
STEEL = mat("MetalSteel", tuple(min(1, c * 1.05 + .02) for c in P["coat"]), 0.4, 0.6)
LEATHER = mat("Leather", (.10, .06, .04), 0.7)

B = {b.name: (arm.matrix_world @ b.head_local, arm.matrix_world @ b.tail_local) for b in arm.data.bones}
HANDS = [b.name for b in arm.data.bones if b.name[-2:] in ("_l", "_r") and b.name.split("_")[0] in ("index", "middle", "ring", "pinky", "thumb")] + ["hand_l", "hand_r"]
FEET = ["foot_l", "foot_r", "ball_l", "ball_r"]
# Work in world space from here on.
body.data.transform(body.matrix_world)
body.parent = None
body.matrix_world = Matrix.Identity(4)
for m in list(body.modifiers):
    body.modifiers.remove(m)


def weights(o, v):
    return {o.vertex_groups[g.group].name: g.weight for g in v.groups}


def drop(o, pred):
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if pred(f)], context="FACES")
    bm.to_mesh(o.data)
    bm.free()


def copy(o, name):
    n = o.copy()
    n.data = o.data.copy()
    n.name = name
    S.collection.objects.link(n)
    return n


def apply(o, kind, **kw):
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True)
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new("m", kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.ops.object.modifier_apply(modifier="m")


def tris(o):
    return sum(len(p.vertices) - 2 for p in o.data.polygons)


# ---- clothed body: the base body relaxed into cloth and given heroic proportions, keeping its skin weights
suit = copy(body, "Suit")
W0 = [weights(suit, v) for v in suit.data.vertices]
drop(suit, lambda f: all(W0[v.index].get("Head", 0) > 0.55 for v in f.verts))
bm = bmesh.new()
bm.from_mesh(suit.data)
bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
dl = bm.verts.layers.deform.active
gid = {g.name: g.index for g in suit.vertex_groups}
hand_ids, foot_ids = {gid[n] for n in HANDS if n in gid}, {gid[n] for n in FEET if n in gid}
inner = [v for v in bm.verts if not v.is_boundary and sum(v[dl].get(i, 0) for i in hand_ids) < 0.5]
for _ in range(14 if MALE else 9):
    bmesh.ops.smooth_vert(bm, verts=inner, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()
BULK = {"duelist": .006, "initiator": .012, "controller": .008, "sentinel": .030}[ROLE]
CHEST = {"duelist": 1.03, "initiator": 1.03, "controller": 1.0, "sentinel": 1.14}[ROLE]
for v in bm.verts:
    q = {k: v[dl].get(i, 0) for k, i in gid.items()}
    hand, foot = sum(v[dl].get(i, 0) for i in hand_ids), sum(v[dl].get(i, 0) for i in foot_ids)
    thigh, calf = q.get("thigh_l", 0) + q.get("thigh_r", 0), q.get("calf_l", 0) + q.get("calf_r", 0)
    fore = q.get("lowerarm_l", 0) + q.get("lowerarm_r", 0)
    fold = math.sin(v.co.z * 62 + v.co.x * 25) * 0.005 * (calf + 0.5 * thigh)
    v.co += v.normal * (0.012 + BULK * (1 - hand - foot) + P["puff"][0] * thigh + (P["puff"][1] + fold) * calf + 0.006 * fore)
for s in "lr":  # bigger hands and feet read at a distance
    for ids, k, at in (([gid[n] for n in HANDS if n in gid and n.endswith("_" + s)], 1.16, B["hand_" + s][0]), ([gid[n] for n in FEET if n in gid and n.endswith("_" + s)], 1.15, B["foot_" + s][0])):
        for v in bm.verts:
            q = min(1, sum(v[dl].get(i, 0) for i in ids))
            if q > 0:
                v.co = at + (v.co - at) * (1 + (k - 1) * q)
                v.co.z = max(v.co.z, 0.004)
for v in bm.verts:
    v.co.x *= 1 + (CHEST - 1) * sum(v[dl].get(gid[n], 0) for n in ("spine_02", "spine_03") if n in gid)
bm.normal_update()
bm.to_mesh(suit.data)
bm.free()
suit.data.materials.clear()
for m in (SHIRT, PANTS, BOOT, LEATHER):
    suit.data.materials.append(m)
W = [weights(suit, v) for v in suit.data.vertices]


def part_of(p):
    t = {}
    for i in p.vertices:
        for k, x in W[i].items():
            k = "hand" if k in HANDS else "foot" if k in FEET else k[:-2] if k[-2:] in ("_l", "_r") else k
            t[k] = t.get(k, 0) + x
    return max(t, key=t.get) if t else "spine_01"


ZONE = [part_of(p) for p in suit.data.polygons]
for p, z in zip(suit.data.polygons, ZONE):
    p.use_smooth = True
    p.material_index = {"hand": 3, "foot": 2, "thigh": 1, "calf": 1, "pelvis": 1}.get(z, 0)

head_w = [weights(body, v) for v in body.data.vertices]
drop(body, lambda f: not all(head_w[v.index].get("Head", 0) + head_w[v.index].get("neck_01", 0) > 0.5 for v in f.verts))
bm = bmesh.new()
bm.from_mesh(body.data)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bm.to_mesh(body.data)
bm.free()
body.data.materials.clear()
body.data.materials.append(SKIN)
nk = B["Head"][0]
for v in body.data.vertices:  # a slightly larger head reads better from above
    d = v.co - nk
    v.co = nk + d * (1 + 0.10 * min(1, max(0, d.z / 0.05 + 1)))
apply(body, "DECIMATE", ratio=0.22)
for p in body.data.polygons:
    p.use_smooth = True
top, chin = max(v.co.z for v in body.data.vertices), nk.z
eye = chin + (top - chin) * 0.47
hy = [v.co.y for v in body.data.vertices if v.co.z > chin]
midy, back_y = (min(hy) + max(hy)) / 2, max(hy)
face = min(v.co.y for v in body.data.vertices if abs(v.co.z - eye) < 0.025)
rad = max(abs(v.co.x) for v in body.data.vertices if v.co.z > eye)
skull = Vector((0, midy, (top + eye) / 2 - 0.018))

parts = []
tree = BVHTree.FromPolygons([v.co.copy() for v in suit.data.vertices], [tuple(p.vertices) for p in suit.data.polygons])


def front(x, z, off=0.0, back=False):
    """A point on the clothed body, pushed out by off. Front is -Y."""
    d = 1 if back else -1
    h = tree.ray_cast(Vector((x, d * 1.0, z)), Vector((0, -d, 0)))[0]
    return Vector((x, (h.y if h else 0.0) + d * off, z))


def wear(o, m):
    o.data.materials.clear()
    o.data.materials.append(m)
    for p in o.data.polygons:
        p.use_smooth = True
    parts.append(o)
    return o


def rigid(o, bone, m, bevel=0.0, seg=2):
    if bevel:
        apply(o, "BEVEL", width=bevel, segments=seg, limit_method="ANGLE")
    o.vertex_groups.clear()
    o.vertex_groups.new(name=bone).add(range(len(o.data.vertices)), 1.0, "REPLACE")
    return wear(o, m)


def mesh(name, verts, faces):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(name, me)
    S.collection.objects.link(o)
    return o


def shell(pred, off, m, thick=0.012, ratio=0.3):
    """A garment grown from the body itself, so it fits and bends with it. pred(zone, centre) picks the faces."""
    o = copy(suit, "shell")
    keep = [pred(ZONE[p.index], p.center) for p in suit.data.polygons]
    if not any(keep):
        raise RuntimeError("empty garment")
    drop(o, lambda f: not keep[f.index])
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.delete(b, geom=[v for v in b.verts if not v.link_faces], context="VERTS")
    for _ in range(2):
        bmesh.ops.smooth_vert(b, verts=b.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
    b.normal_update()
    for v in b.verts:
        v.co += v.normal * off
    b.to_mesh(o.data)
    b.free()
    apply(o, "DECIMATE", ratio=ratio)
    apply(o, "SOLIDIFY", thickness=thick, offset=1)
    return wear(o, m)


def plate(bone, at, size, m=TEAM, rot=(0, 0, 0), taper=1.0, curve=0.0, bevel=0.012, cuts=3, seg=2):
    """Armour panel: a slab, tapered toward its lower edge and wrapped around the limb."""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    if curve or taper != 1:
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.subdivide(number_cuts=cuts)
        bpy.ops.object.mode_set(mode="OBJECT")
    for v in o.data.vertices:
        x, y, z = v.co
        k = 1 - (1 - taper) * (0.5 - z)
        v.co = (x * size[0] * k, y * size[1] + curve * (2 * x) ** 2 + curve * 0.35 * (2 * z) ** 2, z * size[2])
    o.data.transform(Matrix.Translation(Vector(at)) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y") @ Matrix.Rotation(rot[0], 4, "X"))
    return rigid(o, bone, m, bevel, seg)


def dome(bone, matrix, m, cut=None, seg=14, thick=0.0):
    """A unit sphere under a matrix; cut(direction) removes faces, thick gives the rest a wall."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg * 2 // 3), radius=1)
    o = bpy.context.object
    if cut:
        drop(o, lambda f: cut(f.calc_center_median()))
    o.data.transform(matrix)
    if thick:
        apply(o, "SOLIDIFY", thickness=thick, offset=1)
    return rigid(o, bone, m)


def ball(bone, at, r, m, squash=(1, 1, 1), seg=14):
    return dome(bone, Matrix.Translation(Vector(at)) @ Matrix.Diagonal((r * squash[0], r * squash[1], r * squash[2], 1)), m, seg=seg)


def rod(bone, a, b, r0, r1, m, seg=10):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cone_add(vertices=seg, radius1=r0, radius2=r1, depth=(b - a).length)
    o = bpy.context.object
    o.data.transform(Matrix.Translation((a + b) / 2) @ (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4())
    return rigid(o, bone, m)


def ring(bone, at, R0, r, m, axis="Z", seg=24, squash=1.0, matrix=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R0, minor_radius=r, major_segments=seg, minor_segments=6)
    o = bpy.context.object
    q = {"Z": Matrix.Identity(4), "X": Matrix.Rotation(math.pi / 2, 4, "Y"), "Y": Matrix.Rotation(math.pi / 2, 4, "X")}[axis]
    o.data.transform(matrix or Matrix.Translation(Vector(at)) @ q @ Matrix.Diagonal((1, squash, 1, 1)))
    return rigid(o, bone, m)


def cloth(fn, nu, nv, m, weight, thick=0.010, closed=False):
    """A sheet of cloth: fn(u, v) gives the point, weight(point, u, v) the bones it hangs from."""
    cols = nu if closed else nu + 1
    V = [Vector(fn(i / nu, j / nv)) for j in range(nv + 1) for i in range(cols)]
    F = [(j * cols + i, j * cols + (i + 1) % cols, (j + 1) * cols + (i + 1) % cols, (j + 1) * cols + i) for j in range(nv) for i in range(nu)]
    o = mesh("cloth", V, F)
    for j in range(nv + 1):
        for i in range(cols):
            k = j * cols + i
            q = {n: x for n, x in weight(V[k], i / nu, j / nv).items() if x > 0}
            for n, x in q.items():
                (o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([k], x / sum(q.values()), "REPLACE")
    apply(o, "SOLIDIFY", thickness=thick, offset=0)
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()
    return wear(o, m)


def lock(bone, at, way, length, r, m, droop=0.5, seg=6, n=5):
    """One lock of hair, a horn or a spike: a bent, tapering tube."""
    at, way = Vector(at), Vector(way).normalized()
    side = way.cross(Vector((0, 0, 1)))
    side = side.normalized() if side.length > 1e-3 else Vector((1, 0, 0))
    V = []
    for j in range(n + 1):
        u = j / n
        c = at + way * length * u + Vector((0, 0, -1)) * droop * length * u * u
        up = side.cross((way + Vector((0, 0, -2)) * droop * u).normalized()).normalized()
        rr = r * (1 - u) ** 0.7 + 0.001
        V += [c + side * math.cos(a) * rr * 1.25 + up * math.sin(a) * rr * 0.7 for a in (2 * math.pi * i / seg for i in range(seg))]
    F = [(j * seg + i, j * seg + (i + 1) % seg, (j + 1) * seg + (i + 1) % seg, (j + 1) * seg + i) for j in range(n) for i in range(seg)]
    o = mesh("lock", V, F + [tuple(range(seg))])
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()
    return rigid(o, bone, m)


sp3, pel, neck = B["spine_03"][0], B["pelvis"][0], B["neck_01"][0]
w = abs(B["upperarm_l"][0].x)
cz = (sp3.z + neck.z) / 2 - 0.03
belt = pel.z + 0.075
side_of = lambda s: 1 if B["upperarm_" + s][0].x > 0 else -1
L, R = ("l", "r") if side_of("l") > 0 else ("r", "l")  # suffix of the limb at +X and at -X


def tails(hold):
    """Coat tails: pelvis at the top, the nearer thigh lower down, both thighs shared at the middle."""
    def f(p, u, v):
        k = min(1, v * 1.15) * (1 - hold)
        s = 1 / (1 + math.exp(-p.x * 34))
        return {"pelvis": 1 - k, "thigh_" + L: k * s, "thigh_" + R: k * (1 - s)}
    return f


def skirt(z1, r1, m, gap=0.0, folds=9, deep=0.018, nu=40, nv=7, hold=0.35):
    """Coat tails around the hips; gap is the half angle of the opening at the front."""
    def fn(u, v):
        a = -math.pi / 2 + gap + u * (2 * math.pi - 2 * gap)
        k = v ** 0.85
        rx, ry = 0.205 + BULK + (r1 - 0.205) * k, 0.185 + BULK + (r1 * 0.94 - 0.185) * k
        f = deep * k * math.sin(a * folds)
        return ((rx + f) * math.cos(a), (ry + f) * math.sin(a), belt + (z1 - belt) * v)
    return cloth(fn, nu, nv, m, tails(hold))


def boots(m, up, trim=TEAM):
    for s in "lr":
        k, f = B["calf_" + s][0], B["foot_" + s][0]
        h, sx = f.z + (k.z - f.z) * up, side_of(s)
        shell(lambda z, c: z in ("foot", "calf") and c.z < h and c.x * sx > 0, 0.010, m, 0.012, 0.22)
        shell(lambda z, c: z in ("foot", "calf") and h - 0.04 < c.z < h and c.x * sx > 0, 0.024, trim, 0.010, 0.4)
        pts = [v.co for v, q in zip(suit.data.vertices, W) if v.co.x * sx > 0 and sum(q.get(n, 0) for n in FEET) > 0.5]
        x0, x1, y0, y1 = min(p.x for p in pts), max(p.x for p in pts), min(p.y for p in pts), max(p.y for p in pts)
        plate("foot_" + s, ((x0 + x1) / 2, (y0 + y1) / 2, 0.018), (x1 - x0 + 0.012, y1 - y0 + 0.016, 0.034), DARK, taper=1.04, bevel=0.030, seg=3)


def knees(m=STEEL, size=1.0):
    for s in "lr":
        k = B["calf_" + s][0]
        plate("calf_" + s, front(k.x, k.z + 0.005, 0.022), (0.125 * size, 0.045, 0.15 * size), m, taper=0.8, curve=0.035)


def cuffs(m, lo=0.45, off=0.016):
    for s in "lr":
        e, h, sx = B["lowerarm_" + s][0], B["hand_" + s][0], side_of(s)
        a, b = e.lerp(h, lo).x * sx, e.lerp(h, 0.98).x * sx
        shell(lambda z, c: z in ("lowerarm", "hand") and a < c.x * sx < b, off, m, 0.012, 0.3)
        plate("lowerarm_" + s, e.lerp(h, (lo + 1) / 2) + Vector((0, 0, 0.066 + off)), (0.11, 0.016, 0.008), GLOW, bevel=0.002)


def belt_kit(pouches, m=LEATHER):
    shell(lambda z, c: abs(c.z - belt) < 0.030 and z in ("pelvis", "spine_01", "thigh"), 0.020, m, 0.012, 0.35)
    plate("pelvis", front(0, belt, 0.040), (0.075, 0.022, 0.060), TRIM, bevel=0.008)
    for x in pouches:
        plate("pelvis", front(x, belt - 0.03, 0.045), (0.075, 0.055, 0.10), m, bevel=0.014)


def visor(m=GLOW, h=0.030, wide=1.0):
    z = eye + 0.004
    plate("Head", (0, face - 0.008, z), (rad * 1.86 * wide, 0.030, h + 0.034), DARK, curve=0.052, bevel=0.010, cuts=5)
    plate("Head", (0, face - 0.022, z), (rad * 1.62 * wide, 0.014, h), m, curve=0.046, bevel=0.004, cuts=5)


def cap(off, cut, m, thick=0.014, seg=22):
    """Helmet, hat or hair cap: an ellipsoid round the skull, cut by direction."""
    return dome("Head", Matrix.Translation(skull) @ Matrix.Diagonal((rad + off, (back_y - min(hy)) / 2 + off, (top - eye) / 2 + 0.085 + off, 1)), m, cut, seg, thick)


def hood(m, size=1.0, peak=0.06):
    """Deep cloth hood: arches from the face opening to the back of the head, resting on the shoulders."""
    def fn(u, v):
        a = math.radians(-135) + u * math.radians(270)  # over the top, from one jaw to the other
        k = math.sin(math.radians(58 + 32 * min(1, v / 0.45))) if v < 0.45 else math.cos((v - 0.45) / 0.55 * math.pi / 2) ** 0.55
        y = face - 0.045 + (back_y - face + 0.12) * (v if v < 0.45 else 0.45 + 0.55 * math.sin((v - 0.45) / 0.55 * math.pi / 2))
        r = (rad + 0.048) * size * max(k, 0.02)
        c, s = math.cos(a), math.sin(a)
        z = eye + 0.012 + c * r * (1.30 if c > 0 else 1.55)
        return (s * r, y - peak * max(0, c) * (1 - v) ** 2 + 0.05 * max(0, -c) * (1 - v), z)
    return cloth(fn, 22, 10, m, lambda p, u, v: {"Head": 0.9, "neck_01": 0.1} if p.z > chin else {"Head": 0.3, "neck_01": 0.4, "spine_03": 0.3}, 0.014)


def mantle(m, r=1.0, fall=0.17, folds=7):
    """Short cape all round the shoulders."""
    def fn(u, v):
        a = -math.pi / 2 + u * 2 * math.pi
        k = math.sin(v * math.pi / 2)
        f = 1 + 0.05 * k * math.sin(a * folds)
        return ((0.085 + (w * 1.42 * r - 0.085) * k) * f * math.cos(a), (0.085 + (0.200 * r - 0.085) * k) * f * math.sin(a) + 0.015, neck.z + 0.045 - fall * v ** 1.7 - 0.02 * v)
    def wt(p, u, v):
        k = max(0, min(1, (abs(p.x) - w * 0.75) / (w * 0.6))) * 0.55
        return {"spine_03": 1 - k, "upperarm_" + (L if p.x > 0 else R): k}
    return cloth(fn, 36, 6, m, wt, 0.012, closed=True)


def cape(m, width, z1, y=0.16, folds=5, x0=0.0):
    z0 = neck.z + 0.01
    def fn(u, v):
        x = (u - 0.5) * 2
        return (x0 + x * width * (0.62 + 0.38 * v ** 0.7), y + 0.05 * v + 0.03 * v * math.sin(u * folds * 2 * math.pi) - 0.05 * x * x * (1 - 0.4 * v), z0 + (z1 - z0) * v - 0.03 * v * abs(math.sin(u * 9)))
    def wt(p, u, v):
        s, low = 1 / (1 + math.exp(-p.x * 14)), max(0, (v - 0.5) / 0.5) * 0.45
        return {"spine_03": max(0, 1 - v * 1.7), "spine_01": max(0, 1 - abs(v - 0.45) * 2.6), "pelvis": max(0, min(1, (v - 0.35) * 2)) * (1 - low), "thigh_" + L: low * s, "thigh_" + R: low * (1 - s)}
    return cloth(fn, 24, 10, m, wt, 0.012)


def jacket(m, sleeve, z0, lap=0.055, off=0.020, v_neck=0.12):
    """Open coat or jacket. sleeve runs from 0 at the shoulder over 0.5 at the elbow to 1 at the wrist."""
    s = "l"
    a, e, h = abs(B["upperarm_" + s][0].x), abs(B["lowerarm_" + s][0].x), abs(B["hand_" + s][0].x)
    reach = a + (e - a) * sleeve * 2 if sleeve <= 0.5 else e + (h - e) * (sleeve * 2 - 1)
    def pred(z, c):
        if z in ("Head", "hand", "thigh", "calf", "foot") or c.z < z0 or abs(c.x) > reach:
            return False
        return not (c.y < -0.02 and abs(c.x) < lap + v_neck * max(0, (c.z - cz) / (neck.z - cz)))
    return shell(pred, off, m, 0.014, 0.26)


def collar(m, h=0.10, r=0.105, gap=0.5, lean=0.035):
    def fn(u, v):
        a = -math.pi / 2 + gap + u * (2 * math.pi - 2 * gap)
        k = r + lean * v
        return (k * 1.05 * math.cos(a), neck.y + 0.005 + k * math.sin(a), neck.z - 0.005 + h * v * (1 + 0.28 * min(0, math.sin(a))))
    return cloth(fn, 20, 3, m, lambda p, u, v: {"spine_03": 1 - 0.4 * v, "neck_01": 0.4 * v}, 0.014)


def pauldron(s, m, r=0.115, layers=2, lift=0.03, trim=TRIM):
    a, e, sx = B["upperarm_" + s][0], B["lowerarm_" + s][0], side_of(s)
    for k in range(layers):
        M = Matrix.Translation(a.lerp(e, 0.10 + 0.26 * k) + Vector((0, 0, lift - 0.012 * k))) @ Matrix.Rotation(sx * 0.18, 4, "Y")
        M = M @ Matrix.Diagonal((r * (1.05 - 0.14 * k), r * (1.12 - 0.10 * k), r * (0.86 - 0.10 * k), 1))
        dome("upperarm_" + s, M, STEEL if k % 2 else m, lambda d: d.z < -0.05, 16, 0.012)
        ring("upperarm_" + s, None, 1.02, 0.06, trim, seg=20, matrix=M)


def finish():
    """One mesh; paint and shade go into the vertex colours."""
    apply(suit, "DECIMATE", ratio=0.20)
    bpy.ops.object.select_all(action="DESELECT")
    for o in parts + [suit, body]:
        o.select_set(True)
    bpy.context.view_layer.objects.active = suit
    bpy.ops.object.join()
    hero = bpy.context.object
    hero.name = "Hero"
    me = hero.data
    for c in list(me.color_attributes):
        me.color_attributes.remove(c)
    me.color_attributes.active_color = me.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
    S.render.engine = "CYCLES"
    S.cycles.device, S.cycles.samples = "CPU", 48
    S.world = bpy.data.worlds.new("bake")
    S.world.light_settings.distance = 0.35
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    ao, hi = me.color_attributes["Col"], max(v.co.z for v in me.vertices)
    tone = [(1, 1, 1) if m in (TEAM, GLOW) else tuple(next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"].default_value[:3]) for m in me.materials]
    for p in me.polygons:
        glow = me.materials[p.material_index] is GLOW
        for li in p.loop_indices:
            a = max(0.0, min(1.0, ao.data[li].color[0]))
            # Deep folds dark, lighter toward the head: the eye goes to the face.
            k = 1.0 if glow else (0.22 + 0.78 * a ** 1.35) * (0.72 + 0.34 * me.vertices[me.loops[li].vertex_index].co.z / hi)
            ao.data[li].color = (*(min(1, c * k) for c in tone[p.material_index]), 1)
    slots = [mat("Paint", (1, 1, 1), 0.78), mat("Metal", (1, 1, 1), 0.38, 0.65), TEAM, GLOW]
    for m in slots[:3]:
        n = m.node_tree.nodes.new("ShaderNodeVertexColor")
        n.layer_name = "Col"
        m.node_tree.links.new(n.outputs[0], next(x for x in m.node_tree.nodes if x.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    kind = [3 if m is GLOW else 2 if m is TEAM else 1 if m.name.startswith("Metal") else 0 for m in me.materials]
    which = [kind[p.material_index] for p in me.polygons]
    me.materials.clear()
    for m in slots:
        me.materials.append(m)
    for p, k in zip(me.polygons, which):
        p.material_index = k
    bpy.ops.object.vertex_group_limit_total(group_select_mode="ALL", limit=4)
    bpy.ops.object.vertex_group_normalize_all(group_select_mode="ALL", lock_active=False)
    hero.parent = arm
    hero.modifiers.new("Armature", "ARMATURE").object = arm
    return hero

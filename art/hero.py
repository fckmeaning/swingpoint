# Builds one replay hero. Four roles, two heroes each; the silhouette alone must tell the role from a high camera.
# Run: blender -b --factory-startup --python art/hero.py -- <duelist|initiator|controller|sentinel> <male|female> out.glb [preview.png]
import os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from kit import L, R, P, B, S, W

CLIPS = ["Pistol_Idle_Loop", "Pistol_Aim_Neutral", "Pistol_Shoot", "Jog_Fwd_Loop", "Walk_Loop", "Death01", "Spell_Simple_Shoot", "Fixing_Kneeling"]
rng = random.Random(4)
V = lambda *a: Vector(a)


def duelist():
    """Light and fast: cropped jacket, one big shoulder, long scarf, boosters on back and calves."""
    boots(BOOT, 0.52)
    knees(TEAM, 0.85)
    jacket(COAT if MALE else TEAM, 0.40 if MALE else 0.62, belt + 0.13, 0.065)
    collar(TEAM if MALE else COAT, 0.125, gap=0.75, lean=0.05)
    cuffs(TEAM, 0.35)
    belt_kit((-0.13,))
    plate("spine_03", front(0, cz - 0.02, 0.016), (0.10, 0.02, 0.17), DARK, taper=0.7, curve=0.01)
    plate("spine_03", front(0, cz, 0.030), (0.020, 0.012, 0.11), GLOW, bevel=0.003)
    pauldron("l", TEAM, 0.135, 3)
    for s in "lr":
        sx = side_of(s)
        c = front(sx * 0.10, cz - 0.02, 0.055, True)
        rod("spine_03", c + V(0, 0, 0.10), c + V(sx * 0.02, 0.035, -0.13), 0.034, 0.050, STEEL, 12)
        rod("spine_03", c + V(sx * 0.02, 0.035, -0.128), c + V(sx * 0.022, 0.038, -0.145), 0.040, 0.036, GLOW, 12)
        p = B["calf_" + s][0].lerp(B["foot_" + s][0], 0.42)
        q = front(p.x, p.z, 0.030, True)
        rod("calf_" + s, q + V(0, 0, 0.08), q + V(0, 0.03, -0.07), 0.022, 0.034, STEEL, 10)
        rod("calf_" + s, q + V(0, 0.03, -0.068), q + V(0, 0.033, -0.082), 0.027, 0.024, GLOW, 10)
    for x0, k, ph in ((-0.045, 1.0, 0.0), (0.05, 0.78, 1.3)):
        cloth(lambda u, v: (x0 + (u - 0.5) * (0.10 + 0.05 * v) + 0.04 * math.sin(v * 5 + ph) * v, 0.115 + 0.42 * k * v + 0.03 * math.sin(v * 7 + ph), neck.z + 0.02 - 0.62 * k * v ** 1.25),
              4, 9, TEAM, lambda p, u, v: {"spine_03": 1 - 0.5 * v, "pelvis": 0.5 * v})
    ring("neck_01", (0, neck.y + 0.012, neck.z + 0.055), 0.098, 0.036, TEAM, seg=20)
    visor(GLOW, 0.026)
    cap(0.010, lambda d: d.z < 0.10 - 0.55 * max(0, d.y) or d.y < -0.62 and d.z < 0.62, HAIR, 0.012)
    if MALE:  # swept-back spikes
        for _ in range(30):
            a, b = rng.uniform(-1.25, 1.25), rng.uniform(-0.55, 0.95)
            d = V(math.sin(a) * math.cos(b), math.sin(b), math.cos(a) * math.cos(b))
            lock("Head", skull + V(d.x * rad, d.y * 0.105, d.z * (top - eye) * 0.62 + 0.015), d * 0.75 + V(0, 0.75, 0.30), rng.uniform(0.11, 0.18), 0.030, HAIR, 0.15)
    else:  # fringe and a long high ponytail
        for i in range(12):
            a = -1.1 + 2.2 * i / 11
            lock("Head", (math.sin(a) * rad * 0.92, midy - math.cos(a) * 0.088, top - 0.035 - 0.02 * abs(a)), (math.sin(a) * 1.2, -math.cos(a) * 0.8, 0.1), 0.085, 0.026, HAIR, 1.1)
        tail = V(0, back_y - 0.005, top - 0.045)
        ring("Head", tail + V(0, 0.022, 0.01), 0.034, 0.013, TEAM, "Y", 14)
        for _ in range(7):
            lock("Head", tail + V(rng.uniform(-.015, .015), 0.01, rng.uniform(-.012, .012)), (rng.uniform(-.22, .22), 1, rng.uniform(.25, .6)), rng.uniform(0.36, 0.50), 0.034, HAIR, rng.uniform(0.75, 1.05), n=7)


def initiator():
    """Scout: poncho and beacon mast, or ranger hat and half cape; tracking lens and a quiver of darts."""
    boots(BOOT, 0.72, LEATHER)
    knees(LEATHER)
    cuffs(LEATHER, 0.25)
    belt_kit((-0.15, 0.14, 0.06))
    jacket(COAT, 0.5, belt + 0.02, 0.05)
    plate("spine_03", front(0, cz - 0.05, 0.030), (w * 1.25, 0.035, 0.16), LEATHER, taper=0.9, curve=0.035)
    for x in (-0.07, 0.0, 0.07):
        rod("spine_03", front(x, cz - 0.09, 0.056), front(x, cz - 0.005, 0.056), 0.017, 0.017, TRIM, 8)
    if MALE:
        mantle(TEAM, 1.10, 0.30, 5)
        hood(TEAM, 1.0, 0.05)
        plate("Head", (0, face + 0.012, chin + 0.045), (0.125, 0.07, 0.095), LEATHER, taper=0.75, curve=0.030, bevel=0.014)
        visor(DARK, 0.020)
        rod("Head", (0.034, face - 0.004, eye + 0.006), (0.034, face - 0.052, eye + 0.006), 0.034, 0.028, DARK, 16)
        rod("Head", (0.034, face - 0.050, eye + 0.006), (0.034, face - 0.057, eye + 0.006), 0.023, 0.022, GLOW, 16)
        skirt(pel.z - 0.20, 0.30, COAT, gap=0.55, folds=6)
        q = front(0.12, cz + 0.02, 0.07, True)
        rod("spine_03", q, q + V(0.015, 0.03, 0.46), 0.010, 0.006, DARK, 8)
        ball("spine_03", q + V(0.015, 0.03, 0.47), 0.022, GLOW, seg=10)
    else:
        cap(0.014, lambda d: d.z < 0.22, COAT, 0.012)
        def brim(u, v):
            a, r = u * 2 * math.pi, 1 + v * 0.80
            return (math.cos(a) * (rad + 0.012) * r, midy + math.sin(a) * 0.112 * r, eye + 0.075 + 0.045 * v * math.cos(a) ** 2 - 0.022 * v * math.sin(a) ** 2 * (1 if math.sin(a) < 0 else 0.4))
        cloth(brim, 30, 3, COAT, lambda p, u, v: {"Head": 1}, 0.012, closed=True)
        ring("Head", (0, midy, eye + 0.088), rad + 0.020, 0.013, TEAM, seg=26, squash=1.16)
        visor(GLOW, 0.022)
        ring("neck_01", (0, neck.y + 0.012, neck.z + 0.050), 0.096, 0.034, TEAM, seg=20)
        for i in range(8):
            lock("Head", (0.0, back_y - 0.01 + 0.012 * i, eye - 0.01 - 0.052 * i), (0.5 * (-1) ** i, 0.35, -1), 0.085, 0.034, HAIR, 0.2, n=3)
        cape(TEAM, 0.21, pel.z - 0.10, 0.165, 3, side_of("l") * 0.10)
        pauldron("l", TEAM, 0.125, 2, trim=LEATHER)
        skirt(pel.z - 0.26, 0.29, COAT, gap=0.8, folds=6)
    c = front(-0.06, cz - 0.02, 0.10 if MALE else 0.075, True)
    rod("spine_03", c + V(-0.05, 0.02, 0.17), c + V(0.07, 0.02, -0.17), 0.062, 0.050, LEATHER, 14)
    for i in range(4):
        q = c + V(-0.055 + 0.026 * (i % 2), 0.005 + 0.028 * (i // 2), 0.16)
        rod("spine_03", q, q + V(-0.035, 0, 0.12), 0.007, 0.007, DARK, 6)
        rod("spine_03", q + V(-0.032, 0, 0.11), q + V(-0.046, 0, 0.155), 0.017, 0.004, GLOW, 6)


def controller():
    """Mage: long coat to the ankles, deep hood or horned crown, orbs in orbit behind the shoulders."""
    boots(BOOT, 0.45, TRIM)
    cuffs(COAT, 0.05, 0.030)
    jacket(COAT, 0.95, belt - 0.02, 0.0, 0.022, 0.0)
    skirt(0.16, 0.345, COAT, gap=0.30, folds=8, deep=0.020, nv=9)
    skirt(0.19, 0.375, TEAM, gap=2.55, folds=10, deep=0.012, nu=10, nv=9)  # back panel in team colour
    plate("pelvis", front(0, belt - 0.21, 0.060), (0.15, 0.014, 0.42), TEAM, taper=0.85, curve=0.012, bevel=0.005)
    plate("pelvis", front(0, belt - 0.10, 0.072), (0.034, 0.010, 0.11), GLOW, bevel=0.004)
    shell(lambda z, c: abs(c.z - belt - 0.015) < 0.045 and z in ("pelvis", "spine_01", "spine_02", "thigh"), 0.040, LEATHER, 0.012, 0.35)
    plate("pelvis", front(0, belt + 0.01, 0.060), (0.085, 0.022, 0.085), TRIM, rot=(0, math.pi / 4, 0), bevel=0.008)
    plate("spine_03", front(0, cz - 0.03, 0.040), (0.016, 0.012, 0.26), TRIM, bevel=0.003)
    ball("spine_03", front(0, cz + 0.02, 0.045), 0.032, GLOW, (1, 0.6, 1), 12)
    ring("spine_03", front(0, cz + 0.02, 0.048), 0.042, 0.009, TRIM, "Y", 18)
    if MALE:
        mantle(TEAM, 1.16, 0.20, 9)
        hood(COAT, 1.10, 0.11)
        ball("Head", (0, face + 0.045, eye - 0.01), 0.098, SKIN, (0.92, 0.55, 1.15), 14)
        for sx in (-1, 1):
            plate("Head", (sx * 0.034, face - 0.016, eye - 0.004), (0.040, 0.012, 0.013), GLOW, rot=(0, sx * -0.30, 0), bevel=0.004)
        arcs = [(-0.30, 0.22, 0.10, 0.052), (0.0, 0.30, 0.30, 0.062), (0.30, 0.22, 0.10, 0.052)]
    else:
        mantle(COAT, 1.04, 0.13, 7)
        collar(TEAM, 0.21, 0.125, gap=0.95, lean=0.085)
        cap(0.012, lambda d: d.z < 0.0 - 0.9 * max(0, d.y) or d.y < -0.60 and d.z < 0.55, HAIR, 0.014)
        for i in range(12):
            a = -1.25 + 2.5 * i / 11
            lock("Head", (math.sin(a) * rad * 0.98, midy + 0.02 + math.cos(a) * 0.085, eye + 0.035), (math.sin(a) * 0.30, 0.42, -1), 0.30, 0.036, HAIR, 0.15, n=6)
        visor(GLOW, 0.016, 0.96)
        ring("Head", (0, midy - 0.004, eye + 0.075), rad + 0.016, 0.014, TRIM, seg=26, squash=1.14)
        for sx in (-1, 1):
            lock("Head", (sx * (rad + 0.004), midy - 0.015, eye + 0.085), (sx * 0.95, 0.10, 0.45), 0.20, 0.040, TRIM, -0.85, n=7)
        ring("spine_03", (0, 0.25, cz + 0.10), 0.27, 0.011, GLOW, "Y", 40)
        ring("spine_03", (0, 0.25, cz + 0.10), 0.225, 0.006, TRIM, "Y", 36)
        arcs = [(-0.27, 0.25, 0.10, 0.032), (0.27, 0.25, 0.10, 0.032), (0.0, 0.25, 0.37, 0.036)]
    for x, y, z, r in arcs:
        ball("spine_03", (x, y, cz + z), r, GLOW, seg=12)
        ring("spine_03", (x, y, cz + z), r * 1.45, r * 0.13, TRIM, "X" if x else "Y", 20)


def sentinel():
    """A walking wall: layered plate, huge shoulders, a tower shield on the back."""
    boots(STEEL, 0.80, TEAM)
    knees(TEAM, 1.2)
    cuffs(STEEL, 0.15, 0.030)
    shell(lambda z, c: z in ("spine_01", "spine_02", "spine_03", "clavicle", "neck_01", "upperarm") and c.z > belt + 0.10 and abs(c.x) < w * 1.30, 0.026, STEEL, 0.020, 0.25)
    plate("spine_03", front(0, cz - 0.01, 0.050), (w * 1.95, 0.065, 0.30), TEAM, taper=0.70, curve=0.070, bevel=0.018, cuts=5)
    plate("spine_03", front(0, cz + 0.01, 0.100), (0.11, 0.018, 0.11), DARK, rot=(0, math.pi / 4, 0), bevel=0.010)
    plate("spine_03", front(0, cz + 0.01, 0.112), (0.070, 0.014, 0.070), GLOW, rot=(0, math.pi / 4, 0), bevel=0.006)
    for k in range(2):
        plate("spine_01" if k else "spine_02", front(0, cz - 0.215 - 0.085 * k, 0.034), (w * (1.45 - 0.10 * k), 0.040, 0.090), STEEL if k else DARK, curve=0.045, bevel=0.012)
    belt_kit((), DARK)
    for s in "lr":
        t, k, sx = B["thigh_" + s][0], B["calf_" + s][0], side_of(s)
        p = t.lerp(k, 0.30)
        plate("thigh_" + s, front(p.x, p.z, 0.028), (0.165, 0.040, 0.25), STEEL, taper=0.80, curve=0.045, bevel=0.014)
        plate("thigh_" + s, (t.x + sx * 0.125, t.y, belt - 0.14), (0.045, 0.21, 0.24), TEAM, rot=(0, sx * -0.16, 0), bevel=0.016)
        pauldron(s, TEAM, 0.175 if MALE else 0.145, 3, 0.045)
    collar(STEEL, 0.095, 0.125, gap=0.65, lean=0.030)
    cap(0.026, lambda d: d.z < -0.80 or d.y < -0.60 and (-0.36 < d.z < -0.02 or d.z < 0 and abs(d.x) < 0.20), STEEL if MALE else COAT, 0.016, 24)
    fy = midy - (back_y - min(hy)) / 2 - 0.030
    plate("Head", (0, fy + 0.012, eye + 0.002), (rad * 2.05, 0.030, 0.052), DARK, curve=0.052, bevel=0.008, cuts=5)
    plate("Head", (0, fy - 0.006, eye + 0.002), (rad * 1.75, 0.014, 0.024), GLOW, curve=0.046, bevel=0.003, cuts=5)
    plate("Head", (0, fy + 0.010, eye - 0.062), (0.040, 0.030, 0.10), DARK, bevel=0.006)
    if MALE:  # crest along the helmet
        for i in range(6):
            a = -0.75 + 0.36 * i
            plate("Head", skull + V(0, math.sin(a) * 0.135, math.cos(a) * 0.175), (0.030, 0.085, 0.075), TEAM, rot=(-a, 0, 0), bevel=0.010)
    else:  # swept wings on the helmet and a thick braid
        for sx in (-1, 1):
            for i in range(3):
                plate("Head", (sx * (rad + 0.036), midy + 0.045 + 0.028 * i, eye + 0.045 + 0.050 * i), (0.014, 0.17, 0.036), TRIM if i % 2 else TEAM, rot=(0.55 + 0.16 * i, 0, sx * -0.18), bevel=0.005)
        for i in range(9):
            lock("Head" if i < 3 else "spine_03", (0.0, back_y + 0.022 + 0.008 * i, eye - 0.07 - 0.050 * i), (0.5 * (-1) ** i, 0.25, -1), 0.085, 0.040, HAIR, 0.2, n=3)
    z, k = cz - 0.13, 1.0 if MALE else 0.86
    y = front(0, cz, 0.0, True).y + 0.115
    plate("spine_03", (0, y, z), (0.52 * k, 0.034, 0.80 * k), TEAM, curve=-0.055, bevel=0.012, cuts=7)
    plate("spine_03", (0, y + 0.022, z), (0.40 * k, 0.026, 0.66 * k), STEEL, curve=-0.042, bevel=0.010, cuts=5)
    plate("spine_03", (0, y + 0.044, z + 0.02), (0.15 * k, 0.016, 0.15 * k), DARK, rot=(0, math.pi / 4, 0), bevel=0.008)
    plate("spine_03", (0, y + 0.054, z + 0.02), (0.085 * k, 0.014, 0.085 * k), GLOW, rot=(0, math.pi / 4, 0), bevel=0.006)
    for dz in (-0.25, 0.25):
        plate("spine_03", (0, y + 0.040, z + dz * k), (0.26 * k, 0.014, 0.020), TRIM, curve=-0.020, bevel=0.004)


globals()[ROLE]()
hero = finish()

# ---- rifle: its own node, held by the viewer at the right hand. Barrel along -Y, grip at the origin.
pieces = []


def gun(size, at, m=DARK, bevel=0.005, rot=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=(rot, 0, 0))
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    o.data.materials.append(m)
    apply(o, "BEVEL", width=bevel, segments=2)
    pieces.append(o)


for size, at, kw in (((0.034, 0.07, 0.11), (0, 0.015, -0.02), dict(rot=-0.25)), ((0.046, 0.36, 0.075), (0, -0.10, 0.065), {}), ((0.040, 0.26, 0.05), (0, -0.38, 0.07), dict(m=TEAM)),
                     ((0.020, 0.26, 0.020), (0, -0.60, 0.078), {}), ((0.032, 0.07, 0.032), (0, -0.74, 0.078), {}), ((0.030, 0.075, 0.17), (0, -0.14, -0.045), dict(rot=0.18)),
                     ((0.036, 0.22, 0.055), (0, 0.19, 0.055), {}), ((0.040, 0.035, 0.12), (0, 0.30, 0.035), dict(m=TEAM)), ((0.024, 0.08, 0.03), (0, -0.07, 0.11), {}),
                     ((0.036, 0.13, 0.045), (0, -0.07, 0.137), {}), ((0.050, 0.16, 0.008), (0, -0.36, 0.098), dict(m=GLOW, bevel=0.002))):
    gun(size, at, **kw)
bpy.ops.object.select_all(action="DESELECT")
for o in pieces:
    o.select_set(True)
bpy.context.view_layer.objects.active = pieces[0]
bpy.ops.object.join()
rifle = bpy.context.object
rifle.name = "Rifle"
c = rifle.data.color_attributes.new("Col", "FLOAT_COLOR", "CORNER")
for x in c.data:
    x.color = (1, 1, 1, 1)
rifle.data.color_attributes.active_color = c

# ---- clips as NLA tracks
ad = arm.animation_data_create()
for name in CLIPS:
    a = bpy.data.actions[name]
    tr = ad.nla_tracks.new()
    tr.name = name
    st = tr.strips.new(name, int(a.frame_range[0]), a)
    if not st.action_slot and a.slots:
        st.action_slot = a.slots[0]
bpy.ops.export_scene.gltf(filepath=os.path.abspath(OUT), export_format="GLB", export_animation_mode="NLA_TRACKS", export_yup=True, export_apply=False,
                          export_optimize_animation_size=True, export_def_bones=False, export_vertex_color="ACTIVE")
print("HERO", ROLE, KIND, "tris", tris(hero), "bytes", os.path.getsize(OUT))

if PREVIEW:
    for tr in ad.nla_tracks:
        tr.mute = True
    a = bpy.data.actions["Pistol_Aim_Neutral"]
    ad.action = a
    if a.slots:
        ad.action_slot = a.slots[0]
    S.frame_set(int(a.frame_range[0]) + 5)
    bpy.context.view_layer.update()
    rifle.location = arm.matrix_world @ arm.pose.bones["hand_r"].matrix.translation + V(0, -0.07, 0)
    col = (0.02, 0.36, 0.44) if MALE else (0.75, 0.13, 0.04)
    t = TEAM.node_tree
    mx = t.nodes.new("ShaderNodeVectorMath")
    mx.operation = "MULTIPLY"
    mx.inputs[1].default_value = col
    t.links.new(next(n for n in t.nodes if n.type == "VERTEX_COLOR").outputs[0], mx.inputs[0])
    t.links.new(mx.outputs[0], next(n for n in t.nodes if n.type == "BSDF_PRINCIPLED").inputs["Base Color"])
    g = next(n for n in GLOW.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    g.inputs["Emission Color"].default_value, g.inputs["Emission Strength"].default_value = (*(min(1, x * 1.6 + 0.1) for x in col), 1), 6
    bpy.ops.mesh.primitive_plane_add(size=30)
    bpy.context.object.data.materials.append(mat("Floor", (0.3, 0.29, 0.28), 0.7))
    for e, rot, k in ((4.0, (0.75, 0, -0.7), (1, 0.85, 0.7)), (2.2, (1.1, 0, 2.6), (0.55, 0.75, 1))):
        l = bpy.data.objects.new("s", bpy.data.lights.new("s", "SUN"))
        l.data.energy, l.rotation_euler, l.data.color = e, rot, k
        S.collection.objects.link(l)
    S.world.use_nodes = True
    next(n for n in S.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.16, 0.2, 0.26, 1)
    cam = bpy.data.objects.new("c", bpy.data.cameras.new("c"))
    S.collection.objects.link(cam)
    S.camera = cam
    S.view_settings.view_transform = "AgX"
    S.cycles.samples, S.cycles.use_denoising = 24, True
    S.render.resolution_x, S.render.resolution_y = 520, 700
    for tag, at, lens in (("front", (1.75, -2.9, 1.75), 46), ("back", (-1.9, 2.8, 2.1), 46), ("high", (1.6, -2.2, 4.2), 55)):
        cam.location = at
        cam.rotation_euler = (V(0.0, 0.0, 0.98) - cam.location).to_track_quat("-Z", "Y").to_euler()
        cam.data.lens = lens
        S.render.filepath = os.path.abspath(PREVIEW.replace(".png", "_%s.png" % tag))
        bpy.ops.render.render(write_still=True)

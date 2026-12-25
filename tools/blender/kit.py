"""Generate SwingPoint's original hard-surface tactical prop kit (kit.glb) and render a preview.

Run inside Blender (Blender 5.3+):
    exec(open(r'<repo>/tools/blender/kit.py', encoding='utf8').read())

All geometry is original, built procedurally with bmesh in a dedicated scene
('SwingpointKit'), exported without Draco/animations/cameras/lights, and previewed
to the scratch folder before returning to the user's original scene.
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix

REPO_ROOT = r'C:\Users\murat\OneDrive\Documents\swingpoint-dashboard\repo'
OUT_GLB = os.path.join(REPO_ROOT, 'public', 'models', 'kit.glb')
OUT_PREVIEW = r'C:\Users\murat\.gemini\antigravity\brain\1a094667-3f8c-46f8-bcdf-d6bd28b25558\scratch\kit_preview.png'

# Save user's active scene to restore at the end
_prev_scene = bpy.context.window.scene

# Ensure Object Mode if something is active in Edit Mode
if bpy.context.active_object and bpy.context.active_object.mode != 'OBJECT':
    bpy.ops.object.mode_set(mode='OBJECT')

# Work in a dedicated scene so the user's scene stays untouched
scene = bpy.data.scenes.get('SwingpointKit') or bpy.data.scenes.new('SwingpointKit')
bpy.context.window.scene = scene

for obj in list(scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)


def make_material(name, base_color, metallic=0.0, roughness=0.72, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat is None:
        mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None and emission_strength > 0.0:
        if 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
        elif 'Emission' in bsdf.inputs:
            bsdf.inputs['Emission'].default_value = (*emission, 1.0)
            if 'Emission Strength' in bsdf.inputs:
                bsdf.inputs['Emission Strength'].default_value = emission_strength
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return mat


MATS = [
    make_material('KitBody', (0.55, 0.45, 0.32), metallic=0.05, roughness=0.78),
    make_material('KitMetal', (0.12, 0.13, 0.15), metallic=0.60, roughness=0.42),
    make_material('KitPaint', (0.80, 0.35, 0.20), metallic=0.08, roughness=0.58),
    make_material('KitStone', (0.50, 0.48, 0.44), metallic=0.02, roughness=0.85),
    make_material('KitGlow', (1.0, 0.5, 0.2), metallic=0.0, roughness=0.30,
                  emission=(1.0, 0.5, 0.2), emission_strength=4.0),
]
MAT_INDEX = {m.name: i for i, m in enumerate(MATS)}


class PartBuilder:
    def __init__(self):
        self.bm = bmesh.new()

    def _finish_part(self, old_faces, mat_name):
        idx = MAT_INDEX[mat_name]
        for f in self.bm.faces:
            if f not in old_faces:
                f.material_index = idx

    def box(self, center, size, mat_name, bevel=0.0, rot_z=0.0):
        old_faces = set(self.bm.faces)
        mat = Matrix.Translation(center)
        if rot_z:
            mat = mat @ Matrix.Rotation(rot_z, 4, 'Z')
        mat = mat @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        if bevel > 0.0:
            vset = set(res['verts'])
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=bevel,
                offset_type='OFFSET',
                segments=1,
                profile=0.5,
                affect='EDGES',
                clamp_overlap=True,
            )
        self._finish_part(old_faces, mat_name)

    def cone(self, center, radius1, radius2, depth, segments, mat_name, rot_z=0.0):
        old_faces = set(self.bm.faces)
        mat = Matrix.Translation(center)
        if rot_z:
            mat = mat @ Matrix.Rotation(rot_z, 4, 'Z')
        bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=segments,
            radius1=radius1,
            radius2=radius2,
            depth=depth,
            matrix=mat,
        )
        self._finish_part(old_faces, mat_name)

    def build_object(self, name):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.get(name)
        if mesh is not None:
            mesh.clear_geometry()
        else:
            mesh = bpy.data.meshes.new(name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        orig_indices = [p.material_index for p in mesh.polygons]
        used_indices = sorted(set(orig_indices))
        remap = {}
        mesh.materials.clear()
        for new_i, old_i in enumerate(used_indices):
            mesh.materials.append(MATS[old_i])
            remap[old_i] = new_i
        for p, old_i in zip(mesh.polygons, orig_indices):
            p.material_index = remap[old_i]

        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        obj.location = (0.0, 0.0, 0.0)
        scene.collection.objects.link(obj)
        return obj


def build_crate():
    b = PartBuilder()
    # Body box (.92^3, bevel .02, KitBody)
    b.box((0, 0, 0.5), (0.92, 0.92, 0.92), 'KitBody', bevel=0.02)
    # 12 edge frame bars .09 thick (KitMetal)
    t = 0.09
    e = 0.5 - t / 2.0
    for sx in (-e, e):
        for sy in (-e, e):
            b.box((sx, sy, 0.5), (t, t, 1.0), 'KitMetal')
    for sz in (t / 2.0, 1.0 - t / 2.0):
        for sy in (-e, e):
            b.box((0, sy, sz), (1.0, t, t), 'KitMetal')
        for sx in (-e, e):
            b.box((sx, 0, sz), (t, 1.0 - 2 * t, t), 'KitMetal')
    # Mid side band z=.5 (.94x.94x.06, KitMetal)
    b.box((0, 0, 0.5), (0.94, 0.94, 0.06), 'KitMetal')
    # Small glow pip on -Y face (becomes +Z front in three.js)
    b.box((0, -0.475, 0.72), (0.22, 0.025, 0.06), 'KitGlow')
    return b.build_object('kit_crate')


def build_pillar():
    b = PartBuilder()
    # Base slab z .04 (1x1x.08 KitStone)
    b.box((0, 0, 0.04), (1.0, 1.0, 0.08), 'KitStone')
    # Shaft (.82x.82x.86, bevel .06, KitStone)
    b.box((0, 0, 0.51), (0.82, 0.82, 0.86), 'KitStone', bevel=0.06)
    # Mid ring (.88x.88x.04, KitMetal)
    b.box((0, 0, 0.50), (0.88, 0.88, 0.04), 'KitMetal')
    # Capital z .955 (1.06x1.06x.09, KitMetal)
    b.box((0, 0, 0.955), (1.06, 1.06, 0.09), 'KitMetal')
    return b.build_object('kit_pillar')


def build_lamp():
    b = PartBuilder()
    # Origin = wall-contact centre, light faces -Y (three.js +Z)
    b.box((0, -0.03, 0.0), (0.62, 0.06, 0.38), 'KitMetal')
    b.box((0, -0.16, 0.15), (0.66, 0.26, 0.06), 'KitMetal')
    # Mounting collar linking backplate to emissive diffuser
    b.box((0, -0.08, 0.0), (0.50, 0.08, 0.22), 'KitMetal')
    b.box((0, -0.12, 0.0), (0.50, 0.04, 0.22), 'KitGlow')
    return b.build_object('kit_lamp')


def build_barrel():
    b = PartBuilder()
    # 16-seg cylinder r .32 h .92 (z 0..0.92, KitPaint)
    b.cone((0, 0, 0.46), 0.32, 0.32, 0.92, 16, 'KitPaint')
    # Rim rings r .335 h .05 at z .1/.46/.86 (KitMetal)
    for z in (0.10, 0.46, 0.86):
        b.cone((0, 0, z), 0.335, 0.335, 0.05, 16, 'KitMetal')
    # Lid r .27 h .02 at z .925 (KitMetal)
    b.cone((0, 0, 0.925), 0.27, 0.27, 0.02, 16, 'KitMetal')
    return b.build_object('kit_barrel')


def build_pylon():
    b = PartBuilder()
    rot = math.pi / 4.0
    # Base plate (.62x.62x.06 KitMetal)
    b.box((0, 0, 0.03), (0.62, 0.62, 0.06), 'KitMetal')
    # 4-seg tapered body r1 .34 -> r2 .2 h .8 rotated 45 deg (KitMetal)
    b.cone((0, 0, 0.46), 0.34, 0.20, 0.80, 4, 'KitMetal', rot_z=rot)
    # Glow band 4-seg r .23 h .07 at z .62 (KitGlow)
    b.cone((0, 0, 0.62), 0.265, 0.255, 0.07, 4, 'KitGlow', rot_z=rot)
    # Cap cone r1 .24 -> .05 h .14 at z .87 (KitStone)
    b.cone((0, 0, 0.87), 0.24, 0.05, 0.14, 4, 'KitStone', rot_z=rot)
    return b.build_object('kit_pylon')


pieces = [build_crate(), build_pillar(), build_lamp(), build_barrel(), build_pylon()]

# Count triangles
tri_counts = {}
total_tris = 0
for obj in pieces:
    obj.data.calc_loop_triangles()
    t = len(obj.data.loop_triangles)
    tri_counts[obj.name] = t
    total_tris += t

# Export ONLY the 5 kit objects at world origin
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.object.select_all(action='DESELECT')
for obj in pieces:
    obj.select_set(True)
bpy.context.view_layer.objects.active = pieces[0]

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    use_selection=True,
    use_active_scene=True,
    export_apply=True,
    export_yup=True,
    export_materials='EXPORT',
    export_animations=False,
    export_cameras=False,
    export_lights=False,
)

glb_bytes = os.path.getsize(OUT_GLB)

# Arrange pieces for preview render (after export!)
offsets = [0.0, 1.6, 3.2, 4.8, 6.4]
for i, obj in enumerate(pieces):
    obj.location = (offsets[i], 0.0, 0.0)
pieces[0].scale = (1.4, 1.4, 1.4)
pieces[2].location = (3.2, 0.0, 0.65)

# Preview floor
floor_bm = bmesh.new()
bmesh.ops.create_cube(floor_bm, size=1.0, matrix=Matrix.Translation((3.2, 0.0, -0.02)) @ Matrix.Diagonal((12.0, 6.0, 0.04, 1.0)))
floor_mesh = bpy.data.meshes.new('PreviewFloor')
floor_bm.to_mesh(floor_mesh)
floor_bm.free()
floor_mat = make_material('PreviewFloorMat', (0.11, 0.14, 0.17), metallic=0.1, roughness=0.85)
floor_mesh.materials.append(floor_mat)
floor_obj = bpy.data.objects.new('PreviewFloor', floor_mesh)
scene.collection.objects.link(floor_obj)

# Preview camera (3/4 view framing all 5 pieces cleanly)
cam_data = bpy.data.cameras.new('PreviewCam')
cam_data.lens = 36.0
cam_obj = bpy.data.objects.new('PreviewCam', cam_data)
cam_obj.location = (2.6, -9.2, 3.0)
from mathutils import Vector
direction = Vector((3.2, 0.0, 0.55)) - cam_obj.location
cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

# Preview sun
sun_data = bpy.data.lights.new('PreviewSun', type='SUN')
sun_data.energy = 3.2
sun_data.color = (1.0, 0.92, 0.80)
sun_obj = bpy.data.objects.new('PreviewSun', sun_data)
sun_obj.rotation_euler = (math.radians(52), math.radians(10), math.radians(-32))
scene.collection.objects.link(sun_obj)

# Preview fill
fill_data = bpy.data.lights.new('PreviewFill', type='AREA')
fill_data.energy = 120.0
fill_data.color = (0.65, 0.82, 1.0)
fill_data.size = 6.0
fill_obj = bpy.data.objects.new('PreviewFill', fill_data)
fill_obj.location = (6.8, -4.5, 4.0)
fill_obj.rotation_euler = (Vector((3.2, 0.0, 0.5)) - fill_obj.location).to_track_quat('-Z', 'Y').to_euler()
scene.collection.objects.link(fill_obj)

# World color
world = bpy.data.worlds.get('SwingpointKitWorld') or bpy.data.worlds.new('SwingpointKitWorld')
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
if bg:
    bg.inputs[0].default_value = (0.045, 0.065, 0.09, 1.0)
    bg.inputs[1].default_value = 0.8
scene.world = world

# Render engine
for eng in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
    try:
        scene.render.engine = eng
        break
    except TypeError:
        continue

scene.render.resolution_x = 1280
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
os.makedirs(os.path.dirname(OUT_PREVIEW), exist_ok=True)
scene.render.filepath = OUT_PREVIEW
bpy.ops.render.render(write_still=True)

# Restore user's original scene so we don't disrupt their workspace
if _prev_scene and _prev_scene.name in bpy.data.scenes:
    bpy.context.window.scene = _prev_scene

result = {
    'tris': tri_counts,
    'total_tris': total_tris,
    'glb_path': OUT_GLB,
    'glb_bytes': glb_bytes,
    'preview_path': OUT_PREVIEW,
    'engine': scene.render.engine,
    'restored_scene': bpy.context.window.scene.name,
    'materials_per_piece': {o.name: [m.name for m in o.data.materials] for o in pieces},
}

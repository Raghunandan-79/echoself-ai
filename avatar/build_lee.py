"""Adapt the CC BY Infinite-Realities human scan for EchoSelf."""
from pathlib import Path
from math import cos, exp, pi, sin
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import bpy
import bmesh

root = Path(__file__).resolve().parents[1]
source = root / 'avatar/renders'
dest = root / 'public/avatars/lee'
dest.mkdir(exist_ok=True, parents=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.fbx(filepath=str(source / 'Head.fbx'))
face = next(obj for obj in scene.objects if obj.type == 'MESH')
for obj in list(scene.objects):
    if obj != face:
        bpy.data.objects.remove(obj, do_unlink=True)
face.name = 'Infinite-Realities face scan'
matrix = face.matrix_world.copy()
for vertex in face.data.vertices:
    point = matrix @ vertex.co
    vertex.co = ((point.x - .0001098) * 943.4, (point.y + .0005282) * 943.4,
                 (point.z - .0042300) * 943.4)
face.matrix_world.identity()

skin = bpy.data.materials.new('Scanned skin')
skin.use_nodes = True
nodes = skin.node_tree.nodes
links = skin.node_tree.links
bsdf = nodes.get('Principled BSDF')
bsdf.inputs['Roughness'].default_value = .53
bsdf.inputs['Subsurface Weight'].default_value = .07
for name, mode, channel in (
    ('lambertian.jpg', 'sRGB', 'Base Color'),
):
    image = bpy.data.images.load(str(source / name))
    image.scale(1536, 1536)
    image.filepath_raw = str(source / 'lee-albedo.jpg')
    image.file_format = 'JPEG'
    image.save()
    image.colorspace_settings.name = mode
    image.pack()
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    if channel == 'Normal':
        normal = nodes.new('ShaderNodeNormalMap')
        normal.inputs['Strength'].default_value = .43
        links.new(texture.outputs['Color'], normal.inputs['Color'])
        links.new(normal.outputs['Normal'], bsdf.inputs[channel])
    else:
        links.new(texture.outputs['Color'], bsdf.inputs[channel])
face.data.materials.clear()
face.data.materials.append(skin)

def material(name, rgb, roughness):
    result = bpy.data.materials.new(name)
    result.use_nodes = True
    shader = result.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (*rgb, 1)
    shader.inputs['Roughness'].default_value = roughness
    return result

shirt = material('Midnight jersey', (.036,.068,.11), .79)
face.data.materials.append(shirt)
face.data.materials.append(material('Ribbed collar', (.020,.039,.069), .8))
ivory = material('Enamel', (.69,.55,.44), .4)
cavity = material('Mouth interior', (.028,.004,.008), .9)
tongue_mat = material('Tongue', (.35,.062,.069), .56)
sclera = material('Sclera', (.53,.46,.40), .30)
iris = material('Deep hazel', (.121,.056,.024), .27)
pupil = material('Pupil', (.012,.007,.005), .23)
frames = material('Graphite eyewear', (.038,.036,.033), .32)

rig = bpy.data.objects.new('Head', None)
scene.collection.objects.link(rig)
face.parent = rig

bm = bmesh.new()
bm.from_mesh(face.data)
bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=.0004)
bmesh.ops.subdivide_edges(bm, edges=list(bm.edges), cuts=1, use_grid_fill=True)
for height in (-1.50,-1.63):
    bmesh.ops.bisect_plane(bm, geom=[*bm.verts,*bm.edges,*bm.faces],dist=.00001,
                          plane_co=(0,0,height),plane_no=(0,0,1))
bm.verts.index_update()
tree = BVHTree.FromBMesh(bm)

def depth(x, z):
    hit, *_ = tree.ray_cast(Vector((x,-8,z)), Vector((0,1,0)), 15)
    if hit is None:
        raise ValueError(f'Missing scan surface at {x}, {z}')
    return hit.y

mouth_z = .426
mouth_y = depth(0,mouth_z)
eyes = [(-.605,1.76),(.606,1.76)]
eye_depths = [depth(x,z) for x,z in eyes]
cut = []
for polygon in bm.faces:
    x,y,z = polygon.calc_center_median()
    # Give the bust a crew-neck top covering the scan's lower shoulders.
    if z < -1.50:
        polygon.material_index = 2 if z > -1.63 else 1
    if y > -.55:
        continue
    seam = mouth_z + .026 * (x/.425)**2
    if (x/.445)**2 + ((z-seam)/.027)**2 < 1:
        cut.append(polygon)
    if any(((x-ex)/.329)**2 + ((z-ez)/.129)**2 < 1 for ex,ez in eyes):
        cut.append(polygon)
bmesh.ops.delete(bm, geom=list(set(cut)), context='FACES_ONLY')
bm.to_mesh(face.data)
bm.free()

def ball(name, center, size, mat, parent=rig):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32,ring_count=16,location=center)
    obj = bpy.context.object
    obj.name = name
    obj.parent = parent
    obj.scale = size
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj

mouth = ball('Oral cavity', (0,mouth_y+.35,mouth_z-.105),(.49,.115,.293),cavity)
for i in range(-4,4):
    x = (i+.5)*.085
    ball('Upper tooth', (x,mouth_y+.185+.20*x*x,mouth_z-.025),
         (.049,.038,.052),ivory)
tongue = ball('Tongue', (0,mouth_y+.23,mouth_z-.238),(.268,.067,.051),tongue_mat)

def key(obj, name, move):
    if not obj.data.shape_keys:
        obj.shape_key_add(name='Basis')
    shape = obj.shape_key_add(name=name,from_mix=False)
    for v in shape.data:
        v.co = move(*v.co)
    shape.value = 0
    return shape

poses = {
    'aa':(.338,1,0), 'E':(.211,1.08,0), 'I':(.125,1.10,0),
    'O':(.246,.77,.091), 'U':(.116,.63,.118), 'RR':(.133,.84,.07),
    'nn':(.136,.96,0), 'SS':(.076,1.04,0), 'CH':(.141,.80,.055),
    'TH':(.143,1.01,0), 'FF':(.052,.98,0), 'DD':(.109,1.04,0),
    'kk':(.195,.94,0), 'PP':(0,.93,.025),
}
for name,(gap,width,rounding) in poses.items():
    def articulate(x,y,z):
        seam = mouth_z + .026 * min(1.4, (x/.425)**2)
        d = z - seam
        front = min(1.,max(0,(-y-.46)/.69))
        centre = max(0.,1.-(x/.47)**2) ** .63 * front
        jaw = exp(-(x/.82)**4-((d+.45)/.49)**2)*front
        area = exp(-(x/.54)**4-(d/.28)**2)*front
        lower = d < 0
        shift = gap * ((-.74 if lower else .26)*centre*exp(-(d/.24)**2) - (.37*jaw if lower else 0))
        if name == 'PP':
            shift += (.029 if lower else -.029) * centre * exp(-(d/.105)**2)
        return (x + x*(width-1)*area, y-rounding*area, z+shift)
    key(face,'viseme_'+name,articulate)
key(tongue,'viseme_TH',lambda x,y,z:(x,y-.85,z+2.2))
for index,((ex,ez),ey) in enumerate(zip(eyes,eye_depths)):
    side = 'Right' if index == 0 else 'Left'
    eye = ball('Eye '+side,(ex,ey+.166,ez),(.337,.157,.22),sclera)
    ring = ball('Iris '+side,(ex,ey+.008,ez),(.103,.026,.113),iris)
    dot = ball('Pupil '+side,(ex,ey-.017,ez),(.049,.015,.054),pupil)
    for part in (eye,ring,dot):
        key(part,'eyeBlink'+side,lambda x,y,z:(x,y+.55,z*.06))
    def lid_move(x,y,z):
        area = exp(-((x-ex)/.38)**4 - ((z-ez)/.24)**2) * min(1.,max(0,(-y-.5)/.65))
        return x,y-.04*area,z+(.127 if z<ez else -.128)*area
    key(face,'eyeBlink'+side,lid_move)
key(face,'browInnerUp',lambda x,y,z:(x,y,z+.11*exp(-(x/.68)**2-((z-2.02)/.20)**2)*min(1.,max(0,(-y-.5)/.67))))
key(face,'mouthSmile',lambda x,y,z:(x,y,z+.076*exp(-((abs(x)-.4)/.24)**2-((z-mouth_z)/.22)**2)*min(1.,max(0,(-y-.5)/.67))))

def glasses_piece(name, points, radius, closed=False):
    curve = bpy.data.curves.new(name,'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 2
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new('POLY')
    spline.points.add(len(points)-1)
    for point,(x,y,z) in zip(spline.points,points):
        point.co = (x,y,z,1)
    spline.use_cyclic_u = closed
    obj = bpy.data.objects.new(name,curve)
    scene.collection.objects.link(obj)
    obj.parent = rig
    curve.materials.append(frames)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target='MESH')

for sign in (-1,1):
    rims = []
    for i in range(64):
        angle = 2*pi*i/64
        cx, cz = cos(angle), sin(angle)
        x = sign*.62 + .435 * (1 if cx >= 0 else -1) * abs(cx)**.82
        z = 1.735 + .255 * (1 if cz >= 0 else -1) * abs(cz)**.84
        rims.append((x,-2.24 + .15*abs(x),z))
    glasses_piece('Eyewear rim',rims,.022,True)
    glasses_piece('Eyewear temple',[(sign*1.07,-2.07,1.83),(sign*1.39,-1.31,1.80),
                                   (sign*1.70,-.41,1.75),(sign*1.63,-.08,1.61)],.022)
glasses_piece('Eyewear bridge',[(-.185,-2.21,1.78),(-.10,-2.32,1.82),
                               (.10,-2.32,1.82),(.185,-2.21,1.78)],.021)

# The source is a bust. Keep the torso stable while the neck blends into
# the head joint. Facial parts and glasses follow the same head bone.
armature = bpy.data.armatures.new('Upper-body skeleton')
skeleton = bpy.data.objects.new('Lee skeleton', armature)
scene.collection.objects.link(skeleton)
bpy.context.view_layer.objects.active = skeleton
skeleton.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
chest = armature.edit_bones.new('Chest')
chest.head, chest.tail = (0,0,-3), (0,1,-3)
neck = armature.edit_bones.new('Neck')
neck.head, neck.tail, neck.parent = (0,0,-1.8), (0,1,-1.8), chest
head = armature.edit_bones.new('Head')
head.head, head.tail, head.parent = (0,0,-.86), (0,1,-.86), neck
bpy.ops.object.mode_set(mode='OBJECT')
def blend(value, low, high):
    fraction = min(1., max(0., (value-low)/(high-low)))
    return fraction*fraction*(3-2*fraction)
groups = {name:face.vertex_groups.new(name=name) for name in ('Chest','Neck','Head')}
for vertex in face.data.vertices:
    chest_weight = 1-blend(vertex.co.z,-2.2,-1.22)
    head_weight = blend(vertex.co.z,-1.51,-.42)
    for name, weight in (('Chest',chest_weight),('Head',head_weight),
                         ('Neck',max(0.,1-chest_weight-head_weight))):
        if weight > 0:
            groups[name].add([vertex.index], weight, 'REPLACE')
face.parent = skeleton
skin_armature = face.modifiers.new('Chest, neck and head deformation','ARMATURE')
skin_armature.object = skeleton
bpy.context.view_layer.update()
for part in list(rig.children):
    transform = part.matrix_world.copy()
    part.parent = skeleton
    part.parent_type = 'BONE'
    part.parent_bone = 'Head'
    part.matrix_world = transform
bpy.data.objects.remove(rig, do_unlink=True)
skeleton.show_in_front = True

def aim(obj, target):
    obj.rotation_euler = (Vector(target) - obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.object.camera_add(location=(0, -21, .5))
camera = bpy.context.object
aim(camera, (0, 0, .5))
scene.camera = camera
camera.data.type = 'ORTHO'
camera.data.ortho_scale = 8.9
for name, position, power, size, color in [
    ('Softbox', (-5,-9,7), 2200, 8, (1,.85,.75)),
    ('Fill', (5,-7,1), 880, 7, (.71,.84,1)),
    ('Hair light', (1,4,6), 2450, 6, (.55,.74,1)),
]:
    bpy.ops.object.light_add(type='AREA', location=position)
    light = bpy.context.object
    light.name = name
    light.data.energy = power
    light.data.shape = 'DISK'
    light.data.size = size
    light.data.color = color
    aim(light,(0,0,0))
scene.world = bpy.data.worlds.new('Portrait studio')
scene.world.color = (.13,.17,.2)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 14
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.render.filepath = str(dest / 'lee.png')
scene.view_settings.view_transform = 'AgX'
for obj in scene.objects:
    obj.select_set(obj.type in {'MESH','ARMATURE'})
bpy.context.view_layer.objects.active = face
bpy.ops.export_scene.gltf(filepath=str(dest/'lee.glb'),export_format='GLB',use_selection=True,
                         export_animations=False,export_morph=True,export_morph_normal=False,
                         export_image_format='JPEG',export_jpeg_quality=88)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'avatar/Lee.blend'))
bpy.ops.render.render(write_still=True)


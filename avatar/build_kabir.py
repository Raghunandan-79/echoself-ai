"""Render a photograph-textured facial rig and pack its poses into a 2D atlas."""
from pathlib import Path
from math import exp, sqrt
from tempfile import TemporaryDirectory

import bpy
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / "public" / "avatars"
WIDTH, HEIGHT = 256, 128
LEFT, TOP = 518, 707
# The atlas indices are consumed by speechPose in src/lib/speech-motion.ts.
# gap, width, upper teeth, tongue
POSES = {
    0: ("Rest", 0, 1, 0, 0),
    1: ("Soft consonant", 8, .94, 0, 0),
    2: ("Rounded O", 23, .70, 2, 0),
    3: ("Open E", 21, 1, 8, 0),
    4: ("Lower lip against teeth", 7, .88, 5, 0),
    5: ("Sibilant", 11, .96, 7, 0),
    6: ("Wide vowel", 16, 1.02, 8, 0),
    7: ("Broad O", 29, .77, 3, 0),
    8: ("Open AH", 33, .93, 8, 6),
    10: ("EH", 19, .93, 6, 0),
    13: ("AA", 29, .96, 7, 3),
    14: ("Pursed OO", 12, .57, 0, 0),
    19: ("Light vowel", 13, .92, 3, 0),
    20: ("Middle vowel", 24, .94, 6, 2),
    21: ("Bilabial closure", 0, .91, 0, 0),
    22: ("Tongue consonant", 15, .92, 4, 8),
    23: ("Rounded consonant", 13, .71, 4, 0),
}
# Each bank renders the same rig at a different opening. Sampling complete
# renders avoids a cross-fade that would show two mouths over one another.
LEVELS = (1.0, .42, .70)
FRAMES = 32 * len(LEVELS)

def pose_level(frame):
    index = frame % 32
    return 1.0 if index == 21 else LEVELS[frame // 32]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
photo = bpy.data.images.load(str(ASSETS / "kabir.png"))
photo.pack()

def emission(name, color):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    nodes = material.node_tree.nodes
    shader = nodes.new("ShaderNodeEmission")
    shader.inputs["Color"].default_value = (*color, 1)
    material.node_tree.links.new(shader.outputs[0], nodes.get("Material Output").inputs[0])
    return material, shader

skin, shader = emission("Kabir portrait projection", (1, 1, 1))
texture = skin.node_tree.nodes.new("ShaderNodeTexImage")
texture.image = photo
skin.node_tree.links.new(texture.outputs["Color"], shader.inputs["Color"])

def mesh(name, vertices, faces, material):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    data.materials.append(material)
    return obj

def seam(x):
    u = (x - 646) / 103
    return 759 + 11 * (1 - min(1, abs(u)) ** 1.7) + .65 * u

# The two textured surfaces meet at the original lip seam. Opening them
# exposes the oral cavity below without stretching original lip pixels across it.
for upper in (True, False):
    vertices, faces = [], []
    for j in range(33):
        for i in range(129):
            x = LEFT - 2 + i * 260 / 128
            start, end = (TOP - 2, seam(x)) if upper else (seam(x), TOP + HEIGHT + 2)
            y = start + (end - start) * j / 32
            vertices.append((x - LEFT, TOP + HEIGHT - y, 1))
            if i and j:
                k = len(vertices) - 1
                faces.append((k-130, k-129, k, k-1))
    obj = mesh("Upper lip and skin" if upper else "Lower lip and skin", vertices, faces, skin)
    uv = obj.data.uv_layers.new()
    for loop in obj.data.loops:
        x, y, _ = vertices[loop.vertex_index]
        uv.data[loop.index].uv = ((x + LEFT) / 1254, (y + 1254 - TOP - HEIGHT) / 1254)
    obj.shape_key_add(name="Basis")
    for frame, (name, gap, width, _, _) in POSES.items():
        if not frame:
            continue
        pose = obj.shape_key_add(name=name, from_mix=False)
        for vertex, (x, y, z) in zip(pose.data, vertices):
            px, py = x + LEFT, TOP + HEIGHT - y
            u = (px - 646) / 103
            distance = abs(py - seam(px))
            profile = max(0, 1-u*u) ** (.63 if width > .8 else 1.22)
            horizontal = max(0, 1-(abs(u)/1.21)**8) * exp(-(distance/27)**2)
            extent = (py - TOP) / HEIGHT
            edge = min(1, max(0, min(extent, 1-extent) * 11))
            horizontal *= edge
            vertical = gap * profile * exp(-(distance / (24 if upper else 32))**2) * edge
            vertex.co = (x + u * 103 * (width - 1) * horizontal,
                         y + vertical * (.27 if upper else -.73), z)
        for bank in range(len(LEVELS)):
            center = frame + bank * 32 + 1
            for index in (center - 1, center, center + 1):
                pose.value = LEVELS[bank] if index == center and frame != 21 else int(index == center)
                pose.keyframe_insert("value", frame=index)

cavity, cavity_shader = emission("Oral cavity", (.021, .004, .006))
nodes = cavity.node_tree.nodes
position = nodes.new("ShaderNodeTexCoord")
axes = nodes.new("ShaderNodeSeparateXYZ")
ramp = nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = .25
ramp.color_ramp.elements[0].color = (.076, .015, .021, 1)
ramp.color_ramp.elements[1].position = .57
ramp.color_ramp.elements[1].color = (.017, .003, .005, 1)
cavity.node_tree.links.new(position.outputs["Generated"], axes.inputs[0])
cavity.node_tree.links.new(axes.outputs["Y"], ramp.inputs[0])
cavity.node_tree.links.new(ramp.outputs[0], cavity_shader.inputs["Color"])
mesh("Cavity", [(0,0,-3), (256,0,-3), (256,128,-3), (0,128,-3)], [(0,1,2,3)], cavity)

enamel, enamel_shader = emission("Enamel", (.55, .43, .34))
nodes = enamel.node_tree.nodes
normal = nodes.new("ShaderNodeNewGeometry")
direction = nodes.new("ShaderNodeVectorMath")
direction.operation = "DOT_PRODUCT"
direction.inputs[1].default_value = (-.32, .34, .72)
ramp = nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].color = (.21, .13, .094, 1)
ramp.color_ramp.elements[1].color = (.58, .47, .38, 1)
enamel.node_tree.links.new(normal.outputs["Normal"], direction.inputs[0])
enamel.node_tree.links.new(direction.outputs["Value"], ramp.inputs[0])
enamel.node_tree.links.new(ramp.outputs[0], enamel_shader.inputs["Color"])
tongue_color, _ = emission("Tongue", (.26, .055, .047))
def sphere(name, material, scale):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12)
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    obj.data.materials.append(material)
    return obj

teeth = []
tooth_widths = (12, 13, 15, 17, 20, 20, 17, 15, 13, 12)
for width in tooth_widths:
    bpy.ops.mesh.primitive_cube_add(size=1)
    tooth = bpy.context.object
    tooth.name = "Upper tooth"
    tooth.dimensions = (width, 20, 8)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel = tooth.modifiers.new("Rounded enamel edges", "BEVEL")
    bevel.width = 3
    bevel.segments = 4
    tooth.data.materials.append(enamel)
    teeth.append(tooth)
tongue = sphere("Tongue", tongue_color, (43, 12, .25))
for frame in range(FRAMES):
    _, gap, width, show_teeth, show_tongue = POSES.get(frame % 32, POSES[0])
    level = pose_level(frame)
    gap *= level
    width = 1 - (1 - width) * level
    show_teeth *= level
    show_tongue *= level
    next_edge = -sum(tooth_widths)/2
    for tooth, width_px in zip(teeth, tooth_widths):
        spread = next_edge + width_px/2
        next_edge += width_px
        x = 646 + spread * min(1, width + .16)
        top_edge = seam(x) - gap * .27 * sqrt(max(0, 1-(spread / 104)**2))
        tooth.scale.x = min(1, width + .16)
        depth = show_teeth * (1 - .45*(abs(spread)/83)**2)
        tooth.location = (x - LEFT, TOP + HEIGHT - top_edge + 10 - depth, -5)
        tooth.hide_render = not show_teeth
        tooth.keyframe_insert("location", frame=frame+1)
        tooth.keyframe_insert("scale", frame=frame+1)
        tooth.keyframe_insert("hide_render", frame=frame+1)
    tongue.location = (646 - LEFT, TOP + HEIGHT - 770 - gap*.73 - 12 + show_tongue, -2)
    tongue.hide_render = not show_tongue
    tongue.keyframe_insert("location", frame=frame+1)
    tongue.keyframe_insert("hide_render", frame=frame+1)

bpy.ops.object.camera_add(location=(128, 64, 300))
scene.camera = bpy.context.object
scene.camera.data.type = "ORTHO"
scene.camera.data.ortho_scale = 256
scene.camera.data.clip_end = 400
scene.render.engine = "CYCLES"
scene.cycles.samples = 8
scene.render.resolution_x = WIDTH
scene.render.resolution_y = HEIGHT
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.frame_end = FRAMES
scene.frame_set(3)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / "avatar" / "Kabir.blend"))

rows = FRAMES // 8
grid = np.empty((HEIGHT*rows, WIDTH*8, 4), dtype=np.float32)
# Reload as PNG bytes, then use one color transform when writing the packed atlas.
with TemporaryDirectory(dir=ROOT / "avatar") as work:
    tiles = {}
    indices = [bank * 32 + index for bank in range(len(LEVELS))
               for index in POSES if bank == 0 or index not in (0, 21)]
    for index in indices:
        scene.frame_set(index+1)
        scene.render.filepath = str(Path(work) / f"{index}.png")
        bpy.ops.render.render(write_still=True)
        tile = bpy.data.images.load(scene.render.filepath)
        pixels = np.empty(WIDTH*HEIGHT*4, dtype=np.float32)
        tile.pixels.foreach_get(pixels)
        bpy.data.images.remove(tile)
        tiles[index] = pixels.reshape(HEIGHT, WIDTH, 4)
    for index in range(FRAMES):
        row = rows-1-index//8
        col = index%8
        grid[row*HEIGHT:(row+1)*HEIGHT, col*WIDTH:(col+1)*WIDTH] = tiles.get(index, tiles[0])
atlas = bpy.data.images.new("Kabir lip poses", width=WIDTH*8, height=HEIGHT*rows)
atlas.pixels.foreach_set(grid.ravel())
atlas.filepath_raw = str(ASSETS / "kabir-lip-motion.png")
atlas.file_format = "PNG"
atlas.save()
print(f"Rendered {len(indices)} poses to {atlas.filepath_raw}")


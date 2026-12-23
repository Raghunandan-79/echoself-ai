"""Run inside Blender in background mode."""
from pathlib import Path
import math
import bpy

root = Path(__file__).resolve().parents[1]
def validate(label):
    keys = {k.name: k for obj in bpy.context.scene.objects
            if obj.type == 'MESH' and obj.data.shape_keys
            for k in obj.data.shape_keys.key_blocks}
    assert len([n for n in keys if n.startswith('viseme_')]) == 14, list(keys)
    assert {'eyeBlinkLeft', 'eyeBlinkRight', 'mouthSmile', 'browInnerUp'} <= keys.keys()
    for name, key in keys.items():
        if not name.startswith('viseme_'):
            continue
        moves = [(a.co-b.co).length for a,b in zip(key.data,key.relative_key.data)]
        assert all(map(math.isfinite,moves)) and max(moves)>0, name
    print(label, '14 moving visemes and expression controls verified')

bpy.ops.wm.open_mainfile(filepath=str(root/'avatar/Iman.blend'))
validate('Blend')
scene = bpy.context.scene
assert any(s.type=='SOUND' and s.sound.packed_file for s in scene.sequence_editor.strips)
mouth = bpy.data.objects['Iman'].data.shape_keys.key_blocks
animated = set()
for f in range(1, scene.frame_end+1):
    scene.frame_set(f)
    animated.update(k.name for k in mouth if k.name.startswith('viseme_') and k.value>.5)
assert len(animated)>=6, animated
print(scene.frame_end, 'frames, active shapes:', sorted(animated))
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(root/'public/avatars/iman/iman.glb'))
validate('GLB')
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=str(root/'unity/Assets/AIAvatar/Models/Iman.fbx'))
validate('FBX')

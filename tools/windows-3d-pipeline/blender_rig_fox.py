"""
Fox Lander — Blender Headless Auto-Rig & 7-Action Animator for Tall Slender A-Pose Fox (.glb)
---------------------------------------------------------------------------------------------
Takes a static A-pose fox .glb (exported by TRELLIS + blender_bake_glb.py), builds a proportional
armature tailored to our tall slender hand-drawn fox proportions, binds weights automatically,
authors all 7 looping NLA animation clips expected by js/scene3d.js, and exports an animated .glb.

7 Animation Clips Exported (matched by js/scene3d.js THREE.AnimationMixer):
  1. idle_stand     — upright bipedal standing idle with gentle breathing & tail wag
  2. walk_quadruped — torso pitches forward onto all fours for diagonal quadrupedal trot
  3. lie_down       — limbs tucked, resting flat on belly with gentle head look-around
  4. sleep          — curled low sleeping pose with slow breathing rhythm
  5. chop           — upright standing rhythmic axe-chopping / building swing
  6. cook           — upright standing stirring soup pot motion
  7. carry          — upright bipedal trot with arms raised forward holding cargo box

Usage:
  blender --background --python tools/windows-3d-pipeline/blender_rig_fox.py -- <in.glb> <out_rigged.glb>
"""

import math
import os
import sys
import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:]
if len(argv) < 2:
    raise SystemExit("Usage: blender --background --python blender_rig_fox.py -- <in.glb> <out_rigged.glb>")

in_glb = os.path.abspath(argv[0])
out_glb = os.path.abspath(argv[1])
os.makedirs(os.path.dirname(out_glb), exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_glb)

meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError(f"No mesh objects found in {in_glb}")

# Join multiple mesh parts into one clean mesh for uniform skinning
bpy.ops.object.select_all(action="DESELECT")
for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()
fox_mesh = bpy.context.view_layer.objects.active
fox_mesh.name = "FoxMesh"

# Apply transforms and center bottom at origin (0, 0, 0)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bbox_corners = [fox_mesh.matrix_world @ Vector(c) for c in fox_mesh.bound_box]
min_x = min(v.x for v in bbox_corners)
max_x = max(v.x for v in bbox_corners)
min_y = min(v.y for v in bbox_corners)
max_y = max(v.y for v in bbox_corners)
min_z = min(v.z for v in bbox_corners)
max_z = max(v.z for v in bbox_corners)

cx = (min_x + max_x) * 0.5
cy = (min_y + max_y) * 0.5
fox_mesh.location.x -= cx
fox_mesh.location.y -= cy
fox_mesh.location.z -= min_z
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

H = max(max_z - min_z, 0.1)
W = max(max_x - min_x, 0.1)
D = max(max_y - min_y, 0.1)
print(f"[INFO] Normalized FoxMesh bounds: W={W:.3f}, D={D:.3f}, H={H:.3f}")

# Build proportional armature (Blender Z-up, character faces -Y in Blender -> +Z in glTF)
arm_data = bpy.data.armatures.new("FoxArmature")
arm_obj = bpy.data.objects.new("FoxArmature", arm_data)
bpy.context.collection.objects.link(arm_obj)
bpy.ops.object.select_all(action="DESELECT")
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="EDIT")


def add_bone(name, head_xyz, tail_xyz, parent=None, connect=False):
    b = arm_data.edit_bones.new(name)
    b.head = Vector(head_xyz)
    b.tail = Vector(tail_xyz)
    if parent is not None:
        b.parent = parent
        b.use_connect = connect
    return b


hip_z = H * 0.38
chest_z = H * 0.62
neck_z = H * 0.68
head_top_z = H * 0.92
shoulder_x = W * 0.14
elbow_x = W * 0.30
hand_x = W * 0.44
hip_x = W * 0.08

b_hips = add_bone("Hips", (0, 0, hip_z), (0, 0, hip_z + H * 0.12))
b_spine = add_bone("Spine", (0, 0, hip_z + H * 0.12), (0, 0, neck_z), b_hips, connect=True)
b_head = add_bone("Head", (0, 0, neck_z), (0, 0, head_top_z), b_spine, connect=True)
b_tail = add_bone("Tail", (0, D * 0.08, hip_z + H * 0.02), (0, D * 0.42, hip_z + H * 0.12), b_hips, connect=False)

# A-pose arms (angled downward ~40 deg from shoulders)
b_uarm_l = add_bone("UpperArm.L", (shoulder_x, 0, chest_z), (elbow_x, 0, chest_z - H * 0.11), b_spine)
b_larm_l = add_bone("LowerArm.L", (elbow_x, 0, chest_z - H * 0.11), (hand_x, 0, chest_z - H * 0.22), b_uarm_l, connect=True)

b_uarm_r = add_bone("UpperArm.R", (-shoulder_x, 0, chest_z), (-elbow_x, 0, chest_z - H * 0.11), b_spine)
b_larm_r = add_bone("LowerArm.R", (-elbow_x, 0, chest_z - H * 0.11), (-hand_x, 0, chest_z - H * 0.22), b_uarm_r, connect=True)

# Straight standing legs
b_uleg_l = add_bone("UpperLeg.L", (hip_x, 0, hip_z), (hip_x, 0, hip_z * 0.5), b_hips)
b_lleg_l = add_bone("LowerLeg.L", (hip_x, 0, hip_z * 0.5), (hip_x, 0, H * 0.02), b_uleg_l, connect=True)

b_uleg_r = add_bone("UpperLeg.R", (-hip_x, 0, hip_z), (-hip_x, 0, hip_z * 0.5), b_hips)
b_lleg_r = add_bone("LowerLeg.R", (-hip_x, 0, hip_z * 0.5), (-hip_x, 0, H * 0.02), b_uleg_r, connect=True)

bpy.ops.object.mode_set(mode="OBJECT")

# Parent mesh to armature with automatic weights (fallback to envelope weights if needed)
bpy.ops.object.select_all(action="DESELECT")
fox_mesh.select_set(True)
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
try:
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")
    print("[OK] Bound FoxMesh with ARMATURE_AUTO weights")
except Exception as ex:
    print(f"[WARN] ARMATURE_AUTO failed ({ex}); falling back to ARMATURE_ENVELOPE")
    bpy.ops.object.parent_set(type="ARMATURE_ENVELOPE")

# Switch all pose bones to Euler XYZ for predictable procedural keyframes
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode="POSE")
for pb in arm_obj.pose.bones:
    pb.rotation_mode = "XYZ"

arm_obj.animation_data_create()
fps = 24
bpy.context.scene.render.fps = fps


def reset_pose():
    for pb in arm_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def key_pose(frame, pose_dict):
    reset_pose()
    for bname, vals in pose_dict.items():
        pb = arm_obj.pose.bones.get(bname)
        if not pb:
            continue
        if "loc" in vals:
            pb.location = vals["loc"]
            pb.keyframe_insert(data_path="location", frame=frame)
        if "rot" in vals:
            rx, ry, rz = vals["rot"]
            pb.rotation_euler = (math.radians(rx), math.radians(ry), math.radians(rz))
            pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    # Key remaining bones at identity so clips don't bleed into each other
    for pb in arm_obj.pose.bones:
        pb.keyframe_insert(data_path="location", frame=frame)
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)


def build_action(name, keyframes_by_frame):
    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data.action = act
    for fr, pdict in sorted(keyframes_by_frame.items()):
        key_pose(fr, pdict)
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name, 1, act)
    strip.name = name
    arm_obj.animation_data.action = None
    print(f"[OK] Authored action clip: {name} ({len(keyframes_by_frame)} keys)")


# 1. idle_stand — upright bipedal standing idle
build_action("idle_stand", {
    1: {
        "Hips": {"loc": (0, 0, 0)},
        "UpperArm.L": {"rot": (0, 0, -28)},
        "UpperArm.R": {"rot": (0, 0, 28)},
        "Tail": {"rot": (0, 0, -14)},
    },
    16: {
        "Hips": {"loc": (0, 0, H * 0.015)},
        "Head": {"rot": (3, 0, 10)},
        "UpperArm.L": {"rot": (4, 0, -26)},
        "UpperArm.R": {"rot": (-4, 0, 26)},
        "Tail": {"rot": (0, 0, 14)},
    },
    32: {
        "Hips": {"loc": (0, 0, 0)},
        "UpperArm.L": {"rot": (0, 0, -28)},
        "UpperArm.R": {"rot": (0, 0, 28)},
        "Tail": {"rot": (0, 0, -14)},
    },
})

# 2. walk_quadruped — horizontal body on all fours, diagonal trot
quad_drop = -H * 0.14
build_action("walk_quadruped", {
    1: {
        "Hips": {"loc": (0, 0, quad_drop), "rot": (74, 0, 0)},
        "Head": {"rot": (-62, 0, 0)},
        "UpperArm.L": {"rot": (-50, 0, -30)},
        "UpperArm.R": {"rot": (-95, 0, 30)},
        "UpperLeg.L": {"rot": (-28, 0, 0)},
        "UpperLeg.R": {"rot": (28, 0, 0)},
        "Tail": {"rot": (-35, 0, -16)},
    },
    9: {
        "Hips": {"loc": (0, 0, quad_drop + H * 0.03), "rot": (74, 0, 0)},
        "Head": {"rot": (-62, 0, 0)},
        "UpperArm.L": {"rot": (-95, 0, -30)},
        "UpperArm.R": {"rot": (-50, 0, 30)},
        "UpperLeg.L": {"rot": (28, 0, 0)},
        "UpperLeg.R": {"rot": (-28, 0, 0)},
        "Tail": {"rot": (-35, 0, 16)},
    },
    17: {
        "Hips": {"loc": (0, 0, quad_drop), "rot": (74, 0, 0)},
        "Head": {"rot": (-62, 0, 0)},
        "UpperArm.L": {"rot": (-50, 0, -30)},
        "UpperArm.R": {"rot": (-95, 0, 30)},
        "UpperLeg.L": {"rot": (-28, 0, 0)},
        "UpperLeg.R": {"rot": (28, 0, 0)},
        "Tail": {"rot": (-35, 0, -16)},
    },
})

# 3. lie_down — resting flat on belly, head gently looking around
lie_drop = -H * 0.28
build_action("lie_down", {
    1: {
        "Hips": {"loc": (0, 0, lie_drop), "rot": (82, 0, 0)},
        "Head": {"rot": (-66, 0, -12)},
        "UpperArm.L": {"rot": (-120, 0, -22)},
        "UpperArm.R": {"rot": (-120, 0, 22)},
        "UpperLeg.L": {"rot": (-72, 0, 0)},
        "UpperLeg.R": {"rot": (-72, 0, 0)},
        "Tail": {"rot": (-40, 0, -14)},
    },
    24: {
        "Hips": {"loc": (0, 0, lie_drop + H * 0.008), "rot": (82, 0, 0)},
        "Head": {"rot": (-66, 0, 14)},
        "UpperArm.L": {"rot": (-120, 0, -22)},
        "UpperArm.R": {"rot": (-120, 0, 22)},
        "UpperLeg.L": {"rot": (-72, 0, 0)},
        "UpperLeg.R": {"rot": (-72, 0, 0)},
        "Tail": {"rot": (-40, 0, 14)},
    },
    48: {
        "Hips": {"loc": (0, 0, lie_drop), "rot": (82, 0, 0)},
        "Head": {"rot": (-66, 0, -12)},
        "UpperArm.L": {"rot": (-120, 0, -22)},
        "UpperArm.R": {"rot": (-120, 0, 22)},
        "UpperLeg.L": {"rot": (-72, 0, 0)},
        "UpperLeg.R": {"rot": (-72, 0, 0)},
        "Tail": {"rot": (-40, 0, -14)},
    },
})

# 4. sleep — curled low sleeping with slow breathing
sleep_drop = -H * 0.30
build_action("sleep", {
    1: {
        "Hips": {"loc": (0, 0, sleep_drop), "rot": (85, 8, 0)},
        "Head": {"rot": (-42, 0, 22)},
        "UpperArm.L": {"rot": (-125, 0, -18)},
        "UpperArm.R": {"rot": (-125, 0, 18)},
        "UpperLeg.L": {"rot": (-78, 0, 0)},
        "UpperLeg.R": {"rot": (-78, 0, 0)},
        "Tail": {"rot": (-35, 0, 32)},
    },
    24: {
        "Hips": {"loc": (0, 0, sleep_drop + H * 0.014), "rot": (85, 8, 0)},
        "Head": {"rot": (-40, 0, 22)},
        "UpperArm.L": {"rot": (-125, 0, -18)},
        "UpperArm.R": {"rot": (-125, 0, 18)},
        "UpperLeg.L": {"rot": (-78, 0, 0)},
        "UpperLeg.R": {"rot": (-78, 0, 0)},
        "Tail": {"rot": (-35, 0, 36)},
    },
    48: {
        "Hips": {"loc": (0, 0, sleep_drop), "rot": (85, 8, 0)},
        "Head": {"rot": (-42, 0, 22)},
        "UpperArm.L": {"rot": (-125, 0, -18)},
        "UpperArm.R": {"rot": (-125, 0, 18)},
        "UpperLeg.L": {"rot": (-78, 0, 0)},
        "UpperLeg.R": {"rot": (-78, 0, 0)},
        "Tail": {"rot": (-35, 0, 32)},
    },
})

# 5. chop — standing upright swinging axe / tool
build_action("chop", {
    1: {
        "Spine": {"rot": (-8, 0, -8)},
        "UpperArm.R": {"rot": (-125, 0, 22)},
        "UpperArm.L": {"rot": (-90, 0, -22)},
        "Tail": {"rot": (0, 0, -16)},
    },
    9: {
        "Spine": {"rot": (16, 0, 10)},
        "UpperArm.R": {"rot": (-35, 0, 22)},
        "UpperArm.L": {"rot": (-45, 0, -22)},
        "Tail": {"rot": (0, 0, 18)},
    },
    17: {
        "Spine": {"rot": (-8, 0, -8)},
        "UpperArm.R": {"rot": (-125, 0, 22)},
        "UpperArm.L": {"rot": (-90, 0, -22)},
        "Tail": {"rot": (0, 0, -16)},
    },
})

# 6. cook — standing upright stirring soup pot
build_action("cook", {
    1: {
        "Spine": {"rot": (6, 0, 0)},
        "Head": {"rot": (10, 0, 0)},
        "UpperArm.R": {"rot": (-75, 0, 18)},
        "UpperArm.L": {"rot": (-58, 0, -24)},
        "Tail": {"rot": (0, 0, -14)},
    },
    10: {
        "Spine": {"rot": (8, 0, 6)},
        "Head": {"rot": (14, 0, 4)},
        "UpperArm.R": {"rot": (-60, 0, 34)},
        "UpperArm.L": {"rot": (-66, 0, -18)},
        "Tail": {"rot": (0, 0, 14)},
    },
    20: {
        "Spine": {"rot": (6, 0, 0)},
        "Head": {"rot": (10, 0, 0)},
        "UpperArm.R": {"rot": (-75, 0, 18)},
        "UpperArm.L": {"rot": (-58, 0, -24)},
        "Tail": {"rot": (0, 0, -14)},
    },
})

# 7. carry — standing bipedal trot holding cargo box forward
build_action("carry", {
    1: {
        "Hips": {"loc": (0, 0, 0)},
        "Spine": {"rot": (5, 0, 0)},
        "UpperArm.L": {"rot": (-78, 0, -26)},
        "UpperArm.R": {"rot": (-78, 0, 26)},
        "UpperLeg.L": {"rot": (26, 0, 0)},
        "UpperLeg.R": {"rot": (-26, 0, 0)},
        "Tail": {"rot": (10, 0, -12)},
    },
    9: {
        "Hips": {"loc": (0, 0, H * 0.035)},
        "Spine": {"rot": (5, 0, 0)},
        "UpperArm.L": {"rot": (-78, 0, -26)},
        "UpperArm.R": {"rot": (-78, 0, 26)},
        "UpperLeg.L": {"rot": (-26, 0, 0)},
        "UpperLeg.R": {"rot": (26, 0, 0)},
        "Tail": {"rot": (10, 0, 12)},
    },
    17: {
        "Hips": {"loc": (0, 0, 0)},
        "Spine": {"rot": (5, 0, 0)},
        "UpperArm.L": {"rot": (-78, 0, -26)},
        "UpperArm.R": {"rot": (-78, 0, 26)},
        "UpperLeg.L": {"rot": (26, 0, 0)},
        "UpperLeg.R": {"rot": (-26, 0, 0)},
        "Tail": {"rot": (10, 0, -12)},
    },
})

bpy.ops.object.mode_set(mode="OBJECT")
bpy.ops.object.select_all(action="DESELECT")
fox_mesh.select_set(True)
arm_obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj

bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format="GLB",
    use_selection=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_skins=True,
    export_animations=True,
    export_nla_strips=True,
)
print(f"[OK] Exported rigged + 7-action animated fox GLB: {out_glb}")

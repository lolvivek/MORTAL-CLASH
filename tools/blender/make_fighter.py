"""Build a low-poly fighter, rig it, add Idle + Punch animations, export GLB.

Run headless:
  "D:/blender/blender.exe" -b --factory-startup -P tools/blender/make_fighter.py
"""
import math
import os

import bpy

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# The web game loads the model from public/assets/models.
OUT_DIR = os.path.join(ROOT, "public", "assets", "models")
OUT_GLB = os.path.join(OUT_DIR, "Fighter.glb")

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30


def make_mat(name, rgb, roughness=0.6, metallic=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metallic
    m.diffuse_color = (*rgb, 1.0)
    return m


skin = make_mat("Skin", (0.62, 0.40, 0.28))
cloth = make_mat("Cloth", (0.45, 0.06, 0.07))
steel = make_mat("Steel", (0.55, 0.57, 0.62), 0.35, 0.9)
dark = make_mat("Dark", (0.12, 0.11, 0.10), 0.7)

# Emissive material for the eyes and the belt emblem.
glow = bpy.data.materials.new("Glow")
glow.use_nodes = True
_gn = glow.node_tree.nodes["Principled BSDF"]
_gn.inputs["Base Color"].default_value = (0.35, 0.75, 1.0, 1.0)
if "Emission Color" in _gn.inputs:
    _gn.inputs["Emission Color"].default_value = (0.35, 0.75, 1.0, 1.0)
    _gn.inputs["Emission Strength"].default_value = 4.0

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new("Rig")
arm = bpy.data.objects.new("Rig", arm_data)
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def bone(name, head, tail, parent=None):
    b = eb.new(name)
    b.head = head
    b.tail = tail
    if parent:
        b.parent = eb[parent]
    return b


bone("hips", (0, 0, 1.00), (0, 0, 1.14))
bone("spine", (0, 0, 1.14), (0, 0, 1.50), "hips")
bone("head", (0, 0, 1.50), (0, 0, 1.78), "spine")
for s, x in (("l", 1), ("r", -1)):
    bone(f"upper_arm_{s}", (0.24 * x, 0, 1.44), (0.29 * x, 0, 1.12), "spine")
    bone(f"forearm_{s}", (0.29 * x, 0, 1.12), (0.32 * x, 0, 0.84), f"upper_arm_{s}")
    bone(f"thigh_{s}", (0.12 * x, 0, 1.00), (0.12 * x, 0, 0.54), "hips")
    bone(f"shin_{s}", (0.12 * x, 0, 0.54), (0.12 * x, 0, 0.10), f"thigh_{s}")
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- mesh parts
parts = []


def box(name, size, loc, material, bname):
    bpy.ops.mesh.primitive_cube_add(size=2, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.scale = (size[0] / 2, size[1] / 2, size[2] / 2)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.data.materials.append(material)
    vg = ob.vertex_groups.new(name=bname)
    vg.add(range(len(ob.data.vertices)), 1.0, "REPLACE")
    parts.append(ob)
    return ob


box("pelvis", (0.44, 0.28, 0.30), (0, 0, 1.00), dark, "hips")
box("torso", (0.52, 0.32, 0.50), (0, 0, 1.28), cloth, "spine")
box("belt", (0.54, 0.34, 0.09), (0, 0, 1.09), steel, "spine")
box("shoulders", (0.70, 0.30, 0.18), (0, 0, 1.43), cloth, "spine")
box("neck", (0.16, 0.16, 0.12), (0, 0, 1.52), skin, "spine")
box("head", (0.28, 0.30, 0.30), (0, 0, 1.64), skin, "head")
box("helm", (0.33, 0.35, 0.14), (0, 0, 1.76), steel, "head")
for s, x in (("l", 1), ("r", -1)):
    box(f"upper_arm_{s}", (0.16, 0.16, 0.36), (0.30 * x, 0, 1.26), skin, f"upper_arm_{s}")
    # Steel pauldron over each shoulder.
    box(f"pauldron_{s}", (0.24, 0.26, 0.14), (0.39 * x, 0, 1.43), steel, f"upper_arm_{s}")
    box(f"forearm_{s}", (0.14, 0.14, 0.34), (0.32 * x, 0, 0.94), skin, f"forearm_{s}")
    box(f"hand_{s}", (0.15, 0.17, 0.14), (0.32 * x, 0, 0.76), skin, f"forearm_{s}")
    box(f"thigh_{s}", (0.19, 0.20, 0.48), (0.12 * x, 0, 0.78), dark, f"thigh_{s}")
    box(f"shin_{s}", (0.17, 0.18, 0.46), (0.12 * x, 0, 0.32), dark, f"shin_{s}")
    box(f"foot_{s}", (0.18, 0.32, 0.14), (0.12 * x, -0.05, 0.07), steel, f"shin_{s}")

# Silhouette details: glowing eyes, a helm crest, a belt emblem and a short cape.
for s, x in (("l", 1), ("r", -1)):
    box(f"eye_{s}", (0.05, 0.03, 0.035), (0.07 * x, -0.152, 1.65), glow, "head")
box("crest", (0.05, 0.26, 0.12), (0, 0.02, 1.87), steel, "head")
box("emblem", (0.10, 0.04, 0.10), (0, -0.17, 1.09), glow, "spine")
box("cape", (0.48, 0.05, 0.66), (0, 0.20, 1.18), cloth, "spine")

bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = "FighterBody"
body.data.name = "FighterBodyMesh"

body.parent = arm
mod = body.modifiers.new("Armature", "ARMATURE")
mod.object = arm

# ---------------------------------------------------------------- animation
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")
pose = arm.pose.bones
for pb in pose:
    pb.rotation_mode = "XYZ"

arm.animation_data_create()


def set_pose(spec):
    for pb in pose:
        pb.rotation_euler = (0, 0, 0)
        pb.location = (0, 0, 0)
    for name, vals in spec.items():
        pb = pose[name]
        if "rot" in vals:
            pb.rotation_euler = [math.radians(a) for a in vals["rot"]]
        if "loc" in vals:
            pb.location = vals["loc"]


def key(frame):
    for pb in pose:
        pb.keyframe_insert("rotation_euler", frame=frame)
        pb.keyframe_insert("location", frame=frame)


def new_action(name):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    arm.animation_data.action = act
    if hasattr(arm.animation_data, "action_slot") and act.slots:
        arm.animation_data.action_slot = act.slots[0]
    return act


# Idle: breathing loop, 1..40
idle = new_action("Idle")
set_pose({})
key(1)
set_pose({
    "spine": {"rot": (4, 0, 0)},
    "head": {"rot": (-3, 0, 0)},
    "upper_arm_l": {"rot": (4, 0, -3)},
    "upper_arm_r": {"rot": (4, 0, 3)},
    "hips": {"loc": (0, -0.02, 0)},
})
key(20)
set_pose({})
key(40)

# Punch: wind up, strike, hold, recover, 1..24
punch = new_action("Punch")
set_pose({})
key(1)
set_pose({
    "upper_arm_r": {"rot": (-55, 0, 10)},
    "forearm_r": {"rot": (-70, 0, 0)},
    "spine": {"rot": (0, 0, -12)},
    "hips": {"rot": (0, 0, -6)},
})
key(7)
set_pose({
    "upper_arm_r": {"rot": (-88, 0, -6)},
    "forearm_r": {"rot": (-6, 0, 0)},
    "spine": {"rot": (6, 0, 12)},
    "hips": {"rot": (0, 0, 8)},
})
key(11)
set_pose({
    "upper_arm_r": {"rot": (-88, 0, -6)},
    "forearm_r": {"rot": (-6, 0, 0)},
    "spine": {"rot": (6, 0, 12)},
    "hips": {"rot": (0, 0, 8)},
})
key(14)
set_pose({})
key(24)

# Walk: 1..30 loop, legs and arms swing, hips bob
walk = new_action("Walk")
frames = [
    (1, 1), (8, 0), (15, -1), (23, 0), (30, 1),
]
for frame, s in frames:
    set_pose({
        "thigh_l": {"rot": (-24 * s, 0, 0)},
        "thigh_r": {"rot": (24 * s, 0, 0)},
        "shin_l": {"rot": (22 * max(0, s) + 10, 0, 0)},
        "shin_r": {"rot": (22 * max(0, -s) + 10, 0, 0)},
        "upper_arm_l": {"rot": (18 * s, 0, -4)},
        "upper_arm_r": {"rot": (-18 * s, 0, 4)},
        "forearm_l": {"rot": (-12, 0, 0)},
        "forearm_r": {"rot": (-12, 0, 0)},
        "spine": {"rot": (5, 0, 0)},
        "hips": {"loc": (0, -0.03 * abs(s), 0), "rot": (0, 0, 3 * s)},
    })
    key(frame)

# Run: 1..20 loop, bigger stride than the walk, leaning forward
act = new_action("Run")
for frame, s in ((1, 1), (6, 0), (11, -1), (16, 0), (20, 1)):
    set_pose({
        "thigh_l": {"rot": (-48 * s, 0, 0)},
        "thigh_r": {"rot": (48 * s, 0, 0)},
        "shin_l": {"rot": (46 * max(0, s) + 18, 0, 0)},
        "shin_r": {"rot": (46 * max(0, -s) + 18, 0, 0)},
        "upper_arm_l": {"rot": (40 * s, 0, -6)},
        "upper_arm_r": {"rot": (-40 * s, 0, 6)},
        "forearm_l": {"rot": (-55, 0, 0)},
        "forearm_r": {"rot": (-55, 0, 0)},
        "spine": {"rot": (14, 0, 0)},
        "head": {"rot": (-8, 0, 0)},
        "hips": {"loc": (0, -0.05 * abs(s), 0), "rot": (0, 0, 5 * s)},
    })
    key(frame)

# Death: 1..30, fall backwards to the floor
death = new_action("Death")
set_pose({})
key(1)
set_pose({
    "hips": {"rot": (-16, 0, 0)},
    "spine": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (30, 0, -20)},
    "upper_arm_r": {"rot": (30, 0, 20)},
})
key(6)
set_pose({
    "hips": {"rot": (-26, 0, 0), "loc": (0, -0.18, 0)},
    "spine": {"rot": (-12, 0, 0)},
    "upper_arm_l": {"rot": (55, 0, -40)},
    "upper_arm_r": {"rot": (55, 0, 40)},
    "thigh_l": {"rot": (-18, 0, 0)},
    "thigh_r": {"rot": (-14, 0, 0)},
    "shin_l": {"rot": (24, 0, 0)},
    "shin_r": {"rot": (20, 0, 0)},
})
key(15)
set_pose({
    "hips": {"rot": (-86, 0, 0), "loc": (0, -0.72, 0)},
    "spine": {"rot": (-6, 0, 0)},
    "head": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (80, 0, -55)},
    "upper_arm_r": {"rot": (80, 0, 55)},
    "thigh_l": {"rot": (-30, 0, 0)},
    "thigh_r": {"rot": (-22, 0, 0)},
    "shin_l": {"rot": (30, 0, 0)},
    "shin_r": {"rot": (24, 0, 0)},
})
key(30)

# Player weapon attacks (used when this character is the playable Vhalzor).
# Horizontal slash: twist back, swing right arm across, recover
act = new_action("AttackH")
set_pose({}); key(1)
set_pose({"spine": {"rot": (2, 0, -38)}, "hips": {"rot": (0, 0, -14)}, "upper_arm_r": {"rot": (-40, 0, -55)}, "forearm_r": {"rot": (-35, 0, 0)}, "upper_arm_l": {"rot": (-10, 0, -10)}}); key(6)
set_pose({"spine": {"rot": (8, 0, 42)}, "hips": {"rot": (0, 0, 16)}, "upper_arm_r": {"rot": (-85, 0, 45)}, "forearm_r": {"rot": (-8, 0, 0)}, "upper_arm_l": {"rot": (-25, 0, -20)}, "thigh_r": {"rot": (12, 0, 0)}}); key(11)
set_pose({"spine": {"rot": (8, 0, 42)}, "hips": {"rot": (0, 0, 16)}, "upper_arm_r": {"rot": (-85, 0, 45)}, "forearm_r": {"rot": (-8, 0, 0)}}); key(14)
set_pose({}); key(22)

# Vertical slash: both arms overhead, slam down
act = new_action("AttackV")
set_pose({}); key(1)
set_pose({"spine": {"rot": (-14, 0, 0)}, "upper_arm_r": {"rot": (-165, 0, 12)}, "forearm_r": {"rot": (-30, 0, 0)}, "upper_arm_l": {"rot": (-160, 0, -12)}, "forearm_l": {"rot": (-30, 0, 0)}, "hips": {"loc": (0, 0.03, 0.02)}}); key(8)
set_pose({"spine": {"rot": (22, 0, 0)}, "upper_arm_r": {"rot": (-55, 0, -4)}, "forearm_r": {"rot": (-6, 0, 0)}, "upper_arm_l": {"rot": (-52, 0, 4)}, "forearm_l": {"rot": (-6, 0, 0)}, "hips": {"loc": (0, -0.04, -0.04)}, "thigh_l": {"rot": (-14, 0, 0)}}); key(14)
set_pose({"spine": {"rot": (22, 0, 0)}, "upper_arm_r": {"rot": (-55, 0, -4)}, "forearm_r": {"rot": (-6, 0, 0)}, "upper_arm_l": {"rot": (-52, 0, 4)}, "forearm_l": {"rot": (-6, 0, 0)}}); key(17)
set_pose({}); key(26)

# Thrust: straight right-arm jab with a deep twist
act = new_action("AttackThrust")
set_pose({}); key(1)
set_pose({"spine": {"rot": (0, 0, -22)}, "upper_arm_r": {"rot": (-30, 0, 18)}, "forearm_r": {"rot": (-95, 0, 0)}, "upper_arm_l": {"rot": (18, 0, -14)}}); key(6)
set_pose({"spine": {"rot": (7, 0, 24)}, "hips": {"rot": (0, 0, 10)}, "upper_arm_r": {"rot": (-90, 0, -4)}, "forearm_r": {"rot": (-3, 0, 0)}, "upper_arm_l": {"rot": (35, 0, -25)}, "forearm_l": {"rot": (-20, 0, 0)}, "thigh_r": {"rot": (-16, 0, 0)}, "thigh_l": {"rot": (14, 0, 0)}}); key(11)
set_pose({"spine": {"rot": (7, 0, 24)}, "upper_arm_r": {"rot": (-90, 0, -4)}, "forearm_r": {"rot": (-3, 0, 0)}}); key(14)
set_pose({}); key(23)

# Spin: arms out, whole body turns 360 degrees
act = new_action("AttackSpin")
spin_pose = {"upper_arm_r": {"rot": (-80, 0, 55)}, "forearm_r": {"rot": (-10, 0, 0)}, "upper_arm_l": {"rot": (-80, 0, -55)}, "forearm_l": {"rot": (-10, 0, 0)}, "thigh_l": {"rot": (-10, 0, 0)}, "thigh_r": {"rot": (10, 0, 0)}}
set_pose({}); key(1)
for fr, deg in ((5, -70), (10, -160), (15, -250), (20, -360)):
    p = dict(spin_pose)
    p["spine"] = {"rot": (4, 0, deg)}
    p["hips"] = {"rot": (0, 0, deg * 0.35)}
    set_pose(p); key(fr)
set_pose({}); key(27)

# Dual blades: alternate left / right strikes
act = new_action("AttackDual")
set_pose({}); key(1)
set_pose({"upper_arm_r": {"rot": (-88, 0, -6)}, "forearm_r": {"rot": (-6, 0, 0)}, "spine": {"rot": (6, 0, 16)}, "upper_arm_l": {"rot": (-20, 0, -10)}, "forearm_l": {"rot": (-60, 0, 0)}}); key(6)
set_pose({"upper_arm_l": {"rot": (-88, 0, 6)}, "forearm_l": {"rot": (-6, 0, 0)}, "spine": {"rot": (6, 0, -16)}, "upper_arm_r": {"rot": (15, 0, 12)}, "forearm_r": {"rot": (-55, 0, 0)}}); key(13)
set_pose({"upper_arm_r": {"rot": (-88, 0, -6)}, "forearm_r": {"rot": (-6, 0, 0)}, "spine": {"rot": (6, 0, 16)}, "upper_arm_l": {"rot": (15, 0, -12)}, "forearm_l": {"rot": (-55, 0, 0)}}); key(20)
set_pose({}); key(28)

# Block: fists raised in front (looped)
act = new_action("Block")
block_pose = {"spine": {"rot": (10, 0, 0)}, "upper_arm_r": {"rot": (-55, 0, 18)}, "forearm_r": {"rot": (-95, 0, 0)}, "upper_arm_l": {"rot": (-55, 0, -18)}, "forearm_l": {"rot": (-95, 0, 0)}, "hips": {"loc": (0, 0, -0.03)}}
set_pose(block_pose); key(1)
set_pose(block_pose); key(20)

# Hit: reel backwards
act = new_action("Hit")
set_pose({}); key(1)
set_pose({"spine": {"rot": (-18, 0, 6)}, "head": {"rot": (-14, 0, 0)}, "upper_arm_r": {"rot": (35, 0, 30)}, "upper_arm_l": {"rot": (35, 0, -30)}, "hips": {"loc": (0, 0.10, 0)}}); key(6)
set_pose({}); key(16)

# Jump / air pose
act = new_action("Jump")
jump_pose = {"thigh_l": {"rot": (-38, 0, 0)}, "shin_l": {"rot": (55, 0, 0)}, "thigh_r": {"rot": (16, 0, 0)}, "shin_r": {"rot": (22, 0, 0)}, "upper_arm_r": {"rot": (-120, 0, 20)}, "forearm_r": {"rot": (-35, 0, 0)}, "upper_arm_l": {"rot": (-45, 0, -35)}, "forearm_l": {"rot": (-40, 0, 0)}, "spine": {"rot": (-4, 0, 0)}}
set_pose({}); key(1)
set_pose(jump_pose); key(6)
set_pose(jump_pose); key(18)
set_pose({}); key(24)

# Cast: gather energy at the chest, arms wide, then release forward
act = new_action("Cast")
set_pose({}); key(1)
set_pose({"spine": {"rot": (-6, 0, 0)}, "upper_arm_r": {"rot": (-30, 0, -40)}, "forearm_r": {"rot": (-80, 0, 0)}, "upper_arm_l": {"rot": (-30, 0, 40)}, "forearm_l": {"rot": (-80, 0, 0)}, "hips": {"loc": (0, -0.03, 0)}}); key(8)
set_pose({"spine": {"rot": (10, 0, 0)}, "upper_arm_r": {"rot": (-92, 0, -4)}, "forearm_r": {"rot": (-4, 0, 0)}, "upper_arm_l": {"rot": (-92, 0, 4)}, "forearm_l": {"rot": (-4, 0, 0)}, "hips": {"loc": (0, 0, -0.05)}}); key(13)
set_pose({"spine": {"rot": (10, 0, 0)}, "upper_arm_r": {"rot": (-92, 0, -4)}, "forearm_r": {"rot": (-4, 0, 0)}, "upper_arm_l": {"rot": (-92, 0, 4)}, "forearm_l": {"rot": (-4, 0, 0)}}); key(17)
set_pose({}); key(28)

# CastUltimate: long wind-up, both hands overhead, big slam forward
act = new_action("CastUltimate")
set_pose({}); key(1)
set_pose({"spine": {"rot": (-16, 0, 0)}, "upper_arm_r": {"rot": (-150, 0, 10)}, "forearm_r": {"rot": (-40, 0, 0)}, "upper_arm_l": {"rot": (-150, 0, -10)}, "forearm_l": {"rot": (-40, 0, 0)}, "hips": {"loc": (0, 0.04, 0.02)}}); key(12)
set_pose({"spine": {"rot": (26, 0, 0)}, "upper_arm_r": {"rot": (-78, 0, -8)}, "forearm_r": {"rot": (-2, 0, 0)}, "upper_arm_l": {"rot": (-78, 0, 8)}, "forearm_l": {"rot": (-2, 0, 0)}, "hips": {"loc": (0, -0.06, -0.06)}, "thigh_l": {"rot": (-16, 0, 0)}}); key(20)
set_pose({"spine": {"rot": (26, 0, 0)}, "upper_arm_r": {"rot": (-78, 0, -8)}, "forearm_r": {"rot": (-2, 0, 0)}, "upper_arm_l": {"rot": (-78, 0, 8)}, "forearm_l": {"rot": (-2, 0, 0)}}); key(26)
set_pose({}); key(40)

# CastDomain: throw both arms outward and hold as the domain unfurls
act = new_action("CastDomain")
set_pose({}); key(1)
set_pose({"spine": {"rot": (-10, 0, 0)}, "upper_arm_r": {"rot": (-100, 0, 60)}, "forearm_r": {"rot": (-20, 0, 0)}, "upper_arm_l": {"rot": (-100, 0, -60)}, "forearm_l": {"rot": (-20, 0, 0)}, "hips": {"loc": (0, -0.05, 0)}}); key(10)
set_pose({"spine": {"rot": (6, 0, 0)}, "upper_arm_r": {"rot": (-60, 0, 105)}, "forearm_r": {"rot": (-6, 0, 0)}, "upper_arm_l": {"rot": (-60, 0, -105)}, "forearm_l": {"rot": (-6, 0, 0)}, "head": {"rot": (-8, 0, 0)}}); key(22)
set_pose({"spine": {"rot": (6, 0, 0)}, "upper_arm_r": {"rot": (-60, 0, 105)}, "forearm_r": {"rot": (-6, 0, 0)}, "upper_arm_l": {"rot": (-60, 0, -105)}, "forearm_l": {"rot": (-6, 0, 0)}, "head": {"rot": (-8, 0, 0)}}); key(34)
set_pose({}); key(46)

bpy.ops.object.mode_set(mode="OBJECT")

bpy.ops.object.camera_add(location=(2.0, -3.4, 1.9), rotation=(math.radians(78), 0, math.radians(30)))
cam = bpy.context.object
cam.data.lens = 55
scene.camera = cam
bpy.ops.object.light_add(type="SUN", location=(2, -3, 5), rotation=(math.radians(50), 0, math.radians(30)))
bpy.context.object.data.energy = 4.0

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.render.resolution_x = 640
scene.render.resolution_y = 640
scene.render.image_settings.file_format = "PNG"

os.makedirs(OUT_DIR, exist_ok=True)
here = os.path.dirname(os.path.abspath(__file__))

# numeric check of the fist position at the strike frame
arm.animation_data.action = punch
scene.frame_set(11)
bpy.context.view_layer.update()
fist = arm.matrix_world @ arm.pose.bones["forearm_r"].tail
print("FIST at strike", tuple(round(v, 2) for v in fist), "(should be in front, negative Y)")
scene.render.filepath = os.path.join(here, "preview_punch.png")
bpy.ops.render.render(write_still=True)

arm.animation_data.action = walk
scene.frame_set(8)
bpy.context.view_layer.update()
scene.render.filepath = os.path.join(here, "preview_walk.png")
bpy.ops.render.render(write_still=True)

arm.animation_data.action = death
scene.frame_set(30)
bpy.context.view_layer.update()
head_tip = arm.matrix_world @ arm.pose.bones["head"].tail
print("DEAD head height", round(head_tip.z, 2), "(should be low, near the floor)")
scene.render.filepath = os.path.join(here, "preview_death.png")
bpy.ops.render.render(write_still=True)

arm.animation_data.action = idle
scene.frame_set(1)
bpy.context.view_layer.update()
print("BODY size", tuple(round(v, 2) for v in body.dimensions))
scene.render.filepath = os.path.join(here, "preview_idle.png")
bpy.ops.render.render(write_still=True)

# flat front view to look for gaps between blocks
cam.location = (0, -4.0, 1.0)
cam.rotation_euler = (math.radians(90), 0, 0)
cam.data.type = "ORTHO"
cam.data.ortho_scale = 2.1
scene.render.filepath = os.path.join(here, "preview_front.png")
bpy.ops.render.render(write_still=True)
cam.data.type = "PERSP"
cam.location = (2.0, -3.4, 1.9)
cam.rotation_euler = (math.radians(78), 0, math.radians(30))

# ---------------------------------------------------------------- export
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_apply=True,
    use_selection=False,
)

print("WROTE", OUT_GLB)
print("ACTIONS", [a.name for a in bpy.data.actions])
print("TRIS", len(body.data.loop_triangles) or sum(len(p.vertices) - 2 for p in body.data.polygons))

"""Build ASURA (Crimson-Arms Oni Warrior) in Blender with articulated body,
4 giant floating spectral crimson arms, and full locomotion, sword-attack,
arm-attack, and event/ability cast animations.

Exports:
  public/assets/models/Asura.glb
  public/assets/models/Asura.fbx
  tools/blender/Asura.blend

Run headless:
  "D:/blender/blender.exe" -b --factory-startup -P tools/blender/make_asura.py
"""
import math
import os
from array import array
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "assets", "models")
OUT_GLB = os.path.join(OUT_DIR, "Asura.glb")
OUT_FBX = os.path.join(OUT_DIR, "Asura.fbx")
OUT_BLEND = os.path.join(os.path.dirname(os.path.abspath(__file__)), "Asura.blend")
REFERENCE_IMAGE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "references", "Asura_Reference.jpeg")
os.makedirs(OUT_DIR, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

rig_collection = bpy.data.collections.new("Asura_Rig")
edit_collection = bpy.data.collections.new("Asura_EditableParts")
export_collection = bpy.data.collections.new("Asura_GameMesh")
preview_collection = bpy.data.collections.new("Asura_PreviewStudio")
reference_collection = bpy.data.collections.new("Asura_References")
for collection in (rig_collection, edit_collection, export_collection, preview_collection, reference_collection):
    scene.collection.children.link(collection)


def move_to_collection(obj, collection):
    for owner in list(obj.users_collection):
        owner.objects.unlink(obj)
    collection.objects.link(obj)


def make_albedo_texture(material, rgb, style, size=512):
    """Create a packed UV albedo tile with restrained hand-painted variation."""
    image = bpy.data.images.new(f"TEX_{material.name}_Albedo", width=size, height=size, alpha=True)
    image.colorspace_settings.name = "sRGB"
    pixels = array("f")
    tau = math.pi * 2.0
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            broad = math.sin(tau * (u * 2.1 + math.sin(v * 5.0) * 0.09)) * math.cos(tau * (v * 1.7 + math.sin(u * 4.0) * 0.08))
            fine = math.sin(tau * (u * 31.0 + math.sin(v * 17.0) * 0.12)) * math.sin(tau * (v * 27.0 + math.sin(u * 11.0) * 0.10))
            fleck = math.sin((x * 127.1 + y * 311.7) * 0.017) * math.sin((x * 269.5 + y * 183.3) * 0.013)
            variation = 1.0 + 0.045 * broad + 0.018 * fine + 0.012 * fleck

            if style in ("blood", "blood_dark", "tattoo"):
                vein_field = abs(math.sin(tau * (u * 3.2 + math.sin(v * 8.5) * 0.14 + math.sin(u * 5.1 + v * 2.0) * 0.08)))
                vein = max(0.0, 1.0 - vein_field * 24.0)
                variation *= 0.98 - (0.36 if style == "blood" else 0.30) * vein
                variation += 0.04 * math.sin(tau * (u * 8.0 + v * 0.7))
            elif style in ("silk", "fabric", "rope"):
                weave = math.sin(tau * u * 112.0) * math.sin(tau * v * 84.0)
                variation *= 0.97 + 0.026 * weave + 0.025 * broad
            elif style == "hair":
                strands = math.sin(tau * (u * 18.0 + math.sin(v * 5.0) * 0.08))
                variation *= 0.96 + 0.045 * strands + 0.018 * fine
            elif style == "gold":
                variation *= 0.98 + 0.035 * fine + 0.02 * fleck
            elif style in ("lacquer", "leather"):
                variation *= 0.95 + 0.045 * broad + 0.025 * fine

            for channel, base in enumerate(rgb):
                channel_factor = variation
                if style in ("blood", "blood_dark") and channel == 1:
                    channel_factor *= 0.83 + 0.05 * broad
                if style == "skin" and channel == 0:
                    channel_factor *= 1.0 + 0.035 * max(0.0, broad)
                pixels.append(min(1.0, max(0.0, base * channel_factor)))
            pixels.append(1.0)

    image.pixels.foreach_set(pixels)
    image.update()
    image.pack()
    nodes = material.node_tree.nodes
    texture = nodes.new("ShaderNodeTexImage")
    texture.name = f"{material.name}_BaseColor"
    texture.label = f"Packed {style} albedo"
    texture.image = image
    texture.interpolation = "Linear"
    coordinates = nodes.new("ShaderNodeTexCoord")
    material.node_tree.links.new(coordinates.outputs["UV"], texture.inputs["Vector"])
    material.node_tree.links.new(texture.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])


def make_mat(name, rgb, roughness=0.6, metallic=0.0, emission=None, emission_strength=0.0, texture_style=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*rgb, 1.0)
    b.inputs["Roughness"].default_value = roughness
    b.inputs["Metallic"].default_value = metallic
    if emission is not None and "Emission Color" in b.inputs:
        b.inputs["Emission Color"].default_value = (*emission, 1.0)
        b.inputs["Emission Strength"].default_value = emission_strength
    m.diffuse_color = (*rgb, 1.0)
    if texture_style:
        make_albedo_texture(m, rgb, texture_style)
    return m


skin = make_mat("Skin", (0.48, 0.44, 0.52), roughness=0.62, texture_style="skin")
crimson = make_mat("CrimsonBlood", (0.64, 0.04, 0.09), roughness=0.28, metallic=0.1, emission=(0.34, 0.01, 0.035), emission_strength=0.38, texture_style="blood")
crimson_dark = make_mat("CrimsonDark", (0.30, 0.02, 0.05), roughness=0.38, metallic=0.05, emission=(0.18, 0.005, 0.02), emission_strength=0.20, texture_style="blood_dark")
tattoo = make_mat("TattooRed", (0.58, 0.05, 0.10), roughness=0.45, emission=(0.30, 0.012, 0.035), emission_strength=0.22, texture_style="tattoo")
eye_glow = make_mat("EyeGlow", (1.0, 0.15, 0.18), roughness=0.2, emission=(1.0, 0.12, 0.15), emission_strength=3.5)
hair_white = make_mat("WhiteHair", (0.91, 0.89, 0.85), roughness=0.78, texture_style="hair")
gold = make_mat("Gold", (0.84, 0.64, 0.22), roughness=0.30, metallic=0.88, texture_style="gold")
armor_black = make_mat("ArmorBlack", (0.09, 0.08, 0.11), roughness=0.46, metallic=0.48, texture_style="lacquer")
rope_cream = make_mat("RopeCream", (0.74, 0.69, 0.62), roughness=0.90, texture_style="rope")
bandage = make_mat("BandageWhite", (0.86, 0.83, 0.78), roughness=0.88, texture_style="fabric")
hakama_white = make_mat("HakamaWhite", (0.87, 0.85, 0.81), roughness=0.84, texture_style="silk")
hakama_trim = make_mat("HakamaPattern", (0.62, 0.60, 0.64), roughness=0.86, texture_style="silk")
sandal_dark = make_mat("SandalDark", (0.14, 0.11, 0.11), roughness=0.82, texture_style="leather")

# ---------------------------------------------------------------- armature
arm_data = bpy.data.armatures.new("AsuraRig")
arm = bpy.data.objects.new("AsuraRig", arm_data)
rig_collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="EDIT")
eb = arm_data.edit_bones


def bone(name, head, tail, parent=None, connect=False):
    b = eb.new(name)
    b.head = head
    b.tail = tail
    if parent:
        b.parent = eb[parent]
        b.use_connect = connect
    return b


# Main body skeleton (matches FighterModel socket names)
bone("root", (0, 0, 0), (0, 0, 0.92))
bone("hips", (0, 0, 0.96), (0, 0, 1.12), "root")
bone("spine", (0, 0, 1.12), (0, 0, 1.50), "hips")
bone("neck", (0, 0, 1.50), (0, 0, 1.60), "spine")
bone("head", (0, 0, 1.60), (0, 0, 1.84), "neck")
bone("jaw", (0, -0.01, 1.68), (0, -0.01, 1.61), "head")
bone("mane", (0, 0.10, 1.66), (0, 0.36, 1.54), "head")

for s, x in (("l", 1), ("r", -1)):
    bone(f"braid_{s}", (0.12 * x, -0.13, 1.60), (0.14 * x, -0.17, 1.05), "head")
    bone(f"shoulder_{s}", (0.17 * x, 0, 1.50), (0.26 * x, 0, 1.46), "spine")
    bone(f"upper_arm_{s}", (0.26 * x, 0, 1.46), (0.34 * x, 0, 1.14), f"shoulder_{s}")
    bone(f"forearm_{s}", (0.34 * x, 0, 1.14), (0.38 * x, 0, 0.84), f"upper_arm_{s}")
    bone(f"hand_{s}", (0.38 * x, 0, 0.84), (0.39 * x, -0.02, 0.70), f"forearm_{s}")
    bone(f"thigh_{s}", (0.14 * x, 0, 0.94), (0.14 * x, 0, 0.48), "hips")
    bone(f"shin_{s}", (0.14 * x, 0, 0.48), (0.14 * x, 0, 0.08), f"thigh_{s}")
    bone(f"foot_{s}", (0.14 * x, 0, 0.08), (0.14 * x, -0.20, 0.04), f"shin_{s}")
    bone(f"toe_{s}", (0.14 * x, -0.20, 0.04), (0.14 * x, -0.30, 0.04), f"foot_{s}")

# 4 Floating Crimson Spectral Arm Chains (parented to spine so torso twists move them)
# Upper Left (ul): high above left shoulder reaching forward-outward
float_arms = [
    ("ul", (0.58, 0.24, 1.66), (0.98, 0.08, 1.92), (1.06, -0.34, 1.72), (1.04, -0.56, 1.54), 1),
    ("ll", (0.54, 0.22, 1.24), (0.92, 0.04, 1.22), (0.96, -0.34, 0.90), (0.92, -0.52, 0.68), 1),
    ("ur", (-0.58, 0.24, 1.66), (-0.98, 0.08, 1.92), (-1.06, -0.34, 1.72), (-1.04, -0.56, 1.54), -1),
    ("lr", (-0.54, 0.22, 1.24), (-0.92, 0.04, 1.22), (-0.96, -0.34, 0.90), (-0.92, -0.52, 0.68), -1),
]
for tag, p0, p1, p2, p3, sx in float_arms:
    bone(f"float_{tag}_upper", p0, p1, "spine")
    bone(f"float_{tag}_fore", p1, p2, f"float_{tag}_upper")
    bone(f"float_{tag}_hand", p2, p3, f"float_{tag}_fore")


def add_finger_chain(prefix, parent, start, direction, side, length=0.135, spread=0.0):
    """Add three game-friendly phalanx bones per digit, including spectral hands."""
    direction = Vector(direction).normalized()
    start = Vector(start)
    seg_lengths = (length * 0.38, length * 0.34, length * 0.28)
    cursor = start
    previous = parent
    for segment, seg_len in enumerate(seg_lengths, start=1):
        end = cursor + direction * seg_len
        name = f"finger_{prefix}_{side}_{segment}"
        bone(name, cursor, end, previous)
        previous = name
        cursor = end


digits = ("thumb", "index", "middle", "ring", "pinky")
for s, x in (("l", 1), ("r", -1)):
    for i, digit in enumerate(digits):
        spread = (i - 2) * 0.027 * x
        direction = Vector((-0.42 * x, 0, -1)) if digit == "thumb" else Vector(((i - 2) * 0.12, 0, -1))
        start = Vector((0.39 * x + spread, -0.035, 0.705))
        add_finger_chain("main", f"hand_{s}", start, direction, f"{s}_{digit}", length=0.135)

for tag, p0, p1, p2, p3, sx in float_arms:
    hand_dir = (Vector(p3) - Vector(p2)).normalized()
    hand_right = hand_dir.cross(Vector((0, 0, 1)))
    if hand_right.length < 0.01:
        hand_right = Vector((1, 0, 0))
    hand_right.normalize()
    palm_center = Vector(p2) + (Vector(p3) - Vector(p2)) * 0.25
    for i, digit in enumerate(digits):
        spread = (i - 2) * 0.040
        direction = hand_dir - hand_right * 0.5 if digit == "thumb" else hand_dir + hand_right * ((i - 2) * 0.18)
        start = palm_center + hand_dir * 0.07 + hand_right * spread
        add_finger_chain(tag, f"float_{tag}_hand", start, direction, digit, length=0.19)


def add_control(name, head, tail, parent):
    ctrl = bone(name, head, tail, parent)
    ctrl.use_deform = False
    return ctrl


add_control("CTRL_root", (0, 0, 0), (0, 0, 0.12), None)
for s, x in (("l", 1), ("r", -1)):
    add_control(f"CTRL_ik_hand_{s}", (0.39 * x, -0.02, 0.70), (0.39 * x, -0.02, 0.82), "root")
    add_control(f"CTRL_pole_elbow_{s}", (0.34 * x, -0.35, 1.14), (0.34 * x, -0.35, 1.24), "root")
    add_control(f"CTRL_ik_foot_{s}", (0.14 * x, -0.20, 0.04), (0.14 * x, -0.30, 0.04), "root")
    add_control(f"CTRL_pole_knee_{s}", (0.14 * x, -0.30, 0.48), (0.14 * x, -0.30, 0.58), "root")
for tag, p0, p1, p2, p3, sx in float_arms:
    add_control(f"CTRL_ik_hand_{tag}", p3, Vector(p3) + Vector((0, 0, 0.12)), "spine")
    elbow = Vector(p1)
    add_control(f"CTRL_pole_elbow_{tag}", elbow + Vector((0, -0.34, 0)), elbow + Vector((0, -0.34, 0.10)), "spine")

bpy.ops.object.mode_set(mode="OBJECT")

# IK targets and poles are independent for every limb. IK/FK properties live on
# the rig and default to FK so the authored actions evaluate unchanged.
arm.show_in_front = True
arm_data.display_type = "BBONE"
bpy.context.view_layer.objects.active = arm
bpy.ops.object.mode_set(mode="POSE")


def add_ik(end_bone, target_bone, pole_bone, chain_count, property_name):
    constraint = arm.pose.bones[end_bone].constraints.new("IK")
    constraint.name = f"IK_{end_bone}"
    constraint.target = arm
    constraint.subtarget = target_bone
    constraint.pole_target = arm
    constraint.pole_subtarget = pole_bone
    constraint.chain_count = chain_count
    constraint.use_stretch = False
    arm[property_name] = 0.0
    arm.id_properties_ui(property_name).update(
        min=0.0, max=1.0,
        description="0 = FK deformation bones, 1 = IK target control",
    )
    driver = constraint.driver_add("influence").driver
    driver.type = "SCRIPTED"
    driver.expression = "value"
    variable = driver.variables.new()
    variable.name = "value"
    variable.type = "SINGLE_PROP"
    variable.targets[0].id = arm
    variable.targets[0].data_path = f'["{property_name}"]'


for s in ("l", "r"):
    add_ik(f"hand_{s}", f"CTRL_ik_hand_{s}", f"CTRL_pole_elbow_{s}", 3, f"IKFK_arm_{s}")
    add_ik(f"foot_{s}", f"CTRL_ik_foot_{s}", f"CTRL_pole_knee_{s}", 2, f"IKFK_leg_{s}")
for tag, _p0, _p1, _p2, _p3, _sx in float_arms:
    add_ik(f"float_{tag}_hand", f"CTRL_ik_hand_{tag}", f"CTRL_pole_elbow_{tag}", 3, f"IKFK_{tag}")
bpy.ops.object.mode_set(mode="OBJECT")

# ---------------------------------------------------------------- mesh helpers
parts = []


def finalize_part(name, bm, material, bname):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    edit_collection.objects.link(ob)
    ob.data.materials.append(material)
    vg = ob.vertex_groups.new(name=bname)
    vg.add(range(len(ob.data.vertices)), 1.0, "REPLACE")
    parts.append(ob)
    return ob


def add_box(name, size, loc, material, bname, rot=(0, 0, 0)):
    bm = bmesh.new()
    m = (
        Matrix.Translation(loc)
        @ Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    )
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    return finalize_part(name, bm, material, bname)


def add_tapered(name, r1, r2, depth, segs, loc, material, bname, rot=(0, 0, 0), scale=(1, 1, 1)):
    bm = bmesh.new()
    m = (
        Matrix.Translation(loc)
        @ Euler([math.radians(a) for a in rot], "XYZ").to_matrix().to_4x4()
        @ Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    )
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth, matrix=m)
    return finalize_part(name, bm, material, bname)


def add_loft(name, rings_pts, material, bname, cap_start=True, cap_end=True):
    bm = bmesh.new()
    rings = [[bm.verts.new(p) for p in pts] for pts in rings_pts]
    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    if cap_start:
        bm.faces.new(reversed(rings[0]))
    if cap_end:
        bm.faces.new(rings[-1])
    return finalize_part(name, bm, material, bname)


def add_ring_torus(name, R, r, segs_maj, segs_min, loc, rot_deg, material, bname):
    bm = bmesh.new()
    rot_m = Euler([math.radians(a) for a in rot_deg], "XYZ").to_matrix().to_4x4()
    trans_m = Matrix.Translation(loc) @ rot_m
    rings = []
    for i in range(segs_maj):
        a = (i / segs_maj) * math.pi * 2
        ring = []
        for j in range(segs_min):
            b = (j / segs_min) * math.pi * 2
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            ring.append(bm.verts.new(trans_m @ Vector((x, y, z))))
        rings.append(ring)
    for i in range(segs_maj):
        r0, r1 = rings[i], rings[(i + 1) % segs_maj]
        for j in range(segs_min):
            jn = (j + 1) % segs_min
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    return finalize_part(name, bm, material, bname)


def limb_loft(name, p_start, p_end, r_start, r_mid, r_end, material, bname, segs=8):
    """Lofted muscular limb segment aligned along p_start -> p_end."""
    v0 = Vector(p_start)
    v1 = Vector(p_end)
    axis = v1 - v0
    length = axis.length
    z_dir = axis.normalized()
    up = Vector((0, 1, 0)) if abs(z_dir.y) < 0.9 else Vector((1, 0, 0))
    x_dir = up.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    rings_pts = []
    for t, r in ((0.0, r_start), (0.45, r_mid), (1.0, r_end)):
        c = v0 + z_dir * (length * t)
        pts = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2
            pts.append(c + (x_dir * math.cos(a) + y_dir * math.sin(a)) * r)
        rings_pts.append(pts)
    return add_loft(name, rings_pts, material, bname)


# ---------------------------------------------------------------- 1. TORSO & MUSCULAR ANATOMY
# Muscular V-taper chest + sculpted waist
add_tapered("TorsoCore", 0.19, 0.27, 0.44, 10, (0, 0, 1.32), skin, "spine", scale=(1.15, 0.72, 1.0))
# Pectoral slabs
for s, x in (("l", 1), ("r", -1)):
    add_box(f"Pec_{s}", (0.19, 0.11, 0.15), (0.105 * x, -0.10, 1.38), skin, "spine", rot=(6, -6 * x, -8 * x))
    add_box(f"PecTattoo_{s}", (0.12, 0.025, 0.08), (0.11 * x, -0.155, 1.37), tattoo, "spine", rot=(4, 0, -14 * x))
# Ab blocks & crimson center tattoo
for row, z in enumerate((1.24, 1.15)):
    for s, x in (("l", 1), ("r", -1)):
        add_box(f"Ab_{row}_{s}", (0.085, 0.06, 0.075), (0.055 * x, -0.125, z), skin, "spine")
add_box("CenterTattoo", (0.07, 0.025, 0.14), (0, -0.14, 1.24), tattoo, "spine")

# Traps & neck
add_tapered("Traps", 0.24, 0.11, 0.14, 8, (0, 0.01, 1.53), skin, "spine", scale=(1.1, 0.78, 1.0))
add_tapered("Neck", 0.095, 0.085, 0.14, 10, (0, -0.01, 1.59), skin, "neck")

# Obsidian-Gold Shoulder Mantle Armor (upper chest & shoulder wrap)
add_tapered("CollarArmor", 0.29, 0.25, 0.11, 10, (0, 0.01, 1.49), armor_black, "spine", scale=(1.15, 0.76, 1.0))
add_box("ChestClasp", (0.14, 0.06, 0.07), (0, -0.155, 1.46), gold, "spine")
for s, x in (("l", 1), ("r", -1)):
    add_box(f"ShoulderCap_{s}", (0.18, 0.20, 0.10), (0.25 * x, 0.0, 1.49), armor_black, f"upper_arm_{s}", rot=(0, 16 * x, 0))
    add_box(f"ShoulderTrim_{s}", (0.19, 0.21, 0.025), (0.25 * x, 0.0, 1.45), gold, f"upper_arm_{s}", rot=(0, 16 * x, 0))
    add_tapered(f"ShoulderOrb_{s}", 0.036, 0.036, 0.03, 6, (0.24 * x, -0.10, 1.48), tattoo, f"upper_arm_{s}", rot=(90, 0, 0))

# ---------------------------------------------------------------- 2. HEAD, MASK, HORNS & HAIR
add_tapered("HeadSkull", 0.115, 0.13, 0.24, 10, (0, -0.01, 1.71), skin, "head", scale=(0.94, 1.05, 1.0))
add_box("Jaw", (0.14, 0.13, 0.09), (0, -0.04, 1.63), skin, "jaw")
# Crimson oni war-paint mask across upper face
add_box("OniMask", (0.19, 0.06, 0.085), (0, -0.115, 1.73), tattoo, "head")
add_tapered("NoseBridge", 0.022, 0.032, 0.105, 6, (0, -0.135, 1.695), skin, "head", rot=(90, 0, 0))
add_box("MouthShadow", (0.072, 0.018, 0.018), (0, -0.108, 1.646), armor_black, "jaw")
for s, x in (("l", 1), ("r", -1)):
    add_tapered(f"Brow_{s}", 0.018, 0.010, 0.075, 5, (0.048 * x, -0.135, 1.755), crimson_dark, "head", rot=(90, 0, 12 * x))
    add_box(f"Eye_{s}", (0.048, 0.025, 0.024), (0.048 * x, -0.142, 1.725), eye_glow, "head", rot=(0, -10 * x, 0))
    add_tapered(f"Fang_{s}", 0.012, 0.002, 0.045, 5, (0.025 * x, -0.121, 1.628), bandage, "jaw", rot=(180, 0, 0))

# Curved Golden Oni Horns (multi-segment loft per horn)
for s, x in (("l", 1), ("r", -1)):
    horn_rings = []
    steps = [
        ((0.08 * x, -0.10, 1.78), 0.042, crimson_dark),
        ((0.14 * x, -0.15, 1.86), 0.034, gold),
        ((0.18 * x, -0.13, 1.97), 0.022, gold),
        ((0.16 * x, -0.06, 2.09), 0.008, gold),
    ]
    # Base crimson root ring + gold horn body
    pts_root = []
    for k, (pos, rad, _) in enumerate(steps):
        ring = []
        for i in range(6):
            a = (i / 6) * math.pi * 2
            ring.append((pos[0] + math.cos(a) * rad, pos[1] + math.sin(a) * rad * 0.85, pos[2]))
        horn_rings.append(ring)
    add_loft(f"Horn_{s}", horn_rings, gold, "head")
    add_tapered(f"HornBase_{s}", 0.048, 0.040, 0.08, 6, (0.085 * x, -0.105, 1.785), crimson_dark, "head", rot=(20, -25 * x, 0))

# Wild Swept-Back Silver-White Lion-Mane Hair
mane_spikes = [
    ((0, 0.06, 1.84), 0.16, 0.40, (68, 0, 0)),
    ((0.12, 0.06, 1.82), 0.14, 0.38, (72, 0, -26)),
    ((-0.12, 0.06, 1.82), 0.14, 0.38, (72, 0, 26)),
    ((0.19, 0.08, 1.74), 0.13, 0.42, (88, 0, -42)),
    ((-0.19, 0.08, 1.74), 0.13, 0.42, (88, 0, 42)),
    ((0.0, 0.12, 1.74), 0.18, 0.48, (96, 0, 0)),
    ((0.14, 0.14, 1.66), 0.15, 0.46, (108, 0, -22)),
    ((-0.14, 0.14, 1.66), 0.15, 0.46, (108, 0, 22)),
    ((0.0, 0.16, 1.56), 0.17, 0.44, (118, 0, 0)),
]
for idx, (loc, r, depth, rot) in enumerate(mane_spikes):
    add_tapered(f"ManeSpike_{idx}", r, 0.012, depth, 6, loc, hair_white, "mane", rot=rot)

# Twin Braided Front Hair Tails over Chest (woven spherical segments)
for s, x in (("l", 1), ("r", -1)):
    for seg in range(7):
        z = 1.56 - seg * 0.075
        y = -0.14 - seg * 0.010
        rx = 0.115 * x + 0.014 * x * (1 if seg % 2 == 0 else -1)
        bm_b = bmesh.new()
        bmesh.ops.create_icosphere(bm_b, subdivisions=1, radius=0.044)
        bmesh.ops.scale(bm_b, vec=(0.95, 0.85, 1.15), verts=bm_b.verts)
        bmesh.ops.translate(bm_b, vec=(rx, y, z), verts=bm_b.verts)
        finalize_part(f"BraidSeg_{s}_{seg}", bm_b, hair_white, f"braid_{s}")
    add_tapered(f"BraidTie_{s}", 0.032, 0.032, 0.04, 6, (0.125 * x, -0.20, 1.05), gold, f"braid_{s}")
    add_tapered(f"BraidTip_{s}", 0.030, 0.004, 0.11, 5, (0.125 * x, -0.205, 0.97), hair_white, f"braid_{s}", rot=(180, 0, 0))

# ---------------------------------------------------------------- 3. BODY ARMS + FLOATING WRIST RINGS
for s, x in (("l", 1), ("r", -1)):
    # Muscular grey-lavender upper arm + bicep
    limb_loft(f"UpperArm_{s}", (0.25 * x, 0, 1.44), (0.34 * x, 0, 1.14), 0.095, 0.088, 0.072, skin, f"upper_arm_{s}")
    # Crimson bicep tattoo band
    add_tapered(f"ArmTattoo_{s}", 0.092, 0.084, 0.07, 8, (0.29 * x, 0, 1.32), tattoo, f"upper_arm_{s}")
    # Transitioning crimson blood-energy forearm
    limb_loft(f"Forearm_{s}", (0.34 * x, 0, 1.14), (0.38 * x, 0, 0.84), 0.072, 0.078, 0.060, crimson, f"forearm_{s}")
    # Floating Gold & Crimson Ring Bracer circling the forearm
    add_ring_torus(f"WristRingGold_{s}", 0.145, 0.030, 14, 6, (0.37 * x, 0, 0.93), (6, 12 * x, 0), gold, f"forearm_{s}")
    add_ring_torus(f"WristRingCore_{s}", 0.145, 0.018, 14, 5, (0.37 * x, 0, 0.93), (6, 12 * x, 0), crimson, f"forearm_{s}")
    # Clawed Crimson Demon Hand
    add_box(f"Palm_{s}", (0.095, 0.075, 0.11), (0.385 * x, -0.01, 0.78), crimson, f"hand_{s}")
    for joint_name, joint_pos, radius, joint_bone in (
        ("Elbow", (0.34 * x, 0, 1.14), 0.074, f"forearm_{s}"),
        ("Wrist", (0.38 * x, 0, 0.84), 0.058, f"hand_{s}"),
    ):
        bm_joint = bmesh.new()
        bmesh.ops.create_icosphere(bm_joint, subdivisions=2, radius=radius)
        bmesh.ops.translate(bm_joint, vec=joint_pos, verts=bm_joint.verts)
        finalize_part(f"Joint_{s}_{joint_name}", bm_joint, crimson, joint_bone)
    for i, digit in enumerate(digits):
        spread = (i - 2) * 0.027 * x
        direction = Vector((-0.42 * x, 0, -1)) if digit == "thumb" else Vector(((i - 2) * 0.12, 0, -1))
        cursor = Vector((0.39 * x + spread, -0.035, 0.705))
        seg_lengths = (0.135 * 0.38, 0.135 * 0.34, 0.135 * 0.28)
        for seg, seg_len in enumerate(seg_lengths, start=1):
            end = cursor + direction.normalized() * seg_len
            bname = f"finger_main_{s}_{digit}_{seg}"
            radii = (0.017, 0.013, 0.010) if seg == 1 else (0.013, 0.010, 0.007)
            limb_loft(f"Finger_{s}_{digit}_{seg}", cursor, end, *radii, crimson, bname, segs=6)
            cursor = end

# ---------------------------------------------------------------- 4. SHIMENAWA ROPE, TASSETS & HAKAMA SKIRT
# Thick twisted shimenawa rope belt around waist
for i in range(10):
    ang = (i / 10) * math.pi * 2
    rx = math.sin(ang) * 0.25
    ry = -math.cos(ang) * 0.18
    add_tapered(f"RopeSeg_{i}", 0.056, 0.048, 0.14, 6, (rx, ry, 1.04 + (i % 2) * 0.015), rope_cream, "hips",
                rot=(0, 90, math.degrees(ang) + 18))
add_box("RopeKnot", (0.14, 0.10, 0.12), (0, -0.21, 1.02), rope_cream, "hips")

# Segmented Black & Gold Samurai Kusazuri Tassets
# Front apron + Left & Right hip plates + Back plate
tasset_specs = [
    ("TassetFront", (0, -0.22, 0.77), (0.32, 0.05, 0.36), (14, 0, 0), "hips"),
    ("TassetLeft", (0.29, 0.0, 0.75), (0.06, 0.34, 0.44), (0, -18, 0), "hips"),
    ("TassetRight", (-0.29, 0.0, 0.75), (0.06, 0.34, 0.44), (0, 18, 0), "hips"),
    ("TassetBack", (0, 0.22, 0.77), (0.36, 0.05, 0.40), (-14, 0, 0), "hips"),
]
for tname, tloc, tsize, trot, tb in tasset_specs:
    add_box(tname, tsize, tloc, armor_black, tb, rot=trot)
    add_box(f"{tname}_Gold", (tsize[0] * 1.05, tsize[1] * 1.05, 0.055),
            (tloc[0], tloc[1], tloc[2] - tsize[2] * 0.44), gold, tb, rot=trot)
    add_box(f"{tname}_Red", (tsize[0] * 0.7, tsize[1] * 1.12, 0.03),
            (tloc[0], tloc[1], tloc[2] + 0.05), tattoo, tb, rot=trot)

# Wide Pleated White Hakama Skirt (left/right halves weighted to thigh_l / thigh_r so walking splits naturally!)
for s, x in (("l", 1), ("r", -1)):
    add_tapered(f"HakamaLeg_{s}", 0.27, 0.18, 0.72, 8, (0.11 * x, 0.0, 0.56), hakama_white, f"thigh_{s}", scale=(1.05, 1.12, 1.0))
    add_tapered(f"HakamaHem_{s}", 0.285, 0.275, 0.12, 8, (0.11 * x, 0.0, 0.24), hakama_trim, f"thigh_{s}", scale=(1.05, 1.12, 1.0))
    # Lower ankles & geta sandals
    limb_loft(f"Ankle_{s}", (0.14 * x, 0, 0.24), (0.14 * x, 0, 0.08), 0.075, 0.065, 0.060, skin, f"shin_{s}")
    add_box(f"Sandal_{s}", (0.15, 0.28, 0.08), (0.14 * x, -0.04, 0.04), sandal_dark, f"foot_{s}")
    add_box(f"SandalStrap_{s}", (0.16, 0.12, 0.04), (0.14 * x, -0.05, 0.075), rope_cream, f"foot_{s}")

# ---------------------------------------------------------------- 5. 4 GIANT FLOATING CRIMSON SPECTRAL ARMS
float_arms = [
    ("ul", (0.58, 0.24, 1.66), (0.98, 0.08, 1.92), (1.06, -0.34, 1.72), (1.04, -0.56, 1.54), 1),
    ("ll", (0.54, 0.22, 1.24), (0.92, 0.04, 1.22), (0.96, -0.34, 0.90), (0.92, -0.52, 0.68), 1),
    ("ur", (-0.58, 0.24, 1.66), (-0.98, 0.08, 1.92), (-1.06, -0.34, 1.72), (-1.04, -0.56, 1.54), -1),
    ("lr", (-0.54, 0.22, 1.24), (-0.92, 0.04, 1.22), (-0.96, -0.34, 0.90), (-0.92, -0.52, 0.68), -1),
]

for tag, p0, p1, p2, p3, sx in float_arms:
    b_up = f"float_{tag}_upper"
    b_fo = f"float_{tag}_fore"
    b_ha = f"float_{tag}_hand"

    # Swirling blood-flame shoulder wisp (tapered spikes trailing back)
    limb_loft(f"FA_Upper_{tag}", p0, p1, 0.055, 0.165, 0.135, crimson, b_up, segs=8)
    for w_idx, (ox, oy, oz) in enumerate(((0, 0.10, 0.12), (-0.08 * sx, 0.14, -0.06), (0.06 * sx, 0.12, 0.20))):
        add_tapered(f"FA_Wisp_{tag}_{w_idx}", 0.065, 0.005, 0.34, 5,
                    (p0[0] + ox, p0[1] + oy, p0[2] + oz), crimson_dark, b_up, rot=(-55, 25 * sx, 0))

    # Muscular crimson spectral forearm
    limb_loft(f"FA_Fore_{tag}", p1, p2, 0.130, 0.145, 0.105, crimson, b_fo, segs=8)
    for joint_name, joint_pos, radius, joint_bone in (
        ("Elbow", p1, 0.135, b_fo),
        ("Wrist", p2, 0.105, b_ha),
    ):
        bm_joint = bmesh.new()
        bmesh.ops.create_icosphere(bm_joint, subdivisions=2, radius=radius)
        bmesh.ops.translate(bm_joint, vec=joint_pos, verts=bm_joint.verts)
        finalize_part(f"FA_Joint_{tag}_{joint_name}", bm_joint, crimson_dark, joint_bone)

    # White cloth bandages wrapped cleanly around spectral forearm (oriented along fore_vec)
    fore_vec = Vector(p2) - Vector(p1)
    fore_dir = fore_vec.normalized()
    fore_quat = Vector((0, 0, 1)).rotation_difference(fore_dir)
    fore_rot_deg = tuple(math.degrees(a) for a in fore_quat.to_euler("XYZ"))
    for b_idx, t_frac in enumerate((0.46, 0.56, 0.66)):
        bp = Vector(p1) + fore_vec * t_frac
        add_tapered(f"FA_Band_{tag}_{b_idx}", 0.156, 0.150, 0.056, 8, bp, bandage, b_fo, rot=fore_rot_deg)

    # Floating Golden Chakram/Cuff Ring hovering around the wrist
    wrist_pos = Vector(p1) + fore_vec * 0.80
    add_ring_torus(f"FA_Ring_{tag}", 0.195, 0.022, 14, 6, wrist_pos, fore_rot_deg, gold, b_fo)
    up_perp = fore_dir.orthogonal().normalized()
    side_perp = fore_dir.cross(up_perp).normalized()
    for bead in range(3):
        ba = (bead / 3.0) * math.pi * 2
        bpos = wrist_pos + (up_perp * math.cos(ba) + side_perp * math.sin(ba)) * 0.195
        add_tapered(f"FA_Bead_{tag}_{bead}", 0.032, 0.032, 0.04, 6, bpos, gold, b_fo)

    # Massive Clawed Demon Hand + 5 connected sharp claws extending from palm
    hand_vec = Vector(p3) - Vector(p2)
    hand_dir = hand_vec.normalized()
    hand_quat = Vector((0, 0, 1)).rotation_difference(hand_dir)
    hand_rot_deg = tuple(math.degrees(a) for a in hand_quat.to_euler("XYZ"))
    palm_center = Vector(p2) + hand_vec * 0.25
    add_box(f"FA_Palm_{tag}", (0.19, 0.13, 0.20), palm_center, crimson, b_ha, rot=hand_rot_deg)
    hand_right = hand_dir.cross(Vector((0, 0, 1)))
    if hand_right.length < 0.01:
        hand_right = Vector((1, 0, 0))
    hand_right.normalize()
    for f_idx, digit in enumerate(digits):
        spread = (f_idx - 2) * 0.040
        finger_dir = hand_dir - hand_right * 0.5 if digit == "thumb" else hand_dir + hand_right * ((f_idx - 2) * 0.18)
        finger_dir.normalize()
        cursor = palm_center + hand_dir * 0.07 + hand_right * spread
        seg_lengths = (0.19 * 0.38, 0.19 * 0.34, 0.19 * 0.28)
        for seg, seg_len in enumerate(seg_lengths, start=1):
            end = cursor + finger_dir * seg_len
            bname = f"finger_{tag}_{digit}_{seg}"
            radii = (0.030, 0.024, 0.018) if seg == 1 else (0.022, 0.016, 0.008)
            limb_loft(f"FA_Finger_{tag}_{digit}_{seg}", cursor, end, *radii, crimson, bname, segs=7)
            cursor = end

# ---------------------------------------------------------------- join & bind to armature
# Add per-part UVs before creating the runtime duplicate so packed material
# textures are usable in both the editable project and the exported game mesh.
bpy.ops.object.select_all(action="DESELECT")
for ob in parts:
    ob.hide_set(False)
    ob.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.mode_set(mode="EDIT")
bpy.ops.mesh.select_all(action="SELECT")
bpy.ops.uv.smart_project(island_margin=0.018, correct_aspect=True, scale_to_bounds=False)
bpy.ops.object.mode_set(mode="OBJECT")

render_parts = []
for ob in parts:
    # Preserve individually named, rigged parts for edits in the Blender file.
    ob.parent = arm
    source_mod = ob.modifiers.new("Armature", "ARMATURE")
    source_mod.object = arm
    ob.hide_render = True
    ob.hide_set(True)

    # The engine export uses a single combined skinned mesh for fewer draw calls.
    runtime_part = ob.copy()
    runtime_part.data = ob.data.copy()
    export_collection.objects.link(runtime_part)
    runtime_part.parent = arm
    runtime_part.hide_render = False
    runtime_part.hide_set(False)
    # The editable source part already has its own armature modifier.  Copies
    # inherit modifiers, so remove that inherited modifier before adding the
    # single runtime skinning modifier; otherwise the combined game mesh gets
    # deformed twice during every animated pose.
    for modifier in list(runtime_part.modifiers):
        runtime_part.modifiers.remove(modifier)
    runtime_mod = runtime_part.modifiers.new("Armature", "ARMATURE")
    runtime_mod.object = arm
    render_parts.append(runtime_part)

bpy.ops.object.select_all(action="DESELECT")
for ob in render_parts:
    ob.select_set(True)
bpy.context.view_layer.objects.active = render_parts[0]
bpy.ops.object.join()
body = bpy.context.object
body.name = "AsuraBody"
body.data.name = "AsuraBodyMesh"

body.parent = arm
body.hide_render = False
body.hide_set(False)

# ---------------------------------------------------------------- animations (Body + 4 Floating Arms)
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
        if name not in pose:
            continue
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


# Helper to animate all 4 floating arms cleanly
def float_idle(dz=0.0, yaw=0.0, pitch=0.0):
    return {
        "float_ul_upper": {"loc": (0, 0, dz), "rot": (pitch, 0, yaw)},
        "float_ul_fore": {"rot": (-8 + pitch * 0.5, 0, yaw * 0.5)},
        "float_ll_upper": {"loc": (0, 0, -dz * 0.8), "rot": (-pitch * 0.7, 0, -yaw)},
        "float_ll_fore": {"rot": (6, 0, 0)},
        "float_ur_upper": {"loc": (0, 0, -dz * 0.9), "rot": (pitch * 0.8, 0, -yaw)},
        "float_ur_fore": {"rot": (-8, 0, -yaw * 0.5)},
        "float_lr_upper": {"loc": (0, 0, dz * 0.85), "rot": (-pitch * 0.8, 0, yaw)},
        "float_lr_fore": {"rot": (8, 0, 0)},
    }


def finger_pose(curl_degrees):
    result = {}
    for side in ("l", "r"):
        for digit in digits:
            for segment in range(1, 4):
                curl = curl_degrees * (0.65 if digit == "thumb" else 1.0) / segment
                result[f"finger_main_{side}_{digit}_{segment}"] = {"rot": (curl, 0, 0)}
    for tag in ("ul", "ll", "ur", "lr"):
        for digit in digits:
            for segment in range(1, 4):
                curl = curl_degrees * (0.65 if digit == "thumb" else 1.0) / segment
                result[f"finger_{tag}_{digit}_{segment}"] = {"rot": (curl, 0, 0)}
    return result


# 1. Idle (1..48): breathing + floating arms undulating & flexing claws
new_action("Idle")
p0 = float_idle(0.0, 0.0, 0.0)
set_pose(p0); key(1)
p1 = {
    "spine": {"rot": (3, 0, 0)},
    "head": {"rot": (-2, 0, 0)},
    "upper_arm_l": {"rot": (4, 0, -4)},
    "upper_arm_r": {"rot": (4, 0, 4)},
    "hips": {"loc": (0, 0, -0.02)},
    **float_idle(0.08, 6, 8),
    "float_ul_hand": {"rot": (12, 0, 0)},
    "float_ur_hand": {"rot": (-10, 0, 0)},
    **finger_pose(12),
}
set_pose(p1); key(24)
set_pose(p0); key(48)

# 2. Walk (1..30): confident stride + trailing floating arms
new_action("Walk")
for frame, s in ((1, 1), (8, 0), (15, -1), (23, 0), (30, 1)):
    set_pose({
        "thigh_l": {"rot": (-22 * s, 0, 0)},
        "thigh_r": {"rot": (22 * s, 0, 0)},
        "shin_l": {"rot": (20 * max(0, s) + 8, 0, 0)},
        "shin_r": {"rot": (20 * max(0, -s) + 8, 0, 0)},
        "upper_arm_l": {"rot": (16 * s, 0, -6)},
        "upper_arm_r": {"rot": (-16 * s, 0, 6)},
        "forearm_l": {"rot": (-14, 0, 0)},
        "forearm_r": {"rot": (-14, 0, 0)},
        "spine": {"rot": (6, 0, 0)},
        "hips": {"loc": (0, 0, -0.03 * abs(s)), "rot": (0, 0, 3 * s)},
        "braid_l": {"rot": (10 + 6 * abs(s), 0, 4 * s)},
        "braid_r": {"rot": (10 + 6 * abs(s), 0, 4 * s)},
        "mane": {"rot": (8 * abs(s), 0, 0)},
        "float_ul_upper": {"rot": (12, 0, -14 + 6 * s), "loc": (0, 0.05, 0.04 * s)},
        "float_ll_upper": {"rot": (10, 0, -10 - 6 * s), "loc": (0, 0.05, -0.04 * s)},
        "float_ur_upper": {"rot": (12, 0, 14 - 6 * s), "loc": (0, 0.05, -0.04 * s)},
        "float_lr_upper": {"rot": (10, 0, 10 + 6 * s), "loc": (0, 0.05, 0.04 * s)},
    })
    key(frame)

# 3. Run (1..24): aggressive forward lean + spectral arms swept back like wings
new_action("Run")
for frame, s in ((1, 1), (7, 0), (13, -1), (19, 0), (24, 1)):
    set_pose({
        "thigh_l": {"rot": (-38 * s, 0, 0)},
        "thigh_r": {"rot": (38 * s, 0, 0)},
        "shin_l": {"rot": (38 * max(0, s) + 14, 0, 0)},
        "shin_r": {"rot": (38 * max(0, -s) + 14, 0, 0)},
        "upper_arm_l": {"rot": (30 * s, 0, -10)},
        "upper_arm_r": {"rot": (-30 * s, 0, 10)},
        "forearm_l": {"rot": (-35, 0, 0)},
        "forearm_r": {"rot": (-35, 0, 0)},
        "spine": {"rot": (18, 0, 0)},
        "head": {"rot": (-14, 0, 0)},
        "hips": {"loc": (0, 0, -0.06 * abs(s)), "rot": (0, 0, 6 * s)},
        "mane": {"rot": (22, 0, 0)},
        "braid_l": {"rot": (28, 0, 8 * s)},
        "braid_r": {"rot": (28, 0, 8 * s)},
        "float_ul_upper": {"rot": (24, 0, -28), "loc": (0, 0.16, 0.06 * s)},
        "float_ll_upper": {"rot": (22, 0, -24), "loc": (0, 0.16, -0.06 * s)},
        "float_ur_upper": {"rot": (24, 0, 28), "loc": (0, 0.16, -0.06 * s)},
        "float_lr_upper": {"rot": (22, 0, 24), "loc": (0, 0.16, 0.06 * s)},
    })
    key(frame)

# 4. Punch / Floating Arm Claw Barrage (1..24)
new_action("Punch")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (-6, 0, -18)},
    "upper_arm_r": {"rot": (-45, 0, 12)},
    "forearm_r": {"rot": (-75, 0, 0)},
    "float_ur_upper": {"rot": (-15, 0, 32), "loc": (0, 0.18, 0.08)},
    "float_lr_upper": {"rot": (-10, 0, 28), "loc": (0, 0.15, 0)},
    "float_ul_upper": {"rot": (-25, 0, -18)},
})
key(6)
set_pose({
    "spine": {"rot": (12, 0, 22)},
    "hips": {"rot": (0, 0, 10)},
    "upper_arm_r": {"rot": (-90, 0, -8)},
    "forearm_r": {"rot": (-8, 0, 0)},
    "float_ur_upper": {"rot": (-58, 0, -35), "loc": (0.28, -0.52, -0.10)},
    "float_ur_fore": {"rot": (-18, 0, 0)},
    "float_lr_upper": {"rot": (-42, 0, -28), "loc": (0.22, -0.45, 0.08)},
    "float_ul_upper": {"rot": (-48, 0, 25), "loc": (-0.22, -0.42, -0.06)},
})
key(11)
set_pose({
    "spine": {"rot": (12, 0, 22)},
    "hips": {"rot": (0, 0, 10)},
    "upper_arm_r": {"rot": (-90, 0, -8)},
    "forearm_r": {"rot": (-8, 0, 0)},
    "float_ur_upper": {"rot": (-58, 0, -35), "loc": (0.28, -0.52, -0.10)},
    "float_lr_upper": {"rot": (-42, 0, -28), "loc": (0.22, -0.45, 0.08)},
    "float_ul_upper": {"rot": (-48, 0, 25), "loc": (-0.22, -0.42, -0.06)},
})
key(15)
set_pose({}); key(24)

# 5. AttackH (Horizontal Sword Slash + Wide Spectral Claw Sweep, 1..22)
new_action("AttackH")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (2, 0, -40)},
    "hips": {"rot": (0, 0, -14)},
    "upper_arm_r": {"rot": (-42, 0, -58)},
    "forearm_r": {"rot": (-35, 0, 0)},
    "upper_arm_l": {"rot": (-12, 0, -12)},
    "float_ur_upper": {"rot": (0, 0, 48), "loc": (0, 0.14, 0)},
    "float_lr_upper": {"rot": (0, 0, 44), "loc": (0, 0.12, 0)},
    "float_ul_upper": {"rot": (-15, 0, -28)},
})
key(6)
set_pose({
    "spine": {"rot": (10, 0, 44)},
    "hips": {"rot": (0, 0, 18)},
    "upper_arm_r": {"rot": (-86, 0, 46)},
    "forearm_r": {"rot": (-8, 0, 0)},
    "hand_r": {"rot": (15, 0, 0)},
    "upper_arm_l": {"rot": (-25, 0, -22)},
    "thigh_r": {"rot": (14, 0, 0)},
    "float_ur_upper": {"rot": (-35, 0, -58), "loc": (0.35, -0.42, -0.08)},
    "float_lr_upper": {"rot": (-28, 0, -52), "loc": (0.30, -0.38, 0.04)},
    "float_ul_upper": {"rot": (-30, 0, 32), "loc": (-0.18, -0.30, 0)},
})
key(11)
set_pose({
    "spine": {"rot": (10, 0, 44)},
    "hips": {"rot": (0, 0, 18)},
    "upper_arm_r": {"rot": (-86, 0, 46)},
    "forearm_r": {"rot": (-8, 0, 0)},
    "float_ur_upper": {"rot": (-35, 0, -58), "loc": (0.35, -0.42, -0.08)},
    "float_lr_upper": {"rot": (-28, 0, -52), "loc": (0.30, -0.38, 0.04)},
})
key(14)
set_pose({}); key(22)

# 6. AttackV (Overhead Heavy Sword Slam + 4-Arm Crushing Descent, 1..26)
new_action("AttackV")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (-16, 0, 0)},
    "upper_arm_r": {"rot": (-165, 0, 12)},
    "forearm_r": {"rot": (-28, 0, 0)},
    "upper_arm_l": {"rot": (-160, 0, -12)},
    "forearm_l": {"rot": (-28, 0, 0)},
    "hips": {"loc": (0, 0, 0.04)},
    "float_ul_upper": {"rot": (-110, 0, 15), "loc": (0, 0, 0.28)},
    "float_ur_upper": {"rot": (-110, 0, -15), "loc": (0, 0, 0.28)},
    "float_ll_upper": {"rot": (-85, 0, 12), "loc": (0, 0, 0.22)},
    "float_lr_upper": {"rot": (-85, 0, -12), "loc": (0, 0, 0.22)},
})
key(8)
set_pose({
    "spine": {"rot": (24, 0, 0)},
    "upper_arm_r": {"rot": (-52, 0, -4)},
    "forearm_r": {"rot": (-6, 0, 0)},
    "upper_arm_l": {"rot": (-50, 0, 4)},
    "forearm_l": {"rot": (-6, 0, 0)},
    "hips": {"loc": (0, -0.04, -0.06)},
    "thigh_l": {"rot": (-16, 0, 0)},
    "float_ul_upper": {"rot": (45, 0, 10), "loc": (-0.22, -0.48, -0.36)},
    "float_ur_upper": {"rot": (45, 0, -10), "loc": (0.22, -0.48, -0.36)},
    "float_ll_upper": {"rot": (35, 0, 12), "loc": (-0.18, -0.44, -0.26)},
    "float_lr_upper": {"rot": (35, 0, -12), "loc": (0.18, -0.44, -0.26)},
})
key(14)
set_pose({
    "spine": {"rot": (24, 0, 0)},
    "upper_arm_r": {"rot": (-52, 0, -4)},
    "forearm_r": {"rot": (-6, 0, 0)},
    "float_ul_upper": {"rot": (45, 0, 10), "loc": (-0.22, -0.48, -0.36)},
    "float_ur_upper": {"rot": (45, 0, -10), "loc": (0.22, -0.48, -0.36)},
})
key(18)
set_pose({}); key(26)

# 7. AttackThrust (Sword Lunge + Forward Spectral Spear Claws, 1..23)
new_action("AttackThrust")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (0, 0, -24)},
    "upper_arm_r": {"rot": (-32, 0, 18)},
    "forearm_r": {"rot": (-96, 0, 0)},
    "upper_arm_l": {"rot": (18, 0, -14)},
    "float_ul_upper": {"rot": (10, 0, 22), "loc": (0, 0.22, 0)},
    "float_ur_upper": {"rot": (10, 0, -22), "loc": (0, 0.22, 0)},
})
key(6)
set_pose({
    "spine": {"rot": (9, 0, 24)},
    "hips": {"rot": (0, 0, 10)},
    "upper_arm_r": {"rot": (-90, 0, -4)},
    "forearm_r": {"rot": (-3, 0, 0)},
    "upper_arm_l": {"rot": (35, 0, -25)},
    "thigh_r": {"rot": (-18, 0, 0)},
    "thigh_l": {"rot": (16, 0, 0)},
    "float_ul_upper": {"rot": (-52, 0, 12), "loc": (-0.24, -0.62, -0.14)},
    "float_ur_upper": {"rot": (-52, 0, -12), "loc": (0.24, -0.62, -0.14)},
    "float_ll_upper": {"rot": (-38, 0, 8), "loc": (-0.18, -0.54, 0)},
    "float_lr_upper": {"rot": (-38, 0, -8), "loc": (0.18, -0.54, 0)},
})
key(11)
set_pose({
    "spine": {"rot": (9, 0, 24)},
    "upper_arm_r": {"rot": (-90, 0, -4)},
    "float_ul_upper": {"rot": (-52, 0, 12), "loc": (-0.24, -0.62, -0.14)},
    "float_ur_upper": {"rot": (-52, 0, -12), "loc": (0.24, -0.62, -0.14)},
})
key(15)
set_pose({}); key(23)

# 8. AttackSpin (360 Cyclone Sword + 4 Flared Spectral Arms, 1..27)
new_action("AttackSpin")
spin_base = {
    "upper_arm_r": {"rot": (-82, 0, 56)},
    "forearm_r": {"rot": (-8, 0, 0)},
    "upper_arm_l": {"rot": (-82, 0, -56)},
    "forearm_l": {"rot": (-8, 0, 0)},
    "thigh_l": {"rot": (-10, 0, 0)},
    "thigh_r": {"rot": (10, 0, 0)},
    "float_ul_upper": {"rot": (-30, 0, -35), "loc": (0.12, -0.15, 0)},
    "float_ur_upper": {"rot": (-30, 0, 35), "loc": (-0.12, -0.15, 0)},
    "float_ll_upper": {"rot": (-22, 0, -28), "loc": (0.12, -0.15, 0)},
    "float_lr_upper": {"rot": (-22, 0, 28), "loc": (-0.12, -0.15, 0)},
}
set_pose({}); key(1)
for fr, deg in ((5, -75), (10, -165), (15, -260), (20, -360)):
    p = dict(spin_base)
    p["spine"] = {"rot": (4, 0, deg)}
    p["hips"] = {"rot": (0, 0, deg * 0.35)}
    set_pose(p); key(fr)
set_pose({}); key(27)

# 9. AttackDual (Rapid Alternating Sword + Left/Right Floating Arm Flurry, 1..28)
new_action("AttackDual")
set_pose({}); key(1)
set_pose({
    "upper_arm_r": {"rot": (-88, 0, -6)}, "forearm_r": {"rot": (-6, 0, 0)},
    "spine": {"rot": (6, 0, 18)},
    "upper_arm_l": {"rot": (-20, 0, -10)}, "forearm_l": {"rot": (-60, 0, 0)},
    "float_ur_upper": {"rot": (-48, 0, -38), "loc": (0.26, -0.45, -0.05)},
    "float_lr_upper": {"rot": (-40, 0, -30), "loc": (0.20, -0.40, 0.04)},
    "float_ul_upper": {"rot": (8, 0, -20)},
})
key(6)
set_pose({
    "upper_arm_l": {"rot": (-88, 0, 6)}, "forearm_l": {"rot": (-6, 0, 0)},
    "spine": {"rot": (6, 0, -18)},
    "upper_arm_r": {"rot": (15, 0, 12)}, "forearm_r": {"rot": (-55, 0, 0)},
    "float_ul_upper": {"rot": (-48, 0, 38), "loc": (-0.26, -0.45, -0.05)},
    "float_ll_upper": {"rot": (-40, 0, 30), "loc": (-0.20, -0.40, 0.04)},
    "float_ur_upper": {"rot": (8, 0, 20)},
})
key(13)
set_pose({
    "upper_arm_r": {"rot": (-88, 0, -6)}, "forearm_r": {"rot": (-6, 0, 0)},
    "spine": {"rot": (6, 0, 18)},
    "float_ur_upper": {"rot": (-50, 0, -40), "loc": (0.26, -0.46, -0.06)},
    "float_ul_upper": {"rot": (-45, 0, 34), "loc": (-0.24, -0.44, -0.06)},
})
key(20)
set_pose({}); key(28)

# 10. Block (Loop: Crossed guard + 4 floating arms forming a forward spectral shield wall, 1..20)
new_action("Block")
blk = {
    "spine": {"rot": (10, 0, 0)},
    "upper_arm_r": {"rot": (-56, 0, 18)}, "forearm_r": {"rot": (-95, 0, 0)},
    "upper_arm_l": {"rot": (-56, 0, -18)}, "forearm_l": {"rot": (-95, 0, 0)},
    "hips": {"loc": (0, 0, -0.04)},
    "float_ul_upper": {"rot": (-32, 0, 35), "loc": (-0.26, -0.38, -0.08)},
    "float_ur_upper": {"rot": (-32, 0, -35), "loc": (0.26, -0.38, -0.08)},
    "float_ll_upper": {"rot": (-18, 0, 32), "loc": (-0.26, -0.36, 0.08)},
    "float_lr_upper": {"rot": (-18, 0, -32), "loc": (0.26, -0.36, 0.08)},
}
set_pose(blk); key(1)
set_pose(blk); key(20)

# 11. Hit (1..16)
new_action("Hit")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (-18, 0, 6)},
    "head": {"rot": (-14, 0, 0)},
    "upper_arm_r": {"rot": (35, 0, 30)},
    "upper_arm_l": {"rot": (35, 0, -30)},
    "hips": {"loc": (0, 0.10, 0)},
    "float_ul_upper": {"rot": (22, 0, -28)},
    "float_ur_upper": {"rot": (22, 0, 28)},
    "float_ll_upper": {"rot": (18, 0, -24)},
    "float_lr_upper": {"rot": (18, 0, 24)},
})
key(6)
set_pose({}); key(16)

# 12. Jump (1..24)
new_action("Jump")
jmp = {
    "thigh_l": {"rot": (-38, 0, 0)}, "shin_l": {"rot": (55, 0, 0)},
    "thigh_r": {"rot": (16, 0, 0)}, "shin_r": {"rot": (22, 0, 0)},
    "upper_arm_r": {"rot": (-120, 0, 20)}, "forearm_r": {"rot": (-35, 0, 0)},
    "upper_arm_l": {"rot": (-45, 0, -35)}, "forearm_l": {"rot": (-40, 0, 0)},
    "spine": {"rot": (-4, 0, 0)},
    "float_ul_upper": {"rot": (-42, 0, -25), "loc": (0, 0.08, 0.14)},
    "float_ur_upper": {"rot": (-42, 0, 25), "loc": (0, 0.08, 0.14)},
    "float_ll_upper": {"rot": (18, 0, -18)},
    "float_lr_upper": {"rot": (18, 0, 18)},
}
set_pose({}); key(1)
set_pose(jmp); key(6)
set_pose(jmp); key(18)
set_pose({}); key(24)

# 13. Death (1..30)
new_action("Death")
set_pose({}); key(1)
set_pose({
    "hips": {"rot": (-16, 0, 0)},
    "spine": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (30, 0, -20)},
    "upper_arm_r": {"rot": (30, 0, 20)},
    "float_ul_upper": {"rot": (28, 0, -15), "loc": (0, 0, -0.18)},
    "float_ur_upper": {"rot": (28, 0, 15), "loc": (0, 0, -0.18)},
})
key(6)
set_pose({
    "hips": {"rot": (-26, 0, 0), "loc": (0, -0.18, 0)},
    "spine": {"rot": (-12, 0, 0)},
    "upper_arm_l": {"rot": (55, 0, -40)},
    "upper_arm_r": {"rot": (55, 0, 40)},
    "thigh_l": {"rot": (-18, 0, 0)}, "thigh_r": {"rot": (-14, 0, 0)},
    "shin_l": {"rot": (24, 0, 0)}, "shin_r": {"rot": (20, 0, 0)},
    "float_ul_upper": {"rot": (65, 0, -30), "loc": (0, 0, -0.45)},
    "float_ur_upper": {"rot": (65, 0, 30), "loc": (0, 0, -0.45)},
    "float_ll_upper": {"rot": (72, 0, -25), "loc": (0, 0, -0.45)},
    "float_lr_upper": {"rot": (72, 0, 25), "loc": (0, 0, -0.45)},
})
key(15)
set_pose({
    "hips": {"rot": (-86, 0, 0), "loc": (0, -0.72, 0)},
    # The local Y axis of the root bone maps to world up; keep the collapsed
    # pose resting on the floor instead of sinking the pelvis and all limbs.
    "root": {"loc": (0, 0.60, 0)},
    "spine": {"rot": (-6, 0, 0)},
    "head": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (80, 0, -55)},
    "upper_arm_r": {"rot": (80, 0, 55)},
    "thigh_l": {"rot": (-30, 0, 0)}, "thigh_r": {"rot": (-22, 0, 0)},
    "shin_l": {"rot": (30, 0, 0)}, "shin_r": {"rot": (24, 0, 0)},
    "float_ul_upper": {"rot": (88, 0, -40), "loc": (0, 0, -0.75)},
    "float_ur_upper": {"rot": (88, 0, 40), "loc": (0, 0, -0.75)},
    "float_ll_upper": {"rot": (90, 0, -35), "loc": (0, 0, -0.75)},
    "float_lr_upper": {"rot": (90, 0, 35), "loc": (0, 0, -0.75)},
})
key(30)

# 14. EVENT ANIMATION: Cast (Infinity, Blue, Red, Lock, RCT — 1..24)
new_action("Cast")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (-8, 0, 0)},
    "upper_arm_r": {"rot": (-85, 0, 12)}, "forearm_r": {"rot": (-70, 0, 0)},
    "upper_arm_l": {"rot": (-55, 0, -18)}, "forearm_l": {"rot": (-85, 0, 0)},
    "hips": {"loc": (0, 0, 0.04)},
    "float_ul_upper": {"rot": (-35, 0, -32), "loc": (0, -0.20, 0.22)},
    "float_ur_upper": {"rot": (-35, 0, 32), "loc": (0, -0.20, 0.22)},
    "float_ll_upper": {"rot": (-25, 0, -25), "loc": (0, -0.25, 0.10)},
    "float_lr_upper": {"rot": (-25, 0, 25), "loc": (0, -0.25, 0.10)},
})
key(8)
set_pose({
    "spine": {"rot": (8, 0, 0)},
    "upper_arm_r": {"rot": (-92, 0, -6)}, "forearm_r": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (-85, 0, 6)}, "forearm_l": {"rot": (-18, 0, 0)},
    "float_ul_upper": {"rot": (-52, 0, 22), "loc": (-0.18, -0.48, 0.10)},
    "float_ur_upper": {"rot": (-52, 0, -22), "loc": (0.18, -0.48, 0.10)},
    "float_ll_upper": {"rot": (-36, 0, 18), "loc": (-0.18, -0.44, 0.0)},
    "float_lr_upper": {"rot": (-36, 0, -18), "loc": (0.18, -0.44, 0.0)},
})
key(16)
set_pose({}); key(24)

# 15. EVENT ANIMATION: CastUltimate (Hollow Purple — all 6 hands converge & blast forward, 1..28)
new_action("CastUltimate")
set_pose({}); key(1)
set_pose({
    "spine": {"rot": (-12, 0, 0)},
    "upper_arm_r": {"rot": (-100, 0, 32)}, "forearm_r": {"rot": (-45, 0, 0)},
    "upper_arm_l": {"rot": (-100, 0, -32)}, "forearm_l": {"rot": (-45, 0, 0)},
    "float_ul_upper": {"rot": (-60, 0, -35), "loc": (0.15, 0.10, 0.25)},
    "float_ur_upper": {"rot": (-60, 0, 35), "loc": (-0.15, 0.10, 0.25)},
    "float_ll_upper": {"rot": (-35, 0, -28)},
    "float_lr_upper": {"rot": (-35, 0, 28)},
})
key(9)
set_pose({
    "spine": {"rot": (14, 0, 0)},
    "hips": {"loc": (0, -0.04, -0.05)},
    "upper_arm_r": {"rot": (-92, 0, 12)}, "forearm_r": {"rot": (-4, 0, 0)},
    "upper_arm_l": {"rot": (-92, 0, -12)}, "forearm_l": {"rot": (-4, 0, 0)},
    "float_ul_upper": {"rot": (-62, 0, 34), "loc": (-0.36, -0.62, 0.02)},
    "float_ur_upper": {"rot": (-62, 0, -34), "loc": (0.36, -0.62, 0.02)},
    "float_ll_upper": {"rot": (-48, 0, 28), "loc": (-0.32, -0.58, 0.08)},
    "float_lr_upper": {"rot": (-48, 0, -28), "loc": (0.32, -0.58, 0.08)},
})
key(18)
set_pose({}); key(28)

# 16. EVENT ANIMATION: CastDomain (Domain Expansion — levitate & spread all 6 arms wide, 1..34)
new_action("CastDomain")
set_pose({}); key(1)
set_pose({
    "hips": {"loc": (0, 0, -0.10)},
    "spine": {"rot": (16, 0, 0)},
    "upper_arm_r": {"rot": (-35, 0, 20)}, "forearm_r": {"rot": (-95, 0, 0)},
    "upper_arm_l": {"rot": (-35, 0, -20)}, "forearm_l": {"rot": (-95, 0, 0)},
    "float_ul_upper": {"rot": (15, 0, 28), "loc": (0, 0, -0.15)},
    "float_ur_upper": {"rot": (15, 0, -28), "loc": (0, 0, -0.15)},
})
key(8)
set_pose({
    "hips": {"loc": (0, 0, 0.28)},
    "spine": {"rot": (-18, 0, 0)},
    "head": {"rot": (-22, 0, 0)},
    "upper_arm_r": {"rot": (-128, 0, -45)}, "forearm_r": {"rot": (-10, 0, 0)},
    "upper_arm_l": {"rot": (-128, 0, 45)}, "forearm_l": {"rot": (-10, 0, 0)},
    "thigh_l": {"rot": (12, 0, 0)}, "thigh_r": {"rot": (-18, 0, 0)}, "shin_r": {"rot": (32, 0, 0)},
    "mane": {"rot": (26, 0, 0)},
    "float_ul_upper": {"rot": (38, 0, 42), "loc": (0.28, 0.0, 0.45)},
    "float_ul_fore": {"rot": (-35, 0, 0)},
    "float_ur_upper": {"rot": (38, 0, -42), "loc": (-0.28, 0.0, 0.45)},
    "float_ur_fore": {"rot": (-35, 0, 0)},
    "float_ll_upper": {"rot": (22, 0, 36), "loc": (0.25, 0.0, 0.20)},
    "float_ll_fore": {"rot": (-25, 0, 0)},
    "float_lr_upper": {"rot": (22, 0, -36), "loc": (-0.25, 0.0, 0.20)},
    "float_lr_fore": {"rot": (-25, 0, 0)},
})
key(20)
set_pose({}); key(34)

bpy.ops.object.mode_set(mode="OBJECT")

# Retarget the local motion library only after the complete six-arm rig exists.
import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from asura_retarget import build_retargeted_actions

retarget_report = build_retargeted_actions(arm, scene)
print("RETARGETED_ACTIONS", retarget_report["retargeted"])
print("MC_ACTIONS", retarget_report["actions"])

# ---------------------------------------------------------------- render preview checks
bpy.ops.object.camera_add(location=(2.6, -6.0, 2.25))
cam = bpy.context.object
move_to_collection(cam, preview_collection)
cam.rotation_euler = (Vector((0, 0, 1.06)) - cam.location).to_track_quat("-Z", "Y").to_euler()
cam.data.type = "ORTHO"
cam.data.ortho_scale = 4.0
scene.camera = cam
bpy.ops.object.light_add(type="AREA", location=(2.4, -3.0, 3.4))
key_light = bpy.context.object
move_to_collection(key_light, preview_collection)
key_light.data.energy = 520
key_light.data.shape = "DISK"
key_light.data.size = 4.0
key_light.rotation_euler = (Vector((0, 0, 1)) - key_light.location).to_track_quat("-Z", "Y").to_euler()

# Pack the supplied concept into the editable project as a viewport reference.
if os.path.isfile(REFERENCE_IMAGE):
    reference = bpy.data.images.load(REFERENCE_IMAGE, check_existing=True)
    reference.pack()
    bpy.ops.object.empty_add(type="IMAGE", location=(0, 0.72, 1.05), rotation=(math.radians(90), 0, 0))
    reference_empty = bpy.context.object
    move_to_collection(reference_empty, reference_collection)
    reference_empty.name = "REF_Asura_Concept"
    reference_empty.data = reference
    reference_empty.empty_display_size = 2.0
    reference_empty.color[3] = 0.7
    reference_empty.hide_render = True
    reference_empty.hide_set(True)

scene.render.engine = "BLENDER_WORKBENCH"
scene.display.shading.light = "STUDIO"
scene.display.shading.color_type = "MATERIAL"
scene.display.shading.background_type = "WORLD"
scene.display.shading.show_shadows = True
scene.display.shading.show_cavity = True
scene.display.shading.cavity_type = "BOTH"
scene.display.shading.curvature_ridge_factor = 1.15
scene.display.shading.curvature_valley_factor = 1.0
if scene.world is None:
    scene.world = bpy.data.worlds.new("AsuraWorld")
scene.world.color = (0.055, 0.045, 0.065)
scene.render.resolution_x = 720
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"

here = os.path.dirname(os.path.abspath(__file__))


def activate_action(name):
    action = bpy.data.actions[name]
    arm.animation_data.action = action
    if hasattr(arm.animation_data, "action_slot") and action.slots:
        arm.animation_data.action_slot = action.slots[0]


activate_action("Idle")
scene.frame_set(12)
bpy.context.view_layer.update()
scene.render.filepath = os.path.join(here, "preview_asura_quarter.png")
bpy.ops.render.render(write_still=True)

activate_action("CastDomain")
scene.frame_set(20)
bpy.context.view_layer.update()
scene.render.filepath = os.path.join(here, "preview_asura_domain.png")
bpy.ops.render.render(write_still=True)

activate_action("MC_Combo_01")
scene.frame_set(60)
bpy.context.view_layer.update()
scene.render.filepath = os.path.join(here, "preview_asura_attack.png")
bpy.ops.render.render(write_still=True)

# Reset to Idle frame 1 before export
activate_action("Idle")
scene.frame_set(1)
bpy.context.view_layer.update()

bpy.ops.object.select_all(action="DESELECT")
arm.hide_set(False)
body.hide_set(False)
arm.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = arm

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

# Blender constraints are for authoring only. The game exports use keyed bone
# motion; the native .blend saved above retains the full live IK/FK controls.
for pose_bone in arm.pose.bones:
    for constraint in list(pose_bone.constraints):
        pose_bone.constraints.remove(constraint)

bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format="GLB",
    export_animations=True,
    export_animation_mode="ACTIONS",
    export_apply=True,
    export_def_bones=True,
    use_selection=True,
)

bpy.ops.export_scene.fbx(
    filepath=OUT_FBX,
    use_selection=True,
    object_types={"ARMATURE", "MESH"},
    # Keep animation controls in the editable .blend; game exports contain only
    # the deform skeleton, matching the GLB and avoiding unused control joints.
    use_armature_deform_only=True,
    add_leaf_bones=False,
    bake_anim=True,
    bake_anim_use_all_actions=True,
    bake_anim_use_nla_strips=False,
    bake_anim_force_startend_keying=True,
    bake_anim_simplify_factor=0.0,
    apply_unit_scale=True,
    axis_forward="-Z",
    axis_up="Y",
)
print("ASURA_OUTPUTS", {"glb": OUT_GLB, "fbx": OUT_FBX, "blend": OUT_BLEND})

print("WROTE", OUT_GLB)
print("ACTIONS", [a.name for a in bpy.data.actions])
print("TRIS", len(body.data.loop_triangles) or sum(len(p.vertices) - 2 for p in body.data.polygons))

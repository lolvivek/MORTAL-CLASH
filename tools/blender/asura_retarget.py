"""Retarget the local Motifect combat pack onto the Asura six-arm rig.

The source FBX armatures are deleted after baking. Only retargeted Asura actions
remain in the deliverable; the original source files are never modified.
"""
import math
import os

import bpy
from mathutils import Quaternion, Vector


ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
RESOURCES = os.path.join(ROOT, "viveks res")

CLIPS = [
    ("MC_Punch_01", "Motifect_combat_complete_v1_0", "jab_right", "attack"),
    ("MC_Punch_02", "Motifect_combat_complete_v1_0", "hook_left", "attack"),
    ("MC_Combo_01", "Motifect_combat_complete_v1_0", "combo_jab_cross", "attack"),
    ("MC_Combo_02", "Motifect_combat_complete_v1_0", "combo_hook_uppercut", "attack"),
    ("MC_Kick_01", "Motifect_combat_complete_v1_0", "front_kick", "attack"),
    ("MC_Spinning_Kick", "Motifect_combat_complete_v1_0", "spinning_kick", "attack"),
    ("MC_Block", "Motifect_combat_complete_v1_0", "block_high", "defense"),
    ("MC_Dodge", "Motifect_combat_complete_v1_0", "dodge_left", "dodge"),
    ("MC_Hit_Light", "Motifect_combat_complete_v1_0", "hit_react_body", "hit"),
    ("MC_Knockback", "Motifect_combat_complete_v1_0", "stagger_backward", "hit"),
    ("MC_Hit_Heavy", "Motifect_combat_complete_v1_0", "knockdown_fall", "hit"),
    ("MC_Heavy_Attack", "Motifect_fantasy_and_magic_v1_0", "ground_slam_both_fists", "attack"),
    ("MC_Special_Attack", "Motifect_fantasy_and_magic_v1_0", "cast_dark_summon", "special"),
    ("MC_Special_Charge", "Motifect_fantasy_and_magic_v1_0", "power_charge_buildup", "special"),
    ("MC_Supernatural_Claw", "Motifect_fantasy_and_magic_v1_0", "dragon_claw_swipe", "attack"),
]

BODY_MAP = {
    "hips": ("Spine1",),
    "spine": ("Spine2", "Chest"),
    "neck": ("Neck1", "Neck2"),
    "head": ("Head",),
    "jaw": ("Jaw",),
    "shoulder_l": ("LeftShoulder",),
    "upper_arm_l": ("LeftArm",),
    "forearm_l": ("LeftForeArm",),
    "hand_l": ("LeftHand",),
    "thigh_l": ("LeftLeg",),
    "shin_l": ("LeftShin",),
    "foot_l": ("LeftFoot",),
    "toe_l": ("LeftToeBase",),
    "shoulder_r": ("RightShoulder",),
    "upper_arm_r": ("RightArm",),
    "forearm_r": ("RightForeArm",),
    "hand_r": ("RightHand",),
    "thigh_r": ("RightLeg",),
    "shin_r": ("RightShin",),
    "foot_r": ("RightFoot",),
    "toe_r": ("RightToeBase",),
}

DIGIT_SOURCE = {
    "thumb": "Thumb",
    "index": "Index",
    "middle": "Middle",
    "ring": "Ring",
    "pinky": "Pinky",
}


def _assign_action(obj, action):
    obj.animation_data_create()
    obj.animation_data.action = action
    if hasattr(obj.animation_data, "action_slot") and action.slots:
        obj.animation_data.action_slot = action.slots[0]


def _new_action(arm, name):
    action = bpy.data.actions.new(name)
    action.use_fake_user = True
    _assign_action(arm, action)
    return action


def _key_pose(arm, frame):
    for pb in arm.pose.bones:
        pb.keyframe_insert("rotation_euler", frame=frame)
        pb.keyframe_insert("location", frame=frame)


def _reset_pose(arm):
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.location = (0.0, 0.0, 0.0)


def _q_world_delta(rest_world, basis):
    return rest_world @ basis @ rest_world.inverted()


def _retarget_one(arm, scene, action_name, fbx_path, style):
    before_objects = set(bpy.data.objects)
    before_actions = set(bpy.data.actions)
    if not os.path.isfile(fbx_path):
        raise FileNotFoundError(f"Required retarget source is missing: {fbx_path}")

    bpy.ops.object.select_all(action="DESELECT")
    bpy.ops.import_scene.fbx(filepath=fbx_path, use_anim=True)
    imported_objects = set(bpy.data.objects) - before_objects
    source_arm = next((obj for obj in imported_objects if obj.type == "ARMATURE"), None)
    if source_arm is None or source_arm.animation_data is None or source_arm.animation_data.action is None:
        for obj in imported_objects:
            bpy.data.objects.remove(obj, do_unlink=True)
        raise RuntimeError(f"No animated humanoid armature was imported from {fbx_path}")

    source_action = source_arm.animation_data.action
    _assign_action(source_arm, source_action)
    start, end = (int(round(v)) for v in source_action.frame_range)
    scene.frame_set(start)
    bpy.context.view_layer.update()
    source_object_base = source_arm.matrix_world.copy()
    source_object_base_q = source_object_base.to_quaternion()
    source_object_base_pos = source_object_base.translation.copy()
    source_scale = source_object_base.to_scale().x
    target_object_inv = arm.matrix_world.inverted()
    target_object_q = arm.matrix_world.to_quaternion()

    source_rest_q = {}
    target_rest_q = {}
    for target_name, source_names in BODY_MAP.items():
        if target_name not in arm.data.bones:
            continue
        target_rest_q[target_name] = target_object_q @ arm.data.bones[target_name].matrix_local.to_quaternion()
        for source_name in source_names:
            if source_name in source_arm.data.bones:
                source_rest_q[source_name] = source_object_base_q @ source_arm.data.bones[source_name].matrix_local.to_quaternion()

    target_bone_map = {}
    for target_name, source_names in BODY_MAP.items():
        if target_name not in arm.pose.bones:
            continue
        names = tuple(name for name in source_names if name in source_arm.pose.bones)
        if names:
            target_bone_map[target_name] = names
    if not any(name in target_bone_map for name in ("upper_arm_l", "upper_arm_r", "thigh_l", "thigh_r")):
        raise RuntimeError(f"The imported skeleton from {fbx_path} did not match the humanoid retarget map")

    # FBX clips often carry a non-zero T-pose correction in their first sample.
    # Treat that sample as the neutral pose and transfer only its motion delta.
    source_basis_start = {
        source_name: source_arm.pose.bones[source_name].matrix_basis.copy()
        for sources in target_bone_map.values()
        for source_name in sources
    }
    source_location_start = {
        source_name: matrix.translation.copy()
        for source_name, matrix in source_basis_start.items()
    }

    # Use the source's authored timing, bake each sample at its original 30 fps,
    # and add a restrained response from the four extra spectral arms.
    scene.render.fps = 30
    _reset_pose(arm)
    target_action = _new_action(arm, action_name)
    rest_rotations = {
        target_name: target_rest_q[target_name]
        for target_name in target_bone_map
        if target_name in target_rest_q
    }
    for frame in range(start, end + 1):
        scene.frame_set(frame)
        bpy.context.view_layer.update()
        _reset_pose(arm)
        source_eval = source_arm.evaluated_get(bpy.context.evaluated_depsgraph_get())

        # Transfer root motion from the FBX armature object into the rig's root bone.
        root = arm.pose.bones.get("root")
        if root:
            source_world = source_eval.matrix_world.copy()
            world_pos_delta = source_world.translation - source_object_base_pos
            local_pos_delta = target_object_inv.to_3x3() @ world_pos_delta
            root_rest_q = target_object_q @ arm.data.bones["root"].matrix_local.to_quaternion()
            root_motion = 0.65 if style in ("dodge", "hit") else 0.12
            root.location = (root_rest_q.inverted() @ local_pos_delta) * root_motion
            object_delta = source_world.to_quaternion() @ source_object_base_q.inverted()
            root.rotation_euler = (root_rest_q.inverted() @ object_delta @ root_rest_q).to_euler("XYZ")

            # The source knockdown lowers its armature object as it falls. Asura's
            # root starts at ground level, so transferring that drop as well puts
            # the entire lying pose under the floor. Restore world-up gradually
            # in the target root's local axes as the source reaches the ground.
            if action_name == "MC_Hit_Heavy":
                fall_amount = min(1.0, max(0.0, abs(root.rotation_euler.x) / 1.55))
                up_local = arm.data.bones["root"].matrix_local.to_3x3().inverted() @ Vector((0.0, 0.0, 1.0))
                root.location += up_local * (1.25 * fall_amount)

        for target_name, source_names in target_bone_map.items():
            target_pb = arm.pose.bones[target_name]
            target_rest = rest_rotations.get(target_name)
            if target_rest is None:
                continue
            world_delta = Quaternion()
            for source_name in source_names:
                source_pb = source_arm.pose.bones[source_name]
                src_rest = source_rest_q[source_name]
                source_delta = source_pb.matrix_basis.to_quaternion() @ source_basis_start[source_name].to_quaternion().inverted()
                world_delta = _q_world_delta(src_rest, source_delta) @ world_delta
            target_pb.rotation_euler = (target_rest.inverted() @ world_delta @ target_rest).to_euler("XYZ")

            # Match local translation channels (primarily the knees and hands),
            # converting the source's centimetre-scale rig into the 2 m Asura rig.
            if len(source_names) == 1:
                source_pb = source_arm.pose.bones[source_names[0]]
                source_rest_matrix = source_arm.data.bones[source_names[0]].matrix_local
                source_rest_world = source_object_base @ source_rest_matrix
                source_delta_loc = source_pb.matrix_basis.translation - source_location_start[source_names[0]]
                world_delta_loc = source_rest_world.to_3x3() @ source_delta_loc * source_scale
                target_rest_matrix = arm.matrix_world @ arm.data.bones[target_name].matrix_local
                target_pb.location = target_rest_matrix.to_3x3().inverted() @ (target_object_inv.to_3x3() @ world_delta_loc)

        # Floating arms counterbalance or join the strike while the two human
        # arms and legs follow the imported source clip.
        frame_t = (frame - start) / max(1, end - start)
        pulse = math.sin(math.pi * frame_t)
        for tag in ("ul", "ll", "ur", "lr"):
            side = 1.0 if tag.endswith("l") else -1.0
            upper = arm.pose.bones[f"float_{tag}_upper"]
            fore = arm.pose.bones[f"float_{tag}_fore"]
            hand = arm.pose.bones[f"float_{tag}_hand"]
            upper.rotation_euler = (math.radians(-12.0 * pulse), 0.0, math.radians(side * (12.0 + 24.0 * pulse)))
            fore.rotation_euler = (math.radians((8.0 if style == "defense" else -6.0) * pulse), 0.0, math.radians(-side * 12.0 * pulse))
            hand.rotation_euler = (math.radians(12.0 * pulse), 0.0, 0.0)
            if style == "defense":
                upper.rotation_euler.x = math.radians(-22.0)
            elif style == "hit":
                upper.rotation_euler.x = math.radians(20.0 * pulse)
            elif style == "dodge":
                upper.rotation_euler.x = math.radians(-18.0 * pulse)

        for side in ("l", "r", "ul", "ll", "ur", "lr"):
            for digit in DIGIT_SOURCE:
                for segment in range(1, 4):
                    finger_name = f"finger_{'main_' if side in ('l', 'r') else ''}{side}_{digit}_{segment}"
                    finger = arm.pose.bones.get(finger_name)
                    if finger:
                        curl = (16.0 + 24.0 * pulse) if style in ("attack", "special") else (8.0 + 10.0 * pulse)
                        finger.rotation_euler.x = math.radians(curl / segment)

        _key_pose(arm, frame)

    target_action.use_fake_user = True

    # Remove imported skeletons and their temporary actions; only baked target
    # actions are retained in Asura.blend and the game exports.
    for obj in imported_objects:
        bpy.data.objects.remove(obj, do_unlink=True)
    for action in set(bpy.data.actions) - before_actions:
        if action != target_action:
            action.use_fake_user = False
            bpy.data.actions.remove(action, do_unlink=True)
    bpy.context.view_layer.objects.active = arm
    return target_action


def _copy_action(arm, source_name, target_name):
    source = bpy.data.actions.get(source_name)
    if source is None:
        raise RuntimeError(f"Cannot create {target_name}: source action {source_name} is missing")
    duplicate = source.copy()
    duplicate.name = target_name
    duplicate.use_fake_user = True
    return duplicate


def _make_land_action(arm):
    action = _new_action(arm, "MC_Land")
    _reset_pose(arm)
    _key_pose(arm, 1)
    _reset_pose(arm)
    arm.pose.bones["hips"].rotation_euler.x = math.radians(-14)
    arm.pose.bones["spine"].rotation_euler.x = math.radians(12)
    arm.pose.bones["thigh_l"].rotation_euler.x = math.radians(-20)
    arm.pose.bones["thigh_r"].rotation_euler.x = math.radians(-18)
    arm.pose.bones["shin_l"].rotation_euler.x = math.radians(28)
    arm.pose.bones["shin_r"].rotation_euler.x = math.radians(26)
    _key_pose(arm, 5)
    _reset_pose(arm)
    arm.pose.bones["hips"].location.z = -0.025
    arm.pose.bones["spine"].rotation_euler.x = math.radians(-6)
    for tag in ("ul", "ll", "ur", "lr"):
        arm.pose.bones[f"float_{tag}_upper"].rotation_euler.x = math.radians(12)
    _key_pose(arm, 12)
    _reset_pose(arm)
    _key_pose(arm, 20)
    return action


def _make_spectral_idle(arm):
    action = _new_action(arm, "MC_Supernatural_Arms_Idle")
    for frame, phase in ((1, 0.0), (12, 1.0), (24, 0.0), (36, -1.0), (48, 0.0)):
        _reset_pose(arm)
        for tag in ("ul", "ll", "ur", "lr"):
            side = 1.0 if tag.endswith("l") else -1.0
            upper = arm.pose.bones[f"float_{tag}_upper"]
            fore = arm.pose.bones[f"float_{tag}_fore"]
            upper.rotation_euler = (math.radians(6.0 * phase), 0.0, math.radians(side * 8.0 * phase))
            fore.rotation_euler.x = math.radians(-5.0 * phase)
            finger = arm.pose.bones.get(f"finger_{tag}_middle_1")
            if finger:
                finger.rotation_euler.x = math.radians(12.0 * phase)
        _key_pose(arm, frame)
    return action


def build_retargeted_actions(arm, scene):
    """Import, adapt, bake, and organize compatible humanoid and magic clips."""
    if arm is None or arm.type != "ARMATURE":
        raise ValueError("Expected the Asura armature object")
    bpy.context.view_layer.objects.active = arm
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    for action_name, pack, clip, style in CLIPS:
        source_path = os.path.join(RESOURCES, pack, "Animations", f"{clip}.fbx")
        _retarget_one(arm, scene, action_name, source_path, style)

    for legacy_name, mc_name in (
        ("Idle", "MC_Idle"),
        ("Walk", "MC_Walk"),
        ("Run", "MC_Run"),
        ("Jump", "MC_Jump"),
        ("Death", "MC_Death"),
        ("AttackDual", "MC_Supernatural_Arms_Attack"),
        ("Block", "MC_Supernatural_Arms_Defense"),
    ):
        _copy_action(arm, legacy_name, mc_name)
    _make_land_action(arm)
    _make_spectral_idle(arm)

    bpy.context.view_layer.objects.active = arm
    return {
        "retargeted": [name for name, _pack, _clip, _style in CLIPS],
        "actions": sorted(action.name for action in bpy.data.actions if action.name.startswith("MC_")),
    }

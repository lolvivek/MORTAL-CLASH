"""Build 3D world-space FX & UI prop GLB models for MORTAL CLASH.

Exports to public/assets/models/props/:
  LockReticle.glb     - 3D target lock-on diamond & rune ring
  ShrineBeacon.glb    - 3D floating interact beacon above the shrine
  DomainGate.glb      - 3D sculpted arcane monoliths for Domain Expansion
  StasisCage.glb      - 3D sculpted prism/cage for Mass Lock
  MenuPedestal.glb    - 3D ornate showcase ring for main menu fighter display

Run headless:
  "D:/blender/blender.exe" -b --factory-startup -P tools/blender/make_fx_props.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "assets", "models", "props")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def make_mat(name, rgb, roughness=0.35, metallic=0.5, emission=None, emission_strength=0.0):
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
    return m


def link_mesh(name, bm, mat):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        ob.data.materials.append(mat)
    return ob


def export_glb(objects, path):
    bpy.ops.object.select_all(action="DESELECT")
    for ob in objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print(f"Exported {path}")


def add_ring(bm, R, r, segs=16, z=0.0):
    rings = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2
        ring = []
        for j in range(6):
            b = (j / 6) * math.pi * 2
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            zz = z + r * math.sin(b)
            ring.append(bm.verts.new((x, y, zz)))
        rings.append(ring)
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(6):
            jn = (j + 1) % 6
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))


def build_lock_reticle():
    reset_scene()
    gold = make_mat("LockGold", (0.95, 0.78, 0.38), roughness=0.25, metallic=0.85, emission=(0.85, 0.62, 0.22), emission_strength=1.4)
    crimson = make_mat("LockCrimson", (1.0, 0.25, 0.30), roughness=0.2, metallic=0.3, emission=(1.0, 0.22, 0.26), emission_strength=2.4)

    objs = []
    # Horizontal ring around enemy waist/chest
    bm = bmesh.new()
    add_ring(bm, 0.82, 0.024, segs=24, z=0.0)
    objs.append(link_mesh("ReticleRing", bm, gold))

    # 4 orbiting diamond chevrons
    bm = bmesh.new()
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2
        cx = math.cos(ang) * 0.94
        cy = math.sin(ang) * 0.94
        m = Matrix.Translation((cx, cy, 0.0)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Diagonal((0.12, 0.06, 0.14, 1.0))
        bmesh.ops.create_icosphere(bm, subdivisions=0, radius=1.0, matrix=m)
    objs.append(link_mesh("ReticleDiamonds", bm, crimson))

    # Floating overhead lock crystal
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.14, radius2=0.005, depth=0.26,
                          matrix=Matrix.Translation((0, 0, 1.15)) @ Matrix.Rotation(math.pi, 4, 'X'))
    objs.append(link_mesh("ReticleMarker", bm, crimson))

    export_glb(objs, os.path.join(OUT_DIR, "LockReticle.glb"))


def build_shrine_beacon():
    reset_scene()
    cyan = make_mat("BeaconCyan", (0.48, 0.86, 1.0), roughness=0.2, metallic=0.3, emission=(0.35, 0.78, 1.0), emission_strength=2.2)
    gold = make_mat("BeaconGold", (0.90, 0.72, 0.36), roughness=0.3, metallic=0.9, emission=(0.65, 0.50, 0.20), emission_strength=0.9)

    objs = []
    bm = bmesh.new()
    add_ring(bm, 1.45, 0.032, segs=24, z=0.0)
    objs.append(link_mesh("BeaconOuterRing", bm, cyan))

    bm = bmesh.new()
    for i in range(6):
        ang = (i / 6.0) * math.pi * 2
        m = Matrix.Translation((math.cos(ang) * 1.45, math.sin(ang) * 1.45, 0.16)) @ Matrix.Rotation(ang, 4, 'Z')
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.07, radius2=0.01, depth=0.22, matrix=m)
    objs.append(link_mesh("BeaconRunes", bm, gold))

    export_glb(objs, os.path.join(OUT_DIR, "ShrineBeacon.glb"))


def build_domain_gate():
    reset_scene()
    obsidian = make_mat("DomainObsidian", (0.10, 0.07, 0.18), roughness=0.45, metallic=0.6)
    violet = make_mat("DomainViolet", (0.68, 0.35, 1.0), roughness=0.2, metallic=0.25, emission=(0.62, 0.28, 1.0), emission_strength=2.2)

    objs = []
    # Two curved monolith pillars + floating lintel crest
    bm = bmesh.new()
    for sx in (-1.0, 1.0):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx * 0.55, 0, 2.2)) @ Matrix.Diagonal((0.46, 0.46, 4.4, 1.0)))
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.38, radius2=0.05, depth=0.9,
                              matrix=Matrix.Translation((sx * 0.55, 0, 4.85)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 3.85)) @ Matrix.Diagonal((2.2, 0.38, 0.42, 1.0)))
    objs.append(link_mesh("DomainMonolith", bm, obsidian))

    bm = bmesh.new()
    for sx in (-0.55, 0.55):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx, -0.24, 2.2)) @ Matrix.Diagonal((0.10, 0.05, 3.2, 1.0)))
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.26, matrix=Matrix.Translation((0, 0, 4.45)))
    objs.append(link_mesh("DomainRunes", bm, violet))

    export_glb(objs, os.path.join(OUT_DIR, "DomainGate.glb"))


def build_stasis_cage():
    reset_scene()
    crystal = make_mat("StasisCrystal", (0.78, 0.72, 1.0), roughness=0.2, metallic=0.35, emission=(0.65, 0.56, 1.0), emission_strength=2.0)

    objs = []
    bm = bmesh.new()
    add_ring(bm, 6.8, 0.06, segs=24, z=0.08)
    add_ring(bm, 6.8, 0.04, segs=24, z=2.6)
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2
        px = math.cos(ang) * 6.8
        py = math.sin(ang) * 6.8
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.14, radius2=0.02, depth=3.2,
                              matrix=Matrix.Translation((px, py, 1.6)) @ Matrix.Rotation(ang, 4, 'Z'))
    objs.append(link_mesh("StasisCageMesh", bm, crystal))

    export_glb(objs, os.path.join(OUT_DIR, "StasisCage.glb"))


def build_menu_pedestal():
    reset_scene()
    stone = make_mat("PedestalStone", (0.20, 0.17, 0.28), roughness=0.82, metallic=0.08)
    gold = make_mat("PedestalGold", (0.85, 0.66, 0.30), roughness=0.30, metallic=0.92)
    rune = make_mat("PedestalRune", (0.48, 0.78, 1.0), roughness=0.25, metallic=0.2, emission=(0.38, 0.72, 1.0), emission_strength=1.8)

    objs = []
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=2.15, radius2=1.95, depth=0.18,
                          matrix=Matrix.Translation((0, 0, 0.09)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=16, radius1=1.70, radius2=1.60, depth=0.14,
                          matrix=Matrix.Translation((0, 0, 0.25)))
    objs.append(link_mesh("PedestalBase", bm, stone))

    bm = bmesh.new()
    add_ring(bm, 1.64, 0.035, segs=24, z=0.32)
    add_ring(bm, 2.02, 0.03, segs=24, z=0.18)
    objs.append(link_mesh("PedestalTrim", bm, gold))

    bm = bmesh.new()
    for i in range(8):
        ang = (i / 8.0) * math.pi * 2
        m = Matrix.Translation((math.cos(ang) * 1.84, math.sin(ang) * 1.84, 0.20)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Diagonal((0.26, 0.09, 0.04, 1.0))
        bmesh.ops.create_cube(bm, size=1.0, matrix=m)
    objs.append(link_mesh("PedestalRunes", bm, rune))

    export_glb(objs, os.path.join(OUT_DIR, "MenuPedestal.glb"))


if __name__ == "__main__":
    build_lock_reticle()
    build_shrine_beacon()
    build_domain_gate()
    build_stasis_cage()
    build_menu_pedestal()
    print("All prop GLBs built successfully.")

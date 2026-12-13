"""Build detailed low-poly 3D weapon GLB models for MORTAL CLASH.

Exports:
  public/assets/models/weapons/Katana.glb
  public/assets/models/weapons/Greatsword.glb
  public/assets/models/weapons/DualBlade.glb
  public/assets/models/weapons/Spear.glb

All weapons are authored Z-up in Blender with the grip centred at the origin,
so Blender's glTF Y-up export aligns the blade along +Y to match FighterModel
and HoodieModel hand sockets.

Run headless:
  "D:/blender/blender.exe" -b --factory-startup -P tools/blender/make_weapons.py
"""
import math
import os
import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "assets", "models", "weapons")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def make_mat(name, rgb, roughness=0.45, metallic=0.0, emission=None, emission_strength=0.0):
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


def link_mesh(name, bm, mat, smooth=False):
    mesh = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    for poly in mesh.polygons:
        poly.use_smooth = smooth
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


def add_diamond_blade_profile(bm, sections, curve_x_fn, half_w_fn, half_t_fn, spine_offset=0.0):
    """Build a beveled single- or double-edged blade lofted along Z."""
    rings = []
    for z in sections:
        cx = curve_x_fn(z)
        w = half_w_fn(z)
        t = half_t_fn(z)
        if spine_offset != 0.0:
            # Katana-style asymmetric wedge: thick flat spine (-X), razor edge (+X)
            pts = [
                (cx - w, -t * 0.85, z),
                (cx - w * 0.2, -t, z),
                (cx + w, 0.0, z),
                (cx - w * 0.2, t, z),
                (cx - w, t * 0.85, z),
            ]
        else:
            # Double-edged diamond cross-section
            pts = [
                (cx + w, 0.0, z),
                (cx, -t, z),
                (cx - w, 0.0, z),
                (cx, t, z),
            ]
        rings.append([bm.verts.new(p) for p in pts])

    n = len(rings[0])
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for j in range(n):
            jn = (j + 1) % n
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(reversed(rings[0]))
    return rings[-1]


def cap_tip(bm, top_ring, tip_pos):
    tip = bm.verts.new(tip_pos)
    n = len(top_ring)
    for j in range(n):
        jn = (j + 1) % n
        bm.faces.new((top_ring[j], top_ring[jn], tip))


def build_katana():
    reset_scene()
    steel = make_mat("KatanaSteel", (0.76, 0.82, 0.90), roughness=0.22, metallic=0.95)
    dark_steel = make_mat("KatanaTsuba", (0.16, 0.15, 0.22), roughness=0.38, metallic=0.88)
    wrap = make_mat("KatanaTsuka", (0.14, 0.08, 0.12), roughness=0.88, metallic=0.05)
    gold = make_mat("KatanaGold", (0.85, 0.68, 0.34), roughness=0.28, metallic=0.92)
    edge_glow = make_mat("KatanaEdge", (0.45, 0.84, 1.0), roughness=0.25, metallic=0.3, emission=(0.45, 0.84, 1.0), emission_strength=1.5)

    objs = []

    # Curved katana blade (length ~1.04m from z=0.14 to z=1.18)
    bm = bmesh.new()
    zs = [0.14 + i * (0.96 / 12) for i in range(13)]
    curve = lambda z: -0.055 * ((z - 0.14) / 1.04) ** 2
    half_w = lambda z: 0.026 * (1.0 - 0.22 * ((z - 0.14) / 1.04))
    half_t = lambda z: 0.0075 * (1.0 - 0.35 * ((z - 0.14) / 1.04))
    top = add_diamond_blade_profile(bm, zs, curve, half_w, half_t, spine_offset=1.0)
    # Kissaki (katana tip)
    tip_z = 1.21
    cap_tip(bm, top, (curve(tip_z) - 0.012, 0.0, tip_z))
    objs.append(link_mesh("Blade", bm, steel))

    # Glowing hamon edge strip along the cutting edge
    bm = bmesh.new()
    rings = []
    for z in zs[:-1]:
        cx = curve(z) + half_w(z) * 0.92
        r = [
            bm.verts.new((cx - 0.004, -0.002, z)),
            bm.verts.new((cx + 0.003, 0.0, z)),
            bm.verts.new((cx - 0.004, 0.002, z)),
        ]
        rings.append(r)
    for i in range(len(rings) - 1):
        for j in range(3):
            jn = (j + 1) % 3
            bm.faces.new((rings[i][j], rings[i][jn], rings[i + 1][jn], rings[i + 1][j]))
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    objs.append(link_mesh("HamonEdge", bm, edge_glow))

    # Habaki (golden blade collar)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.062, 0.024, 0.036), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.155), verts=bm.verts)
    objs.append(link_mesh("Habaki", bm, gold))

    # Ornate octagonal Tsuba guard with bevel
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.068, radius2=0.064, depth=0.018)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.125), verts=bm.verts)
    objs.append(link_mesh("Tsuba", bm, dark_steel))

    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.052, radius2=0.052, depth=0.022)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.125), verts=bm.verts)
    objs.append(link_mesh("TsubaRim", bm, gold))

    # Tsuka (oval handle with diamond wrap segments)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.022, radius2=0.024, depth=0.26)
    bmesh.ops.scale(bm, vec=(1.15, 0.85, 1.0), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, -0.01), verts=bm.verts)
    objs.append(link_mesh("Tsuka", bm, wrap))

    # Gold ito rings along hilt
    bm = bmesh.new()
    for i in range(5):
        z = -0.10 + i * 0.048
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.025, radius2=0.025, depth=0.012,
                              matrix=Matrix.Translation((0.0, 0.0, z)) @ Matrix.Diagonal((1.18, 0.88, 1.0, 1.0)))
    objs.append(link_mesh("TsukaRings", bm, gold))

    # Kashira pommel cap
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.028)
    bmesh.ops.scale(bm, vec=(1.15, 0.85, 1.2), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, -0.15), verts=bm.verts)
    objs.append(link_mesh("Kashira", bm, gold))

    export_glb(objs, os.path.join(OUT_DIR, "Katana.glb"))


def build_greatsword():
    reset_scene()
    steel = make_mat("GreatswordSteel", (0.68, 0.72, 0.80), roughness=0.28, metallic=0.94)
    dark = make_mat("GreatswordIron", (0.18, 0.16, 0.22), roughness=0.45, metallic=0.86)
    leather = make_mat("GreatswordGrip", (0.22, 0.12, 0.08), roughness=0.88, metallic=0.04)
    gold = make_mat("GreatswordGold", (0.85, 0.65, 0.28), roughness=0.3, metallic=0.92)
    rune = make_mat("GreatswordRune", (1.0, 0.64, 0.24), roughness=0.3, metallic=0.2, emission=(1.0, 0.56, 0.18), emission_strength=1.8)

    objs = []

    # Broad double-edged blade (length ~1.45m)
    bm = bmesh.new()
    zs = [0.16, 0.35, 0.70, 1.05, 1.38, 1.48]
    half_w = lambda z: 0.105 if z < 0.36 else (0.092 - 0.032 * ((z - 0.36) / 1.12))
    half_t = lambda z: 0.024 * (1.0 - 0.42 * ((z - 0.16) / 1.32))
    top = add_diamond_blade_profile(bm, zs, lambda z: 0.0, half_w, half_t, spine_offset=0.0)
    cap_tip(bm, top, (0.0, 0.0, 1.66))
    objs.append(link_mesh("Blade", bm, steel))

    # Central dark fuller ridge
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.038, 0.032, 0.92), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.66), verts=bm.verts)
    objs.append(link_mesh("Fuller", bm, dark))

    # Glowing rune inlays along both faces
    bm = bmesh.new()
    for sx in (-0.045, 0.045):
        for seg_z in (0.45, 0.68, 0.91):
            bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx, 0.0, seg_z)) @ Matrix.Diagonal((0.014, 0.032, 0.14, 1.0)))
    objs.append(link_mesh("Runes", bm, rune))

    # Winged crossguard
    bm = bmesh.new()
    for sx in (-1, 1):
        # Swept guard wings
        v0 = bm.verts.new((0.0, -0.035, 0.13))
        v1 = bm.verts.new((0.0, 0.035, 0.13))
        v2 = bm.verts.new((0.0, 0.035, 0.19))
        v3 = bm.verts.new((0.0, -0.035, 0.19))
        w0 = bm.verts.new((sx * 0.27, -0.02, 0.22))
        w1 = bm.verts.new((sx * 0.27, 0.02, 0.22))
        w2 = bm.verts.new((sx * 0.30, 0.015, 0.26))
        w3 = bm.verts.new((sx * 0.30, -0.015, 0.26))
        bm.faces.new((v0, v1, w1, w0))
        bm.faces.new((v1, v2, w2, w1))
        bm.faces.new((v2, v3, w3, w2))
        bm.faces.new((v3, v0, w0, w3))
        bm.faces.new((w0, w1, w2, w3))
    objs.append(link_mesh("Crossguard", bm, dark))

    # Center guard jewel
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.042)
    bmesh.ops.scale(bm, vec=(1.0, 1.15, 1.2), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.16), verts=bm.verts)
    objs.append(link_mesh("GuardGem", bm, rune))

    # Two-handed grip
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.028, radius2=0.032, depth=0.34)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, -0.04), verts=bm.verts)
    objs.append(link_mesh("Grip", bm, leather))

    # Heavy spiked pommel
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.056)
    bmesh.ops.scale(bm, vec=(1.2, 0.9, 1.3), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, -0.24), verts=bm.verts)
    objs.append(link_mesh("Pommel", bm, gold))

    export_glb(objs, os.path.join(OUT_DIR, "Greatsword.glb"))


def build_dual_blade():
    reset_scene()
    steel = make_mat("DualSteel", (0.78, 0.86, 0.94), roughness=0.2, metallic=0.95)
    dark = make_mat("DualGuard", (0.14, 0.14, 0.20), roughness=0.4, metallic=0.88)
    wrap = make_mat("DualGrip", (0.12, 0.10, 0.16), roughness=0.85, metallic=0.05)
    gold = make_mat("DualGold", (0.85, 0.68, 0.34), roughness=0.3, metallic=0.92)
    edge_glow = make_mat("DualEdge", (0.52, 0.88, 1.0), roughness=0.25, metallic=0.3, emission=(0.52, 0.88, 1.0), emission_strength=1.6)

    objs = []

    # Curved assassin tanto/dagger blade
    bm = bmesh.new()
    zs = [0.11 + i * (0.48 / 8) for i in range(9)]
    curve = lambda z: 0.032 * math.sin(((z - 0.11) / 0.48) * math.pi * 0.65)
    half_w = lambda z: 0.024 * (1.0 - 0.35 * ((z - 0.11) / 0.48))
    half_t = lambda z: 0.007 * (1.0 - 0.4 * ((z - 0.11) / 0.48))
    top = add_diamond_blade_profile(bm, zs, curve, half_w, half_t, spine_offset=1.0)
    cap_tip(bm, top, (curve(0.66) + 0.012, 0.0, 0.68))
    objs.append(link_mesh("Blade", bm, steel))

    # Glowing spine accent
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.008, 0.012, 0.40), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.018, 0.0, 0.34), verts=bm.verts)
    objs.append(link_mesh("EdgeGlow", bm, edge_glow))

    # Swept knuckle/hand guard
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(0.11, 0.034, 0.024), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.105), verts=bm.verts)
    objs.append(link_mesh("Guard", bm, dark))

    # Grip
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.019, radius2=0.022, depth=0.19)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.0), verts=bm.verts)
    objs.append(link_mesh("Grip", bm, wrap))

    # Ring pommel (built as octagon torus)
    bm = bmesh.new()
    segs = 12
    R, r = 0.042, 0.010
    rings = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2
        ring = []
        for j in range(6):
            b = (j / 6) * math.pi * 2
            x = (R + r * math.cos(b)) * math.cos(a)
            z = -0.14 + (R + r * math.cos(b)) * math.sin(a)
            y = r * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(6):
            jn = (j + 1) % 6
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    objs.append(link_mesh("RingPommel", bm, gold))

    export_glb(objs, os.path.join(OUT_DIR, "DualBlade.glb"))


def build_spear():
    reset_scene()
    wood = make_mat("SpearWood", (0.28, 0.16, 0.09), roughness=0.78, metallic=0.04)
    steel = make_mat("SpearSteel", (0.74, 0.80, 0.88), roughness=0.22, metallic=0.94)
    gold = make_mat("SpearGold", (0.85, 0.66, 0.30), roughness=0.3, metallic=0.92)
    tassel_mat = make_mat("SpearTassel", (0.68, 0.12, 0.18), roughness=0.88, metallic=0.02)
    core_glow = make_mat("SpearGlow", (0.68, 0.40, 1.0), roughness=0.25, metallic=0.3, emission=(0.68, 0.40, 1.0), emission_strength=1.8)

    objs = []

    # Carved octagonal shaft (z from -0.55 to +1.55)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.029, radius2=0.025, depth=2.10)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 0.50), verts=bm.verts)
    objs.append(link_mesh("Shaft", bm, wood))

    # Bronze grip bands & butt-cap spike
    bm = bmesh.new()
    for z in (-0.12, 0.22, 1.48, 1.56):
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.036, radius2=0.036, depth=0.045,
                              matrix=Matrix.Translation((0.0, 0.0, z)))
    # Winged cross-lug below spearhead
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0.0, 0.0, 1.54)) @ Matrix.Diagonal((0.20, 0.032, 0.038, 1.0)))
    # Butt spike
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=6, radius1=0.026, radius2=0.002, depth=0.14,
                          matrix=Matrix.Translation((0.0, 0.0, -0.62)) @ Matrix.Rotation(math.pi, 4, 'X'))
    objs.append(link_mesh("Fittings", bm, gold))

    # Leaf-shaped sculpted spearhead (z from 1.58 to 2.10)
    bm = bmesh.new()
    zs = [1.58, 1.66, 1.78, 1.92]
    half_w = lambda z: 0.032 if z < 1.62 else (0.078 if z < 1.72 else 0.078 * (1.0 - 0.58 * ((z - 1.70) / 0.25)))
    half_t = lambda z: 0.020 * (1.0 - 0.35 * ((z - 1.58) / 0.38))
    top = add_diamond_blade_profile(bm, zs, lambda z: 0.0, half_w, half_t, spine_offset=0.0)
    cap_tip(bm, top, (0.0, 0.0, 2.12))
    objs.append(link_mesh("SpearHead", bm, steel))

    # Glowing arcane core ridge inside spearhead
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.030)
    bmesh.ops.scale(bm, vec=(0.75, 0.85, 3.6), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 1.78), verts=bm.verts)
    objs.append(link_mesh("SpearCore", bm, core_glow))

    # Sculpted hanging tassel strands
    bm = bmesh.new()
    for a in range(5):
        ang = (a / 5.0) * math.pi * 2
        tx = math.cos(ang) * 0.032
        ty = math.sin(ang) * 0.032
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=5, radius1=0.018, radius2=0.006, depth=0.22,
            matrix=Matrix.Translation((tx, ty + 0.02, 1.37)) @ Matrix.Rotation(math.radians(10), 4, 'X'),
        )
    objs.append(link_mesh("Tassel", bm, tassel_mat))

    export_glb(objs, os.path.join(OUT_DIR, "Spear.glb"))


if __name__ == "__main__":
    build_katana()
    build_greatsword()
    build_dual_blade()
    build_spear()
    print("All weapon GLBs built successfully.")

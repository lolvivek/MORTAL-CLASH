"""Build sculpted low-poly 3D arena & environment GLB models for MORTAL CLASH.

Exports to public/assets/models/arena/:
  Shrine.glb
  Brazier.glb
  TempleColumn.glb
  TempleAltar.glb
  TempleBanner.glb
  RuinWall.glb
  BrokenColumn.glb
  Boulder.glb
  DarkTree.glb
  TrainingDummyPost.glb

Run headless:
  "D:/blender/blender.exe" -b --factory-startup -P tools/blender/make_arena_assets.py
"""
import math
import os
import random
import bpy
import bmesh
from mathutils import Matrix, Vector

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "assets", "models", "arena")
os.makedirs(OUT_DIR, exist_ok=True)


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    return bpy.context.scene


def make_mat(name, rgb, roughness=0.85, metallic=0.05, emission=None, emission_strength=0.0):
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


def build_shrine():
    reset_scene()
    stone = make_mat("ShrineStone", (0.38, 0.35, 0.45), roughness=0.88, metallic=0.04)
    stone_dark = make_mat("ShrineDark", (0.22, 0.20, 0.28), roughness=0.92, metallic=0.04)
    gold = make_mat("ShrineGold", (0.85, 0.68, 0.34), roughness=0.32, metallic=0.88)
    gem_mat = make_mat("ShrineGemMat", (0.48, 0.84, 1.0), roughness=0.18, metallic=0.35, emission=(0.24, 0.56, 1.0), emission_strength=2.2)

    objs = []

    # Stepped octagonal base plinth
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=1.90, radius2=1.75, depth=0.22,
                          matrix=Matrix.Translation((0, 0, 0.11)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=1.55, radius2=1.42, depth=0.20,
                          matrix=Matrix.Translation((0, 0, 0.32)))
    objs.append(link_mesh("ShrineBase", bm, stone))

    # Carved inner basin
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=1.05, radius2=0.92, depth=0.14,
                          matrix=Matrix.Translation((0, 0, 0.47)))
    objs.append(link_mesh("ShrineBasin", bm, stone_dark))

    # 4 curved golden obsidian shrine prongs + base clasps
    bm_gold = bmesh.new()
    bm_pillar = bmesh.new()
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2 + math.pi / 4.0
        ca, sa = math.cos(ang), math.sin(ang)
        # Stone plinth block at corner
        m = Matrix.Translation((ca * 1.25, sa * 1.25, 0.56)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Diagonal((0.36, 0.36, 0.34, 1.0))
        bmesh.ops.create_cube(bm_pillar, size=1.0, matrix=m)
        # Tapered golden spire angling inward
        m_spire = (
            Matrix.Translation((ca * 1.05, sa * 1.05, 1.15))
            @ Matrix.Rotation(ang, 4, 'Z')
            @ Matrix.Rotation(math.radians(-18), 4, 'Y')
        )
        bmesh.ops.create_cone(bm_gold, cap_ends=True, cap_tris=False, segments=4, radius1=0.14, radius2=0.02, depth=1.15, matrix=m_spire)
    objs.append(link_mesh("ShrinePillars", bm_pillar, stone_dark))
    objs.append(link_mesh("ShrineGoldProngs", bm_gold, gold))

    # Floating ShrineGem (named so Arena.ts can spin & bob it)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.40)
    bmesh.ops.scale(bm, vec=(0.82, 0.82, 1.38), verts=bm.verts)
    gem = link_mesh("ShrineGem", bm, gem_mat)
    gem.location = (0.0, 0.0, 1.82)
    objs.append(gem)

    # Golden halo ring around the gem
    bm = bmesh.new()
    segs = 16
    R, r = 0.68, 0.025
    rings = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2
        ring = []
        for j in range(6):
            b = (j / 6) * math.pi * 2
            x = (R + r * math.cos(b)) * math.cos(a)
            y = (R + r * math.cos(b)) * math.sin(a)
            z = r * math.sin(b)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)
    for i in range(segs):
        r0, r1 = rings[i], rings[(i + 1) % segs]
        for j in range(6):
            jn = (j + 1) % 6
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    halo = link_mesh("ShrineHalo", bm, gold)
    halo.location = (0.0, 0.0, 1.82)
    halo.rotation_euler = (math.radians(24), math.radians(15), 0.0)
    objs.append(halo)

    export_glb(objs, os.path.join(OUT_DIR, "Shrine.glb"))


def build_brazier():
    reset_scene()
    stone = make_mat("BrazierStone", (0.28, 0.25, 0.34), roughness=0.92, metallic=0.05)
    iron = make_mat("BrazierIron", (0.18, 0.17, 0.22), roughness=0.45, metallic=0.88)
    gold = make_mat("BrazierTrim", (0.78, 0.58, 0.26), roughness=0.36, metallic=0.88)
    embers = make_mat("BrazierEmbers", (1.0, 0.44, 0.12), roughness=0.5, metallic=0.0, emission=(1.0, 0.36, 0.08), emission_strength=2.5)

    objs = []

    # Fluted stone pedestal
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.62, radius2=0.50, depth=0.22,
                          matrix=Matrix.Translation((0, 0, 0.11)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.42, radius2=0.35, depth=0.88,
                          matrix=Matrix.Translation((0, 0, 0.66)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.36, radius2=0.56, depth=0.18,
                          matrix=Matrix.Translation((0, 0, 1.19)))
    objs.append(link_mesh("BrazierPedestal", bm, stone))

    # Iron fire bowl + 4 corner spikes/lugs
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.38, radius2=0.68, depth=0.34,
                          matrix=Matrix.Translation((0, 0, 1.40)))
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2 + math.pi / 4.0
        ca, sa = math.cos(ang), math.sin(ang)
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.06, radius2=0.015, depth=0.24,
            matrix=Matrix.Translation((ca * 0.66, sa * 0.66, 1.56)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(math.radians(22), 4, 'Y'),
        )
    objs.append(link_mesh("BrazierBowl", bm, iron))

    # Gold band
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.68, radius2=0.70, depth=0.06,
                          matrix=Matrix.Translation((0, 0, 1.54)))
    objs.append(link_mesh("BrazierBand", bm, gold))

    # Glowing ember mound
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.44)
    bmesh.ops.scale(bm, vec=(1.0, 1.0, 0.35), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.0, 0.0, 1.52), verts=bm.verts)
    objs.append(link_mesh("BrazierEmbers", bm, embers))

    export_glb(objs, os.path.join(OUT_DIR, "Brazier.glb"))


def build_temple_column():
    reset_scene()
    stone = make_mat("ColStone", (0.50, 0.47, 0.58), roughness=0.88, metallic=0.03)
    stone_dark = make_mat("ColBase", (0.32, 0.29, 0.38), roughness=0.92, metallic=0.03)
    gold = make_mat("ColGold", (0.82, 0.64, 0.30), roughness=0.35, metallic=0.88)

    objs = []
    # Plinth + torus collar
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.15)) @ Matrix.Diagonal((1.05, 1.05, 0.30, 1.0)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.52, radius2=0.44, depth=0.20,
                          matrix=Matrix.Translation((0, 0, 0.40)))
    objs.append(link_mesh("ColumnBase", bm, stone_dark))

    # Fluted column shaft (12-sided alternating radius)
    bm = bmesh.new()
    segs = 16
    rings = []
    for k, (z, r_base) in enumerate([(0.50, 0.43), (2.75, 0.39), (4.85, 0.36)]):
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.pi * 2
            r = r_base * (0.93 if i % 2 == 1 else 1.0)
            ring.append(bm.verts.new((math.cos(ang) * r, math.sin(ang) * r, z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segs):
            inext = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][inext], rings[k + 1][inext], rings[k + 1][i]))
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    objs.append(link_mesh("ColumnShaft", bm, stone))

    # Gold neck ring & stepped capital
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=12, radius1=0.41, radius2=0.41, depth=0.08,
                          matrix=Matrix.Translation((0, 0, 4.86)))
    objs.append(link_mesh("ColumnRing", bm, gold))

    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.38, radius2=0.56, depth=0.22,
                          matrix=Matrix.Translation((0, 0, 5.01)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 5.22)) @ Matrix.Diagonal((1.12, 1.12, 0.22, 1.0)))
    objs.append(link_mesh("ColumnCapital", bm, stone_dark))

    export_glb(objs, os.path.join(OUT_DIR, "TempleColumn.glb"))


def build_temple_altar():
    reset_scene()
    stone_dark = make_mat("AltarStone", (0.24, 0.21, 0.30), roughness=0.92, metallic=0.04)
    stone_light = make_mat("AltarTrimStone", (0.45, 0.42, 0.54), roughness=0.85, metallic=0.04)
    gold = make_mat("AltarGold", (0.85, 0.66, 0.32), roughness=0.32, metallic=0.9)
    orb_mat = make_mat("AltarOrbMat", (0.78, 0.56, 1.0), roughness=0.22, metallic=0.25, emission=(0.55, 0.24, 1.0), emission_strength=2.4)

    objs = []
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.12)) @ Matrix.Diagonal((2.5, 1.4, 0.24, 1.0)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.56)) @ Matrix.Diagonal((2.0, 1.0, 0.64, 1.0)))
    for sx in (-0.95, 0.95):
        bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((sx, 0, 0.50)) @ Matrix.Diagonal((0.30, 1.24, 0.72, 1.0)))
    objs.append(link_mesh("AltarBody", bm, stone_dark))

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.94)) @ Matrix.Diagonal((2.36, 1.26, 0.14, 1.0)))
    objs.append(link_mesh("AltarSlab", bm, stone_light))

    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.87)) @ Matrix.Diagonal((2.40, 1.30, 0.05, 1.0)))
    for i in range(4):
        ang = (i / 4.0) * math.pi * 2 + math.pi / 4.0
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=4, radius1=0.08, radius2=0.015, depth=0.35,
            matrix=Matrix.Translation((math.cos(ang) * 0.36, math.sin(ang) * 0.36, 1.15)) @ Matrix.Rotation(ang, 4, 'Z') @ Matrix.Rotation(math.radians(-16), 4, 'Y'),
        )
    objs.append(link_mesh("AltarGold", bm, gold))

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=0.32)
    orb = link_mesh("AltarOrb", bm, orb_mat)
    orb.location = (0.0, 0.0, 1.48)
    objs.append(orb)

    export_glb(objs, os.path.join(OUT_DIR, "TempleAltar.glb"))


def build_temple_banner():
    reset_scene()
    cloth = make_mat("BannerCloth", (0.50, 0.10, 0.16), roughness=0.90, metallic=0.02)
    gold = make_mat("BannerGold", (0.85, 0.66, 0.30), roughness=0.32, metallic=0.9)

    objs = []
    # Crossbar + finials at z = +1.55
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.045, radius2=0.045, depth=1.55,
        matrix=Matrix.Translation((0, 0, 1.55)) @ Matrix.Rotation(math.pi / 2, 4, 'Y'),
    )
    for sx in (-0.80, 0.80):
        bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.075, matrix=Matrix.Translation((sx, 0, 1.55)))
    # Gold border bars
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 1.46)) @ Matrix.Diagonal((1.22, 0.06, 0.10, 1.0)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, -1.05)) @ Matrix.Diagonal((1.22, 0.06, 0.10, 1.0)))
    objs.append(link_mesh("BannerRod", bm, gold))

    # Rippled 3D volumetric cloth with swallowtail V-cut bottom
    bm = bmesh.new()
    cols = 4
    rows = 6
    w = 1.18
    front = []
    back = []
    for r in range(rows + 1):
        t = r / rows
        z = 1.46 - t * 2.50
        wave = math.sin(t * math.pi * 2.2) * 0.055
        row_f = []
        row_b = []
        for c in range(cols + 1):
            u = c / cols - 0.5
            x = u * w
            # Swallowtail notch at bottom row
            z_off = 0.0
            if r == rows:
                z_off = (1.0 - abs(u) * 2.0) * 0.42 - 0.36
            y_fold = wave + math.cos(u * math.pi * 3.0) * 0.025
            row_f.append(bm.verts.new((x, y_fold + 0.018, z + z_off)))
            row_b.append(bm.verts.new((x, y_fold - 0.018, z + z_off)))
        front.append(row_f)
        back.append(row_b)

    for r in range(rows):
        for c in range(cols):
            bm.faces.new((front[r][c], front[r][c + 1], front[r + 1][c + 1], front[r + 1][c]))
            bm.faces.new((back[r][c + 1], back[r][c], back[r + 1][c], back[r + 1][c + 1]))
    # Side edges
    for r in range(rows):
        bm.faces.new((back[r][0], front[r][0], front[r + 1][0], back[r + 1][0]))
        bm.faces.new((front[r][cols], back[r][cols], back[r + 1][cols], front[r + 1][cols]))
    # Bottom edge
    for c in range(cols):
        bm.faces.new((front[rows][c], front[rows][c + 1], back[rows][c + 1], back[rows][c]))
    objs.append(link_mesh("BannerCloth", bm, cloth))

    export_glb(objs, os.path.join(OUT_DIR, "TempleBanner.glb"))


def build_ruin_wall():
    reset_scene()
    stone = make_mat("RuinStone", (0.36, 0.33, 0.44), roughness=0.92, metallic=0.03)
    stone_dark = make_mat("RuinDark", (0.25, 0.22, 0.31), roughness=0.95, metallic=0.02)
    stone_light = make_mat("RuinLight", (0.50, 0.47, 0.58), roughness=0.88, metallic=0.03)

    rng = random.Random(42)
    objs = []

    bm_main = bmesh.new()
    bm_dark = bmesh.new()
    bm_light = bmesh.new()

    # Staggered stone blocks forming a ruined wall (~5.4m wide, ~2.6m tall, ~1.0m thick)
    # Bottom course
    bmesh.ops.create_cube(bm_dark, size=1.0, matrix=Matrix.Translation((0, 0, 0.30)) @ Matrix.Diagonal((5.4, 1.05, 0.60, 1.0)))

    courses = [
        (-1.85, 0.90, 1.65, 0.92, 0.62),
        (-0.10, 0.90, 1.75, 0.95, 0.62),
        (1.75, 0.90, 1.70, 0.90, 0.62),
        (-1.60, 1.52, 1.40, 0.88, 0.60),
        (0.05, 1.52, 1.80, 0.90, 0.60),
        (1.65, 1.52, 1.20, 0.84, 0.60),
        (-1.20, 2.10, 1.30, 0.82, 0.54),
        (0.40, 2.08, 1.25, 0.84, 0.50),
    ]
    for i, (cx, cz, w, d, h) in enumerate(courses):
        target = bm_main if i % 2 == 0 else bm_light
        yaw = rng.uniform(-0.04, 0.04)
        m = Matrix.Translation((cx, rng.uniform(-0.04, 0.04), cz)) @ Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Diagonal((w, d, h, 1.0))
        bmesh.ops.create_cube(target, size=1.0, matrix=m)

    # Top merlon tooth
    bmesh.ops.create_cube(bm_light, size=1.0, matrix=Matrix.Translation((-1.25, 0, 2.55)) @ Matrix.Diagonal((0.95, 0.78, 0.45, 1.0)))

    objs.append(link_mesh("RuinDark", bm_dark, stone_dark))
    objs.append(link_mesh("RuinMain", bm_main, stone))
    objs.append(link_mesh("RuinLight", bm_light, stone_light))

    export_glb(objs, os.path.join(OUT_DIR, "RuinWall.glb"))


def build_broken_column():
    reset_scene()
    stone = make_mat("BrokenStone", (0.44, 0.41, 0.52), roughness=0.90, metallic=0.03)
    stone_dark = make_mat("BrokenDark", (0.28, 0.25, 0.34), roughness=0.95, metallic=0.02)

    objs = []
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 0.14)) @ Matrix.Diagonal((1.0, 1.0, 0.28, 1.0)))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=10, radius1=0.48, radius2=0.42, depth=0.18,
                          matrix=Matrix.Translation((0, 0, 0.37)))
    objs.append(link_mesh("BrokenBase", bm, stone_dark))

    # Jagged fractured shaft
    bm = bmesh.new()
    segs = 12
    bot = [bm.verts.new((math.cos((i / segs) * math.pi * 2) * 0.41, math.sin((i / segs) * math.pi * 2) * 0.41, 0.46)) for i in range(segs)]
    top = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2
        h = 1.95 + 0.45 * math.sin(a * 1.0 + 0.6) + 0.16 * math.cos(a * 3.0)
        top.append(bm.verts.new((math.cos(a) * 0.38, math.sin(a) * 0.38, h)))
    for i in range(segs):
        inext = (i + 1) % segs
        bm.faces.new((bot[i], bot[inext], top[inext], top[i]))
    bm.faces.new(reversed(bot))
    bm.faces.new(top)
    objs.append(link_mesh("BrokenShaft", bm, stone))

    export_glb(objs, os.path.join(OUT_DIR, "BrokenColumn.glb"))


def build_boulder():
    reset_scene()
    rock_mat = make_mat("BoulderRock", (0.30, 0.27, 0.36), roughness=0.95, metallic=0.02)
    moss_mat = make_mat("BoulderMoss", (0.20, 0.34, 0.24), roughness=0.95, metallic=0.0)

    rng = random.Random(101)
    objs = []

    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        n = rng.uniform(0.76, 1.18)
        v.co.x *= n * 1.12
        v.co.y *= n * 0.95
        v.co.z *= n * 0.80
        if v.co.z < -0.25:
            v.co.z = -0.25
    bmesh.ops.translate(bm, vec=(0, 0, 0.25), verts=bm.verts)
    objs.append(link_mesh("BoulderMain", bm, rock_mat))

    # Secondary jutting stone shard
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.52)
    bmesh.ops.scale(bm, vec=(1.1, 0.85, 0.75), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0.55, 0.30, 0.32), verts=bm.verts)
    objs.append(link_mesh("BoulderAccent", bm, moss_mat))

    export_glb(objs, os.path.join(OUT_DIR, "Boulder.glb"))


def build_dark_tree():
    reset_scene()
    bark = make_mat("TreeBark", (0.24, 0.16, 0.10), roughness=0.95, metallic=0.0)
    foliage_dark = make_mat("TreeFoliageDark", (0.14, 0.27, 0.18), roughness=0.94, metallic=0.0)
    foliage_mid = make_mat("TreeFoliageMid", (0.20, 0.35, 0.24), roughness=0.92, metallic=0.0)

    objs = []

    # Twisted trunk + flared roots
    bm = bmesh.new()
    segs = 7
    rings = []
    for k, (z, r, ox, oy) in enumerate([(0.0, 0.38, 0.0, 0.0), (1.1, 0.24, 0.08, -0.04), (2.3, 0.18, -0.05, 0.06), (3.4, 0.10, 0.0, 0.0)]):
        ring = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2 + k * 0.35
            rad = r * (1.22 if k == 0 and i % 2 == 0 else 1.0)
            ring.append(bm.verts.new((ox + math.cos(a) * rad, oy + math.sin(a) * rad, z)))
        rings.append(ring)
    for k in range(len(rings) - 1):
        for i in range(segs):
            inext = (i + 1) % segs
            bm.faces.new((rings[k][i], rings[k][inext], rings[k + 1][inext], rings[k + 1][i]))
    bm.faces.new(reversed(rings[0]))
    bm.faces.new(rings[-1])
    objs.append(link_mesh("TreeTrunk", bm, bark))

    # Layered asymmetric foliage tiers
    bm_d = bmesh.new()
    bm_m = bmesh.new()
    tiers = [
        (bm_d, 2.9, 1.85, 2.0, 0.0, 0.0),
        (bm_m, 3.9, 1.45, 1.8, 0.25, 0.06),
        (bm_d, 4.8, 1.05, 1.6, 0.60, -0.04),
    ]
    for bm_t, z, r, h, rot_z, lean in tiers:
        m = Matrix.Translation((lean, 0, z)) @ Matrix.Rotation(rot_z, 4, 'Z')
        bmesh.ops.create_cone(bm_t, cap_ends=True, cap_tris=False, segments=7, radius1=r, radius2=0.05, depth=h, matrix=m)
    objs.append(link_mesh("FoliageDark", bm_d, foliage_dark))
    objs.append(link_mesh("FoliageMid", bm_m, foliage_mid))

    export_glb(objs, os.path.join(OUT_DIR, "DarkTree.glb"))


def build_training_dummy_post():
    reset_scene()
    wood = make_mat("DummyWood", (0.30, 0.20, 0.12), roughness=0.92, metallic=0.0)
    iron = make_mat("DummyIron", (0.28, 0.26, 0.32), roughness=0.45, metallic=0.85)
    gold = make_mat("DummyRing", (0.78, 0.60, 0.28), roughness=0.38, metallic=0.88)

    objs = []
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.14, radius2=0.10, depth=1.35,
                          matrix=Matrix.Translation((0, 0, 0.675)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 1.25)) @ Matrix.Diagonal((0.95, 0.12, 0.12, 1.0)))
    objs.append(link_mesh("DummyPost", bm, wood))

    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.46, radius2=0.40, depth=0.12,
                          matrix=Matrix.Translation((0, 0, 0.06)))
    objs.append(link_mesh("DummyBase", bm, iron))

    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.13, radius2=0.13, depth=0.06,
                          matrix=Matrix.Translation((0, 0, 0.90)))
    objs.append(link_mesh("DummyCollar", bm, gold))

    export_glb(objs, os.path.join(OUT_DIR, "TrainingDummyPost.glb"))


if __name__ == "__main__":
    build_shrine()
    build_brazier()
    build_temple_column()
    build_temple_altar()
    build_temple_banner()
    build_ruin_wall()
    build_broken_column()
    build_boulder()
    build_dark_tree()
    build_training_dummy_post()
    print("All arena GLBs built successfully.")

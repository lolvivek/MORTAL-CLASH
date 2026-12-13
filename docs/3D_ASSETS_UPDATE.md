# MORTAL CLASH — 3D Assets & Visual Upgrade Report

Date: 2026-12-13

## Overview

Replaced CSS visual stand-ins, flat 2D plane/text glyphs, and runtime Three.js primitive placeholders (`BoxGeometry`, `CylinderGeometry`, `ConeGeometry`, `PlaneGeometry`) with **19 sculpted 3D glTF 2.0 (`.glb`) assets** modeled in **Blender 5.3.1** using Python (`bpy` + `bmesh`) generator scripts, paired with a cached GLB loader and an offscreen 3D thumbnail renderer for the HUD.

---

## 1. What Was Built & Tools Used

### Authoring Toolchain
- **3D Modeling & Export**: **Blender 5.3.1** (`D:\blender\blender.exe`) headless via Python `bpy` & `bmesh` mesh generation scripts, exporting Y-up `.glb` files with PBR `Principled BSDF` materials (metallic, roughness, and emissive channels).
- **Runtime Loading & Caching**: **Three.js `GLTFLoader`** wrapped by [src/rendering/AssetLoader.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/rendering/AssetLoader.ts) (`loadGLTF`, `cloneCachedGLB`, `preloadAllGameModels`).
- **3D HUD Thumbnail Rendering**: Offscreen **Three.js `WebGLRenderer`** in [src/rendering/ModelPreview.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/rendering/ModelPreview.ts) using `THREE.Box3` auto-framing and studio lighting, generating crisp PNG snapshots once at startup and immediately releasing the temporary WebGL context (`loseContext()`).

### 3D Weapon Assets (`public/assets/models/weapons/`)
Built by [tools/blender/make_weapons.py](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/tools/blender/make_weapons.py):
- **Katana (`Katana.glb`)**: Curved single-edged lofted blade (`Blade`), glowing `HamonEdge`, golden `Habaki` collar, octagonal `Tsuba` + `TsubaRim`, wrapped oval `Tsuka` with `TsukaRings`, and `Kashira` pommel.
- **Greatsword (`Greatsword.glb`)**: Broad double-edged diamond-section `Blade`, recessed dark `Fuller`, 6 glowing `Runes` inlays, swept winged `Crossguard` with central `GuardGem`, two-handed `Grip`, and spiked `Pommel`.
- **Dual Blade (`DualBlade.glb`)**: Curved assassin dagger `Blade` with `EdgeGlow`, hand `Guard`, `Grip`, and octagonal `RingPommel`.
- **Spear (`Spear.glb`)**: Octagonal wooden `Shaft`, gold grip bands & winged cross-lug + butt spike (`Fittings`), leaf-shaped `SpearHead` with glowing `SpearCore`, and multi-strand hanging `Tassel`.

### 3D Arena & Environment Assets (`public/assets/models/arena/`)
Built by [tools/blender/make_arena_assets.py](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/tools/blender/make_arena_assets.py):
- **Shrine (`Shrine.glb`)**: Stepped octagonal `ShrineBase`, carved `ShrineBasin`, 4 stone corner `ShrinePillars`, inward-angled `ShrineGoldProngs`, floating `ShrineGem`, and tilted `ShrineHalo`.
- **Brazier (`Brazier.glb`)**: Fluted `BrazierPedestal`, spiked iron `BrazierBowl`, gold `BrazierBand`, and glowing `BrazierEmbers`.
- **Temple Column (`TempleColumn.glb`)**: Plinth `ColumnBase`, 16-sided fluted `ColumnShaft`, gold `ColumnRing`, and stepped `ColumnCapital`.
- **Temple Altar (`TempleAltar.glb`)**: Stepped `AltarBody` with side buttresses, `AltarSlab`, `AltarGold` claw cradle, and glowing `AltarOrb`.
- **Temple Banner (`TempleBanner.glb`)**: Replaces flat `PlaneGeometry` banners with a golden `BannerRod` crossbar/finials and rippled volumetric 3D swallowtail `BannerCloth`.
- **Ruin Wall (`RuinWall.glb`)**: Staggered multi-block stone masonry (`RuinDark`, `RuinMain`, `RuinLight`) with top merlon tooth.
- **Broken Column (`BrokenColumn.glb`)**: Plinth `BrokenBase` and jagged diagonally fractured `BrokenShaft`.
- **Boulder (`Boulder.glb`)**: Multi-faceted low-poly `BoulderMain` rock with `BoulderAccent` moss stone.
- **Dark Tree (`DarkTree.glb`)**: Twisted multi-ring `TreeTrunk` with flared roots and layered `FoliageDark` / `FoliageMid` canopy tiers.
- **Training Dummy Post (`TrainingDummyPost.glb`)**: Iron `DummyBase`, gold `DummyCollar`, and wooden crossbeam `DummyPost` replacing the plain cylinder post.

### 3D World-Space UI & Ability Props (`public/assets/models/props/`)
Built by [tools/blender/make_fx_props.py](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/tools/blender/make_fx_props.py):
- **Lock-On Reticle (`LockReticle.glb`)**: Orbiting golden `ReticleRing`, 4 crimson `ReticleDiamonds`, and overhead `ReticleMarker` crystal rendered in 3D space around the locked enemy.
- **Shrine Beacon (`ShrineBeacon.glb`)**: Floating cyan `BeaconOuterRing` and 6 golden `BeaconRunes` above the shrine that expand and spin faster when the player enters interact range.
- **Domain Gate (`DomainGate.glb`)**: Obsidian & glowing violet rune monolith archways (`DomainMonolith`, `DomainRunes`) placed around the Domain Expansion perimeter.
- **Stasis Cage (`StasisCage.glb`)**: 8-pillar octagonal rune prism cage (`StasisCageMesh`) spawned around the Mass Lock stasis field.
- **Menu Pedestal (`MenuPedestal.glb`)**: Stepped stone and gold rune dais (`PedestalBase`, `PedestalTrim`, `PedestalRunes`) for the live 3D main-menu character showcase.

---

## 2. Code & CSS Changes Made

- **[src/rendering/AssetLoader.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/rendering/AssetLoader.ts)** *(new)*: Centralized GLB path registry, cached `GLTFLoader`, shadow-aware cloning, and `preloadAllGameModels()` for startup preloading.
- **[src/rendering/ModelPreview.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/rendering/ModelPreview.ts)** *(new)*: Renders 3D bust portraits (`Vhalzor.glb`, `Hoodie.glb`) and 3D weapon previews (`Katana.glb`, `Greatsword.glb`, `DualBlade.glb`, `Spear.glb`) for the HUD.
- **[src/weapons/Weapons.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/weapons/Weapons.ts)**: Replaced primitive `makeBlade`, `makeKatana`, `makeGreatsword`, `makeDualBlade`, and `makeSpear` builders with cached GLB instantiation via `AssetLoader`.
- **[src/maps/Arena.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/maps/Arena.ts)**: Replaced primitive walls, columns, altar, banners, ruins, boulders, trees, braziers, and shrine with Blender GLB models (`placeGLB`), added `MenuPedestal.glb` toggle (`setMenuShowcase`), added `ShrineBeacon.glb` proximity pulse (`setShrinePromptActive`), and animated `ShrineGem`, `ShrineHalo`, and `AltarOrb`.
- **[src/enemies/Enemy.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/enemies/Enemy.ts)**: Replaced the primitive training dummy post cylinder with `TrainingDummyPost.glb`.
- **[src/abilities/AbilitySystem.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/abilities/AbilitySystem.ts)**: Integrated 4 `DomainGate.glb` monoliths into Domain Expansion and `StasisCage.glb` into Mass Lock (with rotation, pulsing, and disposal on end/reset).
- **[src/characters/Player.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/characters/Player.ts)**: Added `updateShowcase()` for the main menu 3D character display, `refreshHudIcons()`, and wired shrine proximity to `arena.setShrinePromptActive()`.
- **[src/core/Game.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/core/Game.ts)**: Preloads all 19 GLBs and 3D HUD previews in `init()`, mounts/animates the 3D `LockReticle.glb` on locked enemies, and orbits the camera around the live 3D fighter + `MenuPedestal.glb` during menu mode.
- **[index.html](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/index.html), [src/ui/UI.ts](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/ui/UI.ts), [src/style.css](file:///c:/Users/VIVEK/OneDrive/Desktop/MORTAL%20CLASH/src/style.css)**:
  - Replaced CSS text-glyph portrait (`VZ`/`HO`) and weapon glyph (`刀`/`剣`/`双`/`槍`) boxes with real 3D model renders (`#player-portrait-img`, `#weapon-icon-img`).
  - Removed the opaque CSS `#menu` backdrop, `.menu-ornament` CSS grid lines, and `.menu-corner` CSS borders so the live 3D fighter showcase and arena are clearly visible behind the menu.
  - Simplified `#domain-overlay` CSS scanlines into a subtle radial edge vignette so the 3D `DomainGate.glb` monoliths and shader sphere lead the effect.
  - Adjusted `@media (max-width: 900px)` `.hud-bottom-left` placement so the weapon card never overlaps the centered ability bar at narrow desktop/tablet widths.

---

## 3. Verification

- **`npm run build` (`tsc --noEmit && vite build`)**: Passed with 0 TypeScript or bundle errors (`dist/` built cleanly).
- **Live Browser Verification (`npx vite preview --host 127.0.0.1 --port 5181`)**: Verified main menu 3D character showcase, entering the arena, 3D portrait and weapon HUD images (`160x160` PNG renders), weapon switching (`X`), 3D lock-on reticle (`T`), and Domain Expansion (`5`) with 0 console errors.

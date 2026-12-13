# MORTAL CLASH — Asset Credits and Licences

## Shipped assets

Most visuals and sounds are generated at runtime. The shipped character assets
include both project-built models and the third-party Hoodie source model:

| Asset | Origin | Licence |
| --- | --- | --- |
| Hoodie character and standard skeleton (`public/assets/models/Hoodie.glb`) | "Hoodie Character" by Quaternius (quaternius.com) | Third-party. The file states no licence; Quaternius packs are usually CC0. Confirm before release |
| Asura six-arm character, deform rig, materials, and 40-action animation set (`public/assets/models/Asura.glb`, `.fbx`; editable source `tools/blender/Asura.blend`) | Built by `tools/blender/make_asura.py`; 15 combat and supernatural clips retargeted by `tools/blender/asura_retarget.py` from Motifect AI | Character and rig are project-built. Retargeted clips use the Motifect pack under its free personal/commercial project licence; do not redistribute the raw animation files as a standalone product |
| Vhalzor armor, helm, glow and cape mesh (`public/assets/models/Vhalzor.glb`) | Built in Blender by `tools/blender/make_vhalzor.py` from primitives | Project-owned; its joint weights are rebound to the Hoodie skeleton at runtime |
| Legacy fighter model (`public/assets/models/Fighter.glb`) | Built in Blender by `tools/blender/make_fighter.py` from primitives | Project-owned; not loaded by the current web game |
| Procedural hero body | Primitives in `src/characters/CharacterRig.ts` (not used at runtime; palette constants remain in use) | Project-owned |
| Enemy and dummy characters | The hoodie rig with alternative palettes | Project-owned (palettes) |
| Katana, greatsword, dual blades, spear | Procedural geometry in `src/weapons/Weapons.ts` | Project-owned |
| Arena (temple, walls, ruins, rocks, trees, braziers, shrine) | Procedural geometry in `src/maps/Arena.ts` | Project-owned |
| Sky gradient, stars, mountains | Shader and geometry in `src/rendering/SceneManager.ts`, `Arena.ts` | Project-owned |
| Particles, slashes, shockwaves, energy spheres | Procedural in `src/effects/Effects.ts`, `src/abilities/AbilitySystem.ts` | Project-owned |
| All sound effects | Synthesised with the Web Audio API in `src/audio/AudioSystem.ts` | Project-owned |
| Interface (no web fonts, no icon images) | CSS and Unicode glyphs | Project-owned |

The Quaternius Hoodie model's licence still needs confirmation before release.

## Reference assets (not shipped)

`viveks res/` holds the user's source material. These files are not loaded by
the game and are not part of the build:

| Asset | Origin | Use |
| --- | --- | --- |
| Motifect Combat Motion Pack (40 FBX/BVH clips) | Motifect AI ([motifect.io](https://motifect.io)) | Free for personal and commercial use in projects; raw animation files may not be redistributed or resold as a standalone product |
| Motifect Fantasy & Magic Motion Pack (40 FBX/BVH clips) | Motifect AI ([motifect.io](https://motifect.io)) | Free for personal and commercial use in projects; raw animation files may not be redistributed or resold as a standalone product |

## Runtime libraries

| Library | Version | Licence | Use |
| --- | --- | --- | --- |
| three | 0.170.x | MIT | Rendering, scene graph, math |
| @dimforge/rapier3d-compat | 0.14.x | Apache-2.0 | 3D physics, character controller |
| vite | 5.4.x | MIT | Dev server, bundling (build-time only) |
| typescript | 5.6.x | Apache-2.0 | Type checking (build-time only) |

Licence texts are available in `node_modules/<package>/LICENSE` after
`npm install`, or at the repositories:

- https://github.com/mrdoob/three.js
- https://github.com/dimforge/rapier
- https://github.com/vitejs/vite
- https://github.com/microsoft/TypeScript

## Pre-existing files in the project folder

The folder also contains an unrelated Godot project created before this web
build. These files are **not** used by MORTAL CLASH V1 and were not modified:

- `project.godot`
- `addons/terrain_3d/` (Terrain3D addon, MIT)
- `addons/effekseer/` (Effekseer for Godot, MIT)
- `demo/`, `tools/` (Godot demos and helper binaries)

## Future assets

When rigged GLB characters or audio files are added:

1. Put them under `public/assets/characters`, `weapons`, `environment` or `audio`.
2. Record the exact source URL, author, licence and modifications in this file.
3. Prefer CC0 or CC-BY sources and keep attribution with the file if required.
4. Never ship paid or unclear-licence assets without written approval.

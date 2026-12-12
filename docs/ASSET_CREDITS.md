# MORTAL CLASH — Asset Credits and Licences

## Shipped assets

Version 1 ships **no third-party models, textures, fonts or audio files**. Every
visual and sound is generated at runtime:

| Asset | Origin | Licence |
| --- | --- | --- |
| Vhalzor player model (`public/assets/models/Vhalzor.glb`) | Built in Blender by `tools/blender/make_vhalzor.py` from primitives | Project-owned |
| Enemy fighter model (`public/assets/models/Fighter.glb`) | Built in Blender by `tools/blender/make_fighter.py` from primitives | Project-owned |
| Hero character (body, armour, hair, cape) | Procedural primitives in `src/characters/CharacterRig.ts` | Project-owned |
| Enemy and dummy characters | Same rig with alternative palettes | Project-owned |
| Katana, greatsword, dual blades, spear | Procedural geometry in `src/weapons/Weapons.ts` | Project-owned |
| Arena (temple, walls, ruins, rocks, trees, braziers, shrine) | Procedural geometry in `src/maps/Arena.ts` | Project-owned |
| Sky gradient, stars, mountains | Shader and geometry in `src/rendering/SceneManager.ts`, `Arena.ts` | Project-owned |
| Particles, slashes, shockwaves, energy spheres | Procedural in `src/effects/Effects.ts`, `src/abilities/AbilitySystem.ts` | Project-owned |
| All sound effects | Synthesised with the Web Audio API in `src/audio/AudioSystem.ts` | Project-owned |
| Interface (no web fonts, no icon images) | CSS and Unicode glyphs | Project-owned |

This means the game works offline after the first load and has no attribution
requirements for art or audio.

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

# MORTAL CLASH — Project Plan

## Vision

A single-player, browser-based 3D fantasy fighting game. Free movement, melee
combat with four weapons, and five spatial techniques with real gameplay effects.

- Platform: desktop and mobile browsers (WebGL 2)
- Stack: Three.js, TypeScript, Vite, Rapier 3D, Web Audio API
- Art direction: low-poly stylised dark fantasy at dusk
- Version 1 scope: one arena, two selectable player characters, two training dummies,
  three AI enemies, five abilities. Multiplayer is out of scope.

## Runtime layout

```
index.html              UI shell (menus, HUD, mobile controls)
src/
  core/                 Game loop, settings
  characters/           Player controller, shared Hoodie skeleton and model adapters
  movement/             (movement lives in characters/Player.ts)
  camera/               Third-person orbit camera
  combat/               Shared combat interfaces
  weapons/              Weapon stats and procedural weapon models
  abilities/            Infinity, Blue, Red, Hollow Purple, Domain
  enemies/              Training dummy + AI enemy
  physics/              Rapier wrapper
  animation/            Shared rig clips are mapped in characters/HoodieModel.ts
  maps/                 Arena
  rendering/            Renderer, lights, sky
  effects/              Pooled particles, shockwaves, slashes
  audio/                Procedural Web Audio sound effects
  ui/                   HUD, menus, settings
  input/                Keyboard, mouse, touch
  utils/                Maths helpers
public/                  GLB assets, including Hoodie rig and Vhalzor appearance
docs/                    This documentation set
```

The folder also contains a pre-existing Godot project (`project.godot`,
`addons/`, `tools/`). It is untouched and unrelated to the web build. Vite only
reads `index.html` and `src/`.

## Commands

```bash
npm install          # dependencies
npm run dev          # http://127.0.0.1:5180
npm run build        # typecheck + production build into dist/
npm run check        # TypeScript only
npm run preview      # serve dist/ on http://127.0.0.1:5181
```

## Roadmap and status

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Foundation | Vite + TS + Three.js + Rapier, architecture, docs | COMPLETED |
| 2. World | Arena, lighting, sky, physics, camera | COMPLETED |
| 3. Movement | Camera-relative movement, sprint, jump, double jump, dodge, animation blending | COMPLETED |
| 4. Combat | Four weapons, combo chains, heavy charge, block, parry, hit reactions, stamina | COMPLETED |
| 5. Abilities | Infinity, Blue, Red, Hollow Purple, Domain Expansion | COMPLETED |
| 6. Enemies | Training dummies, three AI fighters, respawn | COMPLETED |
| 7. UI | Main menu, HUD, pause, settings, controls, mobile controls | COMPLETED |
| 8. Optimisation | Adaptive resolution, quality presets, particle caps, measured FPS | IN PROGRESS |
| 9. Content | Two playable GLB appearances on one shared rig; more arenas and weapons | IN PROGRESS (shared character rig shipped) |
| 10. Multiplayer | Node + WebSocket + PostgreSQL/Supabase | NOT STARTED (V2) |

## Version 1 acceptance checklist

- [x] Playable browser game with a start/pause/restart flow
- [x] Complete 3D fantasy character built and animated
- [x] Playable Vhalzor and Hoodie appearances share one standard skeleton and move set
- [x] Third-person movement with sprint, jump, double jump, dodge
- [x] Responsive orbit camera with collision and lock-on
- [x] Four weapons with different stats, combos and heavy attacks
- [x] Blocking and perfect parry
- [x] Functional training dummies and AI enemies
- [x] One fantasy arena with ruins, temple, trees, rocks, braziers
- [x] Working Infinity, Blue, Red, Hollow Purple and Domain Expansion
- [x] Health, stamina and energy systems with cooldowns
- [x] Desktop and touch controls
- [x] Graphics/settings menu with persistence
- [x] No game-breaking errors found in scripted checks

## Known limitations for V1

- Vhalzor's project-owned armor mesh is rebound to the Hoodie skeleton at
  runtime. The original Vhalzor GLB's separate rig and animations are retained
  in the asset file but are not used by the web game.
- The Motifect combat clips have not yet been retargeted; the Hoodie rig's
  built-in clips drive both playable appearances and the enemy fighters.
- The mobile joystick and buttons were laid out and verified at a 420x850
  viewport with touch mode forced on; they were not tested on physical phones.
- No save games or progression. A run is self-contained.
- Multiplayer, matchmaking and backend persistence are V2.

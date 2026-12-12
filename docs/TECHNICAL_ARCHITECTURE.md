# MORTAL CLASH — Technical Architecture

## Overview

MORTAL CLASH is a client-only browser game. One fixed page hosts a single WebGL
canvas and a DOM interface. A `requestAnimationFrame` loop updates gameplay and
renders. Rapier runs locally in WASM; there is no server.

```
index.html
  └─ src/main.ts
       ├─ UI        (DOM screens, HUD, settings)
       ├─ Input     (keyboard, pointer lock, touch)
       └─ Game      (init + loop + state machine)
            ├─ SceneManager   renderer, camera, lights, sky, resize
            ├─ Arena          geometry, colliders, occluders, spawns
            ├─ Physics        Rapier world and static colliders
            ├─ Effects        pooled particles, rings, shells, slashes
            ├─ AudioSystem    Web Audio synthesis
            ├─ Player         controller, combat, weapon state
            ├─ Enemy[]        dummies + AI fighters
            ├─ AbilitySystem  five spatial techniques
            └─ ThirdPersonCamera
```

## Loop order

1. Read camera look delta and apply it to the camera yaw/pitch.
2. `Player.update` reads input, resolves state, computes movement on the
   character controller and writes the next kinematic position.
3. `Enemy.update` runs AI, attacks and animation.
4. `AbilitySystem.update` resolves vortexes, projectiles, domain and shields.
5. `Physics.step` advances the Rapier world.
6. `Effects.update` advances pooled particles and transient meshes.
7. `Arena.update` animates braziers, shrine and crystal.
8. `ThirdPersonCamera.update` follows, collides and shakes.
9. HUD values are pushed from player and ability state.
10. Render, then measure FPS for adaptive resolution.

## Player

`Player` owns a Rapier `KinematicCharacterController` with a 0.3 m radius,
0.6 m half-height capsule. Horizontal velocity is smoothed with
frame-rate-independent damping; vertical velocity uses gravity and jump
impulses. `controller.computedGrounded()` drives jump resets, air animation and
landing effects, guarded by an air timer.

States are implicit flags rather than a formal FSM:

- attacking (`attack` step + time + hit flag)
- charging (heavy hold)
- blocking (input held, grounded)
- dodge (`dodgeTime` + invulnerability)
- dead

Light attacks queue during the current step and chain after it finishes. Each
step has `hitAt`, `duration`, damage, stamina cost, reach and arc. Hit detection
is a horizontal sector check against alive enemies, so no per-frame raycasts are
needed. Every step spawns exactly one hit test, preventing duplicate damage.

Damage flows through `Player.takeDamage`, which checks invulnerability,
Infinity, block angle, parry timing and stamina. It returns
`shielded | parried | blocked | hit | none` so enemies can react to a parry.

The main-menu picker chooses between Vhalzor and Hoodie without changing the
combat controller. Both appearances use `HoodieModel`, the shared Hoodie
skeleton, and the same animation clips. Vhalzor's armor mesh keeps its own
materials and is rebound from its source joint weights onto the standard
skeleton when the model loads. Vhalzor is the default selection.

## Enemies

`Enemy` implements `EnemyLike` (see `src/combat/types.ts`). Dummies and fighters
share the same class: dummies skip AI, have more health and respawn sooner.
Fighters patrol around their spawn, chase inside 17 m, wind up for 0.55 s, strike
in a 3.4 m front arc and recover. Knockback is a decaying velocity separated from
steering. Abilities can also pull, slow or stagger them.

## Abilities

`AbilitySystem` owns cooldowns, energy checks and all active ability objects:

- **Infinity** — sphere mesh parented in world space, follows `player.focusPoint`,
  sets `player.infinityShield`, drains energy, expires after 4.5 s.
- **Blue** — world-space vortex group with pull radius 12 m, 5 damage per 0.45 s
  inside 4.5 m.
- **Red** — instant cone test (15 m, dot 0.35) with 48 damage and 30 knockback,
  plus explosion and camera shake.
- **Hollow Purple** — projectile updated at 27 m/s with per-frame trail spawns.
  It explodes on enemy contact, 46 m travel or 2.4 s. Radial damage with falloff.
- **Domain** — 15 m static domain; enemies inside take 7 damage per 0.5 s and are
  slowed. A DOM overlay tints the screen. Every visual uses additive materials.

Cooldown and energy state feed `UI.setAbilities`, which paints cooldown masks and
active/ready states.

## Rendering and art

Arena, weapon, and effect visuals are procedural geometry with
`MeshStandardMaterial` and flat shading. Character bodies are GLB meshes driven
by the shared Hoodie skeleton.
The sky is a custom gradient shader on a back-side sphere; stars are a `Points`
object. Lighting is a warm directional key with shadows, a cool fill and a
hemisphere light. Braziers add four point lights without shadows.

Shadows, shadow map size, fog density, pixel ratio cap and particle limit come
from the quality preset in `Settings.ts`. Resolution scale multiplies the device
pixel ratio, and adaptive scaling can lower it to 65% when sustained frame times
exceed 24 ms.

## UI and input

UI is HTML/CSS. Screens are toggled by class. The main menu selects Vhalzor or
Hoodie; the HUD reads state pushed from gameplay instead of polling. Damage
numbers are projected with `Vector3.project` and removed after 1 s.

`Input` normalises keyboard, mouse, pointer lock and touch into one action
stream (`attack`, `heavy-down`, `jump`, `ability-blue`, ...). The player consumes
movement axes every frame; one-shot actions are dispatched by `Game`. Pointer
lock loss pauses the game. Touch mode is auto-detected and can be forced for
testing with `?mobile=1`.

## Settings and persistence

`Settings` is a small observable store persisted to `localStorage` under
`mortal-clash.settings.v1`. Changes immediately re-apply the renderer preset,
audio volume and particle cap.

## Failure handling

Rapier initialisation and startup errors are caught in `main.ts` and shown on
the loading screen with a console error. The loop clamps delta time to 50 ms to
avoid tunnelling after a tab switch. `visibilitychange` pauses the game.

## Extension points

- Add a weapon: add an entry in `WEAPONS` and a mesh builder in `Weapons.ts`.
- Add an ability: add an entry to `ABILITIES`, a cast method and an update block.
- Add a playable appearance: add its `PlayerCharacterId` profile and picker
  option, then bind its mesh to `HoodieModel`'s standard skeleton. Keep the
  `AnimatedCharacter` API (`root`, `update`, `setFacing`, `equip`).
- Retarget a move: map a clip name in `HoodieModel`'s clip table, or an attack
  pose in `attackClip`.
- Add a map: build geometry and export colliders/occluders/spawns like `Arena`.

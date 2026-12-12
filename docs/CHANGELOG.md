# MORTAL CLASH — Changelog

All meaningful changes to the web game are recorded here.

## [1.0.7] — 2026-12-12

### Fixed

- Attack slash effect was invisible from the third-person camera: the arc plane
  was edge-on. It is now a camera-facing arc tilted from horizontal (rotation
  order `YZX`) in `src/effects/Effects.ts`.
- `grounded` flickered at rest, which silently dropped heavy attacks released
  on a bad frame and flickered the animation state. `Player` now keeps the last
  grounded state for a short window while not moving up (also small coyote time).
- The dev server could crash with `EBUSY` when a file in `viveks res/` was
  locked (OneDrive). That folder is now excluded from Vite's file watcher.
- Two brace errors in `src/style.css`: a stray `}` and an unterminated
  `.menu-ornament` rule. The stylesheet now parses without warnings.
- The character picker described Vhalzor as using the "shared Hoodie skeleton";
  he uses his own armoured rig.

### Verified in the browser

- Jump, run, dodge, block, death, game-over screen and restart.
- All four weapon grips sit on the hand bone; katana, greatsword, dual and spear
  cycle with `X`.
- Abilities Infinity and Blue cast; Domain correctly refuses without energy.
- Damage numbers, Hoodie idle and attack, enemy line-up with weapons.
- Menu, HUD, pause and the rotate-device overlay in portrait, and the touch
  controls in landscape.

## [1.0.6] — 2026-12-12

### Added

- A main-menu character picker with Vhalzor and Hoodie as separate playable
  appearances. Vhalzor remains the default; selecting a character updates the
  player portrait and health label.

### Changed

- Vhalzor is playable again with his own GLB rig (`FighterModel`); Hoodie uses
  `HoodieModel`. Both implement the same `AnimatedCharacter` interface, so they
  share the game's moves. Enemies use the Hoodie rig with role palettes. A
  rebind of Vhalzor's mesh onto the Hoodie skeleton was tried and removed: it
  was mathematically wrong.

## [1.0.5] — 2026-12-12

### Changed

- One standard rig for every character. All fighters now use the Hoodie
  skeleton from Quaternius (`public/assets/models/Hoodie.glb`) through the new
  `src/characters/HoodieModel.ts`, which implements the existing
  `AnimatedCharacter` interface. The model is loaded once and cloned per
  fighter, and each fighter keeps its own look by tinting the materials with
  its palette (player, enemy, dummy).
- The hoodie's own clips drive the moves: Idle, Walk, Run, Punch, Kick, hit,
  death, roll and sword clips are mapped to the game's attack poses.
- `Enemy` no longer takes a `model: 'rig' | 'glb'` option; all enemies use the
  standard rig.

### Fixed

- The glTF loader removes dots from node names (`Wrist.R` becomes `WristR`), so
  the hand bones were never found and the weapon was not attached. The lookup
  now accepts both names.
- A weapon parented to a wrist bone rendered 100 times too large, because the
  armature node is scaled 100. The grip now cancels the bone's world scale.

### Not done

- The Motifect combat clip pack in `viveks res/` (40 FBX/BVH clips, no mesh) is
  not retargeted yet; the hoodie's built-in clips are used instead.

## [1.0.4] — 2026-12-12

### Fixed

- Vhalzor's helm now covers the back and sides of the head. Before, the bare
  head showed from behind.
- The cape is now two overlapping panels from the shoulders to the knees, with
  a steel trim and a gold clasp. Before, it was narrow with gaps between parts.

### Added

- Back-view renders `preview_back.png` and `preview_back_quarter.png` in the
  Blender script, to check the model from behind.

## [1.0.3] — 2026-12-12

### Added

- Vhalzor player model: a new low-poly character built in Blender with dark
  plate armour, horned helm, glowing violet eyes and chest core, and a crimson
  cape. The model is `public/assets/models/Vhalzor.glb` and is made by
  `tools/blender/make_vhalzor.py`.
- The model keeps the full move set: Idle, Walk, Jump, Hit, Block, Death,
  Punch, AttackH, AttackV, AttackThrust, AttackSpin, AttackDual.

### Changed

- The playable character now loads Vhalzor.glb. Enemies keep the earlier
  fighter model. The model path is `PLAYER_MODEL` in `src/characters/identity.ts`.

## [1.0.2] — 2026-12-11

### Added

- Screen setting with FULLSCREEN and BROWSER VIEW. Fullscreen is the default.
- Landscape guard: a phone held in portrait shows a rotate prompt and freezes
  the run. Turning the phone back resumes the same run.
- Fullscreen is re-entered on the next tap if the system drops it. Only the
  BROWSER VIEW setting keeps the game in a small window.

### Changed

- The ability bar now stays on screen at every size, on desktop and on touch.
  Each tile is a button with its icon and cooldown, so a phone still reaches all
  five abilities. The separate round mobile ability row is gone.

## [1.0.1] — 2026-12-11

### Changed

- Combat feel pass. Controls are unchanged.
- Light attacks land sooner and can now be cancelled into the next hit once
  their recovery starts, so a buffered light chain flows. Katana hits land at
  0.15 s, dual blades at 0.11 s, spear at 0.17 s, greatsword at 0.34 s.
- Added hit-stop: a confirmed hit slows game time for 33 ms (light) to 95 ms
  (greatsword heavy). Misses do not freeze.
- Camera shake now uses one trauma value with a 1.5 power curve, so light hits
  tick and heavy hits dominate. Heavy hits also push the camera back on a
  spring instead of only shaking it.
- Hit reactions lean away from the direction of the push, in world space, so a
  hit from behind tips the body forward. Heavy hits use a stronger flinch.
- Knockback: lights nudge 0.15–0.64 m and heavies shove 1.05–1.81 m, by weapon.
- Attack animation smoothing raised from 26 to 30 so strikes reach the pose on
  the hit frame.

### Added

- `window.mcDebug.step(dt, frames)` to advance the game by hand for checks when
  the tab is not visible.

## [1.0.0] — 2026-12-11

### Added

- Vite + TypeScript + Three.js + Rapier 3D browser application.
- Procedural low-poly hero rig with cape, armour, hair and weapon mounts.
- Animation system with idle breathing, walk/run cycle, air pose, attack poses,
  block stance, hit reaction and death fall, blended with exponential smoothing.
- Third-person orbit camera with pointer lock, sensitivity setting, camera
  collision, sprint pull-back, lock-on and screen shake.
- Rapier kinematic character controller with autostep, ground snapping and
  collision against arena walls, temple columns, rocks and trees.
- Movement: camera-relative acceleration/deceleration, sprint with stamina cost,
  jump, double jump, air control, directional dodge with invulnerability frames.
- Four weapons (katana, greatsword, dual blades, spear) with unique reach,
  damage, stamina costs, light combo chains and heavy attacks.
- Heavy attack charging with damage multiplier and shockwave feedback.
- Blocking, guard break, perfect parry window and parry stagger.
- Hit detection by sector test with impact sparks, slash arcs, damage numbers,
  camera shake and combo counter.
- Five spatial abilities with cost, cooldown and gameplay effect:
  - Infinity: 4.5 s barrier that negates damage.
  - Blue: 3.2 s vortex that pulls and damages enemies.
  - Red: forward cone blast with strong knockback.
  - Hollow Purple: 27 m/s projectile with a 9 m damage explosion.
  - Domain Expansion: 15 m domain for 7 s that slows and damages enemies.
- Training dummies with 400 HP, hit reactions, damage numbers and 3 s respawn.
- Three AI fighters with patrol, detection, chase, wind-up, strike, stagger,
  death and 7 s respawn.
- Fantasy arena: temple with columns and banners, ruined walls, rocks, trees,
  braziers with point lights, shrine, distant mountains, star field and custom
  gradient sky shader.
- Pooled VFX: particles, ground shockwaves, expanding shells, slash arcs and
  energy spheres, capped by the graphics preset.
- Procedural Web Audio sound effects for swings, hits, parries, casts,
  explosions and UI.
- UI: main menu, controls, settings, pause, game over, HUD with health/stamina/
  energy, weapon card, ability cooldowns, target bar, damage numbers, toast,
  FPS counter and touch controls.
- Graphics quality presets, resolution scale, camera sensitivity, volume,
  invert-Y and FPS toggle, persisted in `localStorage`.
- Adaptive resolution scaling when frame times stay above 24 ms.
- Documentation set under `docs/`.

### Changed

- Ground detection now uses an air-time guard so landing effects and footsteps
  do not restart every frame near the controller's snap zone.
- Domain boundary rebuilt with an inside-visible shell, wireframe, cylindrical
  wall, light pillars and a ground ring.
- Portrait cameras pull back to 8.6 m so the character stays framed on phones.
- Mobile layouts hide the desktop ability bar in favour of the touch row.

### Fixed

- Cape mesh no longer hides the chest armour from behind.
- Removed a runaway particle burst caused by alternating ground checks.

### Notes

- Pre-existing Godot files (`project.godot`, `addons/`, `tools/`) were left
  untouched. The web game lives beside them at the project root.

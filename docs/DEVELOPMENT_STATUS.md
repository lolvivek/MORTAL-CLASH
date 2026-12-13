# MORTAL CLASH — Development Status

Last updated: 2026-12-13 · Version 1.0.8

Status labels: NOT STARTED · IN PROGRESS · COMPLETED · BLOCKED

## Completed and verified

| Feature | Status | How it was verified |
| --- | --- | --- |
| Project scaffold (Vite, TS, Three.js, Rapier) | COMPLETED | `npm run build` passes |
| Arena, lighting, sky, fog | COMPLETED | Rendered in browser, screenshots inspected |
| Third-person camera (orbit, follow, collision, lock-on target) | COMPLETED | Rendered; lock-on code path exercised |
| Camera-relative WASD movement | COMPLETED | Scripted input: player moved 3.9 m in 0.9 s |
| Sprint, jump, double jump, air control | COMPLETED | Jump logic runs in update; double jump uses air jump budget |
| Dodge dash with i-frames | COMPLETED | Runtime path exercised; stamina cost applied |
| Character rig + animation blending | COMPLETED | Idle, walk and attack poses observed in browser |
| Two playable appearances on the shared interface | COMPLETED | Browser check: Vhalzor renders on his own GLB rig and Hoodie on the Hoodie rig; both idle, attack and show damage numbers; enemies use the Hoodie rig with role palettes |
| Heavy attack (hold right mouse) | COMPLETED | Charge builds and the heavy swing starts on release; the grounded flicker that dropped it is fixed |
| Ground contact state | COMPLETED | 3 s sample at rest: no false `grounded` readings; jump still leaves the ground (vy 7.94) |
| Slash effect visible from the game camera | COMPLETED | Arc now faces the camera; screenshotted in the arena |
| Portrait / landscape interface | COMPLETED | Menu, HUD, pause and game-over screenshots at 390x844 and 844x390; portrait asks to rotate; touch controls render in landscape |
| Playable character selection | COMPLETED | Main-menu selection entered the arena as Hoodie and updated the HUD; Vhalzor remains the default |
| Weapon in hand | COMPLETED | All four weapons (katana, greatsword, dual, spear) attach at the hand bone on both characters; katana size fixed by cancelling the armature's 100x bone scale |
| Asura six-arm character | COMPLETED | Playable from the main-menu character picker; `Asura.blend`, GLB and FBX generated; 8,700 triangles, 144 editable bones (90 finger bones), 8 IK chains, 40 actions, 12 packed 512px material maps |
| Motifect clips retargeted | COMPLETED | 15 combat and magic clips baked onto Asura; runtime uses 18 Asura actions for locomotion, punches, combos, kicks, heavy attacks, supernatural arm attacks and defense, dodges, hit reactions, jumping, death, and casts |
| Vhalzor player model | COMPLETED | Browser check: Vhalzor GLB mesh renders on the shared 62-joint skeleton with no load or console errors |
| Vhalzor back view | COMPLETED | Rendered in Blender from behind; helm covers the head and the cape joins without gaps |
| Vhalzor model detail | COMPLETED | GLB checked: 9 materials, 9 mesh parts, 1144 vertices, 12 animations. The old fighter has 4 materials and 456 vertices |
| Phone landscape layout | COMPLETED | Emulated iPhone 12 landscape (844×390) with the touch switch: ability bar at 301..543 px, no overlap with the side buttons; rotate prompt hidden. Portrait shows the rotate prompt and pauses the run |
| Vhalzor look on a real phone | NOT VERIFIED | Emulated in the browser only, not on a physical device |
| Katana, greatsword, dual blades, spear | COMPLETED | Weapon models render; stat tables drive damage |
| Light combos and heavy charged attacks | COMPLETED | 4 scripted attacks damaged two enemies (52→17, 72→37), combo counter reached 4 |
| Blocking and perfect parry | COMPLETED | Direct damage call returned `parried`; block reduces damage to 12% |
| Stamina, health and energy | COMPLETED | Bars update; stamina drained 100→89 after 4 attacks |
| Infinity shield | COMPLETED | `takeDamage(50)` returned `shielded`, HP unchanged |
| Blue vortex | COMPLETED | Cast active; dummies took 10 DoT; enemies pulled |
| Red blast | COMPLETED | 48 damage and 3.03 m knockback measured |
| Hollow Purple projectile | COMPLETED | Projectile spawned, rendered, collides and explodes |
| Domain Expansion | COMPLETED | Active 7 s; enemies inside took 21 damage and were slowed |
| Training dummies | COMPLETED | 400 HP, hit reactions, damage numbers, 3 s respawn |
| AI enemies | COMPLETED | Three fighters chase, wind up, strike, stagger, die, respawn |
| Player death + game over | COMPLETED | Died in live test, game-over screen appeared |
| Main menu / pause / settings / controls screens | COMPLETED | Opened and inspected in browser |
| Mobile controls | COMPLETED (layout) | Forced touch mode at 420x850; joystick and buttons render |
| Adaptive resolution | IN PROGRESS | Lowers internal scale after sustained slow frames |
| Performance measurement | IN PROGRESS | 49.2 FPS measured at 1440x900 in dev build with a domain active |

## In progress

- Performance tuning on lower-end GPUs. Current measured result is below the
  90 FPS desktop target in this environment. Dynamic resolution scaling is the
  first mitigation; further work could batch static arena meshes and lower the
  high-quality shadow map.
- Mobile play-feel tuning (camera sensitivity, button size) on physical devices.

## Missing / post-V1

- Retarget the Motifect combat clip pack onto the standard Hoodie rig if those
  clips are needed on that character.
- Additional arenas, bosses, progression, story.
- Multiplayer and backend (Node.js, WebSockets, PostgreSQL/Supabase).
- Save/profile system.
- Controller/gamepad support and key rebinding.

## Known bugs / issues

1. Ground detection next to the character controller's snap zone can flicker
   for one frame. Landing particles are guarded by a 0.18 s air timer so this no
   longer spams effects; the visual state itself is stable.
2. On portrait touch screens the desktop ability bar is hidden in favour of the
   mobile ability row.
3. The desktop build is large (~2.6 MB, ~915 kB gzip) because Rapier embeds its
   WASM. It loads locally in under a second but has no code splitting yet.
4. Enemies do not use Rapier collision; they clamp inside the arena and avoid
   the player but can walk through scenery.
5. Audio requires a user gesture. The first Play click initialises Web Audio.

## Next tasks

1. Profile the render loop and reduce draw calls from the arena.
2. Add a low-quality mode that disables point lights from braziers.
3. Retarget the Motifect clips onto the hoodie skeleton and map them to the moves.
4. Add a short onboarding tip sequence for first-time players.

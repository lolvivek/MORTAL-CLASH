import * as THREE from 'three';
import { SceneManager } from '../rendering/SceneManager';
import { MODEL_PATHS, cloneCachedGLB, preloadAllGameModels } from '../rendering/AssetLoader';
import { generateModelPreviews } from '../rendering/ModelPreview';
import { Arena } from '../maps/Arena';
import { Physics } from '../physics/Physics';
import { Effects } from '../effects/Effects';
import { AudioSystem } from '../audio/AudioSystem';
import { Player } from '../characters/Player';
import { Enemy } from '../enemies/Enemy';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { AbilitySystem, type AbilityId } from '../abilities/AbilitySystem';
import type { Input } from '../input/Input';
import type { UI } from '../ui/UI';
import { settings } from './Settings';
import { HitStop } from './HitStop';
import { applyDisplaySetting, enterImmersive, installDisplayGuard, watchOrientation } from './DisplayMode';
import { clamp } from '../utils/math';

type Mode = 'menu' | 'playing' | 'paused' | 'gameover';

export class Game {
  private ui: UI;
  private input: Input;

  private sceneMgr!: SceneManager;
  private arena!: Arena;
  private physics = new Physics();
  private fx!: Effects;
  private audio = new AudioSystem();
  private player!: Player;
  private cam!: ThirdPersonCamera;
  private abilities!: AbilitySystem;
  private enemies: Enemy[] = [];
  private hitStop = new HitStop();
  private lockReticle: THREE.Group | null = null;

  private mode: Mode = 'menu';
  private clock = new THREE.Clock();
  private elapsed = 0;
  private menuTime = 0;
  private deathDelay = 0;
  private lockedEnemy: Enemy | null = null;
  private portrait = false;
  private portraitPaused = false;

  private frames = 0;
  private fpsAccum = 0;
  private fps = 60;
  private slowSamples = 0;
  private fastSamples = 0;
  private qualitySamples = 0;

  constructor(ui: UI, input: Input) {
    this.ui = ui;
    this.input = input;
  }

  async init(): Promise<void> {
    await Promise.all([this.physics.init(), preloadAllGameModels()]);
    await generateModelPreviews();

    const root = document.getElementById('game-root');
    if (!root) throw new Error('Missing #game-root');

    this.sceneMgr = new SceneManager(root);
    this.arena = new Arena();
    this.arena.addTo(this.sceneMgr.scene);
    this.arena.addCollidersTo(this.physics);
    this.arena.setMenuShowcase(true);

    this.fx = new Effects();
    this.sceneMgr.scene.add(this.fx.group);

    this.lockReticle = cloneCachedGLB(MODEL_PATHS.props.lockReticle, { castShadow: false, receiveShadow: false });
    if (this.lockReticle) {
      this.lockReticle.visible = false;
      this.sceneMgr.scene.add(this.lockReticle);
    }

    this.cam = new ThirdPersonCamera(this.sceneMgr.camera);
    this.cam.setOccluders(this.arena.occluders);
    this.ui.setCamera(this.sceneMgr.camera);

    this.player = new Player(
      this.physics.world!,
      this.sceneMgr.scene,
      this.fx,
      this.audio,
      this.ui,
      this.arena,
      this.cam,
      this.hitStop,
    );

    this.spawnEnemies();
    this.player.refreshHudIcons();

    this.abilities = new AbilitySystem(
      this.player,
      this.enemies,
      this.fx,
      this.audio,
      this.cam,
      this.ui,
      this.sceneMgr.scene,
    );

    this.input.attach(this.sceneMgr.renderer.domElement);
    this.input.onAction((action) => this.onAction(action));

    this.ui.setCallbacks({
      onPlay: () => this.startRun(),
      onResume: () => this.resume(),
      onRestart: () => this.startRun(),
      onQuit: () => this.quitToMenu(),
      onPause: () => this.pause(),
      onAbility: (id) => this.onAction(`ability-${id}`),
      onCharacterChange: (id) => this.player.selectCharacter(id),
    });

    this.audio.setVolume(settings.value.volume);
    let browserView = settings.value.browserView;
    settings.onChange(() => {
      this.sceneMgr.applySettings();
      this.audio.setVolume(settings.value.volume);
      this.fx.setQuality();
      if (settings.value.browserView !== browserView) {
        browserView = settings.value.browserView;
        applyDisplaySetting();
      }
    });

    installDisplayGuard();
    watchOrientation((blocked) => this.onOrientation(blocked));

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    });

    this.mode = 'menu';
    this.ui.showMenu();
    this.ui.setAbilities(this.abilities.displays());

    // Read-only handle used by automated checks and for debugging in the console.
    (window as unknown as { mcDebug: unknown }).mcDebug = {
      player: this.player,
      enemies: this.enemies,
      cam: this.cam,
      abilities: this.abilities,
      hitStop: this.hitStop,
      mode: () => this.mode,
      /** Advance the running game by hand (used by automated checks). */
      step: (dt = 1 / 60, frames = 1) => {
        if (this.mode !== 'playing') return;
        for (let i = 0; i < frames; i++) this.update(dt);
      },
    };

    this.loop();
  }

  private spawnEnemies(): void {
    const names = ['ASHEN BLADE', 'HOLLOW WARDEN', 'PALE SENTINEL'];
    for (let i = 0; i < 2; i++) {
      const dummy = new Enemy(this.sceneMgr.scene, this.fx, this.audio, this.ui, {
        position: this.arena.dummyPoints[i],
        name: 'TRAINING DUMMY',
        dummy: true,
      });
      this.enemies.push(dummy);
    }
    for (let i = 0; i < 3; i++) {
      const enemy = new Enemy(this.sceneMgr.scene, this.fx, this.audio, this.ui, {
        position: this.arena.spawnPoints[i % this.arena.spawnPoints.length],
        name: names[i],
        hp: 120 + i * 20,
        weapon: i === 2 ? 'greatsword' : 'katana',
      });
      this.enemies.push(enemy);
    }

    // Playable fighters are selected in the main menu and are owned by Player.
  }

  private onAction(action: string): void {
    if (action === 'pause') {
      if (this.mode === 'playing') this.pause();
      return;
    }
    if (action === 'lock-lost') {
      if (this.mode === 'playing') this.pause();
      return;
    }
    if (this.mode !== 'playing') return;

    if (action.startsWith('ability-')) {
      this.abilities.cast(action.replace('ability-', '') as AbilityId);
      this.audio.ensure();
      return;
    }
    if (action === 'lockon') {
      this.toggleLock();
      return;
    }
    this.player.handleAction(action);
  }

  private toggleLock(): void {
    if (this.cam.locked) {
      this.cam.clearLock();
      this.lockedEnemy = null;
      this.ui.setTarget(null);
      return;
    }
    let best: Enemy | null = null;
    let bestDist = 28;
    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const d = enemy.position.distanceTo(this.player.position);
      if (d < bestDist) {
        bestDist = d;
        best = enemy;
      }
    }
    if (!best) {
      this.ui.toast('NO TARGET IN RANGE');
      return;
    }
    this.lockedEnemy = best;
    this.cam.toggleLock(best.focusPoint);
    this.ui.setTarget(best.name, best.hp / best.maxHp);
    this.audio.ui();
  }

  private startRun(): void {
    this.ui.hideGameOver();
    this.mode = 'playing';
    this.arena.setMenuShowcase(false);
    if (this.lockReticle) this.lockReticle.visible = false;
    this.deathDelay = 0;
    this.lockedEnemy = null;
    this.cam.clearLock();
    this.abilities.reset();
    this.hitStop.clear();
    this.portraitPaused = false;
    // Must run inside the tap that started the run: browsers require a gesture.
    void enterImmersive();
    this.player.reset(new THREE.Vector3(0, 0, 12), Math.PI);
    for (const enemy of this.enemies) enemy.respawn();
    this.ui.setTarget(null);
    this.ui.setCombo(0);
    this.ui.enterGame();
    this.input.setEnabled(true);
    this.audio.ensure();
    this.audio.ui();
    if (!this.input.isTouch) this.input.requestLock();
    this.clock.getDelta();
    this.cam.update(0.016, this.player.position, false);
    this.ui.toast('THE TRIAL BEGINS');
    if (this.portrait) this.onOrientation(true);
  }

  /**
   * A phone held in portrait cannot show the arena. Freeze the run and let CSS
   * show the rotate prompt; turn back to landscape and play continues.
   */
  private onOrientation(blocked: boolean): void {
    this.portrait = blocked;
    if (blocked) {
      if (this.mode !== 'playing') return;
      this.portraitPaused = true;
      this.mode = 'paused';
      this.input.setEnabled(false);
      if (document.pointerLockElement) document.exitPointerLock();
      return;
    }
    if (this.portraitPaused) {
      this.portraitPaused = false;
      this.resume();
    }
  }

  private pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.input.setEnabled(false);
    this.ui.showPause();
    this.ui.setTarget(null);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.ui.hidePause();
    this.ui.enterGame();
    this.input.setEnabled(true);
    this.audio.ensure();
    if (!this.input.isTouch) this.input.requestLock();
    this.clock.getDelta();
  }

  private quitToMenu(): void {
    this.mode = 'menu';
    this.arena.setMenuShowcase(true);
    if (this.lockReticle) this.lockReticle.visible = false;
    this.portraitPaused = false;
    this.input.setEnabled(false);
    this.player.infinityShield = false;
    this.abilities.reset();
    this.ui.setTarget(null);
    this.ui.showMenu();
    this.ui.setDomain(false);
    if (document.pointerLockElement) document.exitPointerLock();
    this.arena.update(0.016, this.menuTime);
  }

  private gameOver(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'gameover';
    this.input.setEnabled(false);
    this.ui.showGameOver();
    this.ui.setTarget(null);
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private loop = (): void => {
    requestAnimationFrame(this.loop);
    const raw = this.clock.getDelta();
    const dt = Math.min(0.05, raw);

    if (this.mode === 'playing') {
      this.update(dt);
    } else if (this.mode === 'menu') {
      this.updateMenu(dt);
    } else if (this.mode === 'gameover') {
      this.arena.update(dt, this.elapsed);
      this.fx.update(dt);
      this.elapsed += dt;
    }

    this.sceneMgr.updateEnvironment(this.elapsed);
    this.sceneMgr.render();
    this.measure(raw);
  };

  private update(dt: number): void {
    this.elapsed += dt;

    const look = this.input.consumeLook();
    if (look.x !== 0 || look.y !== 0) this.cam.look(look.x, look.y);

    // Hit-stop slows game time for a few frames on impact. The camera still
    // runs on real time so its kick and shake play at full speed.
    const worldDt = this.hitStop.consume(dt);

    this.player.update(worldDt, this.input, this.enemies);
    for (const enemy of this.enemies) enemy.update(worldDt, this.player);

    this.abilities.update(worldDt);
    if (worldDt > 0) this.physics.step(worldDt);
    this.fx.update(worldDt);
    this.arena.update(worldDt, this.elapsed);

    const sprinting =
      this.input.isSprinting() &&
      !this.input.isTouch &&
      Math.hypot(this.player.velocity.x, this.player.velocity.z) > 4.5;
    this.cam.update(dt, this.player.position, sprinting);

    // Lock-on camera and 3D world-space reticle follow the target.
    if (this.lockedEnemy) {
      if (!this.lockedEnemy.alive || this.lockedEnemy.position.distanceTo(this.player.position) > 34) {
        this.lockedEnemy = null;
        this.cam.clearLock();
        this.ui.setTarget(null);
        if (this.lockReticle) this.lockReticle.visible = false;
      } else {
        this.cam.lockTarget = this.lockedEnemy.focusPoint;
        this.cam.locked = true;
        this.ui.setTarget(this.lockedEnemy.name, this.lockedEnemy.hp / this.lockedEnemy.maxHp);
        if (this.lockReticle) {
          this.lockReticle.visible = true;
          this.lockReticle.position.copy(this.lockedEnemy.focusPoint);
          this.lockReticle.rotation.y = this.elapsed * 2.2;
          const pulse = 1 + Math.sin(this.elapsed * 6) * 0.08;
          this.lockReticle.scale.setScalar(pulse);
        }
      }
    } else if (this.lockReticle) {
      this.lockReticle.visible = false;
    }

    this.ui.setBars(this.player.hp, this.player.maxHp, this.player.stamina, this.player.energy);
    this.ui.setAbilities(this.abilities.displays());
    this.ui.setCombo(this.player.combo);
    this.ui.setDomain(this.abilities.domainActive);

    if (this.player.isDead) {
      this.deathDelay += dt;
      if (this.deathDelay > 1.6) this.gameOver();
    }
  }

  private updateMenu(dt: number): void {
    this.menuTime += dt;
    this.elapsed += dt;
    this.arena.update(dt, this.menuTime);
    this.fx.update(dt);
    // Stand the active 3D fighter on the center showcase pedestal.
    this.player.updateShowcase(dt, new THREE.Vector3(0, 0.48, 0), Math.sin(this.menuTime * 0.35) * 0.28);
    const c = this.sceneMgr.camera;
    const wide = c.aspect >= 1.15;
    const sway = Math.sin(this.menuTime * 0.22) * 0.32;
    const radius = wide ? 5.6 : 6.4;
    c.position.set(Math.sin(sway) * radius, 2.25 + Math.sin(this.menuTime * 0.5) * 0.14, Math.cos(sway) * radius);
    // Offset the look-at slightly left on wide screens so the 3D fighter appears
    // unobstructed on the right while the menu sits on the left.
    c.lookAt(wide ? -1.25 : 0, 1.45, 0);
  }

  private measure(rawDt: number): void {
    this.frames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum < 0.5) return;

    this.fps = this.frames / this.fpsAccum;
    this.frames = 0;
    this.fpsAccum = 0;
    const ms = 1000 / Math.max(1, this.fps);
    this.ui.setFps(`${Math.round(this.fps)} FPS · ${ms.toFixed(1)} ms`);

    if (this.mode !== 'playing') return;
    this.qualitySamples++;
    if (this.qualitySamples < 6) return; // let the first seconds settle

    if (ms > 24) {
      this.slowSamples++;
      this.fastSamples = 0;
    } else if (ms < 14) {
      this.fastSamples++;
      this.slowSamples = 0;
    } else {
      this.slowSamples = 0;
      this.fastSamples = 0;
    }

    if (this.slowSamples >= 3) {
      this.sceneMgr.setDynamicScale(clamp(this.sceneMgr.scale - 0.1, 0.65, 1));
      this.slowSamples = 0;
      this.ui.toast('RESOLUTION SCALED FOR PERFORMANCE');
    } else if (this.fastSamples >= 6 && this.sceneMgr.scale < 1) {
      this.sceneMgr.setDynamicScale(clamp(this.sceneMgr.scale + 0.05, 0.65, 1));
      this.fastSamples = 0;
    }
  }
}

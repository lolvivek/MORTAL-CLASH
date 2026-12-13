import * as THREE from 'three';
import RAPIER, { type World, type RigidBody, type Collider, type KinematicCharacterController } from '@dimforge/rapier3d-compat';
import { HoodieModel } from './HoodieModel';
import { AsuraModel, FighterModel } from './FighterModel';
import { PLAYER_PALETTE, type AnimatedCharacter } from './CharacterRig';
import {
  DEFAULT_PLAYER_CHARACTER,
  PLAYER_CHARACTERS,
  PLAYER_CHARACTER_IDS,
  VHALZOR_MODEL,
  type PlayerCharacterId,
} from './identity';
import { buildWeapon, WEAPONS, type AttackStep, type WeaponDef, type WeaponId } from '../weapons/Weapons';
import type { Effects } from '../effects/Effects';
import type { AudioSystem } from '../audio/AudioSystem';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { Input } from '../input/Input';
import type { UI } from '../ui/UI';
import type { Arena } from '../maps/Arena';
import type { EnemyLike } from '../combat/types';
import type { HitStop } from '../core/HitStop';
import { clamp, damp, dampAngle } from '../utils/math';

const WEAPON_ORDER: WeaponId[] = ['katana', 'greatsword', 'dual', 'spear'];
const WEAPON_COLORS: Record<WeaponId, number> = {
  katana: 0x9fe6ff,
  greatsword: 0xffb066,
  dual: 0x8fe0ff,
  spear: 0xc79bff,
};

export type DamageResult = 'hit' | 'blocked' | 'parried' | 'shielded' | 'none';

/** A rig the player can wear: the shared character API plus a respawn reset. */
type PlayableRig = AnimatedCharacter & {
  revive(): void;
  cast(clip: 'Cast' | 'CastUltimate' | 'CastDomain'): boolean;
};

export class Player {
  rig: PlayableRig;
  readonly position = new THREE.Vector3(0, 0, 12);
  readonly velocity = new THREE.Vector3();
  readonly focusPoint = new THREE.Vector3(0, 1.2, 12);

  private readonly rigs: Record<PlayerCharacterId, PlayableRig>;
  private characterId = DEFAULT_PLAYER_CHARACTER;

  maxHp = 120;
  hp = 120;
  maxStamina = 100;
  stamina = 100;
  maxEnergy = 100;
  energy = 100;

  weaponId: WeaponId = 'katana';
  combo = 0;
  isDead = false;
  infinityShield = false;

  private world: World;
  private body: RigidBody;
  private collider: Collider;
  private controller: KinematicCharacterController;

  private scene: THREE.Scene;
  private fx: Effects;
  private audio: AudioSystem;
  private ui: UI;
  private arena: Arena;
  private cam: ThirdPersonCamera;
  private hitStop: HitStop;

  private facing = Math.PI;
  private vy = 0;
  private grounded = true;
  private airJumps = 1;
  private jumpBuffer = 0;
  private invuln = 0;
  private airTime = 0;
  private dodgeTime = 0;
  private dodgeDir = new THREE.Vector3();

  private attack: AttackStep | null = null;
  private attackTime = 0;
  private attackIndex = 0;
  private attackFacing = 0;
  private attackDamageMult = 1;
  private hitDone = false;
  private queuedLight = false;
  private comboWindow = 0;

  private blocking = false;
  private blockTime = 0;

  private charging = false;
  private chargeTime = 0;
  private heavyHeld = false;

  private hitTimer = 0;
  private hitStrength = 1;
  private hitDir = new THREE.Vector3(0, 0, 1);
  private deadTime = 0;
  private staminaDelay = 0;
  private comboTimer = 0;
  private stepTimer = 0;
  /** While channeling (RCT) the player walks slowly and cannot attack. */
  private channeling = false;
  private dodgeAwarded = false;
  /** Set when a hit interrupted a channel; the ability system reads it. */
  pendingInterrupt = false;

  private tmpDir = new THREE.Vector3();
  private tmpFwd = new THREE.Vector3();
  private tmpRight = new THREE.Vector3();

  constructor(
    world: World,
    scene: THREE.Scene,
    fx: Effects,
    audio: AudioSystem,
    ui: UI,
    arena: Arena,
    cam: ThirdPersonCamera,
    hitStop: HitStop,
  ) {
    this.hitStop = hitStop;
    this.world = world;
    this.scene = scene;
    this.fx = fx;
    this.audio = audio;
    this.ui = ui;
    this.arena = arena;
    this.cam = cam;

    this.rigs = {
      // Vhalzor keeps his own skeleton and clips: rebinding his armour onto the
      // hoodie skeleton distorted the mesh. Hoodie uses the standard rig.
      vhalzor: new FighterModel(new URL(VHALZOR_MODEL, document.baseURI).href),
      hoodie: new HoodieModel(PLAYER_PALETTE),
      asura: new AsuraModel(),
    };
    this.rig = this.rigs[this.characterId];
    for (const id of PLAYER_CHARACTER_IDS) {
      const rig = this.rigs[id];
      rig.root.position.copy(this.position);
      rig.setFacing(this.facing);
      rig.root.visible = id === this.characterId;
      scene.add(rig.root);
    }
    this.setCharacterDisplay();
    this.equipWeapon();

    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
        this.position.x,
        this.position.y + 0.9,
        this.position.z,
      ),
    );
    this.collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), this.body);
    this.controller = world.createCharacterController(0.02);
    this.controller.enableAutostep(0.4, 0.2, true);
    this.controller.enableSnapToGround(0.45);
    this.controller.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    this.controller.setMinSlopeSlideAngle((32 * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);
  }

  get weapon(): WeaponDef {
    return WEAPONS[this.weaponId];
  }

  get name(): string {
    return PLAYER_CHARACTERS[this.characterId].displayName;
  }

  selectCharacter(id: PlayerCharacterId): void {
    if (id === this.characterId) return;

    this.rig.equip(null, false);
    this.rig.root.visible = false;
    this.characterId = id;
    this.rig = this.rigs[id];
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.rig.setFacing(this.facing);
    this.equipWeapon();
    this.setCharacterDisplay();
  }

  private setCharacterDisplay(): void {
    const character = PLAYER_CHARACTERS[this.characterId];
    this.ui.setPlayerCharacter(character.displayName, character.glyph, this.characterId);
  }

  private equipWeapon(): void {
    const built = buildWeapon(this.weaponId);
    this.rig.equip(built.group, built.dual);
    this.ui.setWeapon(this.weapon.name, this.weapon.glyph, this.weaponId);
  }

  refreshHudIcons(): void {
    this.setCharacterDisplay();
    this.ui.setWeapon(this.weapon.name, this.weapon.glyph, this.weaponId);
  }

  cycleWeapon(): void {
    if (this.isDead || this.attack) return;
    const i = WEAPON_ORDER.indexOf(this.weaponId);
    this.weaponId = WEAPON_ORDER[(i + 1) % WEAPON_ORDER.length];
    this.equipWeapon();
    this.audio.weaponSwitch(this.weaponId);
    this.fx.burst(this.focusPoint, WEAPON_COLORS[this.weaponId], 10, { speed: 3, size: 0.05, life: 0.3, gravity: 0 });
    this.ui.toast(this.weapon.name);
    this.comboWindow = 0;
    this.attackIndex = 0;
  }

  /** Current intent direction (camera-relative), used by Space Fold. */
  moveDirection(out: THREE.Vector3): THREE.Vector3 {
    return out.copy(this.inputDir);
  }

  /** Blink to a position, keeping physics, camera and rig in sync. */
  teleport(dest: THREE.Vector3, invuln = 0): void {
    this.position.copy(dest);
    this.velocity.set(0, 0, 0);
    this.vy = 0;
    this.invuln = Math.max(this.invuln, invuln);
    this.body.setTranslation({ x: dest.x, y: dest.y + 0.9, z: dest.z }, true);
    this.body.setNextKinematicTranslation({ x: dest.x, y: dest.y + 0.9, z: dest.z });
    this.rig.root.position.copy(dest);
    this.focusPoint.set(dest.x, dest.y + 1.4, dest.z);
  }

  startChannel(): void {
    this.channeling = true;
    this.attack = null;
    this.charging = false;
    this.chargeTime = 0;
    this.blocking = false;
  }

  endChannel(): void {
    this.channeling = false;
  }

  reset(spawn: THREE.Vector3, facingYaw = Math.PI): void {
    this.position.copy(spawn);
    this.velocity.set(0, 0, 0);
    this.facing = facingYaw;
    this.vy = 0;
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.energy = this.maxEnergy;
    this.isDead = false;
    this.deadTime = 0;
    this.attack = null;
    this.charging = false;
    this.chargeTime = 0;
    this.blocking = false;
    this.channeling = false;
    this.pendingInterrupt = false;
    this.invuln = 1.2;
    this.combo = 0;
    this.comboTimer = 0;
    this.hitTimer = 0;
    this.infinityShield = false;
    this.rig.root.visible = true;
    this.rig.revive();
    this.rig.root.position.copy(spawn);
    this.rig.setFacing(facingYaw);
    this.body.setTranslation({ x: spawn.x, y: spawn.y + 0.9, z: spawn.z }, true);
    this.body.setNextKinematicTranslation({ x: spawn.x, y: spawn.y + 0.9, z: spawn.z });
    this.cam.snapBehind(spawn, facingYaw);
    this.equipWeapon();
  }

  handleAction(action: string): void {
    if (this.isDead) return;
    switch (action) {
      case 'attack':
        this.tryLight();
        break;
      case 'heavy-down':
        this.heavyHeld = true;
        break;
      case 'heavy-up':
        this.heavyHeld = false;
        if (this.charging || this.chargeTime > 0.02) this.releaseHeavy();
        break;
      case 'jump':
        this.jumpBuffer = 0.15;
        break;
      case 'dodge':
        this.tryDodge();
        break;
      case 'weapon':
        this.cycleWeapon();
        break;
      case 'interact':
        this.tryInteract();
        break;
    }
  }

  private tryInteract(): void {
    const d = Math.hypot(this.position.x - this.arena.shrinePosition.x, this.position.z - this.arena.shrinePosition.z);
    if (d < 3.2) {
      this.hp = this.maxHp;
      this.stamina = this.maxStamina;
      this.energy = this.maxEnergy;
      this.fx.burst(new THREE.Vector3(this.position.x, this.position.y + 1, this.position.z), 0x7fd8ff, 26, {
        speed: 3,
        size: 0.08,
        life: 0.8,
        gravity: -1.5,
      });
      this.audio.cast('infinity');
      this.ui.toast('RESTORED');
    } else {
      this.ui.toast('THE SHRINE IS BEHIND YOU');
    }
  }

  private tryLight(): void {
    if (this.isDead || this.dodgeTime > 0 || this.channeling) return;
    if (this.attack) {
      if (this.attackTime > this.attack.hitAt * 0.55) this.queuedLight = true;
      return;
    }
    if (this.charging) return;
    const chain = this.weapon.light;
    const step = chain[Math.min(this.attackIndex, chain.length - 1)];
    if (!this.spendStamina(step.stamina)) {
      this.ui.toast('NOT ENOUGH STAMINA');
      return;
    }
    this.startAttack(step, this.attackIndex, 1);
  }

  private releaseHeavy(): void {
    if (this.isDead || this.attack || !this.grounded) {
      this.charging = false;
      this.chargeTime = 0;
      return;
    }
    const step = this.weapon.heavy;
    if (!this.spendStamina(step.stamina)) {
      this.ui.toast('NOT ENOUGH STAMINA');
      this.charging = false;
      this.chargeTime = 0;
      return;
    }
    const charge01 = clamp(this.chargeTime / 0.9, 0, 1);
    const mult = 1 + charge01 * (this.weapon.chargeMultiplier - 1);
    this.charging = false;
    this.chargeTime = 0;
    this.startAttack(step, 0, mult);
    if (charge01 > 0.6) {
      this.fx.shockwave(this.position, WEAPON_COLORS[this.weaponId], 3, 0.4);
      this.cam.addShake(0.16);
      this.cam.addKick(this.tmpDir.set(Math.sin(this.attackFacing), 0, Math.cos(this.attackFacing)), -1.1);
    }
  }

  private startAttack(step: AttackStep, index: number, damageMult: number): void {
    this.attack = step;
    this.attackTime = 0;
    this.hitStop.clear();
    this.attackIndex = index;
    this.attackDamageMult = damageMult;
    this.hitDone = false;
    this.queuedLight = false;
    this.blocking = false;
    this.attackFacing = this.cam.locked && this.cam.lockTarget
      ? Math.atan2(this.cam.lockTarget.x - this.position.x, this.cam.lockTarget.z - this.position.z)
      : this.facing;
    this.facing = this.attackFacing;
    if (this.grounded) this.velocity.multiplyScalar(0.15);
    this.audio.swing(step.heavy);
  }

  private tryDodge(): void {
    if (this.isDead || this.dodgeTime > 0 || !this.spendStamina(20)) return;
    const move = this.inputDir;
    if (move.lengthSq() > 0.01) this.dodgeDir.copy(move);
    else this.dodgeDir.set(Math.sin(this.facing), 0, Math.cos(this.facing));
    this.dodgeDir.y = 0;
    this.dodgeDir.normalize();
    this.dodgeTime = 0.34;
    this.invuln = 0.32;
    this.dodgeAwarded = false;
    this.attack = null;
    this.charging = false;
    this.fx.burst(this.position, WEAPON_COLORS[this.weaponId], 12, {
      speed: 2.5,
      size: 0.06,
      life: 0.4,
      gravity: 0,
    });
    this.fx.speedLines(this.position, this.dodgeDir, 0xbfe6ff);
    this.audio.dodge();
  }

  private inputDir = new THREE.Vector3();

  private spendStamina(n: number): boolean {
    if (this.stamina < n) return false;
    this.stamina -= n;
    this.staminaDelay = 0.7;
    return true;
  }

  spendEnergy(n: number): boolean {
    if (this.energy < n) return false;
    this.energy -= n;
    return true;
  }

  update(dt: number, input: Input, enemies: EnemyLike[]): void {
    this.invuln = Math.max(0, this.invuln - dt);
    this.hitTimer = Math.max(0, this.hitTimer - dt * 2.4);
    this.comboTimer = Math.max(0, this.comboTimer - dt);
    if (this.comboTimer <= 0) this.combo = 0;
    this.staminaDelay = Math.max(0, this.staminaDelay - dt);

    if (this.isDead) {
      this.deadTime += dt;
      this.rig.root.position.copy(this.position);
      this.rig.update(dt, {
        move: 0,
        grounded: true,
        vy: 0,
        attack: null,
        block: 0,
        hit: 0,
        dead: clamp(this.deadTime / 0.85, 0, 1),
        charge: 0,
      });
      return;
    }

    // ---- timers / states ----
    this.dodgeTime = Math.max(0, this.dodgeTime - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    this.comboWindow = Math.max(0, this.comboWindow - dt);

    if (this.attack) {
      this.attackTime += dt;
      if (!this.hitDone && this.attackTime >= this.attack.hitAt) {
        this.hitDone = true;
        this.performHit(this.attack, enemies);
      }
      const done = this.attackTime >= this.attack.duration;
      // A buffered light hit may start once the recovery begins. This is what
      // makes a light chain feel continuous instead of stopping between hits.
      const chainNow =
        this.queuedLight &&
        !done &&
        !this.attack.heavy &&
        this.attackTime >= this.attack.cancelAt &&
        this.attackIndex + 1 < this.weapon.light.length;

      if (chainNow) {
        const nextIndex = this.attackIndex + 1;
        const next = this.weapon.light[nextIndex];
        this.attack = null;
        this.comboWindow = 0.55;
        if (this.spendStamina(next.stamina)) this.startAttack(next, nextIndex, 1);
        else this.attackIndex = 0;
      } else if (done) {
        const finished = this.attack;
        this.attack = null;
        this.attackIndex = finished.heavy ? 0 : this.attackIndex + 1;
        this.comboWindow = 0.55;
        if (this.queuedLight) {
          const chain = this.weapon.light;
          if (this.attackIndex < chain.length) {
            const next = chain[this.attackIndex];
            if (this.spendStamina(next.stamina)) {
              this.startAttack(next, this.attackIndex, 1);
            }
          } else {
            this.attackIndex = 0;
          }
        }
      }
    } else if (this.comboWindow <= 0) {
      this.attackIndex = 0;
    }

    // Heavy charging (hold right mouse / heavy button).
    if (this.heavyHeld && !this.attack && !this.blocking && this.dodgeTime <= 0) {
      this.charging = true;
      this.chargeTime = Math.min(1.3, this.chargeTime + dt);
    } else if (!this.heavyHeld) {
      this.charging = false;
      if (this.chargeTime > 0.02) this.chargeTime = 0;
    }

    // Jump.
    if (this.jumpBuffer > 0) {
      if (this.grounded) {
        this.vy = 8.4;
        this.grounded = false;
        this.jumpBuffer = 0;
        this.audio.jump();
      } else if (this.airJumps > 0) {
        this.vy = 7.6;
        this.airJumps--;
        this.jumpBuffer = 0;
        this.fx.shockwave(this.position, 0x9fd8ff, 2, 0.3);
        this.audio.doubleJump();
      }
    }

    // ---- input direction (camera relative) ----
    const move = input.getMove();
    this.cam.forward(this.tmpFwd);
    this.cam.right(this.tmpRight);
    this.inputDir.set(0, 0, 0)
      .addScaledVector(this.tmpFwd, move.z)
      .addScaledVector(this.tmpRight, move.x);
    if (this.inputDir.lengthSq() > 1) this.inputDir.normalize();

    const moveMag = this.inputDir.length();

    // ---- blocking ----
    const wantBlock = input.blockHeld && this.grounded && !this.attack && this.dodgeTime <= 0 && this.stamina > 0;
    if (wantBlock && !this.blocking) {
      this.blocking = true;
      this.blockTime = 0;
      this.charging = false;
    } else if (!wantBlock) {
      this.blocking = false;
    }
    if (this.blocking) this.blockTime += dt;

    // ---- facing ----
    let targetFacing = this.facing;
    if (this.cam.locked && this.cam.lockTarget) {
      targetFacing = Math.atan2(
        this.cam.lockTarget.x - this.position.x,
        this.cam.lockTarget.z - this.position.z,
      );
    } else if (moveMag > 0.1 && !this.attack) {
      targetFacing = Math.atan2(this.inputDir.x, this.inputDir.z);
    } else if (this.blocking) {
      targetFacing = Math.atan2(this.tmpFwd.x, this.tmpFwd.z);
    }
    this.facing = dampAngle(this.facing, targetFacing, this.blocking ? 10 : 15, dt);

    // ---- horizontal velocity ----
    const sprinting =
      input.isSprinting() &&
      this.grounded &&
      this.stamina > 1 &&
      !this.blocking &&
      !this.attack &&
      this.dodgeTime <= 0 &&
      moveMag > 0.15;

    let speed = 4.8;
    if (sprinting) speed = 7.8;
    if (this.blocking) speed = 2.4;
    if (this.attack) speed = 1.2;
    if (this.charging) speed = 2;
    if (this.channeling) speed = 2.4;
    if (!this.grounded) speed *= 0.75;

    if (this.dodgeTime > 0) {
      this.velocity.copy(this.dodgeDir).multiplyScalar(15.5);
      // Perfect dodge: an enemy strike landed while we were invulnerable.
      if (!this.dodgeAwarded && this.invuln > 0.1) {
        let threatened = false;
        for (const enemy of enemies) {
          if (!enemy.alive) continue;
          const dx = enemy.position.x - this.position.x;
          const dz = enemy.position.z - this.position.z;
          if (Math.hypot(dx, dz) < 3.8) {
            threatened = true;
            break;
          }
        }
        if (threatened) {
          this.dodgeAwarded = true;
          this.energy = Math.min(this.maxEnergy, this.energy + 6);
          this.fx.burst(this.position, 0xbfe6ff, 8, { speed: 3, size: 0.05, life: 0.35, gravity: 0 });
          this.audio.parry();
        }
      }
    } else {
      const desiredX = this.inputDir.x * speed;
      const desiredZ = this.inputDir.z * speed;
      const accel = this.grounded ? (moveMag > 0.1 ? 13 : 16) : 4.5;
      this.velocity.x = damp(this.velocity.x, desiredX, accel, dt);
      this.velocity.z = damp(this.velocity.z, desiredZ, accel, dt);
    }

    if (sprinting && moveMag > 0.1) {
      this.stamina = Math.max(0, this.stamina - 13 * dt);
      this.staminaDelay = 0.5;
    }

    // Stamina / energy regeneration.
    if (this.staminaDelay <= 0 && !sprinting && !this.blocking) {
      this.stamina = Math.min(this.maxStamina, this.stamina + 21 * dt);
    }
    this.energy = Math.min(this.maxEnergy, this.energy + 7 * dt);

    // ---- vertical motion ----
    if (!this.grounded) this.vy -= 26 * dt;
    else if (this.vy < 0) this.vy = -2;

    // ---- move with the character controller ----
    const wanted = {
      x: this.velocity.x * dt,
      y: this.vy * dt,
      z: this.velocity.z * dt,
    };
    this.controller.computeColliderMovement(this.collider, wanted);
    const corrected = this.controller.computedMovement();
    const grounded = this.controller.computedGrounded();
    if (grounded) {
      if (this.vy < 0) this.vy = 0;
      this.airJumps = 1;
      // Only play the landing effect after a real fall (ground checks can flicker
      // by one frame next to the character controller's snap zone).
      if (this.airTime > 0.18) this.landFx();
      this.airTime = 0;
    } else {
      this.airTime += dt;
    }
    // The controller reports "not grounded" on some frames while standing
    // still. Keep the last grounded state for a short window while not moving
    // up, so the animation and the heavy attack (which needs ground contact)
    // do not drop on those frames. It also gives a small coyote time at ledges.
    this.grounded = grounded || (this.vy <= 0 && this.airTime < 0.12);

    const t = this.body.translation();
    let nx = t.x + corrected.x;
    let ny = t.y + corrected.y;
    let nz = t.z + corrected.z;

    // Hard safety clamp inside the arena.
    const distFromCentre = Math.hypot(nx, nz);
    if (distFromCentre > 34) {
      nx = (nx / distFromCentre) * 34;
      nz = (nz / distFromCentre) * 34;
    }
    if (ny < -6) {
      nx = 0;
      ny = 0.9;
      nz = 10;
      this.takeDamage(15, new THREE.Vector3(0, 0, 0), false);
    }
    this.body.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    this.position.set(nx, ny - 0.9, nz);
    this.focusPoint.set(nx, ny + 0.5, nz);

    // footsteps
    if (this.grounded && moveMag > 0.4) {
      this.stepTimer -= dt * (sprinting ? 1.7 : 1);
      if (this.stepTimer <= 0) {
        this.stepTimer = 0.42;
        this.audio.step();
      }
    }

    // ---- animation ----
    this.rig.root.position.copy(this.position);
    this.rig.setFacing(this.facing);
    const speed01 = clamp(Math.hypot(this.velocity.x, this.velocity.z) / 7.8, 0, 1);
    this.rig.update(dt, {
      move: this.grounded ? speed01 : 0,
      grounded: this.grounded,
      vy: this.vy,
      attack: this.attack
        ? { pose: this.attack.pose, phase: clamp(this.attackTime / this.attack.duration, 0, 1) }
        : null,
      block: this.blocking ? clamp(this.blockTime * 9, 0, 1) : 0,
      dodge: this.dodgeTime > 0 ? 1 : 0,
      hit: this.hitTimer * this.hitStrength,
      hitDir: { x: this.hitDir.x, z: this.hitDir.z },
      dead: 0,
      charge: this.charging ? clamp(this.chargeTime / 0.9, 0, 1) : 0,
    });

    const nearShrine = Math.hypot(this.position.x - this.arena.shrinePosition.x, this.position.z - this.arena.shrinePosition.z) < 3.2;
    this.arena.setShrinePromptActive(nearShrine);
    this.ui.showInteract(nearShrine);
  }

  /** Place and animate the active fighter on the main-menu 3D showcase pedestal. */
  updateShowcase(dt: number, pos: THREE.Vector3, facingYaw: number): void {
    this.rig.root.visible = true;
    this.rig.root.position.copy(pos);
    this.rig.setFacing(facingYaw);
    this.rig.update(dt, {
      move: 0,
      grounded: true,
      vy: 0,
      attack: null,
      block: 0,
      hit: 0,
      dead: 0,
      charge: 0,
    });
  }

  private landFx(): void {
    this.fx.burst(this.position, 0xb9a98a, 8, { speed: 2.4, size: 0.05, life: 0.35, gravity: 3 });
    this.audio.land();
  }

  private performHit(step: AttackStep, enemies: EnemyLike[]): void {
    const color = WEAPON_COLORS[this.weaponId];
    const weight = this.weapon.weight;
    this.fx.slash(this.position, this.attackFacing, color, step.range, step.heavy);
    const fx = Math.sin(this.attackFacing);
    const fz = Math.cos(this.attackFacing);
    const cosArc = Math.cos(step.arc / 2);
    let hits = 0;

    for (const enemy of enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.position.x - this.position.x;
      const dz = enemy.position.z - this.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > step.range + 0.6 || dist < 0.001) continue;
      if (Math.abs(enemy.position.y - this.position.y) > 2.4) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (dot < cosArc) continue;

      const damage = Math.round(step.damage * this.attackDamageMult);
      const hitPoint = enemy.focusPoint.clone();
      const killed = enemy.takeDamage(damage, this.position, step.knockback, step.heavy);
      this.fx.hitSpark(hitPoint, step.heavy ? 0xffb066 : color, step.heavy);
      this.fx.burst(hitPoint, 0xffe0a0, step.heavy ? 10 : 5, { speed: 5, size: 0.05, life: 0.3 });
      this.audio.hit(step.heavy, this.weaponId);
      this.cam.addShake((step.heavy ? 0.34 : 0.13) + weight * 0.16);
      this.combo++;
      this.comboTimer = 2.6;
      this.ui.setCombo(this.combo);
      if (killed) {
        this.fx.explosion(enemy.focusPoint.clone(), 0xffb066, 1.8, 20);
        this.cam.addShake(0.3);
      }
      hits++;
    }

    if (hits === 0) {
      // Whiffs stay quiet; a big shake on a miss would feel like a hit.
      this.cam.addShake(step.heavy ? 0.1 : 0.025);
      return;
    }

    // Confirmed impact: freeze the world for a few frames and punch the camera
    // backwards along the swing. Both scale with the weapon's weight.
    this.hitStop.request(step.hitStop);
    this.cam.addKick(
      this.tmpDir.set(fx, step.heavy ? -0.3 : 0, fz),
      -(step.heavy ? 3.4 : 1.3) * (0.55 + weight * 0.6),
    );
    if (step.heavy) this.ui.flash('hit');
  }

  takeDamage(amount: number, source: THREE.Vector3, heavy = false): DamageResult {
    if (this.isDead || this.invuln > 0) return 'none';

    if (this.infinityShield) {
      this.fx.burst(this.focusPoint, 0x9fd8ff, 14, { speed: 4, size: 0.07, life: 0.4, gravity: 0 });
      this.audio.parry();
      this.cam.addShake(0.14);
      return 'shielded';
    }

    if (this.blocking) {
      const dx = source.x - this.position.x;
      const dz = source.z - this.position.z;
      const len = Math.hypot(dx, dz) || 1;
      const facingDot = (dx / len) * Math.sin(this.facing) + (dz / len) * Math.cos(this.facing);
      if (facingDot > 0.15) {
        if (this.blockTime < 0.24) {
          this.stamina = Math.max(0, this.stamina - 4);
          this.energy = Math.min(this.maxEnergy, this.energy + 8);
          this.audio.parryPerfect();
          this.fx.parryRing(this.focusPoint.clone(), 0xffffff);
          this.fx.hitSpark(this.focusPoint.clone(), 0xffffff, true);
          this.ui.flash('hit');
          this.ui.toast('PERFECT PARRY');
          this.cam.addShake(0.28);
          this.hitStop.request(0.07);
          this.invuln = 0.18;
          return 'parried';
        }
        const staminaCost = amount * 1.15;
        if (this.stamina >= staminaCost) {
          this.stamina -= staminaCost;
          this.staminaDelay = 0.8;
          const reduced = Math.max(1, Math.round(amount * 0.12));
          this.hp -= reduced;
          this.fx.guardArc(this.position, this.facing, 0x9fbfff);
          this.fx.hitSpark(this.focusPoint.clone(), 0x9fbfff);
          this.audio.block();
          this.cam.addShake(0.2);
          this.hitStop.request(0.05);
          this.cam.addKick(this.tmpDir.subVectors(this.position, source).setY(0).normalize(), -0.8);
          if (this.hp <= 0) this.die();
          return 'blocked';
        }
        // Guard break.
        this.stamina = 0;
        this.blocking = false;
        this.staminaDelay = 1;
        this.hitTimer = 1;
        this.audio.guardBreak();
        this.cam.addShake(0.45);
        this.ui.toast('GUARD BROKEN');
      }
    }

    this.hp -= amount;
    // A heavy blow interrupts a channeled technique.
    if (heavy || amount >= 15) {
      this.channeling = false;
      this.pendingInterrupt = true;
    }
    this.hitTimer = 1;
    this.hitStrength = heavy ? 1.35 : 1;
    this.hitDir.subVectors(this.position, source).setY(0);
    if (this.hitDir.lengthSq() < 0.001) this.hitDir.set(0, 0, 1);
    this.hitDir.normalize();
    this.invuln = 0.12;
    this.audio.hurt();
    this.hitStop.request(heavy ? 0.085 : 0.05);
    this.cam.addShake(heavy ? 0.55 : 0.32);
    this.cam.addKick(this.tmpDir.copy(this.hitDir), -(heavy ? 2.4 : 1.3));
    this.ui.flash('hit');
    this.ui.damageText(this.focusPoint.clone().add(new THREE.Vector3(0, 0.6, 0)), this.cam.camera, `-${amount}`, 'player');
    this.fx.burst(this.focusPoint, 0xff5a6a, heavy ? 16 : 9, { speed: 4, size: 0.065, life: 0.45 });
    this.charging = false;
    this.chargeTime = 0;

    if (this.hp <= 0) this.die();
    return 'hit';
  }

  private die(): void {
    this.hp = 0;
    this.isDead = true;
    this.deadTime = 0;
    this.attack = null;
    this.charging = false;
    this.blocking = false;
    this.cam.addShake(1);
    this.ui.flash('big');
    this.fx.burst(this.focusPoint, 0xff5a6a, 30, { speed: 5, size: 0.1, life: 1, gravity: 4 });
  }
}

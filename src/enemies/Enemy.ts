import * as THREE from 'three';
import {
  DUMMY_PALETTE,
  ENEMY_PALETTE,
  type AnimatedCharacter,
} from '../characters/CharacterRig';
import { HoodieModel } from '../characters/HoodieModel';
import { buildWeapon, type WeaponId } from '../weapons/Weapons';
import type { Effects } from '../effects/Effects';
import type { AudioSystem } from '../audio/AudioSystem';
import type { UI } from '../ui/UI';
import type { Player } from '../characters/Player';
import type { EnemyLike } from '../combat/types';
import { MODEL_PATHS, cloneCachedGLB, cloneGLBAsync } from '../rendering/AssetLoader';
import { clamp, dampAngle } from '../utils/math';

export interface EnemyOptions {
  position: THREE.Vector3;
  name: string;
  dummy?: boolean;
  hp?: number;
  weapon?: WeaponId;
}

type AiState = 'idle' | 'chase' | 'windup' | 'recover' | 'staggered' | 'dead';

export class Enemy implements EnemyLike {
  readonly name: string;
  readonly isDummy: boolean;
  readonly position = new THREE.Vector3();
  readonly focusPoint = new THREE.Vector3();
  readonly rig: AnimatedCharacter;
  readonly spawn: THREE.Vector3;

  hp: number;
  maxHp: number;
  alive = true;

  private scene: THREE.Scene;
  private fx: Effects;
  private audio: AudioSystem;
  private ui: UI;

  private facing = 0;
  private state: AiState = 'idle';
  private stateTimer = 0;
  private attackCooldown = 1;
  private hitTimer = 0;
  private staggerTimer = 0;
  private slowTimer = 0;
  private lockTimer = 0;
  private deathTimer = 0;
  private respawnTimer = 0;
  private knockback = new THREE.Vector3();
  private hitDir = new THREE.Vector3(0, 0, 1);
  private hitStrength = 1;
  private wanderAngle = 0;
  private detectRange = 17;
  private speed = 3.1;

  constructor(
    scene: THREE.Scene,
    fx: Effects,
    audio: AudioSystem,
    ui: UI,
    opts: EnemyOptions,
  ) {
    this.scene = scene;
    this.fx = fx;
    this.audio = audio;
    this.ui = ui;
    this.name = opts.name;
    this.isDummy = !!opts.dummy;
    this.maxHp = opts.hp ?? (this.isDummy ? 400 : 130);
    this.hp = this.maxHp;
    this.spawn = opts.position.clone();
    this.position.copy(opts.position);

    // Every character uses the standard hoodie skeleton, tinted per role.
    this.rig = new HoodieModel(this.isDummy ? DUMMY_PALETTE : ENEMY_PALETTE);
    this.rig.root.position.copy(this.position);
    this.rig.setFacing(Math.PI);
    scene.add(this.rig.root);

    if (!this.isDummy) {
      const weapon = buildWeapon(opts.weapon ?? 'katana');
      this.rig.equip(weapon.group, false);
    } else {
      // Training dummy: sculpted 3D wooden/iron cross-post behind the dummy body.
      const attachPost = (post: THREE.Group): void => {
        post.position.set(0, 0, -0.25);
        this.rig.root.add(post);
      };
      const cachedPost = cloneCachedGLB(MODEL_PATHS.arena.trainingDummyPost, { castShadow: true, receiveShadow: true });
      if (cachedPost) {
        attachPost(cachedPost);
      } else {
        void cloneGLBAsync(MODEL_PATHS.arena.trainingDummyPost, { castShadow: true, receiveShadow: true })
          .then(attachPost)
          .catch((err) => console.warn('Dummy post GLB failed to load', err));
      }
    }
  }

  update(dt: number, player: Player): void {
    this.hitTimer = Math.max(0, this.hitTimer - dt * 1.9);
    this.staggerTimer = Math.max(0, this.staggerTimer - dt);
    this.slowTimer = Math.max(0, this.slowTimer - dt);
    this.lockTimer = Math.max(0, this.lockTimer - dt);

    if (!this.alive) {
      this.deathTimer += dt;
      if (this.deathTimer > 1.5) this.rig.root.visible = false;
      this.respawnTimer -= dt;
      this.rig.update(dt, {
        move: 0,
        grounded: true,
        vy: 0,
        attack: null,
        block: 0,
        hit: 0,
        dead: clamp(this.deathTimer / 0.8, 0, 1),
        charge: 0,
      });
      if (this.respawnTimer <= 0) this.respawn();
      return;
    }

    const toPlayer = new THREE.Vector3().subVectors(player.position, this.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dir = dist > 0.001 ? toPlayer.clone().divideScalar(dist) : new THREE.Vector3(0, 0, 1);

    this.attackCooldown = Math.max(0, this.attackCooldown - dt);

    if (this.isDummy) {
      // Training dummies just stand, sway and recover.
      this.facing = dampAngle(this.facing, Math.PI, 3, dt);
      this.animate(dt, 0, null, this.staggerTimer > 0 ? 1 : 0);
      return;
    }

    // Stasis: held in place, cannot move or attack, takes amplified damage.
    if (this.lockTimer > 0) {
      this.state = 'idle';
      this.animate(dt, 0, null, 0);
      this.focusPoint.set(this.position.x, this.position.y + 1.3, this.position.z);
      this.rig.root.position.copy(this.position);
      return;
    }

    if (this.staggerTimer > 0) {
      this.animate(dt, 0, null, 1);
      this.applyMovement(dt, player);
      return;
    }

    const slowFactor = this.slowTimer > 0 ? 0.35 : 1;

    switch (this.state) {
      case 'windup': {
        this.stateTimer -= dt;
        this.facing = dampAngle(this.facing, Math.atan2(dir.x, dir.z), 10, dt);
        this.animate(dt, 0, { pose: 'vertical', phase: clamp(1 - this.stateTimer / 0.55, 0, 1) }, 0);
        if (this.stateTimer <= 0) {
          this.strike(player, dir, dist);
          this.state = 'recover';
          this.stateTimer = 0.85;
        }
        break;
      }
      case 'recover': {
        this.stateTimer -= dt;
        this.animate(dt, 0, null, 0);
        if (this.stateTimer <= 0) this.state = 'idle';
        break;
      }
      case 'chase': {
        if (dist > 2.2 && this.attackCooldown <= 0) {
          const targetFacing = Math.atan2(dir.x, dir.z);
          this.facing = dampAngle(this.facing, targetFacing, 9, dt);
          this.position.addScaledVector(dir, this.speed * slowFactor * dt);
          this.position.y = 0;
          this.applyMovement(dt, player);
          this.animate(dt, 0.8, null, 0);
        } else if (dist <= 2.2 && this.attackCooldown <= 0) {
          this.state = 'windup';
          this.stateTimer = 0.55;
          this.audio.swing();
        } else {
          this.animate(dt, 0, null, 0);
        }
        break;
      }
      case 'idle':
      default: {
        if (dist < this.detectRange) {
          this.state = 'chase';
        } else {
          // Slow patrol around the spawn point.
          this.wanderAngle += dt * 0.35;
          const wx = this.spawn.x + Math.cos(this.wanderAngle) * 2.5;
          const wz = this.spawn.z + Math.sin(this.wanderAngle) * 2.5;
          const dx = wx - this.position.x;
          const dz = wz - this.position.z;
          const wd = Math.hypot(dx, dz);
          if (wd > 0.4) {
            this.position.x += (dx / wd) * this.speed * 0.3 * slowFactor * dt;
            this.position.z += (dz / wd) * this.speed * 0.3 * slowFactor * dt;
            this.facing = dampAngle(this.facing, Math.atan2(dx, dz), 4, dt);
            this.animate(dt, 0.3, null, 0);
          } else {
            this.animate(dt, 0, null, 0);
          }
        }
      }
    }

    this.position.y = 0;
    const distFromCentre = Math.hypot(this.position.x, this.position.z);
    if (distFromCentre > 27.5) {
      this.position.x = (this.position.x / distFromCentre) * 27.5;
      this.position.z = (this.position.z / distFromCentre) * 27.5;
    }

    this.focusPoint.set(this.position.x, this.position.y + 1.3, this.position.z);
    this.rig.root.position.copy(this.position);
    this.rig.setFacing(this.facing);

    // Face player when close, even when idle.
    if (dist < 4 && this.state !== 'windup') {
      this.facing = dampAngle(this.facing, Math.atan2(dir.x, dir.z), 5, dt);
    }
  }

  private applyMovement(dt: number, player: Player): void {
    if (this.knockback.lengthSq() > 0.01) {
      this.position.addScaledVector(this.knockback, dt);
      this.knockback.multiplyScalar(Math.max(0, 1 - 7 * dt));
      if (Math.random() < 0.4) {
        this.fx.spawn(this.position.clone().setY(0.3), 0x9a8464, { speed: 1.2, size: 0.05, life: 0.4 });
      }
    }
    const d = this.position.distanceTo(player.position);
    if (d > 0.001 && d < 1.5) {
      const push = new THREE.Vector3().subVectors(this.position, player.position).setY(0).normalize();
      this.position.addScaledVector(push, (1.5 - d) * 0.5);
    }
  }

  private strike(player: Player, dir: THREE.Vector3, dist: number): void {
    this.fx.slash(this.position, this.facing, 0xff6a5a, 2.8, false);
    this.audio.swing();
    if (dist > 3.4) return;
    const dot = dir.x * Math.sin(this.facing) + dir.z * Math.cos(this.facing);
    if (dot < 0.15) return;
    const result = player.takeDamage(10, this.position, false);
    if (result === 'parried') {
      this.stagger(1.15);
      this.fx.burst(this.focusPoint.clone(), 0xffffff, 16, { speed: 5, size: 0.07, life: 0.5 });
    }
    this.attackCooldown = 1.35;
  }

  private animate(dt: number, move: number, attack: { pose: 'vertical'; phase: number } | null, stagger: number): void {
    this.rig.update(dt, {
      move: this.slowTimer > 0 ? move * 0.4 : move,
      grounded: true,
      vy: 0,
      attack,
      block: 0,
      hit: Math.max(this.hitTimer * this.hitStrength, stagger * 0.8),
      hitDir: { x: this.hitDir.x, z: this.hitDir.z },
      dead: this.alive ? 0 : clamp(this.deathTimer / 0.8, 0, 1),
      charge: 0,
    });
  }

  takeDamage(amount: number, from: THREE.Vector3, knockback: number, heavy: boolean): boolean {
    if (!this.alive) return false;
    // Held enemies take extra damage from every source.
    if (this.lockTimer > 0) amount = Math.round(amount * 1.25);
    this.hp -= amount;
    this.hitTimer = 1;
    this.hitStrength = heavy ? 1.35 : 1;
    this.staggerTimer = Math.max(this.staggerTimer, heavy ? 0.5 : 0.18);

    const push = new THREE.Vector3().subVectors(this.position, from).setY(0);
    if (push.lengthSq() > 0.001) {
      push.normalize();
      this.hitDir.copy(push);
      // Every weapon already carries its own knockback value, so the light
      // multiplier only softens taps a little. Heavies keep the full value.
      this.knockback.addScaledVector(push, knockback * (heavy ? 1 : 1.15));
    }

    this.ui.damageAt(
      this.focusPoint.clone().add(new THREE.Vector3(0, 0.5, 0)),
      String(amount),
      heavy ? 'crit' : 'normal',
    );

    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.deathTimer = 0;
      this.respawnTimer = this.isDummy ? 3 : 7;
      this.state = 'dead';
      this.audio.explosion();
      return true;
    }
    return false;
  }

  applyKnockback(dir: THREE.Vector3, force: number): void {
    if (!this.alive) return;
    const d = dir.clone().setY(0);
    if (d.lengthSq() < 0.0001) return;
    this.knockback.addScaledVector(d.normalize(), force);
    this.staggerTimer = Math.max(this.staggerTimer, 0.5);
    this.ui.damageAt(this.focusPoint.clone().add(new THREE.Vector3(0, 0.5, 0)), 'BLAST', 'crit');
  }

  applyPull(center: THREE.Vector3, strength: number, dt: number): void {
    if (!this.alive) return;
    const dx = center.x - this.position.x;
    const dz = center.z - this.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.3) return;
    const pull = Math.min(0.55, (strength * dt) / Math.max(1, dist) * 4);
    this.position.x += dx * pull;
    this.position.z += dz * pull;
    this.staggerTimer = Math.max(this.staggerTimer, 0.05);
  }

  applySlow(seconds: number): void {
    if (!this.alive) return;
    this.slowTimer = Math.max(this.slowTimer, seconds);
  }

  applyLock(seconds: number): void {
    if (!this.alive || this.isDummy) return;
    this.lockTimer = Math.max(this.lockTimer, seconds);
    this.state = 'idle';
    this.stateTimer = 0;
    this.knockback.set(0, 0, 0);
  }

  stagger(seconds: number): void {
    this.staggerTimer = Math.max(this.staggerTimer, seconds);
    this.state = 'idle';
    this.stateTimer = 0;
  }

  respawn(): void {
    this.alive = true;
    this.hp = this.maxHp;
    this.position.copy(this.spawn);
    this.knockback.set(0, 0, 0);
    this.deathTimer = 0;
    this.hitTimer = 0;
    this.staggerTimer = 0;
    this.lockTimer = 0;
    this.state = 'idle';
    this.attackCooldown = 1;
    this.rig.root.visible = true;
    this.rig.root.position.copy(this.position);
    this.fx.burst(this.position.clone().setY(1), this.isDummy ? 0xffc07a : 0xb066ff, 18, {
      speed: 3,
      size: 0.07,
      life: 0.7,
      gravity: -1,
    });
  }

  dispose(): void {
    this.scene.remove(this.rig.root);
  }
}

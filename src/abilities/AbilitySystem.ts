import * as THREE from 'three';
import type { Player } from '../characters/Player';
import type { EnemyLike } from '../combat/types';
import type { Effects } from '../effects/Effects';
import type { AudioSystem } from '../audio/AudioSystem';
import type { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import type { UI, AbilityDisplay } from '../ui/UI';
import { settings } from '../core/Settings';
import { MODEL_PATHS, cloneCachedGLB } from '../rendering/AssetLoader';
import { clamp, rand } from '../utils/math';

export type AbilityId =
  | 'infinity' | 'blue' | 'red' | 'purple' | 'domain'
  | 'fold' | 'lock' | 'rct';

export interface AbilityInfo {
  id: AbilityId;
  name: string;
  cost: number;
  cooldown: number;
}

export const ABILITIES: Record<AbilityId, AbilityInfo> = {
  infinity: { id: 'infinity', name: 'INFINITY', cost: 25, cooldown: 6 },
  blue: { id: 'blue', name: 'BLUE', cost: 30, cooldown: 8 },
  red: { id: 'red', name: 'RED', cost: 35, cooldown: 10 },
  purple: { id: 'purple', name: 'HOLLOW PURPLE', cost: 55, cooldown: 14 },
  domain: { id: 'domain', name: 'DOMAIN EXPANSION', cost: 80, cooldown: 30 },
  fold: { id: 'fold', name: 'SPACE FOLD', cost: 20, cooldown: 7 },
  lock: { id: 'lock', name: 'MASS LOCK', cost: 35, cooldown: 13 },
  rct: { id: 'rct', name: 'REVERSE CURSED TECHNIQUE', cost: 40, cooldown: 20 },
};

interface Vortex {
  group: THREE.Group;
  core: THREE.Mesh;
  ringA: THREE.Mesh;
  ringB: THREE.Mesh;
  light: THREE.PointLight;
  position: THREE.Vector3;
  time: number;
  duration: number;
  damageTimer: number;
}

interface Projectile {
  group: THREE.Group;
  core: THREE.Mesh;
  orbitA: THREE.Mesh;
  orbitB: THREE.Mesh;
  velocity: THREE.Vector3;
  time: number;
  trailTimer: number;
}

interface Domain {
  group: THREE.Group;
  shell: THREE.Mesh;
  inner: THREE.Mesh;
  ring: THREE.Mesh;
  position: THREE.Vector3;
  time: number;
  duration: number;
  tick: number;
}

interface MassLock {
  position: THREE.Vector3;
  time: number;
  duration: number;
  radius: number;
  cage: THREE.Group | null;
}

interface Rift {
  position: THREE.Vector3;
  time: number;
  duration: number;
}

interface HealChannel {
  time: number;
  duration: number;
  healed: number;
}

interface Shard {
  mesh: THREE.Group;
  orbit: THREE.Mesh;
  time: number;
  duration: number;
  fireTimer: number;
}

function energySphere(color: number, radius: number, detail = 2): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: `
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        float fres = pow(1.0 - abs(dot(normalize(vN), normalize(vView))), 2.2);
        float bands = 0.65 + 0.35 * sin(vN.y * 22.0 + uTime * 3.5);
        float alpha = (fres * 0.85 + 0.07) * uOpacity * bands;
        vec3 col = uColor * (0.45 + fres * 2.2);
        gl_FragColor = vec4(col, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(new THREE.IcosahedronGeometry(radius, detail), mat);
}

/**
 * The eight spatial techniques. Every ability has a cost, a cooldown and a real
 * gameplay effect: shielding, pulling, blasting, a travelling projectile, a
 * damage/slow domain, a blink, a stasis lock and a channeled heal.
 */
export class AbilitySystem {
  private player: Player;
  private enemies: EnemyLike[];
  private fx: Effects;
  private audio: AudioSystem;
  private cam: ThirdPersonCamera;
  private ui: UI;
  private scene: THREE.Scene;

  private cooldowns: Record<AbilityId, number> = {
    infinity: 0,
    blue: 0,
    red: 0,
    purple: 0,
    domain: 0,
    fold: 0,
    lock: 0,
    rct: 0,
  };

  private infinity: { active: boolean; time: number; duration: number; mesh: THREE.Mesh } | null = null;
  private vortexes: Vortex[] = [];
  private projectiles: Projectile[] = [];
  private domain: Domain | null = null;
  private massLock: MassLock | null = null;
  private rift: Rift | null = null;
  private heal: HealChannel | null = null;
  private shard: Shard | null = null;
  private forward = new THREE.Vector3();
  private tmp = new THREE.Vector3();
  /** Two reusable lights shared by all abilities instead of one per effect. */
  private lightPool: THREE.PointLight[] = [];

  constructor(
    player: Player,
    enemies: EnemyLike[],
    fx: Effects,
    audio: AudioSystem,
    cam: ThirdPersonCamera,
    ui: UI,
    scene: THREE.Scene,
  ) {
    this.player = player;
    this.enemies = enemies;
    this.fx = fx;
    this.audio = audio;
    this.cam = cam;
    this.ui = ui;
    this.scene = scene;
  }

  private acquireLight(color: number, intensity: number, distance: number): THREE.PointLight | null {
    // Extra lights cost per-fragment work on every lit material; skip on low.
    if (settings.value.quality === 'low') return null;
    let light = this.lightPool.find((l) => !l.visible);
    if (!light) {
      if (this.lightPool.length >= 2) {
        const recycled = this.lightPool.shift();
        if (recycled) this.scene.remove(recycled);
      }
      light = new THREE.PointLight(color, intensity, distance, 2);
      this.lightPool.push(light);
      this.scene.add(light);
    }
    light.color.setHex(color);
    light.intensity = intensity;
    light.distance = distance;
    light.visible = true;
    return light;
  }

  private releaseLight(light: THREE.PointLight | null): void {
    if (light) light.visible = false;
  }

  get infinityActive(): boolean {
    return !!this.infinity && this.infinity.active;
  }

  get domainActive(): boolean {
    return !!this.domain;
  }

  isActive(id: AbilityId): boolean {
    if (id === 'infinity') return this.infinityActive;
    if (id === 'domain') return this.domainActive;
    if (id === 'blue') return this.vortexes.length > 0;
    if (id === 'purple') return this.projectiles.length > 0;
    if (id === 'fold') return false;
    if (id === 'lock') return !!this.massLock;
    if (id === 'rct') return !!this.heal;
    return false;
  }

  displays(): AbilityDisplay[] {
    return (Object.keys(ABILITIES) as AbilityId[]).map((id) => {
      const cd = this.cooldowns[id];
      const max = ABILITIES[id].cooldown;
      return {
        id,
        cooldown: clamp(cd / max, 0, 1),
        ready: cd <= 0.001,
        active: this.isActive(id),
        hasEnergy: this.player.energy >= ABILITIES[id].cost,
      };
    });
  }

  cast(id: AbilityId): boolean {
    if (this.player.isDead) return false;
    const info = ABILITIES[id];
    if (this.cooldowns[id] > 0) {
      this.ui.toast(`${info.name} RECHARGING`);
      return false;
    }
    if (id === 'infinity' && this.infinityActive) {
      this.deactivateInfinity();
      return true;
    }
    if (!this.player.spendEnergy(info.cost)) {
      this.ui.toast('NOT ENOUGH CURSED ENERGY');
      return false;
    }
    this.cooldowns[id] = info.cooldown;
    this.cam.forward(this.forward);

    switch (id) {
      case 'infinity': this.activateInfinity(); break;
      case 'blue': this.activateBlue(); break;
      case 'red': this.activateRed(); break;
      case 'purple': this.activatePurple(); break;
      case 'domain': this.activateDomain(); break;
      case 'fold': this.activateFold(); break;
      case 'lock': this.activateMassLock(); break;
      case 'rct': this.activateRct(); break;
    }
    return true;
  }

  private activateInfinity(): void {
    const mesh = energySphere(0x7fc8ff, 1.75, 2);
    mesh.position.copy(this.player.focusPoint);
    this.scene.add(mesh);
    this.infinity = { active: true, time: 0, duration: 4.5, mesh };
    this.player.infinityShield = true;
    this.player.rig.cast('Cast');
    this.audio.cast('infinity');
    this.fx.shockwave(this.player.position, 0x8fd4ff, 4, 0.5);
    this.fx.burst(this.player.focusPoint, 0xbfe6ff, 24, { speed: 5, size: 0.06, life: 0.6, gravity: 0 });
    const light = this.acquireLight(0x7fc8ff, 18, 12);
    if (light) light.position.copy(this.player.focusPoint);
    this.cam.addShake(0.12);
    this.ui.toast('INFINITY');
  }

  private deactivateInfinity(): void {
    if (!this.infinity) return;
    this.scene.remove(this.infinity.mesh);
    (this.infinity.mesh.material as THREE.Material).dispose();
    this.infinity.mesh.geometry.dispose();
    this.infinity = null;
    this.player.infinityShield = false;
    this.fx.burst(this.player.focusPoint, 0x9fd8ff, 16, { speed: 4, size: 0.05, life: 0.4 });
  }

  private activateBlue(): void {
    const pos = this.player.position.clone().addScaledVector(this.forward, 8.5);
    pos.y = 1.3;
    const group = new THREE.Group();
    group.position.copy(pos);

    const core = energySphere(0x3f8fff, 2.3, 2);
    group.add(core);

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x7fd0ff,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringA = new THREE.Mesh(new THREE.TorusGeometry(3.1, 0.05, 6, 48), ringMat);
    const ringB = new THREE.Mesh(new THREE.TorusGeometry(4, 0.04, 6, 48), ringMat.clone());
    ringA.rotation.x = Math.PI / 2;
    ringB.rotation.set(Math.PI / 2.6, 0.5, 0);
    group.add(ringA, ringB);

    const light = this.acquireLight(0x3f8fff, 26, 20);
    if (light) light.position.copy(pos);
    this.scene.add(group);

    this.vortexes.push({
      group,
      core,
      ringA,
      ringB,
      light: light ?? new THREE.PointLight(0x3f8fff, 0, 1),
      position: pos,
      time: 0,
      duration: 3.2,
      damageTimer: 0,
    });

    this.player.rig.cast('Cast');
    this.audio.cast('blue');
    this.fx.shockwave(pos, 0x4aa8ff, 6, 0.6);
    this.cam.addShake(0.15);
    this.ui.toast('BLUE — ATTRACTION');
  }

  private activateRed(): void {
    this.cam.forward(this.forward);
    const origin = this.player.position.clone().addScaledVector(this.forward, 3.5);
    origin.y = 1.2;

    this.player.rig.cast('Cast');
    this.fx.explosion(origin, 0xff4a52, 6.5, 70);
    this.fx.burst(origin, 0xffb0a0, 30, { speed: 14, size: 0.1, life: 0.7, gravity: 1 });
    this.fx.shockwave(this.player.position, 0xff6a5a, 14, 0.8);
    this.audio.cast('red');
    this.audio.explosion();
    this.cam.addShake(1.0);
    this.ui.flash('big');

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dx = enemy.position.x - this.player.position.x;
      const dz = enemy.position.z - this.player.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 15 || dist < 0.001) continue;
      const dot = (dx / dist) * this.forward.x + (dz / dist) * this.forward.z;
      if (dot < 0.35) continue;
      const dir = new THREE.Vector3(dx, 0, dz).normalize();
      const damage = enemy.isDummy ? 55 : 48;
      enemy.takeDamage(damage, this.player.position, 0, true);
      enemy.applyKnockback(dir, 30);
      this.fx.burst(enemy.focusPoint.clone(), 0xff5a5a, 16, { speed: 7, size: 0.09, life: 0.5 });
    }
    this.ui.toast('RED — REPULSION');
  }

  private activatePurple(): void {
    this.cam.forward(this.forward);
    const start = this.player.focusPoint.clone().addScaledVector(this.forward, 1.6);

    const group = new THREE.Group();
    group.position.copy(start);

    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.52, 2),
      new THREE.MeshBasicMaterial({ color: 0xb066ff, toneMapped: false }),
    );
    core.add(new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.75, 2),
      new THREE.MeshBasicMaterial({
        color: 0x7a2cff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    ));
    group.add(core);

    const orbitA = new THREE.Mesh(
      new THREE.SphereGeometry(0.3, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x3f8fff, toneMapped: false }),
    );
    const orbitB = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0xff4a52, toneMapped: false }),
    );
    group.add(orbitA, orbitB);

    const light = this.acquireLight(0xa154ff, 30, 18);
    if (light) light.position.copy(start);
    this.scene.add(group);

    this.projectiles.push({
      group,
      core,
      orbitA,
      orbitB,
      velocity: this.forward.clone().multiplyScalar(27),
      time: 0,
      trailTimer: 0,
    });

    this.player.rig.cast('CastUltimate');
    this.audio.cast('purple');
    this.cam.addShake(0.4);
    this.ui.flash('hit');
    this.ui.toast('HOLLOW PURPLE');
  }

  private explodePurple(pos: THREE.Vector3): void {
    this.fx.explosion(pos, 0xa154ff, 8, 90);
    this.fx.burst(pos, 0xffffff, 30, { speed: 16, size: 0.13, life: 0.7 });
    this.audio.explosion();
    this.cam.addShake(1.3);
    this.ui.flash('big');

    for (const enemy of this.enemies) {
      if (!enemy.alive) continue;
      const dist = enemy.position.distanceTo(pos);
      if (dist > 9) continue;
      const falloff = 1 - dist / 11;
      enemy.takeDamage(Math.round(95 * falloff), pos, 20, true);
      const dir = new THREE.Vector3().subVectors(enemy.position, pos).setY(0);
      if (dir.lengthSq() > 0.001) enemy.applyKnockback(dir.normalize(), 22 * falloff);
    }
  }

  private activateDomain(): void {
    const center = this.player.position.clone();
    center.y = 0;
    const radius = 15;

    const group = new THREE.Group();
    group.position.copy(center);

    // The shell is seen from the inside during play, so it needs a strong base
    // term; the fresnel-only sphere would be almost invisible.
    const shell = energySphere(0x8f4cff, radius, 2);
    (shell.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 2.0;
    group.add(shell);

    const inner = energySphere(0x5a1eaa, radius * 0.82, 1);
    (inner.material as THREE.ShaderMaterial).uniforms.uOpacity.value = 1.1;
    group.add(inner);

    const wire = new THREE.Mesh(
      new THREE.IcosahedronGeometry(radius * 0.97, 1),
      new THREE.MeshBasicMaterial({
        color: 0xd7b8ff,
        wireframe: true,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    group.add(wire);

    const wall = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius, 16, 64, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x9a4cff,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    wall.position.y = 8;
    group.add(wall);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(radius - 0.9, radius + 0.3, 96),
      new THREE.MeshBasicMaterial({
        color: 0xe0c8ff,
        transparent: true,
        opacity: 1,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);

    const glowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 64),
      new THREE.MeshBasicMaterial({
        color: 0x5a1eaa,
        transparent: true,
        opacity: 0.16,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    glowDisc.rotation.x = -Math.PI / 2;
    glowDisc.position.y = 0.05;
    group.add(glowDisc);

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const gate = cloneCachedGLB(MODEL_PATHS.props.domainGate, { castShadow: true, receiveShadow: false });
      if (gate) {
        gate.position.set(Math.cos(a) * (radius - 0.5), 0, Math.sin(a) * (radius - 0.5));
        gate.rotation.y = -a + Math.PI / 2;
        group.add(gate);
      }
    }

    const light = this.acquireLight(0x9a4cff, 45, 34);
    if (light) {
      light.position.copy(center);
      light.position.y = 3;
    }

    for (let i = 0; i < 26; i++) {
      const p = new THREE.Vector3(rand(-radius, radius), rand(0.3, 7), rand(-radius, radius));
      if (p.length() > radius - 1) p.setLength(radius - 2);
      const mote = new THREE.Mesh(
        new THREE.OctahedronGeometry(rand(0.06, 0.16), 0),
        new THREE.MeshBasicMaterial({ color: 0xd7b8ff, toneMapped: false }),
      );
      mote.position.copy(p).setY(rand(0.4, 7));
      mote.userData.spin = rand(0.5, 2);
      mote.userData.baseY = mote.position.y;
      group.add(mote);
    }

    this.scene.add(group);
    this.domain = {
      group,
      shell,
      inner,
      ring,
      position: center,
      time: 0,
      duration: 7,
      tick: 0,
    };

    this.player.rig.cast('CastDomain');
    this.audio.cast('domain');
    this.cam.addShake(1.1);
    this.ui.flash('big');
    this.ui.setDomain(true);
    this.ui.toast('DOMAIN EXPANSION — SPACE UNBOUND');
    this.fx.burst(this.player.focusPoint, 0xb066ff, 40, { speed: 8, size: 0.1, life: 1.2, gravity: -2 });
  }

  private endDomain(): void {
    if (!this.domain) return;
    this.scene.remove(this.domain.group);
    this.disposeGroup(this.domain.group);
    this.domain = null;
    this.ui.setDomain(false);
    this.fx.shockwave(this.player.position, 0xb066ff, 12, 0.7);
  }

  /** Blink 9 m in the input direction, leaving a pulling rift behind. */
  private activateFold(): void {
    const dir = this.player.moveDirection(this.tmp);
    if (dir.lengthSq() < 0.01) dir.copy(this.forward).setY(0);
    dir.normalize();

    const origin = this.player.position.clone();
    const dest = origin.clone().addScaledVector(dir, 9);
    dest.y = 0;
    // Respect the arena bounds used by the player's own hard clamp.
    const d = Math.hypot(dest.x, dest.z);
    if (d > 32) {
      dest.x = (dest.x / d) * 32;
      dest.z = (dest.z / d) * 32;
    }

    this.fx.rift(origin.clone().setY(origin.y + 1.1), Math.atan2(dir.x, dir.z));
    this.player.teleport(dest, 0.25);
    this.fx.shockwave(dest, 0xd8fbff, 2.6, 0.35);
    this.fx.burst(dest.clone().setY(1), 0xffffff, 10, { speed: 3, size: 0.05, life: 0.3, gravity: 0 });
    this.rift = { position: origin, time: 0, duration: 0.6 };

    this.audio.cast('fold');
    this.cam.addShake(0.18);
    this.ui.toast('SPACE FOLD');
  }

  /** Stasis field ahead: enemies inside are held and take extra damage. */
  private activateMassLock(): void {
    this.cam.forward(this.forward);
    const pos = this.player.position.clone().addScaledVector(this.forward, 7);
    pos.y = 0.4;
    if (this.massLock?.cage) {
      this.scene.remove(this.massLock.cage);
      this.disposeGroup(this.massLock.cage);
    }
    const cage = cloneCachedGLB(MODEL_PATHS.props.stasisCage, { castShadow: false, receiveShadow: false });
    if (cage) {
      cage.position.set(pos.x, 0, pos.z);
      this.scene.add(cage);
    }
    this.massLock = { position: pos, time: 0, duration: 2.5, radius: 7, cage };

    this.fx.lattice(pos, 3.5);
    this.fx.shockwave(pos, 0xc8b8ff, 7, 0.5);
    this.player.rig.cast('Cast');
    this.audio.cast('lock');
    this.cam.addShake(0.25);
    this.ui.toast('MASS LOCK');
  }

  /** Channeled heal over time; interrupted by a heavy hit. */
  private activateRct(): void {
    if (this.heal) return;
    this.heal = { time: 0, duration: 3, healed: 0 };
    this.player.startChannel();
    this.player.rig.cast('Cast');
    this.audio.cast('rct');
    this.fx.healAura(this.player.position);
    this.ui.toast('REVERSE CURSED TECHNIQUE');
  }

  private cancelHeal(interrupted: boolean): void {
    if (!this.heal) return;
    this.heal = null;
    this.player.endChannel();
    if (interrupted) this.ui.toast('RCT INTERRUPTED');
  }

  private activateShard(): void {
    const group = new THREE.Group();
    const mesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      new THREE.MeshBasicMaterial({ color: 0x6affd8, toneMapped: false }),
    );
    group.add(mesh);
    const orbit = new THREE.Mesh(
      new THREE.TorusGeometry(1.5, 0.008, 4, 48),
      new THREE.MeshBasicMaterial({
        color: 0x6affd8,
        transparent: true,
        opacity: 0.2,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    orbit.rotation.x = -Math.PI / 2;
    group.add(orbit);
    this.scene.add(group);
    this.shard = { mesh: group, orbit, time: 0, duration: 6, fireTimer: 0 };
  }

  private endShard(): void {
    if (!this.shard) return;
    this.scene.remove(this.shard.mesh);
    this.disposeGroup(this.shard.mesh);
    this.shard = null;
  }

  update(dt: number): void {
    for (const id of Object.keys(this.cooldowns) as AbilityId[]) {
      this.cooldowns[id] = Math.max(0, this.cooldowns[id] - dt);
    }

    // Infinity barrier follows the player.
    if (this.infinity) {
      const inf = this.infinity;
      inf.time += dt;
      inf.mesh.position.copy(this.player.focusPoint);
      const mat = inf.mesh.material as THREE.ShaderMaterial;
      mat.uniforms.uTime.value += dt;
      mat.uniforms.uOpacity.value = 0.85 + Math.sin(inf.time * 8) * 0.15;
      inf.mesh.rotation.y += dt * 0.6;

      this.player.energy = Math.max(0, this.player.energy - 6 * dt);
      if (Math.random() < 0.6) {
        this.fx.spawn(
          inf.mesh.position.clone().add(new THREE.Vector3(rand(-1.6, 1.6), rand(-1.6, 1.6), rand(-1.6, 1.6))),
          0x8fd4ff,
          { speed: 0.4, size: 0.04, life: 0.35, gravity: 0 },
        );
      }

      if (inf.time >= inf.duration || this.player.energy <= 0) this.deactivateInfinity();
    }

    // Blue vortexes.
    for (let i = this.vortexes.length - 1; i >= 0; i--) {
      const v = this.vortexes[i];
      v.time += dt;
      const mat = v.core.material as THREE.ShaderMaterial;
      mat.uniforms.uTime.value += dt;
      v.ringA.rotation.z += dt * 2.2;
      v.ringB.rotation.y += dt * 1.5;
      v.ringB.rotation.z -= dt * 0.9;
      const pulse = 1 + Math.sin(v.time * 7) * 0.06;
      v.core.scale.setScalar(pulse);
      if (v.light.parent) v.light.intensity = 22 + Math.sin(v.time * 9) * 8;

      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        const dist = enemy.position.distanceTo(v.position);
        if (dist > 12) continue;
        enemy.applyPull(v.position, 8 * (1 - dist / 14), dt);
      }

      v.damageTimer -= dt;
      if (v.damageTimer <= 0) {
        v.damageTimer = 0.45;
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          if (enemy.position.distanceTo(v.position) < 4.5) {
            enemy.takeDamage(5, v.position, 0, false);
          }
        }
      }

      // Swirling inward particles.
      for (let n = 0; n < 3; n++) {
        const a = rand(0, Math.PI * 2);
        const r = rand(3.5, 7);
        const p = this.tmp.set(v.position.x + Math.cos(a) * r, v.position.y + rand(-2, 2), v.position.z + Math.sin(a) * r);
        this.fx.spawn(p, 0x5aa8ff, { speed: 0.6, size: 0.06, life: 0.5, gravity: -1 });
      }

      if (v.time >= v.duration) {
        this.scene.remove(v.group);
        this.disposeGroup(v.group);
        this.releaseLight(v.light.parent ? v.light : null);
        this.fx.burst(v.position, 0x4aa8ff, 20, { speed: 5, size: 0.08, life: 0.6 });
        this.vortexes.splice(i, 1);
      }
    }

    // Hollow Purple projectile.
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.time += dt;
      p.group.position.addScaledVector(p.velocity, dt);
      p.core.rotation.y += dt * 8;
      p.core.rotation.x += dt * 5;
      p.orbitA.position.set(Math.cos(p.time * 18) * 1.1, Math.sin(p.time * 18) * 0.7, 0);
      p.orbitB.position.set(Math.cos(p.time * 18 + Math.PI) * 1.1, Math.sin(p.time * 18 + Math.PI) * 0.7, 0);

      p.trailTimer -= dt;
      if (p.trailTimer <= 0) {
        p.trailTimer = 0.02;
        this.fx.spawn(p.group.position.clone(), 0xa154ff, { speed: 1.2, size: 0.16, life: 0.5, gravity: 0 });
        this.fx.spawn(p.group.position.clone(), 0x6a9fff, { speed: 1, size: 0.1, life: 0.35, gravity: 0 });
      }

      let hit = false;
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (enemy.focusPoint.distanceTo(p.group.position) < 1.9) {
          hit = true;
          break;
        }
      }
      const far = p.group.position.distanceTo(this.player.position) > 46;
      if (hit || far || p.time > 2.4) {
        this.explodePurple(p.group.position.clone());
        this.scene.remove(p.group);
        this.disposeGroup(p.group);
        this.projectiles.splice(i, 1);
      }
    }

    // Domain.
    if (this.domain) {
      const d = this.domain;
      d.time += dt;
      const mat = d.shell.material as THREE.ShaderMaterial;
      mat.uniforms.uTime.value += dt;
      (d.inner.material as THREE.ShaderMaterial).uniforms.uTime.value += dt * 0.6;
      d.ring.rotation.z += dt * 0.35;
      d.group.rotation.y += dt * 0.08;

      d.group.children.forEach((child) => {
        if (child.userData.spin) {
          child.rotation.y += dt * (child.userData.spin as number);
          child.rotation.x += dt * (child.userData.spin as number) * 0.6;
          child.position.y = (child.userData.baseY as number) + Math.sin(d.time * 1.6 + child.position.x) * 0.4;
        }
      });

      // Enemies inside take damage and are slowed.
      d.tick -= dt;
      if (d.tick <= 0) {
        d.tick = 0.5;
        for (const enemy of this.enemies) {
          if (!enemy.alive) continue;
          if (enemy.position.distanceTo(d.position) < 15) {
            enemy.applySlow(0.6);
            enemy.takeDamage(7, d.position, 0, false);
          }
        }
      }

      if (Math.random() < 0.5) {
        const a = rand(0, Math.PI * 2);
        const r = rand(2, 14);
        this.fx.spawn(
          this.tmp.set(d.position.x + Math.cos(a) * r, rand(0.2, 6), d.position.z + Math.sin(a) * r),
          0xb066ff,
          { speed: 0.3, size: 0.05, life: 1.1, gravity: -0.6 },
        );
      }

      if (d.time >= d.duration) this.endDomain();
    }

    // Space Fold's collapsing rift pulls nearby enemies briefly.
    if (this.rift) {
      this.rift.time += dt;
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        const dist = enemy.position.distanceTo(this.rift.position);
        if (dist < 4) enemy.applyPull(this.rift.position, 3 * (1 - dist / 4), dt);
      }
      if (this.rift.time >= this.rift.duration) this.rift = null;
    }

    // Mass Lock field.
    if (this.massLock) {
      this.massLock.time += dt;
      const m = this.massLock;
      const pulse = 1 + Math.sin(m.time * 10) * 0.05;
      if (m.cage) {
        m.cage.rotation.y += dt * 0.45;
        m.cage.scale.setScalar(pulse);
      }
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        if (enemy.position.distanceTo(m.position) < m.radius) {
          enemy.applyLock(Math.min(0.2, m.duration - m.time));
          if (Math.random() < 0.12) this.fx.lockPillar(enemy.position, 0xe8e0ff);
        }
      }
      if (Math.random() < 0.6) {
        const a = rand(0, Math.PI * 2);
        this.fx.spawn(
          this.tmp.set(m.position.x + Math.cos(a) * m.radius * 0.85, rand(0.3, 2.5), m.position.z + Math.sin(a) * m.radius * 0.85),
          0xc8b8ff,
          { speed: 0.2, size: 0.05 * pulse, life: 0.4, gravity: 0 },
        );
      }
      if (m.time >= m.duration) {
        if (m.cage) {
          this.scene.remove(m.cage);
          this.disposeGroup(m.cage);
        }
        this.fx.shatter(m.position, m.radius);
        this.audio.explosion();
        this.massLock = null;
      }
    }

    // Reverse Cursed Technique channel.
    if (this.player.pendingInterrupt) {
      this.player.pendingInterrupt = false;
      this.cancelHeal(true);
    }
    if (this.heal) {
      const h = this.heal;
      h.time += dt;
      const heal = Math.min(10 * dt, this.player.maxHp - this.player.hp);
      if (heal > 0) {
        this.player.hp += heal;
        h.healed += heal;
      }
      if (Math.random() < 0.5) {
        this.fx.spawn(
          this.player.position.clone().add(new THREE.Vector3(rand(-0.5, 0.5), rand(0.1, 2), rand(-0.5, 0.5))),
          0xffd36a,
          { speed: 0.2, size: 0.05, life: 0.7, gravity: -2.5, up: 0.8 },
        );
      }
      if (h.time >= h.duration) {
        this.audio.heal();
        this.fx.healAura(this.player.position);
        this.cancelHeal(false);
      }
    }

    if (this.shard) {
      this.updateShard(dt);
    }
  }

  private updateShard(dt: number): void {
    const s = this.shard;
    if (!s) return;
    s.time += dt;
    const a = s.time * 3;
    const target = this.tmp.set(
      this.player.position.x + Math.cos(a) * 1.5,
      this.player.position.y + 1.3 + Math.sin(s.time * 2) * 0.2,
      this.player.position.z + Math.sin(a) * 1.5,
    );
    s.mesh.position.copy(target);
    s.orbit.position.copy(this.player.position).setY(this.player.position.y + 0.05);
    s.orbit.rotation.z += dt * 0.6;

    s.fireTimer -= dt;
    if (s.fireTimer <= 0) {
      s.fireTimer = 0.7;
      let best: EnemyLike | null = null;
      let bestDist = 22;
      for (const enemy of this.enemies) {
        if (!enemy.alive) continue;
        const d = enemy.position.distanceTo(this.player.position);
        if (d < bestDist) {
          bestDist = d;
          best = enemy;
        }
      }
      if (best) {
        const from = s.mesh.position.clone();
        const to = best.focusPoint.clone();
        this.fx.bolt(from, to, 0x6affd8);
        best.takeDamage(8, this.player.position, 0, false);
        best.stagger(0.12);
        this.audio.hit(false, 'spear');
      }
    }

    if (s.time >= s.duration) this.endShard();
  }

  /** Exposed so the game can start the orbital shard from a pickup or debug. */
  summonShard(): void {
    if (!this.shard) this.activateShard();
  }

  private disposeGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of materials) m.dispose();
      }
    });
  }

  reset(): void {
    if (this.infinity) this.deactivateInfinity();
    for (const v of this.vortexes) {
      this.scene.remove(v.group);
      this.disposeGroup(v.group);
    }
    this.vortexes = [];
    for (const p of this.projectiles) {
      this.scene.remove(p.group);
      this.disposeGroup(p.group);
    }
    this.projectiles = [];
    if (this.domain) this.endDomain();
    if (this.massLock?.cage) {
      this.scene.remove(this.massLock.cage);
      this.disposeGroup(this.massLock.cage);
    }
    this.massLock = null;
    this.rift = null;
    if (this.heal) this.cancelHeal(false);
    this.endShard();
    for (const id of Object.keys(this.cooldowns) as AbilityId[]) this.cooldowns[id] = 0;
    this.ui.setDomain(false);
    this.ui.setCombo(0);
  }
}

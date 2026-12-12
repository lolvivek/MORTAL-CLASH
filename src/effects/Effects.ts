import * as THREE from 'three';
import { settings } from '../core/Settings';
import { rand } from '../utils/math';

interface Particle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vel: THREE.Vector3;
  life: number;
  max: number;
  gravity: number;
  drag: number;
  base: number;
  active: boolean;
}

interface FadingMesh {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  geoKey: string;
  life: number;
  max: number;
  grow: number;
  spin: number;
  ring: boolean;
}

export interface BurstOptions {
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  spread?: number;
  up?: number;
}

interface FadingOptions {
  life: number;
  grow: number;
  spin: number;
  ring?: boolean;
  opacity?: number;
  scale?: number;
}

/**
 * Pooled particle and energy effect system. Every mesh and material is created
 * once and reused forever: particles come from one free list, fading meshes
 * from a free list per geometry. Each mesh owns its material, so fading one
 * effect never dims another. The pool is capped by the graphics preset.
 */
export class Effects {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private freeParticles: Particle[] = [];
  private activeParticles = 0;
  private fading: FadingMesh[] = [];
  private freeFading = new Map<string, FadingMesh[]>();
  private limit = 420;
  private fadingLimit = 24;
  private particleGeo = new THREE.IcosahedronGeometry(1, 0);
  private shellGeo = new THREE.SphereGeometry(1, 18, 12);
  private ringGeo = new THREE.RingGeometry(0.82, 1, 48);
  private slashGeo = new THREE.RingGeometry(0.55, 1, 24, 1, -0.55, 2.1);
  private boxGeo = new THREE.BoxGeometry(1, 1, 1);
  private boltGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
  private torusGeo = new THREE.TorusGeometry(0.75, 0.06, 6, 32);
  private icoGeo = new THREE.IcosahedronGeometry(1, 1);
  private pillarGeo = new THREE.CylinderGeometry(0.42, 0.55, 2.6, 12, 1, true);
  private guardGeo = new THREE.RingGeometry(0.62, 1, 20, 1, Math.PI * 0.62, Math.PI * 0.76);

  constructor() {
    this.group.name = 'effects';
    this.setQuality();
    settings.onChange(() => this.setQuality());
  }

  setQuality(): void {
    this.limit = settings.preset.particles;
    this.fadingLimit = settings.preset.fadingMeshes;
    while (this.activeParticles > this.limit) {
      const p = this.particles.find((x) => x.active);
      if (!p) break;
      this.retire(p);
    }
  }

  private retire(p: Particle): void {
    p.active = false;
    p.mesh.visible = false;
    this.activeParticles--;
    this.freeParticles.push(p);
  }

  private makeMaterial(): THREE.MeshBasicMaterial {
    return new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
  }

  spawn(pos: THREE.Vector3, color: number, opts: BurstOptions = {}): void {
    if (this.activeParticles >= this.limit) return;
    const size = opts.size ?? 0.07;
    const life = opts.life ?? 0.6;
    let p = this.freeParticles.pop();
    if (!p) {
      const mat = this.makeMaterial();
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      p = {
        mesh,
        mat,
        vel: new THREE.Vector3(),
        life: 0,
        max: life,
        gravity: 0,
        drag: 0.8,
        base: size,
        active: false,
      };
      this.particles.push(p);
    }
    const spread = opts.spread ?? 1;
    const speed = opts.speed ?? 4;
    p.mat.color.setHex(color);
    p.mat.opacity = 1;
    p.mesh.position.copy(pos);
    p.mesh.position.x += rand(-0.15, 0.15) * spread;
    p.mesh.position.y += rand(-0.1, 0.2);
    p.mesh.position.z += rand(-0.15, 0.15) * spread;
    p.vel.set(rand(-1, 1) * speed, rand(-0.2, 1) * speed + (opts.up ?? 0), rand(-1, 1) * speed);
    p.mesh.scale.setScalar(size * rand(0.6, 1.4));
    p.base = size;
    p.life = life;
    p.max = life;
    p.gravity = opts.gravity ?? 6;
    p.drag = 1.4;
    p.active = true;
    p.mesh.visible = true;
    this.activeParticles++;
  }

  burst(pos: THREE.Vector3, color: number, count: number, opts: BurstOptions = {}): void {
    const n = Math.min(count, Math.max(0, this.limit - this.activeParticles));
    for (let i = 0; i < n; i++) this.spawn(pos, color, opts);
  }

  hitSpark(pos: THREE.Vector3, color = 0xffcf8a, big = false): void {
    this.burst(pos, color, big ? 22 : 10, { speed: big ? 7 : 4.5, size: big ? 0.09 : 0.055, life: 0.45 });
    this.burst(pos, 0xffffff, big ? 8 : 4, { speed: 8, size: 0.04, life: 0.25, gravity: 2 });
  }

  /** A fading additive mesh, reusing the oldest one when the cap is reached. */
  private addFading(
    geo: THREE.BufferGeometry,
    color: number,
    pos: THREE.Vector3,
    opts: FadingOptions,
  ): THREE.Mesh {
    const geoKey = geo.uuid;
    let f = this.freeFading.get(geoKey)?.pop();
    if (!f) {
      if (this.fading.length >= this.fadingLimit) {
        const oldest = this.fading.shift();
        if (oldest) {
          oldest.mesh.visible = false;
          let list = this.freeFading.get(oldest.geoKey);
          if (!list) {
            list = [];
            this.freeFading.set(oldest.geoKey, list);
          }
          list.push(oldest);
        }
      }
      const mat = this.makeMaterial();
      const mesh = new THREE.Mesh(geo, mat);
      this.group.add(mesh);
      f = { mesh, mat, geoKey, life: 0, max: 1, grow: 0, spin: 0, ring: false };
    }
    f.mat.color.setHex(color);
    f.mat.opacity = opts.opacity ?? 0.9;
    f.mesh.visible = true;
    f.mesh.position.copy(pos);
    f.mesh.rotation.set(0, 0, 0);
    f.mesh.scale.setScalar(opts.scale ?? 0.5);
    f.life = opts.life;
    f.max = opts.life;
    f.grow = opts.grow;
    f.spin = opts.spin;
    f.ring = opts.ring ?? false;
    this.fading.push(f);
    return f.mesh;
  }

  shockwave(pos: THREE.Vector3, color: number, radius = 4, life = 0.6): void {
    const p = new THREE.Vector3(pos.x, Math.max(0.08, pos.y - 0.85), pos.z);
    const mesh = this.addFading(this.ringGeo, color, p, { life, grow: radius, spin: 0, ring: true });
    mesh.rotation.x = -Math.PI / 2;
  }

  shell(pos: THREE.Vector3, color: number, radius = 2.5, life = 0.45): void {
    this.addFading(this.shellGeo, color, pos, { life, grow: radius, spin: 0, ring: false, opacity: 0.75, scale: 0.6 });
  }

  slash(pos: THREE.Vector3, yaw: number, color: number, range: number, heavy = false): void {
    const p = new THREE.Vector3(pos.x, pos.y + 1.25, pos.z);
    // Three copies at decreasing opacity read as a trailing arc.
    for (let i = 0; i < 3; i++) {
      const mesh = this.addFading(this.slashGeo, color, p, {
        life: 0.22 + i * 0.04,
        grow: 0,
        spin: heavy ? 3 : 1.4,
        opacity: [0.85, 0.5, 0.25][i],
        scale: range * (heavy ? 1.05 : 0.8) * (1 - i * 0.12),
      });
      mesh.rotation.set(heavy ? rand(-0.3, 0.3) : 0, yaw - i * 0.25, heavy ? -1.4 : -0.35);
    }
  }

  explosion(pos: THREE.Vector3, color: number, radius: number, count = 40): void {
    this.shell(pos, color, radius, 0.5);
    this.burst(pos, color, count, { speed: radius * 2.2, size: 0.12, life: 0.8, gravity: 4, up: 1.5 });
    this.burst(pos, 0xffffff, Math.floor(count / 3), { speed: radius * 1.6, size: 0.07, life: 0.5, gravity: 2 });
    this.shockwave(pos, color, radius * 1.6, 0.55);
    if (settings.value.quality !== 'low') this.shockwave(pos, 0xffffff, radius * 1.1, 0.4);
  }

  /** Vertical lens rift that snaps shut: the origin of a blink. */
  rift(pos: THREE.Vector3, yaw: number, color = 0xd8fbff): void {
    const mesh = this.addFading(this.torusGeo, color, pos, {
      life: 0.22, grow: 0, spin: 4, ring: false, opacity: 0.95, scale: 1,
    });
    mesh.rotation.set(0, yaw, Math.PI / 2);
    mesh.scale.set(0.35, 1.3, 1);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      this.spawn(
        pos.clone().add(new THREE.Vector3(Math.cos(a) * 1.1, rand(-0.8, 1.2), Math.sin(a) * 1.1)),
        color,
        { speed: 0.2, size: 0.05, life: 0.28, gravity: 0 },
      );
    }
  }

  /** Expanding icosahedron lattice for a stasis field. */
  lattice(pos: THREE.Vector3, radius: number, color = 0xc8b8ff): void {
    const mesh = this.addFading(this.icoGeo, color, pos, {
      life: 0.16, grow: radius - 0.8, spin: 1, ring: false, opacity: 0.5, scale: 0.8,
    });
    mesh.rotation.set(rand(0, 1), rand(0, 1), 0);
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2);
      this.spawn(
        pos.clone().add(new THREE.Vector3(Math.cos(a) * radius, rand(0.2, 2.5), Math.sin(a) * radius)),
        color,
        { speed: 1.2, size: 0.06, life: 0.3, gravity: 0 },
      );
    }
  }

  /** Collapse of the stasis lattice, shattered outward. */
  shatter(pos: THREE.Vector3, radius: number, color = 0xc8b8ff): void {
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2);
      const p = pos.clone().add(new THREE.Vector3(Math.cos(a) * radius, rand(0.3, 2.4), Math.sin(a) * radius));
      this.spawn(p, color, { speed: 4.5, size: 0.07, life: 0.5, gravity: 2 });
    }
    this.shockwave(pos, color, radius * 0.6, 0.35);
  }

  /** Vertical column of light around a locked enemy's body. */
  lockPillar(pos: THREE.Vector3, color = 0xe8e0ff): void {
    const mesh = this.addFading(this.pillarGeo, color, pos.clone().setY(pos.y + 1.3), {
      life: 0.3, grow: 0, spin: 1.5, ring: false, opacity: 0.35, scale: 1,
    });
    mesh.rotation.y = rand(0, Math.PI);
  }

  /** Warm golden aura rising from the feet for a heal. */
  healAura(pos: THREE.Vector3, color = 0xffd36a): void {
    this.shockwave(pos, color, 2.4, 0.5);
    for (let i = 0; i < 26; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.25, 0.9);
      this.spawn(
        pos.clone().add(new THREE.Vector3(Math.cos(a) * r, rand(0, 0.4), Math.sin(a) * r)),
        i % 3 === 0 ? 0xffffff : color,
        { speed: 0.25, size: rand(0.04, 0.08), life: rand(0.6, 1.1), gravity: -3.2, up: 1.2 },
      );
    }
  }

  /** Stretched speed lines trailing a dodge dash. */
  speedLines(pos: THREE.Vector3, dir: THREE.Vector3, color = 0xbfe6ff): void {
    const yaw = Math.atan2(dir.x, dir.z);
    for (let i = 0; i < 3; i++) {
      const p = pos.clone().add(new THREE.Vector3(rand(-0.4, 0.4), rand(0.4, 1.6), rand(-0.4, 0.4)));
      const mesh = this.addFading(this.boxGeo, color, p, {
        life: 0.2 + i * 0.03, grow: 0, spin: 0, opacity: 0.5 - i * 0.12, scale: 1,
      });
      mesh.scale.set(0.02, 0.02, 1.1 - i * 0.2);
      mesh.rotation.y = yaw;
    }
  }

  /** Curved guard arc that flashes in front of the player. */
  guardArc(pos: THREE.Vector3, yaw: number, color = 0x9fbfff): void {
    const p = new THREE.Vector3(pos.x, pos.y + 1.15, pos.z);
    const mesh = this.addFading(this.guardGeo, color, p, {
      life: 0.3, grow: 0, spin: 0, opacity: 0.8, scale: 1.1,
    });
    mesh.rotation.set(0, yaw, 0);
  }

  /** White radial ring and shards for a perfect parry. */
  parryRing(pos: THREE.Vector3, color = 0xffffff): void {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    const mesh = this.addFading(this.ringGeo, color, p, {
      life: 0.32, grow: 3, spin: 0, ring: true, opacity: 1, scale: 0.5,
    });
    mesh.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.spawn(p.clone().add(new THREE.Vector3(Math.cos(a) * 0.7, rand(-0.2, 0.6), Math.sin(a) * 0.7)), color, {
        speed: 3.5, size: 0.05, life: 0.35, gravity: 0,
      });
    }
  }

  /** Elongated bolt from one point to another (orbital shard shots). */
  bolt(from: THREE.Vector3, to: THREE.Vector3, color = 0x6affd8): void {
    const mid = from.clone().add(to).multiplyScalar(0.5);
    const len = from.distanceTo(to);
    const mesh = this.addFading(this.boltGeo, color, mid, {
      life: 0.15, grow: 0, spin: 0, opacity: 0.9, scale: 1,
    });
    mesh.scale.set(0.05, len, 0.05);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    this.burst(to, color, 6, { speed: 3, size: 0.05, life: 0.25, gravity: 0 });
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        this.retire(p);
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.vel.multiplyScalar(Math.max(0, 1 - p.drag * dt));
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03;
        p.vel.y *= -0.35;
        p.vel.x *= 0.7;
        p.vel.z *= 0.7;
      }
      const k = p.life / p.max;
      p.mesh.scale.setScalar(Math.max(0.001, p.base * (0.4 + k * 0.9)));
      p.mat.opacity = Math.min(1, k * 1.6);
    }

    for (let i = this.fading.length - 1; i >= 0; i--) {
      const f = this.fading[i];
      f.life -= dt;
      if (f.life <= 0) {
        f.mesh.visible = false;
        this.fading.splice(i, 1);
        let list = this.freeFading.get(f.geoKey);
        if (!list) {
          list = [];
          this.freeFading.set(f.geoKey, list);
        }
        list.push(f);
        continue;
      }
      const k = 1 - f.life / f.max;
      if (f.ring) {
        f.mesh.scale.setScalar(0.5 + f.grow * Math.sqrt(k));
        f.mesh.rotation.z += dt * 0.3;
      } else if (f.grow > 0) {
        f.mesh.scale.setScalar(0.6 + f.grow * Math.pow(k, 0.55));
      }
      if (f.spin) f.mesh.rotation.z += dt * f.spin;
      f.mat.opacity = Math.max(0, 1 - k) * 0.9;
    }
  }
}

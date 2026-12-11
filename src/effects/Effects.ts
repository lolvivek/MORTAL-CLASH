import * as THREE from 'three';
import { settings } from '../core/Settings';
import { rand } from '../utils/math';

interface Particle {
  mesh: THREE.Mesh;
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
  life: number;
  max: number;
  grow: number;
  spin: number;
}

export interface BurstOptions {
  speed?: number;
  size?: number;
  life?: number;
  gravity?: number;
  spread?: number;
  up?: number;
}

/**
 * Pooled particle and energy effect system. All meshes are reused; the pool is
 * capped by the graphics preset so phones do not drown in overdraw.
 */
export class Effects {
  readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private rings: FadingMesh[] = [];
  private shells: FadingMesh[] = [];
  private slashes: FadingMesh[] = [];
  private limit = 420;
  private particleGeo = new THREE.IcosahedronGeometry(1, 0);
  private shellGeo = new THREE.SphereGeometry(1, 18, 12);
  private ringGeo = new THREE.RingGeometry(0.82, 1, 48);
  private slashGeo = new THREE.RingGeometry(0.55, 1, 24, 1, -0.55, 2.1);
  private tmp = new THREE.Vector3();

  constructor() {
    this.group.name = 'effects';
    this.setQuality();
    settings.onChange(() => this.setQuality());
  }

  setQuality(): void {
    this.limit = settings.preset.particles;
    if (this.particles.length > this.limit) {
      for (let i = this.limit; i < this.particles.length; i++) {
        this.particles[i].mesh.visible = false;
        this.particles[i].active = false;
      }
    }
  }

  private activeCount(): number {
    let n = 0;
    for (const p of this.particles) if (p.active) n++;
    return n;
  }

  spawn(pos: THREE.Vector3, color: number, opts: BurstOptions = {}): void {
    if (this.activeCount() >= this.limit) return;
    const size = opts.size ?? 0.07;
    const life = opts.life ?? 0.6;
    let p = this.particles.find((x) => !x.active);
    if (!p) {
      const mat = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 1,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.frustumCulled = false;
      this.group.add(mesh);
      p = {
        mesh,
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
    (p.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    (p.mesh.material as THREE.MeshBasicMaterial).opacity = 1;
  }

  burst(pos: THREE.Vector3, color: number, count: number, opts: BurstOptions = {}): void {
    const n = Math.min(count, Math.max(0, this.limit - this.activeCount()));
    for (let i = 0; i < n; i++) this.spawn(pos, color, opts);
  }

  hitSpark(pos: THREE.Vector3, color = 0xffcf8a, big = false): void {
    this.burst(pos, color, big ? 22 : 10, { speed: big ? 7 : 4.5, size: big ? 0.09 : 0.055, life: 0.45 });
    this.burst(pos, 0xffffff, big ? 8 : 4, { speed: 8, size: 0.04, life: 0.25, gravity: 2 });
  }

  shockwave(pos: THREE.Vector3, color: number, radius = 4, life = 0.6): void {
    const mesh = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(pos.x, Math.max(0.08, pos.y - 0.85), pos.z);
    mesh.scale.setScalar(0.4);
    this.group.add(mesh);
    this.rings.push({ mesh, life, max: life, grow: radius, spin: 0 });
  }

  shell(pos: THREE.Vector3, color: number, radius = 2.5, life = 0.45): void {
    const mesh = new THREE.Mesh(
      this.shellGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    mesh.position.copy(pos);
    mesh.scale.setScalar(0.6);
    this.group.add(mesh);
    this.shells.push({ mesh, life, max: life, grow: radius, spin: 0 });
  }

  slash(pos: THREE.Vector3, yaw: number, color: number, range: number, heavy = false): void {
    const mesh = new THREE.Mesh(
      this.slashGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    mesh.position.set(pos.x, pos.y + 1.25, pos.z);
    mesh.rotation.set(heavy ? rand(-0.3, 0.3) : 0, yaw, heavy ? -1.4 : -0.35);
    mesh.scale.setScalar(range * (heavy ? 1.05 : 0.8));
    this.group.add(mesh);
    this.slashes.push({ mesh, life: 0.22, max: 0.22, grow: 0, spin: heavy ? 3 : 1.4 });
  }

  explosion(pos: THREE.Vector3, color: number, radius: number, count = 40): void {
    this.shell(pos, color, radius, 0.5);
    this.burst(pos, color, count, { speed: radius * 2.2, size: 0.12, life: 0.8, gravity: 4, up: 1.5 });
    this.burst(pos, 0xffffff, Math.floor(count / 3), { speed: radius * 1.6, size: 0.07, life: 0.5, gravity: 2 });
    this.shockwave(pos, color, radius * 1.6, 0.55);
    this.shockwave(pos, 0xffffff, radius * 1.1, 0.4);
  }

  update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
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
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 1.6);
    }

    const updateFading = (list: FadingMesh[], isRing: boolean): void => {
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        f.life -= dt;
        if (f.life <= 0) {
          this.group.remove(f.mesh);
          (f.mesh.material as THREE.Material).dispose();
          list.splice(i, 1);
          continue;
        }
        const k = 1 - f.life / f.max;
        if (isRing) {
          f.mesh.scale.setScalar(0.5 + f.grow * Math.sqrt(k));
          f.mesh.rotation.z += dt * 0.3;
        } else if (f.grow > 0) {
          f.mesh.scale.setScalar(0.6 + f.grow * Math.pow(k, 0.55));
        }
        if (f.spin) f.mesh.rotation.z += dt * f.spin;
        (f.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - k) * 0.9;
      }
    };
    updateFading(this.rings, true);
    updateFading(this.shells, false);
    updateFading(this.slashes, false);
  }
}

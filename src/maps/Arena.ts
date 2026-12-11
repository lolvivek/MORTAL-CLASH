import * as THREE from 'three';
import type { Physics, StaticCollider } from '../physics/Physics';
import { mulberry32 } from '../utils/math';

export interface Brazier {
  position: THREE.Vector3;
  light: THREE.PointLight;
  flame: THREE.Mesh;
}

/** One hand-built fantasy arena: temple, broken walls, rocks, trees, braziers. */
export class Arena {
  readonly group = new THREE.Group();
  readonly colliders: StaticCollider[] = [];
  readonly occluders: THREE.Object3D[] = [];
  readonly spawnPoints: THREE.Vector3[] = [];
  readonly dummyPoints: THREE.Vector3[] = [];
  readonly shrinePosition = new THREE.Vector3(0, 0, 21);
  readonly centre = new THREE.Vector3(0, 0, 0);
  readonly radius = 30;
  readonly braziers: Brazier[] = [];
  readonly crystal = new THREE.Group();

  private rng = mulberry32(20261211);
  private stone: THREE.MeshStandardMaterial;
  private stoneDark: THREE.MeshStandardMaterial;
  private stoneLight: THREE.MeshStandardMaterial;
  private wood: THREE.MeshStandardMaterial;
  private foliage: THREE.MeshStandardMaterial;
  private gold: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'arena';
    this.stone = this.mat(0x6b6478, 0.92, 0.02);
    this.stoneDark = this.mat(0x4a4457, 0.95, 0.02);
    this.stoneLight = this.mat(0x8d85a0, 0.88, 0.03);
    this.wood = this.mat(0x4c3320, 0.95, 0.0);
    this.foliage = this.mat(0x2e5238, 0.95, 0.0);
    this.gold = new THREE.MeshStandardMaterial({
      color: 0xd9b26a,
      emissive: 0x8a5f20,
      emissiveIntensity: 0.5,
      metalness: 0.8,
      roughness: 0.35,
      flatShading: true,
    });

    this.buildGround();
    this.buildCentre();
    this.buildWalls();
    this.buildTemple();
    this.buildRuins();
    this.buildNature();
    this.buildBraziers();
    this.buildShrine();

    this.spawnPoints.push(
      new THREE.Vector3(-14, 0, 14),
      new THREE.Vector3(14, 0, 14),
      new THREE.Vector3(-18, 0, -10),
      new THREE.Vector3(18, 0, -10),
      new THREE.Vector3(0, 0, -16),
    );
    this.dummyPoints.push(new THREE.Vector3(5.5, 0, 5), new THREE.Vector3(-5.5, 0, 5));
  }

  private mat(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({ color, roughness, metalness, flatShading: true });
  }

  private addMesh(mesh: THREE.Mesh, cast = true): THREE.Mesh {
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private box(
    w: number, h: number, d: number,
    x: number, y: number, z: number,
    material: THREE.Material,
    rotationY = 0,
    collide = true,
  ): THREE.Mesh {
    const mesh = this.addMesh(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material));
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotationY;
    if (collide) {
      this.colliders.push({ kind: 'box', position: [x, y, z], size: [w, h, d], rotationY });
    }
    this.occluders.push(mesh);
    return mesh;
  }

  private buildGround(): void {
    const outer = new THREE.Mesh(
      new THREE.CircleGeometry(80, 64),
      new THREE.MeshStandardMaterial({ color: 0x2c3a30, roughness: 1, metalness: 0, flatShading: true }),
    );
    outer.rotation.x = -Math.PI / 2;
    outer.position.y = -0.06;
    outer.receiveShadow = true;
    this.group.add(outer);

    const floor = new THREE.Mesh(
      new THREE.CircleGeometry(this.radius, 72),
      new THREE.MeshStandardMaterial({ color: 0x4b4657, roughness: 0.94, metalness: 0.04, flatShading: true }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.group.add(floor);

    this.colliders.push({ kind: 'box', position: [0, -0.55, 0], size: [80, 1, 80] });

    for (const r of [10, 20, 28.4]) {
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(r - 0.12, r + 0.12, 72),
        new THREE.MeshStandardMaterial({
          color: 0x8a7b5e,
          emissive: 0x5a4320,
          emissiveIntensity: 0.35,
          roughness: 0.8,
          side: THREE.DoubleSide,
        }),
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.012;
      this.group.add(ring);
    }

    // Cracked slabs for visual interest.
    for (let i = 0; i < 26; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 11 + this.rng() * 17;
      const size = 1.2 + this.rng() * 2.4;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(size, 0.06, size * (0.5 + this.rng())),
        this.rng() > 0.5 ? this.stoneDark : this.stone,
      );
      slab.position.set(Math.cos(a) * r, 0.015, Math.sin(a) * r);
      slab.rotation.y = this.rng() * Math.PI;
      slab.receiveShadow = true;
      this.group.add(slab);
    }
  }

  private buildCentre(): void {
    const dais = new THREE.Mesh(new THREE.CylinderGeometry(6.4, 6.8, 0.22, 32), this.stoneLight);
    dais.position.y = 0.05;
    dais.receiveShadow = true;
    dais.castShadow = false;
    this.group.add(dais);
    this.occluders.push(dais);

    // Rune circle drawn with thin boxes.
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      const rune = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.02, 0.14), this.gold);
      rune.position.set(Math.cos(angle) * 4.6, 0.17, Math.sin(angle) * 4.6);
      rune.rotation.y = -angle;
      this.group.add(rune);
    }

    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(4.9, 5.05, 48),
      new THREE.MeshBasicMaterial({ color: 0x9c7a3c, transparent: true, opacity: 0.55, side: THREE.DoubleSide }),
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.176;
    this.group.add(innerRing);
  }

  private buildWalls(): void {
    const segments = 30;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      if (i % 11 === 3 || i === 21) continue; // ruined gaps
      const height = 2.6 + this.rng() * 2.4;
      const w = 5.4;
      const x = Math.cos(a) * 31.4;
      const z = Math.sin(a) * 31.4;
      const rotY = -a;
      const wall = this.box(w, height, 1.1, x, height / 2, z, i % 3 === 0 ? this.stoneDark : this.stone, rotY);
      wall.receiveShadow = true;

      if (height > 3.6 && this.rng() > 0.3) {
        const merlon = this.box(1.1, 0.7, 1.2, 0, 0, 0, this.stoneLight, 0, false);
        merlon.position.set(
          x + Math.cos(a + 0.5) * 1.4,
          height + 0.35,
          z + Math.sin(a + 0.5) * 1.4,
        );
        merlon.rotation.y = rotY;
      }
    }

    // Buttresses that break the smooth circle silhouette.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      const x = Math.cos(a) * 30;
      const z = Math.sin(a) * 30;
      const buttress = this.box(1.2, 1.1, 3.4, x, 0.55, z, this.stoneDark, -a + Math.PI / 2);
      buttress.scale.y = 0.8;
    }
  }

  private buildTemple(): void {
    const z = -24;

    // Steps.
    this.box(17, 0.34, 7.2, 0, 0.17, z + 1, this.stoneLight);
    this.box(15, 0.34, 6.2, 0, 0.51, z + 0.4, this.stone);
    this.box(13, 0.34, 5.2, 0, 0.85, z - 0.2, this.stoneLight);

    const platform = this.box(12, 0.55, 6.6, 0, 1.27, z - 1, this.stoneDark);

    // Columns.
    for (const cx of [-4.4, -1.5, 1.5, 4.4]) {
      for (const cz of [z + 0.4, z - 2.6]) {
        const h = 5.2;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.46, h, 8), this.stoneLight);
        col.position.set(cx, 1.55 + h / 2, cz);
        col.castShadow = true;
        col.receiveShadow = true;
        this.group.add(col);
        this.occluders.push(col);
        this.colliders.push({ kind: 'box', position: [cx, 1.55 + h / 2, cz], size: [0.85, h, 0.85] });

        const cap = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.32, 1.05), this.stone);
        cap.position.set(cx, 1.55 + h + 0.1, cz);
        cap.castShadow = true;
        this.group.add(cap);
      }
    }

    // Roof and pediment.
    this.box(11.6, 0.6, 7.4, 0, 7.05, z - 1, this.stoneDark);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(7.6, 3.4, 4), this.stone);
    roof.position.set(0, 8.9, z - 1);
    roof.rotation.y = Math.PI / 4;
    roof.castShadow = true;
    this.group.add(roof);
    this.occluders.push(roof);

    // Golden trim and banners.
    this.box(12.2, 0.16, 7.8, 0, 7.4, z - 1, this.gold, 0, false);
    for (const sx of [-4.9, 4.9]) {
      const banner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.2, 3.1),
        new THREE.MeshStandardMaterial({
          color: 0x7e1f2c,
          roughness: 0.9,
          side: THREE.DoubleSide,
          flatShading: true,
        }),
      );
      banner.position.set(sx, 4.6, z + 1.3);
      this.group.add(banner);
      const trim = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.18), this.gold);
      trim.position.set(sx, 3.15, z + 1.31);
      this.group.add(trim);
    }

    // Altar glow.
    const altar = this.box(2.2, 0.9, 1.2, 0, 2.0, z - 2.2, this.stoneDark);
    altar.receiveShadow = true;
    const orb = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.34, 1),
      new THREE.MeshStandardMaterial({
        color: 0xc9a2ff,
        emissive: 0x7a3cff,
        emissiveIntensity: 2.2,
        roughness: 0.3,
      }),
    );
    orb.position.set(0, 2.8, z - 2.2);
    this.group.add(orb);
  }

  private buildRuins(): void {
    const spots = [
      { a: 0.9, len: 6, h: 2.6 },
      { a: 2.4, len: 5, h: 2.1 },
      { a: 3.7, len: 7, h: 3.1 },
      { a: 5.2, len: 4.5, h: 1.8 },
    ];
    for (const s of spots) {
      const x = Math.cos(s.a) * 22;
      const z = Math.sin(s.a) * 22;
      const wall = this.box(s.len, s.h, 0.8, x, s.h / 2, z, this.stoneDark, -s.a + Math.PI / 2);
      wall.receiveShadow = true;

      // Broken column beside each wall.
      const h = 1.6 + this.rng() * 1.8;
      const col = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.44, h, 7), this.stone);
      col.position.set(x + Math.cos(s.a) * 1.8, h / 2, z + Math.sin(s.a) * 1.8);
      col.castShadow = true;
      this.group.add(col);
      this.occluders.push(col);
      this.colliders.push({ kind: 'box', position: [col.position.x, h / 2, col.position.z], size: [0.9, h, 0.9] });
    }
  }

  private buildNature(): void {
    // Rocks.
    for (let i = 0; i < 16; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 15 + this.rng() * 13;
      const s = 0.6 + this.rng() * 1.6;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const rock = new THREE.Mesh(
        new THREE.IcosahedronGeometry(s, 0),
        this.rng() > 0.5 ? this.stoneDark : this.stone,
      );
      rock.position.set(x, s * 0.55, z);
      rock.rotation.set(this.rng() * 3, this.rng() * 3, this.rng() * 3);
      rock.scale.set(1, 0.75 + this.rng() * 0.4, 1);
      rock.castShadow = true;
      rock.receiveShadow = true;
      this.group.add(rock);
      this.occluders.push(rock);
      this.colliders.push({ kind: 'ball', position: [x, s * 0.5, z], radius: s * 0.72 });
    }

    // Trees.
    for (let i = 0; i < 12; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 24 + this.rng() * 6;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const h = 2.6 + this.rng() * 2.2;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, h, 6), this.wood);
      trunk.position.set(x, h / 2, z);
      trunk.castShadow = true;
      this.group.add(trunk);
      this.occluders.push(trunk);
      this.colliders.push({ kind: 'box', position: [x, h / 2, z], size: [0.5, h, 0.5] });

      for (let l = 0; l < 3; l++) {
        const cone = new THREE.Mesh(
          new THREE.ConeGeometry(1.7 - l * 0.35, 1.9, 6),
          this.foliage,
        );
        cone.position.set(x, h + 0.4 + l * 0.85, z);
        cone.rotation.y = this.rng() * Math.PI;
        cone.castShadow = true;
        this.group.add(cone);
        this.occluders.push(cone);
      }
    }

    // Dead thorn bushes near the walls.
    for (let i = 0; i < 14; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 27 + this.rng() * 2.6;
      const bush = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55 + this.rng() * 0.5, 0), this.foliage);
      bush.position.set(Math.cos(a) * r, 0.35, Math.sin(a) * r);
      bush.scale.y = 0.7;
      bush.castShadow = true;
      this.group.add(bush);
    }

    // Distant mountains silhouette.
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + this.rng() * 0.3;
      const r = 62 + this.rng() * 14;
      const h = 14 + this.rng() * 20;
      const peak = new THREE.Mesh(
        new THREE.ConeGeometry(9 + this.rng() * 8, h, 5),
        new THREE.MeshStandardMaterial({ color: 0x221c33, roughness: 1, flatShading: true }),
      );
      peak.position.set(Math.cos(a) * r, h / 2 - 4, Math.sin(a) * r);
      peak.rotation.y = this.rng() * Math.PI;
      this.group.add(peak);
    }
  }

  private buildBraziers(): void {
    const spots = [
      new THREE.Vector3(11, 0, 11),
      new THREE.Vector3(-11, 0, 11),
      new THREE.Vector3(11, 0, -11),
      new THREE.Vector3(-11, 0, -11),
    ];
    for (const p of spots) {
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.55, 1.25, 7), this.stoneDark);
      base.position.set(p.x, 0.62, p.z);
      base.castShadow = true;
      this.group.add(base);
      this.occluders.push(base);
      this.colliders.push({ kind: 'box', position: [p.x, 0.62, p.z], size: [1.1, 1.25, 1.1] });

      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.38, 0.32, 8), this.stone);
      bowl.position.set(p.x, 1.36, p.z);
      this.group.add(bowl);

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.3, 0.9, 6),
        new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      flame.position.set(p.x, 1.95, p.z);
      this.group.add(flame);

      const light = new THREE.PointLight(0xff9a4a, 22, 15, 2);
      light.position.set(p.x, 2.3, p.z);
      this.group.add(light);
      this.braziers.push({ position: p.clone(), light, flame });
    }
  }

  private buildShrine(): void {
    const p = this.shrinePosition;
    this.crystal.position.set(p.x, 0, p.z);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.85, 0.3, 12), this.stone);
    ring.position.y = 0.15;
    ring.receiveShadow = true;
    this.crystal.add(ring);
    this.colliders.push({ kind: 'box', position: [p.x, 0.15, p.z], size: [3.4, 0.3, 3.4] });

    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const prong = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.25, 4), this.gold);
      prong.position.set(Math.cos(a) * 1.15, 0.85, Math.sin(a) * 1.15);
      prong.rotation.z = Math.cos(a) * 0.25;
      prong.rotation.x = -Math.sin(a) * 0.25;
      this.crystal.add(prong);
    }

    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.42, 0),
      new THREE.MeshStandardMaterial({
        color: 0x8fd4ff,
        emissive: 0x2f7dff,
        emissiveIntensity: 2.4,
        metalness: 0.4,
        roughness: 0.2,
      }),
    );
    gem.position.y = 1.75;
    gem.name = 'shrine-gem';
    this.crystal.add(gem);

    const light = new THREE.PointLight(0x6fb8ff, 16, 12, 2);
    light.position.set(0, 1.9, 0);
    this.crystal.add(light);

    this.group.add(this.crystal);
    this.occluders.push(ring);
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this.group);
  }

  addCollidersTo(physics: Physics): void {
    for (const c of this.colliders) physics.addStatic(c);
  }

  update(dt: number, time: number): void {
    for (const b of this.braziers) {
      const flicker = 0.82 + Math.sin(time * 11 + b.position.x) * 0.1 + Math.sin(time * 23 + b.position.z) * 0.06;
      b.light.intensity = 22 * flicker;
      b.flame.scale.set(1, 0.9 + flicker * 0.25, 1);
      b.flame.rotation.y = time * 1.5;
    }
    const gem = this.crystal.getObjectByName('shrine-gem');
    if (gem) {
      gem.rotation.y = time * 0.9;
      gem.position.y = 1.75 + Math.sin(time * 1.6) * 0.12;
    }
    this.crystal.rotation.y = time * 0.15;
  }
}

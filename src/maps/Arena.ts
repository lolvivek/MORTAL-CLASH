import * as THREE from 'three';
import type { Physics, StaticCollider } from '../physics/Physics';
import { MODEL_PATHS, cloneCachedGLB, cloneGLBAsync } from '../rendering/AssetLoader';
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
  readonly menuPedestal = new THREE.Group();

  private shrineGem: THREE.Object3D | null = null;
  private shrineHalo: THREE.Object3D | null = null;
  private shrineBeacon: THREE.Group | null = null;
  private shrineInteractActive = false;
  private altarOrb: THREE.Object3D | null = null;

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
    this.buildMenuPedestal();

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

  private placeGLB(
    relPath: string,
    parent: THREE.Object3D,
    opts: {
      pos?: [number, number, number];
      rotY?: number;
      scale?: [number, number, number] | number;
      cast?: boolean;
      receive?: boolean;
      occluder?: boolean;
    } = {},
    onLoaded?: (model: THREE.Group) => void,
  ): THREE.Group {
    const holder = new THREE.Group();
    if (opts.pos) holder.position.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    if (opts.rotY !== undefined) holder.rotation.y = opts.rotY;
    if (opts.scale !== undefined) {
      if (typeof opts.scale === 'number') holder.scale.setScalar(opts.scale);
      else holder.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
    }
    parent.add(holder);

    const applyModel = (model: THREE.Group): void => {
      holder.add(model);
      if (opts.occluder) this.occluders.push(model);
      onLoaded?.(model);
    };

    const cached = cloneCachedGLB(relPath, {
      castShadow: opts.cast ?? true,
      receiveShadow: opts.receive ?? true,
    });
    if (cached) {
      applyModel(cached);
    } else {
      void cloneGLBAsync(relPath, {
        castShadow: opts.cast ?? true,
        receiveShadow: opts.receive ?? true,
      })
        .then(applyModel)
        .catch((err) => console.warn(`Arena GLB failed to load (${relPath})`, err));
    }
    return holder;
  }

  private buildWalls(): void {
    const segments = 30;
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      if (i % 11 === 3 || i === 21) continue; // ruined gaps
      const heightScale = (2.6 + this.rng() * 2.4) / 2.6;
      const w = 5.4;
      const x = Math.cos(a) * 31.4;
      const z = Math.sin(a) * 31.4;
      const rotY = -a;
      this.placeGLB(MODEL_PATHS.arena.ruinWall, this.group, {
        pos: [x, 0, z],
        rotY,
        scale: [1, heightScale, 1],
        occluder: true,
      });
      this.colliders.push({ kind: 'box', position: [x, (2.6 * heightScale) / 2, z], size: [w, 2.6 * heightScale, 1.1], rotationY: rotY });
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

    this.box(12, 0.55, 6.6, 0, 1.27, z - 1, this.stoneDark);

    // Sculpted 3D Fluted Columns.
    for (const cx of [-4.4, -1.5, 1.5, 4.4]) {
      for (const cz of [z + 0.4, z - 2.6]) {
        const h = 5.2;
        this.placeGLB(MODEL_PATHS.arena.templeColumn, this.group, {
          pos: [cx, 1.55, cz],
          occluder: true,
        });
        this.colliders.push({ kind: 'box', position: [cx, 1.55 + h / 2, cz], size: [0.92, h, 0.92] });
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

    // Golden trim and sculpted 3D hanging banners (replacing flat PlaneGeometry).
    this.box(12.2, 0.16, 7.8, 0, 7.4, z - 1, this.gold, 0, false);
    for (const sx of [-4.9, 4.9]) {
      this.placeGLB(MODEL_PATHS.arena.templeBanner, this.group, {
        pos: [sx, 4.75, z + 1.3],
      });
    }

    // Sculpted 3D Temple Altar + arcane orb.
    this.placeGLB(
      MODEL_PATHS.arena.templeAltar,
      this.group,
      { pos: [0, 1.55, z - 2.2], occluder: true },
      (model) => {
        this.altarOrb = model.getObjectByName('AltarOrb') ?? null;
      },
    );
    this.colliders.push({ kind: 'box', position: [0, 2.0, z - 2.2], size: [2.4, 1.0, 1.3] });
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
      const rotY = -s.a + Math.PI / 2;
      this.placeGLB(MODEL_PATHS.arena.ruinWall, this.group, {
        pos: [x, 0, z],
        rotY,
        scale: [s.len / 5.4, s.h / 2.6, 0.85],
        occluder: true,
      });
      this.colliders.push({ kind: 'box', position: [x, s.h / 2, z], size: [s.len, s.h, 0.9], rotationY: rotY });

      // Sculpted broken column beside each wall.
      const colScale = (1.6 + this.rng() * 1.4) / 2.2;
      const cx = x + Math.cos(s.a) * 1.8;
      const cz = z + Math.sin(s.a) * 1.8;
      this.placeGLB(MODEL_PATHS.arena.brokenColumn, this.group, {
        pos: [cx, 0, cz],
        rotY: this.rng() * Math.PI * 2,
        scale: [1, colScale, 1],
        occluder: true,
      });
      const h = 2.2 * colScale;
      this.colliders.push({ kind: 'box', position: [cx, h / 2, cz], size: [0.9, h, 0.9] });
    }
  }

  private buildNature(): void {
    // Sculpted 3D Boulders.
    for (let i = 0; i < 16; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 15 + this.rng() * 13;
      const s = 0.65 + this.rng() * 1.35;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      this.placeGLB(MODEL_PATHS.arena.boulder, this.group, {
        pos: [x, 0, z],
        rotY: this.rng() * Math.PI * 2,
        scale: [s, s * (0.78 + this.rng() * 0.35), s],
        occluder: true,
      });
      this.colliders.push({ kind: 'ball', position: [x, s * 0.5, z], radius: s * 0.78 });
    }

    // Sculpted 3D Dark Trees.
    for (let i = 0; i < 12; i++) {
      const a = this.rng() * Math.PI * 2;
      const r = 24 + this.rng() * 6;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      const scale = 0.85 + this.rng() * 0.55;
      this.placeGLB(MODEL_PATHS.arena.darkTree, this.group, {
        pos: [x, 0, z],
        rotY: this.rng() * Math.PI * 2,
        scale,
        occluder: true,
      });
      const h = 3.2 * scale;
      this.colliders.push({ kind: 'box', position: [x, h / 2, z], size: [0.6, h, 0.6] });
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
      this.placeGLB(MODEL_PATHS.arena.brazier, this.group, {
        pos: [p.x, 0, p.z],
        occluder: true,
      });
      this.colliders.push({ kind: 'box', position: [p.x, 0.68, p.z], size: [1.15, 1.36, 1.15] });

      const flame = new THREE.Mesh(
        new THREE.ConeGeometry(0.32, 0.92, 6),
        new THREE.MeshBasicMaterial({ color: 0xffb45a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      flame.position.set(p.x, 2.02, p.z);
      this.group.add(flame);

      const light = new THREE.PointLight(0xff9a4a, 22, 15, 2);
      light.position.set(p.x, 2.35, p.z);
      this.group.add(light);
      this.braziers.push({ position: p.clone(), light, flame });
    }
  }

  private buildShrine(): void {
    const p = this.shrinePosition;
    this.crystal.position.set(p.x, 0, p.z);

    this.placeGLB(
      MODEL_PATHS.arena.shrine,
      this.crystal,
      { occluder: true },
      (model) => {
        this.shrineGem = model.getObjectByName('ShrineGem') ?? null;
        this.shrineHalo = model.getObjectByName('ShrineHalo') ?? null;
      },
    );
    this.colliders.push({ kind: 'box', position: [p.x, 0.22, p.z], size: [3.5, 0.44, 3.5] });

    // 3D floating beacon ring above the shrine (highlights when player is close).
    this.shrineBeacon = this.placeGLB(MODEL_PATHS.props.shrineBeacon, this.crystal, {
      pos: [0, 2.75, 0],
      cast: false,
      receive: false,
    });
    this.shrineBeacon.scale.setScalar(0.85);

    const light = new THREE.PointLight(0x6fb8ff, 16, 12, 2);
    light.position.set(0, 1.9, 0);
    this.crystal.add(light);

    this.group.add(this.crystal);
  }

  private buildMenuPedestal(): void {
    this.menuPedestal.position.set(0, 0.16, 0);
    this.placeGLB(MODEL_PATHS.props.menuPedestal, this.menuPedestal, {
      cast: true,
      receive: true,
    });
    this.menuPedestal.visible = false;
    this.group.add(this.menuPedestal);
  }

  setMenuShowcase(active: boolean): void {
    this.menuPedestal.visible = active;
  }

  setShrinePromptActive(active: boolean): void {
    this.shrineInteractActive = active;
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this.group);
  }

  addCollidersTo(physics: Physics): void {
    for (const c of this.colliders) physics.addStatic(c);
  }

  update(_dt: number, time: number): void {
    for (const b of this.braziers) {
      const flicker = 0.82 + Math.sin(time * 11 + b.position.x) * 0.1 + Math.sin(time * 23 + b.position.z) * 0.06;
      b.light.intensity = 22 * flicker;
      b.flame.scale.set(1, 0.9 + flicker * 0.25, 1);
      b.flame.rotation.y = time * 1.5;
    }
    if (this.shrineGem) {
      this.shrineGem.rotation.y = time * 1.1;
      this.shrineGem.position.y = 1.82 + Math.sin(time * 1.8) * 0.12;
    }
    if (this.shrineHalo) {
      this.shrineHalo.rotation.z = time * 0.8;
      this.shrineHalo.rotation.x = 0.4 + Math.sin(time * 0.7) * 0.15;
    }
    if (this.shrineBeacon) {
      const targetScale = this.shrineInteractActive ? 1.12 + Math.sin(time * 5) * 0.06 : 0.72;
      this.shrineBeacon.scale.setScalar(targetScale);
      this.shrineBeacon.position.y = (this.shrineInteractActive ? 2.95 : 2.65) + Math.sin(time * 2.2) * 0.1;
      this.shrineBeacon.rotation.y = time * (this.shrineInteractActive ? 1.8 : 0.45);
    }
    if (this.altarOrb) {
      this.altarOrb.rotation.y = time * 0.8;
      this.altarOrb.position.y = 1.48 + Math.sin(time * 1.5) * 0.08;
    }
    if (this.menuPedestal.visible) {
      this.menuPedestal.rotation.y = time * 0.18;
    }
    this.crystal.rotation.y = time * 0.15;
  }
}

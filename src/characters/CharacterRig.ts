import * as THREE from 'three';
import type { AttackPose } from '../weapons/Weapons';
import { damp, smoothstep } from '../utils/math';

export interface Palette {
  armor: number;
  cloth: number;
  trim: number;
  skin: number;
  hair: number;
  metal: number;
  accent: number;
  eye: number;
}

export const PLAYER_PALETTE: Palette = {
  armor: 0x596a86,
  cloth: 0x8f2634,
  trim: 0xd9b26a,
  skin: 0xd9a882,
  hair: 0x241b20,
  metal: 0xb9c4d4,
  accent: 0x4aa8ff,
  eye: 0x9fe6ff,
};

export const ENEMY_PALETTE: Palette = {
  armor: 0x3b3a48,
  cloth: 0x4a2a63,
  trim: 0x8a6a3a,
  skin: 0x9c8468,
  hair: 0x1a1520,
  metal: 0x8a8a96,
  accent: 0xb066ff,
  eye: 0xff5a5a,
};

export const DUMMY_PALETTE: Palette = {
  armor: 0x5e4b33,
  cloth: 0x7a6444,
  trim: 0x9e8050,
  skin: 0x8a7452,
  hair: 0x4a3826,
  metal: 0x9a8a6a,
  accent: 0xffb066,
  eye: 0x331f12,
};

export interface AnimState {
  move: number; // 0..1 locomotion strength
  grounded: boolean;
  vy: number;
  attack: { pose: AttackPose; phase: number } | null;
  block: number;
  dodge?: number;
  hit: number;
  /** Direction the body is being pushed, in world space (for hit lean). */
  hitDir?: { x: number; z: number };
  dead: number;
  charge: number;
}

interface Pose {
  torsoX: number; torsoY: number; torsoZ: number;
  headX: number; headY: number;
  armLX: number; armLY: number; armLZ: number; elbowLX: number;
  armRX: number; armRY: number; armRZ: number; elbowRX: number;
  legLX: number; legRX: number; kneeLX: number; kneeRX: number;
  hipY: number; bodyY: number; rootTilt: number; rootLean: number;
}

const ZERO = (): Pose => ({
  torsoX: 0, torsoY: 0, torsoZ: 0, headX: 0, headY: 0,
  armLX: 0, armLY: 0, armLZ: 0, elbowLX: -0.2,
  armRX: 0, armRY: 0, armRZ: 0, elbowRX: -0.2,
  legLX: 0, legRX: 0, kneeLX: 0, kneeRX: 0,
  hipY: 0, bodyY: 0, rootTilt: 0, rootLean: 0,
});

/** Shared surface of every character model the game can drive. */
export interface AnimatedCharacter {
  readonly root: THREE.Group;
  update(dt: number, state: AnimState): void;
  setFacing(yaw: number): void;
  equip(weapon: THREE.Group | null, dual: boolean): void;
}

/** Low-poly humanoid built from primitives, animated procedurally. */
export class CharacterRig implements AnimatedCharacter {
  readonly root = new THREE.Group();
  readonly hips = new THREE.Group();
  readonly torso = new THREE.Group();
  readonly head = new THREE.Group();
  readonly armL = new THREE.Group();
  readonly armR = new THREE.Group();
  readonly elbowL = new THREE.Group();
  readonly elbowR = new THREE.Group();
  readonly handL = new THREE.Group();
  readonly handR = new THREE.Group();

  private thighL = new THREE.Group();
  private thighR = new THREE.Group();
  private kneeL = new THREE.Group();
  private kneeR = new THREE.Group();
  private cape: THREE.Mesh | null = null;
  private skirt: THREE.Mesh | null = null;

  private cur = ZERO();
  private time = 0;
  private walkPhase = 0;
  private hitDir = { x: 0, z: 1 };

  constructor(palette: Palette, options: { cape?: boolean; scale?: number } = {}) {
    const armor = this.mat(palette.armor, 0.55, 0.25);
    const cloth = this.mat(palette.cloth, 0.92, 0.02);
    const trim = this.mat(palette.trim, 0.38, 0.8);
    const skin = this.mat(palette.skin, 0.75, 0.02);
    const hair = this.mat(palette.hair, 0.85, 0.04);
    const metal = this.mat(palette.metal, 0.28, 0.95);
    const accent = new THREE.MeshStandardMaterial({
      color: palette.accent,
      emissive: palette.accent,
      emissiveIntensity: 0.8,
      roughness: 0.4,
      metalness: 0.4,
      flatShading: true,
    });

    const add = (parent: THREE.Object3D, mesh: THREE.Mesh): THREE.Mesh => {
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      parent.add(mesh);
      return mesh;
    };

    // ---- body ----
    this.root.add(this.hips);
    this.hips.position.y = 0.94;

    const pelvis = add(this.hips, new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.23), cloth));
    pelvis.position.y = 0.02;

    const belt = add(this.hips, new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.21, 0.075, 8), trim));
    belt.position.y = 0.09;

    const buckle = new THREE.Mesh(new THREE.IcosahedronGeometry(0.052, 0), trim);
    buckle.position.set(0, 0.09, 0.19);
    this.hips.add(buckle);

    this.skirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.36, 0.46, 8, 1, true),
      new THREE.MeshStandardMaterial({
        color: palette.cloth,
        roughness: 0.9,
        metalness: 0.02,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    );
    this.skirt.position.y = -0.2;
    this.skirt.castShadow = true;
    this.hips.add(this.skirt);

    this.hips.add(this.torso);
    this.torso.position.y = 0.12;

    const chest = add(this.torso, new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.36, 0.24), armor));
    chest.position.y = 0.2;

    const chestPlate = add(this.torso, new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.27), metal));
    chestPlate.position.y = 0.24;

    const sigil = new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), accent);
    sigil.position.set(0, 0.27, 0.145);
    this.torso.add(sigil);

    const collar = add(this.torso, new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.08, 8), trim));
    collar.position.y = 0.41;

    // ---- head ----
    this.torso.add(this.head);
    this.head.position.y = 0.56;

    const skull = add(this.head, new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), skin));
    skull.scale.set(0.94, 1.06, 0.98);

    const jaw = add(this.head, new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.12), skin));
    jaw.position.set(0, -0.1, 0.03);

    const hairCap = add(this.head, new THREE.Mesh(new THREE.IcosahedronGeometry(0.168, 1), hair));
    hairCap.scale.set(1.01, 0.86, 1.02);
    hairCap.position.y = 0.055;

    const fringe = add(this.head, new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.08), hair));
    fringe.position.set(0, 0.1, 0.13);

    const pony = add(this.head, new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.4, 5), hair));
    pony.position.set(0, -0.02, -0.18);
    pony.rotation.x = 2.4;

    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 6, 5), this.mat(palette.eye, 0.3, 0, true));
      eye.position.set(side * 0.055, 0.012, 0.148);
      this.head.add(eye);
    }

    // ---- arms ----
    for (const side of [-1, 1]) {
      const shoulder = side < 0 ? this.armL : this.armR;
      const elbow = side < 0 ? this.elbowL : this.elbowR;
      const hand = side < 0 ? this.handL : this.handR;

      this.torso.add(shoulder);
      shoulder.position.set(side * 0.27, 0.34, 0);

      const pauldron = add(shoulder, new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 0), armor));
      pauldron.scale.set(1.1, 0.9, 1);
      pauldron.position.set(side * 0.02, 0.02, 0);

      const upper = add(shoulder, new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.19, 3, 7), cloth));
      upper.position.y = -0.17;

      shoulder.add(elbow);
      elbow.position.y = -0.32;

      const fore = add(elbow, new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.16, 3, 7), armor));
      fore.position.y = -0.14;

      const bracer = add(elbow, new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.062, 0.12, 7), metal));
      bracer.position.y = -0.2;

      elbow.add(hand);
      hand.position.y = -0.28;

      const palm = add(hand, new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.075), skin));
      palm.position.y = -0.03;
    }

    // ---- legs ----
    for (const side of [-1, 1]) {
      const thigh = side < 0 ? this.thighL : this.thighR;
      const knee = side < 0 ? this.kneeL : this.kneeR;

      this.hips.add(thigh);
      thigh.position.set(side * 0.115, -0.06, 0);

      const upper = add(thigh, new THREE.Mesh(new THREE.CapsuleGeometry(0.072, 0.24, 3, 7), cloth));
      upper.position.y = -0.19;

      const plate = add(thigh, new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.11), armor));
      plate.position.set(0, -0.16, 0.035);

      thigh.add(knee);
      knee.position.y = -0.4;

      const shin = add(knee, new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.22, 3, 7), armor));
      shin.position.y = -0.16;

      const boot = add(knee, new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.078, 0.16, 7), metal));
      boot.position.y = -0.22;

      const foot = add(knee, new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.25), metal));
      foot.position.set(0, -0.37, 0.05);
    }

    // ---- cape ----
    if (options.cape !== false) {
      const capeMat = new THREE.MeshStandardMaterial({
        color: palette.cloth,
        roughness: 0.95,
        metalness: 0,
        side: THREE.DoubleSide,
        flatShading: true,
      });
      this.cape = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.74, 3, 5), capeMat);
      this.cape.position.set(0, -0.02, -0.165);
      this.cape.rotation.x = -0.08;
      this.cape.castShadow = true;
      this.torso.add(this.cape);
    }

    if (options.scale) this.root.scale.setScalar(options.scale);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = true;
    });
  }

  private mat(color: number, roughness: number, metalness: number, emissive = false): THREE.MeshStandardMaterial {
    return new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      flatShading: true,
      emissive: emissive ? color : 0x000000,
      emissiveIntensity: emissive ? 0.9 : 0,
    });
  }

  equip(weapon: THREE.Group | null, dual: boolean): void {
    for (const hand of [this.handR, this.handL]) {
      for (const child of [...hand.children]) {
        if (child.userData.isWeapon) hand.remove(child);
      }
    }
    if (!weapon) return;
    weapon.userData.isWeapon = true;
    this.handR.add(weapon);
    weapon.rotation.set(0.12, 0, -0.08);
    weapon.position.set(0, -0.04, 0.02);
    if (dual) {
      const second = weapon.clone(true);
      second.userData.isWeapon = true;
      this.handL.add(second);
      second.rotation.set(0.12, 0, 0.08);
      second.position.set(0, -0.04, 0.02);
    }
  }

  /** Advance the procedural animation and write it to the joints. */
  update(dt: number, s: AnimState): void {
    this.time += dt;
    const t = ZERO();
    const move = Math.min(1, s.move);

    // Idle breathing and stance.
    const breathe = Math.sin(this.time * 1.6);
    t.torsoX = 0.03 + breathe * 0.012;
    t.headX = -0.02;
    t.armLZ = 0.1;
    t.armRZ = -0.1;
    t.elbowLX = -0.25;
    t.elbowRX = -0.25;

    // Locomotion.
    if (s.grounded && move > 0.03) {
      this.walkPhase += dt * (3.2 + 9.5 * move);
      const sw = Math.sin(this.walkPhase);
      const amp = 0.5 + 0.4 * move;
      t.legLX = sw * amp;
      t.legRX = -sw * amp;
      t.kneeLX = -Math.max(0, -sw) * (0.8 + move * 0.5) - 0.05;
      t.kneeRX = -Math.max(0, sw) * (0.8 + move * 0.5) - 0.05;
      t.armLX = -sw * amp * 0.7;
      t.armRX = sw * amp * 0.7;
      t.hipY = Math.abs(Math.sin(this.walkPhase * 2)) * 0.03 * move - 0.01;
      t.torsoX = 0.05 + move * 0.08;
      t.torsoZ = Math.sin(this.walkPhase) * 0.03 * move;
      t.headX = 0.02;
    } else if (s.grounded) {
      this.walkPhase += dt * 1.2;
      t.hipY = breathe * 0.006;
    }

    // Air pose.
    if (!s.grounded) {
      const rise = Math.max(0, Math.min(1, s.vy / 8));
      t.legLX = -0.35 - rise * 0.2;
      t.legRX = 0.12;
      t.kneeLX = -0.9;
      t.kneeRX = -0.3;
      t.armLX = -0.5;
      t.armRX = -0.55;
      t.armLZ = 0.45;
      t.armRZ = -0.45;
      t.torsoX = -0.08;
      t.elbowLX = -0.5;
      t.elbowRX = -0.5;
    }

    // Heavy charge wind-up.
    if (s.charge > 0.01) {
      t.armRX = -0.2 - 1.5 * s.charge;
      t.armRZ = -0.35 * s.charge;
      t.elbowRX = -0.3 - 0.6 * s.charge;
      t.torsoY = -0.4 * s.charge;
      t.torsoX = -0.08 * s.charge;
      t.hipY = -0.06 * s.charge;
    }

    // Attack override.
    if (s.attack) {
      const a = attackPose(s.attack.pose, s.attack.phase);
      Object.assign(t, a);
    }

    // Block override (blended).
    if (s.block > 0.01) {
      const b = Math.min(1, s.block);
      t.armRX = t.armRX * (1 - b) + -1.5 * b;
      t.armRY = t.armRY * (1 - b) + 0.35 * b;
      t.armRZ = t.armRZ * (1 - b) + 0.55 * b;
      t.elbowRX = t.elbowRX * (1 - b) + -1.35 * b;
      t.armLX = t.armLX * (1 - b) + -1.35 * b;
      t.armLY = t.armLY * (1 - b) + -0.35 * b;
      t.armLZ = t.armLZ * (1 - b) + -0.5 * b;
      t.elbowLX = t.elbowLX * (1 - b) + -1.2 * b;
      t.torsoX = t.torsoX * (1 - b) + 0.12 * b;
      t.hipY -= 0.03 * b;
    }

    // Hit reaction, leaning away from the direction of the push.
    if (s.hitDir) {
      this.hitDir.x = damp(this.hitDir.x, s.hitDir.x, 22, dt);
      this.hitDir.z = damp(this.hitDir.z, s.hitDir.z, 22, dt);
    }
    if (s.hit > 0.01) {
      const h = Math.min(1.5, s.hit);
      const yaw = this.root.rotation.y;
      const pushFwd = this.hitDir.x * Math.sin(yaw) + this.hitDir.z * Math.cos(yaw);
      const pushSide = this.hitDir.x * Math.cos(yaw) - this.hitDir.z * Math.sin(yaw);
      // Lean away from the push: backwards when hit from the front, forward
      // when hit from behind.
      t.torsoX += (0.3 * pushFwd - 0.12) * h;
      t.torsoZ += pushSide * 0.3 * h;
      t.torsoY += pushSide * 0.22 * h;
      t.headX -= 0.35 * h;
      t.armLX += 0.5 * h;
      t.armRX += 0.4 * h;
      t.armLZ += 0.4 * h;
      t.armRZ -= 0.4 * h;
      t.hipY -= 0.04 * h;
    }

    // Death.
    if (s.dead > 0.01) {
      const e = Math.min(1, s.dead);
      const eased = smoothstep(0, 1, e);
      t.rootTilt = -1.42 * eased;
      t.bodyY = -0.22 * eased;
      t.armLZ = 0.9 * eased;
      t.armRZ = -0.9 * eased;
      t.armLX = 0.2;
      t.armRX = 0.2;
      t.elbowLX = -0.1;
      t.elbowRX = -0.1;
      t.legLX = 0.12;
      t.legRX = -0.08;
      t.kneeLX = -0.15;
      t.kneeRX = -0.3;
      t.torsoX = -0.1;
      t.headX = -0.3 * eased;
    }

    // Smooth toward the target pose. Attacks snap harder than idle motion so
    // the strike lands on the hit frame instead of trailing behind it.
    const lambda = s.attack ? 30 : 15;
    for (const key of Object.keys(t) as (keyof Pose)[]) {
      this.cur[key] = damp(this.cur[key], t[key], lambda, dt);
    }
    this.apply();

    if (this.cape) {
      this.cape.rotation.x = -0.1 - move * 0.55 - (s.grounded ? 0 : 0.4);
      this.cape.rotation.z = Math.sin(this.time * 2.2) * 0.04 + move * 0.05;
    }
  }

  private apply(): void {
    const c = this.cur;
    this.hips.position.y = 0.94 + c.hipY + c.bodyY;
    this.torso.rotation.set(c.torsoX, c.torsoY, c.torsoZ);
    this.head.rotation.set(c.headX, c.headY, 0);

    this.armL.rotation.set(c.armLX, c.armLY, c.armLZ);
    this.armR.rotation.set(c.armRX, c.armRY, c.armRZ);
    this.elbowL.rotation.x = c.elbowLX;
    this.elbowR.rotation.x = c.elbowRX;

    this.thighL.rotation.x = c.legLX;
    this.thighR.rotation.x = c.legRX;
    this.kneeL.rotation.x = c.kneeLX;
    this.kneeR.rotation.x = c.kneeRX;

    this.hips.rotation.z = 0;
    this.root.rotation.x = c.rootLean;
    this.root.rotation.z = c.rootTilt;
  }

  setFacing(yaw: number): void {
    this.root.rotation.y = yaw;
  }
}

function attackPose(kind: AttackPose, p: number): Partial<Pose> {
  switch (kind) {
    case 'horizontal': {
      const wind = smoothstep(0, 0.3, p) * (1 - smoothstep(0.34, 0.5, p));
      const strike = smoothstep(0.28, 0.44, p) * (1 - smoothstep(0.6, 1, p));
      return {
        torsoY: -0.8 * wind + 0.85 * strike,
        torsoX: 0.05 + 0.08 * strike,
        headY: 0.3 * strike - 0.22 * wind,
        armRX: -0.25 - 1.9 * wind - 0.15 * strike,
        armRY: 0.45 * wind - 0.55 * strike,
        armRZ: -0.5 * wind + 0.7 * strike,
        elbowRX: -0.5 - 0.4 * wind,
        armLX: -0.3 - 0.55 * strike,
        armLZ: 0.2 + 0.4 * strike,
        elbowLX: -0.5,
        legRX: 0.18 * strike,
        legLX: -0.1 * strike,
      };
    }
    case 'vertical': {
      const wind = smoothstep(0, 0.42, p) * (1 - smoothstep(0.44, 0.55, p));
      const slam = smoothstep(0.42, 0.56, p) * (1 - smoothstep(0.7, 1, p));
      return {
        torsoX: -0.24 * wind + 0.36 * slam,
        armRX: -0.2 - 2.45 * wind - 0.95 * slam,
        armRZ: -0.16,
        armLX: -0.2 - 2.35 * wind - 0.85 * slam,
        armLZ: 0.16,
        elbowRX: -0.25 - 0.5 * wind,
        elbowLX: -0.25 - 0.5 * wind,
        headX: 0.16 * wind - 0.2 * slam,
        hipY: 0.05 * wind - 0.09 * slam,
        legLX: -0.2 * slam,
        legRX: 0.2 * slam,
        kneeLX: -0.2 * slam,
        kneeRX: -0.2 * slam,
      };
    }
    case 'thrust': {
      const pull = smoothstep(0, 0.3, p) * (1 - smoothstep(0.3, 0.42, p));
      const push = smoothstep(0.28, 0.4, p) * (1 - smoothstep(0.56, 1, p));
      return {
        torsoY: -0.35 * pull + 0.45 * push,
        torsoX: 0.05 + 0.14 * push,
        armRX: 0.25 * pull - 1.55 * push,
        armRZ: 0.08,
        elbowRX: -0.9 * pull - 0.05 * push,
        armLX: -0.4 * pull - 0.95 * push,
        armLY: -0.2,
        armLZ: -0.12,
        elbowLX: -1.3 * push,
        legRX: -0.2 * push,
        legLX: 0.16 * push,
        hipY: -0.03 * push,
      };
    }
    case 'spin': {
      const spin = smoothstep(0.12, 0.78, p);
      return {
        torsoY: 0.6 - spin * Math.PI * 2,
        torsoX: -0.06,
        armRX: -1.35,
        armRZ: 0.95,
        armLX: -1.35,
        armLZ: -0.95,
        elbowRX: -0.15,
        elbowLX: -0.15,
        headY: -spin * 0.5,
        hipY: -0.04 * Math.sin(p * Math.PI),
        legLX: -0.15 * spin,
        legRX: 0.15 * spin,
      };
    }
    case 'dual': {
      const a = smoothstep(0, 0.2, p) * (1 - smoothstep(0.26, 0.5, p));
      const b = smoothstep(0.36, 0.58, p) * (1 - smoothstep(0.64, 1, p));
      return {
        torsoY: -0.55 * a + 0.62 * b,
        armRX: -0.25 - 1.3 * a,
        armRZ: 0.8 * a + 0.12,
        elbowRX: -0.3,
        armLX: -0.15 - 1.25 * b,
        armLZ: -0.8 * b - 0.15,
        elbowLX: -0.3,
        headY: 0.32 * b - 0.22 * a,
        armRY: 0.3 * a,
      };
    }
    default:
      return {};
  }
}

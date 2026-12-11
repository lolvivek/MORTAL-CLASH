import * as THREE from 'three';

export type WeaponId = 'katana' | 'greatsword' | 'dual' | 'spear';
export type AttackPose = 'horizontal' | 'vertical' | 'thrust' | 'spin' | 'dual';

export interface AttackStep {
  pose: AttackPose;
  duration: number;
  hitAt: number;
  damage: number;
  stamina: number;
  knockback: number;
  range: number;
  arc: number;
  heavy: boolean;
  /** Seconds the world freezes on a confirmed hit (impact weight). */
  hitStop: number;
  /** Time after which a buffered next light hit may start (recovery cancel). */
  cancelAt: number;
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  glyph: string;
  description: string;
  reach: number;
  /** How much each landing hit moves the camera and holds the freeze (0..1). */
  weight: number;
  light: AttackStep[];
  heavy: AttackStep;
  chargeMultiplier: number;
}

const step = (
  pose: AttackPose,
  duration: number,
  hitAt: number,
  damage: number,
  stamina: number,
  knockback: number,
  range: number,
  arc: number,
  heavy = false,
  hitStop = heavy ? 0.08 : 0.032,
): AttackStep => ({
  pose,
  duration,
  hitAt,
  damage,
  stamina,
  knockback,
  range,
  arc,
  heavy,
  hitStop,
  // Light attacks can be cancelled into the next hit near the end of their
  // animation; heavies must play out fully, which is what makes them committal.
  cancelAt: heavy ? duration : duration * 0.72,
});

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  katana: {
    id: 'katana',
    name: 'KATANA',
    glyph: '刀',
    description: 'Fast cuts and quick recovery. Three-hit light chain.',
    reach: 2.8,
    weight: 0.5,
    light: [
      step('horizontal', 0.36, 0.15, 13, 6, 2.2, 2.8, 2.0),
      step('horizontal', 0.34, 0.14, 15, 6, 2.6, 2.9, 2.2),
      step('thrust', 0.44, 0.18, 20, 8, 4.5, 3.3, 0.9),
    ],
    heavy: step('vertical', 0.86, 0.44, 34, 16, 7.5, 3.0, 1.7, true, 0.072),
    chargeMultiplier: 1.7,
  },
  greatsword: {
    id: 'greatsword',
    name: 'GREATSWORD',
    glyph: '剣',
    description: 'Heavy arcs, wide reach, long recovery. Breaks guards.',
    reach: 3.4,
    weight: 1,
    light: [
      step('vertical', 0.8, 0.34, 27, 12, 5.5, 3.5, 1.9),
      step('horizontal', 0.86, 0.38, 32, 13, 6.5, 3.6, 2.1),
    ],
    heavy: step('spin', 1.18, 0.58, 54, 25, 13, 3.9, 3.7, true, 0.095),
    chargeMultiplier: 1.55,
  },
  dual: {
    id: 'dual',
    name: 'DUAL BLADES',
    glyph: '双',
    description: 'Rapid strikes, four-hit chain, short reach.',
    reach: 2.4,
    weight: 0.34,
    light: [
      step('horizontal', 0.26, 0.105, 9, 4, 1.3, 2.4, 2.4),
      step('dual', 0.26, 0.105, 10, 4, 1.5, 2.4, 2.5),
      step('horizontal', 0.28, 0.11, 11, 4, 1.9, 2.5, 2.4),
      step('dual', 0.36, 0.14, 14, 6, 2.8, 2.6, 2.6),
    ],
    heavy: step('dual', 0.74, 0.28, 30, 16, 6, 2.8, 2.8, true, 0.06),
    chargeMultiplier: 1.6,
  },
  spear: {
    id: 'spear',
    name: 'SPEAR',
    glyph: '槍',
    description: 'Longest reach. Thrusts punish distance mistakes.',
    reach: 4.2,
    weight: 0.66,
    light: [
      step('thrust', 0.46, 0.17, 17, 8, 2.9, 4.3, 0.85),
      step('thrust', 0.42, 0.16, 16, 8, 2.9, 4.3, 0.85),
      step('horizontal', 0.54, 0.23, 22, 10, 5, 4.0, 1.8),
    ],
    heavy: step('thrust', 0.96, 0.48, 40, 22, 11, 4.8, 0.7, true, 0.082),
    chargeMultiplier: 1.65,
  },
};

const steel = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0xcfd8e6, metalness: 0.95, roughness: 0.24, flatShading: true });
const darkMetal = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0x3d3a48, metalness: 0.85, roughness: 0.42, flatShading: true });
const leather = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.85, metalness: 0.05, flatShading: true });
const gold = (): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({ color: 0xd9b26a, metalness: 0.9, roughness: 0.3, flatShading: true });
const glow = (color: number): THREE.MeshStandardMaterial =>
  new THREE.MeshStandardMaterial({
    color,
    emissive: color,
    emissiveIntensity: 1.4,
    metalness: 0.4,
    roughness: 0.3,
    flatShading: true,
  });

function shadow(m: THREE.Mesh): THREE.Mesh {
  m.castShadow = true;
  m.receiveShadow = false;
  return m;
}

function makeBlade(length: number, width: number, thickness: number, edgeColor: number): THREE.Group {
  const g = new THREE.Group();
  const bladeMat = steel();

  const blade = shadow(new THREE.Mesh(new THREE.BoxGeometry(width, length, thickness), bladeMat));
  blade.position.y = length / 2 + 0.13;
  g.add(blade);

  const tip = shadow(new THREE.Mesh(new THREE.ConeGeometry(width * 0.71, width * 1.6, 4), bladeMat));
  tip.position.y = length + 0.13 + width * 0.8;
  tip.rotation.y = Math.PI / 4;
  g.add(tip);

  const edge = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.18, length * 0.92, thickness * 0.62),
    glow(edgeColor),
  );
  edge.position.set(width * 0.34, length / 2 + 0.13, 0);
  g.add(edge);

  const guard = shadow(new THREE.Mesh(new THREE.CylinderGeometry(width * 1.15, width * 1.15, 0.04, 8), darkMetal()));
  guard.position.y = 0.12;
  g.add(guard);

  const grip = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.036, 0.24, 6), leather()));
  grip.position.y = -0.01;
  g.add(grip);

  const pommel = shadow(new THREE.Mesh(new THREE.IcosahedronGeometry(0.045, 0), gold()));
  pommel.position.y = -0.15;
  g.add(pommel);

  return g;
}

function makeKatana(): THREE.Group {
  const g = makeBlade(1.02, 0.052, 0.014, 0x7fd4ff);
  const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 8), gold());
  wrap.rotation.x = Math.PI / 2;
  wrap.position.y = 0.02;
  g.add(wrap);
  g.rotation.z = 0.02;
  return g;
}

function makeGreatsword(): THREE.Group {
  const g = makeBlade(1.38, 0.16, 0.035, 0xffb066);
  g.scale.setScalar(1.12);
  const cross = shadow(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.055, 0.07), darkMetal()));
  cross.position.y = 0.11;
  g.add(cross);
  for (const side of [-1, 1]) {
    const rune = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.34, 0.045), glow(0xff9a3c));
    rune.position.set(side * 0.075, 0.62, 0);
    g.add(rune);
  }
  return g;
}

function makeDualBlade(): THREE.Group {
  const g = makeBlade(0.6, 0.044, 0.012, 0x9fe4ff);
  g.scale.setScalar(0.96);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.012, 4, 10), gold());
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.11;
  g.add(ring);
  return g;
}

function makeSpear(): THREE.Group {
  const g = new THREE.Group();
  const shaftMat = new THREE.MeshStandardMaterial({ color: 0x5a3a22, roughness: 0.8, flatShading: true });
  const shaft = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.034, 2.15, 6), shaftMat));
  shaft.position.y = 0.55;
  g.add(shaft);

  const collar = shadow(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 6), gold()));
  collar.position.y = 1.55;
  g.add(collar);

  const spearHead = shadow(new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.46, 4), steel()));
  spearHead.position.y = 1.83;
  spearHead.rotation.y = Math.PI / 4;
  g.add(spearHead);

  const bladeGlow = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.3, 4), glow(0xb066ff));
  bladeGlow.position.y = 1.86;
  g.add(bladeGlow);

  const tassel = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: 0xb03040, roughness: 0.9, flatShading: true }));
  tassel.position.set(0, 1.5, 0.02);
  tassel.scale.set(1, 1.8, 1);
  g.add(tassel);

  return g;
}

export interface BuiltWeapon {
  group: THREE.Group;
  dual: boolean;
}

export function buildWeapon(id: WeaponId): BuiltWeapon {
  switch (id) {
    case 'greatsword':
      return { group: makeGreatsword(), dual: false };
    case 'dual':
      return { group: makeDualBlade(), dual: true };
    case 'spear':
      return { group: makeSpear(), dual: false };
    case 'katana':
    default:
      return { group: makeKatana(), dual: false };
  }
}

import * as THREE from 'three';
import { MODEL_PATHS, cloneCachedGLB, cloneGLBAsync } from '../rendering/AssetLoader';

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

export interface BuiltWeapon {
  group: THREE.Group;
  dual: boolean;
}

const WEAPON_SCALE: Record<WeaponId, number> = {
  katana: 1.0,
  greatsword: 1.08,
  dual: 0.96,
  spear: 1.0,
};

export function buildWeapon(id: WeaponId): BuiltWeapon {
  const group = new THREE.Group();
  group.name = `weapon-${id}`;
  const path = MODEL_PATHS.weapons[id];
  const scale = WEAPON_SCALE[id];

  const cached = cloneCachedGLB(path, { castShadow: true, receiveShadow: false });
  if (cached) {
    cached.scale.setScalar(scale);
    group.add(cached);
  } else {
    void cloneGLBAsync(path, { castShadow: true, receiveShadow: false })
      .then((model) => {
        model.scale.setScalar(scale);
        group.add(model);
      })
      .catch((err) => console.warn(`Weapon GLB failed to load (${path})`, err));
  }

  return { group, dual: id === 'dual' };
}

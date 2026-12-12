import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import type { AnimatedCharacter, AnimState, Palette } from './CharacterRig';
import { VHALZOR_MODEL } from './identity';
import { clamp } from '../utils/math';

/**
 * The standard character rig: the humanoid skeleton from the Hoodie
 * character (public/assets/models/Hoodie.glb). Every character in the game
 * uses this skeleton and its clips. Vhalzor keeps his own armor mesh, rebound
 * from the original GLB's joints onto this skeleton at load time.
 */

type ClipName =
  | 'Idle' | 'Walk' | 'Run'
  | 'Punch_Left' | 'Punch_Right' | 'Kick_Left' | 'Kick_Right'
  | 'HitRecieve' | 'Death' | 'Roll' | 'Sword_Slash' | 'Idle_Sword';

const ONCE: ClipName[] = [
  'Punch_Left', 'Punch_Right', 'Kick_Left', 'Kick_Right',
  'HitRecieve', 'Death', 'Roll', 'Sword_Slash',
];

/** Material name in the GLB -> palette slot. */
const TINT: Record<string, keyof Palette> = {
  Purple: 'cloth',
  White: 'trim',
  LightBlue: 'armor',
  Skin: 'skin',
  Hair: 'hair',
  Eyebrows: 'hair',
  Eye: 'eye',
};

export const HOODIE_URL = 'assets/models/Hoodie.glb';
const VHALZOR_URL = VHALZOR_MODEL;

export type HoodieAppearance = 'hoodie' | 'vhalzor';

export interface HoodieModelOptions {
  appearance?: HoodieAppearance;
  hoodieUrl?: string;
  vhalzorUrl?: string;
}

const VHALZOR_JOINT_MAP: Record<string, string> = {
  hips: 'Hips',
  spine: 'Chest',
  head: 'Head',
  upper_arm_l: 'UpperArm.L',
  forearm_l: 'LowerArm.L',
  upper_arm_r: 'UpperArm.R',
  forearm_r: 'LowerArm.R',
  thigh_l: 'UpperLeg.L',
  shin_l: 'LowerLeg.L',
  thigh_r: 'UpperLeg.R',
  shin_r: 'LowerLeg.R',
};

/** How a weapon sits in the wrist bone. Tuned by looking at the katana in hand. */
const GRIP = new THREE.Euler(0, 0, 0);

interface LoadedModel {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const cache = new Map<string, Promise<LoadedModel>>();

function load(url: string): Promise<LoadedModel> {
  let pending = cache.get(url);
  if (pending) return pending;
  pending = new Promise<LoadedModel>((resolve, reject) => {
    new GLTFLoader().load(
      url,
      (gltf) => resolve({ scene: gltf.scene, animations: gltf.animations }),
      undefined,
      (err) => reject(err),
    );
  });
  cache.set(url, pending);
  return pending;
}

/** Strip the "CharacterArmature|" prefix and match a known clip name. */
function clipName(raw: string): ClipName | null {
  const short = raw.includes('|') ? raw.slice(raw.lastIndexOf('|') + 1) : raw;
  const known: ClipName[] = [
    'Idle', 'Walk', 'Run', 'Punch_Left', 'Punch_Right', 'Kick_Left', 'Kick_Right',
    'HitRecieve', 'Death', 'Roll', 'Sword_Slash', 'Idle_Sword',
  ];
  return known.includes(short as ClipName) ? (short as ClipName) : null;
}

export class HoodieModel implements AnimatedCharacter {
  readonly root = new THREE.Group();

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<ClipName, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: ClipName | null = null;

  private handR: THREE.Object3D | null = null;
  private handL: THREE.Object3D | null = null;
  private pendingWeapon: { group: THREE.Group; dual: boolean } | null = null;
  private deathLock = false;

  constructor(palette: Palette, options: HoodieModelOptions = {}) {
    const appearance = options.appearance ?? 'hoodie';
    const hoodieUrl = new URL(options.hoodieUrl ?? HOODIE_URL, document.baseURI).href;
    const vhalzorUrl = new URL(options.vhalzorUrl ?? VHALZOR_URL, document.baseURI).href;
    const vhalzorLoad = appearance === 'vhalzor'
      ? load(vhalzorUrl).catch((err: unknown) => {
          console.warn('Vhalzor model failed to load; showing the standard Hoodie appearance', err);
          return null;
        })
      : Promise.resolve(null);

    Promise.all([load(hoodieUrl), vhalzorLoad])
      .then(([standardAsset, vhalzorAsset]) => {
        const model = cloneSkeleton(standardAsset.scene) as THREE.Group;
        const useVhalzor = appearance === 'vhalzor' && vhalzorAsset !== null;
        this.tint(model, palette);
        model.updateMatrixWorld(true);

        const standardMesh = this.firstSkinnedMesh(model);
        if (!standardMesh) throw new Error('The standard Hoodie rig has no skinned mesh');

        // Recalculate inverses while the standard rig is still in its own
        // model space. This lets the actor root move without shifting the
        // Vhalzor mesh away from its bind pose.
        const sharedSkeleton = new THREE.Skeleton(standardMesh.skeleton.bones);
        model.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = false;
            // Skinned bounds change with the pose; a wrong cull box hides limbs.
            o.frustumCulled = false;
          }
        });
        this.root.add(model);

        if (useVhalzor && vhalzorAsset) {
          try {
            this.attachVhalzorMesh(vhalzorAsset.scene, sharedSkeleton);
            model.traverse((object) => {
              if (object instanceof THREE.SkinnedMesh) object.visible = false;
            });
          } catch (err) {
            console.warn('Vhalzor mesh could not be rebound; showing the standard Hoodie appearance', err);
          }
        }

        // Weapon sockets: the wrist bones are the ends of the arms.
        // The glTF loader removes dots, so "Wrist.R" is stored as "WristR".
        this.handR = model.getObjectByName('WristR') ?? model.getObjectByName('Wrist.R') ?? null;
        this.handL = model.getObjectByName('WristL') ?? model.getObjectByName('Wrist.L') ?? null;

        this.mixer = new THREE.AnimationMixer(model);
        for (const clip of standardAsset.animations) {
          const name = clipName(clip.name);
          if (!name) continue;
          const action = this.mixer.clipAction(clip);
          if (ONCE.includes(name)) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          action.setEffectiveTimeScale(1);
          this.actions.set(name, action);
        }
        this.play('Idle', 0);
        if (this.pendingWeapon) this.attach(this.pendingWeapon.group, this.pendingWeapon.dual);
      })
      .catch((err) => console.warn('Hoodie model failed to load', err));
  }

  private firstSkinnedMesh(root: THREE.Object3D): THREE.SkinnedMesh | null {
    let result: THREE.SkinnedMesh | null = null;
    root.traverse((object) => {
      if (!result && object instanceof THREE.SkinnedMesh) result = object;
    });
    return result;
  }

  /** Rebind Vhalzor's segmented armor to the shared Hoodie skeleton. */
  private attachVhalzorMesh(sourceRoot: THREE.Object3D, skeleton: THREE.Skeleton): void {
    const source = this.firstSkinnedMesh(sourceRoot);
    if (!source) throw new Error('Vhalzor.glb has no skinned mesh to rebind');

    const normalizeBoneName = (name: string): string => name.replace(/\./g, '').toLowerCase();
    const targetIndices = new Map<string, number>();
    skeleton.bones.forEach((bone, index) => targetIndices.set(normalizeBoneName(bone.name), index));

    const sourceJointMap = source.skeleton.bones.map((bone) => {
      const targetName = VHALZOR_JOINT_MAP[bone.name];
      if (!targetName) throw new Error(`No shared-rig mapping for Vhalzor joint "${bone.name}"`);
      const targetIndex = targetIndices.get(normalizeBoneName(targetName));
      if (targetIndex === undefined) throw new Error(`Shared Hoodie rig is missing "${targetName}"`);
      return targetIndex;
    });

    const geometry = source.geometry.clone();
    const sourceIndices = geometry.getAttribute('skinIndex');
    const sourceWeights = geometry.getAttribute('skinWeight');
    if (!sourceIndices || !sourceWeights) throw new Error('Vhalzor mesh is missing skin weights');

    const remappedIndices = new Uint16Array(sourceIndices.count * 4);
    for (let i = 0; i < sourceIndices.count; i++) {
      const joints = [sourceIndices.getX(i), sourceIndices.getY(i), sourceIndices.getZ(i), sourceIndices.getW(i)];
      const weights = [sourceWeights.getX(i), sourceWeights.getY(i), sourceWeights.getZ(i), sourceWeights.getW(i)];
      for (let slot = 0; slot < 4; slot++) {
        const mapped = sourceJointMap[joints[slot]];
        if (weights[slot] > 0 && mapped === undefined) {
          throw new Error(`Vhalzor vertex references unmapped joint ${joints[slot]}`);
        }
        remappedIndices[i * 4 + slot] = mapped ?? 0;
      }
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(remappedIndices, 4));

    const material = Array.isArray(source.material)
      ? source.material.map((entry) => entry.clone())
      : source.material.clone();
    const rebound = new THREE.SkinnedMesh(geometry, material);
    rebound.name = 'VhalzorOnHoodieRig';
    rebound.castShadow = true;
    rebound.receiveShadow = false;
    rebound.frustumCulled = false;
    rebound.bind(skeleton, new THREE.Matrix4());
    this.root.add(rebound);
  }

  /** Give each instance its own materials, then recolour them. */
  private tint(model: THREE.Object3D, palette: Palette): void {
    model.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const recolour = (m: THREE.Material): THREE.Material => {
        const copy = m.clone();
        const slot = TINT[m.name];
        if (slot && copy instanceof THREE.MeshStandardMaterial) {
          copy.color.setHex(palette[slot]);
        }
        return copy;
      };
      o.material = Array.isArray(o.material) ? o.material.map(recolour) : recolour(o.material);
    });
  }

  equip(weapon: THREE.Group | null, dual: boolean): void {
    this.pendingWeapon = weapon ? { group: weapon, dual } : null;
    if (!weapon) {
      this.clearWeapons();
      return;
    }
    this.attach(weapon, dual);
  }

  /** Clear the dead lock so a respawned character can idle again. */
  revive(): void {
    this.deathLock = false;
  }

  private clearWeapons(): void {
    for (const hand of [this.handR, this.handL]) {
      if (!hand) continue;
      for (const child of [...hand.children]) {
        if (child.userData.isWeapon) hand.remove(child);
      }
    }
  }

  private attach(weapon: THREE.Group, dual: boolean): void {
    this.clearWeapons();
    if (!this.handR) return;
    // The armature node is scaled 100x, so a wrist bone's world scale is 100.
    // Undo it or the weapon renders 100 times too big.
    this.root.updateMatrixWorld(true);
    const boneScale = this.handR.getWorldScale(new THREE.Vector3()).x || 1;
    const gripScale = 1 / boneScale;
    weapon.userData.isWeapon = true;
    this.handR.add(weapon);
    weapon.scale.setScalar(gripScale);
    weapon.rotation.copy(GRIP);
    weapon.position.set(0, 0, 0);
    if (dual && this.handL) {
      const second = weapon.clone(true);
      second.userData.isWeapon = true;
      this.handL.add(second);
    }
  }

  private play(name: ClipName, fade = 0.12, phase?: number): void {
    const next = this.actions.get(name);
    if (!next) return;
    if (name !== 'Death' && this.deathLock) return;
    if (next === this.current) {
      if (phase !== undefined) next.time = clamp(phase, 0, 0.6) * next.getClip().duration;
      return;
    }
    this.current?.fadeOut(fade);
    next.reset();
    next.setEffectiveWeight(1);
    next.fadeIn(fade);
    if (phase !== undefined) next.time = clamp(phase, 0, 0.6) * next.getClip().duration;
    next.play();
    this.current = next;
    this.currentName = name;
    if (name === 'Death') this.deathLock = true;
  }

  private attackClip(pose: AnimState['attack']): ClipName {
    if (!pose) return 'Punch_Right';
    switch (pose.pose) {
      case 'horizontal': return 'Punch_Right';
      case 'vertical': return 'Kick_Right';
      case 'thrust': return 'Punch_Left';
      case 'spin': return 'Sword_Slash';
      case 'dual': return 'Kick_Left';
      default: return 'Punch_Right';
    }
  }

  update(dt: number, s: AnimState): void {
    if (!this.mixer) return;

    if (s.dead > 0.02 || this.deathLock) {
      this.play('Death', 0.1);
    } else if (s.attack) {
      this.play(this.attackClip(s.attack), 0.08, s.attack.phase);
    } else if (s.hit > 0.35) {
      this.play('HitRecieve', 0.08);
    } else if (s.block > 0.05) {
      this.play('Idle_Sword', 0.15);
    } else if (!s.grounded) {
      this.play('Run', 0.15);
      const run = this.actions.get('Run');
      if (run) run.timeScale = 0.7;
    } else if (s.move > 0.55) {
      this.play('Run');
      const run = this.actions.get('Run');
      if (run) run.timeScale = 0.8 + s.move * 0.6;
    } else if (s.move > 0.12) {
      this.play('Walk');
      const walk = this.actions.get('Walk');
      if (walk) walk.timeScale = 0.7 + s.move * 1.4;
    } else {
      this.play('Idle');
    }

    this.mixer.update(dt);
  }

  setFacing(yaw: number): void {
    this.root.rotation.y = yaw;
  }
}

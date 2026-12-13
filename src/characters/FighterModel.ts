import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AnimatedCharacter, AnimState } from './CharacterRig';
import { ASURA_MODEL, PLAYER_NAME } from './identity';
import { clamp } from '../utils/math';

type ClipName =
  | 'Idle' | 'Walk' | 'Run' | 'Punch' | 'Death'
  | 'AttackH' | 'AttackV' | 'AttackThrust' | 'AttackSpin' | 'AttackDual'
  | 'Block' | 'Hit' | 'Jump'
  | 'MC_Block' | 'MC_Combo_01' | 'MC_Combo_02' | 'MC_Death' | 'MC_Dodge'
  | 'MC_Heavy_Attack' | 'MC_Hit_Heavy' | 'MC_Hit_Light' | 'MC_Idle' | 'MC_Jump'
  | 'MC_Kick_01' | 'MC_Knockback' | 'MC_Land' | 'MC_Punch_01' | 'MC_Punch_02'
  | 'MC_Run' | 'MC_Special_Attack' | 'MC_Special_Charge' | 'MC_Spinning_Kick'
  | 'MC_Supernatural_Arms_Attack' | 'MC_Supernatural_Arms_Defense'
  | 'MC_Supernatural_Arms_Idle' | 'MC_Supernatural_Claw' | 'MC_Walk';

/**
 * Clip names accepted from the project fighter and Asura GLB exports.
 * `Run` is optional: if a GLB has no run cycle the walk clip is sped up.
 */
const KNOWN: ClipName[] = [
  'Idle', 'Walk', 'Run', 'Punch', 'Death',
  'AttackH', 'AttackV', 'AttackThrust', 'AttackSpin', 'AttackDual',
  'Block', 'Hit', 'Jump',
  'MC_Block', 'MC_Combo_01', 'MC_Combo_02', 'MC_Death', 'MC_Dodge',
  'MC_Heavy_Attack', 'MC_Hit_Heavy', 'MC_Hit_Light', 'MC_Idle', 'MC_Jump',
  'MC_Kick_01', 'MC_Knockback', 'MC_Land', 'MC_Punch_01', 'MC_Punch_02',
  'MC_Run', 'MC_Special_Attack', 'MC_Special_Charge', 'MC_Spinning_Kick',
  'MC_Supernatural_Arms_Attack', 'MC_Supernatural_Arms_Defense',
  'MC_Supernatural_Arms_Idle', 'MC_Supernatural_Claw', 'MC_Walk',
];

/** Cinematic one-shots used by ability casts (only played if the GLB has them). */
const CAST_CLIPS = ['Cast', 'CastUltimate', 'CastDomain'] as const;
type CastClip = (typeof CAST_CLIPS)[number];
type ActionName = ClipName | CastClip;

interface FighterClipMap {
  idle: ActionName;
  walk: ActionName;
  run: ActionName;
  punch: ActionName;
  death: ActionName;
  attackH: ActionName;
  attackV: ActionName;
  attackThrust: ActionName;
  attackSpin: ActionName;
  attackDual: ActionName;
  block: ActionName;
  blockArms?: ActionName;
  dodge?: ActionName;
  hit: ActionName;
  heavyHit?: ActionName;
  jump: ActionName;
  casts: Record<CastClip, ActionName>;
}

const FIGHTER_CLIPS: FighterClipMap = {
  idle: 'Idle', walk: 'Walk', run: 'Run', punch: 'Punch', death: 'Death',
  attackH: 'AttackH', attackV: 'AttackV', attackThrust: 'AttackThrust',
  attackSpin: 'AttackSpin', attackDual: 'AttackDual', block: 'Block', hit: 'Hit', jump: 'Jump',
  casts: { Cast: 'Cast', CastUltimate: 'CastUltimate', CastDomain: 'CastDomain' },
};

const ASURA_CLIPS: FighterClipMap = {
  idle: 'MC_Idle', walk: 'MC_Walk', run: 'MC_Run', punch: 'MC_Punch_01', death: 'MC_Death',
  attackH: 'MC_Combo_01', attackV: 'MC_Kick_01', attackThrust: 'MC_Supernatural_Claw',
  attackSpin: 'MC_Spinning_Kick', attackDual: 'MC_Heavy_Attack', block: 'MC_Block',
  blockArms: 'MC_Supernatural_Arms_Defense', dodge: 'MC_Dodge', hit: 'MC_Hit_Light',
  heavyHit: 'MC_Hit_Heavy', jump: 'MC_Jump',
  casts: {
    Cast: 'MC_Special_Attack',
    CastUltimate: 'MC_Special_Charge',
    CastDomain: 'MC_Supernatural_Arms_Attack',
  },
};

const LOOPING_CLIPS: readonly ActionName[] = [
  'Idle', 'Walk', 'Run', 'Block', 'MC_Idle', 'MC_Walk', 'MC_Run', 'MC_Block',
  'MC_Supernatural_Arms_Idle',
];

/** Weapon held in a GLB hand. Tuned by looking at the katana in the hand while idle. */
const GRIP = new THREE.Euler(0.276, 0.01, 2.574);
const GRIP_L = new THREE.Euler(0.276, -0.01, -2.574);

/**
 * Character driven by the animated GLB built in tools/blender/make_fighter.py.
 * Exposes the same API as CharacterRig. Weapons are attached to the
 * forearm_r / forearm_l bones so they follow the hand through every clip.
 * (only: player identity/name stays in ./identity)
 */
export class FighterModel implements AnimatedCharacter {
  readonly root = new THREE.Group();
  readonly displayName: string;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<ActionName, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: ActionName | null = null;
  private castLock: ActionName | null = null;
  private attackWasActive = false;
  private lastAttackPhase = 0;

  private readonly clips: FighterClipMap;
  private readonly rightHandBone: string;
  private readonly leftHandBone: string;

  private handR: THREE.Object3D | null = null;
  private handL: THREE.Object3D | null = null;
  private pendingWeapon: { group: THREE.Group; dual: boolean } | null = null;
  private deathLock = false;

  constructor(
    url = new URL('assets/models/Fighter.glb', document.baseURI).href,
    options: {
      displayName?: string;
      rightHandBone?: string;
      leftHandBone?: string;
      clips?: FighterClipMap;
    } = {},
  ) {
    this.displayName = options.displayName ?? PLAYER_NAME;
    this.rightHandBone = options.rightHandBone ?? 'forearm_r';
    this.leftHandBone = options.leftHandBone ?? 'forearm_l';
    this.clips = options.clips ?? FIGHTER_CLIPS;

    new GLTFLoader().load(
      url,
      (gltf) => {
        const model = gltf.scene;
        model.traverse((o) => {
          if (o instanceof THREE.Mesh) {
            o.castShadow = true;
            o.receiveShadow = false;
          }
        });
        this.root.add(model);

        // Weapon sockets on the hands (end of the forearm bones).
        this.handR = model.getObjectByName(this.rightHandBone) ?? null;
        this.handL = model.getObjectByName(this.leftHandBone) ?? null;

        this.mixer = new THREE.AnimationMixer(model);
        for (const clip of gltf.animations) {
          const name = clip.name as ActionName;
          if (!KNOWN.includes(name as ClipName) && !CAST_CLIPS.includes(name as CastClip)) continue;
          const action = this.mixer.clipAction(clip);
          if (!LOOPING_CLIPS.includes(name)) {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          action.setEffectiveTimeScale(1);
          this.actions.set(name, action);
        }
        this.play(this.clips.idle, 0);
        if (this.pendingWeapon) this.attach(this.pendingWeapon.group, this.pendingWeapon.dual);
      },
      undefined,
      (err) => console.warn('Fighter model failed to load', err),
    );
  }

  equip(weapon: THREE.Group | null, dual: boolean): void {
    this.pendingWeapon = weapon ? { group: weapon, dual } : null;
    if (!weapon) {
      this.clearWeapons();
      return;
    }
    if (this.handR) this.attach(weapon, dual);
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
    weapon.userData.isWeapon = true;
    this.handR.add(weapon);
    weapon.rotation.copy(GRIP);
    weapon.position.set(0, -0.02, 0.02);
    if (dual && this.handL) {
      const second = weapon.clone(true);
      second.userData.isWeapon = true;
      this.handL.add(second);
      second.rotation.copy(GRIP_L);
      second.position.set(0, -0.02, 0.02);
    }
  }

  private play(name: ActionName, fade = 0.12): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    if (name !== this.clips.death && this.deathLock) return;
    this.current?.fadeOut(fade);
    next.reset();
    next.setEffectiveWeight(1);
    next.fadeIn(fade);
    next.play();
    this.current = next;
    this.currentName = name;
    if (name === this.clips.death) this.deathLock = true;
  }

  /** Play a one-shot cast animation, then fall back to the normal state blend. */
  cast(clip: 'Cast' | 'CastUltimate' | 'CastDomain'): boolean {
    const action = this.clips.casts[clip];
    if (!this.actions.has(action)) return false;
    this.castLock = action;
    this.play(action, 0.06);
    return true;
  }

  private attackClip(pose: AnimState['attack']): ActionName {
    if (!pose) return this.clips.punch;
    switch (pose.pose) {
      case 'horizontal': return this.actions.has(this.clips.attackH) ? this.clips.attackH : this.clips.punch;
      case 'vertical': return this.actions.has(this.clips.attackV) ? this.clips.attackV : this.clips.punch;
      case 'thrust': return this.actions.has(this.clips.attackThrust) ? this.clips.attackThrust : this.clips.punch;
      case 'spin': return this.actions.has(this.clips.attackSpin) ? this.clips.attackSpin : this.clips.punch;
      case 'dual': return this.actions.has(this.clips.attackDual) ? this.clips.attackDual : this.clips.punch;
      default: return this.clips.punch;
    }
  }

  update(dt: number, s: AnimState): void {
    if (!this.mixer) return;

    const hitNow = s.hit > 0.35;
    const attackStarted = Boolean(s.attack && (!this.attackWasActive || s.attack.phase < this.lastAttackPhase));
    this.attackWasActive = Boolean(s.attack);
    if (s.attack) this.lastAttackPhase = s.attack.phase;

    if (s.dead > 0.02 || this.deathLock) {
      this.castLock = null;
      this.play(this.clips.death, 0.1);
    } else if (s.dodge && s.dodge > 0.05 && this.clips.dodge && this.actions.has(this.clips.dodge)) {
      this.castLock = null;
      this.play(this.clips.dodge, 0.04);
    } else if (s.attack) {
      this.castLock = null;
      const clip = this.attackClip(s.attack);
      const locked = this.currentName;
      this.play(clip, 0.08);
      if (locked !== clip || attackStarted) {
        // Start the clip so the strike lands on the hit frame mid-animation.
        const action = this.actions.get(clip);
        if (action) {
          if (locked === clip && attackStarted) {
            action.reset();
            action.play();
          }
          action.time = clamp(s.attack.phase, 0, 0.6) * action.getClip().duration;
        }
      }
    } else if (hitNow) {
      this.castLock = null;
      const hitClip = s.hit > 1.1 && this.clips.heavyHit ? this.clips.heavyHit : this.clips.hit;
      if (this.actions.has(hitClip)) this.play(hitClip, 0.08);
    } else if (this.castLock && this.actions.get(this.castLock)?.isRunning()) {
      this.play(this.castLock, 0.04);
    } else if (s.block > 0.05) {
      this.castLock = null;
      const blockClip = s.block > 0.45 && this.clips.blockArms ? this.clips.blockArms : this.clips.block;
      if (this.actions.has(blockClip)) this.play(blockClip, 0.15);
    } else if (!s.grounded && this.actions.has(this.clips.jump)) {
      this.castLock = null;
      this.play(this.clips.jump, 0.15);
    } else if (s.move > 0.15) {
      this.castLock = null;
      // Run clip when sprinting, else walk with a stride matched to speed.
      const run = s.move > 0.8 && this.actions.has(this.clips.run);
      const locomotion = run ? this.clips.run : this.clips.walk;
      this.play(locomotion);
      const walk = this.actions.get(locomotion);
      if (walk && this.currentName === locomotion) {
        walk.timeScale = run ? 0.9 + s.move * 0.5 : 0.7 + s.move * 1.4;
      }
    } else {
      this.castLock = null;
      this.play(this.clips.idle);
    }

    this.mixer.update(dt);
  }

  setFacing(yaw: number): void {
    this.root.rotation.y = yaw;
  }
}

/** Asura uses its retargeted six-arm clips and a separate deform skeleton. */
export class AsuraModel extends FighterModel {
  constructor(url = new URL(ASURA_MODEL, document.baseURI).href) {
    super(url, {
      displayName: 'Asura',
      rightHandBone: 'hand_r',
      leftHandBone: 'hand_l',
      clips: ASURA_CLIPS,
    });
  }
}

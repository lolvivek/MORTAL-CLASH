import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { AnimatedCharacter, AnimState } from './CharacterRig';
import { PLAYER_NAME } from './identity';
import { clamp } from '../utils/math';

type ClipName =
  | 'Idle' | 'Walk' | 'Punch' | 'Death'
  | 'AttackH' | 'AttackV' | 'AttackThrust' | 'AttackSpin' | 'AttackDual'
  | 'Block' | 'Hit' | 'Jump';

const KNOWN: ClipName[] = [
  'Idle', 'Walk', 'Punch', 'Death',
  'AttackH', 'AttackV', 'AttackThrust', 'AttackSpin', 'AttackDual',
  'Block', 'Hit', 'Jump',
];

/** Weapon held in a GLB hand: forward along +Z, slight downward tilt. */
const GRIP = new THREE.Euler(Math.PI / 2 - 0.15, 0, -0.05);
const GRIP_L = new THREE.Euler(Math.PI / 2 - 0.15, 0, 0.05);

/**
 * Character driven by the animated GLB built in tools/blender/make_fighter.py.
 * Exposes the same API as CharacterRig. Weapons are attached to the
 * forearm_r / forearm_l bones so they follow the hand through every clip.
 * (only: player identity/name stays in ./identity)
 */
export class FighterModel implements AnimatedCharacter {
  readonly root = new THREE.Group();
  readonly displayName = PLAYER_NAME;

  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<ClipName, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private currentName: ClipName | null = null;

  private handR: THREE.Object3D | null = null;
  private handL: THREE.Object3D | null = null;
  private pendingWeapon: { group: THREE.Group; dual: boolean } | null = null;
  private deathLock = false;

  constructor(url = new URL('assets/models/Fighter.glb', document.baseURI).href) {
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
        this.handR = model.getObjectByName('forearm_r') ?? null;
        this.handL = model.getObjectByName('forearm_l') ?? null;
        if (this.handR) this.handR.position.y -= 0.26;
        if (this.handL) this.handL.position.y -= 0.26;

        this.mixer = new THREE.AnimationMixer(model);
        for (const clip of gltf.animations) {
          const name = clip.name as ClipName;
          if (!KNOWN.includes(name)) continue;
          const action = this.mixer.clipAction(clip);
          if (name !== 'Idle' && name !== 'Walk' && name !== 'Block') {
            action.setLoop(THREE.LoopOnce, 1);
            action.clampWhenFinished = true;
          }
          action.setEffectiveTimeScale(1);
          this.actions.set(name, action);
        }
        this.play('Idle', 0);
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

  private play(name: ClipName, fade = 0.12): void {
    const next = this.actions.get(name);
    if (!next || next === this.current) return;
    if (name !== 'Death' && this.deathLock) return;
    this.current?.fadeOut(fade);
    next.reset();
    next.setEffectiveWeight(1);
    next.fadeIn(fade);
    next.play();
    this.current = next;
    this.currentName = name;
    if (name === 'Death') this.deathLock = true;
  }

  private attackClip(pose: AnimState['attack']): ClipName {
    if (!pose) return 'Punch';
    switch (pose.pose) {
      case 'horizontal': return this.actions.has('AttackH') ? 'AttackH' : 'Punch';
      case 'vertical': return this.actions.has('AttackV') ? 'AttackV' : 'Punch';
      case 'thrust': return this.actions.has('AttackThrust') ? 'AttackThrust' : 'Punch';
      case 'spin': return this.actions.has('AttackSpin') ? 'AttackSpin' : 'Punch';
      case 'dual': return this.actions.has('AttackDual') ? 'AttackDual' : 'Punch';
      default: return 'Punch';
    }
  }

  update(dt: number, s: AnimState): void {
    if (!this.mixer) return;

    const hitNow = s.hit > 0.35;

    if (s.dead > 0.02 || this.deathLock) {
      this.play('Death', 0.1);
    } else if (s.attack) {
      const clip = this.attackClip(s.attack);
      const locked = this.currentName;
      this.play(clip, 0.08);
      if (locked !== clip) {
        // Start the clip so the strike lands on the hit frame mid-animation.
        const action = this.actions.get(clip);
        if (action) action.time = clamp(s.attack.phase, 0, 0.6) * action.getClip().duration;
      }
    } else if (hitNow && this.actions.has('Hit')) {
      this.play('Hit', 0.08);
    } else if (s.block > 0.05 && this.actions.has('Block')) {
      this.play('Block', 0.15);
    } else if (!s.grounded && this.actions.has('Jump')) {
      this.play('Jump', 0.15);
    } else if (s.move > 0.15) {
      this.play('Walk');
      const walk = this.actions.get('Walk');
      if (walk && this.currentName === 'Walk') walk.timeScale = 0.7 + s.move * 1.4;
    } else {
      this.play('Idle');
    }

    this.mixer.update(dt);
  }

  setFacing(yaw: number): void {
    this.root.rotation.y = yaw;
  }
}

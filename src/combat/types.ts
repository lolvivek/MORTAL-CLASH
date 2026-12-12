import type * as THREE from 'three';

export interface EnemyLike {
  readonly name: string;
  readonly position: THREE.Vector3;
  readonly alive: boolean;
  readonly isDummy: boolean;
  hp: number;
  maxHp: number;
  takeDamage(amount: number, from: THREE.Vector3, knockback: number, heavy: boolean): boolean;
  applyKnockback(dir: THREE.Vector3, force: number): void;
  applyPull(center: THREE.Vector3, strength: number, dt: number): void;
  applySlow(seconds: number): void;
  /** Freeze movement and attacks in place (stasis). */
  applyLock(seconds: number): void;
  stagger(seconds: number): void;
  /** World position used for camera lock and hit effects. */
  focusPoint: THREE.Vector3;
}

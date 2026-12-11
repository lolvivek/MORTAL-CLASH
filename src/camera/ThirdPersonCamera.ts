import * as THREE from 'three';
import { clamp, damp, dampAngle } from '../utils/math';
import { settings } from '../core/Settings';

/**
 * Orbit-follow camera with collision, lock-on and shake.
 * The camera never snaps: all motion is damped, input is applied to yaw/pitch.
 */
export class ThirdPersonCamera {
  readonly camera: THREE.PerspectiveCamera;
  yaw = 0;
  pitch = 0.22;
  distance = 6.4;
  targetDistance = 6.4;
  locked = false;
  lockTarget: THREE.Vector3 | null = null;

  private pivot = new THREE.Vector3(0, 1.6, 0);
  private smoothedPivot = new THREE.Vector3(0, 1.6, 0);
  private raycaster = new THREE.Raycaster();
  private occluders: THREE.Object3D[] = [];
  private trauma = 0;
  private shakeTime = 0;
  private shakeOffset = new THREE.Vector3();
  private kick = new THREE.Vector3();
  private kickVel = new THREE.Vector3();
  private rollOffset = 0;
  private desired = new THREE.Vector3();
  private lookAt = new THREE.Vector3();

  constructor(camera: THREE.PerspectiveCamera) {
    this.camera = camera;
  }

  setOccluders(objects: THREE.Object3D[]): void {
    this.occluders = objects;
  }

  look(dx: number, dy: number): void {
    const sens = settings.value.cameraSensitivity * 0.0023;
    this.yaw -= dx * sens;
    const invert = settings.value.invertY ? -1 : 1;
    this.pitch = clamp(this.pitch + dy * sens * invert, -0.42, 1.1);
    if (this.locked) this.locked = false;
  }

  toggleLock(position: THREE.Vector3 | null): boolean {
    if (this.locked || !position) {
      this.locked = false;
      this.lockTarget = null;
      return false;
    }
    this.locked = true;
    this.lockTarget = position;
    return true;
  }

  clearLock(): void {
    this.locked = false;
    this.lockTarget = null;
  }

  /** Add impact energy. Values stay 0..1 and decay on their own. */
  addShake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  /**
   * Push the camera along a direction for one impact (a "punch"), then let a
   * spring pull it back. Direction is in world space and does not rotate.
   */
  addKick(dir: THREE.Vector3, amount: number): void {
    this.kickVel.addScaledVector(dir, amount);
  }

  forward(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
  }

  right(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
  }

  update(dt: number, targetPos: THREE.Vector3, sprinting: boolean): void {
    // Portrait phones have a narrow horizontal view: pull back to keep the
    // character and its surroundings in frame.
    const base = this.camera.aspect < 1 ? 8.6 : 6.4;
    this.targetDistance = sprinting ? base + 0.7 : base;
    this.distance = damp(this.distance, this.targetDistance, 3, dt);

    this.pivot.set(targetPos.x, targetPos.y + 1.55, targetPos.z);
    this.smoothedPivot.x = damp(this.smoothedPivot.x, this.pivot.x, 14, dt);
    this.smoothedPivot.y = damp(this.smoothedPivot.y, this.pivot.y, 11, dt);
    this.smoothedPivot.z = damp(this.smoothedPivot.z, this.pivot.z, 14, dt);

    if (this.locked && this.lockTarget) {
      const dx = this.lockTarget.x - this.smoothedPivot.x;
      const dz = this.lockTarget.z - this.smoothedPivot.z;
      const want = Math.atan2(-dx, -dz);
      this.yaw = dampAngle(this.yaw, want, 9, dt);
      const dist = Math.hypot(dx, dz);
      this.pitch = damp(this.pitch, clamp(0.16 + (2 - dist) * 0.03, 0.05, 0.42), 4, dt);
    }

    const cp = Math.cos(this.pitch);
    const offsetX = Math.sin(this.yaw) * cp * this.distance;
    const offsetY = Math.sin(this.pitch) * this.distance + 0.35;
    const offsetZ = Math.cos(this.yaw) * cp * this.distance;

    this.desired.set(
      this.smoothedPivot.x + offsetX,
      this.smoothedPivot.y + offsetY,
      this.smoothedPivot.z + offsetZ,
    );

    // Collision: pull the camera in front of the nearest wall.
    const dir = this.desired.clone().sub(this.smoothedPivot);
    const dist = dir.length();
    dir.normalize();
    let allowed = dist;
    if (this.occluders.length) {
      this.raycaster.set(this.smoothedPivot, dir);
      this.raycaster.far = dist;
      const hits = this.raycaster.intersectObjects(this.occluders, true);
      if (hits.length > 0) allowed = Math.max(1.1, hits[0].distance - 0.35);
    }
    this.desired.copy(this.smoothedPivot).addScaledVector(dir, allowed);

    // Ground clamp so the camera cannot go under the arena.
    this.desired.y = Math.max(0.55, this.desired.y);

    // Spring kick: gives heavy hits a directional punch instead of plain buzz.
    this.kickVel.addScaledVector(this.kick, -78 * dt);
    this.kickVel.multiplyScalar(Math.max(0, 1 - 11 * dt));
    this.kick.addScaledVector(this.kickVel, dt);
    if (this.kick.lengthSq() > 0.36) this.kick.setLength(0.6);

    this.camera.position.copy(this.desired).add(this.kick);

    // Shake: smooth layered waves, scaled by trauma squared. Weak hits stay
    // quiet, strong hits kick hard, and nothing jitters every frame.
    this.shakeTime += dt;
    if (this.trauma > 0.002) {
      // Power 1.5 keeps small hits as a tick and lets big hits tower over them,
      // without the near-zero result that squaring gives a light hit.
      const s = this.trauma * Math.sqrt(this.trauma);
      const t = this.shakeTime;
      this.shakeOffset.set(
        (Math.sin(t * 91.7) * 0.6 + Math.sin(t * 47.3 + 1.7) * 0.4) * 0.5 * s,
        (Math.sin(t * 73.1 + 2.1) * 0.6 + Math.sin(t * 39.9) * 0.4) * 0.4 * s,
        (Math.sin(t * 61.3 + 0.7) * 0.6 + Math.sin(t * 53.1) * 0.4) * 0.3 * s,
      );
      this.camera.position.add(this.shakeOffset);
      this.rollOffset = (Math.sin(t * 37.1) * 0.7 + Math.sin(t * 59.3) * 0.3) * 0.05 * s;
      this.trauma = Math.max(0, this.trauma - dt * 2.1);
    } else {
      this.shakeOffset.multiplyScalar(Math.max(0, 1 - 12 * dt));
      this.rollOffset = damp(this.rollOffset, 0, 8, dt);
    }

    this.lookAt.copy(this.smoothedPivot);
    if (this.locked && this.lockTarget) this.lookAt.lerp(this.lockTarget, 0.16);
    this.camera.lookAt(this.lookAt);
    this.camera.rotation.z += this.rollOffset;
  }

  snapBehind(playerPos: THREE.Vector3, facingYaw: number): void {
    this.yaw = facingYaw + Math.PI;
    this.pitch = 0.22;
    this.smoothedPivot.set(playerPos.x, playerPos.y + 1.55, playerPos.z);
    this.clearLock();
  }
}

import RAPIER from '@dimforge/rapier3d-compat';

export interface StaticCollider {
  kind: 'box' | 'ball';
  position: [number, number, number];
  size?: [number, number, number];
  radius?: number;
  rotationY?: number;
}

/**
 * Rapier wrapper. The arena uses static colliders; the player uses a
 * kinematic character controller (autostep + ground snapping).
 */
export class Physics {
  world: RAPIER.World | null = null;
  ready = false;

  async init(): Promise<void> {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -26, z: 0 });
    this.ready = true;
  }

  addStatic(col: StaticCollider): void {
    if (!this.world) return;
    let desc: RAPIER.ColliderDesc;
    if (col.kind === 'ball') {
      desc = RAPIER.ColliderDesc.ball(col.radius ?? 1);
    } else {
      const s = col.size ?? [1, 1, 1];
      desc = RAPIER.ColliderDesc.cuboid(s[0] / 2, s[1] / 2, s[2] / 2);
    }
    desc.setTranslation(col.position[0], col.position[1], col.position[2]);
    if (col.rotationY) {
      const h = col.rotationY / 2;
      desc.setRotation({ x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) });
    }
    this.world.createCollider(desc);
  }

  step(dt: number): void {
    if (!this.world) return;
    this.world.timestep = Math.min(dt, 1 / 30);
    this.world.step();
  }

  get RAPIER(): typeof RAPIER {
    return RAPIER;
  }
}

export { RAPIER };

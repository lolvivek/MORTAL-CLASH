/**
 * Briefly freezes gameplay when a hit lands. This is the cheapest way to make
 * an impact read as heavy: the eye sees the contact pose held for a few frames.
 * Game time is scaled down, not stopped, so animation still creeps forward and
 * the result looks like a freeze-frame, not a stutter.
 */
export class HitStop {
  private remaining = 0;
  private scale = 0.04;

  request(seconds: number, scale = 0.04): void {
    if (seconds <= 0) return;
    // Never shorten a freeze that is already running from a bigger hit.
    if (seconds >= this.remaining) {
      this.remaining = seconds;
      this.scale = scale;
    }
  }

  clear(): void {
    this.remaining = 0;
  }

  get active(): boolean {
    return this.remaining > 0;
  }

  /** Returns the game-time step for this frame (0 < step << dt while frozen). */
  consume(dt: number): number {
    if (this.remaining <= 0) return dt;
    this.remaining = Math.max(0, this.remaining - dt);
    return dt * this.scale;
  }
}

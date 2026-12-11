import { clamp, type Vec2 } from '../../lib/math';

/**
 * Exponential moving average for a 2D point, with an alpha that grows with
 * speed: still hands get heavy smoothing (no jitter), fast moves get little
 * (no lag). A cheap take on the One Euro filter.
 */
export class PointSmoother {
  private value: Vec2 | null = null;
  private lastTime = 0;

  constructor(
    private readonly minAlpha = 0.25,
    private readonly maxAlpha = 0.85,
    /** Speed (units per second) at which alpha reaches maxAlpha. */
    private readonly fastSpeed = 3,
  ) {}

  next(x: number, y: number, time: number): Vec2 {
    if (!this.value) {
      this.value = { x, y };
      this.lastTime = time;
      return { ...this.value };
    }
    const dt = Math.max((time - this.lastTime) / 1000, 1e-3);
    this.lastTime = time;
    const speed = Math.hypot(x - this.value.x, y - this.value.y) / dt;
    const alpha = clamp(
      this.minAlpha + (this.maxAlpha - this.minAlpha) * (speed / this.fastSpeed),
      this.minAlpha,
      this.maxAlpha,
    );
    this.value.x += (x - this.value.x) * alpha;
    this.value.y += (y - this.value.y) * alpha;
    return { ...this.value };
  }

  reset() {
    this.value = null;
  }
}

/** EMA for an angle, unwrapping across the ±PI boundary. */
export class AngleSmoother {
  private value: number | null = null;

  constructor(private readonly alpha = 0.35) {}

  next(angle: number): number {
    if (this.value === null) {
      this.value = angle;
      return angle;
    }
    let delta = angle - this.value;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    this.value += delta * this.alpha;
    return this.value;
  }

  reset() {
    this.value = null;
  }
}

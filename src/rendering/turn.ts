import type { Direction } from '../domain/model.ts';

const heading: Record<Direction, number> = {
  right: 0,
  down: Math.PI / 2,
  left: Math.PI,
  up: -Math.PI / 2,
};

/** Visual-only turn duration; provisional until frame-by-frame footage can calibrate it. */
export const provisionalHeadTurnSeconds = 0.09;

export class HeadTurnPresentation {
  private direction: Direction | null = null;
  private from = 0;
  private to = 0;
  private startedAt = 0;

  angle(direction: Direction, nowSeconds: number): number {
    if (this.direction === null) {
      this.direction = direction;
      this.from = this.to = heading[direction];
      return this.to;
    }
    if (direction !== this.direction) {
      const current = this.interpolated(nowSeconds);
      const target = heading[direction];
      const shortest = Math.atan2(Math.sin(target - current), Math.cos(target - current));
      this.from = current;
      this.to = current + shortest;
      this.startedAt = nowSeconds;
      this.direction = direction;
    }
    return this.interpolated(nowSeconds);
  }

  private interpolated(nowSeconds: number): number {
    const progress = Math.max(0, Math.min(1, (nowSeconds - this.startedAt) / provisionalHeadTurnSeconds));
    const eased = 1 - (1 - progress) ** 3;
    return this.from + (this.to - this.from) * eased;
  }
}

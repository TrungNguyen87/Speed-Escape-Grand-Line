/**
 * Turns raw steering into lane-aware movement for a person at the controls:
 * a tap (or flick) hops exactly one lane, holding steers freely, and letting go settles the
 * runner into the nearest lane ahead. It only shapes input, so the physics the verification bot
 * relies on stays untouched.
 */
import { LANES, LANE_W, TICK } from './sim/constants';
import { laneCenterX } from './sim/world';

/** Steering below this counts as letting go. */
const DEAD = 0.12;
/** A press shorter than this is a tap. */
const TAP_SECONDS = 0.22;

const clampLane = (lane: number) => Math.max(0, Math.min(LANES - 1, lane));
const laneOf = (x: number) => clampLane(Math.round((x - laneCenterX(0)) / LANE_W));
/** The first lane centre clearly to one side of x, so a runner between two lanes moves half a lane, not one and a half. */
const laneBeyond = (x: number, dir: number) => clampLane((dir > 0 ? Math.ceil : Math.floor)((x + dir * 0.3 - laneCenterX(0)) / LANE_W));

export class LaneAssist {
  private dir = 0;
  private held = 0;
  private peak = 0;
  private from = 0;
  private target: number | null = null;

  reset(): void {
    this.dir = 0;
    this.target = null;
  }

  /** `raw` is the player's steering in world space (-1..1); returns the steering to apply. */
  apply(raw: number, x: number, vx: number, sliding: boolean): number {
    const dir = raw > DEAD ? 1 : raw < -DEAD ? -1 : 0;
    if (dir !== 0) {
      if (dir !== this.dir) {
        this.dir = dir;
        this.held = 0;
        this.peak = 0;
        // chaining taps: count from the lane already being travelled to
        this.from = this.target ?? x;
      }
      this.held += TICK;
      this.peak = Math.max(this.peak, Math.abs(raw));
      this.target = null;
      return raw;
    }

    if (this.dir !== 0) {
      // just let go: choose the lane to settle in, never drifting back against the press
      const stop = x + vx / 16;
      let lane = laneOf(stop);
      if ((laneCenterX(lane) - stop) * this.dir < -LANE_W * 0.3) lane = clampLane(lane + this.dir);
      if (this.held < TAP_SECONDS && this.peak > 0.45) {
        // a tap means the very next lane along, unless the runner has clearly gone past it
        const next = laneBeyond(this.from, this.dir);
        if ((stop - laneCenterX(next)) * this.dir < LANE_W * 0.75) lane = next;
      }
      this.target = laneCenterX(lane);
      this.dir = 0;
    }

    // ice keeps its own momentum
    if (this.target === null || sliding) return 0;
    const gap = this.target - x;
    if (Math.abs(gap) < 0.02 && Math.abs(vx) < 0.2) return 0;
    return Math.max(-1, Math.min(1, gap * 0.55));
  }
}

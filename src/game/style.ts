/**
 * Spots skilful passes (clean jumps, slides and close calls) so the game can reward them.
 * It only watches the runner: nothing here changes how a hazard hits.
 */
import { obstacleHits, slashZ } from './sim/collision';
import { BARRICADE_H, HIGH_BEAM_BOTTOM, HIGH_BEAM_TOP, LOW_BARRIER_H, PLAYER_RADIUS, SLASH_HEIGHT } from './sim/constants';
import { runnerHeight, type RunnerState } from './sim/runner';
import type { SimWorld } from './sim/world';

export interface StyleMove {
  label: string;
  color: string;
}

const CLOSE: StyleMove = { label: 'CLOSE CALL', color: '#fbbf24' };
const JUMP: StyleMove = { label: 'NICE JUMP', color: '#7dd3fc' };
const SLIDE: StyleMove = { label: 'SMOOTH SLIDE', color: '#6ee7b7' };
const SKY: StyleMove = { label: 'SKY HIGH', color: '#c4b5fd' };

export class StyleTracker {
  private readonly marks = new Map<number, StyleMove>();
  private readonly done = new Set<number>();

  reset(): void {
    this.marks.clear();
    this.done.clear();
  }

  /** Call once per tick, after the runner has moved. Returns a move the moment a hazard is behind. */
  update(s: RunnerState, world: SimWorld): StyleMove | null {
    const here = world.chunkIndexAt(s.z);
    const y0 = s.y;
    const y1 = s.y + runnerHeight(s);
    let earned: StyleMove | null = null;
    for (let i = here - 1; i <= here + 1; i++) {
      for (const o of world.obstaclesIn(i) ?? []) {
        if (this.done.has(o.id) || world.disabled.has(o.id)) continue;
        const ahead = s.z - (o.kind === 'TIDAL_SLASH' ? slashZ(o, s.z) : o.z);
        if (ahead > 5) continue;
        if (ahead < -1.6) {
          this.done.add(o.id);
          earned = this.marks.get(o.id) ?? earned;
          continue;
        }
        // flying, dashing or freshly shielded runners earn nothing
        if (s.invuln > 0 || s.cannonT > 0) continue;
        if (Math.abs(ahead) < 0.4 && Math.abs(s.x - o.x) < o.width * 0.5) {
          if (o.kind === 'LOW_BARRIER' && y0 >= LOW_BARRIER_H) this.marks.set(o.id, JUMP);
          else if (o.kind === 'BARRICADE' && y0 >= BARRICADE_H) this.marks.set(o.id, JUMP);
          else if (o.kind === 'TIDAL_SLASH' && y0 >= SLASH_HEIGHT) this.marks.set(o.id, JUMP);
          else if (o.kind === 'HIGH_BEAM' && y1 <= HIGH_BEAM_BOTTOM) this.marks.set(o.id, SLIDE);
          else if (o.kind === 'HIGH_BEAM' && y0 >= HIGH_BEAM_TOP) this.marks.set(o.id, SKY);
        }
        // a hit test with a wider body: it would have touched with just a little less room
        if (!this.marks.has(o.id) && o.kind !== 'BIRDCAGE_CURTAIN' && obstacleHits(o, s.t, s.x, s.z, y0 - 0.35, y1 + 0.35, PLAYER_RADIUS + 0.55)) {
          this.marks.set(o.id, CLOSE);
        }
      }
    }
    return earned;
  }
}

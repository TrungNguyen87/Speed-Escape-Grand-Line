/** First-time prompts: say what to do the first time each kind of hazard comes up. */
import { SLICE_LEN } from './sim/constants';
import type { RunnerState } from './sim/runner';
import { Tile, type ObstacleKind } from './sim/types';
import type { SimWorld } from './sim/world';

export interface Lesson {
  key: string;
  title: string;
  /** How to do it with a keyboard, and with a touch screen. */
  keys: string;
  touch: string;
}

const jumpIt = { keys: 'Press Space or W', touch: 'Tap or swipe up' };
const slideIt = { keys: 'Press S or ↓', touch: 'Swipe down' };
const steer = { keys: 'A / D changes lane', touch: 'Flick or drag sideways' };

const lesson = (key: string, title: string, how: { keys: string; touch: string }): Lesson => ({ key, title, ...how });

const GAP = lesson('gap', 'JUMP THE GAP', { keys: 'Space, then Space again in mid-air', touch: 'Swipe up, then again in mid-air' });
const LAVA = lesson('lava', 'MAGMA AHEAD', { keys: 'Jump it or steer around', touch: 'Jump it or steer around' });
const BLAST = lesson('blast', 'BLAST ZONE · GET OUT OF THE RING', steer);

const HAZARDS: Record<ObstacleKind, Lesson> = {
  LOW_BARRIER: lesson('low', 'JUMP THE BARRIER', jumpIt),
  HIGH_BEAM: lesson('beam', 'SLIDE UNDER', slideIt),
  BARRICADE: lesson('crate', 'GO AROUND THE RED X', { keys: 'A / D changes lane · Shift smashes through', touch: 'Flick sideways · BURST smashes through' }),
  ROLLING_BOULDER: lesson('boulder', 'DODGE THE BOULDER', steer),
  SWINGING_GATE: lesson('gate', 'TIME THE SWINGING GATE', steer),
  SPINNING_BLADE: lesson('blade', 'SPINNING BLADE', { keys: 'Slide under it or jump over', touch: 'Slide under it or jump over' }),
  LASER_SWEEP: lesson('laser', 'LASER SWEEP', { keys: 'Slide under or jump over while lit', touch: 'Slide under or jump over while lit' }),
  BIRDCAGE_CURTAIN: lesson('curtain', 'RUN THROUGH THE OPENING', steer),
  TIDAL_SLASH: lesson('slash', 'INCOMING SLASH · JUMP IT', jumpIt),
  CANNONBALL_AOE: BLAST,
  MAGMA_FIST_AOE: BLAST,
  LIGHTNING_AOE: BLAST,
};

/** The nearest unfamiliar danger in the runner's path, if one is close enough to talk about. */
export function nextLesson(world: SimWorld, s: RunnerState, seen: ReadonlySet<string>): Lesson | null {
  const reach = Math.max(13, s.speed * 0.95);
  for (let d = 5; d <= reach; d += SLICE_LEN * 0.5) {
    const tile = world.tileAt(s.x, s.z - d);
    if (tile === Tile.GAP && !seen.has(GAP.key)) return GAP;
    if (tile === Tile.LAVA && !seen.has(LAVA.key)) return LAVA;
  }
  const here = world.chunkIndexAt(s.z);
  for (let i = here; i <= here + 1; i++) {
    for (const o of world.obstaclesIn(i) ?? []) {
      const ahead = s.z - o.z;
      if (ahead < 5 || ahead > reach || world.disabled.has(o.id)) continue;
      const found = HAZARDS[o.kind];
      if (seen.has(found.key)) continue;
      const span = Math.max(o.width * 0.5, o.radius) + o.amplitude + 1.4;
      if (o.kind === 'BIRDCAGE_CURTAIN' || Math.abs(s.x - o.x) < span) return found;
    }
  }
  return null;
}

/**
 * Stage 5: rhythm-based obstacle placement (after Smith et al., "Launchpad") with a Markov
 * combo composer. Beats are spaced in *time* at the level's run speed, each beat asks for a
 * verb (jump / slide / dodge), and a Markov chain picks an obstacle that demands it.
 */
import { FIRST_APPEARS } from '../sagas';
import { CHUNK_LEN, LANES, LANE_W, SLICES, SLICE_LEN, TRACK_WIDTH } from '../sim/constants';
import type { Rng } from '../sim/rng';
import type { ChunkArchetype, Obstacle, ObstacleKind } from '../sim/types';
import { laneCenterX } from '../sim/world';

export type Verb = 'J' | 'S' | 'D';

const VERB_CHAIN: Record<Verb, [Verb, number][]> = {
  J: [['J', 0.22], ['S', 0.34], ['D', 0.44]],
  S: [['J', 0.42], ['S', 0.16], ['D', 0.42]],
  D: [['J', 0.36], ['S', 0.26], ['D', 0.38]],
};

const VERB_KINDS: Record<Verb, [ObstacleKind, number][]> = {
  J: [
    ['LOW_BARRIER', 1],
    ['ROLLING_BOULDER', 0.3],
    ['TIDAL_SLASH', 0.8],
  ],
  S: [
    ['HIGH_BEAM', 1],
    ['LASER_SWEEP', 0.9],
  ],
  D: [
    ['BARRICADE', 0.7],
    ['ROLLING_BOULDER', 0.9],
    ['SWINGING_GATE', 1],
    ['SPINNING_BLADE', 0.8],
    ['BIRDCAGE_CURTAIN', 0.8],
    ['CANNONBALL_AOE', 0.8],
    ['MAGMA_FIST_AOE', 0.8],
    ['LIGHTNING_AOE', 0.8],
  ],
};

/** Favoured follow-ups that make readable combos. */
const COMBOS: Partial<Record<ObstacleKind, ObstacleKind[]>> = {
  LOW_BARRIER: ['HIGH_BEAM', 'CANNONBALL_AOE', 'SWINGING_GATE'],
  HIGH_BEAM: ['LOW_BARRIER', 'ROLLING_BOULDER'],
  BARRICADE: ['LOW_BARRIER', 'HIGH_BEAM'],
  ROLLING_BOULDER: ['SWINGING_GATE', 'CANNONBALL_AOE', 'ROLLING_BOULDER'],
  SWINGING_GATE: ['ROLLING_BOULDER', 'LIGHTNING_AOE', 'TIDAL_SLASH'],
  SPINNING_BLADE: ['LIGHTNING_AOE', 'BIRDCAGE_CURTAIN', 'SWINGING_GATE'],
  LASER_SWEEP: ['MAGMA_FIST_AOE', 'ROLLING_BOULDER', 'TIDAL_SLASH'],
  BIRDCAGE_CURTAIN: ['TIDAL_SLASH', 'SWINGING_GATE', 'MAGMA_FIST_AOE'],
  CANNONBALL_AOE: ['ROLLING_BOULDER', 'SWINGING_GATE', 'TIDAL_SLASH'],
  MAGMA_FIST_AOE: ['SPINNING_BLADE', 'LASER_SWEEP', 'ROLLING_BOULDER'],
  LIGHTNING_AOE: ['SPINNING_BLADE', 'BIRDCAGE_CURTAIN', 'CANNONBALL_AOE'],
  TIDAL_SLASH: ['ROLLING_BOULDER', 'LASER_SWEEP', 'SWINGING_GATE'],
};

const UNIVERSAL: ObstacleKind[] = ['LOW_BARRIER', 'HIGH_BEAM', 'BARRICADE'];

/** Lower priority is removed first when the solver has to repair a chunk. */
const PRIORITY: Record<ObstacleKind, number> = {
  BARRICADE: 1,
  CANNONBALL_AOE: 1,
  MAGMA_FIST_AOE: 1,
  LIGHTNING_AOE: 1,
  TIDAL_SLASH: 2,
  ROLLING_BOULDER: 2,
  LASER_SWEEP: 2,
  SWINGING_GATE: 3,
  SPINNING_BLADE: 3,
  HIGH_BEAM: 4,
  LOW_BARRIER: 4,
  BIRDCAGE_CURTAIN: 5,
};

export interface Zone {
  from: number;
  to: number;
  /** Only forbid head-height hazards (e.g. right after a chasm, while still airborne). */
  highOnly?: boolean;
}

/** Cross-chunk memory so combos and spacing carry over chunk borders. */
export interface RhythmMemory {
  verb: Verb;
  sameVerbCount: number;
  kind: ObstacleKind | null;
  lastZ: number;
}

export function createRhythmMemory(): RhythmMemory {
  return { verb: 'D', sameVerbCount: 0, kind: null, lastZ: 1000 };
}

export interface RhythmRequest {
  levelId: number;
  pressure: number;
  envelope: number;
  archetype: ChunkArchetype;
  minSpeed: number;
  pool: ObstacleKind[];
  z0: number;
  golden: number[];
  zones: Zone[];
  nextId: () => number;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function beatSeconds(pressure: number, envelope: number): number {
  return lerp(1.15, 0.36, clamp(pressure, 0, 1.05)) / Math.pow(clamp(envelope, 0.45, 1.3), 0.8);
}

function chooseVerb(req: RhythmRequest, mem: RhythmMemory, rng: Rng): Verb {
  let verb = rng.weighted(VERB_CHAIN[mem.verb]);
  if (req.levelId < FIRST_APPEARS.HIGH_BEAM && verb === 'S') verb = 'J';
  if (verb === mem.verb && mem.sameVerbCount >= 2) verb = verb === 'D' ? 'J' : 'D';
  return verb;
}

function chooseKind(req: RhythmRequest, verb: Verb, mem: RhythmMemory, rng: Rng): ObstacleKind | null {
  const options: [ObstacleKind, number][] = [];
  for (const [kind, base] of VERB_KINDS[verb]) {
    const signature = req.pool.includes(kind);
    if (!signature && !UNIVERSAL.includes(kind)) continue;
    if (FIRST_APPEARS[kind] > req.levelId) continue;
    let w = base * (signature ? 2.2 : 1);
    if (mem.kind && COMBOS[mem.kind]?.includes(kind)) w *= 1.8;
    if (kind === mem.kind) w *= 0.45;
    options.push([kind, w]);
  }
  return options.length ? rng.weighted(options) : null;
}

function spanOnLane(lane: number, k: number, rng: Rng): { x: number; width: number } {
  const start = clamp(lane - rng.int(0, k - 1), 0, LANES - k);
  return { x: -TRACK_WIDTH / 2 + (start + k / 2) * LANE_W, width: k * LANE_W - 0.2 };
}

function makeObstacle(kind: ObstacleKind, z: number, lane: number, req: RhythmRequest, rng: Rng): Obstacle {
  const p = clamp(req.pressure, 0, 1.05);
  const o: Obstacle = {
    id: req.nextId(),
    kind,
    x: 0,
    z,
    width: 0,
    radius: 0,
    speed: 0,
    phase: rng.range(0, Math.PI * 2),
    amplitude: 0,
    priority: PRIORITY[kind],
  };
  switch (kind) {
    case 'LOW_BARRIER':
    case 'HIGH_BEAM': {
      const k = clamp(Math.round(1.6 + p * 3.6 + rng.range(-0.8, 0.8)), 2, 6);
      Object.assign(o, spanOnLane(lane, k, rng));
      break;
    }
    case 'BARRICADE': {
      const k = rng.chance(p * 0.6) ? 2 : 1;
      Object.assign(o, spanOnLane(lane, k, rng));
      break;
    }
    case 'ROLLING_BOULDER':
      o.radius = 1.12;
      o.width = 2.24;
      o.amplitude = TRACK_WIDTH * 0.36;
      o.speed = rng.range(1.5, 2.3) * (1 + p * 0.55);
      break;
    case 'SWINGING_GATE':
      o.width = 4.6;
      o.amplitude = TRACK_WIDTH * 0.3;
      o.speed = rng.range(1.3, 2.1) * (1 + p * 0.5);
      break;
    case 'SPINNING_BLADE':
      o.x = rng.pick([-2.4, 0, 2.4]);
      o.radius = 3.2;
      o.width = 6.4;
      o.speed = rng.range(1.7, 2.6) * (1 + p * 0.45) * (rng.chance(0.5) ? 1 : -1);
      break;
    case 'LASER_SWEEP':
      o.width = TRACK_WIDTH;
      o.speed = rng.range(1.6, 2.4) * (1 + p * 0.3);
      break;
    case 'BIRDCAGE_CURTAIN': {
      const shift = rng.chance(Math.max(0, p - 0.4)) ? rng.pick([-1, 1]) : 0;
      o.x = laneCenterX(clamp(lane + shift, 0, LANES - 1));
      o.width = LANE_W * (1.65 - p * 0.35);
      break;
    }
    case 'TIDAL_SLASH':
      o.x = laneCenterX(lane);
      o.width = 3.4;
      o.radius = 1.4;
      break;
    default:
      // telegraphed blast zones
      o.x = clamp(laneCenterX(lane) + rng.range(-0.9, 0.9), -TRACK_WIDTH / 2 + 1, TRACK_WIDTH / 2 - 1);
      o.radius = (kind === 'MAGMA_FIST_AOE' ? 2.3 : kind === 'LIGHTNING_AOE' ? 1.85 : 2.05) + p * 0.35;
      o.width = o.radius * 2;
  }
  return o;
}

export function composeRhythm(req: RhythmRequest, mem: RhythmMemory, rng: Rng): Obstacle[] {
  const out: Obstacle[] = [];
  if (req.archetype === 'START_DOCK' || req.archetype === 'FINISH_PIER') return out;

  const beat = Math.max(4.2, req.minSpeed * beatSeconds(req.pressure, req.envelope));
  const minSpacing = Math.max(3.8, req.minSpeed * 0.24);
  const style = rng.weighted<'regular' | 'swing' | 'gallop'>([
    ['regular', 0.5],
    ['swing', 0.25],
    ['gallop', 0.25],
  ]);
  const comboChance = req.archetype === 'BOSS_PRESSURE' ? req.pressure * 0.55 : req.pressure * 0.3;

  const place = (d: number) => {
    const z = req.z0 - d;
    if (mem.lastZ - z < minSpacing) return;
    const verb = chooseVerb(req, mem, rng);
    const kind = chooseKind(req, verb, mem, rng);
    if (!kind) return;
    const high = kind === 'HIGH_BEAM' || kind === 'LASER_SWEEP';
    for (const zone of req.zones) {
      if (d >= zone.from && d <= zone.to && (!zone.highOnly || high)) return;
    }
    const row = clamp(Math.floor(d / SLICE_LEN), 0, SLICES - 1);
    out.push(makeObstacle(kind, z, req.golden[row], req, rng));
    mem.sameVerbCount = verb === mem.verb ? mem.sameVerbCount + 1 : 1;
    mem.verb = verb;
    mem.kind = kind;
    mem.lastZ = z;
  };

  let d = 3.6 + rng.range(0, beat * 0.6);
  let i = 0;
  while (d < CHUNK_LEN - 2.4) {
    place(d);
    if (rng.chance(comboChance)) {
      const extra = d + Math.max(minSpacing, beat * 0.45);
      if (extra < CHUNK_LEN - 2.4) place(extra);
    }
    const swing = style === 'swing' ? (i % 2 === 0 ? 0.75 : 1.25) : style === 'gallop' ? (i % 2 === 0 ? 0.6 : 1.4) : 1;
    d += beat * swing * rng.range(0.92, 1.08);
    i++;
  }
  return out;
}

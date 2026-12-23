/**
 * The 6-stage hybrid generator: seed hash -> Spelunky-style chunk grammar and templates ->
 * Wave Function Collapse -> simplex/cellular-automata terrain -> rhythm + Markov obstacles ->
 * physics-bot verification with genetic repair. Same inputs always give the same level.
 */
import {
  FIRST_APPEARS,
  calcCourseLengthMeters,
  calcMinSpeed,
  calcPressure,
  calcWaveVelocity,
  getActInfo,
  getSagaConfig,
} from '../sagas';
import { CHUNK_LEN, LANES, SLICES, SLICE_LEN } from '../sim/constants';
import { createRng, hashSeed, type Rng } from '../sim/rng';
import { NO_HIT, createRunnerConfig, createRunnerState, stepRunner, type RunnerConfig, type RunnerState } from '../sim/runner';
import { Tile, type Chunk, type ChunkArchetype, type DevilFruitType, type LevelObject } from '../sim/types';
import { SimWorld, laneCenterX } from '../sim/world';
import type { SagaConfig, TileKind } from '../types';
import { createSimplex2D, organicPatches } from './noise';
import { composeRhythm, createRhythmMemory, type RhythmMemory, type Zone } from './rhythm';
import { controlsFromByte, makeControls, solve, type SolveResult } from './solver';
import { eligibleTemplates, type Template } from './templates';
import { collapse, type WfcCell } from './wfc';

export interface Level {
  id: number;
  saga: SagaConfig;
  actIndex: number;
  actName: string;
  isMilestone: boolean;
  isFinale: boolean;
  seed: number;
  variant: number;
  pressure: number;
  chunks: Chunk[];
  numChunks: number;
  /** World units from the start line to the finish pier. */
  length: number;
  totalMeters: number;
  parTime: number;
  minSpeed: number;
  waveSpeed: number;
  /** The verification bot's inputs, one byte per tick. */
  tape: Uint8Array;
  repairs: number;
  stripped: number;
  verified: boolean;
}

export interface GenerateOptions {
  /** Alternative layout for the same level (chosen by difficulty calibration). */
  variant?: number;
  pressureAdjust?: number;
  salt?: number;
}

export interface ChunkSpec {
  index: number;
  archetype: ChunkArchetype;
  levelId: number;
  saga: SagaConfig;
  pressure: number;
  /** Tension-release multiplier within the level. */
  envelope: number;
  minSpeed: number;
  seed: number;
  milestonePoneglyph?: boolean;
  checkpoint?: boolean;
}

const TILE_ID: Record<TileKind, Tile> = {
  SOLID_DECK: Tile.SOLID,
  GAP: Tile.GAP,
  ICE: Tile.ICE,
  LAVA: Tile.LAVA,
  QUICKSAND: Tile.QUICKSAND,
  CRUMBLE: Tile.CRUMBLE,
  SEA_PRISM: Tile.SEA_PRISM,
  BOOST_PAD: Tile.BOOST,
};

const FRUITS: DevilFruitType[] = ['RUBBER', 'FLAME', 'ICE', 'LIGHT'];

/**
 * How far before a chunk border the bot's run is committed. Hazards of the next chunk can reach
 * back across the border (spinning blades, tidal slashes), so the tail is re-solved together with it.
 */
const COMMIT_MARGIN = 11;

export const ENVELOPE: Record<ChunkArchetype, number> = {
  START_DOCK: 0.3,
  SPEED_STRAIGHT: 0.7,
  GAUNTLET_WEAVE: 1,
  GAP_PARKOUR: 0.85,
  SPLIT_DECISION: 0.9,
  BOSS_PRESSURE: 1.2,
  BREATHER: 0.55,
  FINISH_PIER: 0.3,
};

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Spelunky-style pacing grammar: tension/release phrases between the start dock and finish pier. */
export function buildSequence(numChunks: number, levelId: number, pressure: number, rng: Rng): ChunkArchetype[] {
  const seq: ChunkArchetype[] = ['START_DOCK'];
  const middle = numChunks - 2;
  while (seq.length < 1 + middle) {
    seq.push(
      rng.weighted<ChunkArchetype>([['SPEED_STRAIGHT', 0.45], ['GAUNTLET_WEAVE', 0.55]]),
      rng.weighted<ChunkArchetype>([['GAUNTLET_WEAVE', 0.5], ['GAP_PARKOUR', 0.5]]),
      rng.weighted<ChunkArchetype>([['BOSS_PRESSURE', 0.1 + pressure], ['SPLIT_DECISION', 0.45], ['GAP_PARKOUR', 0.35]]),
      rng.weighted<ChunkArchetype>([['BREATHER', 0.85 * (1 - pressure)], ['SPEED_STRAIGHT', 0.35], ['SPLIT_DECISION', 0.3]])
    );
  }
  seq.length = 1 + middle;
  if (levelId % 25 === 0) {
    for (let i = Math.max(1, seq.length - 2); i < seq.length; i++) seq[i] = 'BOSS_PRESSURE';
  }
  seq.push('FINISH_PIER');
  return seq;
}

/** Walk a winding safe lane through the template (the generator's "golden path"). */
function goldenPath(rows: string[], startLane: number, pressure: number, rng: Rng): number[] {
  const open = (r: number, l: number) => rows[r][l] !== 'G';
  const nearest = (lane: number, ok: (l: number) => boolean) => {
    for (let d = 0; d < LANES; d++) {
      if (lane - d >= 0 && ok(lane - d)) return lane - d;
      if (lane + d < LANES && ok(lane + d)) return lane + d;
    }
    return lane;
  };
  let lane = startLane;
  const path: number[] = [];
  for (let r = 0; r < SLICES; r++) {
    if (rows[r] !== 'GGGGGG') {
      if (rng.chance(0.14 + 0.34 * pressure)) lane = clamp(lane + rng.pick([-1, 1]), 0, LANES - 1);
      // drift early towards lanes that stay open over the next two rows (narrow bridges)
      const ahead = nearest(lane, (l) => {
        for (let k = r; k <= Math.min(SLICES - 1, r + 2); k++) {
          if (rows[k] !== 'GGGGGG' && !open(k, l)) return false;
        }
        return true;
      });
      if (ahead !== lane) lane += Math.sign(ahead - lane);
      if (!open(r, lane)) lane = nearest(lane, (l) => open(r, l));
    }
    path.push(lane);
  }
  return path;
}

function tileWeights(spec: ChunkSpec): { base: number[]; patchTile: Tile | -1 } {
  const base = new Array<number>(8).fill(0);
  let patchTile: Tile | -1 = -1;
  const p = clamp(spec.pressure, 0, 1.1);
  const hazardScale = (0.25 + 1.5 * p) * spec.envelope;
  for (const [name, w] of Object.entries(spec.saga.wfcWeights) as [TileKind, number][]) {
    const id = TILE_ID[name];
    const gate =
      name === 'GAP' || name === 'ICE' || name === 'LAVA' || name === 'QUICKSAND' || name === 'CRUMBLE' || name === 'SEA_PRISM'
        ? FIRST_APPEARS[name]
        : 1;
    if (spec.levelId < gate) continue;
    base[id] = id === Tile.SOLID ? w : id === Tile.BOOST ? w * 0.5 : w * hazardScale;
    if (patchTile === -1 && w >= 0.1 && (id === Tile.LAVA || id === Tile.QUICKSAND || id === Tile.ICE)) patchTile = id;
  }
  if (base[Tile.SOLID] <= 0) base[Tile.SOLID] = 0.5;
  return { base, patchTile };
}

interface Synth {
  chunk: Chunk;
  memory: RhythmMemory;
  lane: number;
  cannon: boolean;
}

/** Builds a level chunk by chunk, verifying each one with the bot before committing it. */
export class LevelBuilder {
  readonly world = new SimWorld();
  readonly chunks: Chunk[] = [];
  readonly tape: number[] = [];
  repairs = 0;
  /** Chunks that had to be flattened by the last-resort repair. */
  stripped = 0;
  verified = true;

  private readonly cfg: RunnerConfig;
  private state: RunnerState;
  /** Proven but not yet committed inputs from the last verification. */
  private pending: number[] = [];
  private memory = createRhythmMemory();
  private lane = 2;
  private nextObstacleId = 1;
  private nextObjectId = 1;
  private cannonCarry = false;
  private readonly noise: (x: number, y: number) => number;

  constructor(noiseSeed: number, minSpeed: number) {
    this.noise = createSimplex2D(noiseSeed);
    this.cfg = createRunnerConfig(minSpeed, { pad: 1.15 });
    this.state = createRunnerState(this.cfg);
  }

  private synthesize(spec: ChunkSpec, seed: number): Synth {
    const rng = createRng(seed);
    const { index, levelId, pressure, envelope, minSpeed } = spec;
    const z0 = -index * CHUNK_LEN;
    let archetype = spec.archetype;
    // a cannon flight from the previous chunk lands here: keep it gap-free
    if (this.cannonCarry && (archetype === 'GAP_PARKOUR' || archetype === 'SPLIT_DECISION')) archetype = 'SPEED_STRAIGHT';

    let options = eligibleTemplates(archetype, levelId, pressure);
    if (!options.length) options = eligibleTemplates('GAUNTLET_WEAVE', levelId, pressure);
    let template: Template = rng.weighted(options.map((t) => [t, t.weight ?? 1] as const));
    if (this.cannonCarry && template.rows.some((r) => r.includes('G') || r.includes('?'))) {
      template = eligibleTemplates('SPEED_STRAIGHT', levelId, pressure)[2];
    }

    const golden = goldenPath(template.rows, this.lane, pressure, rng);
    const { base, patchTile } = tileWeights(spec);
    const patches = patchTile >= 0 ? organicPatches(this.noise, LANES, SLICES, index * SLICES, 0.28) : null;

    const cells: WfcCell[] = [];
    for (let r = 0; r < SLICES; r++) {
      for (let l = 0; l < LANES; l++) {
        const ch = template.rows[r][l];
        const fixed =
          ch === '=' ? Tile.SOLID : ch === 'B' ? Tile.BOOST : ch === 'G' ? Tile.GAP : ch === 'C' ? Tile.CRUMBLE : -1;
        const weights = base.slice();
        if (patches && patches[r * LANES + l] && patchTile >= 0) weights[patchTile] *= 7;
        if (ch === '?' && weights[Tile.GAP] <= 0) weights[Tile.GAP] = 0.12 * envelope;
        // rows 0 and 9 are joins: keep them calm
        if (r === 0 || r === SLICES - 1) {
          weights[Tile.LAVA] = 0;
          weights[Tile.QUICKSAND] = 0;
          weights[Tile.CRUMBLE] = 0;
        }
        cells.push({ fixed: fixed as Tile | -1, allowGap: ch === '?', path: golden[r] === l, weights });
      }
    }
    const tiles = collapse(cells, rng);

    // rule fixes: no stacked random gaps; every row keeps two crossable lanes
    for (let r = 1; r < SLICES; r++) {
      for (let l = 0; l < LANES; l++) {
        const i = r * LANES + l;
        if (tiles[i] === Tile.GAP && template.rows[r][l] === '?' && tiles[i - LANES] === Tile.GAP) tiles[i] = Tile.SOLID;
      }
    }
    for (let r = 0; r < SLICES; r++) {
      if (template.rows[r] === 'GGGGGG') continue;
      let open = 0;
      for (let l = 0; l < LANES; l++) {
        const t = tiles[r * LANES + l];
        if (t !== Tile.GAP && t !== Tile.LAVA) open++;
      }
      if (open >= 2) continue;
      const g = golden[r];
      const n = g + 1 < LANES ? g + 1 : g - 1;
      tiles[r * LANES + g] = Tile.SOLID;
      tiles[r * LANES + n] = Tile.SOLID;
    }

    const objects: LevelObject[] = [];
    const obj = (o: Omit<LevelObject, 'id'>) => objects.push({ id: this.nextObjectId++, ...o });
    const zAt = (d: number) => z0 - d;
    const zones: Zone[] = [];

    // chasm exclusion zones and wind rings
    for (let r = 0; r < SLICES; r++) {
      if (template.rows[r] !== 'GGGGGG' || (r > 0 && template.rows[r - 1] === 'GGGGGG')) continue;
      let e = r;
      while (e + 1 < SLICES && template.rows[e + 1] === 'GGGGGG') e++;
      const from = r * SLICE_LEN;
      const to = (e + 1) * SLICE_LEN;
      zones.push({ from: from - minSpeed * 0.26, to: to + minSpeed * 0.3 });
      zones.push({ from: from - minSpeed * 0.3, to: to + minSpeed * 0.75, highOnly: true });
      if (template.ring) {
        obj({ kind: 'WIND_RING', x: laneCenterX(golden[r]), y: 2.7, z: zAt((from + to) / 2) });
      }
    }

    const cannon =
      archetype === 'GAP_PARKOUR' && !this.cannonCarry && index > 1 && pressure > 0.2 && rng.chance(0.14);
    if (cannon) {
      obj({ kind: 'CANNON_LAUNCHER', x: laneCenterX(golden[1]), y: 0.5, z: zAt(SLICE_LEN * 1.4) });
      zones.push({ from: 0, to: CHUNK_LEN });
    } else if (this.cannonCarry) {
      zones.push({ from: 0, to: CHUNK_LEN });
    }

    if (archetype === 'SPEED_STRAIGHT' && !this.cannonCarry) {
      const d = 9.5;
      obj({ kind: 'SPEED_CHEVRON', x: laneCenterX(golden[2]), y: 0.05, z: zAt(d) });
      zones.push({ from: d - 4, to: d + minSpeed * 0.25 });
    }

    const memory = { ...this.memory };
    const obstacles = composeRhythm(
      {
        levelId,
        pressure,
        envelope,
        archetype,
        minSpeed,
        pool: spec.saga.obstaclePool,
        z0,
        golden,
        zones,
        nextId: () => this.nextObstacleId++,
      },
      memory,
      rng
    );

    // optional loot (never changes physics)
    if (archetype === 'SPLIT_DECISION' && rng.chance(0.75)) {
      const lane = rng.chance(0.5) ? 0 : LANES - 1;
      obj({ kind: 'DEVIL_FRUIT_CHEST', x: laneCenterX(lane), y: 0.9, z: zAt(CHUNK_LEN * 0.55), fruit: rng.pick(FRUITS) });
    } else if (archetype !== 'START_DOCK' && archetype !== 'FINISH_PIER' && rng.chance(0.14)) {
      obj({ kind: 'DEVIL_FRUIT_CHEST', x: laneCenterX(rng.pick([0, 1, 4, 5])), y: 0.9, z: zAt(CHUNK_LEN * 0.5), fruit: rng.pick(FRUITS) });
    }
    if (spec.milestonePoneglyph) {
      obj({ kind: 'PONEGLYPH', x: laneCenterX(rng.pick([0, 5])), y: 1.2, z: zAt(CHUNK_LEN * 0.5) });
    }
    if (spec.checkpoint) obj({ kind: 'CHECKPOINT', x: 0, y: 0.9, z: zAt(2.5) });

    const chunk: Chunk = { index, z0, archetype, template: template.name, tiles, golden, obstacles, objects };
    return { chunk, memory, lane: golden[SLICES - 1], cannon };
  }

  private verify(chunk: Chunk): SolveResult {
    this.world.addChunk(chunk);
    const goalZ = chunk.z0 - CHUNK_LEN - 0.4;
    // fast path: keep the uncommitted tail of the previous run and only solve what is new
    if (this.pending.length) {
      const controls = makeControls();
      const s = { ...this.state };
      let alive = true;
      for (let i = 0; alive && i < this.pending.length; i++) {
        stepRunner(s, controlsFromByte(this.pending[i], controls), this.world, this.cfg, null);
        alive = !s.fell && s.hit === NO_HIT;
      }
      if (alive) {
        const rest = solve(this.world, this.cfg, s, goalZ);
        if (rest.ok) return { ...rest, tape: this.pending.concat(rest.tape) };
      }
    }
    return solve(this.world, this.cfg, this.state, goalZ);
  }

  /** Stage 6: verify the chunk, repairing it until the bot can clear it. */
  add(spec: ChunkSpec): Chunk {
    this.cfg.baseSpeed = spec.minSpeed;
    let synth = this.synthesize(spec, spec.seed);
    let result = this.verify(synth.chunk);

    for (let attempt = 1; !result.ok && attempt <= 5; attempt++) {
      this.repairs++;
      const failZ = result.deepestZ;
      const c = synth.chunk;
      if (attempt === 1) {
        // mutation 1: shift every moving hazard's phase
        c.obstacles = c.obstacles.map((o) => ({ ...o, phase: o.phase + Math.PI / 2 }));
      } else if (attempt === 2) {
        // mutation 2: drop the lowest-priority obstacle near the failure point
        const near = c.obstacles
          .filter((o) => Math.abs(o.z - failZ) < 10)
          .sort((a, b) => a.priority - b.priority || Math.abs(a.z - failZ) - Math.abs(b.z - failZ));
        if (near.length) c.obstacles = c.obstacles.filter((o) => o !== near[0]);
      } else {
        // mutation 3: re-roll the chunk with a new seed
        synth = this.synthesize(spec, (spec.seed + attempt * 104729) >>> 0);
      }
      result = this.verify(synth.chunk);
    }

    if (!result.ok) {
      // last resort: a clean straight (still never unsolvable)
      const c = synth.chunk;
      c.obstacles = [];
      c.objects = c.objects.filter((o) => o.kind !== 'WIND_RING' && o.kind !== 'CANNON_LAUNCHER');
      c.tiles.fill(Tile.SOLID);
      synth.cannon = false;
      this.repairs++;
      this.stripped++;
      result = this.verify(c);
      if (!result.ok) this.verified = false;
    }

    const chunk = synth.chunk;
    this.chunks.push(chunk);
    if (result.ok) {
      this.placeBerries(spec, chunk, result.tape);
      const stopZ = chunk.archetype === 'FINISH_PIER' ? -Infinity : chunk.z0 - CHUNK_LEN + COMMIT_MARGIN;
      this.commit(result.tape, stopZ);
    }
    this.memory = synth.memory;
    this.lane = synth.lane;
    this.cannonCarry = synth.cannon;
    return chunk;
  }

  /**
   * Accept the verified run up to the last grounded tick before stopZ. The rest is solved again
   * with the next chunk in place, so a committed tick never depends on terrain added later.
   */
  private commit(run: number[], stopZ: number): void {
    const controls = makeControls();
    const probe = { ...this.state };
    let cut = stopZ === -Infinity ? run.length : 0;
    for (let i = 0; i < run.length && stopZ !== -Infinity; i++) {
      stepRunner(probe, controlsFromByte(run[i], controls), this.world, this.cfg, null);
      if (probe.z < stopZ) break;
      if (probe.grounded) cut = i + 1;
    }
    for (let i = 0; i < cut; i++) {
      stepRunner(this.state, controlsFromByte(run[i], controls), this.world, this.cfg, null);
      this.tape.push(run[i]);
    }
    this.pending = run.slice(cut);
  }

  /** Lay berries along the bot's verified trajectory: a visual hint of the safe line. */
  private placeBerries(spec: ChunkSpec, chunk: Chunk, tape: number[]): void {
    if (!tape.length || chunk.archetype === 'FINISH_PIER') return;
    const s = { ...this.state };
    const controls = makeControls();
    const value = 5 + Math.floor(spec.levelId * 0.4);
    let lastZ = chunk.z0 - 3;
    let run = 0;
    for (const b of tape) {
      stepRunner(s, controlsFromByte(b, controls), this.world, this.cfg, null);
      if (lastZ - s.z < 3.2 || s.z > chunk.z0 - 3 || s.z < chunk.z0 - CHUNK_LEN + 1) continue;
      lastZ = s.z;
      run++;
      // clusters of 4 with a gap, so trails read as guidance rather than noise
      if (run % 7 > 3) continue;
      chunk.objects.push({ id: this.nextObjectId++, kind: 'BERRY', x: s.x, y: s.y + 0.85, z: s.z, value });
    }
  }

  get solved(): RunnerState {
    return this.state;
  }
}

export function getChunkCount(levelId: number): number {
  return Math.max(5, Math.ceil(calcCourseLengthMeters(levelId) / 100));
}

export function generateLevel(levelId: number, opts: GenerateOptions = {}): Level {
  const id = clamp(Math.floor(levelId), 1, 1000);
  const salt = opts.salt ?? 1337;
  const variant = opts.variant ?? 0;
  const saga = getSagaConfig(id);
  const { actIndex, actName } = getActInfo(id);
  const seed = hashSeed(saga.sagaId, id, salt + variant * 7919);
  const rng = createRng(seed);
  const pressure = clamp(calcPressure(id) + (opts.pressureAdjust ?? 0), 0.02, 1.15);
  const minSpeed = calcMinSpeed(id);
  const numChunks = getChunkCount(id);
  const sequence = buildSequence(numChunks, id, pressure, rng);
  const builder = new LevelBuilder(hashSeed(saga.sagaId, id, salt + 7), minSpeed);
  const isMilestone = id % 25 === 0;
  const middle = numChunks - 2;

  for (let i = 0; i < numChunks; i++) {
    const archetype = sequence[i];
    const ramp = 0.9 + 0.2 * (i / Math.max(1, middle));
    builder.add({
      index: i,
      archetype,
      levelId: id,
      saga,
      pressure,
      envelope: ENVELOPE[archetype] * ramp,
      minSpeed,
      seed: hashSeed(saga.sagaId, id * 131 + i, salt + variant * 7919),
      milestonePoneglyph: isMilestone && i === numChunks - 2,
      checkpoint: numChunks >= 8 && i === Math.floor(numChunks / 2),
    });
  }

  const length = numChunks * CHUNK_LEN;
  return {
    id,
    saga,
    actIndex,
    actName,
    isMilestone,
    isFinale: id % 100 === 0,
    seed,
    variant,
    pressure,
    chunks: builder.chunks,
    numChunks,
    length,
    totalMeters: numChunks * 100,
    parTime: Math.round((length / minSpeed) * 1.18),
    minSpeed,
    waveSpeed: calcWaveVelocity(id),
    tape: Uint8Array.from(builder.tape),
    repairs: builder.repairs,
    stripped: builder.stripped,
    verified: builder.verified,
  };
}

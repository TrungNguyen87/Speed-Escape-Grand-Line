import {
  BRIDGE_WIDTH,
  CHUNK_LENGTH,
  LANE_COUNT,
  LANE_WIDTH,
  calcCourseLengthMeters,
  calcExpectedSpeedStat,
  calcObstacleDensity,
  calcTelegraphDuration,
  calcWaveVelocity,
  getActInfo,
  getSagaConfig,
  speedStatToWorldVelocity,
} from './sagas';
import type {
  ChunkArchetype,
  ChunkData,
  DeckCell,
  DevilFruitType,
  HazardKind,
  HazardSpec,
  LevelBlueprint,
  ObjectSpec,
  SagaConfig,
  TileKind,
} from './types';

// ---- Stage 1: Deterministic Seed Hash (xxHash-inspired + Mulberry32) ----
export function hashSeed(sagaId: number, levelId: number, salt = 1337): number {
  let h = (sagaId * 10007 + levelId * 7919 + salt * 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

export interface PRNG {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  pick<T>(arr: readonly T[]): T;
  chance(p: number): boolean;
}

export function createMulberry32(seed: number): PRNG {
  let a = seed >>> 0;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    chance: (p) => next() < p,
  };
}

// ---- Stage 2: Macro Pacing Grammar (Spelunky-style chunk stitching) ----
function buildPacingSequence(numChunks: number, levelId: number, rng: PRNG): ChunkArchetype[] {
  const seq: ChunkArchetype[] = ['START_DOCK'];
  const middleCount = Math.max(1, numChunks - 2);
  const pattern: ChunkArchetype[] = ['SPEED_STRAIGHT', 'GAUNTLET_WEAVE', 'GAP_PARKOUR', 'SPLIT_DECISION'];
  const isBoss = levelId % 25 === 0;

  for (let i = 0; i < middleCount; i++) {
    if (isBoss && i >= middleCount - 2) {
      seq.push('BOSS_PRESSURE');
    } else if (i % 4 === 1 && rng.chance(0.32) && levelId > 15) {
      seq.push('BOSS_PRESSURE');
    } else {
      seq.push(pattern[i % pattern.length]);
    }
  }
  if (numChunks >= 2) seq.push('FINISH_PIER');
  return seq;
}

// ---- Stage 3 & 4: Wave Function Collapse + Organic Value Noise / Cellular Automata ----
const SLICES_PER_CHUNK = 6; // each slice is 6m long along -Z
const SLICE_LEN = CHUNK_LENGTH / SLICES_PER_CHUNK;

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const h = (ix: number, iy: number) => {
    let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = h(xi, yi);
  const b = h(xi + 1, yi);
  const c = h(xi, yi + 1);
  const d = h(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function laneCenterX(lane: number): number {
  return -BRIDGE_WIDTH * 0.5 + (lane + 0.5) * LANE_WIDTH;
}

function pickWeightedTile(weights: Partial<Record<TileKind, number>>, rng: PRNG, allowGap: boolean, allowHazardFloor: boolean): TileKind {
  const entries: [TileKind, number][] = [];
  let total = 0;
  for (const [k, w] of Object.entries(weights) as [TileKind, number][]) {
    if (!w || w <= 0) continue;
    if (k === 'GAP' && !allowGap) continue;
    if ((k === 'LAVA' || k === 'QUICKSAND' || k === 'SEA_PRISM') && !allowHazardFloor) continue;
    entries.push([k, w]);
    total += w;
  }
  if (total <= 0) return 'SOLID_DECK';
  let r = rng.next() * total;
  for (const [k, w] of entries) {
    r -= w;
    if (r <= 0) return k;
  }
  return entries[0][0];
}

function buildWfcGrid(
  archetype: ChunkArchetype,
  saga: SagaConfig,
  levelId: number,
  seed: number,
  rng: PRNG
): { grid: TileKind[][]; goldenLanes: number[] } {
  const grid: TileKind[][] = [];
  const goldenLanes: number[] = [];

  // Stage 4a: Golden Path Ribbon — guaranteed winding safe corridor through every chunk
  let curLane = rng.int(1, LANE_COUNT - 2);
  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    if (s > 0 && rng.chance(0.55)) {
      const step = rng.chance(0.5) ? 1 : -1;
      curLane = Math.max(1, Math.min(LANE_COUNT - 2, curLane + step));
    }
    goldenLanes.push(curLane);
  }

  // Safe dock chunks are solid
  if (archetype === 'START_DOCK' || archetype === 'FINISH_PIER') {
    for (let s = 0; s < SLICES_PER_CHUNK; s++) {
      const row: TileKind[] = [];
      for (let l = 0; l < LANE_COUNT; l++) {
        row.push(archetype === 'START_DOCK' && s === 4 && (l === 2 || l === 3) ? 'BOOST_PAD' : 'SOLID_DECK');
      }
      grid.push(row);
    }
    return { grid, goldenLanes };
  }

  // Stage 3: Wave Function Collapse constrained by adjacency rules + Biome Weights
  const allowGap = levelId >= 6 && (archetype === 'GAP_PARKOUR' || archetype === 'SPLIT_DECISION' || archetype === 'BOSS_PRESSURE');
  const allowHazardFloor = levelId >= 10 || saga.sagaId >= 2;

  // Stage 4b: Organic noise seed smoothed by 2 cellular automata passes
  const caField: number[][] = Array.from({ length: SLICES_PER_CHUNK }, (_, s) =>
    Array.from({ length: LANE_COUNT }, (_, l) => (valueNoise2D(l * 0.72, s * 0.72, seed) > 0.54 ? 1 : 0))
  );
  for (let pass = 0; pass < 2; pass++) {
    const nextField = caField.map((r) => r.slice());
    for (let s = 0; s < SLICES_PER_CHUNK; s++) {
      for (let l = 0; l < LANE_COUNT; l++) {
        let nb = 0;
        for (let ds = -1; ds <= 1; ds++) {
          for (let dl = -1; dl <= 1; dl++) {
            if (ds === 0 && dl === 0) continue;
            const ns = s + ds;
            const nl = l + dl;
            if (ns >= 0 && ns < SLICES_PER_CHUNK && nl >= 0 && nl < LANE_COUNT) nb += caField[ns][nl];
          }
        }
        nextField[s][l] = nb >= 4 ? 1 : 0;
      }
    }
    for (let s = 0; s < SLICES_PER_CHUNK; s++) caField[s] = nextField[s];
  }

  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    const row: TileKind[] = [];
    const safeL = goldenLanes[s];
    const prevRow = s > 0 ? grid[s - 1] : null;

    // Decide if this slice hosts a clean jumpable bridge chasm (never 2 consecutive gaps!)
    const prevHadGap = prevRow ? prevRow.filter((t) => t === 'GAP').length >= 4 : false;
    const forceFullGap =
      archetype === 'GAP_PARKOUR' &&
      levelId >= 10 &&
      !prevHadGap &&
      (s === 2 || (levelId > 120 && s === 4));

    for (let l = 0; l < LANE_COUNT; l++) {
      if (forceFullGap) {
        row.push('GAP');
        continue;
      }
      if (prevHadGap) {
        // Rule B: Gap Landing Guarantee -> always solid deck after a gap slice
        row.push(archetype === 'SPEED_STRAIGHT' && l === safeL ? 'BOOST_PAD' : 'SOLID_DECK');
        continue;
      }
      if (l === safeL) {
        // Golden path ribbon stays navigable and occasionally rewards speed pads
        if (archetype === 'SPEED_STRAIGHT' && (s === 1 || s === 4)) {
          row.push('BOOST_PAD');
        } else if (rng.chance(0.08) && archetype !== 'BOSS_PRESSURE') {
          row.push('BOOST_PAD');
        } else {
          row.push('SOLID_DECK');
        }
        continue;
      }

      if (archetype === 'SPEED_STRAIGHT') {
        row.push(rng.chance(0.14) ? 'BOOST_PAD' : 'SOLID_DECK');
        continue;
      }

      if (archetype === 'SPLIT_DECISION' && (s === 2 || s === 3) && l === 2) {
        // Divider gap creates high-risk/high-reward left vs right lanes
        row.push(allowGap ? 'GAP' : 'CRUMBLE');
        continue;
      }

      // Apply organic cellular automata cluster bias
      let kind = pickWeightedTile(saga.wfcWeights, rng, allowGap && s >= 1 && s <= 4, allowHazardFloor);
      if (caField[s][l] === 1 && allowHazardFloor) {
        if (saga.wfcWeights.ICE && saga.wfcWeights.ICE >= 0.12) kind = 'ICE';
        else if (saga.wfcWeights.QUICKSAND && saga.wfcWeights.QUICKSAND >= 0.12) kind = 'QUICKSAND';
        else if (saga.wfcWeights.LAVA && saga.wfcWeights.LAVA >= 0.1 && rng.chance(0.55)) kind = 'LAVA';
      }
      // Rule B: Never stack 2 gaps on the same lane back-to-back
      if (kind === 'GAP' && prevRow && prevRow[l] === 'GAP') kind = 'SOLID_DECK';
      // Ensure Level 1-5 feels welcoming and never unfair
      if (levelId <= 4 && (kind === 'LAVA' || kind === 'GAP' || kind === 'SEA_PRISM')) kind = 'SOLID_DECK';
      row.push(kind);
    }

    // Rule A: No full-width impassable wall (unless intentional jumpable chasm)
    if (!forceFullGap) {
      const solidCount = row.filter((t) => t === 'SOLID_DECK' || t === 'BOOST_PAD' || t === 'ICE').length;
      if (solidCount < 2) {
        row[safeL] = 'SOLID_DECK';
        row[Math.min(LANE_COUNT - 1, safeL + 1)] = 'SOLID_DECK';
      }
    }
    grid.push(row);
  }

  return { grid, goldenLanes };
}

// ---- Stage 5: Micro Placement (Beat Rhythm + Markov Chain Obstacle Composer) ----
const MARKOV_NEXT: Record<HazardKind, HazardKind[]> = {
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

const FRUIT_TYPES: DevilFruitType[] = ['RUBBER', 'FLAME', 'ICE', 'LIGHT'];

function populateMicroEntities(
  chunkIndex: number,
  archetype: ChunkArchetype,
  zStart: number,
  grid: TileKind[][],
  goldenLanes: number[],
  saga: SagaConfig,
  levelId: number,
  expectedWorldSpeed: number,
  telegraphTime: number,
  rng: PRNG
): { hazards: HazardSpec[]; objects: ObjectSpec[] } {
  const hazards: HazardSpec[] = [];
  const objects: ObjectSpec[] = [];
  const idBase = `c${chunkIndex}`;

  if (archetype === 'START_DOCK') {
    // Guiding berry line teaching the player to sprint forward
    for (let i = 0; i < 5; i++) {
      objects.push({
        id: `${idBase}_b${i}`,
        kind: 'BERRY',
        x: laneCenterX(2.5),
        y: 1.0,
        z: zStart - 6 - i * 4.5,
        value: 5 + Math.floor(levelId * 0.4),
      });
    }
    return { hazards, objects };
  }

  if (archetype === 'FINISH_PIER') {
    // Victory boost strip + celebration berries
    for (let i = 0; i < 4; i++) {
      objects.push({
        id: `${idBase}_fb${i}`,
        kind: 'BERRY',
        x: laneCenterX(i % 2 === 0 ? 2 : 3),
        y: 1.0,
        z: zStart - 5 - i * 3.5,
        value: 10 + Math.floor(levelId * 0.6),
      });
    }
    return { hazards, objects };
  }

  // Beat-Based Rhythm spacing
  const density = calcObstacleDensity(levelId);
  const beatCount =
    archetype === 'BOSS_PRESSURE'
      ? Math.min(5, Math.ceil(density * 0.95))
      : archetype === 'SPEED_STRAIGHT'
        ? Math.max(1, Math.floor(density * 0.45))
        : archetype === 'GAP_PARKOUR'
          ? Math.max(1, Math.floor(density * 0.55))
          : Math.min(4, Math.ceil(density * 0.78));

  const beatStep = CHUNK_LENGTH / (beatCount + 1);
  let lastHazard: HazardKind | null = null;
  const speedScale = 1 + Math.min(0.85, levelId / 1200);

  for (let b = 0; b < beatCount; b++) {
    const localZ = beatStep * (b + 1);
    const slice = Math.max(0, Math.min(SLICES_PER_CHUNK - 1, Math.floor(localZ / SLICE_LEN)));
    const z = zStart - localZ;

    // Don't spawn ground obstacles inside full-gap chasms!
    const isFullGap = grid[slice].filter((t) => t === 'GAP').length >= 4;
    if (isFullGap) continue;

    // Markov Chain selection constrained to Saga's obstacle pool
    let kind: HazardKind;
    const prevHazard: HazardKind | null = lastHazard;
    if (prevHazard !== null && rng.chance(0.65)) {
      const nextList: HazardKind[] = MARKOV_NEXT[prevHazard];
      const candidates: HazardKind[] = nextList.filter((k) => saga.obstaclePool.includes(k));
      kind = candidates.length > 0 ? rng.pick(candidates) : rng.pick(saga.obstaclePool);
    } else {
      kind = rng.pick(saga.obstaclePool);
    }
    // Level 1–3 only spawn rolling boulders so onboarding feels crisp & fun
    if (levelId <= 3) kind = 'ROLLING_BOULDER';
    lastHazard = kind;

    const safeL = goldenLanes[slice];
    const xSafe = laneCenterX(safeL);

    if (kind === 'ROLLING_BOULDER') {
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: rng.range(-BRIDGE_WIDTH * 0.35, BRIDGE_WIDTH * 0.35),
        y: 1.15,
        z,
        radius: 1.12,
        width: 2.24,
        height: 2.24,
        speed: rng.range(4.2, 6.8) * speedScale,
        phase: rng.range(0, Math.PI * 2),
        amplitude: BRIDGE_WIDTH * 0.38,
        telegraph: 0,
        lane: safeL,
        priority: 2,
      });
    } else if (kind === 'SWINGING_GATE') {
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: 0,
        y: 1.6,
        z,
        radius: 1.4,
        width: 4.8,
        height: 3.1,
        speed: rng.range(1.6, 2.5) * speedScale,
        phase: rng.range(0, Math.PI * 2),
        amplitude: BRIDGE_WIDTH * 0.3,
        telegraph: 0,
        lane: safeL,
        priority: 2,
      });
    } else if (kind === 'SPINNING_BLADE') {
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: rng.pick([-2.4, 0, 2.4]),
        y: 1.1,
        z,
        radius: 3.5,
        width: 7.0,
        height: 1.2,
        speed: rng.range(2.2, 3.4) * speedScale * (rng.chance(0.5) ? 1 : -1),
        phase: rng.range(0, Math.PI * 2),
        amplitude: 0,
        telegraph: 0,
        lane: safeL,
        priority: 3,
      });
    } else if (kind === 'LASER_SWEEP') {
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: 0,
        y: 1.0,
        z,
        radius: 0.7,
        width: BRIDGE_WIDTH * 0.72,
        height: 1.0,
        speed: rng.range(1.5, 2.3) * speedScale,
        phase: rng.range(0, Math.PI * 2),
        amplitude: 0,
        telegraph: telegraphTime,
        lane: safeL,
        priority: 3,
      });
    } else if (kind === 'BIRDCAGE_CURTAIN') {
      const openingLane = safeL;
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: laneCenterX(openingLane),
        y: 2.5,
        z,
        radius: 1.8,
        width: LANE_WIDTH * 1.45, // safe cutout width
        height: 5.0,
        speed: 0,
        phase: 0,
        amplitude: 0,
        telegraph: 0,
        lane: openingLane,
        priority: 3,
      });
    } else if (kind === 'CANNONBALL_AOE' || kind === 'MAGMA_FIST_AOE' || kind === 'LIGHTNING_AOE') {
      // Spawn near golden lane or adjacent lane for dramatic telegraphed dodging
      const targetLane = Math.max(0, Math.min(LANE_COUNT - 1, safeL + rng.int(-1, 1)));
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: laneCenterX(targetLane),
        y: 0.15,
        z,
        radius: kind === 'MAGMA_FIST_AOE' ? 2.5 : kind === 'LIGHTNING_AOE' ? 2.0 : 2.2,
        width: 4.4,
        height: 4.4,
        speed: expectedWorldSpeed,
        phase: rng.range(0, 0.25),
        amplitude: 0,
        telegraph: telegraphTime,
        lane: targetLane,
        priority: 1,
      });
    } else if (kind === 'TIDAL_SLASH') {
      const targetLane = Math.max(0, Math.min(LANE_COUNT - 1, safeL + rng.pick([-1, 0, 1])));
      hazards.push({
        id: `${idBase}_h${b}`,
        kind,
        x: laneCenterX(targetLane),
        y: 1.0,
        z,
        radius: 1.4,
        width: 3.4,
        height: 2.1,
        speed: 10 + Math.min(10, levelId * 0.015),
        phase: 0,
        amplitude: 0,
        telegraph: 0,
        lane: targetLane,
        priority: 2,
      });
    }

    // Guiding Berry sightlines around safe path
    if (b % 2 === 0) {
      objects.push({
        id: `${idBase}_bs${b}`,
        kind: 'BERRY',
        x: xSafe,
        y: 1.05,
        z: z + 2.0,
        value: 6 + Math.floor(levelId * 0.45),
      });
    }
  }

  // Gap Parkour -> spawn parabolic Berry Arc & Geppo Wind Ring directly over full chasms!
  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    const isFullGap = grid[s].filter((t) => t === 'GAP').length >= 4;
    if (!isFullGap) continue;
    const zGap = zStart - (s + 0.5) * SLICE_LEN;
    const xArc = laneCenterX(goldenLanes[s]);
    objects.push({
      id: `${idBase}_wr${s}`,
      kind: 'WIND_RING',
      x: xArc,
      y: 2.8,
      z: zGap,
    });
    for (let k = -1; k <= 1; k++) {
      objects.push({
        id: `${idBase}_arc${s}_${k}`,
        kind: 'BERRY',
        x: xArc,
        y: k === 0 ? 3.5 : 2.3,
        z: zGap + k * 2.2,
        value: 8 + Math.floor(levelId * 0.5),
      });
    }
  }

  // Speed straight -> Boost chevrons + generous Berry ribbon
  if (archetype === 'SPEED_STRAIGHT') {
    const ribbonLane = goldenLanes[2];
    const xRib = laneCenterX(ribbonLane);
    objects.push({ id: `${idBase}_sc`, kind: 'SPEED_CHEVRON', x: xRib, y: 0.12, z: zStart - 10 });
    for (let i = 0; i < 6; i++) {
      objects.push({
        id: `${idBase}_rb${i}`,
        kind: 'BERRY',
        x: xRib,
        y: 1.0,
        z: zStart - 5 - i * 4.5,
        value: 6 + Math.floor(levelId * 0.5),
      });
    }
  }

  // Split Decision -> High-Risk / High-Reward Devil Fruit Chest on risky outer lane!
  if (archetype === 'SPLIT_DECISION' && rng.chance(0.75)) {
    const side = rng.chance(0.5) ? 0 : LANE_COUNT - 1;
    objects.push({
      id: `${idBase}_df`,
      kind: 'DEVIL_FRUIT_CHEST',
      x: laneCenterX(side),
      y: 0.9,
      z: zStart - CHUNK_LENGTH * 0.55,
      fruitType: rng.pick(FRUIT_TYPES),
    });
  } else if (rng.chance(0.24)) {
    // Occasional Devil Fruit Chest on any chunk
    const side = rng.pick([1, 4]);
    objects.push({
      id: `${idBase}_df2`,
      kind: 'DEVIL_FRUIT_CHEST',
      x: laneCenterX(side),
      y: 0.9,
      z: zStart - CHUNK_LENGTH * 0.5,
      fruitType: rng.pick(FRUIT_TYPES),
    });
  }

  // Coup de Burst Cannon Launcher on select chunks
  if (archetype === 'GAP_PARKOUR' && chunkIndex > 1 && rng.chance(0.28)) {
    objects.push({
      id: `${idBase}_cn`,
      kind: 'CANNON_LAUNCHER',
      x: laneCenterX(goldenLanes[0]),
      y: 0.7,
      z: zStart - 3.5,
    });
  }

  return { hazards, objects };
}

// ---- Stage 6: Automated Solvability Verification & Genetic Repair ----
function verifyAndRepairChunk(chunk: ChunkData): number {
  let repairs = 0;

  // Ensure every slice (except explicit full jumpable gap) has at least 2 navigable cells
  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    const sliceCells = chunk.cells.filter((c) => c.slice === s);
    const gapCount = sliceCells.filter((c) => c.kind === 'GAP').length;
    if (gapCount >= 4 && gapCount < LANE_COUNT) continue;
    if (gapCount < 4) {
      const safeCount = sliceCells.filter((c) => c.kind === 'SOLID_DECK' || c.kind === 'BOOST_PAD' || c.kind === 'ICE').length;
      if (safeCount < 2) {
        sliceCells[2].kind = 'SOLID_DECK';
        sliceCells[3].kind = 'SOLID_DECK';
        repairs++;
      }
    }
  }

  // Beam-search check: ensure no two solid ground hazards overlap tightly in Z leaving 0 passage
  const sorted = chunk.hazards.slice().sort((a, b) => b.z - a.z);
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (Math.abs(prev.z - curr.z) < 4.5 && prev.kind === 'BIRDCAGE_CURTAIN' && curr.kind === 'BIRDCAGE_CURTAIN') {
      // Shift phase/position or drop lower-priority overlapping wall
      const drop = prev.priority >= curr.priority ? curr : prev;
      chunk.hazards = chunk.hazards.filter((h) => h.id !== drop.id);
      repairs++;
    } else if (Math.abs(prev.z - curr.z) < 3.6 && prev.kind === 'SWINGING_GATE' && curr.kind === 'SWINGING_GATE') {
      // Genetic Repair Mutation 1: shift oscillating phase by PI/2 so gaps open cleanly
      curr.phase += Math.PI * 0.5;
      repairs++;
    }
  }

  // Ensure no hazard spawns directly on a gap slice
  const gapSlices = new Set<number>();
  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    const gc = chunk.cells.filter((c) => c.slice === s && c.kind === 'GAP').length;
    if (gc >= 4) gapSlices.add(s);
  }
  const before = chunk.hazards.length;
  chunk.hazards = chunk.hazards.filter((h) => {
    const localZ = chunk.zStart - h.z;
    const s = Math.max(0, Math.min(SLICES_PER_CHUNK - 1, Math.floor(localZ / SLICE_LEN)));
    return !gapSlices.has(s) || h.kind === 'LIGHTNING_AOE';
  });
  repairs += before - chunk.hazards.length;

  chunk.verified = true;
  chunk.repairs = repairs;
  return repairs;
}

export function synthesizeChunk(
  levelId: number,
  chunkIndex: number,
  archetype: ChunkArchetype,
  zStart: number,
  saga: SagaConfig,
  seed: number,
  expectedWorldSpeed: number,
  telegraphTime: number
): ChunkData {
  const rng = createMulberry32(seed);
  const { grid, goldenLanes } = buildWfcGrid(archetype, saga, levelId, seed, rng);

  const cells: DeckCell[] = [];
  for (let s = 0; s < SLICES_PER_CHUNK; s++) {
    const zCenter = zStart - (s + 0.5) * SLICE_LEN;
    for (let l = 0; l < LANE_COUNT; l++) {
      cells.push({
        lane: l,
        slice: s,
        kind: grid[s][l],
        x: laneCenterX(l),
        z: zCenter,
        w: LANE_WIDTH,
        len: SLICE_LEN,
      });
    }
  }

  const { hazards, objects } = populateMicroEntities(
    chunkIndex,
    archetype,
    zStart,
    grid,
    goldenLanes,
    saga,
    levelId,
    expectedWorldSpeed,
    telegraphTime,
    rng
  );

  const chunk: ChunkData = {
    levelId,
    seed,
    chunkIndex,
    zStart,
    zEnd: zStart - CHUNK_LENGTH,
    length: CHUNK_LENGTH,
    width: BRIDGE_WIDTH,
    archetype,
    verified: false,
    repairs: 0,
    cells,
    hazards,
    objects,
  };

  verifyAndRepairChunk(chunk);
  return chunk;
}

export function generateLevel(levelId: number, obsHakiLevel = 0, seedSalt = 1337): LevelBlueprint {
  const clamped = Math.max(1, Math.min(1000, Math.floor(levelId)));
  const saga = getSagaConfig(clamped);
  const { actIndex, actName } = getActInfo(clamped);
  const seed = hashSeed(saga.sagaId, clamped, seedSalt);
  const rng = createMulberry32(seed);

  const totalMeters = calcCourseLengthMeters(clamped);
  const numChunks = Math.max(5, Math.ceil(totalMeters / 100));
  const worldLength = numChunks * CHUNK_LENGTH;
  const expectedSpeed = calcExpectedSpeedStat(clamped);
  const expectedWorldSpeed = speedStatToWorldVelocity(expectedSpeed);
  const waveSpeed = calcWaveVelocity(clamped);
  const telegraphTime = calcTelegraphDuration(clamped, obsHakiLevel);
  const grammar = buildPacingSequence(numChunks, clamped, rng);
  const isMilestone = clamped % 25 === 0;
  const isFinale = clamped % 100 === 0;

  const chunks: ChunkData[] = [];
  for (let i = 0; i < numChunks; i++) {
    const chunkSeed = hashSeed(saga.sagaId, clamped * 131 + i, seedSalt);
    const chunk = synthesizeChunk(
      clamped,
      i,
      grammar[i],
      -i * CHUNK_LENGTH,
      saga,
      chunkSeed,
      expectedWorldSpeed,
      telegraphTime
    );

    // Den Den Mushi Checkpoint midway through longer levels
    if (numChunks >= 7 && i === Math.floor(numChunks / 2)) {
      chunk.objects.push({
        id: `cp_${i}`,
        kind: 'CHECKPOINT',
        x: 0,
        y: 0.9,
        z: chunk.zStart - 4,
      });
    }

    // Road Poneglyph Pedestal on every 25th Milestone level!
    if (isMilestone && i === numChunks - 2) {
      chunk.objects.push({
        id: `poneglyph_${clamped}`,
        kind: 'PONEGLYPH',
        x: laneCenterX(rng.pick([1, 4])),
        y: 1.2,
        z: chunk.zStart - CHUNK_LENGTH * 0.5,
      });
    }

    chunks.push(chunk);
  }

  const parTime = Math.round((worldLength / expectedWorldSpeed) * 1.18);

  return {
    levelId: clamped,
    seed,
    saga,
    actIndex,
    actName,
    isMilestone,
    isFinale,
    totalMeters: numChunks * 100,
    worldLength,
    numChunks,
    parTime,
    expectedSpeed,
    waveSpeed,
    telegraphTime,
    chunks,
  };
}

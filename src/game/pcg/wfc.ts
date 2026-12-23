/**
 * Stage 3: Wave Function Collapse (Gumin) over a LANES x SLICES deck grid.
 * Cells start in superposition; the lowest-entropy cell collapses first and adjacency rules
 * propagate until every cell is decided. Contradictions restart the collapse.
 */
import { LANES, SLICES } from '../sim/constants';
import type { Rng } from '../sim/rng';
import { Tile } from '../sim/types';

const N_TILES = 8;
const ALL = (1 << N_TILES) - 1;
const bit = (t: Tile) => 1 << t;

/** Can tile b directly follow tile a in the running direction? */
function allowedAhead(a: Tile, b: Tile): boolean {
  if (a === Tile.GAP && !(b === Tile.GAP || b === Tile.SOLID || b === Tile.BOOST)) return false; // safe landing
  if (b === Tile.GAP && (a === Tile.QUICKSAND || a === Tile.ICE || a === Tile.LAVA || a === Tile.CRUMBLE)) return false; // clean take-off
  if (a === Tile.LAVA && !(b === Tile.SOLID || b === Tile.BOOST || b === Tile.LAVA)) return false;
  if (b === Tile.LAVA && !(a === Tile.SOLID || a === Tile.BOOST || a === Tile.LAVA)) return false;
  if (a === Tile.CRUMBLE && b === Tile.CRUMBLE) return false;
  return true;
}

/** Can two tiles sit side by side? */
function allowedBeside(a: Tile, b: Tile): boolean {
  const pair = bit(a) | bit(b);
  if (pair === (bit(Tile.LAVA) | bit(Tile.QUICKSAND))) return false;
  if (pair === (bit(Tile.LAVA) | bit(Tile.ICE))) return false;
  if (pair === (bit(Tile.QUICKSAND) | bit(Tile.ICE))) return false;
  return true;
}

// For each direction, the set of tiles compatible with each domain bitmask.
type Dir = 0 | 1 | 2 | 3; // 0 ahead, 1 behind, 2 right, 3 left
const SUPPORT: Uint8Array[] = [0, 1, 2, 3].map(() => new Uint8Array(1 << N_TILES));
for (let dom = 0; dom <= ALL; dom++) {
  for (let t = 0; t < N_TILES; t++) {
    if (!(dom & (1 << t))) continue;
    for (let u = 0; u < N_TILES; u++) {
      if (allowedAhead(t as Tile, u as Tile)) SUPPORT[0][dom] |= 1 << u;
      if (allowedAhead(u as Tile, t as Tile)) SUPPORT[1][dom] |= 1 << u;
      if (allowedBeside(t as Tile, u as Tile)) {
        SUPPORT[2][dom] |= 1 << u;
        SUPPORT[3][dom] |= 1 << u;
      }
    }
  }
}

export interface WfcCell {
  /** Template-fixed tile, or -1 for superposition. */
  fixed: Tile | -1;
  allowGap: boolean;
  /** Safe-path cell: only deck, boost or ice. */
  path: boolean;
  /** Weight per tile id. */
  weights: number[];
}

function popcount(v: number): number {
  let c = 0;
  while (v) {
    v &= v - 1;
    c++;
  }
  return c;
}

export function collapse(cells: WfcCell[], rng: Rng): Uint8Array {
  const n = cells.length;
  const domain = new Uint8Array(n);
  const neighbor = (i: number, d: Dir): number => {
    const r = Math.floor(i / LANES);
    const l = i % LANES;
    if (d === 0) return r + 1 < SLICES ? i + LANES : -1;
    if (d === 1) return r > 0 ? i - LANES : -1;
    if (d === 2) return l + 1 < LANES ? i + 1 : -1;
    return l > 0 ? i - 1 : -1;
  };

  const initialDomain = (c: WfcCell): number => {
    if (c.fixed >= 0) return bit(c.fixed as Tile);
    let d = 0;
    for (let t = 0; t < N_TILES; t++) if (c.weights[t] > 0) d |= 1 << t;
    if (!c.allowGap) d &= ~bit(Tile.GAP);
    if (c.path) d &= bit(Tile.SOLID) | bit(Tile.BOOST) | bit(Tile.ICE);
    return d || bit(Tile.SOLID);
  };

  const propagate = (queue: number[]): boolean => {
    while (queue.length) {
      const i = queue.pop()!;
      for (let d = 0; d < 4; d++) {
        const j = neighbor(i, d as Dir);
        if (j < 0) continue;
        const next = domain[j] & SUPPORT[d][domain[i]];
        if (next === domain[j]) continue;
        // never override template-fixed cells
        if (cells[j].fixed >= 0) continue;
        if (next === 0) return false;
        domain[j] = next;
        queue.push(j);
      }
    }
    return true;
  };

  for (let attempt = 0; attempt < 6; attempt++) {
    for (let i = 0; i < n; i++) domain[i] = initialDomain(cells[i]);
    if (!propagate(Array.from({ length: n }, (_, i) => i))) continue;

    let ok = true;
    for (;;) {
      // pick the undecided cell with minimum Shannon entropy
      let best = -1;
      let bestH = Infinity;
      for (let i = 0; i < n; i++) {
        const dom = domain[i];
        if (popcount(dom) <= 1) continue;
        const w = cells[i].weights;
        let sum = 0;
        let sumLog = 0;
        for (let t = 0; t < N_TILES; t++) {
          if (!(dom & (1 << t))) continue;
          const wt = Math.max(1e-4, w[t]);
          sum += wt;
          sumLog += wt * Math.log(wt);
        }
        const h = Math.log(sum) - sumLog / sum + rng.next() * 1e-3;
        if (h < bestH) {
          bestH = h;
          best = i;
        }
      }
      if (best < 0) break;
      const dom = domain[best];
      const options: [number, number][] = [];
      for (let t = 0; t < N_TILES; t++) {
        if (dom & (1 << t)) options.push([t, Math.max(1e-4, cells[best].weights[t])]);
      }
      domain[best] = 1 << rng.weighted(options);
      if (!propagate([best])) {
        ok = false;
        break;
      }
    }
    if (ok) {
      const out = new Uint8Array(n);
      for (let i = 0; i < n; i++) out[i] = 31 - Math.clz32(domain[i]);
      return out;
    }
  }

  // Deterministic fallback: keep template structure, everything else solid deck.
  return Uint8Array.from(cells, (c) => (c.fixed >= 0 ? c.fixed : Tile.SOLID));
}

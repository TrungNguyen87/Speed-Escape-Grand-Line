/** Stage 4: 2D simplex noise smoothed by cellular automata into organic terrain patches. */
import { createRng } from '../sim/rng';

const F2 = 0.5 * (Math.sqrt(3) - 1);
const G2 = (3 - Math.sqrt(3)) / 6;
const GRAD = [1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1];

export function createSimplex2D(seed: number): (x: number, y: number) => number {
  const rng = createRng(seed);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = rng.int(0, i);
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  const perm = new Uint8Array(512);
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];

  const corner = (x: number, y: number, h: number) => {
    let t = 0.5 - x * x - y * y;
    if (t < 0) return 0;
    t *= t;
    const g = (h & 7) * 2;
    return t * t * (GRAD[g] * x + GRAD[g + 1] * y);
  };

  return (xin, yin) => {
    const s = (xin + yin) * F2;
    const i = Math.floor(xin + s);
    const j = Math.floor(yin + s);
    const t = (i + j) * G2;
    const x0 = xin - (i - t);
    const y0 = yin - (j - t);
    const i1 = x0 > y0 ? 1 : 0;
    const j1 = x0 > y0 ? 0 : 1;
    const ii = i & 255;
    const jj = j & 255;
    return (
      70 *
      (corner(x0, y0, perm[ii + perm[jj]]) +
        corner(x0 - i1 + G2, y0 - j1 + G2, perm[ii + i1 + perm[jj + j1]]) +
        corner(x0 - 1 + 2 * G2, y0 - 1 + 2 * G2, perm[ii + 1 + perm[jj + 1]]))
    );
  };
}

/**
 * Seeds a lanes x rows window of the (level-continuous) noise field, then runs two cellular
 * automata generations (birth >= 5 neighbours, survival >= 4) to form readable pools.
 */
export function organicPatches(
  noise: (x: number, y: number) => number,
  lanes: number,
  rows: number,
  firstRow: number,
  threshold: number
): Uint8Array {
  const PAD = 2;
  const h = rows + PAD * 2;
  let field = new Uint8Array(lanes * h);
  for (let r = 0; r < h; r++) {
    for (let l = 0; l < lanes; l++) {
      field[r * lanes + l] = noise(l * 0.55, (firstRow + r - PAD) * 0.32) > threshold ? 1 : 0;
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const next = new Uint8Array(field.length);
    for (let r = 0; r < h; r++) {
      for (let l = 0; l < lanes; l++) {
        let n = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dl = -1; dl <= 1; dl++) {
            if (!dr && !dl) continue;
            const rr = r + dr;
            const ll = l + dl;
            if (rr >= 0 && rr < h && ll >= 0 && ll < lanes) n += field[rr * lanes + ll];
          }
        }
        const alive = field[r * lanes + l] === 1;
        next[r * lanes + l] = (alive ? n >= 4 : n >= 5) ? 1 : 0;
      }
    }
    field = next;
  }
  return field.slice(PAD * lanes, (PAD + rows) * lanes);
}

/**
 * Difficulty calibration and audit for all 1,000 levels.
 *
 *   npm run measure              tune every level to the target curve, then write
 *                                src/game/data/levels.json, docs/difficulty-report.md and the chart
 *   npm run measure -- --check   re-measure the stored levels and fail if anything drifted
 *
 * Both modes fail (exit code 1) if a level cannot be cleared, or if the average difficulty of
 * the 40 acts or the 10 sagas does not rise strictly from one to the next.
 */
import { fork } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureLevel } from '../src/game/pcg/difficulty';
import { generateLevel, type Level } from '../src/game/pcg/generate';
import { targetRating, threatOf } from '../src/game/pcg/scale';
import { controlsFromByte, makeControls } from '../src/game/pcg/solver';
import { SAGA_CONFIGS } from '../src/game/sagas';
import { NO_HIT, createRunnerConfig, createRunnerState, stepRunner } from '../src/game/sim/runner';
import { SimWorld } from '../src/game/sim/world';

const TOTAL = 1000;
const MAX_CANDIDATES = 18;
const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(dirname(SELF), '..');
const DATA = resolve(ROOT, 'src/game/data/levels.json');
const REPORT = resolve(ROOT, 'docs/difficulty-report.md');
const CHART = resolve(ROOT, 'docs/difficulty-curve.svg');

interface Result {
  id: number;
  variant: number;
  adjust: number;
  rating: number;
  inputs: number;
  precision: number;
  solvable: boolean;
  repairs: number;
}

interface Stored {
  variant: number[];
  adjust: number[];
  rating: number[];
  inputs: number[];
}

/** Replay the verification run against the finished level with the true (unpadded) hitbox. */
function replays(level: Level): boolean {
  const cfg = createRunnerConfig(level.minSpeed);
  const world = new SimWorld(level.chunks);
  const s = createRunnerState(cfg);
  const controls = makeControls();
  for (const byte of level.tape) {
    stepRunner(s, controlsFromByte(byte, controls), world, cfg, null);
    if (s.fell || s.hit !== NO_HIT) return false;
  }
  return s.z <= -level.length;
}

function evaluate(id: number, variant: number, adjust: number): Result {
  const level = generateLevel(id, { variant, pressureAdjust: adjust / 100 });
  const m = measureLevel(level);
  return {
    id,
    variant,
    adjust,
    rating: Math.round(m.rating * 1000) / 1000,
    inputs: m.inputs,
    precision: m.precisionInputs,
    solvable: level.verified && replays(level),
    repairs: level.repairs,
  };
}

/** Try layouts and pressure offsets until the measured rating lands near the target. */
function calibrate(id: number): Result {
  const target = targetRating(id);
  let best: Result | null = null;
  let bestError = Infinity;
  let adjust = 0;
  for (let variant = 0; variant < MAX_CANDIDATES; variant++) {
    const r = evaluate(id, variant, adjust);
    if (r.solvable) {
      const error = Math.abs(Math.log((r.rating + 0.04) / (target + 0.04)));
      if (error < bestError) {
        best = r;
        bestError = error;
      }
      if (error < 0.1) break;
      adjust = Math.max(-20, Math.min(36, adjust + (r.rating < target ? 6 : -6)));
    }
  }
  return best ?? evaluate(id, 0, 0);
}

// ---------------------------------------------------------------- statistics

const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

function groups(values: number[], size: number): number[] {
  return Array.from({ length: values.length / size }, (_, i) => mean(values.slice(i * size, (i + 1) * size)));
}

function notRising(values: number[]): number[] {
  return values.map((v, i) => (i > 0 && v <= values[i - 1] ? i : -1)).filter((i) => i >= 0);
}

function spearman(values: number[]): number {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const rank = new Array<number>(values.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) rank[order[k][1]] = (i + j) / 2;
    i = j + 1;
  }
  const mx = (values.length - 1) / 2;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < values.length; i++) {
    num += (i - mx) * (rank[i] - mx);
    dx += (i - mx) ** 2;
    dy += (rank[i] - mx) ** 2;
  }
  return num / Math.sqrt(dx * dy);
}

// ---------------------------------------------------------------- outputs

function chartSvg(results: Result[]): string {
  const W = 960;
  const H = 440;
  const L = 52;
  const R = 70;
  const T = 76;
  const B = 46;
  const acts = groups(results.map((r) => r.rating), 25);
  const peak = Math.max(...results.map((r) => r.rating), ...results.map((r) => targetRating(r.id)));
  const step = peak > 16 ? 4 : 2;
  const yMax = Math.ceil(peak / step) * step;
  const x = (id: number) => L + ((id - 1) / (TOTAL - 1)) * (W - L - R);
  const y = (v: number) => H - B - (v / yMax) * (H - T - B);
  const n = (v: number) => v.toFixed(1);

  const yTicks = Array.from({ length: yMax / step + 1 }, (_, i) => i * step);
  const xTicks = [1, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
  const dots = results.map((r) => `<circle cx="${n(x(r.id))}" cy="${n(y(r.rating))}" r="1.8"/>`).join('');
  const actLine = acts.map((v, i) => `${i ? 'L' : 'M'}${n(x(i * 25 + 13))} ${n(y(v))}`).join('');
  const target = Array.from({ length: 101 }, (_, i) => Math.max(1, i * 10))
    .map((id, i) => {
      // the smooth curve, without the act-boss bumps
      const v = 0.05 + 8.5 * Math.pow((id - 1) / 999, 1.6);
      return `${i ? 'L' : 'M'}${n(x(id))} ${n(y(v))}`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t d" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">
<title id="t">Measured difficulty of the 1,000 levels</title>
<desc id="d">Difficulty rating per level rises from about 0 at level 1 to about ${n(acts[acts.length - 1])} in the last act.</desc>
<rect width="${W}" height="${H}" fill="#ffffff"/>
<text x="${L}" y="26" font-size="17" font-weight="600" fill="#191919">Measured difficulty of the 1,000 levels</text>
<text x="${L}" y="44" font-size="12" fill="#666666">Rating = minus the log of the modelled first-try clear chance (higher is harder)</text>
<g font-size="12" fill="#666666">
<circle cx="${L + 4}" cy="60" r="3" fill="#519ced"/><text x="${L + 13}" y="64">one level</text>
<line x1="${L + 82}" y1="60" x2="${L + 102}" y2="60" stroke="#1757ac" stroke-width="2"/><text x="${L + 108}" y="64">act average (25 levels)</text>
<line x1="${L + 256}" y1="60" x2="${L + 276}" y2="60" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"/><text x="${L + 282}" y="64">design target</text>
</g>
<g stroke="#ebebeb" stroke-width="1">${yTicks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${n(y(v))}" y2="${n(y(v))}"/>`).join('')}</g>
<g font-size="11" fill="#666666" text-anchor="end">${yTicks.map((v) => `<text x="${L - 8}" y="${n(y(v) + 4)}">${v}</text>`).join('')}</g>
<g font-size="11" fill="#666666" text-anchor="middle">${xTicks.map((id) => `<text x="${n(x(id))}" y="${H - B + 17}">${id}</text>`).join('')}
<text x="${n((L + W - R) / 2)}" y="${H - 8}">level</text></g>
<g fill="#519ced" fill-opacity="0.4">${dots}</g>
<path d="${target}" fill="none" stroke="#666666" stroke-width="1.5" stroke-dasharray="6 4"/>
<path d="${actLine}" fill="none" stroke="#1757ac" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
<text x="${W - R + 8}" y="${n(y(0.05 + 8.5) + 4)}" font-size="11" fill="#666666">target</text>
</svg>
`;
}

function report(results: Result[], failures: string[]): string {
  const ratings = results.map((r) => r.rating);
  const sagaMeans = groups(ratings, 100);
  const row = (i: number) => {
    const seg = results.slice(i * 100, (i + 1) * 100);
    const m = sagaMeans[i];
    return `| ${i + 1} | ${SAGA_CONFIGS[i].name} | ${m.toFixed(2)} | ${mean(seg.map((r) => targetRating(r.id))).toFixed(2)} | ${mean(seg.map((r) => r.inputs)).toFixed(1)} | ${mean(seg.map((r) => r.precision)).toFixed(2)} | ${threatOf(m).label} |`;
  };
  return `# Difficulty report

Generated by \`npm run measure\`. Do not edit by hand.

![Measured difficulty of the 1,000 levels](difficulty-curve.svg)

## Result

${failures.length ? failures.map((f) => `- **FAILED:** ${f}`).join('\n') : '- All checks passed.'}
- ${results.filter((r) => r.solvable).length} of ${TOTAL} levels are cleared by the verification bot, replayed with the game's real hitbox.
- Average rating rises from act to act in ${39 - notRising(groups(ratings, 25)).length} of 39 steps, and from saga to saga in ${9 - notRising(groups(ratings, 100)).length} of 9.
- Rank correlation between level number and measured rating (Spearman): **${spearman(ratings).toFixed(3)}**.

| Saga | Name | Mean rating | Target | Required inputs | Precision inputs (150 ms or tighter) | Threat |
| ---: | --- | ---: | ---: | ---: | ---: | --- |
${sagaMeans.map((_, i) => row(i)).join('\n')}

## How a level is measured

1. The generator's bot records the inputs of one successful run.
2. Inputs that are not needed to survive are removed.
3. Each remaining input is pressed earlier and later (steps of 50 ms, up to 300 ms) and the bot
   replans from there. The offsets that can still be survived form that input's timing window.
4. A player's timing error is modelled as normal noise (60 ms, larger when inputs come less than
   0.6 s apart). The chance of hitting each window multiplies into a clear chance; the rating is
   minus its natural logarithm.

The rating is a model, not a measurement of real players: use it to compare levels, not to promise
a clear rate. Levels are tuned by choosing, for each one, the layout and hazard pressure whose
rating is closest to the target curve in \`src/game/pcg/scale.ts\`.
`;
}

function audit(results: Result[]): string[] {
  const failures: string[] = [];
  const unsolvable = results.filter((r) => !r.solvable).map((r) => r.id);
  if (unsolvable.length) failures.push(`unsolvable levels: ${unsolvable.slice(0, 20).join(', ')}`);
  const ratings = results.map((r) => r.rating);
  const acts = notRising(groups(ratings, 25));
  if (acts.length) failures.push(`acts not harder than the act before: ${acts.map((i) => i + 1).join(', ')}`);
  const sagas = notRising(groups(ratings, 100));
  if (sagas.length) failures.push(`sagas not harder than the saga before: ${sagas.map((i) => i + 1).join(', ')}`);
  return failures;
}

// ---------------------------------------------------------------- runner

type Job = 'calibrate' | 'check';

function work(job: Job, shard: number, shards: number): void {
  const stored: Stored | null = job === 'check' ? JSON.parse(readFileSync(DATA, 'utf8')) : null;
  const out: Result[] = [];
  for (let id = shard + 1; id <= TOTAL; id += shards) {
    out.push(stored ? evaluate(id, stored.variant[id - 1], stored.adjust[id - 1]) : calibrate(id));
  }
  process.send!(out, () => process.exit(0));
}

async function runShards(job: Job): Promise<Result[]> {
  const shards = Math.max(1, Math.min(8, availableParallelism()));
  const parts = await Promise.all(
    Array.from(
      { length: shards },
      (_, shard) =>
        new Promise<Result[]>((done, fail) => {
          const child = fork(SELF, ['--worker', job, String(shard), String(shards)]);
          child.on('message', (m) => done(m as Result[]));
          child.on('error', fail);
          child.on('exit', (code) => code && fail(new Error(`worker ${shard} exited with ${code}`)));
        })
    )
  );
  return parts.flat().sort((a, b) => a.id - b.id);
}

async function main(): Promise<void> {
  const check = process.argv.includes('--check');
  const started = Date.now();
  const results = await runShards(check ? 'check' : 'calibrate');
  const failures = audit(results);

  if (check) {
    const stored: Stored = JSON.parse(readFileSync(DATA, 'utf8'));
    const drifted = results.filter((r) => Math.abs(r.rating - stored.rating[r.id - 1]) > 0.002).map((r) => r.id);
    if (drifted.length) failures.push(`stored ratings are stale for levels: ${drifted.slice(0, 20).join(', ')}`);
  } else {
    mkdirSync(dirname(DATA), { recursive: true });
    mkdirSync(dirname(REPORT), { recursive: true });
    const stored: Stored = {
      variant: results.map((r) => r.variant),
      adjust: results.map((r) => r.adjust),
      rating: results.map((r) => r.rating),
      inputs: results.map((r) => r.inputs),
    };
    writeFileSync(DATA, JSON.stringify(stored) + '\n');
    writeFileSync(CHART, chartSvg(results));
    writeFileSync(REPORT, report(results, failures));
  }

  const ratings = results.map((r) => r.rating);
  console.log(`${check ? 'checked' : 'calibrated'} ${results.length} levels in ${((Date.now() - started) / 1000).toFixed(0)}s`);
  console.log('saga means  ', groups(ratings, 100).map((v) => v.toFixed(2)).join('  '));
  console.log('act means   ', groups(ratings, 25).map((v) => v.toFixed(2)).join(' '));
  console.log('spearman    ', spearman(ratings).toFixed(3));
  const errors = results.map((r) => Math.abs(r.rating - targetRating(r.id)) / (targetRating(r.id) + 0.04));
  console.log('within 25% of target:', errors.filter((e) => e < 0.25).length);
  if (failures.length) {
    console.error(failures.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('all checks passed');
  }
}

if (process.argv[2] === '--worker') work(process.argv[3] as Job, Number(process.argv[4]), Number(process.argv[5]));
else void main();

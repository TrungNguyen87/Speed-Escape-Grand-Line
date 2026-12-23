/**
 * The difficulty meter. It replays the bot's verified run, throws away inputs that were not
 * needed, then presses every remaining input earlier and later and lets the bot replan from
 * there, which gives the real timing window of each decision. A human's timing noise turns a
 * window into a success probability; the product over the run is the chance of a first-try clear.
 *
 *   rating     = -ln(clear odds), additive over inputs (0 = nothing can go wrong)
 *   clearOdds  = e^-rating
 */
import { TICK } from '../sim/constants';
import { NO_HIT, createRunnerConfig, createRunnerState, stepRunner, type RunnerConfig, type RunnerState } from '../sim/runner';
import type { Chunk } from '../sim/types';
import { SimWorld } from '../sim/world';
import { INPUT_JUMP, INPUT_LEFT, INPUT_RIGHT, INPUT_SLIDE, controlsFromByte, makeControls, solve } from './solver';

export interface Measurement {
  rating: number;
  clearOdds: number;
  /** Inputs that are actually required to survive. */
  inputs: number;
  inputsPerSec: number;
  /** Median and tightest timing windows, seconds. */
  medianWindow: number;
  tightWindow: number;
  /** Inputs that must land within a window of 150 ms or less. */
  precisionInputs: number;
  seconds: number;
}

export interface Measurable {
  chunks: Chunk[];
  tape: Uint8Array;
  minSpeed: number;
}

/** Human timing noise (standard deviation, seconds) with time to prepare. */
const SIGMA = 0.06;
/** Inputs closer together than this get noisier: there is no time to settle. */
const RECOVERY = 0.6;
/** Small cost per required input: attention is finite even when timing is generous. */
const PER_INPUT = 0.004;
const SHIFT_STEP = 3;
const SHIFT_MAX = 18;
/** How far past a moved input the run must still be survivable (ticks). */
const HORIZON = 66;
/** Search nodes allowed when replanning after a moved input. */
const REPLAN_BUDGET = 260;

interface Command {
  start: number;
  len: number;
  bits: number;
  /** Bits this command owns on the ticks it occupies (a steer overrides either direction). */
  mask: number;
}

function commandsOf(tape: Uint8Array): Command[] {
  const out: Command[] = [];
  const steer = INPUT_LEFT | INPUT_RIGHT;
  for (let t = 0; t < tape.length; t++) {
    const b = tape[t];
    if (b & INPUT_JUMP) out.push({ start: t, len: 1, bits: INPUT_JUMP, mask: INPUT_JUMP });
    if (b & INPUT_SLIDE) out.push({ start: t, len: 1, bits: INPUT_SLIDE, mask: INPUT_SLIDE });
    const s = b & steer;
    if (s && (t === 0 || (tape[t - 1] & steer) !== s)) {
      let len = 1;
      while (t + len < tape.length && (tape[t + len] & steer) === s) len++;
      out.push({ start: t, len, bits: s, mask: steer });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/** Copy of the tape with one command removed, or moved by `shift` ticks. */
function edit(tape: Uint8Array, cmd: Command, shift: number | null): Uint8Array {
  const out = tape.slice();
  for (let t = cmd.start; t < cmd.start + cmd.len; t++) out[t] &= ~cmd.bits;
  if (shift !== null) {
    const from = Math.max(0, cmd.start + shift);
    for (let t = from; t < Math.min(out.length, cmd.start + shift + cmd.len); t++) out[t] = (out[t] & ~cmd.mask) | cmd.bits;
  }
  return out;
}

function converged(a: RunnerState, b: RunnerState): boolean {
  return (
    a.grounded === b.grounded &&
    a.jumpsLeft === b.jumpsLeft &&
    a.lastTrigger === b.lastTrigger &&
    a.crumbleKey === b.crumbleKey &&
    Math.abs(a.x - b.x) < 0.03 &&
    Math.abs(a.y - b.y) < 0.03 &&
    Math.abs(a.z - b.z) < 0.03 &&
    Math.abs(a.vx - b.vx) < 0.15 &&
    Math.abs(a.vy - b.vy) < 0.3 &&
    Math.abs(a.speed - b.speed) < 0.1 &&
    Math.abs(a.slideT - b.slideT) < 0.04 &&
    Math.abs(a.boostT - b.boostT) < 0.04 &&
    Math.abs(a.cannonT - b.cannonT) < 0.02
  );
}

class Replay {
  /** states[i] is the runner before tick i. */
  readonly states: RunnerState[] = [];
  private readonly controls = makeControls();

  constructor(
    private readonly world: SimWorld,
    private readonly cfg: RunnerConfig,
    public tape: Uint8Array
  ) {
    this.states.push(createRunnerState(cfg));
    this.resimulate(0);
  }

  resimulate(from: number): void {
    const s = { ...this.states[from] };
    this.states.length = from + 1;
    for (let t = from; t < this.tape.length; t++) {
      stepRunner(s, controlsFromByte(this.tape[t], this.controls), this.world, this.cfg, null);
      this.states.push({ ...s });
    }
  }

  /** Can the run still be saved if this input happens `shift` ticks off? */
  tolerates(cmd: Command, shift: number): boolean {
    const start = cmd.start + shift;
    if (start < 0 || start >= this.tape.length) return false;
    const from = Math.min(cmd.start, start);
    const s = { ...this.states[from] };
    const end = Math.min(this.tape.length, start + cmd.len);
    for (let t = from; t < end; t++) {
      let b = this.tape[t];
      if (t >= cmd.start && t < cmd.start + cmd.len) b &= ~cmd.bits;
      if (t >= start) b = (b & ~cmd.mask) | cmd.bits;
      stepRunner(s, controlsFromByte(b, this.controls), this.world, this.cfg, null);
      if (s.fell || s.hit !== NO_HIT) return false;
    }
    const goalZ = this.states[Math.min(this.tape.length, Math.max(cmd.start, start) + cmd.len + HORIZON)].z;
    return (s.z <= goalZ && s.y >= 0) || solve(this.world, this.cfg, s, goalZ, REPLAN_BUDGET).ok;
  }

  /** Does a modified tape still survive? Stops early once it rejoins the original run. */
  survives(tape: Uint8Array, from: number, settled: number): boolean {
    const s = { ...this.states[from] };
    for (let t = from; t < tape.length; t++) {
      stepRunner(s, controlsFromByte(tape[t], this.controls), this.world, this.cfg, null);
      if (s.fell || s.hit !== NO_HIT) return false;
      if (t >= settled && converged(s, this.states[t + 1])) return true;
    }
    return s.y >= 0;
  }
}

/** Gauss error function (Abramowitz & Stegun 7.1.26, |error| < 1.5e-7). */
export function erf(x: number): number {
  const k = 1 / (1 + 0.3275911 * Math.abs(x));
  const y = 1 - k * (0.254829592 + k * (-0.284496736 + k * (1.421413741 + k * (-1.453152027 + k * 1.061405429)))) * Math.exp(-x * x);
  return x < 0 ? -y : y;
}

export function measureLevel(level: Measurable): Measurement {
  const world = new SimWorld(level.chunks);
  const cfg = createRunnerConfig(level.minSpeed);
  const run = new Replay(world, cfg, level.tape.slice());

  // drop inputs the run does not need (artifacts of the bot's search)
  let commands = commandsOf(run.tape);
  const needed: Command[] = [];
  for (const cmd of commands) {
    const without = edit(run.tape, cmd, null);
    if (run.survives(without, cmd.start, cmd.start + cmd.len + 4)) {
      run.tape = without;
      run.resimulate(cmd.start);
    } else {
      needed.push(cmd);
    }
  }
  commands = needed;

  const windows: number[] = [];
  let rating = 0;
  let previous = -Infinity;
  for (const cmd of commands) {
    let early = 0;
    let late = 0;
    while (early - SHIFT_STEP >= -SHIFT_MAX && run.tolerates(cmd, early - SHIFT_STEP)) early -= SHIFT_STEP;
    while (late + SHIFT_STEP <= SHIFT_MAX && run.tolerates(cmd, late + SHIFT_STEP)) late += SHIFT_STEP;
    const window = (late - early + SHIFT_STEP) * TICK;
    windows.push(window);

    const rest = (cmd.start - previous) * TICK;
    previous = cmd.start;
    const sigma = SIGMA * (1 + 1.5 * Math.max(0, (RECOVERY - rest) / RECOVERY));
    const p = Math.max(0.05, erf(window / 2 / (sigma * Math.SQRT2)));
    rating += -Math.log(p) + PER_INPUT;
  }

  const seconds = level.tape.length * TICK;
  const sorted = windows.slice().sort((a, b) => a - b);
  return {
    rating,
    clearOdds: Math.exp(-rating),
    inputs: commands.length,
    inputsPerSec: seconds > 0 ? commands.length / seconds : 0,
    medianWindow: sorted.length ? sorted[sorted.length >> 1] : SHIFT_MAX * 2 * TICK,
    tightWindow: sorted.length ? sorted[0] : SHIFT_MAX * 2 * TICK,
    precisionInputs: windows.filter((w) => w <= 0.151).length,
    seconds,
  };
}

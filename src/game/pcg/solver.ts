/**
 * Stage 6: solvability bot. A depth-first search over controller inputs that drives the very same
 * physics as the game (with a hitbox margin), memoising dead states. It returns the input tape of
 * a successful run, which the difficulty meter and the autopilot replay tick for tick.
 */
import { NO_HIT, stepRunner, type Controls, type RunnerConfig, type RunnerState } from '../sim/runner';
import type { SimWorld } from '../sim/world';

/** Tape byte layout, one byte per simulation tick. */
export const INPUT_LEFT = 1;
export const INPUT_RIGHT = 2;
export const INPUT_JUMP = 4;
export const INPUT_SLIDE = 8;
export const INPUT_HOLD = 16;

export function controlsFromByte(b: number, out: Controls): Controls {
  out.steer = b & INPUT_LEFT ? -1 : b & INPUT_RIGHT ? 1 : 0;
  out.jump = (b & INPUT_JUMP) !== 0;
  out.slide = (b & INPUT_SLIDE) !== 0;
  out.jumpHeld = (b & INPUT_HOLD) !== 0;
  out.dash = false;
  return out;
}

export function makeControls(): Controls {
  return { steer: 0, jump: false, jumpHeld: false, slide: false, dash: false };
}

/** Ticks between bot decisions (8 ticks = 133 ms, a brisk human input rate). */
const BLOCK = 8;

export interface SolveResult {
  ok: boolean;
  tape: number[];
  end: RunnerState;
  /** Furthest (most negative) z any branch reached; locates the blocking obstacle on failure. */
  deepestZ: number;
  nodes: number;
}

/** Past the goal and not already dropping into a gap (the next chunk starts from this state). */
function reached(s: RunnerState, goalZ: number): boolean {
  return s.z <= goalZ && s.y >= 0;
}

interface Frame {
  state: RunnerState;
  order: number[];
  next: number;
  action: number;
}

// action = mode * 3 + steerIndex; mode 0 none, 1 jump, 2 slide; steer 0 none, 1 left, 2 right
function actionByte(action: number, tick: number): number {
  const mode = (action / 3) | 0;
  const steer = action % 3;
  let b = INPUT_HOLD;
  if (steer === 1) b |= INPUT_LEFT;
  else if (steer === 2) b |= INPUT_RIGHT;
  if (tick === 0) {
    if (mode === 1) b |= INPUT_JUMP;
    else if (mode === 2) b |= INPUT_SLIDE;
  }
  return b;
}

function orderFor(s: RunnerState, prevAction: number): number[] {
  const prev = prevAction % 3;
  const steers = prev === 0 ? [0, 1, 2] : [prev, 0, prev === 1 ? 2 : 1];
  const order: number[] = [...steers];
  if (s.grounded || s.coyote > 0 || s.jumpsLeft > 0) for (const st of steers) order.push(3 + st);
  if (s.slideT <= 0.15 && !s.diving) for (const st of steers) order.push(6 + st);
  return order;
}

function stateKey(s: RunnerState): number {
  const zb = Math.round(-s.z * 2) + 16;
  const xb = Math.round((s.x + 8) * 2);
  const yb = Math.max(0, Math.round((s.y + 5) * 2.5));
  const vyb = s.grounded ? 0 : s.vy > 4 ? 1 : s.vy < -4 ? 2 : 3;
  const flags = (s.slideT > 0 ? 1 : 0) + (s.diving ? 2 : 0);
  const tb = Math.round(s.t * 6) % 512;
  return ((((((zb * 512 + tb) * 64 + xb) * 64 + yb) * 4 + vyb) * 8 + s.jumpsLeft) * 4 + flags);
}

export function solve(
  world: SimWorld,
  cfg: RunnerConfig,
  start: RunnerState,
  goalZ: number,
  budget = 25000
): SolveResult {
  const controls = makeControls();
  const visited = new Set<number>();
  const stack: Frame[] = [{ state: { ...start }, order: orderFor(start, 0), next: 0, action: 0 }];
  let deepestZ = start.z;
  let nodes = 0;

  while (stack.length) {
    const frame = stack[stack.length - 1];
    if (frame.next >= frame.order.length) {
      stack.pop();
      continue;
    }
    const action = frame.order[frame.next++];
    const s: RunnerState = { ...frame.state };
    let alive = true;
    let ticks = 0;
    for (; ticks < BLOCK; ticks++) {
      stepRunner(s, controlsFromByte(actionByte(action, ticks), controls), world, cfg, null);
      if (s.fell || s.hit !== NO_HIT) {
        alive = false;
        break;
      }
      if (reached(s, goalZ)) {
        ticks++;
        break;
      }
    }
    nodes++;
    if (nodes > budget) break;
    if (!alive) {
      if (s.z < deepestZ) deepestZ = s.z;
      continue;
    }
    if (reached(s, goalZ)) {
      const tape: number[] = [];
      for (let f = 1; f < stack.length; f++) {
        for (let t = 0; t < BLOCK; t++) tape.push(actionByte(stack[f].action, t));
      }
      for (let t = 0; t < ticks; t++) tape.push(actionByte(action, t));
      return { ok: true, tape, end: s, deepestZ: s.z, nodes };
    }
    const key = stateKey(s);
    if (visited.has(key)) continue;
    visited.add(key);
    if (s.z < deepestZ) deepestZ = s.z;
    stack.push({ state: s, order: orderFor(s, action), next: 0, action });
  }

  return { ok: false, tape: [], end: start, deepestZ, nodes };
}

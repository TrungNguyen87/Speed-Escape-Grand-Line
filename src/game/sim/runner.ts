/**
 * Deterministic kinematic runner controller, stepped at a fixed 60 Hz.
 * The solver bot, difficulty meter, autopilot and live game all call `stepRunner`.
 */
import {
  BOOST_TIME,
  CANNON_HEIGHT,
  CANNON_SPEED,
  CANNON_TIME,
  COYOTE_TIME,
  CRUMBLE_DELAY,
  DASH_COOLDOWN,
  DASH_TIME,
  DEATH_Y,
  DIVE_VELOCITY,
  DOUBLE_JUMP_FACTOR,
  FALL_GRAVITY_MULT,
  GRAVITY,
  JUMP_BUFFER,
  JUMP_CUT_MULT,
  JUMP_VELOCITY,
  PLAYER_RADIUS,
  RAIL_LIMIT,
  SLIDE_HEIGHT,
  SLIDE_TIME,
  STAND_HEIGHT,
  STUMBLE_TIME,
  TICK,
} from './constants';
import { obstacleHits } from './collision';
import { Tile } from './types';
import type { SimWorld } from './world';

export interface Controls {
  /** -1 = left, 1 = right, analog values allowed. */
  steer: number;
  /** Pressed this tick. */
  jump: boolean;
  jumpHeld: boolean;
  /** Pressed this tick. */
  slide: boolean;
  dash: boolean;
}

export interface RunnerConfig {
  baseSpeed: number;
  maxJumps: number;
  jumpVelocity: number;
  /** Hitbox scale. The solver uses 1.15 (15% safety margin); the live game uses 1. */
  pad: number;
  iceGrip: number;
  quicksandImmune: boolean;
  /** Barricades stumble the runner instead of knocking them out. */
  softObstacles: boolean;
  /** The Ice fruit freezes the sea: gaps carry the runner and lava is harmless. */
  seaWalker: boolean;
}

export const NO_HIT = -1;
export const LAVA_HIT = -2;

export interface RunnerState {
  t: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  speed: number;
  grounded: boolean;
  coyote: number;
  buffer: number;
  jumpsLeft: number;
  slideT: number;
  diving: boolean;
  dashT: number;
  dashCd: number;
  boostT: number;
  cannonT: number;
  invuln: number;
  stumbleT: number;
  crumbleKey: number;
  crumbleT: number;
  lastTrigger: number;
  onTile: Tile;
  fell: boolean;
  /** NO_HIT, LAVA_HIT or the id of the obstacle touched this tick. */
  hit: number;
}

export type SimEventType =
  | 'jump'
  | 'doubleJump'
  | 'land'
  | 'slide'
  | 'boost'
  | 'dash'
  | 'cannon'
  | 'ring'
  | 'stumble'
  | 'smash'
  | 'crumble';

export interface SimEvent {
  type: SimEventType;
  id?: number;
}

export function createRunnerConfig(baseSpeed: number, overrides: Partial<RunnerConfig> = {}): RunnerConfig {
  return {
    baseSpeed,
    maxJumps: 2,
    jumpVelocity: JUMP_VELOCITY,
    pad: 1,
    iceGrip: 3.5,
    quicksandImmune: false,
    softObstacles: false,
    seaWalker: false,
    ...overrides,
  };
}

export function createRunnerState(cfg: RunnerConfig, z = -1, x = 0): RunnerState {
  return {
    t: 0,
    x,
    y: 0,
    z,
    vx: 0,
    vy: 0,
    speed: cfg.baseSpeed,
    grounded: true,
    coyote: 0,
    buffer: 0,
    jumpsLeft: cfg.maxJumps,
    slideT: 0,
    diving: false,
    dashT: 0,
    dashCd: 0,
    boostT: 0,
    cannonT: 0,
    invuln: 0,
    stumbleT: 0,
    crumbleKey: -1,
    crumbleT: 0,
    lastTrigger: -1,
    onTile: Tile.SOLID,
    fell: false,
    hit: NO_HIT,
  };
}

export function runnerHeight(s: RunnerState): number {
  return s.slideT > 0 || s.diving ? SLIDE_HEIGHT : STAND_HEIGHT;
}

const FORWARD_DAMP = 1 - Math.exp(-6.5 * TICK);
const LATERAL_DAMP = 1 - Math.exp(-16 * TICK);

function tryJump(s: RunnerState, cfg: RunnerConfig, events: SimEvent[] | null): void {
  if (s.grounded || s.coyote > 0) {
    const prism = s.onTile === Tile.SEA_PRISM ? 0.82 : 1;
    s.vy = cfg.jumpVelocity * prism;
    s.grounded = false;
    s.coyote = 0;
    s.jumpsLeft = cfg.maxJumps - 1;
    s.slideT = 0;
    s.buffer = 0;
    events?.push({ type: 'jump' });
  } else if (s.jumpsLeft > 0) {
    s.vy = cfg.jumpVelocity * DOUBLE_JUMP_FACTOR;
    s.jumpsLeft--;
    s.diving = false;
    s.slideT = 0;
    s.buffer = 0;
    events?.push({ type: 'doubleJump' });
  } else {
    s.buffer = JUMP_BUFFER;
  }
}

export function stepRunner(
  s: RunnerState,
  c: Controls,
  world: SimWorld,
  cfg: RunnerConfig,
  events: SimEvent[] | null
): void {
  const dt = TICK;
  s.t += dt;
  s.hit = NO_HIT;

  if (s.buffer > 0) s.buffer -= dt;
  if (s.slideT > 0) s.slideT -= dt;
  if (s.dashT > 0) s.dashT -= dt;
  if (s.dashCd > 0) s.dashCd -= dt;
  if (s.boostT > 0) s.boostT -= dt;
  if (s.invuln > 0) s.invuln -= dt;
  if (s.stumbleT > 0) s.stumbleT -= dt;
  if (s.coyote > 0) {
    s.coyote -= dt;
    // walking off an edge without jumping spends the ground jump
    if (s.coyote <= 0 && !s.grounded && s.jumpsLeft === cfg.maxJumps) s.jumpsLeft--;
  }

  if (c.dash && s.dashCd <= 0 && s.cannonT <= 0) {
    s.dashT = DASH_TIME;
    s.dashCd = DASH_COOLDOWN;
    if (s.invuln < 0.55) s.invuln = 0.55;
    events?.push({ type: 'dash' });
  }

  // ---- forward ----
  let target = cfg.baseSpeed;
  if (s.grounded) {
    if (s.onTile === Tile.ICE) target *= 1.14;
    else if (s.onTile === Tile.QUICKSAND && !cfg.quicksandImmune) target *= 0.56;
  }
  if (s.boostT > 0) target *= 1.45;
  if (s.dashT > 0) target *= 1.6;
  if (s.stumbleT > 0) target *= 0.6;
  s.speed += (target - s.speed) * FORWARD_DAMP;
  if (s.cannonT > 0) s.speed = CANNON_SPEED;
  s.z -= s.speed * dt;

  // ---- lateral (ice keeps momentum) ----
  const maxLat = 12.5 + Math.min(5, s.speed * 0.14);
  const k = s.grounded && s.onTile === Tile.ICE ? 1 - Math.exp(-cfg.iceGrip * dt) : LATERAL_DAMP;
  s.vx += (c.steer * maxLat - s.vx) * k;
  s.x += s.vx * dt;
  if (s.x < -RAIL_LIMIT) {
    s.x = -RAIL_LIMIT;
    if (s.vx < 0) s.vx = 0;
  } else if (s.x > RAIL_LIMIT) {
    s.x = RAIL_LIMIT;
    if (s.vx > 0) s.vx = 0;
  }

  // ---- jump / slide input ----
  if (s.cannonT <= 0) {
    if (c.jump) tryJump(s, cfg, events);
    if (c.slide) {
      if (s.grounded) {
        s.slideT = SLIDE_TIME;
        events?.push({ type: 'slide' });
      } else if (!s.diving) {
        s.vy = Math.min(s.vy, DIVE_VELOCITY);
        s.diving = true;
        events?.push({ type: 'slide' });
      }
    }
  }

  // ---- vertical ----
  if (s.cannonT > 0) {
    s.cannonT -= dt;
    s.y += (CANNON_HEIGHT - s.y) * 0.12;
    s.vy = 0;
    s.grounded = false;
    s.diving = false;
    s.slideT = 0;
  } else {
    const prevY = s.y;
    if (!s.grounded) {
      let g = GRAVITY;
      if (s.vy < 0) g *= FALL_GRAVITY_MULT;
      else if (!c.jumpHeld) g *= JUMP_CUT_MULT;
      s.y += s.vy * dt - 0.5 * g * dt * dt;
      s.vy -= g * dt;
    }
    const key = world.tileKey(s.x, s.z);
    const tile = world.tileAt(s.x, s.z);
    const collapsed = tile === Tile.CRUMBLE && s.crumbleKey === key && s.crumbleT > CRUMBLE_DELAY;
    const walkable = cfg.seaWalker || (tile !== Tile.GAP && !collapsed);

    if (s.grounded) {
      if (!walkable) {
        s.grounded = false;
        s.coyote = COYOTE_TIME;
        s.vy = 0;
      }
    } else if (s.y <= 0 && s.vy <= 0 && walkable && prevY >= -0.45) {
      s.y = 0;
      s.vy = 0;
      s.grounded = true;
      s.coyote = 0;
      s.jumpsLeft = cfg.maxJumps;
      s.onTile = tile;
      events?.push({ type: 'land' });
      if (s.diving) {
        s.diving = false;
        s.slideT = SLIDE_TIME * 0.8;
      }
      if (s.buffer > 0) tryJump(s, cfg, events);
    }

    if (s.grounded) {
      s.y = 0;
      s.onTile = tile;
      if (tile === Tile.CRUMBLE && s.crumbleKey !== key) {
        s.crumbleKey = key;
        s.crumbleT = 0;
        events?.push({ type: 'crumble', id: key });
      } else if (tile === Tile.LAVA) {
        if (s.invuln <= 0 && !cfg.seaWalker) s.hit = LAVA_HIT;
      } else if (tile === Tile.BOOST) {
        if (s.boostT < 0.8) events?.push({ type: 'boost' });
        s.boostT = BOOST_TIME;
      }
    } else {
      s.onTile = walkable ? tile : Tile.GAP;
    }
    if (s.crumbleKey >= 0) s.crumbleT += dt;
    if (s.y < DEATH_Y) s.fell = true;
  }

  // ---- physics triggers ----
  const trig = world.triggerAt(s.x, s.y, s.z, s.lastTrigger);
  if (trig) {
    s.lastTrigger = trig.id;
    if (trig.kind === 'WIND_RING') {
      s.vy = cfg.jumpVelocity * 1.05;
      s.grounded = false;
      s.diving = false;
      s.jumpsLeft = cfg.maxJumps - 1;
      events?.push({ type: 'ring', id: trig.id });
    } else if (trig.kind === 'CANNON_LAUNCHER') {
      s.cannonT = CANNON_TIME;
      s.invuln = Math.max(s.invuln, CANNON_TIME + 0.35);
      events?.push({ type: 'cannon', id: trig.id });
    } else {
      s.boostT = BOOST_TIME;
      events?.push({ type: 'boost', id: trig.id });
    }
  }

  // ---- hazards ----
  if (s.invuln <= 0 && s.cannonT <= 0 && s.hit === NO_HIT) {
    const r = PLAYER_RADIUS * cfg.pad;
    const y0 = s.y;
    const y1 = s.y + runnerHeight(s);
    const ci = world.chunkIndexAt(s.z);
    for (let i = ci - 1; i <= ci + 1 && s.hit === NO_HIT; i++) {
      const list = world.obstaclesIn(i);
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const o = list[j];
        if (Math.abs(o.z - s.z) > 16 || world.disabled.has(o.id)) continue;
        if (!obstacleHits(o, s.t, s.x, s.z, y0, y1, r)) continue;
        if (o.kind === 'BARRICADE' && s.dashT > 0) {
          world.disabled.add(o.id);
          events?.push({ type: 'smash', id: o.id });
        } else if (o.kind === 'BARRICADE' && cfg.softObstacles) {
          world.disabled.add(o.id);
          s.stumbleT = STUMBLE_TIME;
          events?.push({ type: 'stumble', id: o.id });
        } else {
          s.hit = o.id;
          break;
        }
      }
    }
  }
}

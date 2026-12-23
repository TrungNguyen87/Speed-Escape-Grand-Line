/**
 * Obstacle motion and hit tests. Every hazard is a pure function of run time and/or the runner's
 * position, so the game, the solver bot and replays all agree exactly.
 */
import {
  BARRICADE_H,
  BLADE_HALF_THICK,
  BLADE_HUB_RADIUS,
  BLADE_Y,
  CURTAIN_HEIGHT,
  GATE_DEPTH,
  GATE_HEIGHT,
  HIGH_BEAM_BOTTOM,
  HIGH_BEAM_TOP,
  LASER_HALF,
  LASER_Y,
  LOW_BARRIER_H,
  SLASH_HEIGHT,
  SLASH_TRAVEL,
  SLASH_TRIGGER,
} from './constants';
import type { Obstacle } from './types';

/** Lateral position of swinging gates and rolling boulders at run time t. */
export function oscillatorX(o: Obstacle, t: number): number {
  return o.x + Math.sin(t * o.speed + o.phase) * o.amplitude;
}

export function bladeAngle(o: Obstacle, t: number): number {
  return o.phase + t * o.speed;
}

export function laserActive(o: Obstacle, t: number): boolean {
  return Math.sin(t * o.speed + o.phase) > 0;
}

/** Tidal slashes start travelling towards the runner once they come within range. */
export function slashZ(o: Obstacle, runnerZ: number): number {
  const travelled = Math.max(0, Math.min(SLASH_TRIGGER + 6, SLASH_TRIGGER - (runnerZ - o.z)));
  return o.z + SLASH_TRAVEL * travelled;
}

/** 0..1 fill of a telegraphed blast zone; it detonates (1) just as the runner reaches its edge. */
export function aoeProgress(o: Obstacle, runnerZ: number, speed: number, telegraph: number): number {
  const fireDist = o.radius + 0.6;
  const startDist = fireDist + Math.max(10, speed * telegraph);
  const p = (startDist - (runnerZ - o.z)) / (startDist - fireDist);
  return p < 0 ? 0 : p > 1 ? 1 : p;
}

export function isAoe(kind: Obstacle['kind']): boolean {
  return kind === 'CANNONBALL_AOE' || kind === 'MAGMA_FIST_AOE' || kind === 'LIGHTNING_AOE';
}

/**
 * Does the runner capsule (centre px/pz, radius r, spanning y0..y1) touch obstacle o?
 */
export function obstacleHits(
  o: Obstacle,
  t: number,
  px: number,
  pz: number,
  y0: number,
  y1: number,
  r: number
): boolean {
  const dz = pz - o.z;
  switch (o.kind) {
    case 'LOW_BARRIER':
      return Math.abs(dz) < 0.25 + r && Math.abs(px - o.x) < o.width * 0.5 + r * 0.6 && y0 < LOW_BARRIER_H;
    case 'HIGH_BEAM':
      return (
        Math.abs(dz) < 0.25 + r &&
        Math.abs(px - o.x) < o.width * 0.5 + r * 0.6 &&
        y1 > HIGH_BEAM_BOTTOM &&
        y0 < HIGH_BEAM_TOP
      );
    case 'BARRICADE':
      return Math.abs(dz) < 0.3 + r && Math.abs(px - o.x) < o.width * 0.5 + r * 0.6 && y0 < BARRICADE_H;
    case 'ROLLING_BOULDER': {
      const dx = px - oscillatorX(o, t);
      const rr = o.radius * 0.86 + r;
      return dx * dx + dz * dz < rr * rr && y0 < o.radius * 1.45;
    }
    case 'SWINGING_GATE':
      return (
        Math.abs(dz) < GATE_DEPTH * 0.5 + r &&
        Math.abs(px - oscillatorX(o, t)) < o.width * 0.5 + r * 0.8 &&
        y0 < GATE_HEIGHT &&
        y1 > 0.15
      );
    case 'SPINNING_BLADE': {
      if (Math.abs(dz) > o.radius + 1.5) return false;
      const dx = px - o.x;
      const hub = BLADE_HUB_RADIUS + r;
      if (dx * dx + dz * dz < hub * hub && y0 < 1.5) return true;
      if (y0 > BLADE_Y + BLADE_HALF_THICK || y1 < BLADE_Y - BLADE_HALF_THICK) return false;
      const a = bladeAngle(o, t);
      const ux = Math.cos(a);
      const uz = -Math.sin(a);
      let s = dx * ux + dz * uz;
      s = s > o.radius ? o.radius : s < -o.radius ? -o.radius : s;
      const ex = dx - ux * s;
      const ez = dz - uz * s;
      const reach = BLADE_HALF_THICK + r;
      return ex * ex + ez * ez < reach * reach;
    }
    case 'LASER_SWEEP':
      return Math.abs(dz) < 0.2 + r && y1 > LASER_Y - LASER_HALF && y0 < LASER_Y + LASER_HALF && laserActive(o, t);
    case 'BIRDCAGE_CURTAIN':
      return Math.abs(dz) < 0.15 + r && Math.abs(px - o.x) > o.width * 0.5 - r && y0 < CURTAIN_HEIGHT;
    case 'TIDAL_SLASH':
      return (
        Math.abs(pz - slashZ(o, pz)) < 0.35 + r &&
        Math.abs(px - o.x) < o.width * 0.5 + r * 0.6 &&
        y0 < SLASH_HEIGHT
      );
    default: {
      // telegraphed blast zones (cannonball / magma fist / lightning)
      const dx = px - o.x;
      const rr = o.radius * 0.9 + r * 0.8;
      return dx * dx + dz * dz < rr * rr && y0 < 2.4;
    }
  }
}

/**
 * Hazard models. Sizes mirror sim/collision.ts exactly, and every moving part is posed from the
 * same functions the physics uses, so what you see is what hits you.
 */
import * as THREE from 'three';
import {
  BARRICADE_H,
  BLADE_HUB_RADIUS,
  BLADE_Y,
  CURTAIN_HEIGHT,
  GATE_HEIGHT,
  HIGH_BEAM_BOTTOM,
  HIGH_BEAM_TOP,
  LASER_Y,
  LOW_BARRIER_H,
  TRACK_WIDTH,
} from '../sim/constants';
import { aoeProgress, bladeAngle, laserActive, oscillatorX, slashZ } from '../sim/collision';
import type { Obstacle } from '../sim/types';
import type { SagaConfig } from '../types';
import { Parts, disposeTree, scatter, shade } from './toon';

const HALF = TRACK_WIDTH / 2;

export interface ObstacleFrame {
  /** Run time, the clock every moving hazard follows. */
  t: number;
  runnerZ: number;
  speed: number;
  telegraph: number;
  dt: number;
}

export interface ObstacleView {
  readonly obstacle: Obstacle;
  readonly group: THREE.Group;
  /** Returns true on the frame a telegraphed blast detonates. */
  update(f: ObstacleFrame): boolean;
  destroy(): void;
  restore(): void;
}

const additive = (color: THREE.ColorRepresentation, opacity: number, boost = 1.8) => {
  const m = new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
  m.color.set(color).multiplyScalar(boost);
  return m;
};

const flat = (color: THREE.ColorRepresentation, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });

/** A round sign on the face of a hazard saying what to do: `up` = jump it, `down` = slide under it. */
function cue(p: Parts, up: boolean, y: number, z: number): void {
  p.cyl(0.42, 0.42, 0.08, '#2b1d16', 0, y, z, 20, [Math.PI / 2, 0, 0]);
  p.cyl(0.35, 0.35, 0.1, '#fff6da', 0, y, z, 20, [Math.PI / 2, 0, 0]);
  const tip = up ? 1 : -1;
  for (const s of [-1, 1]) {
    for (const lift of [0.09, -0.09]) p.box(0.29, 0.075, 0.03, '#d62828', s * 0.095, y + lift * tip, z + 0.06, [0, 0, -s * tip * 0.72]);
  }
}

interface Built {
  group: THREE.Group;
  update?: (f: ObstacleFrame) => boolean | void;
  reset?: () => void;
}

function lowBarrier(o: Obstacle, saga: SagaConfig): Built {
  const p = new Parts();
  const w = o.width;
  const wood = saga.palette.sideWall;
  for (const s of [-1, 1]) p.box(0.3, LOW_BARRIER_H, 0.46, shade(wood, 0.1), s * (w / 2 - 0.15), LOW_BARRIER_H / 2, 0);
  const n = Math.max(2, Math.round(w / 0.7));
  const seg = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + seg * (i + 0.5);
    p.box(seg + 0.01, 0.34, 0.4, i % 2 ? '#f8fafc' : '#dc2626', x, LOW_BARRIER_H - 0.18, 0);
  }
  p.round(w - 0.2, 0.22, 0.3, 0.06, wood, 0, 0.34, 0);
  cue(p, true, LOW_BARRIER_H - 0.18, 0.25);
  const group = p.build(0.045);
  group.position.x = o.x;
  return { group };
}

function highBeam(o: Obstacle, saga: SagaConfig): Built {
  const p = new Parts();
  const w = o.width;
  const height = HIGH_BEAM_TOP - HIGH_BEAM_BOTTOM;
  p.round(w, 0.42, 0.46, 0.08, saga.palette.sideWall, 0, HIGH_BEAM_TOP - 0.22, 0);
  const n = Math.max(3, Math.round(w / 0.55));
  const seg = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + seg * (i + 0.5);
    p.box(seg + 0.01, 0.2, 0.5, i % 2 ? '#111827' : '#facc15', x, HIGH_BEAM_BOTTOM + 0.11, 0);
  }
  // hanging cloth so the gap underneath reads as "slide"
  for (let i = 0; i < Math.round(w / 1.2); i++) {
    const x = -w / 2 + 0.6 + i * 1.2;
    p.box(0.5, height - 0.62, 0.05, i % 2 ? saga.palette.accent : saga.palette.pursuerColor, x, HIGH_BEAM_BOTTOM + 0.2 + (height - 0.62) / 2, 0);
  }
  for (const s of [-1, 1]) {
    p.cyl(0.12, 0.16, HIGH_BEAM_TOP + 0.3, '#3f2a14', s * (w / 2 + 0.06), (HIGH_BEAM_TOP + 0.3) / 2, 0, 8);
    p.ball(0.2, saga.palette.railColor, s * (w / 2 + 0.06), HIGH_BEAM_TOP + 0.42, 0, undefined, 8);
  }
  cue(p, false, HIGH_BEAM_TOP - 0.55, 0.3);
  const group = p.build(0.045);
  group.position.x = o.x;
  return { group };
}

function barricade(o: Obstacle): Built {
  const p = new Parts();
  const rand = scatter(o.id * 13 + 5);
  const w = o.width;
  const n = Math.max(1, Math.round(w / 1.1));
  const seg = w / n;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + seg * (i + 0.5);
    p.round(seg - 0.08, 0.95, 0.66, 0.06, '#a9713a', x, 0.48, 0);
    p.box(seg - 0.02, 0.09, 0.72, '#5b3a1e', x, 0.14, 0);
    p.box(seg - 0.02, 0.09, 0.72, '#5b3a1e', x, 0.84, 0);
    p.box(0.1, 1.08, 0.03, '#5b3a1e', x, 0.48, 0.34, [0, 0, 0.75]);
    p.cyl(0.37, 0.37, BARRICADE_H - 0.95, '#8a5a2b', x + (rand() - 0.5) * 0.12, 0.95 + (BARRICADE_H - 0.95) / 2, 0, 10);
    p.torus(0.385, 0.035, '#334155', x, 1.14, 0, [Math.PI / 2, 0, 0]);
    p.torus(0.385, 0.035, '#334155', x, 1.5, 0, [Math.PI / 2, 0, 0]);
  }
  // a painted cross: there is no way over or under
  for (const s of [-1, 1]) p.box(0.17, 1.25, 0.05, '#e63946', 0, 0.66, 0.42, [0, 0, s * 0.72]);
  const group = p.build(0.045);
  group.position.x = o.x;
  return { group };
}

function boulder(o: Obstacle, saga: SagaConfig): Built {
  const rand = scatter(o.id * 29);
  const body = new THREE.IcosahedronGeometry(o.radius, 1);
  const pos = body.getAttribute('position');
  const v = new THREE.Vector3();
  const bumps = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const k = `${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`;
    let s = bumps.get(k);
    if (s === undefined) bumps.set(k, (s = 0.93 + rand() * 0.13));
    v.multiplyScalar(s);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  body.computeVertexNormals();
  const stone = new THREE.Color('#b3a294').lerp(new THREE.Color(saga.palette.sideWall), 0.28);
  const p = new Parts().add(body, stone);
  for (let i = 0; i < 9; i++) {
    const dir = new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize().multiplyScalar(o.radius * 0.9);
    // lighter chips and tufts of moss that show it rolling
    if (i < 4) p.ball(0.26 + rand() * 0.16, '#6ba83f', dir.x, dir.y, dir.z, undefined, 8);
    else p.ball(0.18 + rand() * 0.14, shade(stone, 0.14), dir.x, dir.y, dir.z, undefined, 6);
  }
  const rock = p.build(0.06);
  const group = new THREE.Group();
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(o.radius * 0.95, 20), flat(0x000000, 0.28));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  group.add(rock, shadow);
  let last = o.x;
  return {
    group,
    update({ t }) {
      const x = oscillatorX(o, t);
      group.position.x = x;
      rock.position.y = o.radius * 0.94;
      rock.rotation.z -= (x - last) / o.radius;
      rock.rotation.x = t * 1.7;
      last = x;
    },
  };
}

function gate(o: Obstacle, saga: SagaConfig): Built {
  const p = new Parts();
  const w = o.width;
  const iron = '#475569';
  p.round(w, 0.34, 0.42, 0.08, saga.palette.pursuerColor, 0, GATE_HEIGHT - 0.17, 0);
  p.box(w, 0.24, 0.36, iron, 0, 0.34, 0);
  for (let i = 0; i <= 6; i++) {
    const x = -w / 2 + 0.16 + (i * (w - 0.32)) / 6;
    p.cyl(0.09, 0.09, GATE_HEIGHT - 0.3, iron, x, GATE_HEIGHT / 2, 0, 8);
    p.cone(0.16, 0.34, '#e2e8f0', x, 0.12, 0, 6, [Math.PI, 0, 0]);
  }
  p.torus(0.62, 0.09, saga.palette.accent, 0, 1.9, 0.2);
  p.ball(0.3, saga.palette.accent, 0, 1.9, 0.2, [1, 1, 0.5], 10);
  const body = p.build(0.045);
  const group = new THREE.Group();
  group.add(body);
  // the rail it slides on
  const rail = new THREE.Mesh(new THREE.BoxGeometry(o.amplitude * 2 + w, 0.05, 0.5), flat(0x111827, 0.45));
  rail.position.set(o.x, 0.025, 0);
  group.add(rail);
  return {
    group,
    update({ t }) {
      body.position.x = oscillatorX(o, t);
    },
  };
}

function blade(o: Obstacle): Built {
  const post = new Parts();
  post.cyl(BLADE_HUB_RADIUS * 0.66, BLADE_HUB_RADIUS, 1.5, '#334155', 0, 0.75, 0, 12);
  post.torus(BLADE_HUB_RADIUS * 0.8, 0.08, '#f59e0b', 0, 0.3, 0, [Math.PI / 2, 0, 0]);
  post.ball(0.34, '#dc2626', 0, 1.56, 0, undefined, 10);
  const rotor = new Parts();
  rotor.box(o.radius * 2, 0.16, 0.34, '#e2e8f0', 0, 0, 0);
  rotor.box(o.radius * 2 - 0.3, 0.2, 0.1, '#dc2626', 0, 0, 0);
  for (const s of [-1, 1]) rotor.cone(0.26, 0.7, '#f8fafc', s * (o.radius - 0.05), 0, 0, 4, [0, 0, -s * Math.PI / 2]);
  const arm = rotor.build(0.035);
  arm.position.y = BLADE_Y;
  const sweep = new THREE.Mesh(new THREE.RingGeometry(o.radius * 0.45, o.radius, 40, 1), additive(0xff6b4a, 0.16, 1.2));
  sweep.rotation.x = -Math.PI / 2;
  sweep.position.y = BLADE_Y - 0.02;
  const group = new THREE.Group();
  group.add(post.build(0.04), arm, sweep);
  group.position.x = o.x;
  return {
    group,
    update({ t }) {
      arm.rotation.y = bladeAngle(o, t);
    },
  };
}

function laser(o: Obstacle): Built {
  const p = new Parts();
  for (const s of [-1, 1]) {
    p.round(0.55, 1.7, 0.7, 0.1, '#334155', s * (HALF + 0.05), 0.85, 0);
    p.ball(0.24, '#fde047', s * (HALF - 0.22), LASER_Y, 0, undefined, 10);
  }
  const posts = p.build(0.04);
  const beam = new THREE.Group();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, TRACK_WIDTH, 8), additive(0xfff7c2, 1, 3));
  const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, TRACK_WIDTH, 10), additive(0xffb300, 0.45, 1.6));
  core.rotation.z = halo.rotation.z = Math.PI / 2;
  beam.add(core, halo);
  beam.position.y = LASER_Y;
  const warn = new THREE.Mesh(new THREE.BoxGeometry(TRACK_WIDTH, 0.02, 0.14), flat(0xef4444, 0.6));
  warn.position.y = 0.03;
  const group = new THREE.Group();
  group.add(posts, beam, warn);
  return {
    group,
    update({ t }) {
      const on = laserActive(o, t);
      beam.visible = on;
      // flicker just before it fires
      (warn.material as THREE.MeshBasicMaterial).opacity = on ? 0.8 : laserActive(o, t + 0.45) ? 0.35 + 0.4 * Math.abs(Math.sin(t * 22)) : 0.18;
      halo.scale.x = halo.scale.z = 1 + 0.18 * Math.sin(t * 40);
    },
  };
}

function curtain(o: Obstacle): Built {
  const strings = new THREE.Group();
  const string = additive(0xff5ea8, 0.85, 1.5);
  const geo = new THREE.BoxGeometry(0.035, CURTAIN_HEIGHT, 0.035);
  const open = o.width / 2;
  for (let x = -HALF + 0.1; x <= HALF - 0.1; x += 0.42) {
    if (Math.abs(x - o.x) < open) continue;
    const s = new THREE.Mesh(geo, string);
    s.position.set(x, CURTAIN_HEIGHT / 2, 0);
    s.rotation.z = Math.sin(x * 3.1) * 0.02;
    strings.add(s);
  }
  const p = new Parts();
  for (const s of [-1, 1]) {
    p.cyl(0.14, 0.18, CURTAIN_HEIGHT, '#fef3c7', o.x + s * (open + 0.14), CURTAIN_HEIGHT / 2, 0, 9);
    p.ball(0.26, '#f43f5e', o.x + s * (open + 0.14), CURTAIN_HEIGHT + 0.2, 0, undefined, 10);
  }
  p.box(TRACK_WIDTH + 0.4, 0.24, 0.24, '#9f1239', 0, CURTAIN_HEIGHT, 0);
  const guide = new THREE.Mesh(new THREE.PlaneGeometry(o.width, 1.6), additive(0x86efac, 0.35, 1.2));
  guide.rotation.x = -Math.PI / 2;
  guide.position.set(o.x, 0.04, 0);
  const group = new THREE.Group();
  group.add(strings, p.build(0.04), guide);
  return {
    group,
    update({ t }) {
      string.opacity = 0.7 + 0.2 * Math.sin(t * 9);
    },
  };
}

function tidalSlash(o: Obstacle): Built {
  const group = new THREE.Group();
  const blade = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.TorusGeometry(1.55, 0.22, 8, 28, Math.PI), additive(0x38e8ff, 0.95, 1.9));
  const inner = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.12, 8, 24, Math.PI), additive(0xffffff, 0.8, 1.6));
  for (const m of [outer, inner]) m.scale.set(1.06, 0.68, 1);
  blade.add(outer, inner);
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 2.4), additive(0x38bdf8, 0.22, 1.2));
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.05, -1.3);
  blade.add(wake);
  blade.position.y = 0.16;
  group.add(blade);
  group.position.x = o.x;
  return {
    group,
    update({ t, runnerZ }) {
      group.position.z = slashZ(o, runnerZ);
      outer.scale.y = 0.68 + Math.sin(t * 26) * 0.05;
    },
  };
}

function blast(o: Obstacle): Built {
  const color = o.kind === 'LIGHTNING_AOE' ? 0x7dd3fc : o.kind === 'MAGMA_FIST_AOE' ? 0xff7a1a : 0xff3b30;
  const group = new THREE.Group();
  group.position.x = o.x;
  const ring = new THREE.Mesh(new THREE.RingGeometry(o.radius * 0.86, o.radius, 40), flat(color, 0.85));
  const fill = new THREE.Mesh(new THREE.CircleGeometry(o.radius * 0.86, 32), flat(color, 0.3));
  ring.rotation.x = fill.rotation.x = -Math.PI / 2;
  ring.position.y = 0.05;
  fill.position.y = 0.04;

  const shot = new THREE.Group();
  if (o.kind === 'LIGHTNING_AOE') {
    const bolt = new Parts();
    for (let i = 0; i < 6; i++) bolt.box(0.2, 1.5, 0.2, 0xffffff, (i % 2 ? 0.3 : -0.3), i * 1.2, 0, [0, 0, i % 2 ? 0.45 : -0.45]);
    const mesh = new THREE.Mesh(bolt.geometry(false), additive(0xbfe9ff, 0.95, 2.5));
    shot.add(mesh);
  } else if (o.kind === 'MAGMA_FIST_AOE') {
    const fist = new Parts();
    const r = o.radius * 0.45;
    fist.ball(r, '#7c2d12', 0, 0, 0, [1.1, 1, 1], 10);
    for (let i = 0; i < 4; i++) fist.ball(r * 0.36, '#ea580c', (i - 1.5) * r * 0.52, -r * 0.55, r * 0.5, undefined, 8);
    fist.cyl(r * 0.7, r * 0.45, r * 2.2, '#ea580c', 0, r * 1.7, 0, 10);
    shot.add(fist.build(0.05));
  } else {
    const ball = new Parts();
    ball.ball(o.radius * 0.45, '#1f2937', 0, 0, 0, undefined, 14);
    ball.cyl(0.12, 0.12, 0.3, '#94a3b8', 0, o.radius * 0.5, 0, 8);
    ball.ball(0.14, '#fde047', 0, o.radius * 0.72, 0, undefined, 6);
    shot.add(ball.build(0.05));
  }

  // what remains is a standing wall of fire / sparks that keeps the zone deadly
  const pillar = new THREE.Group();
  const outer = new THREE.Mesh(new THREE.CylinderGeometry(o.radius * 0.66, o.radius * 0.9, 2.4, 20, 1, true), additive(color, 0.34, 1.6));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(o.radius * 0.55, 2.7, 9, 1, true), additive(0xfff1a8, 0.42, 1.5));
  outer.position.y = 1.2;
  inner.position.y = 1.35;
  const crater = new THREE.Mesh(new THREE.CircleGeometry(o.radius, 24), flat(0x1a0b06, 0.7));
  crater.rotation.x = -Math.PI / 2;
  crater.position.y = 0.035;
  pillar.add(crater, outer, inner);
  pillar.visible = false;

  group.add(ring, fill, shot, pillar);
  let fired = false;
  return {
    group,
    reset() {
      fired = false;
    },
    update({ t, runnerZ, speed, telegraph }) {
      const p = aoeProgress(o, runnerZ, speed, telegraph);
      const live = p < 1;
      ring.visible = fill.visible = live;
      shot.visible = live && p > 0;
      pillar.visible = !live;
      if (live) {
        fill.scale.setScalar(0.08 + 0.92 * p);
        (ring.material as THREE.MeshBasicMaterial).opacity = p > 0 ? 0.5 + 0.45 * Math.abs(Math.sin(t * (8 + p * 16))) : 0.35;
        shot.position.y = (1 - p * p) * 15 + o.radius * 0.45;
        return false;
      }
      inner.rotation.y = t * 7;
      outer.rotation.y = -t * 3;
      inner.scale.y = 0.85 + 0.2 * Math.sin(t * 19 + o.id);
      const first = !fired;
      fired = true;
      return first;
    },
  };
}

const BUILDERS: Record<Obstacle['kind'], (o: Obstacle, saga: SagaConfig) => Built> = {
  LOW_BARRIER: lowBarrier,
  HIGH_BEAM: highBeam,
  BARRICADE: barricade,
  ROLLING_BOULDER: boulder,
  SWINGING_GATE: gate,
  SPINNING_BLADE: blade,
  LASER_SWEEP: laser,
  BIRDCAGE_CURTAIN: curtain,
  TIDAL_SLASH: tidalSlash,
  CANNONBALL_AOE: blast,
  MAGMA_FIST_AOE: blast,
  LIGHTNING_AOE: blast,
};

export function createObstacleView(o: Obstacle, saga: SagaConfig): ObstacleView {
  const built = BUILDERS[o.kind](o, saga);
  const group = new THREE.Group();
  group.position.z = o.z;
  group.add(built.group);
  // builders that move in z work in world space
  if (o.kind === 'TIDAL_SLASH') group.position.z = 0;
  let dying = -1;
  return {
    obstacle: o,
    group,
    update(f) {
      if (dying >= 0) {
        dying += f.dt;
        const k = Math.min(1, dying / 0.3);
        built.group.scale.setScalar(1 - k);
        built.group.position.y = k * 3;
        built.group.rotation.y += f.dt * 14;
        if (k >= 1) group.visible = false;
        return false;
      }
      return built.update?.(f) === true;
    },
    destroy() {
      if (dying < 0) dying = 0;
    },
    restore() {
      dying = -1;
      group.visible = true;
      built.group.scale.setScalar(1);
      built.group.position.y = 0;
      built.group.rotation.y = 0;
      built.reset?.();
    },
  };
}

export function disposeObstacleView(view: ObstacleView): void {
  disposeTree(view.group);
}

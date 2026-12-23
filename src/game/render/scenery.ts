/**
 * The world beyond the bridge: the finish ship and each saga's distant landmarks, which are
 * recycled ahead of the runner so the horizon never runs out.
 */
import * as THREE from 'three';
import type { SagaConfig } from '../types';
import { SEA_LEVEL } from './ocean';
import { Parts, disposeTree, scatter, shade } from './toon';

/** A sail: a plane bellied out by the wind. */
function sail(parts: Parts, width: number, height: number, color: string, x: number, y: number, z: number): void {
  const geo = new THREE.BoxGeometry(width, height, 0.08, 10, 8, 1);
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / width;
    const v = pos.getY(i) / height;
    pos.setZ(i, pos.getZ(i) - (1 - 4 * u * u) * (1 - 2.6 * v * v) * width * 0.16);
  }
  geo.computeVertexNormals();
  parts.add(geo, color, { p: [x, y, z] });
}

export function buildShip(tier: 1 | 2 | 3 | 4, saga: SagaConfig): THREE.Group {
  const p = new Parts();
  const size = [1, 1.2, 1.4, 1.65][tier - 1];
  const wood = '#8a5a2b';
  const dark = '#4a2c12';
  const gold = '#f4c542';

  const profile = new THREE.Shape();
  profile.moveTo(-3.4, 1.9);
  profile.bezierCurveTo(-3.2, -0.6, -1.8, -1.6, 0, -1.7);
  profile.bezierCurveTo(1.8, -1.6, 3.2, -0.6, 3.4, 1.9);
  profile.lineTo(-3.4, 1.9);
  const hull = new THREE.ExtrudeGeometry(profile, { depth: 9, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.9, bevelSegments: 3 });
  hull.translate(0, 0, -4.5);
  p.add(hull, wood);
  p.box(6.6, 0.28, 9.6, '#c99a5b', 0, 2.0, 0);
  for (const y of [0.6, 1.5]) p.box(7.1, 0.2, 9.2, dark, 0, y, 0);
  p.box(5.6, 1.7, 2.6, shade(wood, 0.06), 0, 2.9, -3.2).box(6, 0.24, 3, saga.palette.accent, 0, 3.85, -3.2);
  for (let i = -2; i <= 2; i++) p.box(0.6, 0.6, 0.06, '#fde68a', i * 1.05, 2.9, -1.86);
  for (let z = -4.2; z <= 4.2; z += 1.4) for (const s of [-1, 1]) p.box(0.2, 0.7, 0.2, dark, s * 3.3, 2.45, z);
  for (const s of [-1, 1]) {
    p.box(0.22, 0.16, 9.4, gold, s * 3.3, 2.85, 0);
    for (let i = 0; i < tier + 1; i++) p.cyl(0.24, 0.3, 1.1, '#1f2937', s * 3.75, 1.15, -3 + i * (6 / tier), 10, [0, 0, Math.PI / 2]);
  }

  const masts = tier === 1 ? [0] : tier === 2 ? [-2, 2] : [-3, 0.4, 3.4];
  masts.forEach((z, i) => {
    const tall = i === 1 || masts.length === 1 ? 10.5 : 8.6;
    p.cyl(0.2, 0.28, tall, dark, 0, 2 + tall / 2, z, 10);
    p.cyl(0.09, 0.09, 6, dark, 0, 2 + tall - 1.4, z, 8, [0, 0, Math.PI / 2]);
    sail(p, 5.4, 3.6, tier >= 3 && i === 1 ? saga.palette.accent : '#fdf6e3', 0, 2 + tall - 3.3, z - 0.35);
    if (tier >= 2) sail(p, 4.2, 1.9, '#fdf6e3', 0, 2 + tall - 6.4, z - 0.25);
    if (i === 1 || masts.length === 1) {
      // skull-and-compass colours
      p.box(2.5, 1.55, 0.06, '#111827', 1.35, 2 + tall + 0.2, z);
      p.ball(0.34, '#ffffff', 1.3, 2 + tall + 0.35, z - 0.08, [1, 1, 0.3], 10);
      p.box(1.2, 0.13, 0.05, '#ffffff', 1.3, 2 + tall - 0.05, z - 0.08, [0, 0, 0.42]);
      p.box(1.2, 0.13, 0.05, '#ffffff', 1.3, 2 + tall - 0.05, z - 0.08, [0, 0, -0.42]);
    }
  });
  // figurehead: a golden sea-horse on the bow (facing the runner)
  p.cyl(0.16, 0.22, 2.6, dark, 0, 2.2, 5.6, 8, [1.15, 0, 0]);
  p.ball(0.7, gold, 0, 2.6, 6.5, [0.8, 1.1, 1], 12);
  p.cyl(0.2, 0.34, 1.0, gold, 0, 2.1, 6.3, 8, [-0.5, 0, 0]);
  p.cone(0.22, 0.9, gold, 0, 2.5, 7.3, 8, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) p.cone(0.14, 0.5, saga.palette.accent, 0, 3.3 - i * 0.16, 6.3 - i * 0.3, 5, [-0.6, 0, 0]);

  const group = p.build(0.09);
  group.scale.setScalar(size);
  return group;
}

type Maker = (p: Parts, rand: () => number, saga: SagaConfig) => void;

const island: Maker = (p, rand, saga) => {
  const r = 7 + rand() * 6;
  p.cyl(r, r * 1.25, 3, '#e8d29a', 0, 0.3, 0, 12);
  p.ball(r * 0.82, '#3f9e54', 0, 1.6, 0, [1, 0.55, 1], 12);
  for (let i = 0; i < 4; i++) {
    const a = rand() * 6.28;
    const x = Math.cos(a) * r * 0.55;
    const z = Math.sin(a) * r * 0.55;
    const h = 6 + rand() * 4;
    p.cyl(0.3, 0.55, h, '#8a5a2b', x, h / 2 + 1, z, 7, [0, 0, (rand() - 0.5) * 0.25]);
    for (let k = 0; k < 5; k++) p.ball(1.9, '#22804a', x + Math.cos(k * 1.26) * 1.5, h + 1.1, z + Math.sin(k * 1.26) * 1.5, [1.3, 0.22, 0.6], 8);
  }
  p.ball(r * 0.5, shade(saga.palette.sideWall, 0.1), -r * 0.3, 3.2, -r * 0.2, [1, 1.5, 1], 8);
};

const lighthouse: Maker = (p, _rand, saga) => {
  p.cyl(4.5, 5.5, 3, '#8d8f99', 0, 0.5, 0, 10);
  for (let i = 0; i < 5; i++) p.cyl(2.1 - i * 0.22, 2.3 - i * 0.22, 3, i % 2 ? '#dc2626' : '#f8fafc', 0, 3.4 + i * 3, 0, 14);
  p.cyl(1.5, 1.5, 1.6, '#fde68a', 0, 18.2, 0, 10).cone(2.0, 1.8, saga.palette.pursuerColor, 0, 19.8, 0, 12);
};

const pyramid: Maker = (p, rand) => {
  const h = 12 + rand() * 12;
  p.cone(h * 0.95, h, '#dbb06a', 0, h / 2 - 0.5, 0, 4, [0, Math.PI / 4, 0]);
  p.cone(h * 0.2, h * 0.22, '#f8d477', 0, h * 0.9 - 0.4, 0, 4, [0, Math.PI / 4, 0]);
  p.cyl(h * 0.9, h, 2, '#e9c583', 0, -0.4, 0, 14);
  for (let i = 0; i < 2; i++) p.box(1, 6 + rand() * 4, 1, '#c99a5b', (rand() - 0.5) * h * 1.8, 3, h * 0.8);
};

const dune: Maker = (p, rand) => {
  for (let i = 0; i < 4; i++) p.ball(6 + rand() * 6, i % 2 ? '#e2b672' : '#d3a35c', (i - 1.5) * 8, -1.5, rand() * 8 - 4, [1.6, 0.42, 1], 12);
  p.cyl(0.6, 0.7, 6, '#3f7d46', 3, 3, 2, 8).cyl(0.35, 0.35, 2.4, '#3f7d46', 4.2, 4, 2, 6, [0, 0, -0.9]);
};

const skyIsle: Maker = (p, rand, saga) => {
  const y = 6 + rand() * 16;
  const r = 5 + rand() * 4;
  p.cone(r, r * 1.6, '#8a6a4a', 0, y - r * 0.8, 0, 8, [Math.PI, 0, 0]);
  p.cyl(r * 1.02, r, 1.4, '#65a85c', 0, y + 0.5, 0, 12);
  for (let i = 0; i < 3; i++) p.cyl(0.55, 0.6, 4 + rand() * 4, '#f3e9c6', (i - 1) * r * 0.55, y + 3, rand() * 2 - 1, 8);
  // a windmill on the summit
  p.cyl(0.9, 1.5, 6, '#f3e9c6', 0, y + 4, 0, 9).cone(1.5, 1.8, saga.palette.railColor, 0, y + 7.9, 0, 9);
  for (let i = 0; i < 4; i++) p.box(0.5, 3.6, 0.12, '#ffffff', -Math.sin((i * Math.PI) / 2 + 0.4) * 2.1, y + 6.4 + Math.cos((i * Math.PI) / 2 + 0.4) * 2.1, 1.3, [0, 0, (i * Math.PI) / 2 + 0.4]);
  for (let i = 0; i < 9; i++) p.ball(2 + rand() * 2.4, '#ffffff', (rand() - 0.5) * r * 3, y - r * 1.5 + rand() * 1.5, (rand() - 0.5) * r * 2, [1.3, 0.6, 1], 8);
};

const cloudBank: Maker = (p, rand) => {
  for (let i = 0; i < 12; i++) p.ball(3 + rand() * 4, i % 3 ? '#ffffff' : '#dbeafe', (rand() - 0.5) * 24, rand() * 4, (rand() - 0.5) * 10, [1.3, 0.75, 1], 9);
};

const canalTown: Maker = (p, rand, saga) => {
  p.box(20, 2.4, 11, '#94a3b8', 0, 0.3, 0);
  for (let i = 0; i < 5; i++) {
    const h = 4 + rand() * 5;
    const x = -8 + i * 4;
    const z = rand() * 3 - 1.5;
    p.box(3.2, h, 3.4, ['#fca5a5', '#fde68a', '#bae6fd', '#f1f5f9', '#c4b5fd'][i], x, 1.5 + h / 2, z);
    p.cone(2.7, 2.2, saga.palette.sideWall, x, 2.6 + h, z, 4, [0, Math.PI / 4, 0]);
    for (let k = 0; k < Math.floor(h / 2.2); k++) p.box(0.6, 0.9, 0.1, '#1e3a5f', x, 3 + k * 2.1, z + 1.75);
  }
  // a clock tower and a footbridge over the canal
  p.box(2.6, 15, 2.6, '#f8fafc', 3, 8, -3.6).cone(2.3, 3.6, '#0369a1', 3, 17.3, -3.6, 4, [0, Math.PI / 4, 0]);
  p.cyl(0.9, 0.9, 0.2, '#fef3c7', 3, 13.4, -2.25, 16, [Math.PI / 2, 0, 0]).box(0.1, 0.7, 0.05, '#111827', 3, 13.7, -2.12).box(0.5, 0.1, 0.05, '#111827', 3.2, 13.4, -2.12);
  p.torus(3.2, 0.45, '#cbd5e1', -13, -0.4, 0, [0, 0, 0], Math.PI).box(6.6, 0.35, 2, '#e2e8f0', -13, 2.9, 0);
};

const mangrove: Maker = (p, rand) => {
  const h = 26 + rand() * 14;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.cyl(0.8, 1.4, 9, '#5a4a5e', Math.cos(a) * 3.2, 3.2, Math.sin(a) * 3.2, 8, [Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55]);
  }
  p.cyl(2.4, 3.2, h, '#6b5a70', 0, h / 2 + 5, 0, 12);
  for (let i = 0; i < 9; i++) p.ball(5 + rand() * 3, i % 2 ? '#3f6b4f' : '#2f5842', (rand() - 0.5) * 13, h + 4 + rand() * 4, (rand() - 0.5) * 9, [1.2, 0.7, 1], 10);
  // paper lanterns hung from the crown
  for (let i = 0; i < 6; i++) {
    const x = (rand() - 0.5) * 15;
    const z = (rand() - 0.5) * 8;
    const drop = 6 + rand() * (h - 10);
    p.cyl(0.05, 0.05, drop, '#3f2a3f', x, h + 2 - drop / 2, z, 4).ball(0.7, i % 2 ? '#fbbf24' : '#fb7185', x, h + 2 - drop, z, [1, 1.3, 1], 8);
  }
};

const ghostShip: Maker = (p, rand) => {
  p.box(9, 3.4, 16, '#2e2a35', 0, 0.4, 0, [0, 0, 0.16]);
  for (const z of [-4, 3]) {
    p.cyl(0.3, 0.4, 13, '#1c1822', 0, 7, z, 8, [0, 0, 0.14]);
    sail(p, 6, 5, rand() < 0.5 ? '#6b6478' : '#57506a', -0.9, 8.5, z);
  }
};

const iceBerg: Maker = (p, rand) => {
  for (let i = 0; i < 5; i++) {
    const h = 7 + rand() * 15;
    p.cone(2.5 + rand() * 3, h, i % 2 ? '#e0f2fe' : '#bae6fd', (rand() - 0.5) * 16, h / 2 - 1.5, (rand() - 0.5) * 9, 5, [0, rand() * 3, (rand() - 0.5) * 0.2]);
  }
  p.cyl(11, 12.5, 2, '#dbeafe', 0, -0.4, 0, 9);
};

const fortress: Maker = (p, _rand, saga) => {
  p.box(20, 7, 9, '#cbd5e1', 0, 2.5, 0).box(21, 1.2, 10, '#64748b', 0, 6.4, 0);
  for (const x of [-9, 9]) {
    p.cyl(2.2, 2.4, 13, '#e2e8f0', x, 5.5, 2, 12).cone(3, 3.4, saga.palette.pursuerColor, x, 13.6, 2, 12);
  }
  p.box(9, 6, 7, '#e2e8f0', 0, 10, -0.5).cone(7, 3.6, saga.palette.pursuerColor, 0, 14.8, -0.5, 4, [0, Math.PI / 4, 0]);
  p.torus(2.2, 0.5, '#1e3a8a', 0, 3.6, 4.7);
};

const volcano: Maker = (p, rand) => {
  const h = 17 + rand() * 9;
  p.add(new THREE.CylinderGeometry(3, h * 0.85, h, 11), '#3b1f1a', { p: [0, h / 2 - 1, 0] });
  p.cyl(2.8, 2.8, 0.8, '#ff7a1a', 0, h - 0.9, 0, 11);
  for (let i = 0; i < 4; i++) p.box(0.7, h * 0.55, 0.3, '#ff5a0a', Math.sin(i * 1.7) * h * 0.28, h * 0.55, Math.cos(i * 1.7) * h * 0.28, [Math.cos(i * 1.7) * -0.55, 0, Math.sin(i * 1.7) * 0.55]);
  for (let i = 0; i < 6; i++) p.ball(2 + i * 0.6, '#57423f', (rand() - 0.5) * 4, h + i * 2.6, (rand() - 0.5) * 3, undefined, 8);
};

const labDome: Maker = (p, rand, saga) => {
  p.cyl(9, 10, 3, '#475569', 0, 0.5, 0, 16);
  p.add(new THREE.SphereGeometry(7.5, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), saga.palette.deckSecondary, { p: [0, 2, 0] });
  p.torus(7.6, 0.4, '#e2e8f0', 0, 3.2, 0, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = rand() * 6.28;
    p.cyl(0.7, 0.9, 9, '#64748b', Math.cos(a) * 8, 5, Math.sin(a) * 8, 8).ball(1, '#c084fc', Math.cos(a) * 8, 10, Math.sin(a) * 8, undefined, 10);
  }
};

const colosseum: Maker = (p) => {
  for (let tier = 0; tier < 3; tier++) {
    const r = 12 - tier * 0.8;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      p.box(1.1, 3, 1.4, '#f1d4a7', Math.cos(a) * r, 1.5 + tier * 3.6, Math.sin(a) * r, [0, -a, 0]);
    }
    p.torus(r, 0.55, '#d8b27f', 0, 3.2 + tier * 3.6, 0, [Math.PI / 2, 0, 0]);
  }
  p.cyl(11, 11, 0.6, '#c2853f', 0, 0.2, 0, 20);
};

const cake: Maker = (p, rand) => {
  let y = 0;
  let r = 8 + rand() * 2;
  const colors = ['#fbcfe8', '#fef3c7', '#f9a8d4', '#fde68a'];
  for (let i = 0; i < 4; i++) {
    p.cyl(r, r, 3.6, colors[i], 0, y + 1.8, 0, 18);
    p.torus(r, 0.6, '#ffffff', 0, y + 3.6, 0, [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 9; k++) p.ball(0.6, '#e11d48', Math.cos((k / 9) * 6.28) * r * 0.85, y + 4.2, Math.sin((k / 9) * 6.28) * r * 0.85, undefined, 8);
    y += 3.6;
    r *= 0.7;
  }
  p.cyl(0.35, 0.35, 3, '#f472b6', 0, y + 1.5, 0, 8).ball(0.55, '#fde047', 0, y + 3.4, 0, [1, 1.6, 1], 8);
};

const pagoda: Maker = (p, rand) => {
  const tiers = 4 + Math.floor(rand() * 2);
  p.cyl(8, 9, 3, '#6b7280', 0, 0.5, 0, 9);
  for (let i = 0; i < tiers; i++) {
    const w = 8 - i * 1.1;
    p.box(w * 0.7, 2.6, w * 0.7, '#7f1d1d', 0, 3.3 + i * 3.6, 0);
    p.cone(w * 0.95, 1.5, '#1f2937', 0, 5.3 + i * 3.6, 0, 4, [0, Math.PI / 4, 0]);
    p.box(w * 0.3, 0.9, 0.1, '#fde68a', 0, 3.4 + i * 3.6, w * 0.36);
  }
  p.cyl(0.18, 0.18, 4, '#f59e0b', 0, 4.6 + tiers * 3.6, 0, 8);
};

const sakura: Maker = (p, rand) => {
  p.cyl(7, 8.5, 3, '#57534e', 0, 0.3, 0, 9);
  for (let t = 0; t < 3; t++) {
    const x = (t - 1) * 4.5 + rand() * 2;
    p.cyl(0.5, 0.9, 7, '#5b3a29', x, 4.6, rand() * 2 - 1, 8, [0, 0, (rand() - 0.5) * 0.35]);
    for (let i = 0; i < 6; i++) p.ball(1.7 + rand(), i % 2 ? '#f9a8d4' : '#fbcfe8', x + (rand() - 0.5) * 4.4, 8.4 + rand() * 2.6, (rand() - 0.5) * 3, [1.2, 0.75, 1], 9);
  }
  for (const s of [-1, 1]) p.cyl(0.45, 0.5, 8, '#b91c1c', s * 3.4, 5, 6.4, 8);
  p.box(10, 0.7, 0.9, '#991b1b', 0, 9.2, 6.4).box(8, 0.45, 0.6, '#b91c1c', 0, 7.9, 6.4);
};

const futureTower: Maker = (p, rand) => {
  const h = 22 + rand() * 14;
  p.cyl(1.6, 3.6, h, '#e2e8f0', 0, h / 2 - 1, 0, 14);
  for (let i = 1; i < 4; i++) p.torus(3.6 - i * 0.3, 0.3, '#38bdf8', 0, (h * i) / 4, 0, [Math.PI / 2, 0, 0]);
  p.ball(4.2, '#f8fafc', 0, h + 2, 0, [1.3, 0.75, 1.3], 18).torus(6, 0.4, '#facc15', 0, h + 2, 0, [Math.PI / 2 + 0.2, 0.15, 0]);
};

const giantTree: Maker = (p, rand) => {
  const h = 30 + rand() * 12;
  p.cyl(3, 5.5, h, '#8a5a2b', 0, h / 2 - 2, 0, 12);
  for (let i = 0; i < 10; i++) p.ball(6 + rand() * 4, i % 2 ? '#3f9e54' : '#8fbf3f', (rand() - 0.5) * 18, h + rand() * 6, (rand() - 0.5) * 12, [1.2, 0.7, 1], 10);
};

const SETS: Record<number, Maker[]> = {
  1: [island, island, lighthouse, fortress],
  2: [pyramid, dune, dune, pyramid],
  3: [skyIsle, cloudBank, skyIsle, cloudBank],
  4: [canalTown, lighthouse, canalTown, island],
  5: [mangrove, mangrove, ghostShip],
  6: [iceBerg, iceBerg, fortress, volcano],
  7: [iceBerg, volcano, labDome],
  8: [colosseum, cake, cake, island],
  9: [pagoda, sakura, sakura, volcano],
  10: [futureTower, giantTree, labDome, giantTree],
};

export class Scenery {
  readonly group = new THREE.Group();
  private items: THREE.Group[] = [];
  private span = 0;

  apply(saga: SagaConfig): void {
    this.clear();
    const rand = scatter(saga.sagaId * 977);
    const set = SETS[saga.sagaId] ?? SETS[1];
    const count = 18;
    const gap = 34;
    this.span = count * gap * 0.5;
    for (let i = 0; i < count; i++) {
      const p = new Parts();
      set[(i + Math.floor(i / set.length)) % set.length](p, rand, saga);
      const node = p.build(0.16, { cast: false });
      const side = i % 2 ? 1 : -1;
      node.position.set(side * (40 + rand() * 62), SEA_LEVEL - 0.4, 30 - (i >> 1) * gap - rand() * 20);
      node.rotation.y = -side * (0.3 + rand() * 0.9);
      const s = 0.8 + rand() * 0.55;
      node.scale.setScalar(s);
      this.items.push(node);
      this.group.add(node);
    }
  }

  /** Move anything left far behind to the front of the queue. */
  update(z: number): void {
    for (const item of this.items) {
      while (item.position.z > z + 80) item.position.z -= this.span + 34;
      while (item.position.z < z + 80 - this.span - 34) item.position.z += this.span + 34;
    }
  }

  /** Hide the landmarks a side-on camera would look through. */
  showSide(side: -1 | 0 | 1): void {
    for (const item of this.items) item.visible = side === 0 || Math.sign(item.position.x) !== side;
  }

  clear(): void {
    for (const item of this.items) {
      this.group.remove(item);
      disposeTree(item);
    }
    this.items = [];
  }
}

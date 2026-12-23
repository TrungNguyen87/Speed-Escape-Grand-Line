/**
 * The world beyond the bridge: the finish ship, each saga's distant landmarks, floating props close
 * to the deck (they give the sense of speed) and wheeling gulls. Everything is recycled ahead of the
 * runner so the horizon never runs out.
 */
import * as THREE from 'three';
import type { SagaConfig } from '../types';
import { SEA_LEVEL } from './ocean';
import { PAINTED, Parts, disposeTree, scatter, shade } from './toon';

type Rand = () => number;
type Maker = (p: Parts, rand: Rand, saga: SagaConfig) => void;

/** Local height of the waterline inside a landmark. */
const WATER = 0.55;

function add(p: Parts, geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: Parameters<Parts['add']>[2] = {}): void {
  p.add(geo, color, at);
  geo.dispose();
}

/** A flat ring of surf where something stands in the sea. */
function surf(p: Parts, radius: number, x = 0, z = 0): void {
  add(p, new THREE.TorusGeometry(radius, 0.55, 4, 36), '#f2fdff', { p: [x, WATER, z], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.3] });
  add(p, new THREE.TorusGeometry(radius * 1.18, 0.16, 4, 36), '#f2fdff', { p: [x, WATER - 0.05, z], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.4] });
}

/** A low-poly boulder. */
function rock(p: Parts, rand: Rand, radius: number, color: THREE.ColorRepresentation, x: number, y: number, z: number): void {
  add(p, new THREE.DodecahedronGeometry(radius, 0), color, { p: [x, y, z], r: [rand() * 3, rand() * 3, rand() * 3], s: [1, 0.7 + rand() * 0.4, 1] });
}

function palm(p: Parts, rand: Rand, x: number, base: number, z: number, height: number): void {
  const leanX = (rand() - 0.5) * 0.5;
  const leanZ = (rand() - 0.5) * 0.5;
  const top = new THREE.Vector3(x, base, z);
  const step = height / 6;
  for (let i = 0; i < 6; i++) {
    const bend = (i / 6) ** 1.6;
    const next = new THREE.Vector3(top.x + leanX * bend * 2.6, top.y + step, top.z + leanZ * bend * 2.6);
    const dir = next.clone().sub(top);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    const segment = new THREE.CylinderGeometry(0.3 - i * 0.022, 0.38 - i * 0.022, dir.length() * 1.08, 7);
    segment.applyQuaternion(q).translate((top.x + next.x) / 2, (top.y + next.y) / 2, (top.z + next.z) / 2);
    add(p, segment, i % 2 ? '#a9763f' : '#96662f');
    top.copy(next);
  }
  const turn = rand() * 6.28;
  for (let k = 0; k < 7; k++) {
    const leaf = new THREE.ConeGeometry(0.85, 4.4, 5).translate(0, 2.2, 0).rotateX(Math.PI / 2).scale(1, 0.14, 1);
    leaf.rotateX(0.28 + rand() * 0.3).rotateY(turn + (k / 7) * Math.PI * 2);
    leaf.translate(top.x, top.y + 0.2, top.z);
    add(p, leaf, k % 2 ? '#2e9e4f' : '#46b75a');
  }
  for (let k = 0; k < 3; k++) p.ball(0.34, '#7a4a21', top.x + Math.cos(k * 2.1) * 0.4, top.y - 0.15, top.z + Math.sin(k * 2.1) * 0.4, undefined, 8);
}

function flag(p: Parts, color: string, x: number, y: number, z: number, size = 1): void {
  p.cyl(0.08 * size, 0.08 * size, 2.4 * size, '#5b3a1e', x, y + 1.2 * size, z, 6);
  add(p, new THREE.ConeGeometry(0.6 * size, 1.8 * size, 3), color, { p: [x + 0.9 * size, y + 2.0 * size, z], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.1] });
}

/** A pitched roof: a triangular prism. */
function roof(p: Parts, width: number, height: number, depth: number, color: THREE.ColorRepresentation, x: number, y: number, z: number): void {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(0, height);
  shape.lineTo(width / 2, 0);
  shape.closePath();
  add(p, new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false }).translate(0, 0, -depth / 2), color, { p: [x, y, z] });
}

const island: Maker = (p, rand, saga) => {
  const r = 7 + rand() * 5;
  p.cyl(r, r * 1.12, 1.4, '#ffe3a6', 0, WATER, 0, 18);
  p.ball(r * 0.74, '#3fae55', 0, 1.2, 0, [1, 0.44, 1], 18);
  p.ball(r * 0.46, '#57c563', r * 0.2, 2.3, -r * 0.14, [1, 0.55, 1], 14);
  for (let i = 0; i < 7; i++) {
    const a = rand() * 6.28;
    const at = r * (0.45 + rand() * 0.34);
    p.ball(0.8 + rand() * 0.8, i % 2 ? '#2f9145' : '#6fd070', Math.cos(a) * at, 1.6 + rand(), Math.sin(a) * at, [1.2, 0.8, 1.2], 8);
  }
  for (let i = 0; i < 2 + Math.floor(rand() * 2); i++) {
    const a = rand() * 6.28;
    palm(p, rand, Math.cos(a) * r * 0.5, 2, Math.sin(a) * r * 0.5, 6 + rand() * 3);
  }
  rock(p, rand, 2 + rand(), shade(saga.palette.sideWall, 0.14), -r * 0.62, 1.6, r * 0.3);
  rock(p, rand, 1.2, '#9aa3ad', r * 0.85, 0.9, -r * 0.45);
  surf(p, r * 1.2);
};

const lighthouse: Maker = (p, rand, saga) => {
  for (let i = 0; i < 6; i++) rock(p, rand, 2.6 + rand() * 1.4, i % 2 ? '#8b93a3' : '#a3aab8', Math.cos(i * 1.05) * 3.2, 1.1, Math.sin(i * 1.05) * 3.2);
  p.cyl(4, 4.6, 1.2, '#a3aab8', 0, 2.3, 0, 12);
  for (let i = 0; i < 5; i++) p.cyl(2.1 - i * 0.22, 2.32 - i * 0.22, 2.8, i % 2 ? '#e5383b' : '#fdfdfd', 0, 4.3 + i * 2.8, 0, 18);
  p.torus(1.5, 0.18, '#2b2d42', 0, 17.3, 0, [Math.PI / 2, 0, 0]);
  p.cyl(1.0, 1.0, 1.5, '#fff2a8', 0, 18.1, 0, 12).cone(1.7, 1.7, saga.palette.accent, 0, 19.7, 0, 16).ball(0.28, '#f5c542', 0, 20.7, 0, undefined, 8);
  p.box(3, 2.2, 2.6, '#fdf2e3', 4, 3.9, 1.4);
  roof(p, 3.6, 1.6, 3, '#d1495b', 4, 5, 1.4);
  p.box(0.7, 1.1, 0.1, '#5b3a1e', 4, 3.35, 2.72);
  surf(p, 7.4);
};

const pyramid: Maker = (p, rand) => {
  const h = 13 + rand() * 9;
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const w = (h * 1.7 * (steps - i)) / steps;
    p.box(w, h / steps + 0.02, w, i % 2 ? '#e7bd76' : '#d9ab63', 0, WATER + (i + 0.5) * (h / steps) - 0.6, 0);
  }
  p.cone(h * 0.17, h * 0.2, '#ffd766', 0, h + 0.1, 0, 4, [0, Math.PI / 4, 0]);
  p.box(h * 0.16, h * 0.24, 0.4, '#7a5230', 0, h * 0.1, h * 0.86);
  for (const s of [-1, 1]) p.box(0.9, 7, 0.9, '#efd19a', s * h * 0.5, 3, h * 0.98).cone(0.7, 1, '#ffd766', s * h * 0.5, 7, h * 0.98, 4, [0, Math.PI / 4, 0]);
  palm(p, rand, h * 0.9, 0.4, h * 0.6, 7);
};

const dune: Maker = (p, rand) => {
  for (let i = 0; i < 4; i++) p.ball(6 + rand() * 6, i % 2 ? '#f6c977' : '#ecb45f', (i - 1.5) * 8, -1.6, rand() * 8 - 4, [1.7, 0.42, 1], 20);
  // a saguaro and a couple of weathered stones
  p.cyl(0.65, 0.72, 6, '#3f9b5a', 3, 3.2, 2, 10).ball(0.65, '#3f9b5a', 3, 6.2, 2, undefined, 10);
  for (const s of [-1, 1]) {
    const y = s < 0 ? 3 : 4;
    p.cyl(0.36, 0.36, 1.4, '#3f9b5a', 3 + s * 0.9, y, 2, 8, [0, 0, Math.PI / 2]);
    p.cyl(0.36, 0.36, 1.8, '#3f9b5a', 3 + s * 1.6, y + 0.8, 2, 8).ball(0.36, '#3f9b5a', 3 + s * 1.6, y + 1.7, 2, undefined, 8);
  }
  rock(p, rand, 1.8, '#c98f55', -7, 1.4, 4);
  rock(p, rand, 1.1, '#b57a45', -5, 1.1, 5);
};

const skyIsle: Maker = (p, rand, saga) => {
  const y = 6 + rand() * 15;
  const r = 5 + rand() * 4;
  p.cone(r * 0.98, r * 1.5, '#a9825a', 0, y - r * 0.75, 0, 9, [Math.PI, 0, 0]);
  p.cone(r * 0.7, r * 0.8, '#8d6a48', r * 0.2, y - r * 0.9, 0, 7, [Math.PI, 0, 0]);
  p.cyl(r * 1.04, r, 1.2, '#63c36b', 0, y + 0.45, 0, 18);
  p.ball(r * 0.6, '#79d17c', -r * 0.2, y + 0.9, 0, [1, 0.35, 1], 14);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * r * 0.42;
    const h = 3 + rand() * 3;
    p.cyl(0.4, 0.46, h, '#fbf3dc', x, y + 1 + h / 2, -r * 0.35, 10).box(1.1, 0.35, 1.1, '#fbf3dc', x, y + 1 + h + 0.15, -r * 0.35);
  }
  // a windmill on the summit
  p.cyl(0.9, 1.5, 5.4, '#fbf3dc', r * 0.35, y + 3.6, r * 0.2, 12).cone(1.5, 1.6, saga.palette.accent, r * 0.35, y + 7.1, r * 0.2, 12);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    p.box(0.5, 3.4, 0.12, '#ffffff', r * 0.35 - Math.sin(a) * 2, y + 5.6 + Math.cos(a) * 2, r * 0.2 + 1.3, [0, 0, a]);
  }
  for (let i = 0; i < 10; i++) p.ball(1.8 + rand() * 2.2, '#ffffff', (rand() - 0.5) * r * 3, y - r * 1.5 + rand() * 1.4, (rand() - 0.5) * r * 2, [1.3, 0.62, 1], 12);
};

const cloudBank: Maker = (p, rand) => {
  for (let i = 0; i < 13; i++) p.ball(3 + rand() * 4, i % 3 ? '#ffffff' : '#e3efff', (rand() - 0.5) * 24, rand() * 3.4, (rand() - 0.5) * 10, [1.3, 0.74, 1], 14);
};

const canalTown: Maker = (p, rand, saga) => {
  p.box(21, 2.2, 11, '#cdbfae', 0, 0.6, 0);
  p.box(21.6, 0.4, 11.6, '#efe6d8', 0, 1.8, 0);
  const walls = ['#ffb4a2', '#ffe08a', '#a8dadc', '#f4f1de', '#cdb4db'];
  for (let i = 0; i < 5; i++) {
    const h = 4 + rand() * 4.6;
    const x = -8.2 + i * 4.1;
    const z = rand() * 2.6 - 1.3;
    p.box(3.4, h, 3.6, walls[i], x, 2 + h / 2, z);
    roof(p, 4, 2, 4.2, i % 2 ? '#d1603d' : shade(saga.palette.accent, -0.08), x, 2 + h, z);
    for (let k = 0; k < Math.floor(h / 2); k++) {
      for (const dx of [-0.8, 0.8]) p.box(0.72, 1.05, 0.1, '#ffffff', x + dx, 3.1 + k * 2, z + 1.82).box(0.52, 0.85, 0.12, '#28527a', x + dx, 3.1 + k * 2, z + 1.84);
    }
  }
  // a clock tower and an arched bridge over the canal
  p.box(2.8, 14, 2.8, '#fbf7ee', 3, 8.8, -3.8).cone(2.4, 3.6, '#2a9d8f', 3, 17.6, -3.8, 4, [0, Math.PI / 4, 0]);
  p.cyl(1, 1, 0.2, '#fff3c4', 3, 13.6, -2.35, 20, [Math.PI / 2, 0, 0]).box(0.12, 0.75, 0.06, '#1d3557', 3, 13.9, -2.2).box(0.55, 0.12, 0.06, '#1d3557', 3.22, 13.6, -2.2);
  p.torus(3.2, 0.5, '#e6ddce', -13.5, -0.2, 0, [0, 0, 0], Math.PI).box(6.8, 0.4, 2.2, '#efe6d8', -13.5, 3.2, 0);
  for (let k = -3; k <= 3; k++) p.box(0.14, 0.9, 0.14, '#efe6d8', -13.5 + k, 3.85, 1);
  p.box(6.8, 0.14, 0.14, '#efe6d8', -13.5, 4.35, 1);
  surf(p, 12);
};

const mangrove: Maker = (p, rand) => {
  const h = 24 + rand() * 13;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    p.torus(2.6, 0.7, '#6d5a78', Math.cos(a) * 2.8, 0.6, Math.sin(a) * 2.8, [0, -a, 0], Math.PI / 2 + 0.5);
  }
  p.cyl(2.2, 3.1, h, '#7b6588', 0, h / 2 + 2, 0, 14);
  for (let i = 1; i < 5; i++) p.torus(2.9 - i * 0.16, 0.24, '#5f4d6c', 0, (h * i) / 5, 0, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 11; i++) p.ball(4.4 + rand() * 3, i % 2 ? '#4f9a78' : '#3b7d63', (rand() - 0.5) * 14, h + 2 + rand() * 4.5, (rand() - 0.5) * 10, [1.2, 0.68, 1], 14);
  for (let i = 0; i < 6; i++) {
    const x = (rand() - 0.5) * 15;
    const z = (rand() - 0.5) * 8;
    const drop = 5 + rand() * (h - 10);
    p.cyl(0.05, 0.05, drop, '#4a3550', x, h + 2 - drop / 2, z, 4).ball(0.7, i % 2 ? '#ffca5f' : '#ff7b93', x, h + 2 - drop, z, [1, 1.3, 1], 10);
  }
  surf(p, 7);
};

const ghostShip: Maker = (p, rand) => {
  const hull = new THREE.CylinderGeometry(3.2, 2.2, 16, 9, 1, false, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
  add(p, hull, '#3a3346', { p: [0, 2.4, 0], r: [0, 0, 0.14] });
  p.box(6.2, 0.3, 16, '#4c445a', -0.1, 2.5, 0, [0, 0, 0.14]);
  for (const z of [-4.5, 3.5]) {
    p.cyl(0.28, 0.4, 13, '#241e2e', -0.6, 8.8, z, 8, [0, 0, 0.14]);
    p.cyl(0.12, 0.12, 6.4, '#241e2e', -1.1, 12.4, z, 6, [0, 0, Math.PI / 2 + 0.14]);
    // torn sails in strips
    for (let k = -2; k <= 2; k++) {
      const len = 2.2 + rand() * 3.2;
      p.box(1.05, len, 0.08, rand() < 0.5 ? '#8d849c' : '#756c86', -1.1 + k * 1.15, 12.2 - len / 2 + k * -0.16, z, [0, 0, 0.14]);
    }
  }
  surf(p, 8.5);
};

const iceBerg: Maker = (p, rand) => {
  for (let i = 0; i < 6; i++) {
    const h = 6 + rand() * 14;
    const r = 2.4 + rand() * 2.8;
    const x = (rand() - 0.5) * 16;
    const z = (rand() - 0.5) * 9;
    const turn: [number, number, number] = [0, rand() * 3, (rand() - 0.5) * 0.18];
    p.cone(r, h, i % 2 ? '#bde6fb' : '#9fd4f4', x, h / 2 - 0.8, z, 5, turn);
    p.cone(r * 0.46, h * 0.44, '#ffffff', x - Math.sin(turn[2]) * h * 0.28, h * 0.72 - 0.6, z, 5, turn);
  }
  p.cyl(11, 12.4, 1.6, '#e8f6ff', 0, 0.2, 0, 11);
  surf(p, 13);
};

const fortress: Maker = (p, rand, saga) => {
  p.cyl(14, 15.5, 2, '#98a2b3', 0, 0.4, 0, 10);
  p.box(19, 6.4, 9, '#dfe6ee', 0, 4.4, 0).box(20, 1, 10, '#8794a8', 0, 7.9, 0);
  for (let x = -9; x <= 9; x += 2.25) for (const z of [-4.6, 4.6]) p.box(1.1, 1.1, 0.8, '#dfe6ee', x, 8.9, z);
  for (const x of [-9.6, 9.6]) {
    p.cyl(2.2, 2.5, 12, '#eef2f6', x, 7, 2.4, 14).cyl(2.6, 2.6, 0.7, '#8794a8', x, 13.2, 2.4, 14).cone(2.9, 3.6, saga.palette.accent, x, 15.3, 2.4, 14);
    for (let k = 0; k < 3; k++) p.box(0.5, 1, 0.2, '#33415c', x, 5 + k * 3, 4.85);
    flag(p, '#1d4ed8', x, 17, 2.4, 0.8);
  }
  p.box(8, 5.4, 7, '#eef2f6', 0, 11, -0.6);
  roof(p, 9.4, 3.4, 8, saga.palette.accent, 0, 13.7, -0.6);
  p.torus(1.9, 0.3, '#33415c', 0, 3.6, 4.55, [0, 0, 0], Math.PI).box(3.8, 2.6, 0.3, '#33415c', 0, 2.4, 4.55);
  void rand;
  surf(p, 16.4);
};

const volcano: Maker = (p, rand) => {
  const h = 17 + rand() * 9;
  add(p, new THREE.CylinderGeometry(3.2, h * 0.86, h, 13), '#4a2a2a', { p: [0, h / 2 - 0.6, 0] });
  add(p, new THREE.CylinderGeometry(3.3, 4.6, h * 0.18, 13), '#663636', { p: [0, h * 0.9 - 0.6, 0] });
  p.cyl(2.7, 2.7, 0.8, '#ffb02e', 0, h - 0.4, 0, 13);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.7 + rand();
    p.box(0.8, h * 0.62, 0.35, i % 2 ? '#ff7b1c' : '#ffa62b', Math.sin(a) * h * 0.27, h * 0.66 - 0.6, Math.cos(a) * h * 0.27, [-Math.cos(a) * -0.6, 0, Math.sin(a) * 0.6]);
  }
  for (let i = 0; i < 6; i++) p.ball(1.8 + i * 0.6, i % 2 ? '#8b6f6a' : '#a3857c', (rand() - 0.5) * 3 + i * 0.5, h + 1.6 + i * 2.4, (rand() - 0.5) * 3, undefined, 12);
  surf(p, h * 0.92);
};

const labDome: Maker = (p, rand, saga) => {
  p.cyl(9, 10, 2.4, '#59708c', 0, 0.9, 0, 20);
  add(p, new THREE.SphereGeometry(7.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), shade(saga.palette.deckSecondary, -0.02), { p: [0, 2, 0] });
  p.torus(7.5, 0.4, '#f8fafc', 0, 2.6, 0, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) p.torus(7.42, 0.09, '#59708c', 0, 2, 0, [0, (i * Math.PI) / 4, 0], Math.PI);
  p.ball(1.1, '#ffe66d', 0, 9.6, 0, undefined, 12);
  for (let i = 0; i < 4; i++) {
    const a = rand() * 6.28;
    p.cyl(0.6, 0.85, 8, '#7b8ea8', Math.cos(a) * 8.4, 5.4, Math.sin(a) * 8.4, 10).ball(1, '#c084fc', Math.cos(a) * 8.4, 10, Math.sin(a) * 8.4, undefined, 12);
  }
  surf(p, 11.4);
};

const colosseum: Maker = (p) => {
  for (let tier = 0; tier < 3; tier++) {
    const r = 12 - tier * 0.8;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      p.box(1.1, 2.6, 1.4, '#f7d9ae', Math.cos(a) * r, 2.4 + tier * 3.6, Math.sin(a) * r, [0, -a, 0]);
      const b = a + Math.PI / 18;
      p.torus(r * 0.13, 0.3, '#f7d9ae', Math.cos(b) * r, 3.3 + tier * 3.6, Math.sin(b) * r, [0, -b + Math.PI / 2, 0], Math.PI);
    }
    p.torus(r, 0.55, '#e3ba85', 0, 4.2 + tier * 3.6, 0, [Math.PI / 2, 0, 0]);
  }
  p.cyl(11.6, 12.6, 1.6, '#d99a5b', 0, 0.8, 0, 24);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    flag(p, i % 2 ? '#ef476f' : '#ffd166', Math.cos(a) * 9.8, 11.6, Math.sin(a) * 9.8, 0.9);
  }
  surf(p, 14);
};

const cake: Maker = (p, rand) => {
  let y = WATER;
  let r = 8 + rand() * 2;
  const colors = ['#ffc2d1', '#fff1c1', '#ff9ebb', '#ffe29a'];
  for (let i = 0; i < 4; i++) {
    p.cyl(r, r, 3.4, colors[i], 0, y + 1.7, 0, 24);
    p.torus(r, 0.55, '#ffffff', 0, y + 3.4, 0, [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * 6.28;
      p.ball(0.36, '#ffffff', Math.cos(a) * r, y + 3.4 - 0.5 - (k % 3) * 0.22, Math.sin(a) * r, [1, 1.9, 1], 8);
    }
    for (let k = 0; k < 8; k++) p.ball(0.6, '#e63946', Math.cos((k / 8) * 6.28) * r * 0.85, y + 4, Math.sin((k / 8) * 6.28) * r * 0.85, undefined, 10);
    y += 3.4;
    r *= 0.7;
  }
  p.cyl(0.35, 0.35, 3, '#48cae4', 0, y + 1.5, 0, 10).ball(0.55, '#ffd60a', 0, y + 3.5, 0, [1, 1.7, 1], 10);
  surf(p, 11.4);
};

const pagoda: Maker = (p, rand) => {
  const tiers = 4 + Math.floor(rand() * 2);
  p.cyl(8, 9.2, 2.4, '#8a8f9c', 0, 0.9, 0, 12);
  for (let i = 0; i < tiers; i++) {
    const w = 8 - i * 1.1;
    p.box(w * 0.66, 2.5, w * 0.66, '#b23a48', 0, 3.4 + i * 3.5, 0);
    p.cone(w * 0.98, 1.5, '#2d2a4a', 0, 5.35 + i * 3.5, 0, 4, [0, Math.PI / 4, 0]);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.ball(0.24, '#f5c542', sx * w * 0.69, 4.75 + i * 3.5, sz * w * 0.69, undefined, 8);
    p.box(w * 0.28, 1, 0.1, '#ffe08a', 0, 3.4 + i * 3.5, w * 0.34);
  }
  p.cyl(0.16, 0.16, 4, '#f5c542', 0, 4.8 + tiers * 3.5, 0, 8).ball(0.45, '#f5c542', 0, 6.6 + tiers * 3.5, 0, undefined, 10);
  surf(p, 10.6);
};

const sakura: Maker = (p, rand) => {
  p.cyl(7.4, 8.8, 2.4, '#6d6875', 0, 0.8, 0, 12);
  p.ball(6.6, '#5f8a52', 0, 1.6, 0, [1, 0.24, 1], 16);
  for (let t = 0; t < 3; t++) {
    const x = (t - 1) * 4.4 + rand() * 2;
    const z = rand() * 2 - 1;
    p.cyl(0.45, 0.85, 6.4, '#6b4330', x, 5, z, 9, [0, 0, (rand() - 0.5) * 0.3]);
    for (let i = 0; i < 8; i++) p.ball(1.4 + rand(), i % 3 === 0 ? '#ffd1dc' : i % 2 ? '#ff9ebb' : '#ffb7c5', x + (rand() - 0.5) * 4.6, 8.4 + rand() * 2.8, z + (rand() - 0.5) * 3, [1.2, 0.76, 1], 10);
  }
  for (const s of [-1, 1]) p.cyl(0.45, 0.52, 7.4, '#d62828', s * 3.4, 5.4, 6.4, 10).cyl(0.62, 0.62, 0.5, '#2d2a32', s * 3.4, 1.9, 6.4, 10);
  p.box(10.4, 0.55, 0.9, '#2d2a32', 0, 9.6, 6.4).box(10, 0.5, 0.8, '#d62828', 0, 9.1, 6.4).box(8, 0.45, 0.6, '#d62828', 0, 7.8, 6.4);
  surf(p, 10.2);
};

const futureTower: Maker = (p, rand) => {
  const h = 22 + rand() * 14;
  p.cyl(5, 6, 2, '#59708c', 0, 0.8, 0, 16);
  p.cyl(1.5, 3.4, h, '#f1f5f9', 0, h / 2 + 1, 0, 16);
  for (let i = 1; i < 4; i++) p.torus(3.5 - i * 0.3, 0.3, '#38bdf8', 0, (h * i) / 4, 0, [Math.PI / 2, 0, 0]);
  p.ball(4.2, '#f8fafc', 0, h + 3, 0, [1.3, 0.72, 1.3], 24).torus(6, 0.36, '#facc15', 0, h + 3, 0, [Math.PI / 2 + 0.2, 0.15, 0]);
  p.ball(1.2, '#7dd3fc', 0, h + 6, 0, undefined, 12);
  surf(p, 7.4);
};

const giantTree: Maker = (p, rand) => {
  const h = 28 + rand() * 12;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.cone(2, 8, '#8a5a2b', Math.cos(a) * 4.6, 3, Math.sin(a) * 4.6, 8, [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]);
  }
  p.cyl(2.8, 5, h, '#96652f', 0, h / 2, 0, 14);
  for (let i = 0; i < 12; i++) p.ball(5.4 + rand() * 4, ['#43a047', '#8bc34a', '#66bb6a'][i % 3], (rand() - 0.5) * 18, h + rand() * 6, (rand() - 0.5) * 12, [1.2, 0.68, 1], 14);
  surf(p, 7.6);
};

const SETS: Record<number, Maker[]> = {
  1: [island, island, lighthouse, island, fortress],
  2: [pyramid, dune, dune, pyramid, dune],
  3: [skyIsle, cloudBank, skyIsle, cloudBank],
  4: [canalTown, lighthouse, canalTown, island],
  5: [mangrove, mangrove, ghostShip],
  6: [iceBerg, iceBerg, fortress, volcano],
  7: [iceBerg, volcano, labDome],
  8: [colosseum, cake, island, cake],
  9: [pagoda, sakura, sakura, volcano],
  10: [futureTower, giantTree, labDome, giantTree],
};

// ---------------------------------------------------------------- props near the deck

const buoy: Maker = (p, _rand, saga) => {
  p.ball(0.9, '#e63946', 0, WATER, 0, [1, 0.75, 1], 14);
  p.torus(0.82, 0.14, '#ffffff', 0, WATER + 0.3, 0, [Math.PI / 2, 0, 0]);
  p.cyl(0.14, 0.34, 1.5, '#e63946', 0, WATER + 1.2, 0, 10).cyl(0.2, 0.2, 0.34, '#ffffff', 0, WATER + 1.3, 0, 10);
  p.ball(0.22, saga.palette.accent, 0, WATER + 2.1, 0, undefined, 8);
  surf(p, 1.3);
};

const skerry: Maker = (p, rand) => {
  const base = '#8f9bae';
  rock(p, rand, 1.8, base, 0, WATER, 0);
  rock(p, rand, 1.1, shade(base, 0.08), 1.6, WATER - 0.2, 0.7);
  rock(p, rand, 0.7, shade(base, -0.06), -1.5, WATER - 0.1, -0.6);
  if (rand() < 0.6) p.ball(0.9, '#57b05a', 0.1, WATER + 1.1, 0, [1, 0.4, 1], 10);
  surf(p, 2.6);
};

const flotsam: Maker = (p, rand) => {
  p.cyl(0.5, 0.5, 1.4, '#9a5f2e', 0, WATER + 0.1, 0, 12, [0, 0, Math.PI / 2 - 0.15]);
  for (const x of [-0.42, 0.42]) p.torus(0.52, 0.05, '#3f2a14', x, WATER + 0.1 + x * 0.15, 0, [0, Math.PI / 2, 0]);
  p.box(0.8, 0.8, 0.8, '#b9793d', 1.6, WATER, 0.8, [0.2, rand(), 0.12]);
  p.box(2.4, 0.12, 0.5, '#8a5a2b', -1.2, WATER - 0.05, -0.8, [0, rand() * 3, 0]);
  surf(p, 2.2);
};

const sandStone: Maker = (p, rand) => {
  rock(p, rand, 1.5, '#d99a5b', 0, WATER, 0);
  rock(p, rand, 0.8, '#c5854a', 1.4, WATER - 0.1, 0.5);
  if (rand() < 0.5) p.cyl(0.26, 0.3, 2.4, '#3f9b5a', -0.4, WATER + 1.3, 0, 8).ball(0.26, '#3f9b5a', -0.4, WATER + 2.5, 0, undefined, 8);
  else p.cyl(0.5, 0.6, 2.2, '#efe3cc', -0.3, WATER + 0.9, 0.2, 10, [0, 0, 0.35]);
};

const cloudPuff: Maker = (p, rand) => {
  for (let i = 0; i < 5; i++) p.ball(0.8 + rand(), '#ffffff', (rand() - 0.5) * 3.4, WATER + rand() * 0.5, (rand() - 0.5) * 2, [1.3, 0.62, 1], 12);
};

function nearSet(saga: SagaConfig): Maker[] {
  if (saga.palette.deckStyle === 'sandstone') return [sandStone, sandStone, skerry];
  if (saga.palette.deckStyle === 'cloud') return [cloudPuff];
  return [skerry, buoy, skerry, flotsam];
}

// ---------------------------------------------------------------- gulls

const GULLS = 9;

class Gulls {
  readonly group = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh;
  private readonly wings: THREE.InstancedMesh[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly pivot = new THREE.Object3D();

  constructor() {
    const body = new Parts()
      .ball(0.22, '#ffffff', 0, 0, 0, [0.8, 0.8, 2.1], 10)
      .ball(0.14, '#ffffff', 0, 0.08, -0.45, undefined, 8)
      .cone(0.05, 0.22, '#ffb703', 0, 0.06, -0.64, 6, [-Math.PI / 2, 0, 0])
      .cone(0.14, 0.4, '#e2e8f0', 0, 0, 0.55, 5, [Math.PI / 2, 0, 0])
      .geometry(false);
    this.bodies = new THREE.InstancedMesh(body, PAINTED, GULLS);
    this.group.add(this.bodies);
    for (const side of [-1, 1]) {
      const wing = new Parts()
        .box(0.7, 0.035, 0.34, '#ffffff', side * 0.38, 0, 0)
        .box(0.55, 0.03, 0.22, '#d6dee8', side * 0.96, 0, 0.09, [0, side * -0.25, 0])
        .box(0.2, 0.031, 0.16, '#3d4b63', side * 1.3, 0, 0.19, [0, side * -0.25, 0])
        .geometry(false);
      const mesh = new THREE.InstancedMesh(wing, PAINTED, GULLS);
      this.wings.push(mesh);
      this.group.add(mesh);
    }
    for (const mesh of [this.bodies, ...this.wings]) mesh.frustumCulled = false;
  }

  update(time: number, z: number): void {
    for (let i = 0; i < GULLS; i++) {
      const lane = i % 2 ? 1 : -1;
      const turn = time * (0.28 + (i % 3) * 0.05) + i * 2.4;
      const x = lane * (13 + (i % 4) * 4) + Math.cos(turn) * 6;
      const y = 4.5 + (i % 5) * 1.6 + Math.sin(turn * 1.7) * 0.8;
      // each gull holds station in the world until it falls behind, then jumps ahead
      const span = 190;
      const base = -i * (span / GULLS) * 1.9;
      const gz = base - Math.floor((base - z + 20) / span) * span + Math.sin(turn) * 6;
      this.dummy.position.set(x, y, gz);
      this.dummy.rotation.set(0, turn + (lane > 0 ? 0 : Math.PI), Math.sin(turn) * 0.2);
      this.dummy.updateMatrix();
      this.bodies.setMatrixAt(i, this.dummy.matrix);
      const flap = Math.sin(time * 7 + i * 1.3) * 0.55 * (0.4 + 0.6 * Math.max(0, Math.sin(time * 0.7 + i)));
      this.wings.forEach((mesh, w) => {
        this.pivot.matrix.makeRotationZ((w ? 1 : -1) * (flap + 0.08));
        this.pivot.matrix.premultiply(this.dummy.matrix);
        mesh.setMatrixAt(i, this.pivot.matrix);
      });
    }
    this.bodies.instanceMatrix.needsUpdate = true;
    for (const mesh of this.wings) mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    for (const mesh of [this.bodies, ...this.wings]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}

// ---------------------------------------------------------------- the finish ship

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
  add(parts, geo, color, { p: [x, y, z] });
}

export function buildShip(tier: 1 | 2 | 3 | 4, saga: SagaConfig): THREE.Group {
  const p = new Parts();
  const size = [1, 1.2, 1.4, 1.65][tier - 1];
  const wood = '#a0662f';
  const dark = '#54301a';
  const gold = '#f7c948';

  const profile = new THREE.Shape();
  profile.moveTo(-3.4, 1.9);
  profile.bezierCurveTo(-3.2, -0.6, -1.8, -1.6, 0, -1.7);
  profile.bezierCurveTo(1.8, -1.6, 3.2, -0.6, 3.4, 1.9);
  profile.lineTo(-3.4, 1.9);
  const hull = new THREE.ExtrudeGeometry(profile, { depth: 9, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.9, bevelSegments: 3 });
  hull.translate(0, 0, -4.5);
  add(p, hull, wood);
  p.box(6.6, 0.28, 9.6, '#d8a86a', 0, 2.0, 0);
  for (const y of [0.6, 1.5]) p.box(7.1, 0.2, 9.2, dark, 0, y, 0);
  p.box(5.6, 1.7, 2.6, shade(wood, 0.08), 0, 2.9, -3.2).box(6, 0.24, 3, saga.palette.accent, 0, 3.85, -3.2);
  for (let i = -2; i <= 2; i++) p.box(0.6, 0.6, 0.06, '#ffeaa0', i * 1.05, 2.9, -1.86);
  for (let z = -4.2; z <= 4.2; z += 1.4) for (const s of [-1, 1]) p.box(0.2, 0.7, 0.2, dark, s * 3.3, 2.45, z);
  for (const s of [-1, 1]) {
    p.box(0.22, 0.16, 9.4, gold, s * 3.3, 2.85, 0);
    for (let i = 0; i < tier + 1; i++) p.cyl(0.24, 0.3, 1.1, '#2b2d42', s * 3.75, 1.15, -3 + i * (6 / tier), 10, [0, 0, Math.PI / 2]);
  }

  const masts = tier === 1 ? [0] : tier === 2 ? [-2, 2] : [-3, 0.4, 3.4];
  masts.forEach((z, i) => {
    const tall = i === 1 || masts.length === 1 ? 10.5 : 8.6;
    p.cyl(0.2, 0.28, tall, dark, 0, 2 + tall / 2, z, 10);
    p.cyl(0.09, 0.09, 6, dark, 0, 2 + tall - 1.4, z, 8, [0, 0, Math.PI / 2]);
    sail(p, 5.4, 3.6, tier >= 3 && i === 1 ? saga.palette.accent : '#fff8e7', 0, 2 + tall - 3.3, z - 0.35);
    if (tier >= 2) sail(p, 4.2, 1.9, '#fff8e7', 0, 2 + tall - 6.4, z - 0.25);
    if (i === 1 || masts.length === 1) flag(p, saga.palette.accent, 0, 2 + tall - 0.4, z, 1.1);
  });
  // figurehead: a golden sea-horse on the bow
  p.cyl(0.16, 0.22, 2.6, dark, 0, 2.2, 5.6, 8, [1.15, 0, 0]);
  p.ball(0.7, gold, 0, 2.6, 6.5, [0.8, 1.1, 1], 12);
  p.cyl(0.2, 0.34, 1.0, gold, 0, 2.1, 6.3, 8, [-0.5, 0, 0]);
  p.cone(0.22, 0.9, gold, 0, 2.5, 7.3, 8, [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) p.cone(0.14, 0.5, saga.palette.accent, 0, 3.3 - i * 0.16, 6.3 - i * 0.3, 5, [-0.6, 0, 0]);

  const group = p.build(0.06);
  group.scale.setScalar(size);
  return group;
}

// ---------------------------------------------------------------- streaming

interface Belt {
  items: THREE.Group[];
  span: number;
  step: number;
}

export class Scenery {
  readonly group = new THREE.Group();
  private readonly belts: Belt[] = [];
  private readonly gulls = new Gulls();

  constructor() {
    this.group.add(this.gulls.group);
  }

  apply(saga: SagaConfig): void {
    this.clear();
    const rand = scatter(saga.sagaId * 977);
    this.gulls.group.visible = ![5, 6, 7, 9].includes(saga.sagaId);
    // far landmarks
    this.belt(saga, SETS[saga.sagaId] ?? SETS[1], rand, { count: 18, gap: 34, near: 38, spread: 56, scale: [0.8, 0.55] });
    // props just off the deck
    this.belt(saga, nearSet(saga), rand, { count: 26, gap: 15, near: 13.5, spread: 14, scale: [0.55, 0.55] });
  }

  private belt(saga: SagaConfig, set: Maker[], rand: Rand, o: { count: number; gap: number; near: number; spread: number; scale: [number, number] }): void {
    const items: THREE.Group[] = [];
    for (let i = 0; i < o.count; i++) {
      const p = new Parts();
      set[(i + Math.floor(i / set.length)) % set.length](p, rand, saga);
      const node = p.build(0, { cast: false });
      const side = i % 2 ? 1 : -1;
      node.position.set(side * (o.near + rand() * o.spread), SEA_LEVEL - WATER * 0.8, 30 - (i >> 1) * o.gap - rand() * o.gap * 0.6);
      node.rotation.y = -side * (0.3 + rand() * 0.9);
      node.scale.setScalar(o.scale[0] + rand() * o.scale[1]);
      items.push(node);
      this.group.add(node);
    }
    this.belts.push({ items, span: o.count * o.gap * 0.5, step: o.gap });
  }

  /** Move anything left far behind to the front of the queue, and fly the gulls. */
  update(time: number, z: number): void {
    for (const { items, span, step } of this.belts) {
      for (const item of items) {
        while (item.position.z > z + 70) item.position.z -= span + step;
        while (item.position.z < z + 70 - span - step) item.position.z += span + step;
      }
    }
    if (this.gulls.group.visible) this.gulls.update(time, z);
  }

  /** Hide the landmarks a side-on camera would look through. */
  showSide(side: -1 | 0 | 1): void {
    for (const { items } of this.belts) for (const item of items) item.visible = side === 0 || Math.sign(item.position.x) !== side;
  }

  clear(): void {
    for (const { items } of this.belts) {
      for (const item of items) {
        this.group.remove(item);
        disposeTree(item);
      }
    }
    this.belts.length = 0;
  }

  dispose(): void {
    this.clear();
    this.gulls.dispose();
  }
}

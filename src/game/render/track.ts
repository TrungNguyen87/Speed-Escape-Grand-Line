/**
 * Builds the visible bridge for one chunk: deck boards in the saga's style, hazard floors, broken
 * edges at gaps, the hull and pillars underneath, rails and lanterns.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHUNK_LEN, CRUMBLE_DELAY, LANES, LANE_W, SLICES, SLICE_LEN, TRACK_WIDTH } from '../sim/constants';
import { Tile, type Chunk } from '../sim/types';
import { laneCenterX } from '../sim/world';
import type { SagaConfig } from '../types';
import { SEA_LEVEL } from './ocean';
import { surfaceMaterial, type SurfaceKind } from './surfaces';
import { Parts, disposeTree, scatter, shade, shared } from './toon';

const HALF = TRACK_WIDTH / 2;

/** Over-bright vertex colours, so lanterns and bubbles bloom. */
const LAMP = shared(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(2.2) }));

const SURFACE_OF: Partial<Record<Tile, SurfaceKind>> = {
  [Tile.LAVA]: 'lava',
  [Tile.QUICKSAND]: 'quicksand',
  [Tile.BOOST]: 'boost',
  [Tile.ICE]: 'ice',
  [Tile.SEA_PRISM]: 'prism',
};

/** One deck tile's boards, in the saga's material language. Top surface sits at y = 0. */
function deckTile(parts: Parts, saga: SagaConfig, x: number, z: number, parity: number, rand: () => number): void {
  const { deckPrimary: a, deckSecondary: b, deckStyle, railColor } = saga.palette;
  const tone = () => shade(rand() < 0.5 ? a : b, (rand() - 0.5) * 0.06);
  const w = LANE_W;
  const l = SLICE_LEN;
  // hull slab under the boards
  parts.box(w, 0.42, l, shade(saga.palette.sideWall, -0.04), x, -0.34, z);

  switch (deckStyle) {
    case 'wood':
    case 'lacquer': {
      for (let i = 0; i < 3; i++) {
        const px = x - w / 2 + (i + 0.5) * (w / 3);
        // a handful of board lengths, so the shapes can be reused
        const split = (Math.floor(rand() * 5) / 4 - 0.5) * l * 0.55;
        const c = tone();
        parts.box(w / 3 - 0.07, 0.13, l / 2 + split - 0.07, c, px, -0.065, z + l / 4 - split / 2);
        parts.box(w / 3 - 0.07, 0.13, l / 2 - split - 0.07, shade(c, -0.035), px, -0.065, z - l / 4 - split / 2);
      }
      if (deckStyle === 'lacquer' && parity) parts.box(w - 0.3, 0.02, 0.12, railColor, x, 0.006, z);
      break;
    }
    case 'sandstone':
    case 'colosseum': {
      const split = (Math.floor(rand() * 5) / 4 - 0.5) * 0.9;
      parts.round(w - 0.09, 0.16, l / 2 + split - 0.09, 0.04, tone(), x, -0.08, z + l / 4 - split / 2);
      parts.round(w - 0.09, 0.16, l / 2 - split - 0.09, 0.04, tone(), x, -0.08, z - l / 4 - split / 2);
      if (deckStyle === 'colosseum' && parity) parts.box(w - 0.5, 0.02, 0.16, saga.palette.accent, x, 0.006, z + 0.8);
      else if (rand() < 0.3) parts.ball(0.09, shade(b, -0.08), x + (rand() - 0.5) * 1.6, 0.0, z + (rand() - 0.5) * 2.6, [1.4, 0.5, 1], 6);
      break;
    }
    case 'cloud': {
      parts.round(w - 0.05, 0.26, l - 0.05, 0.12, parity ? a : b, x, -0.13, z);
      if (rand() < 0.35) parts.ball(0.36, '#ffffff', x + (rand() - 0.5) * 1.2, -0.2, z + (rand() - 0.5) * 2.4, [1.5, 0.55, 1.2], 8);
      break;
    }
    case 'ice': {
      parts.round(w - 0.06, 0.18, l - 0.06, 0.05, tone(), x, -0.09, z);
      parts.box(0.06, 0.012, l * 0.5, '#ffffff', x + (rand() - 0.5), 0.004, z + (rand() - 0.5), [0, 0.5, 0]);
      break;
    }
    case 'coral': {
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 3; j++) {
          const c = (i + j + parity) % 2 ? a : b;
          parts.box(w / 2 - 0.08, 0.14, l / 3 - 0.08, shade(c, (rand() - 0.5) * 0.08), x - w / 4 + (i * w) / 2, -0.07, z - l / 3 + (j * l) / 3);
        }
      }
      break;
    }
    case 'holo': {
      parts.round(w - 0.08, 0.16, l - 0.08, 0.05, parity ? a : b, x, -0.08, z);
      parts.box(w * 0.62, 0.012, 0.07, '#22d3ee', x, 0.004, z + 1.2);
      parts.box(0.07, 0.012, l * 0.4, shade(b, -0.12), x - 0.7, 0.004, z - 0.4);
      break;
    }
    default: {
      // canal / gothic flagstones
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          const off = i ? 0.22 : -0.22;
          parts.box(w / 2 - 0.08, 0.15, l / 2 - 0.08 + (j ? -off : off), tone(), x - w / 4 + (i * w) / 2, -0.075, z + (j ? -l / 4 - off / 2 : l / 4 - off / 2));
        }
      }
      if (deckStyle === 'gothic' && rand() < 0.2) parts.torus(0.34, 0.025, railColor, x, 0.008, z, [Math.PI / 2, 0, 0]);
    }
  }
}

function crumbleTile(saga: SagaConfig, rand: () => number): THREE.Group {
  const parts = new Parts();
  const base = shade(saga.palette.deckSecondary, -0.1);
  const pieces: [number, number, number, number][] = [
    [-0.58, 0.86, 1.1, 1.78],
    [0.6, 1.0, 1.1, 1.5],
    [-0.62, -0.92, 1.04, 1.68],
    [0.56, -0.78, 1.16, 1.96],
  ];
  for (const [px, pz, w, l] of pieces) {
    parts.box(w, 0.34, l, shade(base, (rand() - 0.5) * 0.08), px + (rand() - 0.5) * 0.04, -0.17 - rand() * 0.04, pz, [
      (rand() - 0.5) * 0.05,
      (rand() - 0.5) * 0.08,
      (rand() - 0.5) * 0.05,
    ]);
  }
  parts.box(0.07, 0.02, 1.9, 0x1b1024, 0, 0.0, 0.2, [0, 0.35, 0]);
  parts.box(1.5, 0.02, 0.07, 0x1b1024, -0.2, 0.0, -0.3, [0, -0.3, 0]);
  return parts.build(0.03, { receive: true });
}

function hull(parts: Parts, saga: SagaConfig, z0: number, length: number, rand: () => number): void {
  const { sideWall, railColor, deckPrimary, accent } = saga.palette;
  const mid = z0 - length / 2;
  for (const s of [-1, 1]) {
    parts.round(0.62, 0.82, length + 0.02, 0.12, sideWall, s * (HALF + 0.33), -0.36, mid);
    parts.box(0.66, 0.1, length + 0.02, railColor, s * (HALF + 0.33), 0.08, mid);
    parts.box(0.14, 0.14, length + 0.02, railColor, s * (HALF + 0.42), 0.9, mid);
    for (let d = 2.25; d < length; d += 4.5) {
      parts.box(0.24, 0.92, 0.24, shade(sideWall, 0.08), s * (HALF + 0.42), 0.5, z0 - d);
      parts.ball(0.17, accent, s * (HALF + 0.42), 1.02, z0 - d, undefined, 8);
    }
    for (let d = 9; d < length; d += 18) {
      parts.cyl(0.6, 0.85, -SEA_LEVEL + 1.2, shade(sideWall, -0.05), s * (HALF - 0.5), (SEA_LEVEL - 1.6) / 2, z0 - d, 9);
      parts.cyl(0.86, 0.86, 0.28, railColor, s * (HALF - 0.5), -0.92, z0 - d, 9);
      parts.cyl(1.05, 1.15, 0.5, shade(sideWall, -0.12), s * (HALF - 0.5), SEA_LEVEL + 0.3, z0 - d, 9);
    }
  }
  for (let d = 9; d < length; d += 18) parts.box(TRACK_WIDTH - 1, 0.36, 0.5, shade(sideWall, -0.08), 0, -0.85, z0 - d);
  // plank trim hanging off the sides
  for (let d = 1; d < length; d += 2.2) {
    const s = rand() < 0.5 ? -1 : 1;
    parts.box(0.08, 0.3 + rand() * 0.5, 0.5, shade(deckPrimary, -0.14), s * (HALF + 0.66), -0.5, z0 - d);
  }
}

/** Saga-flavoured dressing along the rails. */
function dressing(parts: Parts, overhead: Parts, lamps: Parts, saga: SagaConfig, chunk: Chunk, rand: () => number): void {
  const { railColor, accent, sideWall, deckPrimary } = saga.palette;
  const { z0, index } = chunk;
  const out = HALF + 1.05;
  for (const s of [-1, 1]) {
    for (const d of [9, 27]) {
      const z = z0 - d;
      lamps.ball(0.16, saga.sagaId === 6 || saga.sagaId === 9 ? '#ff9b3d' : '#ffe9a3', s * (HALF + 0.42), 1.34, z, [1, 1.25, 1], 8);
      parts.cyl(0.05, 0.05, 0.5, sideWall, s * (HALF + 0.42), 1.14, z, 6);
      parts.cone(0.24, 0.2, accent, s * (HALF + 0.42), 1.62, z, 8);
    }
    const z = z0 - 6 - rand() * 24;
    switch (saga.sagaId) {
      case 1: // barrels and crates on side ledges
        parts.box(1.2, 0.14, 2.2, shade(deckPrimary, -0.12), s * out, -0.3, z);
        parts.cyl(0.36, 0.36, 0.86, '#8a5a2b', s * out, 0.2, z - 0.4, 10);
        parts.torus(0.37, 0.035, '#3f2a14', s * out, 0.4, z - 0.4, [Math.PI / 2, 0, 0]);
        parts.box(0.66, 0.66, 0.66, '#a9713a', s * out, 0.1, z + 0.55, [0, rand(), 0]);
        break;
      case 2: // sandstone obelisks
        parts.box(0.7, 2.6, 0.7, deckPrimary, s * out, 0.6, z);
        parts.cone(0.5, 0.6, railColor, s * out, 2.2, z, 4, [0, Math.PI / 4, 0]);
        break;
      case 3: // cloud puffs and gold finials
        for (let i = 0; i < 3; i++) parts.ball(0.7 + rand() * 0.5, '#ffffff', s * (out + rand()), -0.6, z + i * 1.1, [1.2, 0.7, 1], 9);
        parts.cone(0.18, 1.1, '#facc15', s * out, 0.6, z + 1.1, 8);
        break;
      case 4: // canal mooring posts
        parts.cyl(0.26, 0.3, 1.5, '#475569', s * out, -0.2, z, 9);
        parts.ball(0.3, '#e2e8f0', s * out, 0.66, z, [1, 0.7, 1], 9);
        parts.torus(0.34, 0.05, accent, s * out, 0.3, z, [Math.PI / 2, 0, 0]);
        break;
      case 5: // glowing bubbles
        for (let i = 0; i < 4; i++) lamps.ball(0.12 + rand() * 0.22, '#d8c4ff', s * (out + rand() * 1.6), 0.4 + rand() * 3, z + rand() * 5 - 2.5, undefined, 8);
        break;
      case 6: // chained iron posts and ice shards
        parts.box(0.4, 2.2, 0.4, '#334155', s * out, 0.4, z);
        parts.cone(0.4, 1.6, '#dbeafe', s * (out + 0.5), -0.1, z + 0.9, 5);
        parts.cone(0.28, 1.0, '#bae6fd', s * (out + 0.2), -0.3, z + 1.5, 5);
        break;
      case 7: // reactor pipes
        parts.cyl(0.3, 0.3, 4.5, '#1e293b', s * out, -0.1, z, 10, [Math.PI / 2, 0, 0]);
        parts.torus(0.34, 0.08, '#a7f3d0', s * out, -0.1, z - 1.4);
        parts.torus(0.34, 0.08, '#a7f3d0', s * out, -0.1, z + 1.4);
        lamps.ball(0.2, '#c084fc', s * out, 0.35, z, undefined, 8);
        break;
      case 8: // colosseum columns
        parts.cyl(0.3, 0.36, 2.6, '#fdf2e3', s * out, 0.5, z, 10);
        parts.box(0.85, 0.24, 0.85, '#f1d4a7', s * out, 1.9, z);
        parts.box(0.85, 0.24, 0.85, '#f1d4a7', s * out, -0.75, z);
        parts.ball(0.3, accent, s * out, 2.25, z, undefined, 8);
        break;
      case 9: // bamboo and stone lanterns
        for (let i = 0; i < 3; i++) {
          const bx = s * (out + 0.3 + rand() * 0.6);
          const bz = z + i * 0.6 - 0.6;
          const h = 2.4 + rand() * 1.8;
          parts.cyl(0.09, 0.11, h, '#4d7c0f', bx, h / 2 - 1, bz, 6);
          parts.ball(0.34, '#65a30d', bx, h - 1.1, bz, [1.3, 0.35, 1.3], 7);
        }
        break;
      default: // light pylons
        parts.cyl(0.14, 0.26, 3, '#e2e8f0', s * out, 0.5, z, 8);
        lamps.torus(0.36, 0.06, '#67e8f9', s * out, 2.3, z, [Math.PI / 2, 0, 0]);
    }
  }

  // overhead gates (hidden by the top-down cameras)
  if (index % 3 === 1) {
    const z = z0 - CHUNK_LEN / 2;
    const post = saga.sagaId === 9 ? '#b91c1c' : sideWall;
    const beam = saga.sagaId === 9 ? '#991b1b' : railColor;
    for (const s of [-1, 1]) overhead.cyl(0.24, 0.3, 7.2, post, s * (HALF + 0.9), 3, z, 9);
    overhead.box(TRACK_WIDTH + 3.4, 0.36, 0.42, beam, 0, 6.7, z);
    overhead.box(TRACK_WIDTH + 2.2, 0.22, 0.3, post, 0, 5.9, z);
    for (const s of [-1, 0, 1]) {
      overhead.box(1.1, 1.0, 0.06, s === 0 ? accent : saga.palette.pursuerColor, s * 3.4, 5.25, z);
      overhead.cone(0.55, 0.45, s === 0 ? accent : saga.palette.pursuerColor, s * 3.4, 4.52, z, 4, [Math.PI, Math.PI / 4, 0]);
    }
  }
}

interface Crumble {
  object: THREE.Object3D;
  timer: number;
}

export class ChunkView {
  readonly group = new THREE.Group();
  readonly overhead: THREE.Group;
  private readonly crumbles = new Map<number, Crumble>();

  constructor(
    readonly chunk: Chunk,
    saga: SagaConfig
  ) {
    const rand = scatter(chunk.index * 7919 + saga.sagaId);
    const deck = new Parts();
    const structure = new Parts();
    const overhead = new Parts();
    const lamps = new Parts();
    const surfaces = new Map<SurfaceKind, THREE.BufferGeometry[]>();
    const { tiles, z0 } = chunk;
    const tileAt = (r: number, l: number) => (r < 0 || r >= SLICES || l < 0 || l >= LANES ? Tile.SOLID : (tiles[r * LANES + l] as Tile));

    for (let r = 0; r < SLICES; r++) {
      const z = z0 - (r + 0.5) * SLICE_LEN;
      for (let l = 0; l < LANES; l++) {
        const t = tileAt(r, l);
        if (t === Tile.GAP) continue;
        const x = laneCenterX(l);
        const key = (chunk.index * SLICES + r) * LANES + l;

        if (t === Tile.CRUMBLE) {
          const object = crumbleTile(saga, rand);
          object.position.set(x, 0, z);
          this.group.add(object);
          this.crumbles.set(key, { object, timer: -1 });
        } else {
          const surface = SURFACE_OF[t];
          if (surface) {
            structure.box(LANE_W, 0.42, SLICE_LEN, shade(saga.palette.sideWall, -0.04), x, -0.34, z);
            const plane = new THREE.PlaneGeometry(LANE_W - 0.04, SLICE_LEN - 0.02);
            plane.rotateX(-Math.PI / 2);
            plane.translate(x, t === Tile.LAVA || t === Tile.QUICKSAND ? -0.09 : 0.004, z);
            (surfaces.get(surface) ?? surfaces.set(surface, []).get(surface)!).push(plane);
            if (t === Tile.ICE || t === Tile.SEA_PRISM || t === Tile.BOOST) {
              structure.box(LANE_W - 0.02, 0.12, SLICE_LEN - 0.02, t === Tile.BOOST ? 0x0b3a63 : 0x5b8fb5, x, -0.07, z);
            } else {
              // sunken basin with a stone lip
              for (const s of [-1, 1]) {
                structure.box(0.1, 0.16, SLICE_LEN, 0x4b3326, x + s * (LANE_W / 2 - 0.05), -0.06, z);
              }
            }
          } else {
            deckTile(deck, saga, x, z, (r + l) & 1, rand);
          }
        }

        // readable edges wherever the deck breaks off
        const edge = '#ffd23f';
        if (tileAt(r + 1, l) === Tile.GAP) structure.box(LANE_W - 0.06, 0.07, 0.16, edge, x, -0.02, z - SLICE_LEN / 2 + 0.08);
        if (tileAt(r - 1, l) === Tile.GAP) structure.box(LANE_W - 0.06, 0.07, 0.16, edge, x, -0.02, z + SLICE_LEN / 2 - 0.08);
        for (const side of [-1, 1]) {
          if (l + side < 0 || l + side >= LANES || tileAt(r, l + side) !== Tile.GAP) continue;
          structure.box(0.14, 0.07, SLICE_LEN - 0.06, edge, x + side * (LANE_W / 2 - 0.07), -0.02, z);
          for (let i = 0; i < 3; i++) {
            structure.cone(0.11, 0.35 + rand() * 0.3, shade(saga.palette.sideWall, 0.05), x + side * (LANE_W / 2 + 0.1), -0.3, z - 1.2 + i * 1.2, 4, [0, 0, -side * Math.PI / 2]);
          }
        }
      }
    }

    hull(structure, saga, z0, CHUNK_LEN, rand);
    dressing(structure, overhead, lamps, saga, chunk, rand);

    this.group.add(deck.build(0.022, { cast: false, receive: true }), structure.build(0.04, { receive: true }));
    this.overhead = overhead.build(0.05);
    this.group.add(this.overhead);
    if (!lamps.empty) this.group.add(new THREE.Mesh(lamps.geometry(false), LAMP));
    for (const [kind, geos] of surfaces) {
      const mesh = new THREE.Mesh(mergeGeometries(geos, false)!, surfaceMaterial(kind));
      for (const g of geos) g.dispose();
      this.group.add(mesh);
    }
  }

  /** The runner stepped on a crumbling tile. */
  crumble(tileKey: number): void {
    const c = this.crumbles.get(tileKey);
    if (c && c.timer < 0) c.timer = 0;
  }

  restore(): void {
    for (const c of this.crumbles.values()) {
      c.timer = -1;
      c.object.visible = true;
      c.object.position.y = 0;
      c.object.rotation.set(0, 0, 0);
    }
  }

  update(dt: number): void {
    for (const c of this.crumbles.values()) {
      if (c.timer < 0) continue;
      c.timer += dt;
      const o = c.object;
      if (c.timer < CRUMBLE_DELAY) {
        o.position.y = Math.sin(c.timer * 90) * 0.035;
        o.rotation.z = Math.sin(c.timer * 70) * 0.025;
      } else {
        const fall = c.timer - CRUMBLE_DELAY;
        o.position.y = -14 * fall * fall;
        o.rotation.x = fall * 1.4;
        o.rotation.z = fall * 0.8;
        o.visible = o.position.y > SEA_LEVEL;
      }
    }
  }

  dispose(): void {
    disposeTree(this.group);
  }
}

/** The quay behind the start line and the pier with its banner arch at the finish. */
export function buildDock(saga: SagaConfig, z: number, kind: 'start' | 'finish'): THREE.Group {
  const rand = scatter(saga.sagaId * 31 + (kind === 'start' ? 1 : 2));
  const deck = new Parts();
  const structure = new Parts();
  // the beam and banner spanning the deck can be hidden when a camera would look through them
  const gate = new Parts();
  const length = kind === 'start' ? 18 : 28.8;
  const z0 = kind === 'start' ? z + length : z;
  const rows = Math.round(length / SLICE_LEN);
  for (let r = 0; r < rows; r++) {
    for (let l = 0; l < LANES; l++) deckTile(deck, saga, laneCenterX(l), z0 - (r + 0.5) * SLICE_LEN, (r + l) & 1, rand);
  }
  hull(structure, saga, z0, length, rand);

  const { sideWall, railColor, accent, pursuerColor } = saga.palette;
  const arch = kind === 'start' ? z + 0.2 : z - 3;
  for (const s of [-1, 1]) {
    // tall enough that the chase camera looks under the banner rather than into it
    structure.cyl(0.42, 0.52, 9, sideWall, s * (HALF + 0.7), 4.2, arch, 10);
    structure.ball(0.6, accent, s * (HALF + 0.7), 9, arch, undefined, 10);
    structure.cyl(0.08, 0.08, 2.4, '#5b3a1e', s * (HALF + 0.7), 10, arch, 6);
    structure.box(1.7, 0.9, 0.05, pursuerColor, s * (HALF + 0.7) + 0.9, 10.6, arch);
  }
  gate.box(TRACK_WIDTH + 2, 1.15, 0.3, railColor, 0, 8.1, arch);
  // chequered banner
  const cell = 0.44;
  const count = Math.floor((TRACK_WIDTH - 0.4) / cell);
  for (let i = 0; i < count; i++) {
    for (let j = 0; j < 2; j++) {
      gate.box(cell, cell, 0.06, (i + j) % 2 ? '#111827' : '#ffffff', -((count - 1) * cell) / 2 + i * cell, 7.88 + j * cell, arch + 0.18);
    }
  }
  if (kind === 'start') {
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? -1 : 1;
      const zz = z + 4 + Math.floor(i / 2) * 4.4;
      structure.cyl(0.44, 0.44, 1.05, '#8a5a2b', s * (HALF - 0.9), 0.52, zz, 10);
      structure.torus(0.45, 0.04, '#3f2a14', s * (HALF - 0.9), 0.8, zz, [Math.PI / 2, 0, 0]);
      structure.box(0.8, 0.8, 0.8, '#a9713a', s * (HALF - 1.9), 0.4, zz + 1, [0, rand() * 2, 0]);
    }
  }

  const group = new THREE.Group();
  const beam = gate.build(0.045, { receive: true });
  beam.name = 'gate';
  group.add(deck.build(0.022, { cast: false, receive: true }), structure.build(0.045, { receive: true }), beam);
  return group;
}

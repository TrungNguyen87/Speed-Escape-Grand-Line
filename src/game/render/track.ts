/**
 * Builds the visible bridge for one chunk: long boards or stone slabs in the saga's style, hazard
 * floors, gap edges, the hull and piles underneath, rope railings and festive arches.
 *
 * Only things the player can touch get an ink outline; the deck itself is left clean so hazards,
 * pickups and the captain stand out against it.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CHUNK_LEN, CRUMBLE_DELAY, LANES, LANE_W, SLICES, SLICE_LEN, TRACK_WIDTH } from '../sim/constants';
import { Tile, type Chunk } from '../sim/types';
import { laneCenterX } from '../sim/world';
import type { SagaConfig } from '../types';
import { SEA_LEVEL } from './ocean';
import { signTexture } from './signs';
import { surfaceMaterial, type SurfaceKind } from './surfaces';
import { GRADIENT, Parts, disposeTree, scatter, shade, shared } from './toon';

const HALF = TRACK_WIDTH / 2;
/** Height of the deck's underside slab, which shows through the seams. */
const SLAB_TOP = -0.12;

/** Over-bright vertex colours, so lanterns and lamps bloom. */
const LAMP = shared(new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color().setScalar(1.8) }));

const SURFACE_OF: Partial<Record<Tile, SurfaceKind>> = {
  [Tile.LAVA]: 'lava',
  [Tile.QUICKSAND]: 'quicksand',
  [Tile.BOOST]: 'boost',
  [Tile.ICE]: 'ice',
  [Tile.SEA_PRISM]: 'prism',
};

/** A fixed pseudo-random value in [0, 1) for a pair of integers. */
function hash(a: number, b: number): number {
  const t = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return t - Math.floor(t);
}

/** Planks run along the run: joints are staggered per column and continue from tile to tile. */
function planks(parts: Parts, saga: SagaConfig, x: number, z: number): void {
  const { deckPrimary, deckSecondary } = saga.palette;
  const width = (LANE_W - 0.1) / 3;
  const lane = Math.round((x + HALF) / LANE_W - 0.5);
  const from = z + SLICE_LEN / 2;
  const to = z - SLICE_LEN / 2;
  for (let i = 0; i < 3; i++) {
    const px = x - (LANE_W - 0.1) / 2 + (i + 0.5) * width;
    const column = lane * 3 + i;
    const length = 6.2 + hash(column, 3) * 3;
    const offset = hash(column, 7) * length;
    // walk from the near end of the tile to the far end, breaking at each joint
    let near = from;
    while (near > to + 0.01) {
      const segment = Math.floor((-near + offset) / length + 1e-6);
      const joint = -((segment + 1) * length - offset);
      const far = Math.max(to, joint);
      const tone = hash(column, segment);
      const color = shade(tone < 0.5 ? deckPrimary : deckSecondary, (hash(segment, column) - 0.5) * 0.07);
      const end = far === joint ? 0.05 : 0;
      parts.box(width - 0.035, 0.14, near - far - end, color, px, -0.07, (near + far + end) / 2);
      if (far === joint) for (const dz of [0.2, -0.22]) parts.box(0.07, 0.012, 0.07, shade(deckSecondary, -0.22), px, 0.001, far + dz);
      near = far;
    }
  }
}

/** One deck tile in the saga's material language. Top surface sits at y = 0. */
function deckTile(parts: Parts, saga: SagaConfig, x: number, z: number, parity: number, rand: () => number): void {
  const { deckPrimary: a, deckSecondary: b, deckStyle, railColor, accent, sideWall } = saga.palette;
  const tone = () => shade(rand() < 0.5 ? a : b, (rand() - 0.5) * 0.05);
  const w = LANE_W;
  const l = SLICE_LEN;
  // the slab underneath shows through every seam
  parts.box(w, 0.4, l, shade(sideWall, -0.06), x, SLAB_TOP - 0.2, z);

  switch (deckStyle) {
    case 'wood':
    case 'lacquer':
      planks(parts, saga, x, z);
      break;
    case 'sandstone':
    case 'colosseum': {
      const split = parity ? 0.34 : -0.34;
      parts.round(w - 0.07, 0.15, l / 2 + split - 0.07, 0.035, tone(), x, -0.075, z + l / 4 - split / 2);
      parts.round(w - 0.07, 0.15, l / 2 - split - 0.07, 0.035, tone(), x, -0.075, z - l / 4 - split / 2);
      // a mosaic diamond now and then
      if (rand() < 0.16) parts.box(0.5, 0.012, 0.5, accent, x, 0.002, z + l / 4 - split / 2, [0, Math.PI / 4, 0]);
      break;
    }
    case 'cloud':
      parts.round(w - 0.07, 0.24, l - 0.07, 0.11, parity ? a : b, x, -0.12, z);
      if (rand() < 0.14) parts.torus(0.42, 0.03, railColor, x, 0.004, z, [Math.PI / 2, 0, 0]);
      break;
    case 'ice':
      parts.round(w - 0.06, 0.16, l - 0.06, 0.05, tone(), x, -0.08, z);
      parts.box(0.05, 0.01, l * 0.42, '#ffffff', x + (rand() - 0.5), 0.002, z + (rand() - 0.5), [0, 0.55, 0]);
      parts.box(0.05, 0.01, l * 0.18, '#ffffff', x + (rand() - 0.5), 0.002, z + (rand() - 0.5) * 2, [0, 0.55, 0]);
      break;
    case 'coral':
      for (let j = 0; j < 3; j++) {
        parts.round(w - 0.08, 0.15, l / 3 - 0.08, 0.06, shade((j + parity) % 2 ? a : b, (rand() - 0.5) * 0.04), x, -0.075, z - l / 3 + (j * l) / 3);
      }
      if (rand() < 0.2) parts.ball(0.07, '#ffffff', x + (rand() - 0.5) * 1.6, 0, z + (rand() - 0.5) * 3, [1, 0.3, 1], 8);
      break;
    case 'holo':
      parts.round(w - 0.06, 0.15, l - 0.06, 0.05, parity ? a : b, x, -0.075, z);
      parts.box(w - 0.5, 0.01, 0.05, railColor, x, 0.002, z + 1.45);
      parts.box(0.05, 0.01, 0.9, shade(b, -0.12), x - 0.75, 0.002, z - 0.7);
      break;
    default: {
      // canal cobbles and gothic flagstones
      const shift = parity ? 0.22 : -0.22;
      for (let i = 0; i < 2; i++) {
        const off = i ? shift : -shift;
        for (let j = 0; j < 2; j++) {
          parts.round(w / 2 - 0.07, 0.15, l / 2 - 0.07 + (j ? -off : off), 0.04, tone(), x - w / 4 + (i * w) / 2, -0.075, z + (j ? -l / 4 - off / 2 : l / 4 - off / 2));
        }
      }
      if (deckStyle === 'gothic' && rand() < 0.14) parts.torus(0.34, 0.025, railColor, x, 0.006, z, [Math.PI / 2, 0, 0]);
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
  const crack = shade(base, -0.3);
  parts.box(0.06, 0.02, 1.9, crack, 0, 0.0, 0.2, [0, 0.35, 0]);
  parts.box(1.5, 0.02, 0.06, crack, -0.2, 0.0, -0.3, [0, -0.3, 0]);
  parts.box(0.05, 0.02, 0.8, crack, 0.55, 0.0, -1.1, [0, -0.6, 0]);
  return parts.build(0.035, { receive: true });
}

function hull(parts: Parts, saga: SagaConfig, z0: number, length: number): void {
  const { sideWall, railColor } = saga.palette;
  const mid = z0 - length / 2;
  for (const s of [-1, 1]) {
    parts.round(0.66, 0.66, length + 0.02, 0.12, sideWall, s * (HALF + 0.35), -0.3, mid);
    parts.box(0.7, 0.07, length + 0.02, shade(sideWall, 0.14), s * (HALF + 0.35), 0.05, mid);
    parts.box(0.7, 0.14, length + 0.02, railColor, s * (HALF + 0.35), -0.48, mid);
    for (let d = 9; d < length; d += 18) {
      const x = s * (HALF - 0.5);
      parts.cyl(0.56, 0.7, -SEA_LEVEL + 1.2, shade(sideWall, -0.04), x, (SEA_LEVEL - 1.6) / 2, z0 - d, 10);
      parts.cyl(0.72, 0.72, 0.22, shade(sideWall, 0.16), x, -1.1, z0 - d, 10);
      parts.cyl(0.74, 0.78, 0.5, shade(sideWall, -0.14), x, SEA_LEVEL + 0.45, z0 - d, 10);
    }
  }
  for (let d = 9; d < length; d += 18) {
    parts.box(TRACK_WIDTH - 1, 0.34, 0.5, shade(sideWall, -0.1), 0, -0.82, z0 - d);
    for (const s of [-1, 1]) parts.box(0.3, 0.3, 3.4, shade(sideWall, -0.1), s * (HALF - 1.4), -1.5, z0 - d, [0, s * 0.9, 0]);
  }
}

const POST_X = HALF + 0.44;
const POST_EVERY = 4.5;

/** A rope (or beam) sagging between two points. */
function rope(parts: Parts, from: THREE.Vector3, to: THREE.Vector3, sag: number, radius: number, color: string | number): void {
  const mid = from.clone().add(to).multiplyScalar(0.5);
  mid.y -= sag * 2;
  const geo = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 8, radius, 5);
  parts.add(geo, color);
  geo.dispose();
}

/** Rope railing: stout posts with two swags between them. */
function railing(parts: Parts, lamps: Parts, saga: SagaConfig, z0: number, length: number): void {
  const { sideWall, railColor, accent, deckStyle } = saga.palette;
  const post = shade(sideWall, 0.12);
  const beam = deckStyle === 'holo';
  for (const s of [-1, 1]) {
    const x = s * POST_X;
    for (let d = POST_EVERY / 2; d < length; d += POST_EVERY) {
      const z = z0 - d;
      parts.cyl(0.11, 0.14, 1.06, post, x, 0.5, z, 8);
      parts.cyl(0.15, 0.15, 0.08, railColor, x, 0.94, z, 8);
      parts.ball(0.13, accent, x, 1.1, z, [1, 0.85, 1], 10);
      const next = new THREE.Vector3(x, 0.92, z - POST_EVERY);
      // the swag towards the next post may belong to the next chunk's first post
      for (const [y, sag] of [
        [0.92, 0.16],
        [0.52, 0.11],
      ]) {
        if (beam) {
          lamps.box(0.05, 0.05, POST_EVERY, railColor, x, y, z - POST_EVERY / 2);
        } else {
          rope(parts, new THREE.Vector3(x, y, z), next.clone().setY(y), sag, 0.045, railColor);
        }
      }
    }
    for (const d of [POST_EVERY / 2, POST_EVERY * 4.5]) {
      if (d >= length) continue;
      const z = z0 - d;
      parts.cyl(0.04, 0.04, 0.5, shade(sideWall, -0.1), x, 1.36, z, 6);
      parts.cone(0.24, 0.18, accent, x, 1.86, z, 8);
      lamps.ball(0.15, '#ffe2a0', x, 1.66, z, [1, 1.15, 1], 8);
    }
  }
}

/** Saga-flavoured dressing on little ledges beyond the rails. */
function dressing(parts: Parts, lamps: Parts, saga: SagaConfig, chunk: Chunk, rand: () => number): void {
  const { railColor, accent, sideWall, deckPrimary } = saga.palette;
  const out = HALF + 1.25;
  for (const s of [-1, 1]) {
    if (rand() < 0.3) continue;
    const z = chunk.z0 - 6 - rand() * 24;
    switch (saga.sagaId) {
      case 1: // barrels and crates
        parts.box(1.3, 0.16, 2.3, shade(deckPrimary, -0.12), s * out, -0.34, z);
        parts.cyl(0.34, 0.34, 0.8, '#9a5f2e', s * out, 0.14, z - 0.45, 12).cyl(0.38, 0.38, 0.3, '#9a5f2e', s * out, 0.14, z - 0.45, 12);
        parts.torus(0.36, 0.03, '#3f2a14', s * out, 0.38, z - 0.45, [Math.PI / 2, 0, 0]);
        parts.torus(0.36, 0.03, '#3f2a14', s * out, -0.1, z - 0.45, [Math.PI / 2, 0, 0]);
        parts.box(0.62, 0.62, 0.62, '#b9793d', s * out, 0.05, z + 0.55, [0, rand(), 0]);
        break;
      case 2: // obelisks and pots
        parts.box(0.6, 2.4, 0.6, deckPrimary, s * (out + 0.2), 0.5, z);
        parts.cone(0.44, 0.55, '#f5c542', s * (out + 0.2), 1.97, z, 4, [0, Math.PI / 4, 0]);
        parts.ball(0.36, '#c2643a', s * out, -0.1, z + 1.2, [1, 1.2, 1], 10).cyl(0.16, 0.2, 0.2, '#c2643a', s * out, 0.34, z + 1.2, 10);
        break;
      case 3: // little clouds with gold finials
        for (let i = 0; i < 3; i++) parts.ball(0.6 + rand() * 0.5, '#ffffff', s * (out + rand()), -0.8, z + i * 1.1, [1.2, 0.7, 1], 10);
        parts.cyl(0.1, 0.14, 1.6, '#f5c542', s * out, -0.1, z + 1.1, 8).ball(0.2, '#f5c542', s * out, 0.8, z + 1.1, undefined, 10);
        break;
      case 4: // mooring posts and lifebuoys
        parts.cyl(0.24, 0.3, 1.5, '#6b4a34', s * out, -0.3, z, 10);
        parts.ball(0.26, '#f8fafc', s * out, 0.5, z, [1, 0.6, 1], 10);
        parts.torus(0.34, 0.1, '#ef4444', s * (out - 0.2), 0.1, z + 0.9, [0, Math.PI / 2, 0]);
        break;
      case 5: // drifting bubbles
        for (let i = 0; i < 4; i++) lamps.ball(0.1 + rand() * 0.2, '#cbb8ff', s * (out + rand() * 1.6), 0.4 + rand() * 3, z + rand() * 5 - 2.5, undefined, 8);
        break;
      case 6: // iron posts and ice shards
        parts.box(0.34, 2, 0.34, '#3d4b63', s * out, 0.3, z);
        parts.cone(0.42, 1.6, '#e0f2fe', s * (out + 0.5), -0.1, z + 0.9, 5);
        parts.cone(0.28, 1.0, '#bae6fd', s * (out + 0.2), -0.3, z + 1.5, 5);
        break;
      case 7: // reactor pipes
        parts.cyl(0.28, 0.28, 4.4, '#2e4a5e', s * out, -0.25, z, 12, [Math.PI / 2, 0, 0]);
        for (const dz of [-1.4, 1.4]) parts.torus(0.32, 0.07, railColor, s * out, -0.25, z + dz);
        lamps.ball(0.18, '#c084fc', s * out, 0.2, z, undefined, 8);
        break;
      case 8: // columns
        parts.cyl(0.28, 0.34, 2.5, '#fff3e2', s * out, 0.4, z, 12);
        parts.box(0.8, 0.22, 0.8, '#f2d3a6', s * out, 1.75, z);
        parts.box(0.8, 0.22, 0.8, '#f2d3a6', s * out, -0.8, z);
        parts.ball(0.26, accent, s * out, 2.08, z, undefined, 10);
        break;
      case 9: // bamboo
        for (let i = 0; i < 3; i++) {
          const bx = s * (out + 0.3 + rand() * 0.6);
          const bz = z + i * 0.6 - 0.6;
          const h = 2.4 + rand() * 1.8;
          parts.cyl(0.08, 0.1, h, '#65a30d', bx, h / 2 - 1, bz, 7);
          for (let k = 1; k < 4; k++) parts.torus(0.1, 0.022, '#3f6212', bx, (h * k) / 4 - 1, bz, [Math.PI / 2, 0, 0]);
          parts.ball(0.3, '#84cc16', bx, h - 1.05, bz, [1.4, 0.3, 1.4], 8);
        }
        break;
      default: // light pylons
        parts.cyl(0.14, 0.26, 2.8, '#f1f5f9', s * out, 0.4, z, 10);
        lamps.torus(0.34, 0.055, '#67e8f9', s * out, 2.05, z, [Math.PI / 2, 0, 0]);
    }
    void railColor;
    void sideWall;
  }
}

/** A string of pennants between two tall poles. */
function bunting(parts: Parts, lamps: Parts, saga: SagaConfig, z: number): void {
  const { sideWall, accent, pursuerColor, railColor } = saga.palette;
  const top = 8.4;
  const span = HALF + 0.9;
  const post = saga.sagaId === 9 ? '#c1262f' : shade(sideWall, 0.1);
  for (const s of [-1, 1]) {
    parts.cyl(0.13, 0.19, top + 0.6, post, s * span, (top + 0.6) / 2 - 0.2, z, 9);
    parts.ball(0.24, railColor, s * span, top + 0.5, z, undefined, 10);
  }
  const sag = 1.5;
  const height = (x: number) => top - sag * (1 - (x / span) * (x / span));
  rope(parts, new THREE.Vector3(-span, top, z), new THREE.Vector3(span, top, z), sag, 0.04, '#3f2a20');
  const colors = [accent, '#ffffff', pursuerColor, '#ffd23f'];
  for (let i = 0; i < 17; i++) {
    const x = -span + ((i + 0.5) * span * 2) / 17;
    const y = height(x);
    if (saga.sagaId === 9 || saga.sagaId === 5) {
      lamps.ball(0.2, i % 2 ? '#ffb35c' : '#ff6b7a', x, y - 0.3, z, [1, 1.3, 1], 10);
    } else {
      const flag = new THREE.ConeGeometry(0.3, 0.62, 3);
      parts.add(flag, colors[i % colors.length], { p: [x, y - 0.36, z], r: [Math.PI, 0, 0], s: [1, 1, 0.12] });
      flag.dispose();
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
            deck.box(LANE_W, 0.4, SLICE_LEN, shade(saga.palette.sideWall, -0.06), x, SLAB_TOP - 0.2, z);
            const plane = new THREE.PlaneGeometry(LANE_W - 0.04, SLICE_LEN - 0.02);
            plane.rotateX(-Math.PI / 2);
            plane.translate(x, t === Tile.LAVA || t === Tile.QUICKSAND ? -0.07 : 0.004, z);
            (surfaces.get(surface) ?? surfaces.set(surface, []).get(surface)!).push(plane);
            if (t === Tile.ICE || t === Tile.SEA_PRISM || t === Tile.BOOST) {
              deck.box(LANE_W - 0.02, 0.12, SLICE_LEN - 0.02, t === Tile.BOOST ? 0x0b3a63 : 0x5b8fb5, x, -0.07, z);
            } else {
              // sunken basin with a stone lip
              for (const s of [-1, 1]) structure.box(0.12, 0.18, SLICE_LEN, 0x5a3d2b, x + s * (LANE_W / 2 - 0.06), -0.05, z);
            }
          } else {
            deckTile(deck, saga, x, z, (r + l) & 1, rand);
          }
        }

        // where the deck breaks off ahead of the runner, paint a take-off stripe
        if (tileAt(r + 1, l) === Tile.GAP) {
          const edge = z - SLICE_LEN / 2;
          structure.box(LANE_W - 0.02, 0.1, 0.3, '#ffd23f', x, -0.035, edge + 0.15);
          for (let i = 0; i < 4; i++) structure.box(0.2, 0.012, 0.3, '#2b1d16', x - 0.85 + i * 0.57, 0.018, edge + 0.15, [0, 0.6, 0]);
        }
        // splintered ends on the other broken sides
        if (tileAt(r - 1, l) === Tile.GAP) structure.box(LANE_W - 0.04, 0.2, 0.14, shade(saga.palette.sideWall, -0.1), x, -0.12, z + SLICE_LEN / 2 - 0.07);
        for (const side of [-1, 1]) {
          if (l + side < 0 || l + side >= LANES || tileAt(r, l + side) !== Tile.GAP) continue;
          structure.box(0.12, 0.2, SLICE_LEN - 0.04, shade(saga.palette.sideWall, -0.1), x + side * (LANE_W / 2 - 0.06), -0.12, z);
          for (let i = 0; i < 3; i++) {
            structure.cone(0.1, 0.3 + rand() * 0.3, shade(saga.palette.sideWall, 0.05), x + side * (LANE_W / 2 + 0.1), -0.28, z - 1.2 + i * 1.2, 4, [0, 0, (-side * Math.PI) / 2]);
          }
        }
      }
    }

    hull(structure, saga, z0, CHUNK_LEN);
    railing(structure, lamps, saga, z0, CHUNK_LEN);
    dressing(structure, lamps, saga, chunk, rand);
    // overhead decoration is hidden by the top-down cameras
    if (chunk.index % 3 === 1) bunting(overhead, lamps, saga, z0 - CHUNK_LEN / 2);

    this.group.add(deck.build(0, { cast: false, receive: true }), structure.build(0.028, { receive: true }));
    this.overhead = overhead.build(0.025, { cast: false });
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

/** The quay behind the start line and the pier with its sign at the finish. */
export function buildDock(saga: SagaConfig, z: number, kind: 'start' | 'finish'): THREE.Group {
  const rand = scatter(saga.sagaId * 31 + (kind === 'start' ? 1 : 2));
  const deck = new Parts();
  const structure = new Parts();
  // the sign and pennants spanning the deck can be hidden when a camera would look through them
  const gate = new Parts();
  const lamps = new Parts();
  const length = kind === 'start' ? 18 : 28.8;
  const z0 = kind === 'start' ? z + length : z;
  const rows = Math.round(length / SLICE_LEN);
  for (let r = 0; r < rows; r++) {
    for (let l = 0; l < LANES; l++) deckTile(deck, saga, laneCenterX(l), z0 - (r + 0.5) * SLICE_LEN, (r + l) & 1, rand);
  }
  hull(structure, saga, z0, length);
  railing(structure, lamps, saga, z0, length);

  const { sideWall, railColor, accent, pursuerColor } = saga.palette;
  const arch = kind === 'start' ? z + 0.2 : z - 3;
  const post = HALF + 0.75;
  for (const s of [-1, 1]) {
    // tall enough that the chase camera looks under the sign rather than into it
    gate.cyl(0.34, 0.46, 9.6, shade(sideWall, 0.06), s * post, 4.5, arch, 12);
    gate.torus(0.44, 0.07, railColor, s * post, 1.2, arch, [Math.PI / 2, 0, 0]);
    gate.torus(0.4, 0.07, railColor, s * post, 7.4, arch, [Math.PI / 2, 0, 0]);
    gate.ball(0.46, accent, s * post, 9.5, arch, undefined, 12);
    gate.cyl(0.06, 0.06, 1.8, '#5b3a1e', s * post, 10.6, arch, 6);
    const flag = new THREE.ConeGeometry(0.45, 1.4, 3);
    gate.add(flag, pursuerColor, { p: [s * post + 0.72, 11.1, arch], r: [0, 0, -Math.PI / 2], s: [1, 1, 0.1] });
    flag.dispose();
  }
  gate.round(TRACK_WIDTH + 1.6, 0.3, 0.34, 0.1, shade(sideWall, 0.1), 0, 9.05, arch);

  if (kind === 'start') {
    for (let i = 0; i < 6; i++) {
      const s = i % 2 ? -1 : 1;
      const zz = z + 4 + Math.floor(i / 2) * 4.4;
      structure.cyl(0.4, 0.4, 0.95, '#9a5f2e', s * (HALF - 0.9), 0.48, zz, 12).cyl(0.45, 0.45, 0.34, '#9a5f2e', s * (HALF - 0.9), 0.48, zz, 12);
      structure.torus(0.43, 0.035, '#3f2a14', s * (HALF - 0.9), 0.74, zz, [Math.PI / 2, 0, 0]);
      structure.torus(0.43, 0.035, '#3f2a14', s * (HALF - 0.9), 0.22, zz, [Math.PI / 2, 0, 0]);
      structure.box(0.76, 0.76, 0.76, '#b9793d', s * (HALF - 1.95), 0.38, zz + 1, [0, rand() * 2, 0]);
    }
  }

  const group = new THREE.Group();
  const beam = gate.build(0.03, { receive: true });
  beam.name = 'gate';

  // the painted sign hanging from the beam, readable from the run side
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 1.8),
    new THREE.MeshToonMaterial({ map: signTexture(kind === 'start' ? 'SET SAIL!' : 'SAFE HARBOUR', pursuerColor, accent), gradientMap: GRADIENT, side: THREE.DoubleSide })
  );
  sign.position.set(0, 7.85, arch + 0.02);
  for (const s of [-1, 1]) {
    const chain = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.4, 0.06), new THREE.MeshToonMaterial({ color: 0x3f2a20, gradientMap: GRADIENT }));
    chain.position.set(s * 3.2, 8.82, arch);
    beam.add(chain);
  }
  beam.add(sign);

  group.add(deck.build(0, { cast: false, receive: true }), structure.build(0.03, { receive: true }), beam);
  if (!lamps.empty) group.add(new THREE.Mesh(lamps.geometry(false), LAMP));
  return group;
}

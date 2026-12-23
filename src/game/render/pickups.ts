/** Collectibles and launchers. Game logic owns their state; these views only draw it. */
import * as THREE from 'three';
import type { DevilFruitType, LevelObject } from '../sim/types';
import { surfaceMaterial } from './surfaces';
import { GRADIENT, Parts, disposeTree, outlineMaterial, shared } from './toon';

export interface PickupState {
  obj: LevelObject;
  x: number;
  y: number;
  z: number;
  collected: boolean;
}

export const FRUIT_COLORS: Record<DevilFruitType, number> = {
  RUBBER: 0xef4444,
  FLAME: 0xfb7b12,
  ICE: 0x67e8f9,
  LIGHT: 0xfde047,
};

const GOLD = shared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT, emissive: 0x7a4b00, emissiveIntensity: 0.9 }));

let coinGeometry: THREE.BufferGeometry | null = null;

function coin(): THREE.BufferGeometry {
  if (coinGeometry) return coinGeometry;
  const p = new Parts();
  p.cyl(0.36, 0.36, 0.09, '#ffc61a', 0, 0, 0, 16, [Math.PI / 2, 0, 0]);
  p.torus(0.27, 0.035, '#fff1a6', 0, 0, 0.05);
  p.torus(0.27, 0.035, '#fff1a6', 0, 0, -0.05);
  for (const z of [0.06, -0.06]) {
    p.box(0.07, 0.34, 0.02, '#a86800', 0, 0, z);
    p.box(0.2, 0.06, 0.02, '#a86800', 0.02, 0.07, z);
    p.box(0.2, 0.06, 0.02, '#a86800', 0.02, -0.07, z);
  }
  coinGeometry = p.geometry(true);
  return coinGeometry;
}

const additive = (color: number, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });

function chest(fruit: DevilFruitType): THREE.Group {
  const color = FRUIT_COLORS[fruit];
  const box = new Parts();
  box.round(1.15, 0.62, 0.8, 0.07, '#7c4a1e', 0, -0.45, 0);
  box.add(new THREE.CylinderGeometry(0.4, 0.4, 1.15, 12, 1, false, 0, Math.PI), '#93591f', { p: [0, -0.16, 0], r: [0, 0, Math.PI / 2], s: [0.7, 1, 1] });
  for (const x of [-0.4, 0.4]) box.box(0.12, 0.66, 0.86, '#f5c542', x, -0.45, 0);
  box.box(0.2, 0.22, 0.05, '#f5c542', 0, -0.34, 0.43);
  // the fruit's power, sealed in a cut crystal with a brass collar
  const f = new Parts();
  f.cone(0.27, 0.34, color, 0, 0.17, 0, 6).cone(0.27, 0.24, color, 0, -0.12, 0, 6, [Math.PI, 0, 0]);
  f.torus(0.28, 0.028, '#f5c542', 0, 0, 0, [Math.PI / 2, 0, 0]);
  const group = new THREE.Group();
  const fruitGroup = f.build(0.035);
  fruitGroup.name = 'float';
  fruitGroup.position.y = 0.45;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.62, 16, 12), additive(color, 0.22));
  halo.position.y = 0.45;
  group.add(box.build(0.035), fruitGroup, halo);
  return group;
}

/** A chart shard: a splinter of sea-glass with a glowing star rose, hovering over its marker. */
function chartShard(): THREE.Group {
  const glass = new Parts();
  glass.cone(0.55, 0.95, '#0f766e', 0, 0.46, 0, 5).cone(0.55, 0.6, '#115e59', 0, -0.31, 0, 5, [Math.PI, 0, 0]);
  const rose = new Parts();
  for (const z of [0.6, -0.6]) {
    rose.torus(0.24, 0.025, '#ffffff', 0, 0, z);
    for (let i = 0; i < 4; i++) rose.cone(0.055, i % 2 ? 0.3 : 0.46, '#ffffff', Math.sin((i * Math.PI) / 2) * 0.17, Math.cos((i * Math.PI) / 2) * 0.17, z, 4, [0, 0, (-i * Math.PI) / 2]);
  }
  const lines = new THREE.Mesh(rose.geometry(false), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffd27a).multiplyScalar(2) }));
  const group = new THREE.Group();
  const halo = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.3, 36), additive(0x2dd4bf, 0.6));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.95;
  group.add(glass.build(0.05), lines, halo);
  return group;
}

/** A harbour bell on a post, with a lantern and a signal flag. */
function checkpoint(): THREE.Group {
  const p = new Parts();
  p.cyl(0.5, 0.62, 0.35, '#8d8f99', 0, -0.72, 0, 10);
  p.cyl(0.1, 0.14, 2.3, '#7c4a1e', 0, 0.35, 0, 8);
  p.box(0.95, 0.12, 0.14, '#7c4a1e', 0.4, 1.15, 0);
  p.cyl(0.07, 0.07, 0.14, '#4a2c12', 0.72, 1.04, 0, 6);
  p.cyl(0.17, 0.33, 0.42, '#f5c542', 0.72, 0.76, 0, 12).ball(0.17, '#f5c542', 0.72, 0.96, 0, [1, 0.8, 1], 10);
  p.torus(0.33, 0.04, '#d69e1c', 0.72, 0.56, 0, [Math.PI / 2, 0, 0]).ball(0.08, '#4a2c12', 0.72, 0.5, 0, undefined, 8);
  p.box(0.3, 0.3, 0.3, '#fde68a', 0, 1.67, 0).cone(0.27, 0.2, '#1f2937', 0, 1.92, 0, 4, [0, Math.PI / 4, 0]);
  p.box(0.75, 0.45, 0.04, '#22c55e', -0.47, 0.82, 0);
  return p.build(0.035);
}

function windRing(): THREE.Group {
  const group = new THREE.Group();
  const p = new Parts();
  p.torus(1.5, 0.14, '#e0f2fe', 0, 0, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    p.box(0.55, 0.16, 0.12, '#38bdf8', Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0, [0, 0, a + 1.2]);
  }
  const spin = p.build(0.035);
  spin.name = 'spin';
  const veil = new THREE.Mesh(new THREE.CircleGeometry(1.38, 32), additive(0x7dd3fc, 0.2));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.72, 0.07, 8, 40), additive(0x38bdf8, 0.8));
  group.add(spin, veil, rim);
  return group;
}

function cannon(): THREE.Group {
  const p = new Parts();
  p.cyl(0.42, 0.6, 1.9, '#334155', 0, 0.55, -0.2, 14, [-Math.PI / 3, 0, 0]);
  p.torus(0.45, 0.1, '#f59e0b', 0, 1.02, -1.02, [Math.PI / 2 - Math.PI / 3, 0, 0]);
  p.ball(0.62, '#1f2937', 0, 0.18, 0.55, undefined, 12);
  for (const s of [-1, 1]) {
    p.cyl(0.55, 0.55, 0.18, '#7c4a1e', s * 0.78, 0.1, 0.15, 14, [0, 0, Math.PI / 2]);
    p.cyl(0.16, 0.16, 0.22, '#f59e0b', s * 0.8, 0.1, 0.15, 8, [0, 0, Math.PI / 2]);
  }
  p.box(1.3, 0.22, 1.5, '#5b3a1e', 0, -0.2, 0.2);
  const group = p.build(0.04);
  const pad = new THREE.Mesh(new THREE.RingGeometry(1.15, 1.45, 28), additive(0xff8c1a, 0.7));
  pad.rotation.x = -Math.PI / 2;
  pad.position.y = -0.46;
  group.add(pad);
  return group;
}

function chevronPad(): THREE.Group {
  const group = new THREE.Group();
  const plane = new THREE.PlaneGeometry(2.2, 3.4);
  plane.rotateX(-Math.PI / 2);
  const mesh = new THREE.Mesh(plane, surfaceMaterial('boost'));
  mesh.position.y = 0.01;
  group.add(mesh);
  return group;
}

export class PickupView {
  readonly group = new THREE.Group();
  private readonly berries: PickupState[];
  private readonly coins: THREE.InstancedMesh | null = null;
  private readonly inks: THREE.InstancedMesh | null = null;
  private readonly others: { state: PickupState; node: THREE.Group }[] = [];
  private readonly dummy = new THREE.Object3D();

  constructor(states: PickupState[]) {
    this.berries = states.filter((s) => s.obj.kind === 'BERRY');
    if (this.berries.length) {
      this.coins = new THREE.InstancedMesh(coin(), GOLD, this.berries.length);
      this.inks = new THREE.InstancedMesh(coin(), outlineMaterial(0.04), this.berries.length);
      this.inks.instanceMatrix = this.coins.instanceMatrix;
      this.coins.frustumCulled = this.inks.frustumCulled = false;
      this.coins.castShadow = false;
      this.group.add(this.coins, this.inks);
    }
    for (const state of states) {
      const { kind, fruit } = state.obj;
      let node: THREE.Group | null = null;
      if (kind === 'DEVIL_FRUIT_CHEST') node = chest(fruit ?? 'RUBBER');
      else if (kind === 'PONEGLYPH') node = chartShard();
      else if (kind === 'CHECKPOINT') node = checkpoint();
      else if (kind === 'WIND_RING') node = windRing();
      else if (kind === 'CANNON_LAUNCHER') node = cannon();
      else if (kind === 'SPEED_CHEVRON') node = chevronPad();
      if (!node) continue;
      node.position.set(state.x, state.y, state.z);
      this.group.add(node);
      this.others.push({ state, node });
    }
  }

  update(t: number): void {
    if (this.coins) {
      for (let i = 0; i < this.berries.length; i++) {
        const b = this.berries[i];
        this.dummy.position.set(b.x, b.y + Math.sin(t * 3.4 + i * 0.7) * 0.07, b.z);
        this.dummy.rotation.set(0, t * 3.2 + i * 0.45, 0);
        this.dummy.scale.setScalar(b.collected ? 0 : 1);
        this.dummy.updateMatrix();
        this.coins.setMatrixAt(i, this.dummy.matrix);
      }
      this.coins.instanceMatrix.needsUpdate = true;
    }
    for (const { state, node } of this.others) {
      const kind = state.obj.kind;
      const stays = kind === 'CHECKPOINT' || kind === 'CANNON_LAUNCHER' || kind === 'SPEED_CHEVRON' || kind === 'WIND_RING';
      node.visible = stays || !state.collected;
      if (!node.visible) continue;
      if (kind === 'DEVIL_FRUIT_CHEST') {
        const f = node.getObjectByName('float');
        if (f) {
          f.position.y = 0.45 + Math.sin(t * 2.6) * 0.12;
          f.rotation.y = t * 1.6;
        }
      } else if (kind === 'PONEGLYPH') {
        node.rotation.y = t * 0.8;
        node.position.y = state.y + Math.sin(t * 1.8) * 0.14;
      } else if (kind === 'WIND_RING') {
        const spin = node.getObjectByName('spin');
        if (spin) spin.rotation.z = t * 2.2;
      } else if (kind === 'CHECKPOINT') {
        node.position.x = state.x - 5.6;
        node.rotation.y = state.collected ? Math.sin(t * 5) * 0.2 : 0;
      }
    }
  }

  dispose(): void {
    if (this.coins) {
      // the coin geometry is shared between chunks
      this.group.remove(this.coins, this.inks!);
      this.coins.dispose();
    }
    disposeTree(this.group);
  }
}

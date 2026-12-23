/**
 * The ten things that chase you, one per saga. Each is a wide, animated mass whose materials can
 * fade so it never hides the runner when a camera ends up behind it.
 */
import * as THREE from 'three';
import type { SagaConfig } from '../types';
import { GRADIENT, Parts, disposeTree, scatter, shade } from './toon';

export interface Pursuer {
  readonly group: THREE.Group;
  update(t: number): void;
  setOpacity(value: number): void;
  dispose(): void;
}

class Kit {
  readonly group = new THREE.Group();
  readonly materials: { m: THREE.Material & { opacity: number }; base: number }[] = [];
  private readonly ticks: ((t: number) => void)[] = [];
  private readonly painted = this.own(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT, transparent: true }));
  private readonly ink = this.own(new THREE.MeshBasicMaterial({ color: 0x1b1024, side: THREE.BackSide, transparent: true }));

  constructor() {
    this.ink.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute vec3 outlineNormal;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed += outlineNormal * 0.11;'
      );
    };
  }

  own<T extends THREE.Material>(m: T): T {
    this.materials.push({ m: m as T & { opacity: number }, base: m.opacity });
    return m;
  }

  glow(color: THREE.ColorRepresentation, opacity: number, boost = 1.6): THREE.MeshBasicMaterial {
    const m = new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    m.color.set(color).multiplyScalar(boost);
    return this.own(m);
  }

  solid(parts: Parts, outline = 0.12): THREE.Group {
    const g = new THREE.Group();
    const geo = parts.geometry(outline > 0);
    g.add(new THREE.Mesh(geo, this.painted));
    if (outline > 0) g.add(new THREE.Mesh(geo, this.ink));
    return g;
  }

  tick(fn: (t: number) => void): void {
    this.ticks.push(fn);
  }

  finish(): Pursuer {
    const { group, materials, ticks } = this;
    return {
      group,
      update: (t) => {
        for (const f of ticks) f(t);
      },
      setOpacity: (value) => {
        for (const { m, base } of materials) m.opacity = base * value;
      },
      dispose: () => {
        disposeTree(group);
        for (const { m } of materials) m.dispose();
      },
    };
  }
}

/** A wall of lumpy balls that rolls and breathes (waves, clouds, gas, magma). */
function billow(kit: Kit, colors: string[], opts: { count: number; size: number; y: number; spread: number; rows: number; seed: number; roll: number }): void {
  const rand = scatter(opts.seed);
  for (let row = 0; row < opts.rows; row++) {
    const parts = new Parts();
    for (let i = 0; i < opts.count; i++) {
      const x = -opts.spread / 2 + (i + rand() * 0.7) * (opts.spread / opts.count);
      const r = opts.size * (0.7 + rand() * 0.6);
      parts.ball(r, colors[(i + row) % colors.length], x, opts.y + row * opts.size * 1.15 + rand() * 0.6, -row * 0.5 + rand(), undefined, 12);
    }
    const mesh = kit.solid(parts, 0.14);
    kit.group.add(mesh);
    kit.tick((t) => {
      mesh.position.x = Math.sin(t * opts.roll + row * 2) * 0.8;
      mesh.position.y = Math.sin(t * (opts.roll * 1.7) + row) * 0.45;
    });
  }
}

function eyes(kit: Kit, color: string, y: number, gap: number, size = 0.9): void {
  const material = kit.glow(color, 1, 2.6);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(size, 14, 10), material);
    eye.position.set(s * gap, y, -2.6);
    eye.scale.set(1.3, 0.55, 0.4);
    eye.rotation.z = s * 0.35;
    kit.group.add(eye);
  }
}

function phalanx(kit: Kit, saga: SagaConfig): void {
  const rows: THREE.Group[] = [];
  for (let row = 0; row < 2; row++) {
    const p = new Parts();
    for (let i = 0; i < 9; i++) {
      const x = -9.6 + i * 2.4 + row * 1.2;
      p.round(1.3, 1.5, 0.8, 0.2, saga.palette.pursuerColor, x, 1.3, row * 1.6);
      p.round(1.36, 0.3, 0.86, 0.1, '#ffffff', x, 1.6, row * 1.6);
      p.ball(0.55, '#f1c6a0', x, 2.55, row * 1.6, undefined, 10);
      p.cyl(0.62, 0.62, 0.34, '#ffffff', x, 2.98, row * 1.6, 12);
      p.box(1.1, 0.12, 0.7, '#1e3a8a', x, 2.83, row * 1.6 - 0.2);
      for (const s of [-1, 1]) p.round(0.4, 0.9, 0.5, 0.12, '#1f2540', x + s * 0.33, 0.2, row * 1.6);
      if (row === 0) {
        p.round(1.7, 2.3, 0.22, 0.12, '#94a3b8', x, 1.35, -0.7);
        p.torus(0.45, 0.1, saga.palette.pursuerEmissive, x, 1.5, -0.84);
      } else {
        p.cyl(0.07, 0.07, 4.2, '#5b3a1e', x + 0.8, 2.4, 1.6, 6);
        p.cone(0.18, 0.6, '#e2e8f0', x + 0.8, 4.8, 1.6, 4);
      }
    }
    const g = kit.solid(p, 0.08);
    rows.push(g);
    kit.group.add(g);
  }
  const banner = new Parts().box(9, 3, 0.2, '#ffffff', 0, 6.4, 2.4).box(9.4, 0.4, 0.3, '#1e3a8a', 0, 8, 2.4);
  // an anchor: ring, shank, stock and two upturned arms
  banner.torus(0.24, 0.09, '#1e3a8a', 0, 7.36, 2.25).box(0.22, 1.7, 0.1, '#1e3a8a', 0, 6.3, 2.25).box(1.1, 0.2, 0.1, '#1e3a8a', 0, 6.86, 2.25);
  banner.torus(0.72, 0.11, '#1e3a8a', 0, 6.2, 2.25, [0, 0, Math.PI], Math.PI);
  for (const s of [-1, 1]) banner.cone(0.2, 0.42, '#1e3a8a', s * 0.72, 6.34, 2.25, 4);
  for (const s of [-1, 1]) banner.cyl(0.18, 0.18, 8, '#5b3a1e', s * 4.6, 4, 2.4, 8);
  kit.group.add(kit.solid(banner));
  kit.tick((t) => {
    rows[0].position.y = Math.abs(Math.sin(t * 9)) * 0.35;
    rows[1].position.y = Math.abs(Math.cos(t * 9)) * 0.35;
  });
}

function sandStorm(kit: Kit, saga: SagaConfig): void {
  // a twister of rounded dust clumps, ring stacked on ring and widening upwards
  const rand = scatter(19);
  const tones = [saga.palette.pursuerColor, '#e8b76a', '#f6d89a'];
  const rings: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const radius = 1.3 + i * 0.82;
    const count = 7 + i * 2;
    const p = new Parts();
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2 + rand() * 0.3;
      const size = 0.62 + i * 0.05 + rand() * 0.42;
      p.ball(size, tones[(k + i) % 3], Math.cos(a) * radius, rand() * 0.3, Math.sin(a) * radius * 0.5, [1.3, 0.66, 1], 10);
    }
    // planks and rocks caught in the wind
    if (i % 3 === 2) {
      p.box(1.7, 0.22, 0.42, '#8a5a2b', radius + 1.1, 0.3, 0, [0.3, 0.5, 0.4]);
      p.ball(0.5, '#7c5c46', -radius - 0.9, -0.2, 0.2, undefined, 6);
    }
    const ring = kit.solid(p, 0.1);
    ring.position.y = -0.6 + i * 1.12;
    rings.push(ring);
    kit.group.add(ring);
  }
  eyes(kit, saga.palette.pursuerEmissive, 7.2, 2.1);
  billow(kit, [saga.palette.pursuerColor, '#e8b76a'], { count: 12, size: 1.3, y: -1.6, spread: 22, rows: 1, seed: 7, roll: 2.4 });
  kit.tick((t) => {
    rings.forEach((ring, i) => {
      // alternate directions so the funnel reads as churning
      ring.rotation.y = t * (2.6 - i * 0.17) * (i % 2 ? 1 : -1);
      ring.position.x = Math.sin(t * 1.7 + i * 0.55) * (0.3 + i * 0.09);
    });
  });
}

function raigo(kit: Kit, saga: SagaConfig): void {
  const rand = scatter(33);
  const core = new Parts().ball(4.6, saga.palette.pursuerColor, 0, 5.2, 0, [1.25, 1, 0.8], 18);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    core.ball(1.2 + rand() * 1.1, i % 2 ? '#312e81' : '#1e1b4b', Math.cos(a) * 5.6, 5.2 + Math.sin(a) * 4.1, rand() * 1.4, undefined, 10);
  }
  const ball = kit.solid(core, 0.16);
  kit.group.add(ball);
  const bolts: THREE.Mesh[] = [];
  const boltMaterial = kit.glow(saga.palette.pursuerEmissive, 1, 3);
  for (let i = 0; i < 8; i++) {
    const p = new Parts();
    for (let k = 0; k < 5; k++) p.box(0.22, 1.5, 0.12, 0xffffff, k % 2 ? 0.35 : -0.35, -k * 1.2, 0, [0, 0, k % 2 ? 0.55 : -0.55]);
    const bolt = new THREE.Mesh(p.geometry(false), boltMaterial);
    bolt.position.set((rand() - 0.5) * 16, 4 + rand() * 4, -2 - rand() * 1.5);
    bolts.push(bolt);
    kit.group.add(bolt);
  }
  eyes(kit, '#ffffff', 6.2, 2.1, 0.8);
  kit.tick((t) => {
    ball.scale.setScalar(1 + Math.sin(t * 4) * 0.03);
    bolts.forEach((b, i) => {
      b.visible = Math.sin(t * 17 + i * 2.7) > 0.25;
      b.rotation.z = Math.sin(i * 3.1 + Math.floor(t * 8)) * 0.6;
    });
  });
}

function tidalWave(kit: Kit, saga: SagaConfig): void {
  const profile = new THREE.Shape();
  profile.moveTo(4, -3);
  profile.lineTo(-1.5, -3);
  profile.bezierCurveTo(0.5, 1.5, -0.2, 6.6, -3.6, 8.4);
  profile.bezierCurveTo(-1.6, 9.8, 2.2, 9.2, 3.4, 6.4);
  profile.bezierCurveTo(4.4, 4.0, 4.6, 0.5, 4, -3);
  const geo = new THREE.ExtrudeGeometry(profile, { depth: 24, bevelEnabled: false, curveSegments: 18 });
  geo.translate(0, 0, -12);
  geo.rotateY(-Math.PI / 2);
  const wave = kit.solid(new Parts().add(geo, saga.palette.pursuerColor), 0.14);
  kit.group.add(wave);
  const foam: THREE.Group[] = [];
  const rand = scatter(41);
  for (let layer = 0; layer < 2; layer++) {
    const p = new Parts();
    for (let i = 0; i < 26; i++) {
      p.ball(0.5 + rand() * 0.7, layer ? '#ffffff' : saga.palette.pursuerEmissive, -12 + i * 0.94 + rand(), 8.2 - layer * 0.9 + rand() * 0.8, -2.6 - layer * 0.5 - rand(), undefined, 8);
    }
    const g = kit.solid(p, 0.09);
    foam.push(g);
    kit.group.add(g);
  }
  kit.tick((t) => {
    wave.scale.y = 1 + Math.sin(t * 2.6) * 0.06;
    foam.forEach((f, i) => {
      f.position.y = Math.sin(t * 4.5 + i * 2) * 0.4;
      f.position.x = Math.sin(t * 1.8 + i) * 0.7;
    });
  });
}

function lightWall(kit: Kit, saga: SagaConfig): void {
  const rand = scatter(57);
  // a slowly turning sunburst behind everything
  const burst = new THREE.Group();
  const ray = new THREE.Shape();
  ray.moveTo(-0.75, 2.4);
  ray.lineTo(0, 11.5);
  ray.lineTo(0.75, 2.4);
  const rayGeo = new THREE.ShapeGeometry(ray);
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(rayGeo, kit.glow(i % 2 ? saga.palette.pursuerColor : saga.palette.pursuerEmissive, 0.34, 1));
    m.rotation.z = (i / 14) * Math.PI * 2;
    m.scale.y = i % 2 ? 0.72 : 1;
    burst.add(m);
  }
  burst.position.set(0, 6, 1.6);
  kit.group.add(burst);
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const h = 7 + rand() * 7;
    const material = kit.glow(i % 3 ? saga.palette.pursuerColor : saga.palette.pursuerEmissive, 0.2, 1);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.28 + rand() * 0.3, 0.5 + rand() * 0.4, h, 10, 1, true), material);
    const side = i % 2 ? 1 : -1;
    beam.position.set(side * (5.2 + Math.floor(i / 2) * 1.35), h / 2 - 3, rand() * 1.2);
    beams.push(beam);
    kit.group.add(beam);
  }
  // a golden guardian mask: solid and inked, so the shape reads through the glare
  const mask = new Parts()
    .round(5.2, 5.6, 1.5, 1.6, '#f5b820', 0, 6, 0)
    .round(4.1, 4.4, 1.6, 1.3, '#ffe27a', 0, 5.9, -0.14)
    .round(0.7, 2.0, 0.5, 0.25, '#f5b820', 0, 5.6, -1.0)
    .round(2.2, 0.36, 0.4, 0.16, '#8a5a12', 0, 3.9, -0.98);
  for (const s of [-1, 1]) {
    mask.round(1.6, 0.34, 0.4, 0.15, '#c98a14', s * 1.15, 7.45, -0.98, [0, 0, s * 0.24]);
    mask.cone(0.6, 2.6, '#f5b820', s * 2.7, 9.2, 0, 6, [0, 0, -s * 0.55]);
    mask.ball(0.55, '#fff6d0', s * 2.95, 4.4, -0.1, undefined, 10);
  }
  mask.cone(0.75, 3.1, '#ffe27a', 0, 10.1, 0, 6);
  const body = kit.solid(mask, 0.14);
  kit.group.add(body);
  eyes(kit, '#ffffff', 6.7, 1.15, 0.52);
  kit.tick((t) => {
    burst.rotation.z = t * 0.5;
    body.position.y = Math.sin(t * 3) * 0.35;
    body.rotation.z = Math.sin(t * 1.3) * 0.05;
    beams.forEach((b, i) => {
      b.scale.x = b.scale.z = 0.8 + 0.35 * Math.abs(Math.sin(t * 6 + i));
    });
  });
}

function magma(kit: Kit, saga: SagaConfig): void {
  billow(kit, ['#3b1008', saga.palette.pursuerColor, '#1c0a06'], { count: 11, size: 1.85, y: -1.2, spread: 23, rows: 3, seed: 91, roll: 1.9 });
  const rand = scatter(92);
  const veins = kit.glow(saga.palette.pursuerEmissive, 0.95, 2.6);
  const embers: THREE.Mesh[] = [];
  for (let i = 0; i < 24; i++) {
    const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 + rand() * 0.34, 1), veins);
    ember.position.set(-11 + rand() * 22, -1 + rand() * 7, -2.4 - rand());
    embers.push(ember);
    kit.group.add(ember);
  }
  const fists: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    const p = new Parts().ball(1.9, '#7c2d12', 0, 0, 0, [1.1, 1, 1], 14);
    for (let i = 0; i < 4; i++) p.ball(0.7, '#ea580c', (i - 1.5) * 0.95, -0.2, -1.7, undefined, 10);
    p.cyl(1.2, 1.5, 4.5, '#431407', 0, 0, 2.6, 12, [Math.PI / 2, 0, 0]);
    const fist = kit.solid(p, 0.13);
    fist.position.set(s * 7.5, 6.5, -1);
    fists.push(fist);
    kit.group.add(fist);
  }
  const flames: THREE.Group[] = [];
  for (let i = 0; i < 9; i++) {
    const h = 2.2 + rand() * 2.4;
    const flame = kit.solid(new Parts().cone(0.85, h, i % 2 ? '#f97316' : '#fbbf24', 0, h / 2, 0, 6).cone(0.45, h * 0.6, '#fde68a', 0, h * 0.3, -0.5, 6), 0.1);
    flame.position.set(-10 + i * 2.5 + rand() * 0.8, 6.1 + rand() * 0.6, 0.2);
    flames.push(flame);
    kit.group.add(flame);
  }
  eyes(kit, '#fde047', 6.6, 2);
  kit.tick((t) => {
    flames.forEach((f, i) => {
      f.scale.y = 0.8 + 0.45 * Math.abs(Math.sin(t * 6 + i * 1.7));
      f.rotation.z = Math.sin(t * 4 + i) * 0.14;
    });
    fists.forEach((f, i) => {
      f.position.z = -1 - Math.max(0, Math.sin(t * 2.4 + i * Math.PI)) * 2.6;
      f.position.y = 6.5 + Math.sin(t * 2.4 + i * Math.PI) * 0.8;
    });
    embers.forEach((e, i) => e.scale.setScalar(0.75 + 0.45 * Math.abs(Math.sin(t * 5 + i))));
  });
}

function gas(kit: Kit, saga: SagaConfig): void {
  billow(kit, [saga.palette.pursuerColor, '#7e22ce', '#3b0764'], { count: 10, size: 2.1, y: -0.6, spread: 21, rows: 3, seed: 111, roll: 1.3 });
  eyes(kit, '#bbf7d0', 6.4, 2.4, 1.1);
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.34, 8, 28, Math.PI), kit.glow(saga.palette.pursuerEmissive, 0.9, 2.2));
  mouth.position.set(0, 3.8, -2.7);
  mouth.rotation.z = Math.PI;
  kit.group.add(mouth);
  kit.tick((t) => {
    mouth.scale.y = 0.5 + Math.abs(Math.sin(t * 2)) * 0.6;
  });
}

function furnaceGate(kit: Kit, saga: SagaConfig): void {
  // a blazing iron portcullis that grinds forward
  const gate = new Parts();
  const iron = '#3d3a52';
  for (let i = 0; i <= 14; i++) {
    const x = -11 + (i * 22) / 14;
    gate.cyl(0.24, 0.24, 11, iron, x, 5, 0, 8);
    gate.cone(0.46, 1.5, '#e8e6f0', x, -1.2, 0, 6, [Math.PI, 0, 0]);
    gate.cone(0.36, 0.9, '#f5c542', x, 11, 0, 6);
  }
  for (const y of [1.2, 5.2, 9.4]) {
    gate.box(23, 0.7, 0.62, iron, 0, y, 0);
    for (let i = 0; i <= 14; i++) gate.ball(0.2, '#f5c542', -11 + (i * 22) / 14, y, -0.36, undefined, 8);
  }
  for (const s of [-1, 1]) gate.round(1.6, 13, 1.6, 0.3, '#57506b', s * 12, 5, 0.3).ball(0.9, saga.palette.accent, s * 12, 12.4, 0.3, undefined, 14);
  const body = kit.solid(gate, 0.13);
  kit.group.add(body);
  const heat = new THREE.Mesh(new THREE.PlaneGeometry(23, 11), kit.glow(saga.palette.pursuerEmissive, 0.34, 1.3));
  heat.position.set(0, 5, 0.9);
  kit.group.add(heat);
  billow(kit, [saga.palette.pursuerColor, '#f97316', '#fbbf24'], { count: 14, size: 1.35, y: -1.2, spread: 23, rows: 2, seed: 131, roll: 3.1 });
  eyes(kit, '#fff7d6', 7.4, 2.2, 0.85);
  kit.tick((t) => {
    body.position.y = Math.abs(Math.sin(t * 7)) * 0.3;
    heat.scale.y = 1 + Math.sin(t * 9) * 0.05;
    (heat.material as THREE.MeshBasicMaterial).color.set(saga.palette.pursuerEmissive).multiplyScalar(1.2 + 0.4 * Math.sin(t * 11));
  });
}

function dragon(kit: Kit, saga: SagaConfig): void {
  const red = saga.palette.pursuerColor;
  const head = new Parts()
    .round(5.4, 3.4, 3.4, 1.0, red, 0, 6.2, 0)
    .round(3.8, 1.5, 3.8, 0.55, red, 0, 5.2, -1.6)
    .round(3.6, 1.0, 3.2, 0.4, '#f59e0b', 0, 3.3, -1.2);
  for (let i = 0; i < 6; i++) {
    head.cone(0.24, 0.8, '#fff7ed', -1.5 + i * 0.6, 4.35, -3.2, 6, [Math.PI, 0, 0]);
    head.cone(0.2, 0.6, '#fff7ed', -1.5 + i * 0.6, 3.95, -2.6);
  }
  for (const s of [-1, 1]) {
    head.cone(0.55, 3.4, '#fde68a', s * 2.3, 8.9, 0.4, 7, [0.35, 0, -s * 0.5]);
    head.cone(0.25, 1.4, '#fde68a', s * 3.4, 9.1, 0.3, 6, [0.2, 0, -s * 1.3]);
    head.ball(0.85, '#fde047', s * 1.55, 7.1, -1.75, [1, 0.8, 0.6], 10);
    head.ball(0.34, '#111827', s * 1.55, 7.1, -2.25, undefined, 8);
    head.cyl(0.11, 0.2, 5.5, '#fde68a', s * 3.9, 4.4, -2.4, 6, [0.3, 0, s * 0.9]);
    head.ball(0.3, '#111827', s * 0.7, 5.9, -3.45, undefined, 8);
  }
  const skull = kit.solid(head, 0.14);
  kit.group.add(skull);
  const ring = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const drum = kit.solid(
      new Parts()
        .cyl(1.25, 1.25, 1.1, '#7f1d1d', 0, 0, 0, 16, [Math.PI / 2, 0, 0])
        .cyl(1.08, 1.08, 1.16, '#fef3c7', 0, 0, 0, 16, [Math.PI / 2, 0, 0])
        .torus(0.6, 0.12, '#f59e0b', 0, 0, -0.62),
      0.09
    );
    drum.position.set(Math.cos(a) * 8.6, Math.sin(a) * 6.4, 0);
    ring.add(drum);
  }
  ring.position.set(0, 5.6, 2.4);
  kit.group.add(ring);
  billow(kit, ['#f97316', '#dc2626', '#fde047'], { count: 13, size: 1.25, y: -1.6, spread: 23, rows: 1, seed: 171, roll: 3.4 });
  kit.tick((t) => {
    skull.position.y = Math.sin(t * 2.6) * 0.55;
    skull.rotation.z = Math.sin(t * 1.4) * 0.06;
    ring.rotation.z = t * 0.7;
  });
}

function motherFlame(kit: Kit, saga: SagaConfig): void {
  // a living sun: an inked fireball with a face, crowned with flame tongues
  const core = new Parts()
    .ball(4.1, '#f97316', 0, 0, 0, [1, 1, 0.8], 24)
    .ball(3.35, '#fbbf24', 0, -0.15, -0.95, [1, 1, 0.75], 24)
    .ball(2.3, '#fde68a', 0, -0.4, -1.75, [1, 0.95, 0.6], 20);
  for (const s of [-1, 1]) {
    core.ball(0.62, '#3b0d0c', s * 1.25, 0.45, -3.05, [0.8, 1.15, 0.5], 12);
    core.ball(0.18, '#ffffff', s * 1.25 + 0.16, 0.72, -3.4, undefined, 8);
    core.box(1.6, 0.34, 0.3, '#3b0d0c', s * 1.35, 1.55, -3.0, [0, 0, s * 0.42]);
  }
  // a wide toothy snarl
  core.round(2.5, 0.95, 0.4, 0.4, '#3b0d0c', 0, -1.35, -3.0);
  for (let i = 0; i < 5; i++) {
    const x = -0.82 + i * 0.41;
    core.cone(0.19, 0.42, '#fff7ed', x, -1.04, -3.24, 4, [Math.PI, 0, 0]).cone(0.17, 0.34, '#fff7ed', x + 0.2, -1.68, -3.24, 4);
  }
  const face = kit.solid(core, 0.16);
  face.position.y = 6.4;
  const crown = new THREE.Group();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const long = i % 2 === 0;
    const tongue = kit.solid(new Parts().cone(long ? 1.05 : 0.8, long ? 3.6 : 2.4, long ? '#dc2626' : '#f97316', 0, long ? 5.3 : 4.8, 0, 7), 0.12);
    tongue.rotation.z = a;
    crown.add(tongue);
  }
  crown.position.set(0, 6.4, 0.7);
  const corona = new THREE.Mesh(new THREE.SphereGeometry(5.4, 24, 18), kit.glow(saga.palette.pursuerColor, 0.14, 1));
  corona.position.y = 6.4;
  kit.group.add(corona, crown, face);
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(7 + i * 1.3, 0.13, 8, 64), kit.glow(i % 2 ? '#fef9c3' : '#f59e0b', 0.55, 1.3));
    ring.position.y = 6.4;
    rings.push(ring);
    kit.group.add(ring);
  }
  billow(kit, ['#f59e0b', '#fbbf24', '#f97316'], { count: 13, size: 1.4, y: -1.8, spread: 23, rows: 1, seed: 191, roll: 3 });
  kit.tick((t) => {
    face.scale.setScalar(1 + Math.sin(t * 6) * 0.025);
    face.position.y = 6.4 + Math.sin(t * 2.2) * 0.4;
    crown.position.y = face.position.y;
    crown.rotation.z = t * 0.45;
    crown.scale.setScalar(1 + Math.sin(t * 9) * 0.04);
    corona.scale.setScalar(1 + Math.sin(t * 4 + 1) * 0.08);
    rings.forEach((r, i) => {
      r.rotation.x = t * (0.5 + i * 0.3);
      r.rotation.y = t * (0.7 - i * 0.2);
    });
  });
}

const BUILDERS: Record<SagaConfig['pursuerType'], (kit: Kit, saga: SagaConfig) => void> = {
  MARINE_PHALANX: phalanx,
  SABLES_STORM: sandStorm,
  RAIGO_CLOUD: raigo,
  AQUA_LAGUNA: tidalWave,
  LIGHT_WALL: lightWall,
  ADMIRAL_MAGMA: magma,
  SHINOKUNI_GAS: gas,
  BIRDCAGE_FLAME: furnaceGate,
  DRUM_DRAGON: dragon,
  MOTHER_FLAME: motherFlame,
};

export function createPursuer(saga: SagaConfig): Pursuer {
  const kit = new Kit();
  BUILDERS[saga.pursuerType](kit, saga);
  return kit.finish();
}

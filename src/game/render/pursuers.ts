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
  const layers: THREE.Mesh[] = [];
  for (let i = 0; i < 9; i++) {
    const radius = 2.6 + i * 1.05;
    const material = kit.own(new THREE.MeshBasicMaterial({ color: shade(saga.palette.oceanColor, (i % 3) * 0.08), transparent: true, opacity: 0.72, side: THREE.DoubleSide }));
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.85, 7, 30, Math.PI * 1.7), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.y = -0.5 + i * 1.25;
    mesh.scale.y = 0.45;
    layers.push(mesh);
    kit.group.add(mesh);
  }
  eyes(kit, saga.palette.pursuerEmissive, 7.4, 2.4);
  billow(kit, [saga.palette.oceanColor, saga.palette.oceanDeep], { count: 10, size: 1.6, y: -1.5, spread: 22, rows: 1, seed: 7, roll: 2.4 });
  kit.tick((t) => {
    layers.forEach((l, i) => {
      l.rotation.z = t * (3.2 - i * 0.18) * (i % 2 ? 1 : -1);
      l.position.x = Math.sin(t * 1.6 + i * 0.6) * 0.9;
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
  const beams: THREE.Mesh[] = [];
  for (let i = 0; i < 17; i++) {
    const h = 8 + rand() * 8;
    const material = kit.glow(i % 3 ? saga.palette.pursuerColor : saga.palette.pursuerEmissive, 0.38, 1.3);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.35 + rand() * 0.5, 0.6 + rand() * 0.6, h, 10, 1, true), material);
    beam.position.set(-11 + i * 1.4, h / 2 - 3, rand() * 1.5);
    beams.push(beam);
    kit.group.add(beam);
  }
  const figure = new Parts()
    .round(2.6, 3.6, 1.4, 0.5, '#fde047', 0, 4.4, 0)
    .ball(1.1, '#fef9c3', 0, 7.2, 0)
    .box(7.5, 0.5, 0.5, '#fde047', 0, 5.4, 0);
  const body = kit.solid(figure, 0.12);
  kit.group.add(body);
  const halo = new THREE.Mesh(new THREE.TorusGeometry(4.4, 0.24, 8, 48), kit.glow('#fff7ae', 0.9, 2.4));
  halo.position.set(0, 6, 0.6);
  kit.group.add(halo);
  eyes(kit, '#ffffff', 7.3, 0.55, 0.3);
  kit.tick((t) => {
    halo.rotation.z = t * 2;
    body.position.y = Math.sin(t * 3) * 0.3;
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
    const ember = new THREE.Mesh(new THREE.IcosahedronGeometry(0.35 + rand() * 0.55, 0), veins);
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
  eyes(kit, '#fde047', 6.6, 2);
  kit.tick((t) => {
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

function birdcage(kit: Kit, saga: SagaConfig): void {
  const strings = new THREE.Group();
  const material = kit.glow(saga.palette.pursuerEmissive, 0.85, 1.8);
  for (let i = 0; i < 26; i++) {
    const x = -11.5 + i * 0.92;
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x, -3, 0), new THREE.Vector3(x * 0.92, 10, -1), new THREE.Vector3(0, 14, 1));
    strings.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 14, 0.07, 5), material));
  }
  for (const y of [1.5, 5, 8.5]) {
    const band = new THREE.Mesh(new THREE.TorusGeometry(11.5 - y * 0.75, 0.07, 5, 48, Math.PI), material);
    band.scale.set(1, 0.14, 1);
    band.position.y = y;
    strings.add(band);
  }
  kit.group.add(strings);
  billow(kit, [saga.palette.pursuerColor, '#f97316', '#fb7185'], { count: 14, size: 1.35, y: -1.2, spread: 23, rows: 2, seed: 131, roll: 3.1 });
  eyes(kit, '#fff1f2', 7.6, 1.8, 0.7);
  kit.tick((t) => {
    strings.scale.x = 1 + Math.sin(t * 2.2) * 0.02;
    material.color.set(saga.palette.pursuerEmissive).multiplyScalar(1.5 + 0.6 * Math.sin(t * 7));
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
  const orb = new THREE.Mesh(new THREE.SphereGeometry(4.2, 32, 24), kit.own(new THREE.MeshBasicMaterial({ color: new THREE.Color(saga.palette.pursuerEmissive).multiplyScalar(1.7), transparent: true })));
  orb.position.y = 6.4;
  const corona = new THREE.Mesh(new THREE.SphereGeometry(5.6, 24, 18), kit.glow(saga.palette.pursuerColor, 0.38, 1.4));
  corona.position.y = 6.4;
  kit.group.add(orb, corona);
  const rings: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.4 + i * 1.3, 0.16, 8, 64), kit.glow(i % 2 ? '#fef9c3' : '#f59e0b', 0.85, 2.2));
    ring.position.y = 6.4;
    rings.push(ring);
    kit.group.add(ring);
  }
  const column = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 3.4, 30, 20, 1, true), kit.glow('#ffd166', 0.45, 1.5));
  column.position.y = 6;
  kit.group.add(column);
  billow(kit, ['#f59e0b', '#fde68a', '#f97316'], { count: 13, size: 1.4, y: -1.8, spread: 23, rows: 1, seed: 191, roll: 3 });
  kit.tick((t) => {
    orb.scale.setScalar(1 + Math.sin(t * 6) * 0.035);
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
  BIRDCAGE_FLAME: birdcage,
  DRUM_DRAGON: dragon,
  MOTHER_FLAME: motherFlame,
};

export function createPursuer(saga: SagaConfig): Pursuer {
  const kit = new Kit();
  BUILDERS[saga.pursuerType](kit, saga);
  return kit.finish();
}

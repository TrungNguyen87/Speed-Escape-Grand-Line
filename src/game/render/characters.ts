/**
 * The playable captain (navy tricorn with an orange plume, teal greatcoat with a gold compass on
 * the back, long orange scarf) with a small jointed rig, and the chibi crewmates who follow.
 * Every model here is an original design, told apart by the tools of its trade.
 */
import * as THREE from 'three';
import type { CrewmateDef } from '../types';
import { Parts, PAINTED, disposeTree, shade } from './toon';

const SKIN = '#f6c8a0';
const COAT = '#0f6b73';
const COAT_DARK = '#0a4a52';
const TRIM = '#f4c542';
const PANTS = '#1f2540';
const BOOT = '#5b3720';
const SASH = '#f97316';
const HAIR = '#12343b';
const HAT = '#1b2a4a';
const PLUME = '#fb923c';

/** A three-cornered hat: a low crown, three turned-up flaps with gold edging, and a plume. */
function tricorn(p: Parts): void {
  p.cyl(0.27, 0.29, 0.07, HAT, 0, 0.43, 0, 18);
  p.ball(0.25, HAT, 0, 0.47, 0, [1, 0.72, 1], 16);
  const inradius = 0.21;
  const side = inradius * 2 * Math.sqrt(3);
  const height = 0.17;
  const tilt = 0.5;
  for (const yaw of [0, (Math.PI * 2) / 3, -(Math.PI * 2) / 3]) {
    const at = { p: [Math.sin(yaw) * inradius, 0.5, Math.cos(yaw) * inradius] as [number, number, number], r: [0, yaw, 0] as [number, number, number] };
    p.add(new THREE.BoxGeometry(side, height, 0.04).rotateX(tilt), HAT, at);
    p.add(new THREE.BoxGeometry(side * 0.96, 0.032, 0.062).translate(0, height / 2, 0).rotateX(tilt), TRIM, at);
  }
  p.ball(0.045, TRIM, 0, 0.53, -0.27, undefined, 8);
  p.cone(0.07, 0.34, PLUME, 0.22, 0.7, 0.04, 6, [0.5, 0, -0.55]);
  p.cone(0.045, 0.24, '#fed7aa', 0.29, 0.69, 0.12, 6, [0.9, 0, -0.85]);
}

export interface Pose {
  time: number;
  speed: number;
  vy: number;
  vx: number;
  grounded: boolean;
  sliding: boolean;
  diving: boolean;
  dashing: boolean;
  cannon: boolean;
  mode: 'run' | 'idle' | 'victory' | 'ko';
}

function joint(parent: THREE.Object3D, x: number, y: number, z = 0): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

const damp = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt));

export class Captain {
  readonly root = new THREE.Group();
  private readonly flip = new THREE.Group();
  private readonly hips: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
  private readonly arms: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  private readonly legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  private readonly tails: THREE.Group[] = [];
  private readonly scarf: THREE.Group[] = [];
  private readonly shield: THREE.Mesh;
  private readonly aura = new THREE.Group();
  private readonly auraMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  private phase = 0;
  private flipLeft = 0;
  private koSpin = 0;

  constructor() {
    this.root.add(this.flip);
    this.flip.position.y = 0.8;
    const body = joint(this.flip, 0, -0.8);
    this.hips = joint(body, 0, 0.64);

    for (const s of [-1, 1]) {
      const hip = joint(this.hips, s * 0.13, 0);
      hip.add(new Parts().round(0.2, 0.36, 0.22, 0.08, PANTS, 0, -0.15, 0).build(0.022));
      const knee = joint(hip, 0, -0.31);
      knee.add(
        new Parts()
          .round(0.17, 0.28, 0.19, 0.07, PANTS, 0, -0.11, 0)
          .round(0.23, 0.17, 0.34, 0.07, BOOT, 0, -0.25, -0.05)
          .box(0.24, 0.05, 0.36, TRIM, 0, -0.18, -0.04)
          .build(0.022)
      );
      this.legs.push({ hip, knee });
    }

    this.torso = joint(this.hips, 0, 0);
    this.torso.add(
      new Parts()
        .round(0.5, 0.5, 0.32, 0.12, COAT, 0, 0.27, 0)
        .box(0.19, 0.42, 0.02, '#fff7ed', 0, 0.3, -0.162)
        .box(0.05, 0.46, 0.03, TRIM, -0.12, 0.28, -0.162)
        .box(0.05, 0.46, 0.03, TRIM, 0.12, 0.28, -0.162)
        .round(0.53, 0.11, 0.35, 0.04, SASH, 0, 0.06, 0)
        .box(0.1, 0.28, 0.04, SASH, -0.16, -0.08, -0.17, [0, 0, -0.18])
        .round(0.6, 0.09, 0.36, 0.04, TRIM, 0, 0.5, 0)
        // compass rose on the back
        .torus(0.11, 0.018, TRIM, 0, 0.3, 0.165)
        .box(0.035, 0.27, 0.015, TRIM, 0, 0.3, 0.165)
        .box(0.27, 0.035, 0.015, TRIM, 0, 0.3, 0.165)
        .box(0.06, 0.06, 0.02, '#ffffff', 0, 0.3, 0.17, [0, 0, Math.PI / 4])
        .build(0.026)
    );

    for (const s of [-1, 1]) {
      const tail = joint(this.torso, s * 0.13, 0.05, 0.15);
      tail.add(
        new Parts()
          .box(0.24, 0.46, 0.045, COAT_DARK, 0, -0.22, 0)
          .box(0.25, 0.05, 0.055, TRIM, 0, -0.45, 0)
          .build(0.018)
      );
      this.tails.push(tail);

      const shoulder = joint(this.torso, s * 0.3, 0.45);
      shoulder.add(new Parts().round(0.16, 0.3, 0.17, 0.07, COAT, s * 0.02, -0.12, 0).build(0.022));
      const elbow = joint(shoulder, s * 0.02, -0.25);
      elbow.add(
        new Parts()
          .round(0.13, 0.22, 0.14, 0.05, COAT, 0, -0.08, 0)
          .box(0.16, 0.06, 0.17, TRIM, 0, -0.18, 0)
          .ball(0.09, SKIN, 0, -0.27, 0, undefined, 8)
          .build(0.02)
      );
      this.arms.push({ shoulder, elbow });
    }

    this.head = joint(this.torso, 0, 0.56);
    const face = new Parts()
      .ball(0.27, SKIN, 0, 0.19, 0, [1, 0.98, 0.95], 18)
      .cyl(0.08, 0.09, 0.1, SKIN, 0, -0.02, 0, 8);
    for (const s of [-1, 1]) {
      face.ball(0.052, '#ffffff', s * 0.1, 0.19, -0.235, [1, 1.25, 0.5], 8);
      face.ball(0.03, '#111827', s * 0.1, 0.185, -0.262, [1, 1.3, 0.5], 8);
      face.box(0.11, 0.025, 0.02, HAIR, s * 0.1, 0.285, -0.245, [0, 0, -s * 0.16]);
      face.ball(0.05, SKIN, s * 0.26, 0.16, 0, [0.6, 1, 0.8], 8);
    }
    face.box(0.11, 0.028, 0.02, '#8b2e2e', 0, 0.07, -0.25);
    // hair: a cap plus spikes poking out below the hat
    face.ball(0.285, HAIR, 0, 0.23, 0.035, [1.02, 0.92, 0.98], 16);
    for (let i = 0; i < 9; i++) {
      const a = -1.9 + (i / 8) * 3.8;
      face.cone(0.075, 0.26, HAIR, Math.sin(a) * 0.25, 0.12 - (i % 2) * 0.03, Math.cos(a) * 0.23, 6, [Math.cos(a) * 2.5, 0, -Math.sin(a) * 2.5]);
    }
    face.cone(0.07, 0.17, HAIR, -0.08, 0.34, -0.23, 5, [-2.5, 0, 0.3]);
    face.cone(0.06, 0.15, HAIR, 0.09, 0.34, -0.23, 5, [-2.5, 0, -0.35]);
    tricorn(face);
    this.head.add(face.build(0.022));

    let anchor: THREE.Object3D = joint(this.torso, 0, 0.53, 0.17);
    for (let i = 0; i < 6; i++) {
      const seg = joint(anchor, 0, 0, i === 0 ? 0 : 0.17);
      const w = 0.2 - i * 0.018;
      seg.add(new Parts().box(w, 0.045, 0.2, i % 2 ? SASH : shade(SASH, 0.08), 0, 0, 0.085).build(0.016, { cast: false }));
      this.scarf.push(seg);
      anchor = seg;
    }

    const shieldMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uColor: { value: new THREE.Color(0x38bdf8) } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying vec3 vN; varying vec3 vV;
        void main() {
          float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.4);
          gl_FragColor = vec4(uColor * (f * 1.6 + 0.04), f * 0.85 + 0.05);
        }`,
    });
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 18), shieldMaterial);
    this.shield.position.y = 0.82;
    this.shield.visible = false;
    this.root.add(this.shield);

    const ring = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.78, 32), this.auraMaterial);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    this.aura.add(ring);
    for (let i = 0; i < 7; i++) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.7, 5, 1, true), this.auraMaterial);
      const a = (i / 7) * Math.PI * 2;
      flame.position.set(Math.cos(a) * 0.62, 0.36, Math.sin(a) * 0.62);
      this.aura.add(flame);
    }
    this.aura.visible = false;
    this.root.add(this.aura);
  }

  setAura(color: number | string | null): void {
    this.aura.visible = color !== null;
    if (color !== null) this.auraMaterial.color.set(color);
  }

  setShield(on: boolean): void {
    this.shield.visible = on;
  }

  /** Spin once, for the double jump. */
  somersault(): void {
    this.flipLeft = Math.PI * 2;
  }

  reset(): void {
    this.flipLeft = 0;
    this.koSpin = 0;
    this.flip.rotation.set(0, 0, 0);
    this.flip.position.set(0, 0.8, 0);
  }

  update(p: Pose, dt: number): void {
    const [left, right] = this.legs;
    const [armL, armR] = this.arms;
    const running = p.mode === 'run';
    this.phase += dt * (5 + p.speed * 0.3);
    const s = Math.sin(this.phase);
    const c = Math.cos(this.phase);

    // target pose: thigh, knee, shoulder, elbow, torso lean (negative x = forward), hip height
    let thighL = 0;
    let thighR = 0;
    let kneeL = 0;
    let kneeR = 0;
    let shoL = 0;
    let shoR = 0;
    let shoZ = 0.12;
    let elbow = 0.3;
    let lean = 0;
    let hipY = 0.64;
    let rate = 16;

    if (p.mode === 'idle') {
      const breathe = Math.sin(p.time * 2.2);
      thighL = 0.04;
      thighR = -0.04;
      shoL = shoR = 0.1 + breathe * 0.04;
      shoZ = 0.36;
      elbow = 0.45 + breathe * 0.06;
      lean = -0.02 + breathe * 0.015;
      hipY = 0.64 + breathe * 0.008;
    } else if (p.mode === 'victory') {
      const hop = Math.abs(Math.sin(p.time * 5));
      shoL = shoR = 2.85;
      shoZ = 0.45;
      elbow = 0.25;
      thighL = 0.3 * hop;
      kneeL = kneeR = -0.5 * hop;
      lean = 0.1;
      hipY = 0.64 + hop * 0.16;
    } else if (p.mode === 'ko') {
      thighL = 0.9;
      thighR = 0.2;
      kneeL = kneeR = -0.7;
      shoL = 2.2;
      shoR = 1.4;
      shoZ = 0.9;
      lean = 0.5;
    } else if (p.cannon) {
      lean = -0.2;
      shoL = shoR = 3.0;
      thighL = -0.15;
      thighR = -0.3;
      kneeL = kneeR = -0.3;
    } else if (p.sliding && p.grounded) {
      lean = 1.05;
      thighL = 1.45;
      thighR = 1.05;
      kneeL = -0.15;
      kneeR = -1.0;
      shoL = -0.7;
      shoR = 0.9;
      shoZ = 0.6;
      hipY = 0.24;
      rate = 24;
    } else if (p.diving) {
      lean = -1.25;
      shoL = shoR = 2.9;
      thighL = -0.35;
      thighR = -0.55;
      kneeL = kneeR = -0.4;
      rate = 22;
    } else if (!p.grounded) {
      if (p.vy > 0) {
        thighL = 1.15;
        thighR = 0.35;
        kneeL = -1.6;
        kneeR = -1.0;
        shoL = 2.3;
        shoR = -0.6;
        shoZ = 0.35;
        lean = -0.16;
      } else {
        thighL = 0.55;
        thighR = -0.05;
        kneeL = -0.75;
        kneeR = -0.3;
        shoL = shoR = 0.5;
        shoZ = 1.25;
        lean = -0.08;
      }
    } else {
      const stride = p.dashing ? 1.25 : 0.95;
      thighL = s * stride + 0.12;
      thighR = -s * stride + 0.12;
      kneeL = -Math.max(0.12, c * 1.5);
      kneeR = -Math.max(0.12, -c * 1.5);
      shoL = p.dashing ? -1.25 : -s * 1.0;
      shoR = p.dashing ? -1.25 : s * 1.0;
      shoZ = p.dashing ? 0.35 : 0.14;
      elbow = p.dashing ? 0.15 : 1.15;
      lean = -(p.dashing ? 0.6 : 0.2 + Math.min(0.22, p.speed * 0.005));
      hipY = 0.64 + Math.abs(c) * 0.075;
      rate = 30;
    }

    left.hip.rotation.x = damp(left.hip.rotation.x, thighL, rate, dt);
    right.hip.rotation.x = damp(right.hip.rotation.x, thighR, rate, dt);
    left.knee.rotation.x = damp(left.knee.rotation.x, kneeL, rate, dt);
    right.knee.rotation.x = damp(right.knee.rotation.x, kneeR, rate, dt);
    armL.shoulder.rotation.x = damp(armL.shoulder.rotation.x, shoL, rate, dt);
    armR.shoulder.rotation.x = damp(armR.shoulder.rotation.x, shoR, rate, dt);
    armL.shoulder.rotation.z = damp(armL.shoulder.rotation.z, -shoZ, rate, dt);
    armR.shoulder.rotation.z = damp(armR.shoulder.rotation.z, shoZ, rate, dt);
    armL.elbow.rotation.x = damp(armL.elbow.rotation.x, elbow, rate, dt);
    armR.elbow.rotation.x = damp(armR.elbow.rotation.x, elbow, rate, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, lean, 14, dt);
    this.torso.rotation.y = running && p.grounded && !p.sliding ? Math.sin(this.phase) * 0.12 : damp(this.torso.rotation.y, 0, 12, dt);
    this.head.rotation.x = damp(this.head.rotation.x, -lean * 0.65, 12, dt);
    this.hips.position.y = damp(this.hips.position.y, hipY, 22, dt);
    this.hips.rotation.z = damp(this.hips.rotation.z, THREE.MathUtils.clamp(-p.vx * 0.022, -0.3, 0.3), 10, dt);

    // coat and scarf trail behind, flapping harder with speed
    const wind = running ? THREE.MathUtils.clamp(p.speed / 40, 0.15, 1) : 0.08;
    this.tails.forEach((tail, i) => {
      const flap = Math.sin(p.time * (9 + p.speed * 0.2) + i * 2.1) * 0.16 * wind;
      tail.rotation.x = damp(tail.rotation.x, -(wind * 0.85 + flap) - lean * 0.6 + (p.sliding ? 0.2 : 0), 18, dt);
    });
    this.scarf.forEach((seg, i) => {
      const wave = Math.sin(p.time * (8 + p.speed * 0.22) - i * 0.95) * (0.1 + wind * 0.2);
      seg.rotation.x = wave + (1 - wind) * 0.42 - (i === 0 ? lean * 0.8 + p.vy * 0.02 : p.vy * 0.008);
      seg.rotation.y = Math.sin(p.time * 5.3 - i * 0.7) * 0.12 * wind + (i === 0 ? p.vx * 0.02 : 0);
    });

    // whole-body moves
    let pitch = 0;
    if (p.mode === 'ko') {
      this.koSpin = Math.min(Math.PI * 0.5, this.koSpin + dt * 5.5);
      pitch = this.koSpin;
    } else if (p.cannon) {
      pitch = -1.35;
    }
    if (this.flipLeft > 0) {
      this.flipLeft = Math.max(0, this.flipLeft - dt * 15);
      pitch -= Math.PI * 2 - this.flipLeft;
      this.flip.rotation.x = pitch;
    } else {
      this.flip.rotation.x = damp(this.flip.rotation.x % (Math.PI * 2), pitch, 14, dt);
    }
    if (p.grounded && this.flipLeft > 0) this.flipLeft = 0;

    this.aura.rotation.y += dt * 5;
    this.aura.children.forEach((child, i) => {
      if (i > 0) child.scale.y = 0.75 + 0.45 * Math.abs(Math.sin(p.time * 9 + i * 1.7));
    });
  }

  dispose(): void {
    disposeTree(this.root);
    this.auraMaterial.dispose();
  }
}

const CREW_LOOKS: Record<string, { coat: string; trim: string; skin?: string }> = {
  koby: { coat: '#7c8ea6', trim: '#e8d8b0' },
  chopper: { coat: '#eef2f7', trim: '#0d9488', skin: '#c88b62' },
  usopp: { coat: '#4d5d3a', trim: '#c08a52' },
  zoro: { coat: '#7f1d1d', trim: '#d6d3d1', skin: '#c88b62' },
  nami: { coat: '#2f6f8f', trim: '#f2e3bd' },
  sanji: { coat: '#f8fafc', trim: '#dc2626' },
  franky: { coat: '#8a6a3f', trim: '#64748b', skin: '#a86f4c' },
  brook: { coat: '#5b3b8c', trim: '#facc15' },
  jinbe: { coat: '#e0a80d', trim: '#1e3a5f', skin: '#c88b62' },
  ace: { coat: '#9a3412', trim: '#fde047' },
};

/** The liberator is a small sun rather than a person: a glowing face ringed with rays. */
function sunSpirit(): THREE.Group {
  const p = new Parts().ball(0.27, '#fff3b0', 0, 0.55, 0, undefined, 16);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    p.cone(0.065, i % 2 ? 0.17 : 0.25, i % 2 ? '#fb923c' : '#facc15', Math.sin(a) * 0.39, 0.55 + Math.cos(a) * 0.39, 0.03, 6, [0, 0, -a]);
  }
  for (const s of [-1, 1]) {
    p.torus(0.048, 0.013, '#7c2d12', s * 0.1, 0.58, -0.262, [0, 0, 0], Math.PI);
    p.ball(0.038, '#fda4af', s * 0.15, 0.5, -0.22, [1, 0.7, 0.4], 8);
  }
  p.torus(0.06, 0.012, '#7c2d12', 0, 0.49, -0.264, [0, 0, Math.PI], Math.PI);
  const group = p.build(0.02, { material: PAINTED });
  const glow = new THREE.Mesh(
    new THREE.SphereGeometry(0.55, 14, 10),
    new THREE.MeshBasicMaterial({ color: 0xfff1a8, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending })
  );
  glow.position.y = 0.55;
  group.add(glow);
  return group;
}

/** A half-height follower; the hat and tools tell the roles apart. */
export function buildCrewmate(def: CrewmateDef): THREE.Group {
  if (def.id === 'nika') return sunSpirit();
  const look = CREW_LOOKS[def.id] ?? CREW_LOOKS.koby;
  const { coat, trim } = look;
  const skin = look.skin ?? SKIN;
  const p = new Parts();
  p.round(0.36, 0.34, 0.26, 0.11, coat, 0, 0.2, 0);
  p.box(0.38, 0.07, 0.28, trim, 0, 0.14, 0);
  for (const s of [-1, 1]) {
    p.round(0.11, 0.16, 0.13, 0.04, PANTS, s * 0.09, -0.04, 0);
    p.ball(0.07, skin, s * 0.24, 0.16, 0, undefined, 8);
    p.ball(0.036, '#111827', s * 0.085, 0.58, -0.22, [1, 1.3, 0.6], 6);
  }
  p.ball(0.25, skin, 0, 0.56, 0, undefined, 14);
  const cap = (color: string) => p.ball(0.265, color, 0, 0.64, 0.02, [1, 0.72, 1], 14);

  switch (def.id) {
    case 'chopper': // medic: nurse's cap and a satchel
      cap('#f8fafc');
      p.box(0.12, 0.038, 0.02, trim, 0, 0.73, -0.22).box(0.038, 0.12, 0.02, trim, 0, 0.73, -0.22);
      p.round(0.2, 0.18, 0.14, 0.04, '#7c4a1e', 0.27, 0.08, 0.02);
      p.box(0.09, 0.028, 0.012, '#ffffff', 0.27, 0.09, -0.055).box(0.028, 0.09, 0.012, '#ffffff', 0.27, 0.09, -0.055);
      break;
    case 'usopp': // sharpshooter: hood and spyglass
      p.ball(0.29, coat, 0, 0.6, 0.06, [1, 1, 1], 14).cone(0.13, 0.26, coat, 0, 0.82, 0.2, 8, [1, 0, 0]);
      p.cyl(0.04, 0.05, 0.3, '#b45309', 0.27, 0.34, -0.1, 8, [Math.PI / 2.4, 0, 0]).cyl(0.055, 0.055, 0.05, trim, 0.27, 0.39, -0.23, 8, [Math.PI / 2.4, 0, 0]);
      break;
    case 'zoro': // swordsman: headband and a cutlass
      cap('#2a1a12');
      p.cyl(0.258, 0.258, 0.06, trim, 0, 0.67, 0, 16).box(0.05, 0.2, 0.02, trim, 0.1, 0.55, 0.25, [0, 0, 0.3]);
      p.box(0.05, 0.56, 0.015, '#e2e8f0', -0.3, 0.42, 0.06, [0, 0, 0.45]).box(0.16, 0.04, 0.06, '#f5c542', -0.19, 0.19, 0.06, [0, 0, 0.45]);
      break;
    case 'nami': // navigator: beret, chart tube and compass
      cap('#f2e3bd');
      p.ball(0.06, coat, 0, 0.84, 0.02, undefined, 8);
      p.cyl(0.07, 0.07, 0.6, '#c99a5b', 0, 0.3, 0.2, 10, [0, 0, 0.7]).cyl(0.085, 0.085, 0.05, '#7c4a1e', -0.19, 0.53, 0.2, 10, [0, 0, 0.7]);
      p.torus(0.07, 0.018, '#f5c542', 0, 0.22, -0.15).ball(0.03, '#dc2626', 0, 0.22, -0.15, undefined, 6);
      break;
    case 'sanji': // cook: tall white hat, neckerchief and ladle
      p.cyl(0.17, 0.16, 0.2, '#ffffff', 0, 0.86, 0, 12).ball(0.22, '#ffffff', 0, 0.99, 0, [1, 0.62, 1], 12);
      p.cone(0.11, 0.14, trim, 0, 0.33, -0.15, 3, [Math.PI, 0, 0]);
      p.cyl(0.02, 0.02, 0.4, '#94a3b8', 0.29, 0.36, -0.03, 6, [0, 0, -0.3]).ball(0.08, '#94a3b8', 0.35, 0.55, -0.03, [1, 0.7, 1], 8);
      break;
    case 'franky': // shipwright: goggles and mallet
      cap('#4b5563');
      for (const s of [-1, 1]) p.torus(0.066, 0.022, trim, s * 0.09, 0.69, -0.22).ball(0.045, '#7dd3fc', s * 0.09, 0.69, -0.22, [1, 1, 0.4], 8);
      p.cyl(0.028, 0.028, 0.52, '#7c4a1e', 0.3, 0.34, 0.04, 8, [0, 0, -0.35]).cyl(0.11, 0.11, 0.24, '#8d8f99', 0.39, 0.58, 0.04, 10, [0, 0, Math.PI / 2 - 0.35]);
      break;
    case 'brook': // musician: feathered cap and lute
      cap(coat);
      p.cone(0.045, 0.3, trim, 0.17, 0.83, 0.04, 6, [0.4, 0, -0.7]);
      p.ball(0.15, '#c2853f', -0.08, 0.16, -0.19, [1, 1.2, 0.42], 12).ball(0.04, '#3f2a14', -0.08, 0.18, -0.25, [1, 1, 0.3], 8);
      p.box(0.055, 0.34, 0.035, '#7c4a1e', 0.11, 0.37, -0.2, [0, 0, -0.75]);
      break;
    case 'jinbe': // helmsman: oilskin rain hat and a ship's wheel
      p.cyl(0.31, 0.36, 0.05, coat, 0, 0.69, 0.04, 16).ball(0.23, coat, 0, 0.72, 0.02, [1, 0.75, 1], 14);
      p.torus(0.21, 0.035, '#8a5a2b', 0, 0.27, 0.19);
      for (let i = 0; i < 4; i++) p.cyl(0.02, 0.02, 0.54, '#c99a5b', 0, 0.27, 0.19, 6, [0, 0, (i * Math.PI) / 4]);
      break;
    case 'ace': // torchbearer: short cape and a lit torch
      cap('#3f1d10');
      p.box(0.4, 0.4, 0.04, '#dc2626', 0, 0.19, 0.17, [0.22, 0, 0]);
      p.cyl(0.028, 0.035, 0.42, '#7c4a1e', 0.31, 0.3, -0.03, 8).cyl(0.06, 0.04, 0.07, trim, 0.31, 0.53, -0.03, 8);
      p.cone(0.085, 0.24, '#fb7b12', 0.31, 0.68, -0.03, 8).cone(0.045, 0.15, '#fde047', 0.31, 0.65, -0.065, 8);
      break;
    default: // deck hand: sailor cap and a broom
      p.cyl(0.19, 0.22, 0.09, '#f8fafc', 0, 0.8, 0, 12).cyl(0.224, 0.224, 0.03, coat, 0, 0.765, 0, 12);
      p.cyl(0.02, 0.02, 0.7, '#a16207', 0.3, 0.3, 0, 6).cyl(0.04, 0.13, 0.2, '#eab308', 0.3, -0.07, 0, 8);
  }
  return p.build(0.02, { material: PAINTED });
}

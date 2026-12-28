/**
 * The cast from the first version of the game, redrawn: Captain Rookie (straw hat with a red band,
 * red shirt, yellow sash, blue shorts, red scarf) with a small jointed rig and the gear looks, and
 * the chibi crewmates who follow (their own colours, antlered hat, katana, halo or cap).
 */
import * as THREE from 'three';
import { hairColor, original, type Look } from '../looks';
import type { CrewmateDef } from '../types';
import { FACE_PATCH, faceMaterial, faceTexture, type Expression } from './face';
import { GRADIENT, PAINTED, Parts, addOutlineNormals, disposeTree, outlineMaterial, shade, type Place } from './toon';

const SKIN = '#f7cfa4';
const SHIRT = '#e02f2f';
const SHORTS = '#2456d6';
const SASH = '#facc15';
const GOLD = '#fbbf24';
const BOOT = '#5a2c10';
const HAIR = '#1a1a26';
const BAND = '#c11f1f';

type Tint = 'skin' | 'hair' | 'shirt' | 'shirtDark' | 'shorts';

/** Colours that change with the captain's gear; anything not listed keeps its base colour. */
function formColors(gear: number): Record<Tint, string> {
  const base: Record<Tint, string> = { skin: SKIN, hair: HAIR, shirt: SHIRT, shirtDark: '#ab1d1d', shorts: SHORTS };
  if (gear >= 5) return { skin: '#fff1e6', hair: '#ffffff', shirt: '#f8fafc', shirtDark: '#d5dde8', shorts: '#eef2f7' };
  if (gear === 4) return { ...base, skin: '#f0abfc', shirt: '#6b21a8', shirtDark: '#4c1478', shorts: '#1e1b4b' };
  if (gear >= 2) return { ...base, skin: '#f9a8d4' };
  return base;
}

interface Layer {
  geometry: THREE.BufferGeometry;
  ranges: [Tint, number, number][];
}

/** A welded part list that remembers which vertices can be recoloured. */
class Paint {
  private readonly parts = new Parts();
  private readonly ranges: [Tint, number, number][] = [];
  private count = 0;

  add(geo: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: Place = {}, tint?: Tint): this {
    const n = geo.index ? geo.index.count : geo.getAttribute('position').count;
    if (tint) this.ranges.push([tint, this.count, n]);
    this.count += n;
    this.parts.add(geo, color, at);
    geo.dispose();
    return this;
  }

  attach(parent: THREE.Object3D, layers: Layer[] | null, ink = 0.02): THREE.Group {
    const group = this.parts.build(ink);
    const mesh = group.children[0] as THREE.Mesh;
    if (layers && this.ranges.length) layers.push({ geometry: mesh.geometry, ranges: this.ranges });
    parent.add(group);
    return group;
  }
}

const sphere = (r: number, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const capsule = (r: number, length: number) => new THREE.CapsuleGeometry(r, length, 4, 12);
const lathe = (points: [number, number][], segments = 24) =>
  new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(r, y)),
    segments
  );
const ring = (radius: number, tube: number) => new THREE.TorusGeometry(radius, tube, 8, 26);
const flat: [number, number, number] = [Math.PI / 2, 0, 0];

/** Turn a sphere into a chibi head: round cheeks, a soft chin. */
function shapeHead(geo: THREE.BufferGeometry, radius: number): THREE.BufferGeometry {
  const pos = geo.getAttribute('position');
  const nrm = geo.getAttribute('normal');
  const n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / radius;
    const sx = 1.07 - (y < 0 ? 0.13 * y * y : 0.02 * y * y);
    const sz = 1 - (y < 0 ? 0.05 * y * y : 0);
    pos.setXYZ(i, pos.getX(i) * sx, pos.getY(i) * 0.96, pos.getZ(i) * sz);
    n.fromBufferAttribute(nrm, i);
    n.set(n.x / sx, n.y / 0.96, n.z / sz).normalize();
    nrm.setXYZ(i, n.x, n.y, n.z);
  }
  return geo;
}

/** The part of a sphere that passes `keep`, tested at each triangle's centre in units of the radius. */
function trimmed(radius: number, keep: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  const source = shapeHead(sphere(radius, 40, 30), radius).toNonIndexed();
  const pos = source.getAttribute('position');
  const nrm = source.getAttribute('normal');
  const p: number[] = [];
  const q: number[] = [];
  for (let i = 0; i < pos.count; i += 3) {
    const x = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3 / radius;
    const y = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3 / radius;
    const z = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3 / radius;
    if (!keep(x, y, z)) continue;
    for (let k = i; k < i + 3; k++) {
      p.push(pos.getX(k), pos.getY(k), pos.getZ(k));
      q.push(nrm.getX(k), nrm.getY(k), nrm.getZ(k));
    }
  }
  source.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(q, 3));
  return out;
}

/** Hair covers the crown, comes down to above the ears at the sides and to the nape at the back. */
const hairline = (_x: number, y: number, z: number) => y > (z < 0 ? 0.22 - z * 0.55 : 0.22 - z * 0.78);

/** A point on the head by compass angle (0 = the face) and elevation. */
function onHead(radius: number, around: number, up: number): THREE.Vector3 {
  return new THREE.Vector3(Math.sin(around) * Math.cos(up) * 1.06, Math.sin(up), -Math.cos(around) * Math.cos(up)).multiplyScalar(radius);
}

/** A neat rounded cap of hair: a smooth shell with a soft side-swept fringe. Capped heads wear it lower. */
function hair(paint: Paint, radius: number, cy: number, color: string, tint?: Tint, capped = false, style = 0): void {
  paint.add(trimmed(radius * 1.05, hairline), color, { p: [0, cy, 0] }, tint);
  const k = radius / 0.34;
  /** A flattened round lock lying on the head; `roll` sweeps it sideways. */
  const lock = (around: number, up: number, w: number, h: number, d: number, roll: number) => {
    if (capped && Math.abs(around) < 1.1) {
      h *= 0.53;
      d *= 0.55;
    }
    if (style === 1) {
      w *= 1.12;
      h *= 0.86;
      d *= 1.28;
    } else if (style === 2) {
      roll *= 1.5;
      h *= Math.abs(around) > 1 ? 1.5 : 1.1;
    }
    const geo = sphere(1, 12, 9);
    const pos = geo.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const t = (1 - pos.getY(i)) / 2;
      const taper = style === 1 ? 1 : style === 2 ? 1.35 * (1 - t) : 1.12 - 0.88 * t * t;
      const sweep = Math.sign(roll) * 0.45 * t * t;
      pos.setXYZ(i, (pos.getX(i) * taper + sweep) * w * k, pos.getY(i) * h * k, pos.getZ(i) * d * k);
    }
    geo.computeVertexNormals();
    geo.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(up, -around, roll, 'YXZ')));
    const at = onHead(radius * (capped && Math.abs(around) < 1.5 ? 0.96 : 1.02), around, up);
    paint.add(geo.translate(at.x, at.y, at.z), color, { p: [0, cy, 0] }, tint);
  };
  const up = capped ? 0.4 : 0.74;
  lock(-0.74, up - 0.14, 0.088, 0.122, 0.065, 0.45);
  lock(-0.39, up, 0.095, 0.117, 0.068, 0.64);
  lock(-0.04, up + 0.04, 0.092, 0.116, 0.068, 0.48);
  lock(0.35, up, 0.096, 0.10, 0.065, -0.42);
  lock(0.73, up - 0.14, 0.084, 0.122, 0.064, -0.46);
  for (const s of [-1, 1]) {
    lock(s * 1.12, 0.26, 0.063, 0.133, 0.052, -s * 0.28);
    lock(s * 1.42, 0.18, 0.072, 0.124, 0.058, s * 0.18);
  }
  for (let i = -3; i <= 3; i++) {
    lock(Math.PI + i * 0.39, -0.31 + 0.018 * i * i, 0.09, i % 2 ? 0.118 : 0.136, 0.075, i * 0.12 + 0.09);
  }
}

function ears(paint: Paint, radius: number, cy: number, tint?: Tint): void {
  for (const s of [-1, 1]) {
    paint.add(sphere(radius * 0.2, 12, 10), SKIN, { p: [s * radius * 1.07, cy - 0.02, 0.01], s: [0.6, 1, 0.78] }, tint);
    paint.add(sphere(radius * 0.1, 8, 6), '#e8a27e', { p: [s * radius * 1.16, cy - 0.02, -0.004], s: [0.5, 1, 0.7] });
  }
}

/** Head and ears. Returns the face mesh so its expression can change. */
function head(paint: Paint, parent: THREE.Object3D, radius: number, cy: number, material: THREE.Material, tint?: Tint): THREE.Mesh {
  paint.add(shapeHead(sphere(radius, 36, 28), radius), SKIN, { p: [0, cy, 0] }, tint);
  ears(paint, radius, cy, tint);
  const { phiStart, phiLength, thetaStart, thetaLength } = FACE_PATCH;
  const patch = shapeHead(new THREE.SphereGeometry(radius * 1.012, 32, 24, phiStart, phiLength, thetaStart, thetaLength), radius * 1.012);
  const face = new THREE.Mesh(patch, material);
  face.position.y = cy;
  face.renderOrder = 1;
  parent.add(face);
  return face;
}

let strawTexture: THREE.CanvasTexture | null = null;
function straw(): THREE.CanvasTexture {
  if (strawTexture) return strawTexture;
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f2c455';
  ctx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 9) {
    ctx.fillStyle = '#d79a31';
    ctx.fillRect(0, y, 256, 2);
    ctx.fillStyle = '#ffdf86';
    ctx.fillRect(0, y + 3, 256, 2);
    // the weave: short slanted stitches, offset row by row
    ctx.strokeStyle = '#bd8128';
    ctx.lineWidth = 2;
    for (let x = (y / 9) % 2 ? 0 : 8; x < 256; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, y + 2);
      ctx.lineTo(x + 5, y + 9);
      ctx.stroke();
    }
  }
  strawTexture = new THREE.CanvasTexture(canvas);
  strawTexture.colorSpace = THREE.SRGBColorSpace;
  strawTexture.wrapS = strawTexture.wrapT = THREE.RepeatWrapping;
  strawTexture.repeat.set(5, 1);
  strawTexture.anisotropy = 4;
  return strawTexture;
}

/** A mesh with its ink outline, for parts that carry their own material. */
function inked(geo: THREE.BufferGeometry, material: THREE.Material, ink: number): THREE.Group {
  addOutlineNormals(geo);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  const group = new THREE.Group();
  group.add(mesh, new THREE.Mesh(geo, outlineMaterial(ink)));
  return group;
}

/** The straw hat: a wide woven brim, a round crown and a red band. */
function strawHat(): THREE.Group {
  const weave = new THREE.MeshToonMaterial({ map: straw(), gradientMap: GRADIENT, emissive: 0x3a2500, emissiveIntensity: 0.5 });
  const group = new THREE.Group();
  const brim = lathe(
    [
      [0.29, 0.03],
      [0.43, 0.016],
      [0.55, 0.012],
      [0.615, 0.034],
      [0.595, 0.062],
      [0.53, 0.054],
      [0.42, 0.062],
      [0.3, 0.08],
    ],
    44
  );
  const crown = lathe(
    [
      [0.318, 0.03],
      [0.322, 0.13],
      [0.306, 0.21],
      [0.256, 0.278],
      [0.17, 0.318],
      [0.08, 0.334],
      [0.001, 0.336],
    ],
    44
  );
  const band = lathe(
    [
      [0.326, 0.05],
      [0.338, 0.09],
      [0.327, 0.14],
    ],
    44
  );
  group.add(inked(brim, weave, 0.02), inked(crown, weave, 0.02), inked(band, new THREE.MeshToonMaterial({ color: BAND, gradientMap: GRADIENT }), 0.008));
  return group;
}

export interface Pose {
  dressing?: boolean;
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

const HIP = 0.56;
const HEAD_R = 0.34;
const HEAD_Y = 0.3;

export class Captain {
  readonly root = new THREE.Group();
  private readonly flip = new THREE.Group();
  private readonly body: THREE.Group;
  private readonly hips: THREE.Group;
  private readonly torso: THREE.Group;
  private readonly head: THREE.Group;
  private readonly arms: { shoulder: THREE.Group; elbow: THREE.Group }[] = [];
  private readonly legs: { hip: THREE.Group; knee: THREE.Group }[] = [];
  private readonly scarf: { seg: THREE.Group; i: number; side: number }[] = [];
  private readonly face: THREE.Mesh;
  private readonly faceMat = faceMaterial('open', HAIR);
  private readonly layers: Layer[] = [];
  private readonly shield: THREE.Mesh;
  private readonly aura = new THREE.Group();
  private readonly flames = new THREE.Group();
  private readonly cloudHalo: THREE.Group;
  private readonly auraMaterial = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  private gear = 0;
  private brow = HAIR;
  private phase = 0;
  private flipLeft = 0;
  private koSpin = 0;
  private squash = 0;
  private squashVelocity = 0;
  private wasGrounded = true;

  constructor(private readonly def?: CrewmateDef, private readonly look: Look = original) {
    this.root.add(this.flip);
    this.flip.position.y = 0.8;
    this.body = joint(this.flip, 0, -0.8);
    this.hips = joint(this.body, 0, HIP);

    for (const s of [-1, 1]) {
      const hip = joint(this.hips, s * 0.125, 0);
      new Paint()
        .add(
          lathe([
            [0.001, -0.21],
            [0.1, -0.21],
            [0.118, -0.18],
            [0.116, -0.04],
            [0.105, 0.05],
            [0.001, 0.07],
          ]),
          SHORTS,
          {},
          'shorts'
        )
        .add(ring(0.106, 0.02), shade(SHORTS, -0.1), { p: [0, -0.195, 0], r: flat })
        .attach(hip, this.layers);
      const knee = joint(hip, 0, -0.24);
      new Paint()
        .add(capsule(0.068, 0.12), SKIN, { p: [0, -0.055, 0] }, 'skin')
        .add(new THREE.CylinderGeometry(0.094, 0.098, 0.09, 16), BOOT, { p: [0, -0.165, 0] })
        .add(ring(0.094, 0.018), shade(BOOT, 0.12), { p: [0, -0.122, 0], r: flat })
        .add(sphere(0.112, 16, 12), BOOT, { p: [0, -0.242, -0.035], s: [1, 0.68, 1.45] })
        .add(new THREE.CylinderGeometry(0.11, 0.11, 0.04, 16), '#2b1507', { p: [0, -0.3, -0.035], s: [1, 1, 1.44] })
        .attach(knee, null);
      this.legs.push({ hip, knee });
    }

    this.torso = joint(this.hips, 0, 0);
    const chest = new Paint()
      .add(
        lathe([
          [0.001, -0.02],
          [0.18, -0.02],
          [0.216, 0.04],
          [0.236, 0.15],
          [0.248, 0.26],
          [0.238, 0.35],
          [0.2, 0.43],
          [0.12, 0.48],
          [0.001, 0.49],
        ]),
        SHIRT,
        { s: [1, 1, 0.84] },
        'shirt'
      )
      .add(
        lathe([
          [0.001, -0.095],
          [0.12, -0.095],
          [0.2, -0.055],
          [0.218, 0.015],
          [0.2, 0.05],
        ]),
        SHORTS,
        { s: [1, 1, 0.86] },
        'shorts'
      )
      .add(
        lathe([
          [0.2, -0.005],
          [0.24, 0.015],
          [0.252, 0.065],
          [0.244, 0.11],
          [0.2, 0.128],
        ]),
        SASH,
        { s: [1, 1, 0.88] }
      )
      .add(sphere(0.058, 12, 10), shade(SASH, -0.08), { p: [-0.17, 0.055, -0.17] })
      // shirt front: placket, gold buttons and an open collar
      .add(new THREE.BoxGeometry(0.03, 0.32, 0.016), '#ab1d1d', { p: [0, 0.28, -0.2] }, 'shirtDark')
      .add(new THREE.CylinderGeometry(0.062, 0.075, 0.09, 14), SKIN, { p: [0, 0.5, 0] }, 'skin');
    for (const [y, z] of [
      [0.18, -0.205],
      [0.27, -0.213],
      [0.36, -0.205],
    ]) {
      chest.add(sphere(0.028, 10, 8), GOLD, { p: [0, y, z], s: [1, 1, 0.6] });
    }
    for (const s of [-1, 1]) chest.add(new THREE.BoxGeometry(0.13, 0.055, 0.035), '#ab1d1d', { p: [s * 0.075, 0.452, -0.158], r: [-0.45, s * 0.3, s * 0.55] }, 'shirtDark');
    // the scarf knot around the neck
    chest.add(ring(0.112, 0.036), BAND, { p: [0, 0.478, 0.012], r: flat, s: [1.04, 0.92, 1] });
    chest.attach(this.torso, this.layers, 0.022);

    for (const s of [-1, 1]) {
      const shoulder = joint(this.torso, s * 0.252, 0.385);
      new Paint()
        .add(sphere(0.096, 14, 12), SHIRT, { p: [s * 0.012, -0.04, 0], s: [1, 1.16, 1] }, 'shirt')
        .add(ring(0.07, 0.02), '#ab1d1d', { p: [s * 0.016, -0.128, 0], r: flat }, 'shirtDark')
        .add(capsule(0.054, 0.11), SKIN, { p: [s * 0.016, -0.17, 0] }, 'skin')
        .attach(shoulder, this.layers, 0.018);
      const elbow = joint(shoulder, s * 0.016, -0.235);
      new Paint()
        .add(capsule(0.052, 0.1), SKIN, { p: [0, -0.07, 0] }, 'skin')
        .add(sphere(0.082, 14, 12), SKIN, { p: [0, -0.19, 0], s: [1, 1.06, 0.92] }, 'skin')
        .add(sphere(0.034, 8, 6), SKIN, { p: [-s * 0.058, -0.17, -0.045] }, 'skin')
        .attach(elbow, this.layers, 0.018);
      this.arms.push({ shoulder, elbow });
    }

    this.head = joint(this.torso, 0, 0.5);
    const skull = new Paint();
    this.face = head(skull, this.head, HEAD_R, HEAD_Y, this.faceMat, 'skin');
    hair(skull, HEAD_R, HEAD_Y, HAIR, 'hair', !!def && wearsCap(def), look.hair);
    skull.attach(this.head, this.layers, 0.022);
    if (def) {
      const sword = def.passiveKey === 'slicer';
      const mount = joint(sword ? this.hips : this.head, 0, sword ? -0.5 : HEAD_Y, 0);
      mount.scale.setScalar(sword ? 1.6 : HEAD_R / HEAD);
      const extras = new Paint();
      accessories(extras, mount, def, 0);
      if (!['liberation', 'burn'].includes(def.passiveKey)) extras.attach(mount, null, 0.015);
    } else {
      const hat = strawHat();
      hat.position.y = 0.2;
      joint(this.head, 0, HEAD_Y).add(hat);
      hat.parent!.rotation.x = 0.24;
    }

    // two scarf tails of different lengths
    for (const side of [-1, 1]) {
      let anchor: THREE.Object3D = joint(this.torso, side * 0.055, 0.47, 0.13);
      for (let i = 0; i < (side < 0 ? 6 : 4); i++) {
        const seg = joint(anchor, side * 0.008, 0, i === 0 ? 0 : 0.14);
        const w = 0.11 - i * 0.011;
        new Paint().add(new THREE.BoxGeometry(w, 0.035, 0.17), i % 2 ? BAND : SHIRT, { p: [0, 0, 0.07] }).attach(seg, null, 0.012);
        this.scarf.push({ seg, i, side });
        anchor = seg;
      }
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
    this.shield = new THREE.Mesh(new THREE.SphereGeometry(1.12, 24, 18), shieldMaterial);
    this.shield.position.y = 0.92;
    this.shield.visible = false;
    this.root.add(this.shield);

    const floor = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.8, 36), this.auraMaterial);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.05;
    this.aura.add(floor, this.flames);
    for (let i = 0; i < 7; i++) {
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.5, 5, 1, true), this.auraMaterial);
      const a = (i / 7) * Math.PI * 2;
      flame.position.set(Math.cos(a) * 0.62, 0.36, Math.sin(a) * 0.62);
      this.flames.add(flame);
    }
    this.aura.visible = false;
    this.root.add(this.aura);

    // the top gear wears a ring of cloud behind the shoulders
    this.cloudHalo = new Paint().add(new THREE.TorusGeometry(0.48, 0.065, 12, 36), '#ffffff').attach(this.torso, null, 0.014);
    this.cloudHalo.position.set(0, 0.45, 0.28);
    this.cloudHalo.rotation.x = 0.45;
    this.cloudHalo.visible = false;
  }

  /** Dress for a gear (1-5) with an optional fruit aura on top. */
  setForm(gear: number, fruit: number | null): void {
    if (gear !== this.gear) {
      this.gear = gear;
      const colors = formColors(gear);
      if (this.def) {
        colors.shirt = this.def.color;
        colors.shirtDark = this.def.accent;
        colors.shorts = this.def.accent;
        colors.hair = CREW_HAIR;
      }
      colors.hair = hairColor(this.look, colors.hair);
      const c = new THREE.Color();
      for (const layer of this.layers) {
        const attr = layer.geometry.getAttribute('color') as THREE.BufferAttribute;
        for (const [tint, start, count] of layer.ranges) {
          c.set(colors[tint]);
          for (let i = start; i < start + count; i++) attr.setXYZ(i, c.r, c.g, c.b);
        }
        attr.needsUpdate = true;
      }
      this.brow = colors.hair === '#ffffff' ? '#c9b7a4' : colors.hair;
      this.cloudHalo.visible = gear >= 5;
    }
    const color = fruit ?? (gear >= 5 ? 0xfef08a : gear === 4 ? 0xc084fc : gear >= 2 ? 0xf8fafc : null);
    this.aura.visible = color !== null;
    this.flames.visible = fruit !== null || gear >= 4;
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
    this.squash = 0;
    this.squashVelocity = 0;
    this.wasGrounded = true;
    this.flip.rotation.set(0, 0, 0);
    this.flip.position.set(0, 0.8, 0);
    this.body.rotation.y = this.head.rotation.y = 0;
  }

  private express(expr: Expression): void {
    const tex = faceTexture(expr, this.brow, this.look);
    if (this.faceMat.map !== tex) this.faceMat.map = this.faceMat.emissiveMap = tex;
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
    let shoZL = 0.14;
    let shoZR = 0.14;
    let elbowL = 0.3;
    let elbowR = 0.3;
    let lean = 0;
    let twist = 0;
    let hipY = HIP;
    let rate = 16;
    // waving hello now and then while waiting
    const wave = !p.dressing && p.mode === 'idle' && p.time % 7 < 1.7;
    let expression: Expression = p.time % 3.3 < 0.13 ? 'blink' : 'open';

    if (p.mode === 'idle') {
      const breathe = Math.sin(p.time * 2.2);
      thighL = 0.04;
      thighR = -0.04;
      shoL = shoR = 0.1 + breathe * 0.04;
      shoZL = shoZR = 0.4;
      elbowL = elbowR = 0.45 + breathe * 0.06;
      lean = -0.02 + breathe * 0.015;
      hipY = HIP + breathe * 0.008;
      if (wave) {
        shoR = 0.25;
        shoZR = 2.55 + Math.sin(p.time * 11) * 0.22;
        elbowR = 0.35;
        expression = 'happy';
      }
    } else if (p.mode === 'victory') {
      const hop = Math.abs(Math.sin(p.time * 5));
      shoL = shoR = 2.85;
      shoZL = shoZR = 0.6;
      elbowL = elbowR = 0.25;
      thighL = 0.3 * hop;
      kneeL = kneeR = -0.5 * hop;
      lean = 0.1;
      hipY = HIP + hop * 0.18;
      expression = 'happy';
    } else if (p.mode === 'ko') {
      thighL = 0.9;
      thighR = 0.2;
      kneeL = kneeR = -0.7;
      shoL = 2.2;
      shoR = 1.4;
      shoZL = shoZR = 0.9;
      lean = 0.5;
      expression = 'ko';
    } else if (p.cannon) {
      lean = -0.2;
      shoL = shoR = 3.0;
      thighL = -0.15;
      thighR = -0.3;
      kneeL = kneeR = -0.3;
      expression = 'happy';
    } else if (p.sliding && p.grounded) {
      // turned side-on, so the slide reads from the chase camera instead of hiding under the hat
      twist = 0.95;
      lean = 0.98;
      thighL = 1.55;
      thighR = 1.1;
      kneeL = -0.1;
      kneeR = -1.15;
      shoL = -1.0;
      shoR = 1.7;
      shoZL = 0.9;
      shoZR = 0.55;
      elbowL = 0.15;
      elbowR = 0.6;
      hipY = 0.22;
      rate = 24;
      expression = 'focus';
    } else if (p.diving) {
      lean = -1.25;
      shoL = shoR = 2.9;
      thighL = -0.35;
      thighR = -0.55;
      kneeL = kneeR = -0.4;
      rate = 22;
      expression = 'focus';
    } else if (!p.grounded) {
      if (p.vy > 0) {
        thighL = 1.15;
        thighR = 0.35;
        kneeL = -1.6;
        kneeR = -1.0;
        shoL = 2.3;
        shoR = -0.6;
        shoZL = shoZR = 0.4;
        lean = -0.16;
        expression = 'happy';
      } else {
        thighL = 0.55;
        thighR = -0.05;
        kneeL = -0.75;
        kneeR = -0.3;
        shoL = shoR = 0.5;
        shoZL = shoZR = 1.3;
        lean = -0.08;
      }
    } else {
      const stride = p.dashing ? 1.3 : 1.02;
      thighL = s * stride + 0.12;
      thighR = -s * stride + 0.12;
      kneeL = -Math.max(0.12, c * 1.55);
      kneeR = -Math.max(0.12, -c * 1.55);
      shoL = p.dashing ? -1.25 : -s * 1.15;
      shoR = p.dashing ? -1.25 : s * 1.15;
      shoZL = shoZR = p.dashing ? 0.42 : 0.2;
      elbowL = elbowR = p.dashing ? 0.15 : 1.15;
      lean = -(p.dashing ? 0.55 : 0.18 + Math.min(0.2, p.speed * 0.005));
      hipY = HIP + Math.abs(c) * 0.085;
      rate = 30;
      if (p.dashing) expression = 'focus';
    }
    this.express(p.dressing ? 'open' : expression);

    left.hip.rotation.x = damp(left.hip.rotation.x, thighL, rate, dt);
    right.hip.rotation.x = damp(right.hip.rotation.x, thighR, rate, dt);
    left.knee.rotation.x = damp(left.knee.rotation.x, kneeL, rate, dt);
    right.knee.rotation.x = damp(right.knee.rotation.x, kneeR, rate, dt);
    armL.shoulder.rotation.x = damp(armL.shoulder.rotation.x, shoL, rate, dt);
    armR.shoulder.rotation.x = damp(armR.shoulder.rotation.x, shoR, rate, dt);
    armL.shoulder.rotation.z = damp(armL.shoulder.rotation.z, -shoZL, rate, dt);
    armR.shoulder.rotation.z = damp(armR.shoulder.rotation.z, shoZR, rate, dt);
    armL.elbow.rotation.x = damp(armL.elbow.rotation.x, elbowL, rate, dt);
    armR.elbow.rotation.x = damp(armR.elbow.rotation.x, elbowR, rate, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, lean, 14, dt);
    this.torso.rotation.y = running && p.grounded && !p.sliding ? Math.sin(this.phase) * 0.13 : damp(this.torso.rotation.y, 0, 12, dt);
    this.head.rotation.x = damp(this.head.rotation.x, -lean * 0.65, 12, dt);
    this.head.rotation.y = damp(this.head.rotation.y, -twist * 0.75, 14, dt);
    this.body.rotation.y = damp(this.body.rotation.y, twist, 18, dt);
    this.head.rotation.z = damp(this.head.rotation.z, wave ? 0.12 : 0, 8, dt);
    this.hips.position.y = damp(this.hips.position.y, hipY, 22, dt);
    this.hips.rotation.z = damp(this.hips.rotation.z, THREE.MathUtils.clamp(-p.vx * 0.022, -0.3, 0.3), 10, dt);

    // squash on landing, stretch on take-off, settled by a small spring
    if (running && p.grounded !== this.wasGrounded) this.squashVelocity += p.grounded ? 5.2 : -4.4;
    this.wasGrounded = p.grounded;
    this.squashVelocity += (-this.squash * 190 - this.squashVelocity * 17) * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashVelocity * dt, -0.3, 0.3);
    this.body.scale.set(1 + this.squash * 0.6, 1 - this.squash, 1 + this.squash * 0.6);

    // the scarf streams behind, flapping harder with speed
    const wind = running ? THREE.MathUtils.clamp(p.speed / 40, 0.15, 1) : 0.08;
    for (const { seg, i, side } of this.scarf) {
      const flap = Math.sin(p.time * (8 + p.speed * 0.22) - i * 0.95 + side) * (0.1 + wind * 0.2);
      seg.rotation.x = flap + (1 - wind) * 0.46 - (i === 0 ? lean * 0.8 + p.vy * 0.02 : p.vy * 0.008);
      seg.rotation.y = Math.sin(p.time * 5.3 - i * 0.7 + side) * 0.12 * wind + (i === 0 ? p.vx * 0.02 + side * 0.16 : 0);
    }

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

    this.cloudHalo.rotation.z += dt * 1.1;
    this.aura.rotation.y += dt * 5;
    this.flames.children.forEach((flame, i) => {
      flame.scale.y = 0.75 + 0.45 * Math.abs(Math.sin(p.time * 9 + i * 1.7));
    });
  }

  dispose(): void {
    disposeTree(this.root);
    this.auraMaterial.dispose();
  }
}

const CREW_HAIR = '#4a2b17';
const HEAD = 0.27;
const CREW_HEAD_Y = 0.76;

function wearsCap({ passiveKey }: CrewmateDef) {
  return !['slicer', 'liberation', 'burn'].includes(passiveKey);
}

/** A half-height follower in its own colours; the headgear and tools tell the roles apart. */
export function buildCrewmate(def: CrewmateDef, look = original): THREE.Group {
  const group = new THREE.Group();
  const paint = new Paint();
  const { color, accent } = def;
  const hairShade = hairColor(look, CREW_HAIR);
  const crewFace = faceMaterial('open', hairShade, look);
  head(paint, group, HEAD, CREW_HEAD_Y, crewFace);
  hair(paint, HEAD, CREW_HEAD_Y, hairShade, undefined, wearsCap(def), look.hair);
  paint
    .add(
      lathe([
        [0.001, 0.2],
        [0.15, 0.2],
        [0.192, 0.26],
        [0.196, 0.36],
        [0.168, 0.46],
        [0.09, 0.52],
        [0.001, 0.52],
      ]),
      color,
      { s: [1, 1, 0.86] }
    )
    .add(ring(0.188, 0.026), shade(accent, -0.04), { p: [0, 0.265, 0], r: flat, s: [1, 0.86, 1] });
  for (const s of [-1, 1]) {
    paint
      .add(capsule(0.066, 0.07), '#2b2f4a', { p: [s * 0.085, 0.15, 0] })
      .add(sphere(0.082, 12, 10), BOOT, { p: [s * 0.088, 0.055, -0.025], s: [1, 0.68, 1.4] })
      .add(capsule(0.052, 0.14), color, { p: [s * 0.215, 0.37, 0], r: [0, 0, s * 0.55] })
      .add(sphere(0.062, 10, 8), SKIN, { p: [s * 0.282, 0.26, 0] });
  }

  accessories(paint, group, def, CREW_HEAD_Y);
  paint.attach(group, null, 0.018);
  return group;
}

function accessories(paint: Paint, group: THREE.Group, def: CrewmateDef, y: number) {
  const { color, accent, passiveKey } = def;
  if (passiveKey === 'shield') {
    // a tall round hat with a pair of antlers
    paint
      .add(new THREE.CylinderGeometry(0.34, 0.34, 0.045, 24), shade(color, -0.1), { p: [0, y + 0.17, 0.02] })
      .add(
        lathe([
          [0.285, 0],
          [0.3, 0.12],
          [0.27, 0.23],
          [0.17, 0.3],
          [0.001, 0.32],
        ]),
        color,
        { p: [0, y + 0.18, 0.02] }
      )
      .add(ring(0.295, 0.024), '#ffffff', { p: [0, y + 0.22, 0.02], r: flat });
    for (const s of [-1, 1]) {
      paint
        .add(capsule(0.032, 0.24), accent, { p: [s * 0.36, y + 0.36, 0.02], r: [0, 0, -s * 0.75] })
        .add(capsule(0.026, 0.12), accent, { p: [s * 0.47, y + 0.39, 0.02], r: [0, 0, -s * 1.7] })
        .add(capsule(0.024, 0.1), accent, { p: [s * 0.38, y + 0.49, 0.02], r: [0, 0, s * 0.1] });
    }
  } else if (passiveKey === 'slicer') {
    // a sheathed katana across the hip
    const tilt: Place['r'] = [1.05, 0, -0.2];
    paint
      .add(capsule(0.03, 0.62), accent, { p: [0.27, 0.27, 0.12], r: tilt })
      .add(new THREE.CylinderGeometry(0.075, 0.075, 0.025, 16), GOLD, { p: [0.2, 0.44, -0.18], r: tilt })
      .add(capsule(0.028, 0.17), '#f1f5f9', { p: [0.17, 0.5, -0.29], r: tilt })
      .add(ring(0.032, 0.012), accent, { p: [0.17, 0.5, -0.29], r: [1.05 + Math.PI / 2, 0, -0.2] })
      .add(sphere(0.036, 8, 6), GOLD, { p: [0.147, 0.56, -0.39] });
  } else if (passiveKey === 'liberation' || passiveKey === 'burn') {
    const halo = new THREE.Mesh(ring(0.25, 0.035), new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.5) }));
    halo.position.set(0, y + 0.42, 0.04);
    halo.rotation.x = Math.PI / 2 + 0.25;
    group.add(halo);
  } else {
    paint
      .add(new THREE.SphereGeometry(0.308, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.46), accent, { p: [0, y + 0.06, 0.02], s: [1.06, 0.98, 1.02] })
      .add(ring(0.309, 0.033), shade(accent, -0.14), { p: [0, y + 0.1, 0.008], r: flat, s: [1.05, 1.01, 1] })
      .add(sphere(0.045, 10, 8), shade(accent, -0.14), { p: [0, y + 0.36, 0.02] });
  }
}

/**
 * Cel-shading kit: banded toon materials, inked "inverted hull" outlines, and a part builder that
 * welds many coloured primitives into one mesh (one draw call) plus one outline.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function makeGradient(levels: number[]): THREE.DataTexture {
  const tex = new THREE.DataTexture(Uint8Array.from(levels), levels.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Three soft bands: shadow, mid, lit. */
export const GRADIENT = makeGradient([105, 175, 255]);

export const INK = 0x1b1024;

/** Mark a cached material so disposing one view does not free it for the others. */
export function shared<T extends THREE.Material>(material: T): T {
  material.userData.shared = true;
  return material;
}

/** Shared, vertex-coloured toon material for welded scenery and characters. */
export const PAINTED = shared(new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: GRADIENT }));

const toonCache = new Map<string, THREE.MeshToonMaterial>();

export function toon(color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation = 0x000000, intensity = 1): THREE.MeshToonMaterial {
  const key = `${new THREE.Color(color).getHex()}|${new THREE.Color(emissive).getHex()}|${intensity}`;
  let m = toonCache.get(key);
  if (!m) {
    m = shared(new THREE.MeshToonMaterial({ color, emissive, emissiveIntensity: intensity, gradientMap: GRADIENT }));
    toonCache.set(key, m);
  }
  return m;
}

/** Unlit, over-bright colour that blooms. */
export function glow(color: THREE.ColorRepresentation, boost = 1.6): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ toneMapped: true });
  m.color.set(color).multiplyScalar(boost);
  return m;
}

const outlineCache = new Map<string, THREE.MeshBasicMaterial>();

export function outlineMaterial(thickness: number, color: THREE.ColorRepresentation = INK): THREE.MeshBasicMaterial {
  const key = `${thickness}|${new THREE.Color(color).getHex()}`;
  let m = outlineCache.get(key);
  if (!m) {
    m = shared(new THREE.MeshBasicMaterial({ color, side: THREE.BackSide }));
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uThickness = { value: thickness };
      shader.vertexShader = `attribute vec3 outlineNormal;\nuniform float uThickness;\n${shader.vertexShader}`.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  transformed += outlineNormal * uThickness;'
      );
    };
    m.customProgramCacheKey = () => 'ink-outline';
    outlineCache.set(key, m);
  }
  return m;
}

/** Normals averaged per position, so hard-edged boxes still get a closed outline. */
export function addOutlineNormals(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.getAttribute('position').array;
  const nrm = geo.getAttribute('normal').array;
  const count = pos.length / 3;
  // open-addressed hash of positions snapped to 1/1000 of a unit (this runs while chunks stream in)
  let size = 16;
  while (size < count * 2) size *= 2;
  const slots = new Int32Array(size).fill(-1);
  const snapped = new Int32Array(count * 3);
  const owner = new Int32Array(count);
  const sums = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    const x = (snapped[k] = Math.round(pos[k] * 1000));
    const y = (snapped[k + 1] = Math.round(pos[k + 1] * 1000));
    const z = (snapped[k + 2] = Math.round(pos[k + 2] * 1000));
    let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1);
    let j = slots[h];
    while (j !== -1 && (snapped[j * 3] !== x || snapped[j * 3 + 1] !== y || snapped[j * 3 + 2] !== z)) {
      h = (h + 1) & (size - 1);
      j = slots[h];
    }
    if (j === -1) slots[h] = j = i;
    owner[i] = j;
    sums[j * 3] += nrm[k];
    sums[j * 3 + 1] += nrm[k + 1];
    sums[j * 3 + 2] += nrm[k + 2];
  }
  const out = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const j = owner[i] * 3;
    const l = Math.hypot(sums[j], sums[j + 1], sums[j + 2]) || 1;
    out[i * 3] = sums[j] / l;
    out[i * 3 + 1] = sums[j + 1] / l;
    out[i * 3 + 2] = sums[j + 2] / l;
  }
  geo.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
  return geo;
}

const templates = new Map<string, THREE.BufferGeometry>();

/** A primitive reduced to what gets welded, built once per size: deck tiles and posts repeat endlessly. */
function template(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let geo = templates.get(key);
  if (geo) return geo;
  const source = make();
  const flat = source.index ? source.toNonIndexed() : source;
  // a plain geometry: cloning a primitive subclass would rebuild its default shape first
  geo = new THREE.BufferGeometry();
  geo.setAttribute('position', flat.getAttribute('position'));
  geo.setAttribute('normal', flat.getAttribute('normal'));
  // randomly sized scenery would otherwise grow the cache without limit
  if (templates.size >= 600) templates.clear();
  templates.set(key, geo);
  return geo;
}

export interface Place {
  p?: [number, number, number];
  r?: [number, number, number];
  s?: [number, number, number] | number;
}

const tmpMatrix = new THREE.Matrix4();
const tmpQuat = new THREE.Quaternion();
const tmpEuler = new THREE.Euler();
const tmpColor = new THREE.Color();

/** Collects coloured primitives and welds them. */
export class Parts {
  private readonly geos: THREE.BufferGeometry[] = [];

  add(source: THREE.BufferGeometry, color: THREE.ColorRepresentation, at: Place = {}): this {
    const geo = source.index ? source.toNonIndexed() : source.clone();
    for (const name of Object.keys(geo.attributes)) {
      if (name !== 'position' && name !== 'normal') geo.deleteAttribute(name);
    }
    const [sx, sy, sz] = typeof at.s === 'number' ? [at.s, at.s, at.s] : (at.s ?? [1, 1, 1]);
    tmpQuat.setFromEuler(tmpEuler.set(...(at.r ?? [0, 0, 0])));
    tmpMatrix.compose(new THREE.Vector3(...(at.p ?? [0, 0, 0])), tmpQuat, new THREE.Vector3(sx, sy, sz));
    geo.applyMatrix4(tmpMatrix);
    tmpColor.set(color);
    const n = geo.getAttribute('position').count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.geos.push(geo);
    return this;
  }

  box(w: number, h: number, d: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, r?: [number, number, number]): this {
    return this.add(template(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), color, { p: [x, y, z], r });
  }

  round(w: number, h: number, d: number, radius: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, r?: [number, number, number]): this {
    return this.add(template(`r${w},${h},${d},${radius}`, () => new RoundedBoxGeometry(w, h, d, 2, radius)), color, { p: [x, y, z], r });
  }

  cyl(top: number, bottom: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, seg = 10, r?: [number, number, number]): this {
    return this.add(template(`c${top},${bottom},${h},${seg}`, () => new THREE.CylinderGeometry(top, bottom, h, seg)), color, { p: [x, y, z], r });
  }

  cone(radius: number, h: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, seg = 9, r?: [number, number, number]): this {
    return this.add(template(`n${radius},${h},${seg}`, () => new THREE.ConeGeometry(radius, h, seg)), color, { p: [x, y, z], r });
  }

  ball(radius: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, s?: [number, number, number], seg = 12): this {
    return this.add(template(`s${radius},${seg}`, () => new THREE.SphereGeometry(radius, seg, Math.max(6, Math.round(seg * 0.75)))), color, { p: [x, y, z], s });
  }

  torus(radius: number, tube: number, color: THREE.ColorRepresentation, x = 0, y = 0, z = 0, r?: [number, number, number], arc = Math.PI * 2): this {
    return this.add(template(`t${radius},${tube},${arc}`, () => new THREE.TorusGeometry(radius, tube, 8, 24, arc)), color, { p: [x, y, z], r });
  }

  get empty(): boolean {
    return this.geos.length === 0;
  }

  geometry(withOutline = true): THREE.BufferGeometry {
    const merged = mergeGeometries(this.geos, false)!;
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    if (withOutline) addOutlineNormals(merged);
    merged.computeBoundingSphere();
    return merged;
  }

  /** Weld into a painted mesh, with an ink outline when `outline` > 0. */
  build(outline = 0.035, opts: { cast?: boolean; receive?: boolean; material?: THREE.Material } = {}): THREE.Group {
    const group = new THREE.Group();
    if (this.empty) return group;
    const geo = this.geometry(outline > 0);
    const mesh = new THREE.Mesh(geo, opts.material ?? PAINTED);
    mesh.castShadow = opts.cast ?? true;
    mesh.receiveShadow = opts.receive ?? false;
    group.add(mesh);
    if (outline > 0) {
      const ink = new THREE.Mesh(geo, outlineMaterial(outline));
      ink.name = 'ink';
      group.add(ink);
    }
    return group;
  }
}

/** Free the geometries of a subtree, and any material that is not a cached, shared one. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh && !(o as THREE.Points).isPoints) return;
    mesh.geometry?.dispose();
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (m && !m.userData.shared) m.dispose();
    if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose();
  });
}

/** Deterministic pseudo-random for decoration (does not touch gameplay RNG). */
export function scatter(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shade(color: THREE.ColorRepresentation, amount: number): number {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl, THREE.SRGBColorSpace);
  c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amount)), THREE.SRGBColorSpace);
  return c.getHex();
}

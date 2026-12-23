/** Particles, ambient weather, speed trail, shockwaves, floating numbers and speed lines. */
import * as THREE from 'three';
import { DISPLAY_FONT } from './signs';
import type { SagaConfig } from '../types';
import { scatter } from './toon';

const VERTEX = /* glsl */ `
  attribute vec3 tint;
  attribute float size;
  attribute float alpha;
  uniform float uScale;
  varying vec3 vTint;
  varying float vAlpha;
  void main() {
    vTint = tint;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(size * uScale / max(1.0, -mv.z), 90.0);
  }`;

const FRAGMENT = /* glsl */ `
  varying vec3 vTint;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.34, d) * vAlpha;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** A fixed pool of point sprites. */
class Cloud {
  readonly points: THREE.Points;
  readonly scale = { value: 600 };
  private readonly pos: Float32Array;
  private readonly tint: Float32Array;
  private readonly size: Float32Array;
  private readonly alpha: Float32Array;
  private readonly vel: Float32Array;
  private readonly life: Float32Array;
  private readonly max: Float32Array;
  private readonly base: Float32Array;
  private readonly gravity: Float32Array;
  private next = 0;

  constructor(
    private readonly count: number,
    blending: THREE.Blending
  ) {
    this.pos = new Float32Array(count * 3);
    this.tint = new Float32Array(count * 3);
    this.size = new Float32Array(count);
    this.alpha = new Float32Array(count);
    this.vel = new Float32Array(count * 3);
    this.life = new Float32Array(count);
    this.max = new Float32Array(count);
    this.base = new Float32Array(count);
    this.gravity = new Float32Array(count);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      uniforms: { uScale: this.scale },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, color: THREE.Color, size: number, life: number, gravity: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.count;
    this.pos.set([x, y, z], i * 3);
    this.vel.set([vx, vy, vz], i * 3);
    this.tint.set([color.r, color.g, color.b], i * 3);
    this.base[i] = size;
    this.life[i] = life;
    this.max[i] = life;
    this.gravity[i] = gravity;
  }

  update(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.max[i]);
      this.vel[i * 3 + 1] -= this.gravity[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.min(1, k * 1.8);
      this.size[i] = this.base[i] * (0.45 + 0.55 * k);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.tint.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }

  clear(): void {
    this.life.fill(0);
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}

interface WeatherStyle {
  color: string;
  size: number;
  /** Fall speed (negative rises) and sideways drift. */
  fall: number;
  drift: number;
  sway: number;
  additive: boolean;
  alpha: number;
  count: number;
}

const WEATHER: Record<number, WeatherStyle> = {
  1: { color: '#ffffff', size: 0.11, fall: 0.5, drift: 1.2, sway: 0.7, additive: false, alpha: 0.75, count: 160 },
  2: { color: '#f3d08a', size: 0.1, fall: 0.3, drift: 9, sway: 0.4, additive: false, alpha: 0.7, count: 420 },
  3: { color: '#ffffff', size: 0.55, fall: 0.1, drift: 2.2, sway: 0.5, additive: false, alpha: 0.32, count: 130 },
  4: { color: '#cdefff', size: 0.09, fall: 17, drift: 3, sway: 0, additive: true, alpha: 0.6, count: 380 },
  5: { color: '#d8c4ff', size: 0.26, fall: -0.9, drift: 0.3, sway: 0.9, additive: true, alpha: 0.42, count: 150 },
  6: { color: '#ff8a2a', size: 0.14, fall: -1.7, drift: 1.4, sway: 1.2, additive: true, alpha: 0.95, count: 260 },
  7: { color: '#dffbff', size: 0.13, fall: 1.6, drift: 0.8, sway: 1.1, additive: false, alpha: 0.85, count: 260 },
  8: { color: '#ff9fc4', size: 0.19, fall: 1.1, drift: 1.5, sway: 1.4, additive: false, alpha: 0.85, count: 190 },
  9: { color: '#ffc2da', size: 0.17, fall: 1.3, drift: 2.2, sway: 1.6, additive: false, alpha: 0.95, count: 250 },
  10: { color: '#ffd76a', size: 0.15, fall: -0.5, drift: 0.4, sway: 1.0, additive: true, alpha: 0.9, count: 190 },
};

const BOX = { x: 26, y: 15, z: 54 };

class Weather {
  points: THREE.Points | null = null;
  private style: WeatherStyle = WEATHER[1];
  private seeds: Float32Array = new Float32Array(0);
  readonly scale = { value: 600 };

  apply(saga: SagaConfig, density: number): void {
    this.dispose();
    const style = WEATHER[saga.sagaId] ?? WEATHER[1];
    this.style = style;
    const count = Math.round(style.count * density);
    const rand = scatter(saga.sagaId * 7);
    const pos = new Float32Array(count * 3);
    const tint = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const alpha = new Float32Array(count);
    this.seeds = new Float32Array(count * 4);
    const color = new THREE.Color(style.color);
    for (let i = 0; i < count; i++) {
      this.seeds.set([rand(), rand(), rand(), rand()], i * 4);
      tint.set([color.r, color.g, color.b], i * 3);
      size[i] = style.size * (0.6 + rand() * 0.8);
      alpha[i] = style.alpha * (0.5 + rand() * 0.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: { uScale: this.scale },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: style.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, material);
    this.points.frustumCulled = false;
  }

  update(t: number, centerZ: number): void {
    if (!this.points) return;
    const { fall, drift, sway } = this.style;
    const attr = this.points.geometry.attributes.position as THREE.BufferAttribute;
    const pos = attr.array as Float32Array;
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    for (let i = 0; i < pos.length / 3; i++) {
      const a = this.seeds[i * 4];
      const b = this.seeds[i * 4 + 1];
      const c = this.seeds[i * 4 + 2];
      const d = this.seeds[i * 4 + 3];
      pos[i * 3] = wrap(a * BOX.x * 2 + t * drift * (0.6 + d) + Math.sin(t * 1.7 + d * 30) * sway, BOX.x * 2) - BOX.x;
      pos[i * 3 + 1] = wrap(b * BOX.y - t * fall * (0.6 + d), BOX.y) - 1;
      // fixed in the world along z so the runner moves through it
      pos[i * 3 + 2] = centerZ + 12 - wrap(c * BOX.z + centerZ, BOX.z);
    }
    attr.needsUpdate = true;
  }

  dispose(): void {
    if (!this.points) return;
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
    this.points = null;
  }
}

const TRAIL = 22;

export class Effects {
  readonly group = new THREE.Group();
  private readonly soft: Cloud;
  private readonly bright: Cloud;
  private readonly weather = new Weather();
  private readonly color = new THREE.Color();
  private readonly trail: THREE.Mesh;
  private readonly trailPoints: THREE.Vector3[] = [];
  private trailStrength = 0;
  private readonly rings: { mesh: THREE.Mesh; age: number; max: number }[] = [];
  private readonly texts: { sprite: THREE.Sprite; age: number }[] = [];
  private readonly textTextures = new Map<string, THREE.CanvasTexture>();
  private readonly lines = new THREE.Group();

  constructor(private readonly budget: number) {
    this.soft = new Cloud(budget, THREE.NormalBlending);
    this.bright = new Cloud(budget, THREE.AdditiveBlending);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(TRAIL * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const index: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(index);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    this.trail.frustumCulled = false;

    for (let i = 0; i < 6; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.75, 1, 40),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      this.rings.push({ mesh, age: 1, max: 1 });
      this.group.add(mesh);
    }
    for (let i = 0; i < 8; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false, depthTest: false }));
      sprite.visible = false;
      sprite.renderOrder = 10;
      this.texts.push({ sprite, age: 9 });
      this.group.add(sprite);
    }
    const lineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
    const lineGeo = new THREE.BoxGeometry(0.05, 0.05, 5);
    const rand = scatter(3);
    for (let i = 0; i < 22; i++) {
      const line = new THREE.Mesh(lineGeo, lineMaterial);
      const a = rand() * Math.PI * 2;
      const r = 5 + rand() * 7;
      line.position.set(Math.cos(a) * r, Math.abs(Math.sin(a)) * r * 0.7 + 1, -rand() * 40);
      this.lines.add(line);
    }
    this.lines.visible = false;
    this.group.add(this.soft.points, this.bright.points, this.trail, this.lines);
  }

  applySaga(saga: SagaConfig): void {
    this.weather.apply(saga, this.budget > 400 ? 1 : 0.45);
    if (this.weather.points) this.group.add(this.weather.points);
  }

  resize(height: number, fov: number): void {
    const scale = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.soft.scale.value = this.bright.scale.value = this.weather.scale.value = scale;
  }

  burst(x: number, y: number, z: number, hex: number, count: number, opts: { speed?: number; up?: number; size?: number; life?: number; gravity?: number; bright?: boolean } = {}): void {
    const { speed = 5, up = 4, size = 0.28, life = 0.55, gravity = 14, bright = true } = opts;
    const target = bright ? this.bright : this.soft;
    this.color.set(hex);
    if (bright) this.color.multiplyScalar(1.5);
    const n = this.budget > 400 ? count : Math.ceil(count * 0.6);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      target.emit(x, y, z, Math.cos(a) * s, up * (0.3 + Math.random()), Math.sin(a) * s, this.color, size * (0.7 + Math.random() * 0.7), life * (0.6 + Math.random() * 0.7), gravity);
    }
  }

  /** Single drifting puff (running dust, sparks, steam). */
  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, hex: number, size: number, life: number, bright = false): void {
    this.color.set(hex);
    (bright ? this.bright : this.soft).emit(x, y, z, vx, vy, vz, this.color, size, life, bright ? 0 : -0.6);
  }

  shockwave(x: number, y: number, z: number, hex: number, radius: number): void {
    const ring = this.rings.reduce((a, b) => (a.age / a.max > b.age / b.max ? a : b));
    ring.age = 0;
    ring.max = 0.45;
    ring.mesh.userData.radius = radius;
    ring.mesh.position.set(x, y + 0.08, z);
    (ring.mesh.material as THREE.MeshBasicMaterial).color.set(hex).multiplyScalar(1.6);
    ring.mesh.visible = true;
  }

  floatText(text: string, color: string, x: number, y: number, z: number): void {
    const key = `${text}|${color}`;
    let tex = this.textTextures.get(key);
    if (!tex) {
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      ctx.font = `60px ${DISPLAY_FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 12;
      ctx.strokeStyle = '#1b1024';
      ctx.strokeText(text, 256, 48, 488);
      ctx.fillStyle = color;
      ctx.fillText(text, 256, 48, 488);
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      this.textTextures.set(key, tex);
    }
    const slot = this.texts.reduce((a, b) => (a.age > b.age ? a : b));
    slot.age = 0;
    const material = slot.sprite.material;
    material.map = tex;
    material.needsUpdate = true;
    slot.sprite.position.set(x, y, z);
    slot.sprite.visible = true;
  }

  /** Ribbon behind the runner; strength 0 lets it fade away. */
  setTrail(x: number, y: number, z: number, strength: number, hex: number, dt: number): void {
    this.trailStrength += (strength - this.trailStrength) * (1 - Math.exp(-10 * dt));
    const head = this.trailPoints.length >= TRAIL ? this.trailPoints.pop()! : new THREE.Vector3();
    head.set(x, y, z);
    this.trailPoints.unshift(head);
    this.trail.visible = this.trailStrength > 0.02;
    if (!this.trail.visible) return;
    const pos = this.trail.geometry.attributes.position as THREE.BufferAttribute;
    const col = this.trail.geometry.attributes.color as THREE.BufferAttribute;
    this.color.set(hex);
    for (let i = 0; i < TRAIL; i++) {
      const p = this.trailPoints[Math.min(i, this.trailPoints.length - 1)];
      const k = 1 - i / (TRAIL - 1);
      const half = 0.62 * k;
      pos.setXYZ(i * 2, p.x, p.y + half, p.z + 0.25);
      pos.setXYZ(i * 2 + 1, p.x, p.y - half, p.z + 0.25);
      const f = k * k * this.trailStrength * 0.8;
      col.setXYZ(i * 2, this.color.r * f, this.color.g * f, this.color.b * f);
      col.setXYZ(i * 2 + 1, this.color.r * f, this.color.g * f, this.color.b * f);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  setSpeedLines(x: number, z: number, speed: number, on: boolean, dt: number): void {
    this.lines.visible = on;
    if (!on) return;
    this.lines.position.set(x, 0, z);
    for (const line of this.lines.children) {
      line.position.z += speed * 1.4 * dt;
      if (line.position.z > 8) line.position.z -= 48;
    }
  }

  update(dt: number, time: number, centerZ: number): void {
    this.soft.update(dt);
    this.bright.update(dt);
    this.weather.update(time, centerZ);
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.age += dt;
      const k = r.age / r.max;
      if (k >= 1) {
        r.mesh.visible = false;
        continue;
      }
      r.mesh.scale.setScalar(0.4 + k * (r.mesh.userData.radius as number));
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.8;
    }
    for (const t of this.texts) {
      if (!t.sprite.visible) continue;
      t.age += dt;
      if (t.age > 0.8) {
        t.sprite.visible = false;
        continue;
      }
      t.sprite.position.y += dt * 2.6;
      const s = Math.min(1, t.age * 9) * 1.5;
      t.sprite.scale.set(s * 3.2, s * 0.6, 1);
      t.sprite.material.opacity = Math.min(1, (0.8 - t.age) * 3);
    }
  }

  clear(): void {
    this.soft.clear();
    this.bright.clear();
    this.trailPoints.length = 0;
    this.trailStrength = 0;
    this.trail.visible = false;
    for (const r of this.rings) r.mesh.visible = false;
    for (const t of this.texts) t.sprite.visible = false;
  }

  dispose(): void {
    this.soft.dispose();
    this.bright.dispose();
    this.weather.dispose();
    this.trail.geometry.dispose();
    (this.trail.material as THREE.Material).dispose();
    for (const r of this.rings) {
      r.mesh.geometry.dispose();
      (r.mesh.material as THREE.Material).dispose();
    }
    for (const t of this.texts) t.sprite.material.dispose();
    for (const tex of this.textTextures.values()) tex.dispose();
    const line = this.lines.children[0] as THREE.Mesh | undefined;
    line?.geometry.dispose();
    (line?.material as THREE.Material | undefined)?.dispose();
  }
}

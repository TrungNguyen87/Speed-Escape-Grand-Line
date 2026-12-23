/** The sky dome: a three-stop gradient, a sun, stars, painted cumulus banks and far-off ridges. */
import * as THREE from 'three';
import type { SagaConfig } from '../types';

export interface SkyLook {
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  cloudColor: THREE.Color;
  cloudCover: number;
  stars: number;
}

/** Per-saga time of day. */
export function skyLook(saga: SagaConfig): SkyLook {
  const table: [number, number, number, string, string, number, number][] = [
    // sun x, y, z, sun colour, cloud colour, cloud cover, stars
    [-0.35, 0.45, -0.82, '#fff1c2', '#ffffff', 0.6, 0],
    [0.3, 0.28, -0.91, '#ffd27a', '#fff6de', 0.35, 0],
    [-0.2, 0.55, -0.81, '#fffbe0', '#ffffff', 0.8, 0],
    [0.45, 0.38, -0.8, '#f2fbff', '#ffffff', 0.65, 0],
    [-0.5, 0.3, -0.81, '#e9d5ff', '#cbb3ea', 0.55, 0.8],
    [0.15, 0.14, -0.98, '#ffb36b', '#ffb79c', 0.65, 0.15],
    [-0.4, 0.33, -0.85, '#d9fbff', '#d4fff4', 0.55, 0],
    [0.35, 0.24, -0.9, '#ffd6e0', '#ffe3ea', 0.7, 0.1],
    [-0.1, 0.3, -0.95, '#fff0b8', '#e98bb0', 0.55, 0.9],
    [0.0, 0.16, -0.99, '#ffe08a', '#ffe1b8', 0.6, 0.6],
  ];
  const [x, y, z, sun, cloud, cover, stars] = table[(saga.sagaId - 1) % table.length];
  return {
    sunDir: new THREE.Vector3(x, y, z).normalize(),
    sunColor: new THREE.Color(sun),
    cloudColor: new THREE.Color(cloud),
    cloudCover: cover,
    stars,
  };
}

export class Sky {
  readonly mesh: THREE.Mesh;
  private readonly uniforms = {
    uTop: { value: new THREE.Color() },
    uHorizon: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunColor: { value: new THREE.Color() },
    uCloud: { value: new THREE.Color() },
    uCover: { value: 0.5 },
    uStars: { value: 0 },
    uRidges: { value: 1 },
    uTime: { value: 0 },
    uFog: { value: new THREE.Color() },
  };

  constructor() {
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main() {
          vDir = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          gl_Position.z = gl_Position.w * 0.9999;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uTop, uHorizon, uSunDir, uSunColor, uCloud, uFog;
        uniform float uCover, uStars, uRidges, uTime;
        varying vec3 vDir;
        const float PI = 3.14159265;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float smin(float a, float b, float k) {
          float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
          return mix(b, a, h) - k * h * (1.0 - h);
        }

        // A bank of flat-bottomed cumulus around the compass. Returns (signed distance, height in cloud).
        vec2 bank(float az, float el, float count, float base, float size, float seed) {
          float width = 2.0 * PI / count;
          float index = floor((az + PI) / width);
          vec2 best = vec2(1.0, 0.0);
          for (int j = -1; j <= 1; j++) {
            float c = mod(index + float(j), count);
            if (hash(vec2(c, seed)) > uCover + 0.15) continue;
            float centre = -PI + (index + float(j) + 0.5 + (hash(vec2(c, seed + 1.0)) - 0.5) * 0.6) * width;
            float s = size * (0.6 + 0.8 * hash(vec2(c, seed + 2.0)));
            float floorY = base + 0.035 * hash(vec2(c, seed + 3.0));
            float d = 1.0;
            for (int k = 0; k < 5; k++) {
              float fk = float(k);
              float jitter = hash(vec2(c * 7.0 + fk, seed + 4.0));
              float middle = 1.0 - abs(fk - 2.0) * 0.5;
              vec2 at = vec2(centre + (fk - 2.0) * s * 0.78 + (jitter - 0.5) * s * 0.3, floorY + s * (0.1 + 0.6 * middle * (0.6 + jitter)));
              float daz = mod(az - at.x + PI, 2.0 * PI) - PI;
              d = smin(d, length(vec2(daz, el - at.y)) - s * (0.45 + 0.4 * middle), s * 0.12);
            }
            d = max(d, floorY - el);
            if (d < best.x) best = vec2(d, (el - floorY) / (s * 1.5));
          }
          return best;
        }

        vec3 paintCloud(vec3 col, vec2 cloud, float sun, float fade) {
          float aa = fwidth(cloud.x) * 1.2 + 0.0005;
          float alpha = 1.0 - smoothstep(-aa, aa, cloud.x);
          if (alpha <= 0.0) return col;
          vec3 shade = mix(uCloud, mix(uHorizon, uTop, 0.55), 0.38);
          vec3 lit = mix(shade, uCloud * 1.08, smoothstep(0.18, 0.34, cloud.y + (noise(vDir.xy * 46.0) - 0.5) * 0.12));
          lit = mix(lit, uCloud * 1.18, smoothstep(0.55, 0.72, cloud.y));
          lit += uSunColor * pow(sun, 5.0) * 0.35;
          return mix(col, lit, alpha * fade);
        }

        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          float az = atan(d.x, -d.z);
          vec3 middle = mix(uHorizon, uTop, 0.42);
          vec3 col = mix(uHorizon, middle, smoothstep(0.0, 0.16, h));
          col = mix(col, uTop, smoothstep(0.1, 0.62, h));

          float sun = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (smoothstep(0.9986, 0.9991, sun) * 1.8 + pow(sun, 120.0) * 0.4 + pow(sun, 9.0) * 0.16);

          if (uStars > 0.0 && h > 0.08) {
            vec2 cell = floor(vec2(az * 110.0, h * 190.0));
            float s = step(0.993, hash(cell)) * smoothstep(0.08, 0.35, h);
            col += vec3(s * uStars * (0.65 + 0.35 * sin(uTime * 2.0 + hash(cell.yx) * 40.0)));
          }

          if (h > -0.02 && h < 0.6) {
            col = paintCloud(col, bank(az + uTime * 0.006, h, 9.0, 0.17, 0.034, 40.0), sun, 0.9);
            col = paintCloud(col, bank(az + uTime * 0.003, h, 11.0, 0.012, 0.062, 7.0), sun, 1.0);
          }

          // distant ridges standing on the horizon
          if (uRidges > 0.0 && h > -0.03 && h < 0.06) {
            float ridge = 0.004 + 0.075 * max(0.0, noise(vec2(az * 6.0, 2.0)) * 0.7 + noise(vec2(az * 19.0, 9.0)) * 0.3 - 0.52);
            float edge = fwidth(h) + 0.0006;
            col = mix(col, mix(uFog, uTop, 0.34), (1.0 - smoothstep(ridge - edge, ridge + edge, h)) * step(0.0045, ridge) * 0.85);
          }

          col = mix(col, uFog, exp(-max(h, 0.0) * 34.0) * 0.72);
          col = mix(col, uFog, smoothstep(0.0, -0.05, h));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 18), material);
    this.mesh.scale.setScalar(4);
    this.mesh.renderOrder = -100;
    this.mesh.frustumCulled = false;
  }

  apply(saga: SagaConfig, look: SkyLook): void {
    this.uniforms.uTop.value.set(saga.palette.skyTop);
    this.uniforms.uHorizon.value.set(saga.palette.skyBottom);
    this.uniforms.uSunDir.value.copy(look.sunDir);
    this.uniforms.uSunColor.value.copy(look.sunColor);
    this.uniforms.uCloud.value.copy(look.cloudColor);
    this.uniforms.uCover.value = look.cloudCover;
    this.uniforms.uStars.value = look.stars;
    this.uniforms.uRidges.value = saga.sagaId === 3 ? 0 : 1;
    this.uniforms.uFog.value.set(saga.palette.fogColor);
  }

  update(time: number, camera: THREE.Camera): void {
    this.uniforms.uTime.value = time;
    this.mesh.position.copy(camera.position);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

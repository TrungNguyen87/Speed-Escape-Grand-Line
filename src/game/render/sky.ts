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
    [-0.35, 0.42, -0.84, '#fff1c2', '#ffffff', 0.45, 0],
    [0.3, 0.2, -0.93, '#ffd27a', '#fff0c9', 0.3, 0],
    [-0.2, 0.55, -0.81, '#fffbe0', '#ffffff', 0.45, 0],
    [0.45, 0.38, -0.8, '#f2fbff', '#e8fbff', 0.55, 0],
    [-0.5, 0.3, -0.81, '#e9d5ff', '#8b7ab8', 0.6, 0.8],
    [0.15, 0.16, -0.97, '#ff8a4c', '#7a1f1f', 0.75, 0.15],
    [-0.4, 0.33, -0.85, '#d9fbff', '#a5f3fc', 0.5, 0],
    [0.35, 0.24, -0.9, '#ffd6e0', '#ffc2d1', 0.55, 0.1],
    [-0.1, 0.34, -0.93, '#fff0b8', '#7e3aa8', 0.55, 1],
    [0.0, 0.2, -0.98, '#ffe08a', '#ffd9a0', 0.45, 0.6],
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
        uniform float uCover, uStars, uTime;
        varying vec3 vDir;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0, a = 0.5;
          for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
          return v;
        }
        void main() {
          vec3 d = normalize(vDir);
          float h = d.y;
          vec3 col = mix(uHorizon, uTop, pow(clamp(h, 0.0, 1.0), 0.55));
          col = mix(col, uHorizon * 0.75, clamp(-h * 6.0, 0.0, 1.0));

          float sun = max(dot(d, uSunDir), 0.0);
          col += uSunColor * (smoothstep(0.9985, 0.9992, sun) * 2.2 + pow(sun, 90.0) * 0.45 + pow(sun, 8.0) * 0.18);

          if (uStars > 0.0 && h > 0.05) {
            vec2 cell = floor(vec2(atan(d.x, d.z) * 90.0, h * 160.0));
            float s = step(0.992, hash(cell)) * smoothstep(0.05, 0.35, h);
            col += vec3(s * uStars * (0.6 + 0.4 * sin(uTime * 2.0 + hash(cell.yx) * 40.0)));
          }

          // two banded cloud layers, anime style
          vec2 uv = d.xz / (abs(h) + 0.18);
          float n = fbm(uv * 1.4 + vec2(uTime * 0.012, 0.0));
          float cover = smoothstep(1.0 - uCover * 0.72, 1.04 - uCover * 0.72, n);
          float core = smoothstep(1.07 - uCover * 0.72, 1.11 - uCover * 0.72, n);
          float fade = smoothstep(0.015, 0.16, h) * (1.0 - smoothstep(0.55, 0.9, h) * 0.6);
          vec3 cloud = mix(uCloud * 0.82 + uHorizon * 0.18, uCloud * 1.12, core);
          cloud += uSunColor * pow(sun, 6.0) * 0.35;
          col = mix(col, cloud, cover * fade * 0.92);
          col = mix(col, uFog, exp(-max(h, 0.0) * 22.0) * 0.92);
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

/**
 * Stylised sea (or sand sea, or cloud sea): summed Gerstner waves in world space, banded colour,
 * foam on the crests and around the bridge pillars.
 */
import * as THREE from 'three';
import type { SagaConfig } from '../types';
import type { SkyLook } from './sky';

export const SEA_LEVEL = -6.2;

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly uniforms;

  constructor(segments: number) {
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uAmp: { value: 1 },
        uSpeed: { value: 1 },
        uShallow: { value: new THREE.Color() },
        uDeep: { value: new THREE.Color() },
        uFoam: { value: new THREE.Color('#ffffff') },
        uSky: { value: new THREE.Color() },
        uSun: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uGlint: { value: 1 },
      },
    ]);
    const material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      fog: true,
      vertexShader: /* glsl */ `
        uniform float uTime, uAmp, uSpeed;
        varying vec3 vWorld;
        varying vec3 vNormal2;
        varying float vHeight;
        #include <fog_pars_vertex>
        void wave(vec2 dir, float len, float steep, float speed, vec2 p, inout vec3 off, inout vec3 tangent, inout vec3 binormal) {
          float k = 6.2831853 / len;
          vec2 d = normalize(dir);
          float f = k * (dot(d, p) - speed * uTime * uSpeed);
          float a = steep / k * uAmp;
          off += vec3(d.x * a * cos(f) * 0.6, a * sin(f), d.y * a * cos(f) * 0.6);
          tangent += vec3(-d.x * d.x * steep * sin(f), d.x * steep * cos(f), -d.x * d.y * steep * sin(f));
          binormal += vec3(-d.x * d.y * steep * sin(f), d.y * steep * cos(f), -d.y * d.y * steep * sin(f));
        }
        void main() {
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec2 p = world.xz;
          vec3 off = vec3(0.0), t = vec3(1.0, 0.0, 0.0), b = vec3(0.0, 0.0, 1.0);
          wave(vec2(1.0, 0.35), 34.0, 0.12, 5.0, p, off, t, b);
          wave(vec2(-0.6, 1.0), 21.0, 0.11, 4.0, p, off, t, b);
          wave(vec2(0.2, -1.0), 12.0, 0.09, 3.4, p, off, t, b);
          wave(vec2(1.0, -0.8), 7.0, 0.07, 2.6, p, off, t, b);
          world.xyz += off;
          vHeight = off.y;
          vWorld = world.xyz;
          vNormal2 = normalize(cross(b, t));
          vec4 mvPosition = viewMatrix * world;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uAmp, uGlint;
        uniform vec3 uShallow, uDeep, uFoam, uSky, uSun, uSunDir;
        varying vec3 vWorld;
        varying vec3 vNormal2;
        varying float vHeight;
        #include <fog_pars_fragment>
        float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 17231.11); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec3 n = normalize(vNormal2);
          vec3 v = normalize(cameraPosition - vWorld);
          float h = clamp(vHeight / (2.4 * uAmp + 0.001) + 0.5, 0.0, 1.0);
          vec3 col = mix(uDeep, uShallow, smoothstep(0.2, 0.85, h));
          float light = max(dot(n, uSunDir), 0.0);
          col *= 0.78 + 0.3 * step(0.32, light) + 0.12 * step(0.55, light);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          col = mix(col, uSky, fres * 0.6);
          vec3 r = reflect(-uSunDir, n);
          col += uSun * step(0.93, pow(max(dot(r, v), 0.0), 22.0)) * 0.55 * uGlint;

          // painted foam: crests, plus a wash along the bridge pillars
          vec2 q = vWorld.xz;
          float ripple = noise(q * 0.55 + vec2(uTime * 0.7, -uTime * 0.4)) * 0.6 + noise(q * 1.7 - uTime * 0.9) * 0.4;
          float crest = smoothstep(0.78, 0.84, h + (ripple - 0.5) * 0.35);
          float bridge = (1.0 - smoothstep(7.6, 10.8, abs(q.x) + (ripple - 0.5) * 3.0)) * step(0.45, ripple);
          float lines = step(0.83, ripple) * step(0.45, noise(q * 0.12 + uTime * 0.05)) * 0.35;
          col = mix(col, uFoam, clamp(crest * 0.75 + bridge * 0.55 + lines, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(520, 520, segments, segments);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.position.y = SEA_LEVEL;
    this.mesh.frustumCulled = false;
  }

  apply(saga: SagaConfig, look: SkyLook): void {
    const sand = saga.palette.deckStyle === 'sandstone';
    const cloud = saga.palette.deckStyle === 'cloud';
    this.uniforms.uShallow.value.set(saga.palette.oceanColor);
    this.uniforms.uDeep.value.set(saga.palette.oceanDeep);
    this.uniforms.uSky.value.set(saga.palette.skyBottom);
    this.uniforms.uSun.value.copy(look.sunColor);
    this.uniforms.uSunDir.value.copy(look.sunDir);
    this.uniforms.uFoam.value.set(sand ? '#f6dca4' : cloud ? '#ffffff' : saga.sagaId === 8 ? '#ffd1e3' : '#eafcff');
    this.uniforms.uAmp.value = sand ? 0.9 : cloud ? 0.75 : saga.sagaId === 10 || saga.sagaId === 4 ? 1.35 : 1;
    this.uniforms.uSpeed.value = sand ? 0.18 : cloud ? 0.35 : 1;
    this.uniforms.uGlint.value = sand || cloud ? 0.15 : 1;
  }

  update(time: number, z: number): void {
    this.uniforms.uTime.value = time;
    // snap so the vertex grid never appears to slide under the waves
    this.mesh.position.z = Math.round((z - 120) / 8) * 8;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

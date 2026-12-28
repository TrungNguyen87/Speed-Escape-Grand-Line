/**
 * Stylised sea (or sand sea, or cloud sea): gentle Gerstner swell, a drifting net of light lines,
 * foam rings around the bridge piles and a few crisp sun sparkles.
 */
import * as THREE from 'three';
import type { SagaConfig } from '../types';
import type { SkyLook } from './sky';

export const SEA_LEVEL = -6.2;

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly uniforms;

  constructor(segments: number, simpleWater: boolean) {
    this.uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uAmp: { value: 1 },
        uSpeed: { value: 1 },
        uKind: { value: 0 },
        uShallow: { value: new THREE.Color() },
        uDeep: { value: new THREE.Color() },
        uFoam: { value: new THREE.Color('#ffffff') },
        uSky: { value: new THREE.Color() },
        uSun: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      },
    ]);
    const material = new THREE.ShaderMaterial({
      defines: simpleWater ? { SIMPLE_WATER: 1 } : {},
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
          wave(vec2(1.0, 0.35), 36.0, 0.09, 5.0, p, off, t, b);
          wave(vec2(-0.6, 1.0), 23.0, 0.08, 4.0, p, off, t, b);
          wave(vec2(0.2, -1.0), 13.0, 0.06, 3.4, p, off, t, b);
          world.xyz += off;
          vHeight = off.y;
          vWorld = world.xyz;
          vNormal2 = normalize(cross(b, t));
          vec4 mvPosition = viewMatrix * world;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uAmp;
        uniform int uKind; // 0 water, 1 sand, 2 cloud
        uniform vec3 uShallow, uDeep, uFoam, uSky, uSun, uSunDir;
        varying vec3 vWorld;
        varying vec3 vNormal2;
        varying float vHeight;
        #include <fog_pars_fragment>

        vec2 hash2(vec2 p) {
          return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
        }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash2(i).x, b = hash2(i + vec2(1.0, 0.0)).x, c = hash2(i + vec2(0.0, 1.0)).x, d = hash2(i + vec2(1.0, 1.0)).x;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        // distance to the nearest cell border of a slowly boiling Voronoi pattern
        float cells(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          float d1 = 8.0, d2 = 8.0;
          for (int y = -1; y <= 1; y++) {
            for (int x = -1; x <= 1; x++) {
              vec2 g = vec2(float(x), float(y));
              vec2 o = hash2(i + g);
              o = 0.5 + 0.36 * sin(uTime * 0.9 + 6.2831 * o);
              float d = length(g + o - f);
              if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
            }
          }
          return d2 - d1;
        }

        void main() {
          vec3 n = normalize(vNormal2);
          vec3 v = normalize(cameraPosition - vWorld);
          vec2 q = vWorld.xz;
          float dist = length(cameraPosition.xz - q);
          float near = 1.0 - smoothstep(45.0, 140.0, dist);
          float h = clamp(vHeight / (1.9 * uAmp + 0.001) + 0.5, 0.0, 1.0);
          float patches = noise(q * 0.035 + vec2(uTime * 0.03, 0.0));
          vec3 col = mix(uDeep, uShallow, smoothstep(0.25, 0.75, patches * 0.65 + h * 0.35));

          if (uKind == 0) {
            #ifdef SIMPLE_WATER
            // Reuse wave height instead of two cell searches per pixel.
            float crest = sin(q.y * 1.4 + q.x * 0.6 + patches * 12.0 + uTime);
            col = mix(col, uFoam, smoothstep(0.9, 1.0, crest) * h * near * 0.32);
            #else
            // two nets of light: broad and soft, fine and bright
            vec2 warp = vec2(noise(q * 0.19 + uTime * 0.1), noise(q * 0.19 - uTime * 0.12)) * 1.4;
            float broad = 1.0 - smoothstep(0.02, 0.16, cells(q * 0.12 + warp * 0.3));
            col = mix(col, uShallow * 1.18 + 0.02, broad * 0.5 * (0.35 + 0.65 * near));
            float fine = 1.0 - smoothstep(0.012, 0.075, cells(q * 0.27 + warp * 0.55 + 11.0));
            col = mix(col, uFoam, fine * 0.34 * near * smoothstep(0.35, 0.75, noise(q * 0.07 + 5.0)));
            #endif
          } else if (uKind == 1) {
            // wind ripples on the dunes
            float warp = noise(q * 0.09) * 7.0;
            float ripple = sin(q.y * 1.25 + q.x * 0.45 + warp);
            col = mix(col, uShallow * 1.15, smoothstep(0.72, 0.98, ripple) * 0.5 * near);
            col = mix(col, uDeep * 0.92, smoothstep(0.72, 0.98, -ripple) * 0.35 * near);
          } else {
            // billows of cloud seen from above
            float puff = noise(q * 0.11 + uTime * 0.05) * 0.65 + noise(q * 0.27 - uTime * 0.07) * 0.35;
            col = mix(uDeep, uShallow, smoothstep(0.32, 0.5, puff));
            col = mix(col, vec3(1.0), smoothstep(0.62, 0.68, puff) * 0.75);
          }

          float light = max(dot(n, uSunDir), 0.0);
          col *= 0.9 + 0.14 * step(0.35, light) + 0.06 * step(0.6, light);
          float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
          col = mix(col, uSky, fres * (uKind == 0 ? 0.55 : 0.2));

          if (uKind == 0) {
            // crisp sun sparkles
            vec3 r = reflect(-uSunDir, n);
            float glint = pow(max(dot(r, v), 0.0), 40.0);
            vec2 cell = floor(q * 1.6);
            float twinkle = step(0.975, hash2(cell).x) * step(0.4, sin(uTime * 5.0 + hash2(cell).y * 40.0));
            col += uSun * (twinkle * smoothstep(0.02, 0.3, glint) * near * 1.6 + step(0.6, glint) * 0.18);

            // foam rings around the piles (x = +-6.7, every 18 units from z = -9)
            vec2 pile = vec2(abs(q.x) - 6.7, mod(q.y + 9.0 + 9.0, 18.0) - 9.0);
            float ring = length(pile) + (noise(q * 1.8 + uTime) - 0.5) * 0.45;
            float foam = step(ring, 1.15) + (1.0 - smoothstep(0.06, 0.12, abs(ring - 1.65 - 0.25 * sin(uTime * 1.7))));
            col = mix(col, uFoam, clamp(foam, 0.0, 1.0) * 0.85 * near);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    });
    const geo = new THREE.PlaneGeometry(620, 620, segments, segments);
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
    this.uniforms.uFoam.value.set(sand ? '#fbe3b0' : '#effdff');
    this.uniforms.uKind.value = sand ? 1 : cloud ? 2 : 0;
    this.uniforms.uAmp.value = sand ? 0.9 : cloud ? 0.8 : saga.sagaId === 10 || saga.sagaId === 4 ? 1.35 : 1;
    this.uniforms.uSpeed.value = sand ? 0.12 : cloud ? 0.3 : 1;
  }

  update(time: number, z: number): void {
    this.uniforms.uTime.value = time;
    // snap so the vertex grid never appears to slide under the waves
    this.mesh.position.z = Math.round((z - 150) / 8) * 8;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

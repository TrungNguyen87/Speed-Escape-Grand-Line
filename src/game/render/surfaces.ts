/** Animated floor materials: lava, quicksand, boost arrows, ice and sea-prism stone. */
import * as THREE from 'three';

export type SurfaceKind = 'lava' | 'quicksand' | 'boost' | 'ice' | 'prism';

const time = { value: 0 };

export function setSurfaceTime(t: number): void {
  time.value = t;
}

const BODY: Record<SurfaceKind, string> = {
  lava: /* glsl */ `
    vec2 p = vWorld.xz * 0.55;
    float n = noise(p + vec2(uTime * 0.25, uTime * 0.11)) * 0.65 + noise(p * 2.7 - uTime * 0.35) * 0.35;
    vec3 col = mix(vec3(0.16, 0.02, 0.01), vec3(1.0, 0.16, 0.0), smoothstep(0.34, 0.5, n));
    col = mix(col, vec3(2.6, 1.25, 0.12), smoothstep(0.56, 0.68, n));
    col *= 1.0 + 0.18 * sin(uTime * 3.0 + vWorld.x * 2.0 + vWorld.z);`,
  quicksand: /* glsl */ `
    vec2 c = fract(vUv) - 0.5;
    float r = length(c);
    float a = atan(c.y, c.x);
    float swirl = sin(r * 26.0 - a * 3.0 - uTime * 3.2);
    vec3 col = mix(vec3(0.33, 0.17, 0.035), vec3(0.62, 0.38, 0.11), step(0.0, swirl));
    col = mix(col, vec3(0.13, 0.06, 0.015), smoothstep(0.16, 0.0, r));`,
  boost: /* glsl */ `
    float chevron = fract((vUv.y - abs(vUv.x - 0.5) * 0.55) * 2.2 - uTime * 2.4);
    float arrow = step(0.55, chevron) * step(0.08, vUv.x) * step(vUv.x, 0.92);
    vec3 col = mix(vec3(0.005, 0.07, 0.19), vec3(0.1, 1.15, 1.55), arrow);
    float edge = step(vUv.x, 0.06) + step(0.94, vUv.x);
    col = mix(col, vec3(1.6, 1.1, 0.08), edge);`,
  ice: /* glsl */ `
    float streak = step(0.9, fract((vWorld.x + vWorld.z * 0.6) * 0.45 + noise(vWorld.xz * 0.3) * 0.6));
    float frost = noise(vWorld.xz * 2.4);
    vec3 col = mix(vec3(0.28, 0.62, 0.86), vec3(0.62, 0.86, 1.0), smoothstep(0.35, 0.75, frost));
    col += vec3(0.6) * streak;
    float sparkle = step(0.985, noise(vWorld.xz * 7.0 + floor(uTime * 3.0) * 13.7));
    col += vec3(1.5) * sparkle;`,
  prism: /* glsl */ `
    vec2 q = vWorld.xz * 1.35;
    vec2 cell = floor(q + vec2(noise(q * 0.7), noise(q * 0.7 + 9.0)));
    float facet = hash(cell);
    vec3 col = mix(vec3(0.015, 0.09, 0.12), vec3(0.05, 0.36, 0.42), facet);
    float pulse = 0.5 + 0.5 * sin(uTime * 2.6 + facet * 12.0);
    col += vec3(0.1, 1.4, 1.5) * step(0.82, facet) * pulse;`,
};

const cache = new Map<SurfaceKind, THREE.ShaderMaterial>();

export function surfaceMaterial(kind: SurfaceKind): THREE.ShaderMaterial {
  let m = cache.get(kind);
  if (m) return m;
  m = new THREE.ShaderMaterial({
    fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uTime: time },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vUv = uv;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }
      void main() {
        ${BODY[kind]}
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  m.userData.shared = true;
  cache.set(kind, m);
  return m;
}

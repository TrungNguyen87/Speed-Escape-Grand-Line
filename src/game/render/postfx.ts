/** Bloom plus a single "grade" pass: vignette, speed blur, fringing, flashes and danger tint. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

export interface Grade {
  /** 0..1, how fast the runner is going relative to the fastest. */
  rush: number;
  /** 0..1 red edges as the pursuer closes in. */
  danger: number;
  /** 0..1 white-out after hits and blasts. */
  flash: number;
  flashColor: THREE.Color;
  time: number;
}

const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uRush: { value: 0 },
    uDanger: { value: 0 },
    uFlash: { value: 0 },
    uFlashColor: { value: new THREE.Color(1, 1, 1) },
    uTime: { value: 0 },
    uAspect: { value: 1.7 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uRush, uDanger, uFlash, uTime, uAspect;
    uniform vec3 uFlashColor;
    varying vec2 vUv;
    void main() {
      vec2 c = vUv - 0.5;
      float r = length(c * vec2(uAspect, 1.0)) / length(vec2(uAspect, 1.0) * 0.5);
      // radial blur and colour fringing only towards the edges
      float edge = smoothstep(0.35, 1.0, r);
      float blur = uRush * edge * 0.022;
      vec3 col = vec3(0.0);
      for (int i = 0; i < 5; i++) {
        float k = 1.0 - blur * float(i) / 4.0;
        col += texture2D(tDiffuse, 0.5 + c * k).rgb;
      }
      col /= 5.0;
      float fringe = edge * (0.0009 + uRush * 0.0022);
      col.r = mix(col.r, texture2D(tDiffuse, 0.5 + c * (1.0 - fringe)).r, 0.6);
      col.b = mix(col.b, texture2D(tDiffuse, 0.5 + c * (1.0 + fringe)).b, 0.6);
      // richer colour
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = max(mix(vec3(l), col, 1.14), 0.0);
      // anime streaks
      float a = atan(c.y, c.x);
      float streak = step(0.985, fract(sin(floor(a * 70.0) * 91.7 + floor(uTime * 18.0)) * 4375.5));
      col += streak * smoothstep(0.62, 1.0, r) * uRush * uRush * 0.5;
      col *= 1.0 - smoothstep(0.55, 1.25, r) * 0.42;
      float pulse = 0.75 + 0.25 * sin(uTime * 8.0);
      col = mix(col, vec3(0.6, 0.02, 0.02), smoothstep(0.45, 1.05, r) * uDanger * pulse * 0.75);
      col = mix(col, uFlashColor, uFlash * (0.35 + edge * 0.45));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class PostFx {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly grade: ShaderPass;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, width: number, height: number) {
    const target = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, target);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(width, height), 0.42, 0.45, 1.05);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GRADE_SHADER);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.grade.uniforms.uAspect.value = width / Math.max(1, height);
  }

  render(g: Grade): void {
    const u = this.grade.uniforms;
    u.uRush.value = g.rush;
    u.uDanger.value = g.danger;
    u.uFlash.value = g.flash;
    u.uFlashColor.value.copy(g.flashColor);
    u.uTime.value = g.time % 100;
    this.composer.render();
  }

  dispose(): void {
    this.bloom.dispose();
    this.composer.dispose();
  }
}

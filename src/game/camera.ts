/**
 * Camera rig with eight gameplay views plus the title, victory and knock-out shots.
 * Offsets are smoothed relative to the runner, so there is never any lag at high speed and
 * switching views glides instead of jumping.
 */
import * as THREE from 'three';
import type { CameraView } from './types';

export interface ViewInfo {
  id: CameraView;
  name: string;
  hint: string;
}

export const CAMERA_VIEWS: ViewInfo[] = [
  { id: 'chase', name: 'Chase', hint: 'Classic third person' },
  { id: 'rush', name: 'Rush', hint: 'Low and wide, feels fastest' },
  { id: 'crow', name: "Crow's Nest", hint: 'High and far-sighted' },
  { id: 'top', name: 'Top Down', hint: 'Read every lane' },
  { id: 'iso', name: 'Isometric', hint: 'Diorama angle' },
  { id: 'side', name: 'Side Scroll', hint: '2.5D · up and down change lane' },
  { id: 'fpv', name: 'First Person', hint: "Captain's eyes" },
  { id: 'director', name: 'Director', hint: 'Automatic cinematic cuts' },
];

export interface CameraTarget {
  x: number;
  y: number;
  z: number;
  vx: number;
  speed: number;
  sliding: boolean;
  bursting: boolean;
}

export type CameraShot = 'run' | 'title' | 'victory' | 'ko';

interface Pose {
  /** Camera position: x/y in world units, z relative to the runner. */
  px: number;
  py: number;
  pz: number;
  lx: number;
  ly: number;
  lz: number;
  fov: number;
}

/** Cuts used while a person is steering: left stays left in all of them. */
const PLAY_CUTS: CameraView[] = ['chase', 'iso', 'rush', 'crow'];
const WATCH_CUTS: CameraView[] = ['chase', 'side', 'rush', 'iso', 'crow', 'top'];
const DIRECTOR_SECONDS = 6.5;

export class CameraRig {
  view: CameraView = 'chase';
  /** Set while the autopilot drives, so the director may use any angle. */
  watching = false;
  private zoom = 1;
  private yaw = 0;
  private lookBack = false;
  dressing = false;
  private readonly pose: Pose = { px: 0, py: 7, pz: 11, lx: 0, ly: 1, lz: -15, fov: 58 };
  private directorClock = 0;
  private directorCut = 0;
  private shake = 0;
  private roll = 0;
  private kick = 0;
  private snapNext = true;
  private readonly right = new THREE.Vector3();

  setView(view: CameraView): void {
    this.view = view;
    this.yaw = 0;
    this.directorClock = 0;
    this.directorCut = 0;
  }

  /** The view actually on screen (the director switches between several). */
  get activeView(): CameraView {
    if (this.view !== 'director') return this.view;
    const cuts = this.watching ? WATCH_CUTS : PLAY_CUTS;
    return cuts[this.directorCut % cuts.length];
  }

  get hidesRunner(): boolean {
    return this.activeView === 'fpv' && !this.lookBack;
  }

  get hidesOverhead(): boolean {
    const v = this.activeView;
    return v === 'top' || v === 'side' || v === 'crow';
  }

  orbit(dx: number): void {
    this.yaw = THREE.MathUtils.clamp(this.yaw - dx * 0.006, -Math.PI, Math.PI);
  }

  dolly(delta: number): void {
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(delta * 0.0011), 0.6, 1.8);
  }

  setLookBack(on: boolean): void {
    this.lookBack = on;
  }

  addShake(amount: number): void {
    this.shake = Math.max(this.shake, amount);
  }

  snap(): void {
    this.snapNext = true;
  }

  /**
   * +1 while the right-hand side of the screen is world +x, -1 once the view has been turned far
   * enough around that steering must be mirrored to stay intuitive.
   */
  steerSign(camera: THREE.Camera): 1 | -1 {
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    return this.right.x < -0.3 ? -1 : 1;
  }

  private desired(view: CameraView, t: CameraTarget): Pose {
    const { x, y, vx } = t;
    const lift = Math.max(0, y);
    switch (view) {
      case 'rush':
        return { px: x * 0.92, py: 2.25 + lift * 0.75, pz: 4.7, lx: x * 0.8, ly: 1.35 + lift * 0.6, lz: -15, fov: 76 };
      case 'crow':
        return { px: x * 0.35, py: 16.5 + lift * 0.3, pz: 16, lx: x * 0.25, ly: 0, lz: -15, fov: 52 };
      case 'top':
        return { px: x * 0.2, py: 27, pz: -2.5, lx: x * 0.2, ly: 0, lz: -10, fov: 50 };
      case 'iso':
        return { px: x * 0.35 + 15, py: 19.5 + lift * 0.3, pz: 10, lx: x * 0.35, ly: 0.4 + lift * 0.3, lz: -7, fov: 34 };
      case 'side':
        return { px: 20, py: 9.5 + lift * 0.3, pz: -6, lx: 0, ly: 0.7 + lift * 0.3, lz: -6, fov: 40 };
      case 'fpv': {
        const eye = t.sliding ? 0.72 : 1.55;
        return { px: x, py: y + eye, pz: -0.3, lx: x + vx * 0.14, ly: y + eye - 0.28, lz: -12, fov: 78 };
      }
      default:
        return { px: x * 0.82, py: 4.9 + lift * 0.5, pz: 7.6, lx: x * 0.7, ly: 0.9 + lift * 0.4, lz: -11, fov: 60 };
    }
  }

  update(camera: THREE.PerspectiveCamera, t: CameraTarget, shot: CameraShot, dt: number, time: number): void {
    let want: Pose;
    let rate = 7;
    if (shot === 'title') {
      // a slow swing in front of the captain, who poses on the quay
      const a = Math.sin(time * 0.17) * 0.32 + 0.42;
      want = { px: t.x + Math.sin(a) * 7.4, py: 2.7 + Math.sin(time * 0.23) * 0.3, pz: -Math.cos(a) * 7.4, lx: t.x - 1.7, ly: 1.6, lz: 1.2, fov: 50 };
      rate = 3;
    } else if (shot === 'victory') {
      const a = time * 0.45;
      want = { px: t.x + Math.sin(a) * 7.5, py: t.y + 3.1, pz: -Math.cos(a) * 7.5, lx: t.x, ly: t.y + 1.1, lz: 0, fov: 52 };
      rate = 2.6;
    } else if (shot === 'ko') {
      want = { px: t.x + 4.5, py: Math.max(t.y, -1) + 6.5, pz: 8.5, lx: t.x, ly: Math.max(t.y, -2.5) + 0.4, lz: -1, fov: 52 };
      rate = 2.4;
    } else {
      if (this.view === 'director') {
        this.directorClock += dt;
        if (this.directorClock >= DIRECTOR_SECONDS) {
          this.directorClock = 0;
          this.directorCut++;
        }
      }
      const view = this.activeView;
      want = this.desired(view, t);
      if (view === 'fpv') rate = 22;
      // pull back a touch as the pace picks up, with a punch on every burst
      const rush = THREE.MathUtils.clamp((t.speed - 22) / 30, 0, 1);
      this.kick += ((t.bursting ? 1 : 0) - this.kick) * (1 - Math.exp(-(t.bursting ? 12 : 3) * dt));
      want.fov += rush * 7 + this.kick * 6;
    }

    // narrow (portrait) screens see less to the sides, so stand further back
    const narrow = THREE.MathUtils.clamp((1.35 - camera.aspect) / 0.85, 0, 1);
    if (shot !== 'title' && this.activeView !== 'fpv') {
      want.fov += narrow * 13;
    } else if (shot === 'title') {
      // portrait: centre the captain and lift them clear of the buttons below
      want.lx += narrow * 1.7;
      want.ly -= narrow * 1.5;
      want.fov += narrow * 8;
    }

    if (shot === 'title' && this.dressing) {
      const portrait = camera.aspect < 1;
      want = { px: t.x, py: 1.65, pz: portrait ? -3.9 : -3.1, lx: t.x - (portrait ? 0 : 0.68), ly: portrait ? 0.94 : 1.28, lz: 0, fov: 40 };
    }
    const k = this.snapNext ? 1 : 1 - Math.exp(-rate * dt);
    this.snapNext = false;
    const p = this.pose;
    for (const key of Object.keys(p) as (keyof Pose)[]) p[key] += (want[key] - p[key]) * k;

    const look = new THREE.Vector3(p.lx, p.ly, t.z + p.lz);
    const offset = new THREE.Vector3(p.px, p.py, t.z + p.pz).sub(look);
    if (shot === 'run') {
      const pivot = new THREE.Vector3(t.x, Math.max(0, t.y) + 0.9, t.z);
      const turn = this.yaw + (this.lookBack ? Math.PI : 0);
      if (this.activeView === 'fpv') {
        // turn the head, not the body
        camera.position.set(p.px, p.py, t.z + p.pz);
        look.sub(camera.position).applyAxisAngle(camera.up, turn).add(camera.position);
      } else {
        const distance = this.zoom * (1 + narrow * 0.2);
        const position = look.clone().add(offset.multiplyScalar(distance));
        if (turn !== 0) {
          position.sub(pivot).applyAxisAngle(camera.up, turn).add(pivot);
          look.sub(pivot).applyAxisAngle(camera.up, turn).add(pivot);
        }
        camera.position.copy(position);
      }
    } else {
      camera.position.copy(look).add(offset);
    }

    if (this.shake > 0.002) {
      camera.position.x += (Math.random() - 0.5) * this.shake;
      camera.position.y += (Math.random() - 0.5) * this.shake;
      this.shake *= Math.exp(-7 * dt);
    }
    camera.lookAt(look);
    // bank into lane changes in the close views
    const banked = shot === 'run' && (this.activeView === 'chase' || this.activeView === 'rush' || this.activeView === 'fpv');
    this.roll += ((banked ? -t.vx * 0.0028 : 0) - this.roll) * (1 - Math.exp(-9 * dt));
    camera.rotateZ(this.roll);
    if (Math.abs(camera.fov - p.fov) > 0.01) {
      camera.fov = p.fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}

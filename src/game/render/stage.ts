/**
 * Owns the three.js scene: lights, sea and sky, the streamed bridge chunks, the cast and the
 * effects. It draws whatever state the engine hands it and holds no game rules.
 */
import * as THREE from 'three';
import { TRACK_WIDTH } from '../sim/constants';
import type { Chunk, Obstacle } from '../sim/types';
import { original, type Look } from '../looks';
import type { CrewmateDef, SagaConfig } from '../types';
import { Captain, buildCrewmate, type Pose } from './characters';
import { Effects } from './effects';
import { createObstacleView, disposeObstacleView, type ObstacleFrame, type ObstacleView } from './obstacles';
import { Ocean, SEA_LEVEL } from './ocean';
import { PickupView, type PickupState } from './pickups';
import { PostFx, type Grade } from './postfx';
import { createPursuer, type Pursuer } from './pursuers';
import type { Quality } from './quality';
import { Scenery, buildShip } from './scenery';
import { Sky, skyLook } from './sky';
import { setSurfaceTime } from './surfaces';
import type { Patrol } from '../chase';
import { Parts, disposeTree } from './toon';
import { ChunkView, buildDock } from './track';

export interface StageFrame {
  dt: number;
  /** Wall clock for ambient motion. */
  time: number;
  /** Simulation clock: moving hazards follow it. */
  runTime: number;
  runner: { x: number; y: number; z: number; speed: number };
  pose: Pose;
  /** How long (s) a blast is telegraphed for on this level. */
  telegraph: number;
  patrol: Patrol | null;
  pursuerZ: number | null;
  /** False over a gap, where no ground shadow should show. */
  overGround: boolean;
  /** Standing on sea frozen by the Ice fruit. */
  iceFloe: boolean;
  showCaptain: boolean;
  /** Turn the cast to the camera (title screen and victory pose). */
  faceCamera: boolean;
  hideOverhead: boolean;
  /** Keep the menu backdrop clear of coins and chests. */
  hidePickups: boolean;
  speedLines: boolean;
  trail: number;
  trailColor: number;
}

interface StageChunk {
  view: ChunkView;
  obstacles: ObstacleView[];
  pickups: PickupView;
}

function blobTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, 'rgba(10,4,20,0.62)');
  g.addColorStop(0.7, 'rgba(10,4,20,0.4)');
  g.addColorStop(1, 'rgba(10,4,20,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(canvas);
}

export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.1, 1000);
  readonly effects: Effects;
  captain = new Captain();
  private readonly postfx: PostFx | null = null;
  private readonly sky = new Sky();
  private readonly ocean: Ocean;
  private readonly scenery = new Scenery();
  private readonly hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.75);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 2.0);
  private readonly rim = new THREE.DirectionalLight(0xffffff, 0.55);
  private readonly blob: THREE.Mesh;
  private readonly floe = new THREE.Mesh(
    new THREE.CylinderGeometry(1.25, 1.0, 0.24, 7),
    new THREE.MeshToonMaterial({ color: 0xbdefff, emissive: 0x3fb8e0, emissiveIntensity: 0.35, transparent: true, opacity: 0.85 })
  );
  private readonly chunks = new Map<number, StageChunk>();
  private saga: SagaConfig | null = null;
  private pursuer: Pursuer | null = null;
  private pursuerOpacity = 1;
  private startDock: THREE.Group | null = null;
  private finishDock: THREE.Group | null = null;
  private ship: THREE.Group | null = null;
  private readonly targetRing = new THREE.Mesh(
    new THREE.RingGeometry(0.83, 1, 32),
    new THREE.MeshBasicMaterial({ color: 0xff293a, transparent: true, depthWrite: false })
  );
  private readonly drones = [0xef4135, 0xf97316].map(color => {
    const hull = new Parts()
      .ball(0.38, 0x22263b, 0, 0, 0, [1, 0.88, 1.18])
      .round(0.64, 0.17, 0.18, 0.06, color, 0, 0.04, -0.31)
      .box(0.35, 0.12, 0.1, 0xffc448, 0, 0, 0.43);
    for (const side of [-1, 1]) {
      hull.box(0.49, 0.13, 0.38, color, side * 0.47, 0.08, 0, [0, 0, side * 0.38]);
      hull.cyl(0.17, 0.12, 0.22, 0x202437, side * 0.65, 0.18, 0);
      hull.cyl(0.24, 0.24, 0.045, 0xffbf32, side * 0.65, 0.32, 0);
    }
    return hull.build(0.018);
  });
  private crew: THREE.Group[] = [];
  private readonly history: { x: number; y: number; z: number; t: number }[] = [];
  private bufferHeight = 720;

  constructor(
    private readonly container: HTMLElement,
    readonly quality: Quality
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !quality.postfx, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(quality.pixelRatio);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
    container.appendChild(canvas);

    this.sun.castShadow = quality.shadows;
    if (quality.shadows) {
      this.sun.shadow.mapSize.set(quality.shadowSize, quality.shadowSize);
      const cam = this.sun.shadow.camera;
      cam.left = -20;
      cam.right = 20;
      cam.top = 30;
      cam.bottom = -30;
      cam.near = 1;
      cam.far = 90;
      this.sun.shadow.bias = -0.0005;
      this.sun.shadow.normalBias = 0.035;
    }

    this.ocean = new Ocean(quality.oceanSegments, quality.level === 'low');
    this.effects = new Effects(quality.particles);
    this.blob = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.scene.add(
      this.sky.mesh,
      this.ocean.mesh,
      this.scenery.group,
      this.hemi,
      this.sun,
      this.sun.target,
      this.rim,
      this.rim.target,
      ...this.drones,
      this.targetRing,
      this.captain.root,
      this.effects.group,
      this.blob,
      this.floe
    );
    this.targetRing.rotation.x = -Math.PI / 2;
    this.floe.visible = false;
    if (quality.postfx) this.postfx = new PostFx(this.renderer, this.scene, this.camera, 1280, 720);
    this.resize();
  }

  get canvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.postfx?.setSize(width, height, this.quality.pixelRatio);
    this.bufferHeight = height * this.quality.pixelRatio;
  }

  /** Re-dress the whole world for a saga. Drops every chunk. */
  setSaga(saga: SagaConfig): void {
    this.clearCourse();
    if (this.saga?.sagaId === saga.sagaId) return;
    this.saga = saga;
    const p = saga.palette;
    const look = skyLook(saga);
    // clear near the runner, fading into the horizon colour where the course streams in
    const far = THREE.MathUtils.clamp(1.65 / saga.fogDensity, 190, 285);
    this.scene.fog = new THREE.Fog(p.fogColor, far * 0.34, far);
    this.sky.apply(saga, look);
    this.ocean.apply(saga, look);
    this.scenery.apply(saga);
    this.effects.applySaga(saga);
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.sun.color.set(p.keyLight);
    this.rim.color.set(p.accent);
    // pale decks bounce far more light, so turn the lamps down to keep them from washing out
    const deck = new THREE.Color(p.deckPrimary);
    const glare = THREE.MathUtils.clamp((deck.r * 0.21 + deck.g * 0.72 + deck.b * 0.07 - 0.4) / 0.45, 0, 1);
    this.hemi.intensity = 1.75 - 0.75 * glare;
    this.sun.intensity = 2.0 - 0.7 * glare;
    this.renderer.toneMappingExposure = 1 - 0.14 * glare;
    if (this.pursuer) {
      this.scene.remove(this.pursuer.group);
      this.pursuer.dispose();
    }
    this.pursuer = createPursuer(saga);
    this.pursuer.group.visible = false;
    this.scene.add(this.pursuer.group);
    if (this.startDock) {
      this.scene.remove(this.startDock);
      disposeTree(this.startDock);
    }
    this.startDock = buildDock(saga, 0, 'start');
    this.scene.add(this.startDock);
  }

  /** Place the finish pier and pirate ship; endless runs pass null. */
  setFinish(length: number | null): void {
    if (this.finishDock) {
      this.scene.remove(this.finishDock);
      disposeTree(this.finishDock);
      this.finishDock = null;
    }
    if (this.ship) {
      this.scene.remove(this.ship);
      disposeTree(this.ship);
      this.ship = null;
    }
    if (length === null || !this.saga) return;
    this.finishDock = buildDock(this.saga, -length, 'finish');
    this.ship = buildShip(this.saga.shipTier, this.saga);
    this.ship.position.set(0, SEA_LEVEL + 1.7 * this.ship.scale.y, -length - 30 - 8 * this.ship.scale.y);
    this.scene.add(this.finishDock, this.ship);
  }

  hasChunk(index: number): boolean {
    return this.chunks.has(index);
  }

  chunkIndices(): number[] {
    return [...this.chunks.keys()];
  }

  addChunk(chunk: Chunk, states: PickupState[]): void {
    if (!this.saga || this.chunks.has(chunk.index)) return;
    const saga = this.saga;
    const view = new ChunkView(chunk, saga);
    const obstacles = chunk.obstacles.map((o) => createObstacleView(o, saga));
    const pickups = new PickupView(states);
    this.scene.add(view.group, pickups.group, ...obstacles.map((o) => o.group));
    this.chunks.set(chunk.index, { view, obstacles, pickups });
  }

  removeChunk(index: number): void {
    const c = this.chunks.get(index);
    if (!c) return;
    this.scene.remove(c.view.group, c.pickups.group, ...c.obstacles.map((o) => o.group));
    c.view.dispose();
    c.pickups.dispose();
    c.obstacles.forEach(disposeObstacleView);
    this.chunks.delete(index);
  }

  clearCourse(): void {
    for (const index of this.chunkIndices()) this.removeChunk(index);
    this.setFinish(null);
    this.effects.clear();
    this.history.length = 0;
    this.captain.reset();
  }

  crumble(tileKey: number): void {
    for (const c of this.chunks.values()) c.view.crumble(tileKey);
  }

  destroyObstacle(id: number): Obstacle | null {
    for (const c of this.chunks.values()) {
      const view = c.obstacles.find((o) => o.obstacle.id === id);
      if (view) {
        view.destroy();
        return view.obstacle;
      }
    }
    return null;
  }

  /** Put crumbled decks and destroyed hazards back (restart from checkpoint). */
  restore(): void {
    for (const c of this.chunks.values()) {
      c.view.restore();
      for (const o of c.obstacles) o.restore();
    }
    this.history.length = 0;
    this.effects.clear();
    this.captain.reset();
  }

  private castKey = '';

  setCrew(defs: CrewmateDef[], leader?: CrewmateDef, looks: Record<string, Look> = {}): void {
    const look = looks[leader?.id ?? 'captain'] ?? original;
    const key = JSON.stringify([leader?.id, look]);
    if (key !== this.castKey) {
      this.castKey = key;
      this.scene.remove(this.captain.root);
      this.captain.dispose();
      this.captain = new Captain(leader, look);
      this.scene.add(this.captain.root);
    }
    for (const mate of this.crew) {
      this.scene.remove(mate);
      disposeTree(mate);
    }
    this.crew = defs.filter((def) => def !== leader).slice(0, 5).map((def) => buildCrewmate(def, looks[def.id]));
    // followers stay small so they never hide the captain from the chase camera
    for (const mate of this.crew) {
      mate.scale.setScalar(0.74);
      this.scene.add(mate);
    }
  }

  /** Draw-side animation. Returns the blasts that went off this frame. */
  update(f: StageFrame): Obstacle[] {
    const { dt, time, runner } = f;
    const blasts: Obstacle[] = [];

    for (const dock of [this.startDock, this.finishDock]) {
      const gate = dock?.getObjectByName('gate');
      if (gate) gate.visible = !f.hideOverhead;
    }
    this.captain.root.position.set(runner.x, runner.y, runner.z);
    this.captain.root.visible = f.showCaptain;
    this.turn(this.captain.root, f.faceCamera ? this.bearing(this.captain.root) * 0.92 : 0, dt);
    this.captain.update(f.pose, dt);

    this.floe.visible = f.iceFloe;
    this.floe.position.set(runner.x, -0.14, runner.z);
    this.floe.rotation.y = Math.floor(runner.z) * 0.9;

    this.blob.visible = f.showCaptain && (f.overGround || f.iceFloe) && runner.y >= -0.05;
    this.blob.position.set(runner.x, 0.025, runner.z);
    this.blob.scale.setScalar(1 / (1 + Math.max(0, runner.y) * 0.28));

    this.updateCrew(f);
    this.targetRing.visible = !!f.patrol?.targeting;
    if (f.patrol && this.targetRing.visible) {
      this.targetRing.position.set(f.patrol.target, 0.08, runner.z);
      this.targetRing.material.opacity = 0.72 + 0.26 * Math.sin(f.runTime * 22);
    }
    this.drones.forEach((drone, i) => {
      const patrol = f.patrol;
      drone.visible = !!patrol;
      if (!patrol) return;
      const side = i ? 1 : -1;
      const dive = i === patrol.attacker ? patrol.dive : 0;
      const hover = Math.sin(f.runTime * 5 + i * Math.PI);
      const flank = runner.x + side * (2.1 + 0.2 * hover);
      drone.position.set(
        THREE.MathUtils.lerp(flank, patrol.target, dive),
        THREE.MathUtils.lerp(1.45 + 0.2 * hover, 1.06, dive),
        runner.z + 1.9 * (1 - dive)
      );
      drone.rotation.set(-0.2, side * 0.45 * (1 - dive), side * (0.12 * hover + dive * 0.4));
    });

    const frame: ObstacleFrame = { t: f.runTime, runnerZ: runner.z, speed: runner.speed, telegraph: f.telegraph, dt };
    for (const c of this.chunks.values()) {
      c.view.update(dt);
      c.view.overhead.visible = !f.hideOverhead;
      c.pickups.group.visible = !f.hidePickups;
      for (const o of c.obstacles) if (o.update(frame)) blasts.push(o.obstacle);
      c.pickups.update(time);
    }

    if (this.pursuer) {
      const shown = f.pursuerZ !== null;
      this.pursuer.group.visible = shown;
      if (shown) {
        const z = f.pursuerZ!;
        this.pursuer.group.position.set(runner.x * 0.25, 0, z + 1.8);
        this.pursuer.update(time);
        // fade out when the camera is behind or inside it, so it never hides the runner
        const blocking = this.camera.position.z > z - 4 && z > runner.z + 0.5;
        this.pursuerOpacity += ((blocking ? 0.3 : 1) - this.pursuerOpacity) * (1 - Math.exp(-9 * dt));
        this.pursuer.setOpacity(this.pursuerOpacity);
      }
    }

    if (this.ship) {
      this.ship.position.y = SEA_LEVEL + 1.7 * this.ship.scale.y + Math.sin(time * 1.3) * 0.25;
      this.ship.rotation.z = Math.sin(time * 0.9) * 0.025;
    }

    this.effects.setTrail(runner.x, runner.y + 0.85, runner.z, f.showCaptain ? f.trail : 0, f.trailColor, dt);
    this.effects.setSpeedLines(runner.x, runner.z, runner.speed, f.speedLines, dt);
    this.effects.resize(this.bufferHeight, this.camera.fov);
    this.effects.update(dt, time, runner.z);
    this.sky.update(time, this.camera);
    this.ocean.update(time, runner.z);
    this.scenery.update(time, runner.z);
    setSurfaceTime(time);

    this.sun.position.set(runner.x * 0.5 - 13, 30, runner.z + 8);
    this.sun.target.position.set(runner.x * 0.5, 0, runner.z - 12);
    this.rim.position.set(16, 9, runner.z - 34);
    this.rim.target.position.set(0, 0, runner.z);
    return blasts;
  }

  private updateCrew(f: StageFrame): void {
    if (!this.crew.length) return;
    const { runner, time } = f;
    this.history.unshift({ x: runner.x, y: runner.y, z: runner.z, t: time });
    while (this.history.length > 2 && time - this.history[this.history.length - 1].t > 1.4) this.history.pop();
    this.crew.forEach((mate, i) => {
      const delay = 0.16 + i * 0.13;
      const past = this.history.find((h) => time - h.t >= delay) ?? this.history[this.history.length - 1];
      const side = i % 2 ? 1 : -1;
      const hop = f.pose.mode === 'idle' ? 0 : Math.abs(Math.sin(time * 11 + i * 1.9)) * 0.14;
      mate.visible = f.showCaptain;
      const x = THREE.MathUtils.clamp(past.x + side * (1.25 + (i >> 1) * 0.55), -TRACK_WIDTH / 2 + 0.4, TRACK_WIDTH / 2 - 0.4);
      mate.position.set(x, Math.max(0, past.y) + hop, runner.z + 0.8 + i * 0.55);
      mate.rotation.z = Math.sin(time * 11 + i * 1.9) * 0.08;
      this.turn(mate, f.faceCamera ? this.bearing(mate) : 0, f.dt);
    });
  }

  /** The yaw that points a model (which faces -z) at the camera. */
  private bearing(node: THREE.Object3D): number {
    return Math.atan2(node.position.x - this.camera.position.x, node.position.z - this.camera.position.z);
  }

  private turn(node: THREE.Object3D, yaw: number, dt: number): void {
    const d = Math.atan2(Math.sin(yaw - node.rotation.y), Math.cos(yaw - node.rotation.y));
    node.rotation.y += d * (1 - Math.exp(-7 * dt));
  }

  render(grade: Grade): void {
    if (this.postfx) this.postfx.render(grade);
    else this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.clearCourse();
    disposeTree(this.targetRing);
    for (const drone of this.drones) disposeTree(drone);
    for (const mate of this.crew) disposeTree(mate);
    if (this.pursuer) {
      this.scene.remove(this.pursuer.group);
      this.pursuer.dispose();
      this.pursuer = null;
    }
    if (this.startDock) disposeTree(this.startDock);
    this.scenery.dispose();
    this.sky.dispose();
    this.ocean.dispose();
    this.effects.dispose();
    this.captain.dispose();
    this.floe.geometry.dispose();
    (this.floe.material as THREE.Material).dispose();
    this.blob.geometry.dispose();
    (this.blob.material as THREE.MeshBasicMaterial).map?.dispose();
    (this.blob.material as THREE.Material).dispose();
    this.postfx?.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.canvas.remove();
  }
}

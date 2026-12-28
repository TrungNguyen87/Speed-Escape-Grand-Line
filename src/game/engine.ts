/**
 * The game: a fixed-step simulation plus run rules (fruits, crew skills, pursuer, rewards),
 * level loading and streaming, and the hand-off to the renderer, camera and HUD.
 */
import * as THREE from 'three';
import { SoundEngine } from './audio';
import { CAMERA_VIEWS, CameraRig, type CameraShot } from './camera';
import { nextLesson, type Lesson } from './coach';
import { Patrol } from './chase';
import type { Look } from './looks';
import { InputController } from './input';
import { LaneAssist } from './laneAssist';
import { buildStoryLevel, storyDifficulty } from './pcg/calibration';
import { measureLevel } from './pcg/difficulty';
import { ENVELOPE, LevelBuilder, buildSequence, generateLevel, type Level } from './pcg/generate';
import { difficultyOf } from './pcg/scale';
import { controlsFromByte, makeControls } from './pcg/solver';
import { SEA_LEVEL } from './render/ocean';
import { FRUIT_COLORS, type PickupState } from './render/pickups';
import { resolveQuality } from './render/quality';
import { Stage } from './render/stage';
import {
  CREWMATE_DEFS,
  GEAR_DEFS,
  calcBerryClearReward,
  calcMinSpeed,
  calcPressure,
  calcRebirthMult,
  calcRebirthReq,
  calcTelegraphDuration,
  calcUpgradeCost,
  calcWaveVelocity,
  getActInfo,
  getCrewMultipliers,
  getDailySeedLevel,
  getMaxCrewSlots,
  getSagaConfig,
  loadSave,
  persistSave,
  speedStatToWorldVelocity,
} from './sagas';
import { CHUNK_LEN, DASH_COOLDOWN, GRAVITY, JUMP_VELOCITY, METERS_PER_UNIT, TICK } from './sim/constants';
import { createRng, hashSeed, type Rng } from './sim/rng';
import {
  LAVA_HIT,
  NO_HIT,
  createRunnerConfig,
  createRunnerState,
  stepRunner,
  type RunnerConfig,
  type RunnerState,
  type SimEvent,
} from './sim/runner';
import { StyleTracker, type StyleMove } from './style';
import { Tile, type ChunkArchetype, type DevilFruitType, type Obstacle, type ObstacleKind } from './sim/types';
import { SimWorld, laneCenterX } from './sim/world';
import type {
  CameraView,
  CrewmateDef,
  DifficultyInfo,
  GameMode,
  GamePhase,
  PlayerSave,
  QualitySetting,
  RunHudSnapshot,
  RunResult,
  SagaConfig,
} from './types';

/** Speed upgrades never push a run past this multiple of the level's verified speed. */
export const SPEED_CAP = 1.3;
const COUNTDOWN = 1.5;
const MAX_STEPS = 6;
/** Landing faster than this (units/s) counts as a heavy landing. */
const HARD_LANDING = 9;

const HIT_REASON: Record<ObstacleKind, string> = {
  LOW_BARRIER: 'Tripped on a barrier!',
  HIGH_BEAM: 'Clipped a low beam!',
  BARRICADE: 'Crashed into a barricade!',
  ROLLING_BOULDER: 'Crushed by Sea-Prism boulder!',
  SWINGING_GATE: 'Slammed by swinging Marine gate!',
  SPINNING_BLADE: 'Hit by spinning blade!',
  LASER_SWEEP: 'Zapped by Pacifista laser!',
  BIRDCAGE_CURTAIN: 'Sliced by Birdcage strings!',
  TIDAL_SLASH: 'Struck by tidal slash!',
  CANNONBALL_AOE: 'Blasted by barrage!',
  MAGMA_FIST_AOE: 'Blasted by barrage!',
  LIGHTNING_AOE: 'Blasted by barrage!',
};

type FinishStyle = 'win' | 'hit' | 'fell' | 'caught';

const freshRun = () => ({
  speedGained: 0,
  speedClock: 0,
  berries: 0,
  combo: 0,
  comboT: 0,
  shields: 0,
  maxShields: 0,
  hits: 0,
  fruit: null as DevilFruitType | null,
  fruitT: 0,
  poneglyph: false,
  styleMoves: 0,
  banked: false,
  checkpoint: null as { z: number; x: number } | null,
  skills: { sniper: 4, slicer: 5, boost: 10, burn: 7, liberation: 16 },
});

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export class GrandLineEngine {
  save: PlayerSave;
  /** Set while the hub covers the screen, so Enter and Esc don't act on the game behind it. */
  menuOpen = false;
  readonly audio = new SoundEngine();

  private stage: Stage;
  private readonly rig = new CameraRig();
  private readonly input: InputController;
  private readonly observer: ResizeObserver;

  private phase: GamePhase = 'title';
  private resumeTo: GamePhase = 'playing';
  private mode: GameMode = 'story';
  private levelId = 1;
  private saga: SagaConfig = getSagaConfig(1);
  private level: Level | null = null;
  private builder: LevelBuilder | null = null;
  private endless: { next: number; start: number; salt: number; plan: ChunkArchetype[]; rng: Rng } = { next: 0, start: 1, salt: 1, plan: [], rng: createRng(1) };
  private world = new SimWorld();
  private cfg: RunnerConfig = createRunnerConfig(16);
  private state: RunnerState = createRunnerState(this.cfg);
  private readonly prev = { x: 0, y: 0, z: -1 };
  private readonly controls = makeControls();
  private readonly events: SimEvent[] = [];
  private readonly pickups = new Map<number, PickupState[]>();
  private difficulty: DifficultyInfo = storyDifficulty(1);
  private run = freshRun();
  private tick = 0;
  private accumulator = 0;
  private raf = 0;
  private lastFrame = 0;
  private clock = 0;
  private countdown = 0;
  private finishStyle: FinishStyle = 'win';
  private finishT = 0;
  private splashed = false;
  private hitstop = 0;
  private flash = 0;
  private readonly flashColor = new THREE.Color();
  private hudClock = 0;
  private dustClock = 0;
  private patrol = new Patrol();
  private waveZ = 22;
  private banner: string | null = null;
  private bannerT = 0;
  private lastResult: RunResult | null = null;
  private disposed = false;
  private readonly assist = new LaneAssist();
  private readonly style = new StyleTracker();
  private readonly seen: Set<string>;
  private lesson: Lesson | null = null;
  private lessonT = 0;
  /** Seconds of gentle slow motion left, to give time to read a first-time prompt. */
  private slowT = 0;

  constructor(
    private readonly container: HTMLElement,
    private readonly onSnapshot: (snap: RunHudSnapshot) => void,
    private readonly onSaveChange: (save: PlayerSave) => void
  ) {
    this.save = loadSave();
    this.seen = new Set(this.save.seenHints);
    this.audio.setMuted(this.save.muted);
    this.audio.setMusicEnabled(this.save.music);
    this.stage = new Stage(container, resolveQuality(this.save.quality));
    this.rig.setView(this.save.cameraView);
    this.input = new InputController(container, {
      confirm: () => this.confirm(),
      togglePause: () => this.togglePause(),
      toggleMute: () => this.toggleMute(),
      cycleView: (step) => this.cycleCameraView(step),
      selectView: (i) => CAMERA_VIEWS[i] && this.setCameraView(CAMERA_VIEWS[i].id),
      lookBack: (on) => this.rig.setLookBack(on),
      orbit: (dx) => this.rig.orbit(dx),
      dolly: (delta) => this.rig.dolly(delta),
      playing: () => this.phase === 'playing' || this.phase === 'countdown',
      sideView: () => this.rig.activeView === 'side',
    });
    this.observer = new ResizeObserver(() => this.stage.resize());
    this.observer.observe(container);
    document.addEventListener('visibilitychange', this.onVisibility);
    this.loadTitle(this.save.selectedLevel);
    this.raf = requestAnimationFrame((now) => {
      this.lastFrame = now;
      this.loop(now);
    });
  }

  /** True when post-processing is off, so the UI supplies its own danger vignette. */
  get lowQuality(): boolean {
    return this.stage.quality.level === 'low';
  }

  /** Rebuild the renderer at another quality level (menus only). */
  setQuality(setting: QualitySetting): void {
    if (this.phase === 'playing' || this.phase === 'countdown' || this.phase === 'finishing') return;
    this.save.quality = setting;
    this.persist();
    this.stage.dispose();
    this.stage = new Stage(this.container, resolveQuality(setting));
    this.stage.setSaga(this.saga);
    this.stage.setFinish(this.level?.length ?? null);
    this.refreshCast();
    this.stream(99);
    for (const id of this.world.disabled) this.stage.destroyObstacle(id);
    this.rig.snap();
    this.emit();
  }

  // ------------------------------------------------------------------ loading

  private loadLevel(level: Level, difficulty: DifficultyInfo): void {
    this.level = level;
    this.builder = null;
    this.levelId = level.id;
    this.saga = level.saga;
    this.difficulty = difficulty;
    this.world = new SimWorld(level.chunks);
    this.mountCourse(level.length);
  }

  private mountCourse(length: number | null): void {
    this.pickups.clear();
    this.stage.setSaga(this.saga);
    this.stage.setFinish(length);
    this.refreshCast();
  }

  private loadTitle(levelId: number): void {
    const id = clamp(Math.floor(levelId), 1, 1000);
    this.mode = 'story';
    this.loadLevel(buildStoryLevel(id), storyDifficulty(id));
    this.run = freshRun();
    this.place(-1, 0);
    this.phase = 'title';
    this.banner = null;
    this.lastResult = null;
    this.rig.watching = false;
    this.rig.snap();
    this.stream(99);
    this.emit();
  }

  setDressing(open: boolean): void {
    this.rig.dressing = open;
  }

  private refreshCast(): void {
    const leader = CREWMATE_DEFS.find(c => c.id === this.save.leader && this.save.unlockedCrew.includes(c.id));
    this.stage.setCrew(this.equippedDefs(), leader, this.save.looks);
  }

  dressRunner(id: string, look?: Look): void {
    if (this.phase !== 'title' || (id !== 'captain' && !this.save.unlockedCrew.includes(id))) return;
    this.save.leader = id;
    if (look) this.save.looks = { ...this.save.looks, [id]: look };
    this.refreshCast();
    this.persist();
  }

  private equippedDefs(): CrewmateDef[] {
    return this.save.equippedCrew.map((id) => CREWMATE_DEFS.find((c) => c.id === id)).filter((c): c is CrewmateDef => !!c);
  }

  private gear() {
    return GEAR_DEFS[clamp(this.save.gearTier - 1, 0, GEAR_DEFS.length - 1)];
  }

  private endlessLevel(chunkIndex: number): number {
    return Math.min(1000, this.endless.start + chunkIndex * 3);
  }

  /** The level whose speed, pursuer and telegraphs apply right now. */
  private paceLevel(): number {
    return this.builder ? this.endlessLevel(Math.max(0, Math.floor(-this.state.z / CHUNK_LEN))) : this.levelId;
  }

  private runSpeed(): number {
    const min = calcMinSpeed(this.paceLevel());
    if (this.mode === 'watch') return min;
    const own = speedStatToWorldVelocity(this.save.speedStat + (this.run.banked ? 0 : this.run.speedGained));
    return clamp(own, min, min * SPEED_CAP);
  }

  private extendEndless(toIndex: number): void {
    const builder = this.builder!;
    const e = this.endless;
    while (e.next <= toIndex) {
      const index = e.next++;
      const levelId = this.endlessLevel(index);
      const pressure = calcPressure(levelId);
      if (!e.plan.length) e.plan.push(...buildSequence(14, levelId, pressure, e.rng).slice(1, -1));
      const archetype: ChunkArchetype = index === 0 ? 'START_DOCK' : e.plan.shift()!;
      const chunk = builder.add({
        index,
        archetype,
        levelId,
        saga: this.saga,
        pressure,
        envelope: ENVELOPE[archetype],
        minSpeed: calcMinSpeed(levelId),
        seed: hashSeed(this.saga.sagaId, index * 131 + levelId, e.salt),
      });
      this.world.addChunk(chunk);
      // Endless runs never replay a tape or revisit retired chunks.
      builder.tape.length = 0;
      builder.chunks.length = 0;
      if (index >= 10) {
        const old = index - 10;
        for (const o of this.world.obstaclesIn(old) ?? []) this.world.disabled.delete(o.id);
        this.world.removeChunk(old);
        builder.world.removeChunk(old);
        this.pickups.delete(old);
      }
    }
  }

  /** Keep the chunks around the runner built, adding at most `budget` per call. */
  private stream(budget: number): void {
    const here = Math.max(0, Math.floor(-this.state.z / CHUNK_LEN));
    const from = Math.max(0, here - 2);
    let to = here + 6;
    if (this.builder) this.extendEndless(to);
    else if (this.level) to = Math.min(to, this.level.numChunks - 1);
    for (const index of this.stage.chunkIndices()) {
      if (index < from || index > to) this.stage.removeChunk(index);
    }
    let added = 0;
    for (let index = from; index <= to && added < budget; index++) {
      if (this.stage.hasChunk(index)) continue;
      const chunk = this.world.getChunk(index);
      if (!chunk) continue;
      let states = this.pickups.get(index);
      if (!states) {
        states = chunk.objects.map((obj) => ({ obj, x: obj.x, y: obj.y, z: obj.z, collected: false }));
        this.pickups.set(index, states);
      }
      this.stage.addChunk(chunk, states);
      added++;
    }
  }

  // ------------------------------------------------------------------ run setup

  private createConfig(): RunnerConfig {
    // the autopilot replays the verification run, so it must use the verifier's physics
    if (this.mode === 'watch') return createRunnerConfig(calcMinSpeed(this.levelId));
    const save = this.save;
    const { passives } = getCrewMultipliers(save.equippedCrew);
    return createRunnerConfig(this.runSpeed(), {
      maxJumps: 2 + this.gear().extraJumps + (passives.has('skywalk') ? 1 : 0),
      jumpVelocity: JUMP_VELOCITY * (1 + save.jumpUpgradeLevel * 0.035) * (save.equippedCrew.includes('brook') ? 1.08 : 1),
      iceGrip: passives.has('freeze') ? 16 : 3.5,
      quicksandImmune: passives.has('swimmer'),
      softObstacles: save.gearTier >= 4,
    });
  }

  /** Stand the runner at (x, z) with the pursuer a safe distance behind. */
  private place(z: number, x: number): void {
    this.state = createRunnerState(createRunnerConfig(0), z, x);
    this.cfg = this.createConfig();
    this.state = createRunnerState(this.cfg, z, x);
    this.prev.x = x;
    this.prev.y = 0;
    this.prev.z = z;
    this.patrol = new Patrol();
    this.waveZ = z + 22;
    this.accumulator = 0;
    this.tick = 0;
    this.hitstop = 0;
    this.flash = 0;
    this.splashed = false;
    this.run.shields = this.run.maxShields;
    this.input.clear();
    this.assist.reset();
    this.style.reset();
    this.lesson = null;
    this.slowT = 0;
    this.stage.captain.reset();
  }

  private beginRun(): void {
    this.run = freshRun();
    if (this.mode !== 'watch') {
      const { passives } = getCrewMultipliers(this.save.equippedCrew);
      this.run.maxShields = this.save.hakiArmament + (passives.has('shield') ? 1 : 0);
    }
    this.lastResult = null;
    this.banner = null;
    this.rig.watching = this.mode === 'watch';
    this.place(-1, 0);
    this.stream(99);
    this.countdown = COUNTDOWN;
    this.phase = 'countdown';
    this.emit();
  }

  startLevel(levelId: number): void {
    this.bankNonstop();
    const id = clamp(Math.floor(levelId), 1, 1000);
    this.audio.unlock();
    this.mode = 'story';
    this.save.selectedLevel = id;
    this.persist();
    this.loadLevel(buildStoryLevel(id), storyDifficulty(id));
    this.beginRun();
    if (id % 100 === 0) this.showBanner(`SAGA ${this.saga.sagaId} FINALE: ${this.saga.capstoneBoss}`);
    else if (id % 25 === 0) this.showBanner(`BOSS CHASE · ${this.level!.actName}`);
  }

  startNextLevel(): void {
    this.startLevel(Math.min(1000, (this.lastResult?.levelId ?? this.levelId) + 1));
  }

  startDaily(): void {
    this.audio.unlock();
    const daily = getDailySeedLevel();
    const level = generateLevel(daily.levelId, { salt: daily.seedSalt });
    this.mode = 'daily';
    this.loadLevel(level, difficultyOf(measureLevel(level).rating));
    this.beginRun();
    this.showBanner(`DAILY BUSTER CALL · LV. ${daily.levelId}`);
  }

  /** Watch the verification bot clear a level: proof that it can be done. */
  startWatch(levelId = this.save.selectedLevel): void {
    this.audio.unlock();
    const id = clamp(Math.floor(levelId), 1, 1000);
    this.mode = 'watch';
    this.loadLevel(buildStoryLevel(id), storyDifficulty(id));
    this.beginRun();
    this.showBanner(`AUTOPILOT · LV. ${id}`);
  }

  startEndless(nonstop = false): void {
    this.audio.unlock();
    const start = clamp(this.save.highestLevel, 1, 1000);
    const salt = (Math.random() * 0xffffffff) >>> 0;
    this.mode = nonstop ? 'nonstop' : 'endless';
    this.levelId = start;
    this.saga = getSagaConfig(start);
    this.level = null;
    this.endless = { next: 0, start, salt, plan: [], rng: createRng(salt) };
    this.builder = new LevelBuilder(hashSeed(this.saga.sagaId, start, salt), calcMinSpeed(start));
    this.world = new SimWorld();
    this.difficulty = storyDifficulty(start);
    this.state = createRunnerState(this.cfg);
    this.mountCourse(null);
    this.beginRun();
    this.showBanner(nonstop ? 'NONSTOP · AUTO RESCUE ON' : 'ENDLESS GRAND LINE');
  }

  restartLevel(fromCheckpoint = false): void {
    if (fromCheckpoint && this.run.checkpoint && this.phase === 'gameover') this.respawn();
    else if (this.mode === 'nonstop') {
      this.bankNonstop();
      this.startEndless(true);
    } else if (this.mode === 'endless') this.startEndless();
    else if (this.mode === 'daily') this.startDaily();
    else if (this.mode === 'watch') this.startWatch(this.levelId);
    else this.startLevel(this.levelId);
  }

  private respawn(): void {
    const checkpoint = this.run.checkpoint!;
    const elapsed = this.state.t;
    // everything earned so far is already banked
    this.run.berries = 0;
    this.run.speedGained = 0;
    this.run.banked = false;
    this.run.combo = 0;
    this.run.fruit = null;
    this.world.disabled.clear();
    this.stage.restore();
    this.place(checkpoint.z, checkpoint.x);
    this.state.t = elapsed;
    this.state.invuln = 1.8;
    this.lastResult = null;
    this.stream(99);
    this.rig.snap();
    this.countdown = 1;
    this.phase = 'countdown';
    this.emit();
  }

  pause(): void {
    if (this.phase !== 'playing' && this.phase !== 'countdown') return;
    this.resumeTo = this.phase;
    this.phase = 'paused';
    this.input.clear();
    this.emit();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.phase = this.resumeTo;
    this.accumulator = 0;
    this.input.clear();
    this.emit();
  }

  private togglePause(): void {
    if (this.menuOpen) return;
    if (this.phase === 'paused') this.resume();
    else this.pause();
  }

  private bankNonstop(): void {
    if (this.mode === 'nonstop' && !this.run.banked) this.bank(false);
  }

  returnToTitle(): void {
    this.bankNonstop();
    this.loadTitle(this.save.selectedLevel);
  }

  private confirm(): void {
    if (this.menuOpen) return;
    if (this.phase === 'title') this.startLevel(this.save.selectedLevel);
    else if (this.phase === 'victory' && this.mode === 'story') this.startNextLevel();
    else if (this.phase === 'victory' || this.phase === 'gameover') this.restartLevel(false);
  }

  setCameraView(view: CameraView): void {
    this.rig.setView(view);
    this.save.cameraView = view;
    this.input.clear();
    this.persist();
    this.emit();
  }

  cycleCameraView(step: number): void {
    const i = CAMERA_VIEWS.findIndex((v) => v.id === this.rig.view);
    this.setCameraView(CAMERA_VIEWS[(i + step + CAMERA_VIEWS.length) % CAMERA_VIEWS.length].id);
  }

  toggleMute(): boolean {
    this.save.muted = !this.save.muted;
    this.audio.unlock();
    this.audio.setMuted(this.save.muted);
    this.persist();
    return this.save.muted;
  }

  setLaneAssist(on: boolean): void {
    this.save.laneAssist = on;
    this.assist.reset();
    this.persist();
  }

  setMusic(on: boolean): void {
    this.save.music = on;
    this.audio.unlock();
    this.audio.setMusicEnabled(on);
    this.persist();
  }

  mobileJump(): void {
    this.input.jump();
  }

  mobileSlide(): void {
    this.input.slide();
  }

  mobileDash(): void {
    this.input.dash();
  }

  // ------------------------------------------------------------------ loop

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = clamp((now - this.lastFrame) / 1000, 0, 0.1);
    this.lastFrame = now;
    this.advance(dt);
    this.draw(dt);
  };

  private advance(dt: number): void {
    if (this.phase === 'countdown') {
      this.countdown -= dt;
      if (this.countdown <= 0) {
        this.countdown = 0;
        this.phase = 'playing';
        this.input.clear();
        this.emit();
      }
    } else if (this.phase === 'playing') {
      if (this.hitstop > 0) this.hitstop -= dt;
      else {
        const pace = this.slowT > 0 ? 0.55 : 1;
        if (this.slowT > 0) this.slowT -= dt;
        this.accumulator = Math.min(this.accumulator + dt * pace, TICK * MAX_STEPS);
        while (this.accumulator >= TICK && this.phase === 'playing') {
          this.accumulator -= TICK;
          this.simulate();
        }
      }
    } else if (this.phase === 'finishing') {
      this.animateFinish(dt);
    }
    if (this.bannerT > 0 && this.phase !== 'paused' && (this.bannerT -= dt) <= 0) this.banner = null;
    if (this.lessonT > 0 && this.phase !== 'paused' && (this.lessonT -= dt) <= 0) this.lesson = null;
    this.hudClock += dt;
    if (this.hudClock >= (this.phase === 'countdown' ? 0.03 : 0.066)) {
      this.hudClock = 0;
      if (this.phase === 'playing' || this.phase === 'countdown' || this.phase === 'finishing') this.emit();
    }
  }

  /** Skip ahead without drawing; used by automated checks. */
  fastForward(seconds: number): void {
    if (this.phase === 'countdown') this.phase = 'playing';
    for (let t = 0; t < seconds && this.phase === 'playing'; t += TICK) {
      this.simulate();
      this.stream(1);
    }
    this.rig.snap();
    this.emit();
  }

  private simulate(): void {
    const s = this.state;
    const watching = this.mode === 'watch';
    this.prev.x = s.x;
    this.prev.y = s.y;
    this.prev.z = s.z;
    const impact = -s.vy;

    const controls = this.controls;
    if (watching) controlsFromByte(this.level!.tape[this.tick] ?? 0, controls);
    else {
      this.cfg.baseSpeed = this.runSpeed();
      this.input.sample(controls);
      controls.steer *= this.rig.steerSign(this.stage.camera);
      if (this.save.laneAssist) controls.steer = this.assist.apply(controls.steer, s.x, s.vx, s.grounded && s.onTile === Tile.ICE);
    }
    this.tick++;

    this.events.length = 0;
    stepRunner(s, controls, this.world, this.cfg, this.events);
    for (const e of this.events) this.onSimEvent(e, impact);
    if (!watching) this.applyRunRules();
    this.collect();
    if (!watching) this.teach();

    if (this.mode === 'nonstop' && s.fell) {
      s.fell = false;
      s.y = this.prev.y = 1;
      s.vy = this.cfg.jumpVelocity;
      s.diving = false;
      s.jumpsLeft = this.cfg.maxJumps - 1;
      this.rescue();
    }
    if (s.fell) return this.finish('fell', 'Fell into the Grand Line sea!');
    if (s.hit !== NO_HIT && !this.absorbHit()) {
      const obstacle = s.hit === LAVA_HIT ? null : this.findObstacle((o) => o.id === s.hit);
      return this.finish('hit', s.hit === LAVA_HIT ? 'Incinerated by magma pool!' : HIT_REASON[obstacle?.kind ?? 'BARRICADE']);
    }
    if (!watching) {
      const move = this.style.update(s, this.world);
      if (move) this.reward(move);
    }
    if (this.level && s.z <= -this.level.length - 3) return this.finish('win');

    const chase = this.builder
      ? calcWaveVelocity(this.paceLevel()) * (1 + Math.min(0.45, -s.z / 5000))
      : this.level!.waveSpeed;
    this.waveZ = Math.min(this.waveZ - chase * TICK, s.z + 44);
    if (!watching) {
      const action = this.patrol.step(s);
      if (action === 'warning') {
        this.emit();
        this.audio.playHint();
      } else if (action === 'evade') {
        this.reward({ label: 'DODGED', color: '#67e8f9' });
      } else if (action === 'tag') {
        this.run.combo = 0;
        this.waveZ = Math.min(this.waveZ, Math.max(s.z + 3, this.waveZ - 6));
        this.audio.playHit();
        this.flashScreen(0xff4433, 0.3);
        this.showBanner('TAGGED · COMBO LOST');
      }
      if (s.cannonT <= 0 && this.waveZ <= s.z + 1.4) {
        if (this.mode === 'nonstop') this.rescue();
        else return this.finish('caught', `Caught by ${this.saga.pursuerName}!`);
      }
    }
    this.stream(1);
  }

  /** A skilful pass pays berries, keeps the combo going and tops up the Burst meter. */
  private reward(move: StyleMove): void {
    const run = this.run;
    const s = this.state;
    run.styleMoves++;
    run.combo++;
    run.comboT = 2.8;
    const bonus = Math.round(10 * (1 + Math.min(1.5, run.combo * 0.08)));
    run.berries += bonus;
    s.dashCd = Math.max(0, s.dashCd - 0.6);
    this.audio.playStyle();
    this.stage.effects.floatText(`${move.label} +${bonus}`, move.color, s.x, s.y + 2.5, s.z - 2);
  }

  /** Explain each kind of hazard once, just before it first matters. */
  private teach(): void {
    if (this.tick % 6 !== 0 || this.lesson) return;
    const lesson = nextLesson(this.world, this.state, this.seen);
    if (!lesson) return;
    this.seen.add(lesson.key);
    this.save.seenHints = [...this.seen];
    this.persist();
    this.lesson = lesson;
    this.lessonT = 2.8;
    this.slowT = 1.1;
    this.audio.playHint();
    this.emit();
  }

  private onSimEvent(e: SimEvent, impact: number): void {
    const s = this.state;
    const fx = this.stage.effects;
    switch (e.type) {
      case 'jump':
        this.audio.playJump(false);
        fx.burst(s.x, 0.15, s.z, 0xe7e5e4, 7, { speed: 3, up: 1.2, size: 0.4, life: 0.35, bright: false });
        break;
      case 'doubleJump':
        this.audio.playJump(true);
        fx.shockwave(s.x, s.y, s.z, 0x7dd3fc, 1.7);
        fx.burst(s.x, s.y + 0.3, s.z, 0x38bdf8, 10, { up: 1 });
        this.stage.captain.somersault();
        break;
      case 'land':
        this.onLand(impact);
        break;
      case 'slide':
        fx.burst(s.x, Math.max(0.1, s.y), s.z, 0xd6d3d1, 7, { speed: 3.5, up: 1, size: 0.45, life: 0.4, bright: false });
        break;
      case 'dash':
        this.audio.playBoost();
        this.rig.addShake(0.22);
        fx.burst(s.x, s.y + 0.8, s.z, 0xfacc15, 16);
        break;
      case 'boost':
        this.audio.playBoost();
        fx.burst(s.x, s.y + 0.3, s.z, 0x22d3ee, 12);
        break;
      case 'cannon':
        this.audio.playCannon();
        this.rig.addShake(0.5);
        fx.burst(s.x, 1.4, s.z, 0xf97316, 28, { speed: 9 });
        fx.shockwave(s.x, 0, s.z, 0xffb347, 4.5);
        this.showBanner('COUP DE BURST LAUNCH!');
        break;
      case 'ring':
        this.audio.playJump(true);
        fx.burst(s.x, s.y + 0.8, s.z, 0x7dd3fc, 20);
        this.stage.captain.somersault();
        break;
      case 'stumble':
        this.audio.playHit();
        this.rig.addShake(0.45);
        this.flashScreen(0xff5544, 0.45);
        this.breakObstacle(e.id!, 0xa9713a);
        this.showBanner('STUMBLED!');
        break;
      case 'smash':
        this.audio.playShieldBlock();
        this.rig.addShake(0.3);
        this.breakObstacle(e.id!, 0xa9713a);
        break;
      case 'crumble':
        this.stage.crumble(e.id!);
        break;
    }
  }

  private onLand(impact: number): void {
    const s = this.state;
    const heavy = impact > HARD_LANDING;
    const fx = this.stage.effects;
    fx.burst(s.x, 0.1, s.z, 0xe7e5e4, heavy ? 10 : 5, { speed: 3.5, up: 1, size: 0.42, life: 0.35, bright: false });
    if (!heavy || this.mode === 'watch') {
      if (heavy) this.audio.playLand(false);
      return;
    }
    const gear = this.save.gearTier;
    this.audio.playLand(gear >= 3);
    if (gear >= 3) {
      // Gear 3 and up: the landing shockwave shatters nearby boulders
      this.rig.addShake(0.16);
      fx.shockwave(s.x, 0, s.z, 0xffd166, 3.4);
      let boulder: Obstacle | null;
      while ((boulder = this.findObstacle((o) => o.kind === 'ROLLING_BOULDER' && Math.hypot(o.x - s.x, o.z - s.z) < 5.5))) {
        this.breakObstacle(boulder.id, 0xf59e0b);
      }
    }
    if ((gear >= 5 || this.run.fruit === 'RUBBER') && s.slideT <= 0) {
      // bounce, keeping a full ground jump available for the whole hop
      s.vy = 6.2;
      s.grounded = false;
      s.coyote = 0.45;
      s.jumpsLeft = this.cfg.maxJumps;
    }
  }

  /** First live obstacle near the runner that matches. */
  private findObstacle(match: (o: Obstacle) => boolean): Obstacle | null {
    const here = this.world.chunkIndexAt(this.state.z);
    for (let i = here - 1; i <= here + 1; i++) {
      for (const o of this.world.obstaclesIn(i) ?? []) {
        if (!this.world.disabled.has(o.id) && match(o)) return o;
      }
    }
    return null;
  }

  private breakObstacle(id: number, color: number): void {
    this.world.disabled.add(id);
    const o = this.stage.destroyObstacle(id);
    if (o) this.stage.effects.burst(o.x, 1.1, o.z, color, 20, { speed: 7, size: 0.38 });
  }

  private rescue(): void {
    const s = this.state;
    s.invuln = 1.8;
    this.waveZ = s.z + 22;
    this.run.combo = 0;
    this.audio.playShieldBlock();
    this.stage.effects.shockwave(s.x, 0, s.z, 0x67e8f9, 3);
    this.showBanner('RESCUED · KEEP RUNNING');
  }

  private absorbHit(): boolean {
    const s = this.state;
    const run = this.run;
    run.hits++;
    run.combo = 0;
    this.rig.addShake(0.58);
    this.hitstop = 0.055;
    if (run.shields <= 0 && this.mode === 'nonstop') {
      if (s.hit !== LAVA_HIT) this.breakObstacle(s.hit, 0x38bdf8);
      this.rescue();
      return true;
    }
    if (run.shields <= 0) {
      this.flashScreen(0xff4433, 0.7);
      return false;
    }
    run.shields--;
    s.invuln = 1.35;
    if (s.hit !== LAVA_HIT) this.breakObstacle(s.hit, 0x38bdf8);
    this.flashScreen(0x66ccff, 0.45);
    this.audio.playShieldBlock();
    this.stage.effects.burst(s.x, s.y + 0.8, s.z, 0x38bdf8, 22, { speed: 7 });
    this.showBanner('HAKI SHIELD BLOCK!');
    return true;
  }

  private setFruit(fruit: DevilFruitType | null): void {
    this.run.fruit = fruit;
    this.run.fruitT = fruit ? 9 : 0;
    this.cfg.seaWalker = fruit === 'ICE';
  }

  /** Fruit timers, the +1 speed tick, combo decay and the crew's automatic skills. */
  private applyRunRules(): void {
    const s = this.state;
    const run = this.run;
    const crew = getCrewMultipliers(this.save.equippedCrew);

    if (run.comboT > 0 && (run.comboT -= TICK) <= 0) run.combo = 0;
    if (run.fruit) {
      if (run.fruit === 'FLAME' || run.fruit === 'LIGHT') s.invuln = Math.max(s.invuln, 0.25);
      if (run.fruit === 'LIGHT') s.boostT = Math.max(s.boostT, 0.1);
      if ((run.fruitT -= TICK) <= 0) this.setFruit(null);
    }

    run.speedClock += TICK;
    if (run.speedClock >= 0.65) {
      run.speedClock = 0;
      const gain = Math.max(1, Math.round(this.gear().speedGainMult * crew.speedMult * calcRebirthMult(this.save.rebirths)));
      run.speedGained += gain;
      this.audio.playSpeedTick();
      this.stage.effects.floatText(`+${gain}`, '#7dd3fc', s.x + 0.9, s.y + 2.1, s.z - 1);
    }

    const due = (key: keyof typeof run.skills, every: number) => {
      if (!crew.passives.has(key === 'sniper' || key === 'slicer' || key === 'boost' || key === 'burn' ? key : 'liberation')) return false;
      if ((run.skills[key] -= TICK) > 0) return false;
      run.skills[key] = every;
      return true;
    };
    const ahead = (range: number, kinds: (k: ObstacleKind) => boolean) =>
      this.findObstacle((o) => kinds(o.kind) && o.z < s.z - 3 && o.z > s.z - range);
    if (due('sniper', 6)) {
      const o = ahead(32, (k) => k === 'ROLLING_BOULDER');
      if (o) this.breakObstacle(o.id, 0xa3e635);
    }
    if (due('slicer', 7)) {
      const o = ahead(26, (k) => k === 'SWINGING_GATE' || k === 'SPINNING_BLADE');
      if (o) this.breakObstacle(o.id, 0x22c55e);
    }
    if (due('burn', 9)) {
      const o = ahead(24, (k) => k.endsWith('_AOE'));
      if (o) this.breakObstacle(o.id, 0xf97316);
    }
    if (due('boost', 14)) {
      s.dashT = 1.6;
      s.invuln = Math.max(s.invuln, 1.7);
      this.audio.playBoost();
      this.showBanner('COUP DE BURST!');
    }
    if (due('liberation', 18)) {
      run.shields = Math.min(run.maxShields + 1, run.shields + 1);
      s.boostT = Math.max(s.boostT, 2.2);
      this.audio.playFruit();
      this.showBanner('LIBERATION FEVER!');
    }

    // running dust, or pale speed vapor from Gear 2 up
    this.dustClock += TICK;
    if (s.grounded && this.dustClock > 0.07) {
      this.dustClock = 0;
      const vapor = this.save.gearTier >= 2;
      this.stage.effects.puff(s.x + (Math.random() - 0.5) * 0.5, vapor ? 1 : 0.1, s.z + 0.4, (Math.random() - 0.5) * 1.4, vapor ? 1.6 : 0.7, 3, vapor ? 0xdbeafe : 0xddd6cb, vapor ? 0.34 : 0.28, 0.4);
    }
  }

  private collect(): void {
    const s = this.state;
    const watching = this.mode === 'watch';
    const run = this.run;
    const { passives } = getCrewMultipliers(this.save.equippedCrew);
    const magnet = watching ? 0 : (passives.has('navigator') ? 6.2 : passives.has('magnet') ? 4.4 : 2.3) + this.save.hakiObservation * 0.55;
    const fx = this.stage.effects;
    const here = this.world.chunkIndexAt(s.z);

    for (let i = here - 1; i <= here + 1; i++) {
      for (const p of this.pickups.get(i) ?? []) {
        if (p.collected) continue;
        const dx = s.x - p.x;
        const dz = s.z - p.z;
        const near = Math.hypot(dx, dz);
        switch (p.obj.kind) {
          case 'BERRY':
            if (near < magnet) {
              const pull = 1 - Math.exp(-14 * TICK);
              p.x += dx * pull;
              p.y += (s.y + 0.8 - p.y) * pull;
              p.z += dz * pull;
            }
            if (near < 1.25 && Math.abs(s.y + 0.8 - p.y) < 2) {
              p.collected = true;
              run.combo++;
              run.comboT = 2.4;
              run.berries += Math.round((p.obj.value ?? 5) * (1 + Math.min(1.5, run.combo * 0.08)));
              this.audio.playBerry();
              fx.burst(p.x, p.y, p.z, 0xfacc15, 5, { speed: 2.5, up: 2, size: 0.2, life: 0.35 });
            }
            break;
          case 'DEVIL_FRUIT_CHEST':
            if (near < 1.7 && s.y < 2.4) {
              p.collected = true;
              const fruit = p.obj.fruit ?? 'FLAME';
              fx.burst(p.x, 1.2, p.z, FRUIT_COLORS[fruit], 24, { speed: 6 });
              this.audio.playFruit();
              if (watching) break;
              this.setFruit(fruit);
              run.berries += 65;
              this.showBanner(`DEVIL FRUIT: ${fruit} SURGE!`);
            }
            break;
          case 'PONEGLYPH':
            if (near < 2.2 && s.y < 3) {
              p.collected = true;
              fx.burst(p.x, 1.5, p.z, 0xef4444, 24, { speed: 6 });
              this.audio.playPoneglyph();
              if (watching) break;
              run.poneglyph = true;
              run.berries += 250;
              this.showBanner('ROAD PONEGLYPH SHARD ACQUIRED!');
            }
            break;
          case 'CHECKPOINT':
            if (s.z <= p.z && !watching) {
              p.collected = true;
              const chunk = this.world.getChunk(i)!;
              run.checkpoint = { z: p.z, x: laneCenterX(chunk.golden[0]) };
              this.audio.playUpgrade();
              this.showBanner('CHECKPOINT REACHED!');
            }
            break;
          default:
            break;
        }
      }
    }
  }

  // ------------------------------------------------------------------ endings

  private finish(style: FinishStyle, reason?: string): void {
    if (this.phase !== 'playing') return;
    this.phase = 'finishing';
    this.finishStyle = style;
    this.finishT = 0;
    this.accumulator = 0;
    this.setFruit(null);
    this.lastResult = this.bank(style === 'win', reason);
    const s = this.state;
    if (style === 'win') this.audio.playVictory();
    else {
      this.audio.playHit();
      if (style === 'hit') s.vy = 8.5;
      this.stage.effects.burst(s.x, s.y + 0.8, s.z, 0xef4444, 22, { speed: 7 });
    }
    this.emit();
  }

  private animateFinish(dt: number): void {
    const s = this.state;
    const style = this.finishStyle;
    this.finishT += dt;
    this.prev.x = s.x;
    this.prev.y = s.y;
    this.prev.z = s.z;
    if (style === 'win') {
      // jog to a stop on the pier while fireworks go up
      const goal = -this.level!.length - 15;
      s.z += (goal - s.z) * (1 - Math.exp(-2.6 * dt));
      s.x *= Math.exp(-2 * dt);
      s.y = Math.max(0, s.y - 12 * dt);
      s.speed = Math.max(0, (s.z - goal) * 2.6);
      s.grounded = s.y === 0;
      if (Math.floor(this.finishT * 5) !== Math.floor((this.finishT - dt) * 5)) {
        const colors = [0xfacc15, 0x38bdf8, 0xfb7185, 0x4ade80];
        this.stage.effects.burst((Math.random() - 0.5) * 16, 6 + Math.random() * 5, goal - 6 - Math.random() * 8, colors[Math.floor(Math.random() * 4)], 34, { speed: 7, up: 3, gravity: 5, life: 1.1, size: 0.4 });
      }
    } else {
      s.vy -= GRAVITY * dt;
      s.y += s.vy * dt;
      if (style === 'fell') {
        s.z -= s.speed * 0.4 * dt;
        if (!this.splashed && s.y < SEA_LEVEL + 0.4) {
          this.splashed = true;
          this.stage.effects.burst(s.x, SEA_LEVEL + 0.5, s.z, 0xe0f2fe, 40, { speed: 6, up: 9, size: 0.5, bright: false });
          this.stage.effects.shockwave(s.x, SEA_LEVEL + 0.4, s.z, 0xbae6fd, 4);
          this.audio.playLand(true);
        }
      } else if (s.y < 0) {
        s.y = 0;
        s.vy = 0;
      }
      if (style === 'hit') s.z += 4 * dt * Math.max(0, 1 - this.finishT * 1.8);
      s.speed *= Math.exp(-4 * dt);
      this.waveZ = Math.max(s.z - 2, this.waveZ - (style === 'caught' ? 16 : 7) * dt);
    }
    if (this.finishT >= (style === 'win' ? 1.8 : 1.3)) {
      this.phase = style === 'win' ? 'victory' : 'gameover';
      this.emit();
    }
  }

  /** Pay out the run into the save file and describe it for the result screen. */
  private bank(victory: boolean, reason?: string): RunResult {
    const s = this.state;
    const run = this.run;
    const save = this.save;
    const total = this.level?.totalMeters ?? 0;
    const distance = victory ? total : Math.max(0, Math.round(-s.z * METERS_PER_UNIT));
    let berries = 0;
    let bounty = 0;
    let stars = 0;
    let speed = 0;

    if (this.mode !== 'watch') {
      const crew = getCrewMultipliers(save.equippedCrew);
      const unlockedBefore = save.highestLevel;
      berries = Math.round(run.berries * crew.berryMult * calcRebirthMult(save.rebirths));
      speed = run.speedGained;
      save.totalRuns++;
      if (victory && this.level) {
        const { id, isMilestone, parTime } = this.level;
        berries += calcBerryClearReward(id, crew.berryMult, save.rebirths, save.gearTier);
        bounty = Math.round(50000 * Math.pow(1.008, id) * (isMilestone ? 2.5 : 1) * (1 + save.hakiConqueror * 0.1));
        stars = run.hits === 0 || run.poneglyph ? 3 : s.t <= parTime ? 2 : 1;
        save.levelStars[id] = Math.max(stars, save.levelStars[id] ?? 0);
        if (this.mode === 'story' && id >= save.highestLevel && id < 1000) save.highestLevel = id + 1;
        if (this.mode === 'daily') {
          const day = getDailySeedLevel().dateStr;
          if (save.dailyBestDate !== day || save.dailyBestTime === 0 || s.t < save.dailyBestTime) {
            save.dailyBestDate = day;
            save.dailyBestTime = Math.round(s.t * 10) / 10;
          }
        }
        if (run.poneglyph) save.poneglyphShards++;
      } else if (this.mode === 'endless' && distance > save.endlessBestMeters) {
        save.endlessBestMeters = distance;
        bounty = distance * 250;
      }
      save.berries += berries;
      save.totalBerriesEarned += berries;
      save.bounty += bounty;
      save.speedStat += speed;
      // a freshly unlocked gear is equipped straight away
      for (const g of GEAR_DEFS) {
        if (unlockedBefore < g.unlockLevel && save.highestLevel >= g.unlockLevel) save.gearTier = g.tier;
      }
      run.banked = true;
      this.persist();
    }

    return {
      victory,
      mode: this.mode,
      levelId: this.builder ? this.paceLevel() : this.levelId,
      sagaName: this.saga.name,
      distanceMeters: distance,
      totalMeters: total || distance,
      timeSeconds: s.t,
      parTime: this.level?.parTime ?? 0,
      starsEarned: stars,
      berriesEarned: berries,
      bountyGained: bounty,
      speedGained: speed,
      poneglyphFound: run.poneglyph,
      hitsTaken: run.hits,
      styleMoves: run.styleMoves,
      reason,
    };
  }

  // ------------------------------------------------------------------ drawing

  private flashScreen(color: number, amount: number): void {
    this.flashColor.set(color);
    this.flash = amount;
  }

  private showBanner(text: string): void {
    this.banner = text;
    this.bannerT = 2.6;
    this.emit();
  }

  private draw(dt: number): void {
    const s = this.state;
    const phase = this.phase;
    const paused = phase === 'paused';
    const worldDt = paused ? 0 : dt;
    this.clock += worldDt;

    const a = phase === 'playing' ? this.accumulator / TICK : 1;
    const x = this.prev.x + (s.x - this.prev.x) * a;
    const y = this.prev.y + (s.y - this.prev.y) * a;
    const z = this.prev.z + (s.z - this.prev.z) * a;

    const ended = phase === 'victory' || phase === 'gameover' || phase === 'finishing';
    const won = ended && this.finishStyle === 'win';
    const shot: CameraShot = phase === 'title' ? 'title' : won ? 'victory' : ended ? 'ko' : 'run';
    const bursting = phase === 'playing' && (s.boostT > 0 || s.dashT > 0 || s.cannonT > 0);
    this.rig.update(this.stage.camera, { x, y, z, vx: s.vx, speed: s.speed, sliding: s.slideT > 0, bursting }, shot, dt, this.clock);
    const gapAhead = this.waveZ - s.z;
    this.audio.setMood(
      phase === 'title' || phase === 'victory' ? 'calm' : phase === 'paused' || phase === 'countdown' ? 'hushed' : phase !== 'playing' ? 'off' : gapAhead < 9 && this.mode !== 'watch' ? 'chase' : 'run'
    );

    const running = phase === 'playing' || paused;
    const fruit = this.run.fruit;
    this.stage.captain.setForm(this.mode === 'watch' ? 1 : this.save.gearTier, fruit ? FRUIT_COLORS[fruit] : null);
    this.stage.captain.setShield(this.run.shields > 0 || (running && s.invuln > 0.25));

    const title = phase === 'title';
    const boosting = s.boostT > 0 || s.dashT > 0 || s.cannonT > 0;
    const blasts = this.stage.update({
      dt: worldDt,
      time: this.clock,
      runTime: s.t - (1 - a) * TICK,
      runner: { x, y, z, speed: s.speed },
      pose: {
        dressing: this.rig.dressing,
        time: this.clock,
        speed: s.speed,
        vy: s.vy,
        vx: s.vx,
        grounded: s.grounded,
        sliding: s.slideT > 0,
        diving: s.diving,
        dashing: s.dashT > 0,
        cannon: s.cannonT > 0,
        mode: title || phase === 'countdown' ? 'idle' : won && s.speed < 3 ? 'victory' : ended && !won ? 'ko' : 'run',
      },
      telegraph: calcTelegraphDuration(this.paceLevel(), this.save.hakiObservation),
      patrol: !title && !ended && this.mode !== 'watch' ? this.patrol : null,
      pursuerZ: title ? null : this.waveZ,
      overGround: this.world.tileAt(x, z) !== Tile.GAP,
      iceFloe: fruit === 'ICE' && s.grounded && this.world.tileAt(x, z) === Tile.GAP,
      showCaptain: !this.rig.hidesRunner && !(this.finishStyle === 'fell' && ended && s.y < SEA_LEVEL),
      faceCamera: title || (won && s.speed < 3),
      hideOverhead: this.rig.hidesOverhead || title,
      hidePickups: title,
      speedLines: running && boosting && !paused,
      trail: !running ? 0 : boosting ? 1 : fruit ? 0.8 : this.save.gearTier >= 2 && s.speed > 26 ? 0.3 : 0,
      trailColor: fruit ? FRUIT_COLORS[fruit] : s.cannonT > 0 ? 0xffa53d : s.dashT > 0 ? 0xffd34d : 0x67e8f9,
    });

    for (const o of blasts) {
      const distance = Math.abs(o.z - z);
      if (distance > 36 || phase !== 'playing') continue;
      const color = o.kind === 'LIGHTNING_AOE' ? 0x38bdf8 : 0xf97316;
      this.stage.effects.burst(o.x, 0.8, o.z, color, 26, { speed: 8, up: 7 });
      this.stage.effects.shockwave(o.x, 0, o.z, color, o.radius * 2);
      this.audio.playExplosion();
      this.rig.addShake(0.3 * (1 - distance / 40));
    }

    const gap = this.waveZ - s.z;
    this.flash *= Math.exp(-6 * dt);
    this.stage.render({
      rush: running ? clamp((s.speed - 22) / 24, 0, 1) * 0.6 + (boosting ? 0.4 : 0) : 0,
      danger: running ? clamp((11 - gap) / 9, 0, 1) : 0,
      flash: this.flash,
      flashColor: this.flashColor,
      time: this.clock,
    });
  }

  private emit(): void {
    const s = this.state;
    const run = this.run;
    const save = this.save;
    const total = this.level?.totalMeters ?? 0;
    const distance = Math.max(0, Math.round(-s.z * METERS_PER_UNIT));
    const pace = this.paceLevel();
    const length = this.level?.length ?? 0;
    this.onSnapshot({
      phase: this.phase,
      mode: this.mode,
      levelId: pace,
      sagaId: this.saga.sagaId,
      sagaName: this.saga.name,
      actName: this.level?.actName ?? getActInfo(pace).actName,
      pursuerName: this.saga.pursuerName,
      isBoss: !this.builder && this.levelId % 25 === 0,
      distanceMeters: total ? Math.min(distance, total) : distance,
      totalMeters: total,
      progress: total ? clamp(distance / total, 0, 1) : 0,
      speedStat: save.speedStat + (run.banked ? 0 : run.speedGained),
      speedGainedRun: run.speedGained,
      worldVelocity: Math.round(s.speed * 3.6),
      berriesRun: run.berries,
      totalBerries: save.berries,
      shields: run.shields,
      maxShields: run.maxShields,
      jumpsLeft: s.grounded ? this.cfg.maxJumps : s.jumpsLeft,
      maxJumps: this.cfg.maxJumps,
      dashReady: clamp(1 - s.dashCd / DASH_COOLDOWN, 0, 1),
      pursuerGap: Math.max(0, Math.round((this.waveZ - s.z) * METERS_PER_UNIT)),
      pursuerProgress: length ? clamp(-this.waveZ / length, 0, 1) : 0,
      activeFruit: run.fruit,
      fruitTimeLeft: run.fruitT,
      combo: run.combo,
      hitsTaken: run.hits,
      gearTier: save.gearTier,
      elapsed: s.t,
      parTime: this.level?.parTime ?? 0,
      hasCheckpoint: run.checkpoint !== null,
      lastResult: this.lastResult,
      bannerText: this.patrol.targeting && this.phase === 'playing' ? 'DRONE! SWITCH LANES OR SLIDE' : this.banner,
      countdown: this.phase === 'countdown' ? this.countdown : 0,
      cameraView: this.rig.view,
      difficulty: this.builder ? storyDifficulty(pace) : this.difficulty,
      lesson: this.phase === 'playing' ? this.lesson : null,
    });
  }

  // ------------------------------------------------------------------ hub

  private persist(): void {
    persistSave(this.save);
    this.onSaveChange({ ...this.save });
  }

  private spend(cost: number): boolean {
    if (this.save.berries < cost) return false;
    this.save.berries -= cost;
    this.audio.unlock();
    this.audio.playUpgrade();
    return true;
  }

  buySpeedUpgrade(): boolean {
    if (!this.spend(calcUpgradeCost(80, 1.58, this.save.speedUpgradeLevel))) return false;
    this.save.speedUpgradeLevel++;
    this.save.speedStat += Math.round(12 + this.save.speedUpgradeLevel * 8);
    this.persist();
    return true;
  }

  buyJumpUpgrade(): boolean {
    if (this.save.jumpUpgradeLevel >= 12 || !this.spend(calcUpgradeCost(140, 1.85, this.save.jumpUpgradeLevel))) return false;
    this.save.jumpUpgradeLevel++;
    this.persist();
    return true;
  }

  buyHaki(kind: 'obs' | 'arm' | 'conq'): boolean {
    const key = kind === 'obs' ? 'hakiObservation' : kind === 'arm' ? 'hakiArmament' : 'hakiConqueror';
    const level = this.save[key];
    if (level >= 6 || !this.spend(calcUpgradeCost(260, 2.25, level))) return false;
    this.save[key] = level + 1;
    this.persist();
    return true;
  }

  rollCrewmate(): { def: CrewmateDef; isNew: boolean } | null {
    if (!this.spend(220)) return null;
    const r = Math.random();
    const rarity = r > 0.96 ? 'Mythic' : r > 0.84 ? 'Legendary' : r > 0.58 ? 'Epic' : r > 0.28 ? 'Rare' : 'Common';
    const pool = CREWMATE_DEFS.filter((c) => c.rarity === rarity);
    const def = pool[Math.floor(Math.random() * pool.length)];
    const isNew = !this.save.unlockedCrew.includes(def.id);
    if (isNew) {
      this.save.unlockedCrew.push(def.id);
      if (this.save.equippedCrew.length < getMaxCrewSlots(this.save.rebirths)) this.save.equippedCrew.push(def.id);
      this.refreshCast();
    } else {
      this.save.speedStat += 15;
    }
    this.persist();
    return { def, isNew };
  }

  toggleEquipCrew(id: string): void {
    if (!this.save.unlockedCrew.includes(id)) return;
    const equipped = this.save.equippedCrew;
    const at = equipped.indexOf(id);
    if (at >= 0) equipped.splice(at, 1);
    else {
      if (equipped.length >= getMaxCrewSlots(this.save.rebirths)) equipped.shift();
      equipped.push(id);
    }
    this.audio.unlock();
    this.audio.playClick();
    this.refreshCast();
    this.persist();
  }

  selectGear(tier: number): void {
    const gear = GEAR_DEFS.find((g) => g.tier === tier);
    if (!gear || this.save.highestLevel < gear.unlockLevel) return;
    this.save.gearTier = tier;
    this.audio.unlock();
    this.audio.playClick();
    this.persist();
  }

  doRebirth(): boolean {
    if (this.save.speedStat < calcRebirthReq(this.save.rebirths)) return false;
    this.save.rebirths++;
    this.save.speedStat = 25 + this.save.rebirths * 12;
    this.save.speedUpgradeLevel = 0;
    this.save.bounty += 250000 * this.save.rebirths;
    this.audio.unlock();
    this.audio.playVictory();
    this.persist();
    return true;
  }

  /** Show a saga behind the menu. Ignored while a run is in progress. */
  previewSaga(levelId: number): void {
    if (this.phase === 'title') this.loadTitle(levelId);
  }

  private readonly onVisibility = (): void => {
    if (document.hidden) this.pause();
  };

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.observer.disconnect();
    this.input.dispose();
    this.stage.dispose();
    this.audio.dispose();
  }
}

import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as CANNON from 'cannon-es';
import { SoundEngine } from './audio';
import {
  buildAnimatedOcean,
  buildBerryMesh,
  buildBirdcageMesh,
  buildBoulderMesh,
  buildCannonLauncherMesh,
  buildCheckpointMesh,
  buildCrewmateMesh,
  buildFruitChestMesh,
  buildPirateShip,
  buildPlayerRig,
  buildPoneglyphMesh,
  buildPursuerWall,
  buildSpinningBladeMesh,
  buildSwingingGateMesh,
  buildWindRingMesh,
  type PlayerRig,
} from './models';
import { generateLevel, hashSeed, synthesizeChunk } from './pcg';
import {
  BASE_JUMP_VELOCITY,
  BRIDGE_WIDTH,
  CHUNK_LENGTH,
  CREWMATE_DEFS,
  GEAR_DEFS,
  GRAVITY_MPS2,
  METERS_PER_UNIT,
  calcBerryClearReward,
  calcExpectedSpeedStat,
  calcRebirthMult,
  calcRebirthReq,
  calcUpgradeCost,
  calcWaveVelocity,
  getCrewMultipliers,
  getDailySeedLevel,
  getMaxCrewSlots,
  getSagaConfig,
  loadSave,
  persistSave,
  speedStatToWorldVelocity,
} from './sagas';
import {
  createBoostChevronTexture,
  createContactShadowTexture,
  createDeckTextures,
  createHazardFloorTexture,
  createSkyGradientTexture,
} from './textures';
import type {
  CameraMode,
  ChunkData,
  DevilFruitType,
  GameMode,
  GamePhase,
  HazardSpec,
  LevelBlueprint,
  ObjectSpec,
  PlayerSave,
  RunHudSnapshot,
  RunResult,
  SagaConfig,
  TileKind,
} from './types';

// Module-scope scratch math helpers (zero GC inside animation loop)
const _vec3 = new THREE.Vector3();
const _targetCam = new THREE.Vector3();
const _lookAt = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();

interface RuntimeHazard {
  spec: HazardSpec;
  mesh: THREE.Group;
  body?: CANNON.Body;
  destroyed: boolean;
  detonated: boolean;
  telegraphMesh?: THREE.Mesh;
  telegraphFill?: THREE.Mesh;
  telegraphTimer: number;
}

interface RuntimeObject {
  spec: ObjectSpec;
  mesh: THREE.Group;
  collected: boolean;
}

interface RuntimeCrumble {
  mesh: THREE.Mesh;
  body: CANNON.Body;
  triggered: boolean;
  timer: number;
  dropped: boolean;
}

interface MountedChunk {
  data: ChunkData;
  group: THREE.Group;
  bodies: CANNON.Body[];
  hazards: RuntimeHazard[];
  objects: RuntimeObject[];
  crumbles: RuntimeCrumble[];
}

interface Particle {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  active: boolean;
}

export class GrandLineEngine {
  private container: HTMLElement;
  private onSnapshot: (snap: RunHudSnapshot) => void;
  private onSaveChange: (save: PlayerSave) => void;

  private isSoftwareGl: boolean;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private keyLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private fog!: THREE.FogExp2;
  private oceanObj: { mesh: THREE.Mesh; uniforms: { uTime: { value: number } } } | null = null;
  private skyTexture: THREE.Texture | null = null;
  private deckTexCache = new Map<string, { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture }>();
  private floorTexCache = new Map<string, THREE.CanvasTexture>();
  private boostTex!: THREE.CanvasTexture;
  private shadowTex!: THREE.CanvasTexture;
  private contactShadow!: THREE.Mesh;

  // Cannon.js Physics World
  private world!: CANNON.World;
  private matDefault!: CANNON.Material;
  private matIce!: CANNON.Material;
  private playerBody!: CANNON.Body;

  // Actors
  private playerRig!: PlayerRig;
  private crewMeshes: { id: string; mesh: THREE.Group; angleOffset: number }[] = [];
  private pursuerWall: THREE.Group | null = null;
  private finishShip: THREE.Group | null = null;
  private horizonGroup!: THREE.Group;
  private chunksGroup!: THREE.Group;
  private particlePool: Particle[] = [];
  private speedLinesGroup!: THREE.Group;

  // Game State
  public save: PlayerSave;
  public audio = new SoundEngine();
  private phase: GamePhase = 'title';
  private mode: GameMode = 'story';
  private cameraMode: CameraMode = 'chase';
  private blueprint: LevelBlueprint | null = null;
  private activeSaga: SagaConfig = getSagaConfig(1);
  private mountedChunks = new Map<number, MountedChunk>();
  private endlessNextChunk = 0;

  // Run Kinematics
  private runTime = 0;
  private playerZ = 0;
  private playerX = 0;
  private playerY = 1.0;
  private lateralVel = 0;
  private forwardVel = 14;
  private waveZ = 22;
  private grounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpsLeft = 2;
  private maxJumps = 2;
  private shields = 0;
  private maxShields = 0;
  private hitsTaken = 0;
  private invulnTimer = 0;
  private dashTimer = 0;
  private dashCooldown = 0;
  private boostPadTimer = 0;
  private cannonFlyTimer = 0;
  private speedGainTickTimer = 0;
  private speedGainedRun = 0;
  private berriesRun = 0;
  private combo = 0;
  private comboTimer = 0;
  private activeFruit: DevilFruitType | null = null;
  private fruitTimer = 0;
  private poneglyphFound = false;
  private checkpointZ: number | null = null;
  private checkpointX = 0;
  private bannerText: string | null = null;
  private bannerTimer = 0;
  private lastResult: RunResult | null = null;
  private squashY = 1;
  private hitstopTimer = 0;
  private shakeAmp = 0;
  private animTime = 0;
  private runCycle = 0;
  private passiveTimers = { sniper: 4, slicer: 5, boost: 10, burn: 7, liberation: 16 };
  private stepTileKind: TileKind = 'SOLID_DECK';

  // Input
  private heldKeys = new Set<string>();
  private dragActive = false;
  private dragStartX = 0;
  private dragSteer = 0;

  // Loop
  private frameId = 0;
  private lastFrameMs = 0;
  private hudEmitAccum = 0;
  private disposed = false;

  // Shared disposable-light geometries for pooled particles
  private particleGeo = new THREE.OctahedronGeometry(0.24, 0);

  constructor(
    container: HTMLElement,
    onSnapshot: (snap: RunHudSnapshot) => void,
    onSaveChange: (save: PlayerSave) => void
  ) {
    this.container = container;
    this.onSnapshot = onSnapshot;
    this.onSaveChange = onSaveChange;
    this.save = loadSave();
    this.audio.setMuted(this.save.muted);

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.initRendererAndScene();
    this.initPhysicsWorld();
    this.initPoolsAndActors();
    this.bindEvents();

    // Load starting Saga diorama for the live atmospheric Title Screen
    this.loadLevelIntoScene(this.save.selectedLevel, 'story', true);
    this.emitSnapshot();

    this.lastFrameMs = performance.now();
    if (this.isSoftwareGl) {
      this.tick();
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private initRendererAndScene(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.fog = new THREE.FogExp2(0x9fd8f8, 0.0068);
    this.scene.fog = this.fog;

    // Studio environment reflection map via RoomEnvironment (zero external assets)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(60, w / h, 0.3, 460);
    this.camera.position.set(4, 6.5, 11);

    // Balanced warm key + cool hemisphere lighting rig
    this.hemiLight = new THREE.HemisphereLight(0xa8e0ff, 0x3b5266, 0.92);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3d6, 1.9);
    this.keyLight.position.set(16, 28, 12);
    this.keyLight.castShadow = !this.isSoftwareGl;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 2;
    this.keyLight.shadow.camera.far = 95;
    const d = 26;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Subtle rim light for hero silhouette clarity
    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.65);
    rim.position.set(-14, 12, -24);
    this.scene.add(rim);

    this.horizonGroup = new THREE.Group();
    this.chunksGroup = new THREE.Group();
    this.speedLinesGroup = new THREE.Group();
    this.scene.add(this.horizonGroup, this.chunksGroup, this.speedLinesGroup);

    this.boostTex = createBoostChevronTexture('#38bdf8');
    this.shadowTex = createContactShadowTexture();
  }

  private initPhysicsWorld(): void {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -GRAVITY_MPS2, 0),
    });
    this.world.allowSleep = false;
    this.matDefault = new CANNON.Material('default');
    this.matIce = new CANNON.Material('ice');

    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.matDefault, this.matDefault, { friction: 0.25, restitution: 0.05 })
    );
    this.world.addContactMaterial(
      new CANNON.ContactMaterial(this.matDefault, this.matIce, { friction: 0.02, restitution: 0.04 })
    );

    // Player rigid-body sphere proxy (y=0 at feet => center at y=0.65)
    this.playerBody = new CANNON.Body({
      mass: 2.0,
      material: this.matDefault,
      shape: new CANNON.Sphere(0.62),
      position: new CANNON.Vec3(0, 1.0, 0),
      linearDamping: 0.05,
      fixedRotation: true,
    });
    this.world.addBody(this.playerBody);
  }

  private initPoolsAndActors(): void {
    this.playerRig = buildPlayerRig();
    this.playerRig.setGearVisual(this.save.gearTier, null);
    this.scene.add(this.playerRig.root);

    this.contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false, opacity: 0.55 })
    );
    this.contactShadow.rotation.x = -Math.PI * 0.5;
    this.contactShadow.position.y = 0.03;
    this.scene.add(this.contactShadow);

    this.rebuildCrewMeshes();

    // Pooled particle bursts
    for (let i = 0; i < 48; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.particlePool.push({ mesh, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.5, active: false });
    }

    // Screen-aligned subtle anime speed lines attached around camera path
    const lineMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.32 });
    const lineGeo = new THREE.BoxGeometry(0.06, 0.06, 5.5);
    for (let i = 0; i < 16; i++) {
      const line = new THREE.Mesh(lineGeo, lineMat);
      const angle = (i / 16) * Math.PI * 2;
      const rad = 5.5 + (i % 3) * 1.4;
      line.position.set(Math.cos(angle) * rad, Math.sin(angle) * rad * 0.65 + 3.2, -10 - (i % 4) * 5);
      this.speedLinesGroup.add(line);
    }
    this.speedLinesGroup.visible = false;
  }

  private rebuildCrewMeshes(): void {
    for (const cm of this.crewMeshes) this.scene.remove(cm.mesh);
    this.crewMeshes = [];
    this.save.equippedCrew.forEach((id, idx) => {
      const def = CREWMATE_DEFS.find((c) => c.id === id);
      if (!def) return;
      const mesh = buildCrewmateMesh(def);
      this.scene.add(mesh);
      this.crewMeshes.push({
        id,
        mesh,
        angleOffset: (idx / Math.max(1, this.save.equippedCrew.length)) * Math.PI * 2,
      });
    });
  }

  private applyBiomeAtmosphere(saga: SagaConfig): void {
    this.activeSaga = saga;
    if (this.skyTexture) this.skyTexture.dispose();
    this.skyTexture = createSkyGradientTexture(saga.palette.skyTop, saga.palette.skyBottom);
    this.scene.background = this.skyTexture;
    this.fog.color.set(saga.palette.fogColor);
    this.fog.density = saga.fogDensity;
    this.keyLight.color.set(saga.palette.keyLight);
    this.hemiLight.color.set(saga.palette.hemiSky);
    this.hemiLight.groundColor.set(saga.palette.hemiGround);

    if (this.oceanObj) {
      this.scene.remove(this.oceanObj.mesh);
      this.oceanObj.mesh.geometry.dispose();
      (this.oceanObj.mesh.material as THREE.Material).dispose();
    }
    this.oceanObj = buildAnimatedOcean(saga);
    this.scene.add(this.oceanObj.mesh);

    if (this.pursuerWall) {
      this.scene.remove(this.pursuerWall);
    }
    this.pursuerWall = buildPursuerWall(saga);
    this.scene.add(this.pursuerWall);

    // Build distant Grand Line horizon landmarks (Red Line peaks, clouds, islands, pillars)
    while (this.horizonGroup.children.length > 0) {
      this.horizonGroup.remove(this.horizonGroup.children[0]);
    }
    const rockMat = new THREE.MeshStandardMaterial({
      color: saga.palette.sideWall,
      roughness: 0.9,
      metalness: 0.05,
      flatShading: true,
    });
    const capMat = new THREE.MeshStandardMaterial({
      color: saga.palette.railColor,
      roughness: 0.78,
      metalness: 0.08,
    });
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const cluster = new THREE.Group();
      const h = 14 + ((i * 19) % 24);
      const r = 7 + ((i * 7) % 10);
      const base = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7), rockMat);
      base.position.y = h * 0.42 - 5;
      cluster.add(base);
      if (saga.sagaId === 3 || saga.sagaId === 10 || saga.sagaId === 6) {
        const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.45, r * 0.6, h * 0.25, 7), capMat);
        cap.position.y = h * 0.74 - 5;
        cluster.add(cap);
      }
      cluster.position.set(side * (32 + (i % 4) * 14), 0, -i * 28 + 20);
      this.horizonGroup.add(cluster);
    }
  }

  private getDeckTex(saga: SagaConfig): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
    const key = saga.palette.deckStyle + saga.palette.deckPrimary;
    let cached = this.deckTexCache.get(key);
    if (!cached) {
      cached = createDeckTextures(saga.palette, this.renderer.capabilities.getMaxAnisotropy());
      this.deckTexCache.set(key, cached);
    }
    return cached;
  }

  private getFloorTex(kind: 'LAVA' | 'QUICKSAND' | 'SEA_PRISM' | 'CRUMBLE'): THREE.CanvasTexture {
    let cached = this.floorTexCache.get(kind);
    if (!cached) {
      cached = createHazardFloorTexture(kind);
      this.floorTexCache.set(kind, cached);
    }
    return cached;
  }

  private clearMountedChunks(): void {
    for (const mc of this.mountedChunks.values()) {
      this.chunksGroup.remove(mc.group);
      for (const b of mc.bodies) this.world.removeBody(b);
    }
    this.mountedChunks.clear();
  }

  private mountChunk(chunk: ChunkData, saga: SagaConfig): MountedChunk {
    const group = new THREE.Group();
    const bodies: CANNON.Body[] = [];
    const hazards: RuntimeHazard[] = [];
    const objects: RuntimeObject[] = [];
    const crumbles: RuntimeCrumble[] = [];

    const deckTex = this.getDeckTex(saga);
    const solidMat = new THREE.MeshStandardMaterial({
      map: deckTex.map,
      bumpMap: deckTex.bumpMap,
      bumpScale: 0.08,
      roughness: 0.72,
      metalness: 0.06,
    });
    const sideMat = new THREE.MeshStandardMaterial({ color: saga.palette.sideWall, roughness: 0.88 });
    const railMat = new THREE.MeshStandardMaterial({ color: saga.palette.railColor, roughness: 0.45, metalness: 0.35 });
    const iceMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.14, metalness: 0.25 });
    const boostMat = new THREE.MeshStandardMaterial({
      map: this.boostTex,
      emissive: 0x0284c7,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });

    // Deck cells & Cannon.js static slab colliders
    for (const cell of chunk.cells) {
      if (cell.kind === 'GAP') continue;

      let mat: THREE.Material = solidMat;
      if (cell.kind === 'ICE') mat = iceMat;
      else if (cell.kind === 'BOOST_PAD') mat = boostMat;
      else if (cell.kind === 'LAVA' || cell.kind === 'QUICKSAND' || cell.kind === 'SEA_PRISM' || cell.kind === 'CRUMBLE') {
        mat = new THREE.MeshStandardMaterial({
          map: this.getFloorTex(cell.kind),
          emissive: cell.kind === 'LAVA' ? 0xea580c : cell.kind === 'SEA_PRISM' ? 0x0284c7 : 0x000000,
          emissiveIntensity: cell.kind === 'LAVA' ? 0.55 : cell.kind === 'SEA_PRISM' ? 0.28 : 0,
          roughness: cell.kind === 'SEA_PRISM' ? 0.35 : 0.75,
        });
      }

      const geo = new THREE.BoxGeometry(cell.w - 0.04, 0.9, cell.len - 0.04);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(cell.x, -0.45, cell.z);
      mesh.receiveShadow = true;
      group.add(mesh);

      // Cannon physics collider for this deck cell
      const body = new CANNON.Body({
        mass: 0,
        material: cell.kind === 'ICE' ? this.matIce : this.matDefault,
        shape: new CANNON.Box(new CANNON.Vec3(cell.w * 0.5, 0.45, cell.len * 0.5)),
        position: new CANNON.Vec3(cell.x, -0.45, cell.z),
      });
      this.world.addBody(body);
      bodies.push(body);

      if (cell.kind === 'CRUMBLE') {
        crumbles.push({ mesh, body, triggered: false, timer: 0, dropped: false });
      }
    }

    // Thick structural side beams & guardrails along left/right edges
    const wallGeo = new THREE.BoxGeometry(0.65, 2.2, chunk.length);
    const railGeo = new THREE.BoxGeometry(0.45, 0.32, chunk.length);
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(wallGeo, sideMat);
      wall.position.set(s * (BRIDGE_WIDTH * 0.5 + 0.35), -1.0, chunk.zStart - chunk.length * 0.5);
      group.add(wall);
      const rail = new THREE.Mesh(railGeo, railMat);
      rail.position.set(s * (BRIDGE_WIDTH * 0.5 + 0.35), 0.72, chunk.zStart - chunk.length * 0.5);
      group.add(rail);
      // Posts
      for (let p = 0; p <= 4; p++) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.0, 0.48), railMat);
        post.position.set(s * (BRIDGE_WIDTH * 0.5 + 0.35), 0.32, chunk.zStart - p * (chunk.length / 4));
        group.add(post);
      }
    }

    // Hazards
    for (const h of chunk.hazards) {
      let mesh: THREE.Group;
      let body: CANNON.Body | undefined;
      let telegraphMesh: THREE.Mesh | undefined;
      let telegraphFill: THREE.Mesh | undefined;

      if (h.kind === 'ROLLING_BOULDER') {
        mesh = buildBoulderMesh(h.radius);
        mesh.position.set(h.x, h.y, h.z);
        body = new CANNON.Body({
          mass: 0,
          type: CANNON.Body.KINEMATIC,
          shape: new CANNON.Sphere(h.radius),
          position: new CANNON.Vec3(h.x, h.y, h.z),
        });
        this.world.addBody(body);
        bodies.push(body);
      } else if (h.kind === 'SWINGING_GATE') {
        mesh = buildSwingingGateMesh(h.width, h.height);
        mesh.position.set(h.x, h.y, h.z);
      } else if (h.kind === 'SPINNING_BLADE') {
        mesh = buildSpinningBladeMesh(h.radius);
        mesh.position.set(h.x, h.y, h.z);
      } else if (h.kind === 'LASER_SWEEP') {
        mesh = new THREE.Group();
        const emitter = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 1.8, 1.1),
          new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.3, metalness: 0.8 })
        );
        emitter.position.set(-BRIDGE_WIDTH * 0.5, 0.9, 0);
        mesh.add(emitter);
        const beam = new THREE.Mesh(
          new THREE.CylinderGeometry(0.24, 0.24, BRIDGE_WIDTH, 10),
          new THREE.MeshBasicMaterial({ color: 0xfef08a })
        );
        beam.rotation.z = Math.PI * 0.5;
        beam.position.y = 1.05;
        mesh.add(beam);
        mesh.position.set(0, 0, h.z);
      } else if (h.kind === 'BIRDCAGE_CURTAIN') {
        mesh = buildBirdcageMesh(h.x, h.width);
        mesh.position.set(0, 0, h.z);
      } else if (h.kind === 'TIDAL_SLASH') {
        mesh = new THREE.Group();
        const slash = new THREE.Mesh(
          new THREE.TorusGeometry(1.5, 0.28, 8, 18, Math.PI),
          new THREE.MeshStandardMaterial({ color: 0xf43f5e, emissive: 0xe11d48, emissiveIntensity: 0.9 })
        );
        slash.rotation.z = -Math.PI * 0.5;
        slash.scale.set(1, 0.5, 1);
        mesh.add(slash);
        mesh.position.set(h.x, 1.0, h.z);
      } else {
        // Telegraphed AOE (Cannonball / Magma Fist / Lightning)
        mesh = new THREE.Group();
        const ringColor = h.kind === 'LIGHTNING_AOE' ? 0x38bdf8 : h.kind === 'MAGMA_FIST_AOE' ? 0xf97316 : 0xef4444;
        telegraphMesh = new THREE.Mesh(
          new THREE.RingGeometry(h.radius * 0.84, h.radius, 28),
          new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.9 })
        );
        telegraphMesh.rotation.x = -Math.PI * 0.5;
        telegraphMesh.position.y = 0.08;
        mesh.add(telegraphMesh);

        telegraphFill = new THREE.Mesh(
          new THREE.CircleGeometry(h.radius * 0.84, 24),
          new THREE.MeshBasicMaterial({ color: ringColor, side: THREE.DoubleSide, transparent: true, opacity: 0.35 })
        );
        telegraphFill.rotation.x = -Math.PI * 0.5;
        telegraphFill.position.y = 0.07;
        telegraphFill.scale.setScalar(0.1);
        mesh.add(telegraphFill);

        // Falling projectile overhead
        const proj = new THREE.Mesh(
          h.kind === 'LIGHTNING_AOE'
            ? new THREE.CylinderGeometry(0.28, 0.28, 16, 8)
            : new THREE.SphereGeometry(h.radius * 0.52, 12, 10),
          new THREE.MeshStandardMaterial({
            color: h.kind === 'CANNONBALL_AOE' ? 0x1e293b : ringColor,
            emissive: ringColor,
            emissiveIntensity: h.kind === 'CANNONBALL_AOE' ? 0.35 : 0.9,
          })
        );
        proj.position.y = 14;
        proj.name = 'proj';
        mesh.add(proj);
        mesh.position.set(h.x, 0, h.z);
      }

      group.add(mesh);
      hazards.push({
        spec: h,
        mesh,
        body,
        destroyed: false,
        detonated: false,
        telegraphMesh,
        telegraphFill,
        telegraphTimer: 0,
      });
    }

    // Interactive Objects & Collectibles
    for (const o of chunk.objects) {
      let mesh: THREE.Group;
      if (o.kind === 'BERRY') mesh = buildBerryMesh();
      else if (o.kind === 'WIND_RING') mesh = buildWindRingMesh();
      else if (o.kind === 'CANNON_LAUNCHER') mesh = buildCannonLauncherMesh();
      else if (o.kind === 'DEVIL_FRUIT_CHEST') mesh = buildFruitChestMesh(o.fruitType ?? 'RUBBER');
      else if (o.kind === 'PONEGLYPH') mesh = buildPoneglyphMesh();
      else if (o.kind === 'CHECKPOINT') mesh = buildCheckpointMesh();
      else {
        mesh = new THREE.Group();
        const pad = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 3.6), boostMat);
        mesh.add(pad);
      }
      mesh.position.set(o.x, o.y, o.z);
      group.add(mesh);
      objects.push({ spec: o, mesh, collected: false });
    }

    this.chunksGroup.add(group);
    return { data: chunk, group, bodies, hazards, objects, crumbles };
  }

  private loadLevelIntoScene(levelId: number, mode: GameMode, stayTitle = false): void {
    this.mode = mode;
    this.clearMountedChunks();
    if (this.finishShip) {
      this.scene.remove(this.finishShip);
      this.finishShip = null;
    }

    const salt = mode === 'daily' ? getDailySeedLevel().seedSalt : 1337;
    const bp = generateLevel(levelId, this.save.hakiObservation, salt);
    this.blueprint = bp;
    this.applyBiomeAtmosphere(bp.saga);

    if (mode === 'endless') {
      this.endlessNextChunk = 0;
      for (let i = 0; i < 6; i++) {
        this.spawnEndlessChunk();
      }
    } else {
      // Mount initial streaming window
      this.updateStreamingChunks(0);
      // Place Finish Pirate Ship beyond the final pier
      this.finishShip = buildPirateShip(bp.saga.shipTier);
      this.finishShip.position.set(0, -1.8, -bp.worldLength - 10);
      this.scene.add(this.finishShip);
    }

    this.resetRunKinematics(bp.worldLength);
    this.phase = stayTitle ? 'title' : 'playing';
    this.lastResult = null;
    if (!stayTitle && bp.isMilestone) {
      this.showBanner(bp.isFinale ? `SAGA ${bp.saga.sagaId} FINALE: ${bp.saga.capstoneBoss}` : `BOSS CHASE · ${bp.actName}`);
    } else if (!stayTitle && mode === 'daily') {
      this.showBanner(`DAILY BUSTER CALL · LV. ${bp.levelId}`);
    } else if (!stayTitle && mode === 'endless') {
      this.showBanner('ENDLESS GRAND LINE');
    }
    this.emitSnapshot();
  }

  private spawnEndlessChunk(): void {
    const idx = this.endlessNextChunk++;
    const virtualLevel = Math.min(1000, this.save.highestLevel + Math.floor(idx * 4));
    const saga = getSagaConfig(virtualLevel);
    const seed = hashSeed(saga.sagaId, idx * 97 + 19, 9001);
    const arch =
      idx === 0
        ? 'START_DOCK'
        : idx % 5 === 0
          ? 'SPEED_STRAIGHT'
          : idx % 5 === 2
            ? 'GAP_PARKOUR'
            : idx % 5 === 3
              ? 'SPLIT_DECISION'
              : 'GAUNTLET_WEAVE';
    const expSpeed = speedStatToWorldVelocity(calcExpectedSpeedStat(virtualLevel));
    const data = synthesizeChunk(virtualLevel, idx, arch, -idx * CHUNK_LENGTH, saga, seed, expSpeed, 0.9);
    const mounted = this.mountChunk(data, saga);
    this.mountedChunks.set(idx, mounted);
  }

  private updateStreamingChunks(curPlayerZ: number): void {
    if (this.mode === 'endless') {
      // Spawn ahead
      while (-this.endlessNextChunk * CHUNK_LENGTH > curPlayerZ - 165) {
        this.spawnEndlessChunk();
      }
      // Cull far behind
      for (const [idx, mc] of this.mountedChunks) {
        if (mc.data.zEnd > curPlayerZ + 45) {
          this.chunksGroup.remove(mc.group);
          for (const b of mc.bodies) this.world.removeBody(b);
          this.mountedChunks.delete(idx);
        }
      }
      return;
    }

    if (!this.blueprint) return;
    const minZ = curPlayerZ - 155;
    const maxZ = curPlayerZ + 42;
    for (const chunk of this.blueprint.chunks) {
      const inWindow = chunk.zEnd <= maxZ && chunk.zStart >= minZ;
      const mounted = this.mountedChunks.has(chunk.chunkIndex);
      if (inWindow && !mounted) {
        this.mountedChunks.set(chunk.chunkIndex, this.mountChunk(chunk, this.blueprint.saga));
      } else if (!inWindow && mounted) {
        const mc = this.mountedChunks.get(chunk.chunkIndex)!;
        this.chunksGroup.remove(mc.group);
        for (const b of mc.bodies) this.world.removeBody(b);
        this.mountedChunks.delete(chunk.chunkIndex);
      }
    }
  }

  private resetRunKinematics(_worldLength: number, respawnZ?: number): void {
    const crew = getCrewMultipliers(this.save.equippedCrew);
    const gear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, this.save.gearTier - 1))];

    this.playerZ = respawnZ ?? -2;
    this.playerX = respawnZ !== undefined ? this.checkpointX : 0;
    this.playerY = 1.05;
    this.lateralVel = 0;
    this.playerBody.position.set(this.playerX, this.playerY, this.playerZ);
    this.playerBody.velocity.set(0, 0, 0);
    this.forwardVel = speedStatToWorldVelocity(this.save.speedStat);
    this.waveZ = this.playerZ + 22;
    this.grounded = true;
    this.coyoteTimer = 0.13;
    this.jumpBufferTimer = 0;
    this.maxJumps = 2 + gear.extraJumps + (crew.passives.has('skywalk') ? 1 : 0);
    this.jumpsLeft = this.maxJumps;
    this.maxShields = this.save.hakiArmament + (crew.passives.has('shield') ? 1 : 0);
    this.shields = this.maxShields;
    this.invulnTimer = respawnZ !== undefined ? 1.8 : 0.8;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.boostPadTimer = 0;
    this.cannonFlyTimer = 0;
    this.activeFruit = null;
    this.fruitTimer = 0;
    this.squashY = 1;
    this.shakeAmp = 0;
    this.hitstopTimer = 0;
    this.heldKeys.clear();
    this.dragSteer = 0;

    if (respawnZ === undefined) {
      this.runTime = 0;
      this.hitsTaken = 0;
      this.speedGainedRun = 0;
      this.berriesRun = 0;
      this.combo = 0;
      this.comboTimer = 0;
      this.poneglyphFound = false;
      this.checkpointZ = null;
      this.checkpointX = 0;
      this.passiveTimers = { sniper: 4, slicer: 5, boost: 10, burn: 7, liberation: 16 };
    }

    this.playerRig.setGearVisual(this.save.gearTier, null);
    this.playerRig.shieldDome.visible = this.shields > 0;
    this.syncPlayerVisual(0);
  }

  private showBanner(text: string): void {
    this.bannerText = text;
    this.bannerTimer = 2.6;
  }

  private spawnBurst(x: number, y: number, z: number, colorHex: number, count = 10): void {
    let spawned = 0;
    for (const p of this.particlePool) {
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = 0.35 + Math.random() * 0.3;
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.color.setHex(colorHex);
      mat.opacity = 1;
      p.mesh.position.set(x, y, z);
      p.mesh.scale.setScalar(0.7 + Math.random() * 0.9);
      p.mesh.visible = true;
      p.vx = (Math.random() - 0.5) * 9;
      p.vy = 2.5 + Math.random() * 7;
      p.vz = (Math.random() - 0.5) * 9;
      spawned++;
      if (spawned >= count) break;
    }
  }

  private triggerJump(): void {
    if (this.phase !== 'playing' || this.cannonFlyTimer > 0) return;
    if (this.grounded || this.coyoteTimer > 0) {
      const seaPrismPenalty = this.stepTileKind === 'SEA_PRISM' ? 0.78 : 1;
      const jumpBoost = 1 + this.save.jumpUpgradeLevel * 0.035;
      const brookBonus = this.save.equippedCrew.includes('brook') ? 1.08 : 1;
      this.playerBody.velocity.y = BASE_JUMP_VELOCITY * jumpBoost * seaPrismPenalty * brookBonus;
      this.grounded = false;
      this.coyoteTimer = 0;
      this.jumpsLeft = Math.max(0, this.maxJumps - 1);
      this.squashY = 1.28;
      this.audio.playJump(false);
      this.spawnBurst(this.playerX, this.playerY - 0.4, this.playerZ, 0xe2e8f0, 6);
    } else if (this.jumpsLeft > 0) {
      const seaPrismPenalty = this.stepTileKind === 'SEA_PRISM' ? 0.8 : 1;
      const jumpBoost = 1 + this.save.jumpUpgradeLevel * 0.035;
      this.playerBody.velocity.y = BASE_JUMP_VELOCITY * 0.96 * jumpBoost * seaPrismPenalty;
      this.jumpsLeft--;
      this.squashY = 1.24;
      this.audio.playJump(true);
      this.spawnBurst(this.playerX, this.playerY - 0.5, this.playerZ, 0x38bdf8, 8);
    } else {
      this.jumpBufferTimer = 0.14;
    }
  }

  private triggerDash(): void {
    if (this.phase !== 'playing' || this.dashCooldown > 0 || this.cannonFlyTimer > 0) return;
    this.dashTimer = 0.48;
    this.dashCooldown = 3.2;
    this.invulnTimer = Math.max(this.invulnTimer, 0.55);
    this.shakeAmp = Math.max(this.shakeAmp, 0.22);
    this.audio.playBoost();
    this.spawnBurst(this.playerX, this.playerY + 0.5, this.playerZ, 0xfacc15, 12);
  }

  private handleHazardHit(reason: string): void {
    if (this.invulnTimer > 0 || this.cannonFlyTimer > 0 || this.activeFruit === 'FLAME' || this.activeFruit === 'LIGHT') {
      return;
    }
    this.hitsTaken++;
    this.combo = 0;
    this.shakeAmp = 0.58;
    this.hitstopTimer = 0.055;

    if (this.shields > 0) {
      this.shields--;
      this.invulnTimer = 1.35;
      this.playerRig.shieldDome.visible = this.shields > 0;
      this.audio.playShieldBlock();
      this.spawnBurst(this.playerX, this.playerY + 0.6, this.playerZ, 0x38bdf8, 16);
      this.showBanner('HAKI SHIELD BLOCK!');
      return;
    }

    this.audio.playHit();
    this.spawnBurst(this.playerX, this.playerY + 0.6, this.playerZ, 0xef4444, 18);
    this.endRun(false, reason);
  }

  private endRun(victory: boolean, reason?: string): void {
    if (this.phase === 'victory' || this.phase === 'gameover') return;
    this.phase = victory ? 'victory' : 'gameover';
    this.save.totalRuns++;

    const totalMeters = this.blueprint?.totalMeters ?? 0;
    const distanceMeters = victory ? totalMeters : Math.max(0, Math.round(-this.playerZ * METERS_PER_UNIT));
    const crew = getCrewMultipliers(this.save.equippedCrew);

    let berriesEarned = Math.round(this.berriesRun * crew.berryMult * calcRebirthMult(this.save.rebirths));
    let bountyGained = 0;
    let starsEarned = 0;

    if (victory && this.blueprint) {
      this.audio.playVictory();
      const clearReward = calcBerryClearReward(
        this.blueprint.levelId,
        crew.berryMult,
        this.save.rebirths,
        this.save.gearTier
      );
      berriesEarned += clearReward;
      bountyGained = Math.round(50000 * Math.pow(1.008, this.blueprint.levelId) * (this.blueprint.isMilestone ? 2.5 : 1));
      starsEarned = 1;
      if (this.runTime <= this.blueprint.parTime) starsEarned = 2;
      if (this.hitsTaken === 0 || this.poneglyphFound) starsEarned = 3;

      const prevStars = this.save.levelStars[this.blueprint.levelId] ?? 0;
      if (starsEarned > prevStars) this.save.levelStars[this.blueprint.levelId] = starsEarned;

      if (this.mode === 'story' && this.blueprint.levelId >= this.save.highestLevel && this.blueprint.levelId < 1000) {
        this.save.highestLevel = this.blueprint.levelId + 1;
      }
      if (this.mode === 'daily') {
        const d = getDailySeedLevel().dateStr;
        if (this.save.dailyBestDate !== d || this.save.dailyBestTime === 0 || this.runTime < this.save.dailyBestTime) {
          this.save.dailyBestDate = d;
          this.save.dailyBestTime = Math.round(this.runTime * 10) / 10;
        }
      }
      if (this.poneglyphFound) this.save.poneglyphShards++;
    } else if (this.mode === 'endless' && distanceMeters > this.save.endlessBestMeters) {
      this.save.endlessBestMeters = distanceMeters;
      bountyGained = distanceMeters * 250;
    }

    this.save.berries += berriesEarned;
    this.save.totalBerriesEarned += berriesEarned;
    this.save.bounty += bountyGained;
    this.save.speedStat += this.speedGainedRun;

    // Auto-unlock Gear visual tier at milestone levels
    let nextGear = this.save.gearTier;
    for (const gd of GEAR_DEFS) {
      if (this.save.highestLevel >= gd.unlockLevel) nextGear = Math.max(nextGear, gd.tier);
    }
    this.save.gearTier = nextGear;

    persistSave(this.save);
    this.onSaveChange({ ...this.save });

    this.lastResult = {
      victory,
      mode: this.mode,
      levelId: this.blueprint?.levelId ?? 1,
      sagaName: this.activeSaga.name,
      distanceMeters,
      totalMeters: this.mode === 'endless' ? distanceMeters : totalMeters,
      timeSeconds: this.runTime,
      parTime: this.blueprint?.parTime ?? 0,
      starsEarned,
      berriesEarned,
      bountyGained,
      speedGained: this.speedGainedRun,
      poneglyphFound: this.poneglyphFound,
      hitsTaken: this.hitsTaken,
      reason,
    };
    this.emitSnapshot();
  }

  private getFloorTileAt(x: number, z: number): { kind: TileKind; crumble?: RuntimeCrumble } | null {
    for (const mc of this.mountedChunks.values()) {
      if (z <= mc.data.zStart + 0.5 && z >= mc.data.zEnd - 0.5) {
        for (const c of mc.data.cells) {
          if (Math.abs(x - c.x) <= c.w * 0.5 + 0.15 && Math.abs(z - c.z) <= c.len * 0.5 + 0.15) {
            if (c.kind === 'CRUMBLE') {
              const cr = mc.crumbles.find(
                (item) =>
                  Math.abs(item.mesh.position.x - c.x) < 0.2 && Math.abs(item.mesh.position.z - c.z) < 0.2
              );
              return cr && cr.dropped ? null : { kind: c.kind, crumble: cr };
            }
            return { kind: c.kind };
          }
        }
      }
    }
    return null;
  }

  private stepSimulation(dt: number): void {
    this.animTime += dt;
    if (this.oceanObj) {
      this.oceanObj.uniforms.uTime.value = this.animTime;
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerText = null;
    }

    // Update particles always
    for (const p of this.particlePool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vy -= 18 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += 5 * dt;
      p.mesh.rotation.y += 4 * dt;
      const ratio = 1 - p.life / p.maxLife;
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = ratio;
      p.mesh.scale.setScalar(ratio * 1.1);
    }

    // Ambient title diorama orbit
    if (this.phase === 'title') {
      this.playerRig.body.position.y = Math.sin(this.animTime * 2.4) * 0.08;
      this.playerRig.leftArm.rotation.x = Math.sin(this.animTime * 1.8) * 0.14;
      this.playerRig.rightArm.rotation.x = -Math.sin(this.animTime * 1.8) * 0.14;
      this.playerRig.gearAura.rotation.y += dt * 1.4;
      if (this.oceanObj) this.oceanObj.mesh.position.z = -90;
      if (this.finishShip) {
        this.finishShip.position.y = -1.8 + Math.sin(this.animTime * 1.6) * 0.45;
      }
      const angle = Math.sin(this.animTime * 0.25) * 0.42;
      _targetCam.set(Math.sin(angle) * 11, 6.2 + Math.cos(this.animTime * 0.35) * 0.6, Math.cos(angle) * 10.5 + 1.5);
      _lookAt.set(0, 1.8, -14);
      const k = 1 - Math.exp(-3.2 * dt);
      this.camera.position.lerp(_targetCam, k);
      this.camera.lookAt(_lookAt);
      return;
    }

    if (this.phase !== 'playing') {
      if (this.finishShip) this.finishShip.position.y = -1.8 + Math.sin(this.animTime * 1.6) * 0.45;
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    this.runTime += dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.dashTimer > 0) this.dashTimer -= dt;
    if (this.dashCooldown > 0) this.dashCooldown -= dt;
    if (this.boostPadTimer > 0) this.boostPadTimer -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }
    if (this.fruitTimer > 0) {
      this.fruitTimer -= dt;
      if (this.fruitTimer <= 0) {
        this.activeFruit = null;
        this.playerRig.setGearVisual(this.save.gearTier, null);
      }
    }

    const crew = getCrewMultipliers(this.save.equippedCrew);
    const gear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, this.save.gearTier - 1))];

    // +1 Speed gain loop every ~0.65s of running
    this.speedGainTickTimer += dt;
    if (this.speedGainTickTimer >= 0.65) {
      this.speedGainTickTimer = 0;
      const gain = Math.max(
        1,
        Math.round(1 * gear.speedGainMult * crew.speedMult * calcRebirthMult(this.save.rebirths))
      );
      this.speedGainedRun += gain;
      this.audio.playSpeedTick();
    }

    // Crewmate passive timers (Sniper, Swordsman, Cyborg Boost, Flame Burn, Liberation)
    this.updateCrewPassives(dt, crew.passives);

    // Determine forward target speed
    const effectiveStat = this.save.speedStat + this.speedGainedRun;
    let targetVel = speedStatToWorldVelocity(effectiveStat);
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) targetVel *= 1.12;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) targetVel *= 0.72;
    if (this.dashTimer > 0) targetVel *= 1.65;
    if (this.boostPadTimer > 0) targetVel *= 1.48;
    if (this.activeFruit === 'LIGHT') targetVel *= 1.45;
    if (this.cannonFlyTimer > 0) targetVel = 52;

    // Terrain speed modifier
    const floorUnder = this.getFloorTileAt(this.playerX, this.playerZ);
    this.stepTileKind = floorUnder?.kind ?? 'GAP';
    if (this.grounded) {
      if (this.stepTileKind === 'QUICKSAND' && !crew.passives.has('swimmer')) targetVel *= 0.56;
      else if (this.stepTileKind === 'ICE') targetVel *= 1.14;
      else if (this.stepTileKind === 'BOOST_PAD') {
        if (this.boostPadTimer < 0.8) this.audio.playBoost();
        this.boostPadTimer = 1.25;
      } else if (this.stepTileKind === 'LAVA' && this.cannonFlyTimer <= 0) {
        this.handleHazardHit('Incinerated by magma pool!');
      } else if (this.stepTileKind === 'CRUMBLE' && floorUnder?.crumble && !floorUnder.crumble.triggered) {
        floorUnder.crumble.triggered = true;
      }
    }

    this.forwardVel = THREE.MathUtils.damp(this.forwardVel, targetVel, 6.5, dt);

    // Lateral steering input (ice lowers lateral grip for drifting inertia!)
    let steerInput = this.dragSteer;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) steerInput -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) steerInput += 1;
    steerInput = THREE.MathUtils.clamp(steerInput, -1, 1);

    const maxLatSpeed = 12.2 + Math.min(4.5, this.forwardVel * 0.12);
    const grip = this.stepTileKind === 'ICE' && !crew.passives.has('freeze') ? 3.2 : 14.5;
    this.lateralVel = THREE.MathUtils.damp(this.lateralVel, steerInput * maxLatSpeed, grip, dt);

    // Apply movement into Cannon.js body
    this.playerBody.velocity.x = this.lateralVel;
    this.playerBody.velocity.z = -this.forwardVel;

    if (this.cannonFlyTimer > 0) {
      this.cannonFlyTimer -= dt;
      this.playerBody.position.y = THREE.MathUtils.damp(this.playerBody.position.y, 4.6, 8, dt);
      this.playerBody.velocity.y = 0;
    }

    // Clamp player within bridge rails
    const maxRailX = BRIDGE_WIDTH * 0.5 - 0.72;
    if (this.playerBody.position.x < -maxRailX) {
      this.playerBody.position.x = -maxRailX;
      this.playerBody.velocity.x = Math.max(0, this.playerBody.velocity.x);
    } else if (this.playerBody.position.x > maxRailX) {
      this.playerBody.position.x = maxRailX;
      this.playerBody.velocity.x = Math.min(0, this.playerBody.velocity.x);
    }

    // Step Cannon.js Physics World
    this.world.step(1 / 60, dt, 3);

    this.playerX = this.playerBody.position.x;
    this.playerY = this.playerBody.position.y;
    this.playerZ = this.playerBody.position.z;

    // Grounded check synced with Cannon sphere bottom (y <= 0.78 when standing on y=0 deck)
    const wasGrounded = this.grounded;
    const onSolidFloor = floorUnder !== null && floorUnder.kind !== 'GAP';
    this.grounded = onSolidFloor && this.playerY <= 0.78 && this.playerBody.velocity.y <= 0.8;

    if (this.grounded) {
      this.coyoteTimer = 0.13;
      this.jumpsLeft = this.maxJumps;
      if (!wasGrounded) {
        this.squashY = 0.76;
        // Gear 3+ shockwave landing clears nearby rolling boulders!
        if (this.save.gearTier >= 3) {
          this.audio.playLand(true);
          this.shakeAmp = Math.max(this.shakeAmp, 0.25);
          this.clearNearbyBoulders(5.5);
        } else {
          this.audio.playLand(false);
        }
        // Gear 5 rubber ground bounce!
        if (this.save.gearTier >= 5 || this.activeFruit === 'RUBBER') {
          this.playerBody.velocity.y = 6.2;
          this.grounded = false;
        }
      }
      if (this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = 0;
        this.triggerJump();
      }
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;
    }

    // Fell into the sea gap
    if (this.playerY < -3.6) {
      this.endRun(false, 'Fell into the Grand Line sea!');
      return;
    }

    // Update Pursuer Wave chasing from +Z behind player
    const baseWaveVel = this.blueprint
      ? this.blueprint.waveSpeed
      : calcWaveVelocity(Math.min(1000, this.save.highestLevel + Math.floor(-this.playerZ / CHUNK_LENGTH) * 3));
    const waveVel = baseWaveVel * (this.mode === 'endless' ? 1.0 + Math.min(0.45, -this.playerZ / 5000) : 1);
    this.waveZ -= waveVel * dt;
    if (this.waveZ > this.playerZ + 44) this.waveZ = this.playerZ + 44; // keep menacing on horizon
    if (this.pursuerWall) {
      this.pursuerWall.position.set(0, Math.sin(this.animTime * 2.5) * 0.35, this.waveZ);
    }
    if (this.waveZ <= this.playerZ + 1.4 && this.cannonFlyTimer <= 0) {
      this.endRun(false, `Caught by ${this.activeSaga.pursuerName}!`);
      return;
    }

    // Stream chunks around player
    this.updateStreamingChunks(this.playerZ);

    // Update hazards, crumbles & collectibles
    this.updateEntities(dt, crew.passives);

    // Check Finish Pier victory
    if (this.mode !== 'endless' && this.blueprint && this.playerZ <= -this.blueprint.worldLength + 4) {
      this.endRun(true);
      return;
    }

    // Sync Visuals & Camera
    this.syncPlayerVisual(dt);
    this.updateCameraAndAtmosphere(dt);

    // Emit throttled HUD snapshot (~15 Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.065) {
      this.hudEmitAccum = 0;
      this.emitSnapshot();
    }
  }

  private clearNearbyBoulders(radius: number): void {
    for (const mc of this.mountedChunks.values()) {
      for (const h of mc.hazards) {
        if (h.destroyed || h.spec.kind !== 'ROLLING_BOULDER') continue;
        const dist = Math.hypot(h.mesh.position.x - this.playerX, h.mesh.position.z - this.playerZ);
        if (dist <= radius) {
          h.destroyed = true;
          h.mesh.visible = false;
          this.spawnBurst(h.mesh.position.x, h.mesh.position.y, h.mesh.position.z, 0xf59e0b, 10);
        }
      }
    }
  }

  private updateCrewPassives(dt: number, passives: Set<string>): void {
    if (passives.has('sniper')) {
      this.passiveTimers.sniper -= dt;
      if (this.passiveTimers.sniper <= 0) {
        this.passiveTimers.sniper = 6.0;
        for (const mc of this.mountedChunks.values()) {
          const b = mc.hazards.find(
            (h) => !h.destroyed && h.spec.kind === 'ROLLING_BOULDER' && h.spec.z < this.playerZ && h.spec.z > this.playerZ - 32
          );
          if (b) {
            b.destroyed = true;
            b.mesh.visible = false;
            this.spawnBurst(b.mesh.position.x, 1.2, b.mesh.position.z, 0xa3e635, 10);
            break;
          }
        }
      }
    }
    if (passives.has('slicer')) {
      this.passiveTimers.slicer -= dt;
      if (this.passiveTimers.slicer <= 0) {
        this.passiveTimers.slicer = 7.0;
        for (const mc of this.mountedChunks.values()) {
          const gate = mc.hazards.find(
            (h) =>
              !h.destroyed &&
              (h.spec.kind === 'SWINGING_GATE' || h.spec.kind === 'SPINNING_BLADE') &&
              h.spec.z < this.playerZ &&
              h.spec.z > this.playerZ - 26
          );
          if (gate) {
            gate.destroyed = true;
            gate.mesh.visible = false;
            this.spawnBurst(gate.mesh.position.x, 1.5, gate.mesh.position.z, 0x22c55e, 12);
            break;
          }
        }
      }
    }
    if (passives.has('boost')) {
      this.passiveTimers.boost -= dt;
      if (this.passiveTimers.boost <= 0) {
        this.passiveTimers.boost = 14.0;
        this.dashTimer = 1.6;
        this.invulnTimer = Math.max(this.invulnTimer, 1.7);
        this.showBanner('COUP DE BURST!');
        this.audio.playBoost();
      }
    }
    if (passives.has('burn')) {
      this.passiveTimers.burn -= dt;
      if (this.passiveTimers.burn <= 0) {
        this.passiveTimers.burn = 9.0;
        for (const mc of this.mountedChunks.values()) {
          const aoe = mc.hazards.find(
            (h) => !h.destroyed && h.spec.z < this.playerZ && h.spec.z > this.playerZ - 24 && h.spec.kind.endsWith('_AOE')
          );
          if (aoe) {
            aoe.destroyed = true;
            aoe.mesh.visible = false;
            this.spawnBurst(aoe.mesh.position.x, 1.0, aoe.mesh.position.z, 0xf97316, 12);
            break;
          }
        }
      }
    }
    if (passives.has('liberation')) {
      this.passiveTimers.liberation -= dt;
      if (this.passiveTimers.liberation <= 0) {
        this.passiveTimers.liberation = 18.0;
        this.shields = Math.min(this.maxShields + 1, this.shields + 1);
        this.boostPadTimer = Math.max(this.boostPadTimer, 2.2);
        this.showBanner('LIBERATION FEVER!');
        this.audio.playFruit();
      }
    }
  }

  private updateEntities(dt: number, passives: Set<string>): void {
    const magnetRadius =
      (passives.has('navigator') ? 6.2 : passives.has('magnet') ? 4.4 : 2.3) + this.save.hakiObservation * 0.55;

    for (const mc of this.mountedChunks.values()) {
      // Crumbling planks
      for (const cr of mc.crumbles) {
        if (cr.triggered && !cr.dropped) {
          cr.timer += dt;
          cr.mesh.position.x += Math.sin(this.animTime * 45) * 0.04;
          if (cr.timer >= 0.45) {
            cr.dropped = true;
            this.world.removeBody(cr.body);
          }
        } else if (cr.dropped) {
          cr.mesh.position.y -= 14 * dt;
        }
      }

      // Hazards
      for (const h of mc.hazards) {
        if (h.destroyed) continue;
        const s = h.spec;

        if (s.kind === 'ROLLING_BOULDER') {
          const nx = Math.sin(this.animTime * (s.speed * 0.38) + s.phase) * s.amplitude;
          h.mesh.position.x = nx;
          h.mesh.rotation.z -= s.speed * dt;
          if (h.body) h.body.position.set(nx, s.y, s.z);

          if (
            this.playerY < s.radius + 1.35 &&
            Math.hypot(this.playerX - nx, this.playerZ - s.z) < s.radius + 0.52
          ) {
            this.handleHazardHit('Crushed by Sea-Prism boulder!');
          }
        } else if (s.kind === 'SWINGING_GATE') {
          const nx = Math.sin(this.animTime * s.speed + s.phase) * s.amplitude;
          h.mesh.position.x = nx;
          if (
            this.playerY < 2.8 &&
            Math.abs(this.playerZ - s.z) < 0.95 &&
            Math.abs(this.playerX - nx) < s.width * 0.5 + 0.45
          ) {
            this.handleHazardHit('Slammed by swinging Marine gate!');
          }
        } else if (s.kind === 'SPINNING_BLADE') {
          h.mesh.rotation.y += s.speed * dt;
          if (this.playerY < 1.9 && Math.hypot(this.playerX - s.x, this.playerZ - s.z) < s.radius * 0.78) {
            this.handleHazardHit('Hit by spinning blade!');
          }
        } else if (s.kind === 'LASER_SWEEP') {
          const active = Math.sin(this.animTime * s.speed + s.phase) > 0;
          h.mesh.visible = active;
          if (active && this.playerY < 1.8 && Math.abs(this.playerZ - s.z) < 0.72) {
            this.handleHazardHit('Zapped by Pacifista laser!');
          }
        } else if (s.kind === 'BIRDCAGE_CURTAIN') {
          if (
            Math.abs(this.playerZ - s.z) < 0.72 &&
            Math.abs(this.playerX - s.x) > s.width * 0.5
          ) {
            this.handleHazardHit('Sliced by Birdcage strings!');
          }
        } else if (s.kind === 'TIDAL_SLASH') {
          if (Math.abs(this.playerZ - s.z) < 28) {
            h.mesh.position.z += s.speed * 0.42 * dt;
          }
          if (
            this.playerY < 2.0 &&
            Math.abs(this.playerZ - h.mesh.position.z) < 1.1 &&
            Math.abs(this.playerX - s.x) < s.width * 0.5 + 0.35
          ) {
            this.handleHazardHit('Struck by tidal slash!');
          }
        } else {
          // Telegraphed AOE hazards start filling when player approaches within 36m
          const distZ = this.playerZ - s.z;
          if (distZ > 0 && distZ < 38 && !h.detonated) {
            h.telegraphTimer += dt;
            const prog = Math.min(1, h.telegraphTimer / Math.max(0.45, s.telegraph));
            if (h.telegraphFill) h.telegraphFill.scale.setScalar(Math.max(0.08, prog));
            const proj = h.mesh.getObjectByName('proj');
            if (proj) proj.position.y = (1 - prog) * 14 + 0.6;
            if (prog >= 1) {
              h.detonated = true;
              this.audio.playExplosion();
              this.spawnBurst(s.x, 0.8, s.z, s.kind === 'LIGHTNING_AOE' ? 0x38bdf8 : 0xf97316, 14);
              this.shakeAmp = Math.max(this.shakeAmp, 0.25);
              if (proj) proj.visible = false;
              if (h.telegraphMesh) h.telegraphMesh.visible = false;
              if (h.telegraphFill) h.telegraphFill.visible = false;
              if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < s.radius + 0.35 && this.playerY < 2.6) {
                this.handleHazardHit('Blasted by barrage!');
              }
            }
          }
        }
      }

      // Collectibles & Interactives
      for (const o of mc.objects) {
        if (o.collected) continue;
        const s = o.spec;
        if (s.kind === 'BERRY') {
          o.mesh.rotation.y += 3.2 * dt;
          const dist = Math.hypot(this.playerX - o.mesh.position.x, this.playerZ - o.mesh.position.z);
          if (dist < magnetRadius) {
            const pull = 1 - Math.exp(-14 * dt);
            o.mesh.position.x += (this.playerX - o.mesh.position.x) * pull;
            o.mesh.position.y += (this.playerY + 0.5 - o.mesh.position.y) * pull;
            o.mesh.position.z += (this.playerZ - o.mesh.position.z) * pull;
          }
          if (dist < 1.25 && Math.abs(this.playerY + 0.5 - o.mesh.position.y) < 2.0) {
            o.collected = true;
            o.mesh.visible = false;
            this.combo++;
            this.comboTimer = 2.4;
            this.berriesRun += Math.round((s.value ?? 5) * (1 + Math.min(1.5, this.combo * 0.08)));
            this.audio.playBerry();
            this.spawnBurst(o.mesh.position.x, o.mesh.position.y, o.mesh.position.z, 0xfacc15, 5);
          }
        } else if (s.kind === 'WIND_RING') {
          o.mesh.rotation.z += 2.2 * dt;
          if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 2.2 && Math.abs(this.playerY - s.y) < 2.8) {
            o.collected = true;
            this.jumpsLeft = this.maxJumps;
            this.playerBody.velocity.y = BASE_JUMP_VELOCITY * 1.15;
            this.audio.playJump(true);
            this.spawnBurst(s.x, s.y, s.z, 0x38bdf8, 10);
          }
        } else if (s.kind === 'CANNON_LAUNCHER') {
          if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 1.9 && this.playerY < 2.2) {
            o.collected = true;
            this.cannonFlyTimer = 2.1;
            this.invulnTimer = Math.max(this.invulnTimer, 2.5);
            this.audio.playCannon();
            this.shakeAmp = 0.5;
            this.showBanner('COUP DE BURST LAUNCH!');
            this.spawnBurst(s.x, 1.4, s.z, 0xf97316, 16);
          }
        } else if (s.kind === 'DEVIL_FRUIT_CHEST') {
          o.mesh.rotation.y += 1.4 * dt;
          if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 1.7 && this.playerY < 2.4) {
            o.collected = true;
            o.mesh.visible = false;
            this.activeFruit = s.fruitType ?? 'FLAME';
            this.fruitTimer = 9.0;
            this.berriesRun += 65;
            this.playerRig.setGearVisual(this.save.gearTier, this.activeFruit);
            this.audio.playFruit();
            this.showBanner(`DEVIL FRUIT: ${this.activeFruit} SURGE!`);
            this.spawnBurst(s.x, 1.2, s.z, 0xc084fc, 16);
          }
        } else if (s.kind === 'PONEGLYPH') {
          o.mesh.rotation.y += 0.8 * dt;
          if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 2.2 && this.playerY < 3.0) {
            o.collected = true;
            o.mesh.visible = false;
            this.poneglyphFound = true;
            this.berriesRun += 250;
            this.audio.playPoneglyph();
            this.showBanner('ROAD PONEGLYPH SHARD ACQUIRED!');
            this.spawnBurst(s.x, 1.5, s.z, 0xef4444, 18);
          }
        } else if (s.kind === 'CHECKPOINT') {
          if (this.playerZ <= s.z) {
            o.collected = true;
            this.checkpointZ = s.z;
            this.checkpointX = 0;
            this.showBanner('DEN DEN MUSHI CHECKPOINT!');
            this.audio.playUpgrade();
          }
        } else if (s.kind === 'SPEED_CHEVRON') {
          if (Math.hypot(this.playerX - s.x, this.playerZ - s.z) < 2.2 && this.playerY < 1.5) {
            o.collected = true;
            this.boostPadTimer = 1.6;
            this.audio.playBoost();
          }
        }
      }
    }
  }

  private syncPlayerVisual(dt: number): void {
    this.squashY = THREE.MathUtils.damp(this.squashY, 1, 14, dt);
    const invSquash = 1 / Math.sqrt(Math.max(0.5, this.squashY));
    this.playerRig.root.position.set(this.playerX, this.playerY - 0.62, this.playerZ);
    this.playerRig.root.scale.set(invSquash, this.squashY, invSquash);

    // Run cycle animation proportional to velocity
    this.runCycle += dt * (8 + this.forwardVel * 0.42);
    const swing = this.grounded ? Math.sin(this.runCycle) : 0.4;
    this.playerRig.leftLeg.rotation.x = swing * 0.85;
    this.playerRig.rightLeg.rotation.x = -swing * 0.85;
    this.playerRig.leftArm.rotation.x = -swing * 0.72;
    this.playerRig.rightArm.rotation.x = swing * 0.72;
    this.playerRig.body.rotation.x = this.grounded ? -0.18 - Math.min(0.28, this.forwardVel * 0.006) : -0.35;
    this.playerRig.body.rotation.z = THREE.MathUtils.clamp(-this.lateralVel * 0.032, -0.35, 0.35);
    this.playerRig.gearAura.rotation.y += dt * 4.5;
    this.playerRig.shieldDome.visible = this.shields > 0 || this.invulnTimer > 0.2;

    // Blink lightly when invulnerable after taking a hit
    this.playerRig.body.visible = this.invulnTimer > 0.1 && this.dashTimer <= 0 && !this.activeFruit ? Math.floor(this.animTime * 18) % 2 === 0 : true;

    // Contact shadow grounded directly under player on deck level
    this.contactShadow.position.set(this.playerX, 0.04, this.playerZ);
    const heightScale = Math.max(0.35, 1 - Math.max(0, this.playerY - 0.62) * 0.14);
    this.contactShadow.scale.setScalar(heightScale);
    this.contactShadow.visible = this.stepTileKind !== 'GAP';

    // Orbiting chibi crewmates
    for (const cm of this.crewMeshes) {
      const a = this.animTime * 2.1 + cm.angleOffset;
      const tx = this.playerX + Math.cos(a) * 1.95;
      const tz = this.playerZ + 1.2 + Math.sin(a) * 1.1;
      const ty = this.playerY + 0.55 + Math.sin(this.animTime * 3.5 + cm.angleOffset) * 0.28;
      cm.mesh.position.set(tx, ty, tz);
      cm.mesh.rotation.y = a + Math.PI * 0.5;
    }
  }

  private updateCameraAndAtmosphere(dt: number): void {
    const speedRatio = THREE.MathUtils.clamp((this.forwardVel - 13) / 33, 0, 1);
    const pullBack = speedRatio * 3.6;

    if (this.cameraMode === 'wide') {
      _targetCam.set(this.playerX * 0.5, 10.5 + pullBack * 0.4, this.playerZ + 14.5 + pullBack);
      _lookAt.set(this.playerX * 0.4, 1.5, this.playerZ - 14);
    } else if (this.cameraMode === 'dynamic') {
      _targetCam.set(this.playerX * 0.85, 5.2 + speedRatio * 1.8, this.playerZ + 8.8 + pullBack);
      _lookAt.set(this.playerX * 0.6, 2.0, this.playerZ - 18);
    } else {
      _targetCam.set(this.playerX * 0.68, 6.8 + pullBack * 0.3, this.playerZ + 10.8 + pullBack);
      _lookAt.set(this.playerX * 0.5, 1.6, this.playerZ - 15);
    }

    const k = 1 - Math.exp(-9 * dt);
    this.camera.position.lerp(_targetCam, k);
    if (this.shakeAmp > 0.005) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeAmp;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeAmp;
      this.shakeAmp = THREE.MathUtils.damp(this.shakeAmp, 0, 11, dt);
    }
    this.camera.lookAt(_lookAt);

    // Dynamic FOV expansion at Mach speed
    const targetFov = 58 + speedRatio * 18 + (this.dashTimer > 0 ? 8 : 0);
    if (Math.abs(this.camera.fov - targetFov) > 0.2) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
      this.camera.updateProjectionMatrix();
    }

    // Move key light, ocean, and horizon landmarks with player so world feels infinite
    this.keyLight.position.set(this.playerX + 16, 28, this.playerZ + 12);
    this.keyLight.target.position.set(this.playerX, 0, this.playerZ - 8);
    if (this.oceanObj) {
      this.oceanObj.mesh.position.z = this.playerZ - 90;
    }
    for (const child of this.horizonGroup.children) {
      if (child.position.z > this.playerZ + 60) {
        child.position.z -= 392;
      }
    }
    if (this.finishShip) {
      this.finishShip.position.y = -1.8 + Math.sin(this.animTime * 1.8) * 0.45;
    }

    // Speed lines fade in at high velocity
    this.speedLinesGroup.visible = speedRatio > 0.45 || this.dashTimer > 0 || this.boostPadTimer > 0;
    if (this.speedLinesGroup.visible) {
      this.speedLinesGroup.position.set(this.playerX * 0.5, 0, this.playerZ);
      for (const child of this.speedLinesGroup.children) {
        child.position.z += (this.forwardVel * 1.8) * dt;
        if (child.position.z > 6) child.position.z -= 36;
      }
    }
  }

  private emitSnapshot(): void {
    const bp = this.blueprint;
    const distanceMeters = Math.max(0, Math.round(-this.playerZ * METERS_PER_UNIT));
    const totalMeters = this.mode === 'endless' ? Math.max(distanceMeters, this.save.endlessBestMeters) : bp?.totalMeters ?? 100;
    this.onSnapshot({
      phase: this.phase,
      mode: this.mode,
      levelId: bp?.levelId ?? 1,
      sagaId: this.activeSaga.sagaId,
      sagaName: this.activeSaga.name,
      actName: bp?.actName ?? this.activeSaga.acts[0],
      pursuerName: this.activeSaga.pursuerName,
      isBoss: Boolean(bp?.isMilestone),
      distanceMeters,
      totalMeters,
      progress: this.mode === 'endless' ? 1 : Math.min(1, distanceMeters / Math.max(1, totalMeters)),
      speedStat: this.save.speedStat + this.speedGainedRun,
      speedGainedRun: this.speedGainedRun,
      worldVelocity: Math.round(this.forwardVel * 3.6), // display km/h feel
      berriesRun: this.berriesRun,
      totalBerries: this.save.berries,
      shields: this.shields,
      maxShields: this.maxShields,
      jumpsLeft: this.jumpsLeft,
      maxJumps: this.maxJumps,
      dashReady: this.dashCooldown <= 0 ? 1 : Math.max(0, 1 - this.dashCooldown / 3.2),
      pursuerGap: Math.max(0, Math.round((this.waveZ - this.playerZ) * METERS_PER_UNIT)),
      activeFruit: this.activeFruit,
      fruitTimeLeft: this.fruitTimer,
      combo: this.combo,
      hitsTaken: this.hitsTaken,
      gearTier: this.save.gearTier,
      elapsed: this.runTime,
      parTime: bp?.parTime ?? 0,
      hasCheckpoint: this.checkpointZ !== null,
      lastResult: this.lastResult,
      bannerText: this.bannerText,
    });
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastFrameMs) / 1000;
    this.lastFrameMs = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    this.audio.unlock();
    const firstPress = !this.heldKeys.has(e.code);
    this.heldKeys.add(e.code);

    if (!firstPress) return;

    if (e.code === 'Escape') {
      if (this.phase === 'playing') this.pause();
      else if (this.phase === 'paused') this.resume();
      return;
    }

    if (this.phase === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startLevel(this.save.selectedLevel);
      return;
    }
    if (this.phase === 'victory' && (e.code === 'Enter' || e.code === 'Space')) {
      this.startNextLevel();
      return;
    }
    if (this.phase === 'gameover' && (e.code === 'Enter' || e.code === 'Space')) {
      this.restartLevel();
      return;
    }

    if (this.phase === 'playing') {
      if (e.code === 'Space') this.triggerJump();
      else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyE') this.triggerDash();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.heldKeys.clear();
    this.dragSteer = 0;
    this.dragActive = false;
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (this.phase !== 'playing') return;
    if ((e.target as HTMLElement)?.closest('button')) return;
    this.audio.unlock();
    this.dragActive = true;
    this.dragStartX = e.clientX;
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.dragActive || this.phase !== 'playing') return;
    const dx = e.clientX - this.dragStartX;
    this.dragSteer = THREE.MathUtils.clamp(dx / 72, -1, 1);
  };

  private handlePointerUp = (): void => {
    this.dragActive = false;
    this.dragSteer = 0;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
  }

  // ---- Public API called from React UI ----
  public startLevel(levelId: number): void {
    this.audio.unlock();
    this.audio.playClick();
    const clamped = Math.max(1, Math.min(1000, Math.floor(levelId)));
    this.save.selectedLevel = clamped;
    persistSave(this.save);
    this.onSaveChange({ ...this.save });
    this.loadLevelIntoScene(clamped, 'story', false);
  }

  public startNextLevel(): void {
    const next = Math.min(1000, (this.blueprint?.levelId ?? this.save.selectedLevel) + 1);
    this.startLevel(next);
  }

  public startEndless(): void {
    this.audio.unlock();
    this.audio.playClick();
    this.loadLevelIntoScene(Math.max(1, this.save.highestLevel), 'endless', false);
  }

  public startDaily(): void {
    this.audio.unlock();
    this.audio.playClick();
    const d = getDailySeedLevel();
    this.loadLevelIntoScene(d.levelId, 'daily', false);
  }

  public restartLevel(fromCheckpoint = false): void {
    this.audio.unlock();
    this.audio.playClick();
    if (fromCheckpoint && this.checkpointZ !== null && this.blueprint) {
      this.resetRunKinematics(this.blueprint.worldLength, this.checkpointZ);
      this.phase = 'playing';
      this.lastResult = null;
      this.emitSnapshot();
      return;
    }
    if (this.mode === 'endless') this.startEndless();
    else if (this.mode === 'daily') this.startDaily();
    else this.startLevel(this.blueprint?.levelId ?? this.save.selectedLevel);
  }

  public pause(): void {
    if (this.phase === 'playing') {
      this.phase = 'paused';
      this.heldKeys.clear();
      this.emitSnapshot();
    }
  }

  public resume(): void {
    if (this.phase === 'paused') {
      this.phase = 'playing';
      this.lastFrameMs = performance.now();
      this.emitSnapshot();
    }
  }

  public returnToTitle(): void {
    this.loadLevelIntoScene(this.save.selectedLevel, 'story', true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.audio.playClick();
  }

  public toggleMute(): boolean {
    const next = !this.save.muted;
    this.save.muted = next;
    this.audio.setMuted(next);
    persistSave(this.save);
    this.onSaveChange({ ...this.save });
    return next;
  }

  public mobileJump(): void {
    this.audio.unlock();
    this.triggerJump();
  }

  public mobileDash(): void {
    this.audio.unlock();
    this.triggerDash();
  }

  public buySpeedUpgrade(): boolean {
    const cost = calcUpgradeCost(80, 1.58, this.save.speedUpgradeLevel);
    if (this.save.berries < cost) return false;
    this.save.berries -= cost;
    this.save.speedUpgradeLevel++;
    this.save.speedStat += Math.round(12 + this.save.speedUpgradeLevel * 8);
    this.audio.playUpgrade();
    this.commitSave();
    return true;
  }

  public buyJumpUpgrade(): boolean {
    const cost = calcUpgradeCost(140, 1.85, this.save.jumpUpgradeLevel);
    if (this.save.berries < cost || this.save.jumpUpgradeLevel >= 12) return false;
    this.save.berries -= cost;
    this.save.jumpUpgradeLevel++;
    this.audio.playUpgrade();
    this.commitSave();
    return true;
  }

  public buyHaki(kind: 'obs' | 'arm' | 'conq'): boolean {
    const cur = kind === 'obs' ? this.save.hakiObservation : kind === 'arm' ? this.save.hakiArmament : this.save.hakiConqueror;
    if (cur >= 6) return false;
    const cost = calcUpgradeCost(260, 2.25, cur);
    if (this.save.berries < cost) return false;
    this.save.berries -= cost;
    if (kind === 'obs') this.save.hakiObservation++;
    else if (kind === 'arm') this.save.hakiArmament++;
    else this.save.hakiConqueror++;
    this.audio.playUpgrade();
    this.commitSave();
    return true;
  }

  public rollCrewmate(): { def: (typeof CREWMATE_DEFS)[number]; isNew: boolean } | null {
    const cost = 220;
    if (this.save.berries < cost) return null;
    this.save.berries -= cost;
    const r = Math.random();
    const rarity =
      r > 0.96 ? 'Mythic' : r > 0.84 ? 'Legendary' : r > 0.58 ? 'Epic' : r > 0.28 ? 'Rare' : 'Common';
    const pool = CREWMATE_DEFS.filter((c) => c.rarity === rarity);
    const def = pool[Math.floor(Math.random() * pool.length)] ?? CREWMATE_DEFS[0];
    const isNew = !this.save.unlockedCrew.includes(def.id);
    if (isNew) {
      this.save.unlockedCrew.push(def.id);
      if (this.save.equippedCrew.length < getMaxCrewSlots(this.save.rebirths)) {
        this.save.equippedCrew.push(def.id);
        this.rebuildCrewMeshes();
      }
    } else {
      // Duplicate turns into bonus Speed Stat training!
      this.save.speedStat += 15;
    }
    this.audio.playFruit();
    this.commitSave();
    return { def, isNew };
  }

  public toggleEquipCrew(id: string): void {
    if (!this.save.unlockedCrew.includes(id)) return;
    const idx = this.save.equippedCrew.indexOf(id);
    if (idx >= 0) {
      this.save.equippedCrew.splice(idx, 1);
    } else {
      const maxSlots = getMaxCrewSlots(this.save.rebirths);
      if (this.save.equippedCrew.length >= maxSlots) {
        this.save.equippedCrew.shift();
      }
      this.save.equippedCrew.push(id);
    }
    this.rebuildCrewMeshes();
    this.audio.playClick();
    this.commitSave();
  }

  public selectGear(tier: number): void {
    const def = GEAR_DEFS.find((g) => g.tier === tier);
    if (!def || this.save.highestLevel < def.unlockLevel) return;
    this.save.gearTier = tier;
    this.playerRig.setGearVisual(tier, this.activeFruit);
    this.audio.playUpgrade();
    this.commitSave();
  }

  public doRebirth(): boolean {
    const req = calcRebirthReq(this.save.rebirths);
    if (this.save.speedStat < req) return false;
    this.save.rebirths++;
    this.save.speedStat = 25 + this.save.rebirths * 12;
    this.save.speedUpgradeLevel = 0;
    this.save.bounty += 250_000 * this.save.rebirths;
    this.audio.playPoneglyph();
    this.commitSave();
    return true;
  }

  public previewSaga(levelId: number): void {
    this.save.selectedLevel = Math.max(1, Math.min(1000, Math.floor(levelId)));
    this.loadLevelIntoScene(this.save.selectedLevel, 'story', true);
    this.commitSave();
  }

  private commitSave(): void {
    persistSave(this.save);
    this.onSaveChange({ ...this.save });
    this.emitSnapshot();
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    const el = this.renderer.domElement;
    el.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.clearMountedChunks();
    this.deckTexCache.forEach((t) => {
      t.map.dispose();
      t.bumpMap.dispose();
    });
    this.floorTexCache.forEach((t) => t.dispose());
    this.boostTex.dispose();
    this.shadowTex.dispose();
    if (this.skyTexture) this.skyTexture.dispose();
    this.particleGeo.dispose();
    this.renderer.dispose();
    if (el.parentNode) el.parentNode.removeChild(el);
  }
}

// Keep unused reference cleanly exported if needed by UI
export { _vec3, _mat4 };

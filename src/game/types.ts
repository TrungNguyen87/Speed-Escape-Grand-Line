export type GamePhase = 'title' | 'playing' | 'paused' | 'victory' | 'gameover';
export type GameMode = 'story' | 'endless' | 'daily';
export type CameraMode = 'chase' | 'wide' | 'dynamic';

export type TileKind =
  | 'SOLID_DECK'
  | 'GAP'
  | 'ICE'
  | 'LAVA'
  | 'QUICKSAND'
  | 'CRUMBLE'
  | 'SEA_PRISM'
  | 'BOOST_PAD';

export type ChunkArchetype =
  | 'START_DOCK'
  | 'SPEED_STRAIGHT'
  | 'GAUNTLET_WEAVE'
  | 'GAP_PARKOUR'
  | 'SPLIT_DECISION'
  | 'BOSS_PRESSURE'
  | 'FINISH_PIER';

export type HazardKind =
  | 'ROLLING_BOULDER'
  | 'SWINGING_GATE'
  | 'SPINNING_BLADE'
  | 'LASER_SWEEP'
  | 'BIRDCAGE_CURTAIN'
  | 'CANNONBALL_AOE'
  | 'MAGMA_FIST_AOE'
  | 'LIGHTNING_AOE'
  | 'TIDAL_SLASH';

export type ObjectKind =
  | 'BERRY'
  | 'SPEED_CHEVRON'
  | 'WIND_RING'
  | 'CANNON_LAUNCHER'
  | 'DEVIL_FRUIT_CHEST'
  | 'PONEGLYPH'
  | 'CHECKPOINT';

export type PursuerKind =
  | 'MARINE_PHALANX'
  | 'SABLES_STORM'
  | 'RAIGO_CLOUD'
  | 'AQUA_LAGUNA'
  | 'LIGHT_WALL'
  | 'ADMIRAL_MAGMA'
  | 'SHINOKUNI_GAS'
  | 'BIRDCAGE_FLAME'
  | 'DRUM_DRAGON'
  | 'MOTHER_FLAME';

export type DevilFruitType = 'RUBBER' | 'FLAME' | 'ICE' | 'LIGHT';

export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';

export interface SagaPalette {
  skyTop: string;
  skyBottom: string;
  fogColor: string;
  oceanColor: string;
  oceanDeep: string;
  deckPrimary: string;
  deckSecondary: string;
  sideWall: string;
  railColor: string;
  accent: string;
  keyLight: string;
  hemiSky: string;
  hemiGround: string;
  pursuerColor: string;
  pursuerEmissive: string;
  deckStyle: 'wood' | 'sandstone' | 'cloud' | 'canal' | 'gothic' | 'ice' | 'coral' | 'colosseum' | 'lacquer' | 'holo';
}

export interface SagaConfig {
  sagaId: number;
  name: string;
  shortName: string;
  levelRange: [number, number];
  acts: [string, string, string, string];
  capstoneBoss: string;
  pursuerType: PursuerKind;
  pursuerName: string;
  palette: SagaPalette;
  wfcWeights: Partial<Record<TileKind, number>>;
  obstaclePool: HazardKind[];
  fogDensity: number;
  shipTier: 1 | 2 | 3 | 4;
}

export interface DeckCell {
  lane: number; // 0..5 across width (X)
  slice: number; // 0..slices-1 along length (-Z)
  kind: TileKind;
  x: number; // world center X
  z: number; // world center Z (more negative = further forward)
  w: number;
  len: number;
}

export interface HazardSpec {
  id: string;
  kind: HazardKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  width: number;
  height: number;
  speed: number;
  phase: number;
  amplitude: number;
  telegraph: number;
  lane: number;
  priority: number;
}

export interface ObjectSpec {
  id: string;
  kind: ObjectKind;
  x: number;
  y: number;
  z: number;
  value?: number;
  fruitType?: DevilFruitType;
}

export interface ChunkData {
  levelId: number;
  seed: number;
  chunkIndex: number;
  zStart: number; // world Z entry (0, -24, -48, ...)
  zEnd: number;   // world Z exit (more negative)
  length: number;
  width: number;
  archetype: ChunkArchetype;
  verified: boolean;
  repairs: number;
  cells: DeckCell[];
  hazards: HazardSpec[];
  objects: ObjectSpec[];
}

export interface LevelBlueprint {
  levelId: number;
  seed: number;
  saga: SagaConfig;
  actIndex: number;
  actName: string;
  isMilestone: boolean;
  isFinale: boolean;
  totalMeters: number;
  worldLength: number;
  numChunks: number;
  parTime: number;
  expectedSpeed: number;
  waveSpeed: number;
  telegraphTime: number;
  chunks: ChunkData[];
}

export interface CrewmateDef {
  id: string;
  name: string;
  role: string;
  rarity: Rarity;
  speedMult: number;
  berryMult: number;
  color: string;
  accent: string;
  passiveDesc: string;
  passiveKey:
    | 'magnet'
    | 'shield'
    | 'sniper'
    | 'slicer'
    | 'navigator'
    | 'skywalk'
    | 'boost'
    | 'freeze'
    | 'swimmer'
    | 'burn'
    | 'liberation';
}

export interface GearDef {
  tier: number;
  name: string;
  unlockLevel: number;
  speedGainMult: number;
  berryMult: number;
  extraJumps: number;
  color: string;
  badge: string;
  perk: string;
}

export interface PlayerSave {
  highestLevel: number;
  selectedLevel: number;
  berries: number;
  bounty: number;
  speedStat: number;
  speedUpgradeLevel: number;
  jumpUpgradeLevel: number;
  hakiObservation: number;
  hakiArmament: number;
  hakiConqueror: number;
  gearTier: number;
  rebirths: number;
  poneglyphShards: number;
  unlockedCrew: string[];
  equippedCrew: string[];
  levelStars: Record<number, number>;
  endlessBestMeters: number;
  dailyBestDate: string;
  dailyBestTime: number;
  muted: boolean;
  totalRuns: number;
  totalBerriesEarned: number;
}

export interface RunResult {
  victory: boolean;
  mode: GameMode;
  levelId: number;
  sagaName: string;
  distanceMeters: number;
  totalMeters: number;
  timeSeconds: number;
  parTime: number;
  starsEarned: number;
  berriesEarned: number;
  bountyGained: number;
  speedGained: number;
  poneglyphFound: boolean;
  hitsTaken: number;
  reason?: string;
}

export interface RunHudSnapshot {
  phase: GamePhase;
  mode: GameMode;
  levelId: number;
  sagaId: number;
  sagaName: string;
  actName: string;
  pursuerName: string;
  isBoss: boolean;
  distanceMeters: number;
  totalMeters: number;
  progress: number;
  speedStat: number;
  speedGainedRun: number;
  worldVelocity: number;
  berriesRun: number;
  totalBerries: number;
  shields: number;
  maxShields: number;
  jumpsLeft: number;
  maxJumps: number;
  dashReady: number; // 0..1
  pursuerGap: number; // meters ahead of wave
  activeFruit: DevilFruitType | null;
  fruitTimeLeft: number;
  combo: number;
  hitsTaken: number;
  gearTier: number;
  elapsed: number;
  parTime: number;
  hasCheckpoint: boolean;
  lastResult: RunResult | null;
  bannerText: string | null;
}

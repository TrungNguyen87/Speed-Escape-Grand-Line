import type { DevilFruitType, ObstacleKind } from './sim/types';

export type { DevilFruitType } from './sim/types';

export type GamePhase = 'title' | 'countdown' | 'playing' | 'paused' | 'finishing' | 'victory' | 'gameover';
/** `watch` replays the solver bot's verified run of a level. */
export type GameMode = 'story' | 'nonstop' | 'endless' | 'daily' | 'watch';
export type CameraView = 'chase' | 'rush' | 'crow' | 'top' | 'iso' | 'side' | 'fpv' | 'director';
export type QualitySetting = 'auto' | 'high' | 'low';

/** Floor tile names used in the saga WFC weight tables. */
export type TileKind =
  | 'SOLID_DECK'
  | 'GAP'
  | 'ICE'
  | 'LAVA'
  | 'QUICKSAND'
  | 'CRUMBLE'
  | 'SEA_PRISM'
  | 'BOOST_PAD';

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
  obstaclePool: ObstacleKind[];
  fogDensity: number;
  shipTier: 1 | 2 | 3 | 4;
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
  leader: string;
  looks: Record<string, import('./looks').Look>;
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
  cameraView: CameraView;
  quality: QualitySetting;
  /** Taps hop one lane and letting go settles into a lane. */
  laneAssist: boolean;
  music: boolean;
  /** Hazards already explained to this player. */
  seenHints: string[];
}

/** Difficulty of a generated level as measured by the bot (see pcg/difficulty.ts). */
export interface DifficultyInfo {
  /** Expected mistakes a reference player makes on one run. */
  rating: number;
  /** Estimated first-try clear chance, 0..1. */
  clearOdds: number;
  /** 1..10 badge derived from rating. */
  threat: number;
  label: string;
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
  styleMoves: number;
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
  pursuerGap: number; // meters ahead of the wave
  pursuerProgress: number; // 0..1 along the course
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
  countdown: number; // seconds left before GO, 0 when running
  cameraView: CameraView;
  difficulty: DifficultyInfo;
  /** First-time prompt for the hazard coming up. */
  lesson: { title: string; keys: string; touch: string } | null;
}

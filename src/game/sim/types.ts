/** Level data produced by the generator and consumed by the simulation and renderer. */

export const Tile = {
  SOLID: 0,
  GAP: 1,
  ICE: 2,
  LAVA: 3,
  QUICKSAND: 4,
  CRUMBLE: 5,
  SEA_PRISM: 6,
  BOOST: 7,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

export type ObstacleKind =
  | 'LOW_BARRIER'
  | 'HIGH_BEAM'
  | 'BARRICADE'
  | 'ROLLING_BOULDER'
  | 'SWINGING_GATE'
  | 'SPINNING_BLADE'
  | 'LASER_SWEEP'
  | 'BIRDCAGE_CURTAIN'
  | 'CANNONBALL_AOE'
  | 'MAGMA_FIST_AOE'
  | 'LIGHTNING_AOE'
  | 'TIDAL_SLASH';

export interface Obstacle {
  id: number;
  kind: ObstacleKind;
  /** Anchor x. Oscillators swing around it; curtains use it as the safe doorway centre. */
  x: number;
  z: number;
  /** Span for barriers/gates/beams, doorway width for curtains. */
  width: number;
  radius: number;
  /** Angular speed for oscillators (rad/s). */
  speed: number;
  phase: number;
  amplitude: number;
  priority: number;
}

export type ObjectKind =
  | 'BERRY'
  | 'DEVIL_FRUIT_CHEST'
  | 'PONEGLYPH'
  | 'CHECKPOINT'
  // the next three change physics, so the solver simulates them too
  | 'WIND_RING'
  | 'CANNON_LAUNCHER'
  | 'SPEED_CHEVRON';

export type DevilFruitType = 'RUBBER' | 'FLAME' | 'ICE' | 'LIGHT';

export interface LevelObject {
  id: number;
  kind: ObjectKind;
  x: number;
  y: number;
  z: number;
  value?: number;
  fruit?: DevilFruitType;
}

export type ChunkArchetype =
  | 'START_DOCK'
  | 'SPEED_STRAIGHT'
  | 'GAUNTLET_WEAVE'
  | 'GAP_PARKOUR'
  | 'SPLIT_DECISION'
  | 'BOSS_PRESSURE'
  | 'BREATHER'
  | 'FINISH_PIER';

export interface Chunk {
  index: number;
  /** World z at the chunk entry (0, -36, -72, ...). The chunk spans [z0 - CHUNK_LEN, z0]. */
  z0: number;
  archetype: ChunkArchetype;
  template: string;
  /** SLICES x LANES tile grid, row-major, row 0 = entry. */
  tiles: Uint8Array;
  /** Intended safe lane per row (the generator's "golden path"). */
  golden: number[];
  obstacles: Obstacle[];
  objects: LevelObject[];
}

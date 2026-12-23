import { CHUNK_LEN, LANES, LANE_W, SLICES, SLICE_LEN, TRACK_WIDTH } from './constants';
import { Tile, type Chunk, type LevelObject, type Obstacle } from './types';

/**
 * Spatial index over a level's chunks. O(1) tile lookup and per-chunk obstacle buckets.
 * Chunks can be appended (endless mode) and indices are sparse-safe.
 */
export class SimWorld {
  private readonly chunks = new Map<number, Chunk>();
  /** Obstacles removed during play (shield bash, shockwave, crew skills). */
  readonly disabled = new Set<number>();

  constructor(chunks: Chunk[] = []) {
    for (const c of chunks) this.addChunk(c);
  }

  addChunk(chunk: Chunk): void {
    this.chunks.set(chunk.index, chunk);
  }

  removeChunk(index: number): void {
    this.chunks.delete(index);
  }

  getChunk(index: number): Chunk | undefined {
    return this.chunks.get(index);
  }

  chunkIndexAt(z: number): number {
    return Math.floor(-z / CHUNK_LEN);
  }

  /** Unique key of the tile under (x, z); used for crumble timers. */
  tileKey(x: number, z: number): number {
    const slice = Math.floor(-z / SLICE_LEN);
    const lane = laneAt(x);
    return slice * LANES + lane;
  }

  tileAt(x: number, z: number): Tile {
    const d = -z;
    if (d < 0) return Tile.SOLID; // start dock
    const ci = Math.floor(d / CHUNK_LEN);
    const chunk = this.chunks.get(ci);
    if (!chunk) return Tile.SOLID; // finish pier
    const row = Math.min(SLICES - 1, Math.floor((d - ci * CHUNK_LEN) / SLICE_LEN));
    return chunk.tiles[row * LANES + laneAt(x)] as Tile;
  }

  /** Obstacle list of one chunk (may include disabled ones; check `disabled`). */
  obstaclesIn(chunkIndex: number): Obstacle[] | undefined {
    return this.chunks.get(chunkIndex)?.obstacles;
  }

  /** The physics trigger (wind ring, cannon, chevron) the runner is touching, if any. */
  triggerAt(x: number, y: number, z: number, lastId: number): LevelObject | null {
    const ci = this.chunkIndexAt(z);
    for (let i = ci - 1; i <= ci + 1; i++) {
      const chunk = this.chunks.get(i);
      if (!chunk) continue;
      const list = chunk.objects;
      for (let k = 0; k < list.length; k++) {
        const o = list[k];
        if (o.id === lastId) continue;
        const dz = Math.abs(o.z - z);
        if (dz > 2) continue;
        const dx = Math.abs(o.x - x);
        if (o.kind === 'WIND_RING') {
          if (dz < 0.9 && dx < 1.7 && Math.abs(y + 0.8 - o.y) < 1.7) return o;
        } else if (o.kind === 'CANNON_LAUNCHER') {
          if (dz < 1.1 && dx < 1.5 && y < 1) return o;
        } else if (o.kind === 'SPEED_CHEVRON') {
          if (dz < 1.8 && dx < 1.4 && y < 0.6) return o;
        }
      }
    }
    return null;
  }
}

export function laneAt(x: number): number {
  const lane = Math.floor((x + TRACK_WIDTH * 0.5) / LANE_W);
  return lane < 0 ? 0 : lane >= LANES ? LANES - 1 : lane;
}

export function laneCenterX(lane: number): number {
  return -TRACK_WIDTH * 0.5 + (lane + 0.5) * LANE_W;
}

/**
 * Stage 2: Spelunky-style chunk templates. Each row is 3.6 units of track, row 0 = entry.
 * Template cells fix the structure; Wave Function Collapse fills the wildcards.
 *
 *   .  WFC floor (never a gap)        =  solid deck          B  boost pad
 *   ?  WFC floor, gaps allowed        G  gap                 C  crumbling plank
 *
 * Rows 0, 1 and 9 never contain gaps so chunks always join safely.
 */
import { FIRST_APPEARS } from '../sagas';
import type { ChunkArchetype } from '../sim/types';

export interface Template {
  name: string;
  archetype: ChunkArchetype;
  rows: string[];
  /** Minimum design pressure before this template can appear. */
  minPressure?: number;
  /** Place a Geppo wind ring over the chasm. */
  ring?: boolean;
  weight?: number;
}

const F = '......';
const Q = '??????';
const S = '======';
const X = 'GGGGGG';

const rows = (...r: string[]) => r;

export const TEMPLATES: Template[] = [
  { name: 'start_dock', archetype: 'START_DOCK', rows: rows(S, S, S, S, S, S, S, '==BB==', S, S) },
  { name: 'finish_pier', archetype: 'FINISH_PIER', rows: rows(S, S, S, '==BB==', S, S, S, S, S, S) },

  { name: 'speed_lanes', archetype: 'SPEED_STRAIGHT', rows: rows(F, F, '..BB..', F, F, 'B....B', F, F, '..BB..', F) },
  { name: 'speed_stagger', archetype: 'SPEED_STRAIGHT', rows: rows(F, '.B....', F, '...B..', F, '.B....', F, '....B.', F, F) },
  { name: 'speed_open', archetype: 'SPEED_STRAIGHT', rows: rows(F, F, F, F, F, F, F, F, F, F) },

  { name: 'weave_open', archetype: 'GAUNTLET_WEAVE', rows: rows(F, F, F, F, F, F, F, F, F, F) },
  { name: 'weave_holes', archetype: 'GAUNTLET_WEAVE', rows: rows(F, F, Q, F, Q, F, Q, F, F, F), minPressure: 0.12 },
  { name: 'weave_notch', archetype: 'GAUNTLET_WEAVE', rows: rows(F, F, 'G....G', 'G....G', F, F, '....GG', F, 'GG....', F) },
  { name: 'weave_crumble', archetype: 'GAUNTLET_WEAVE', rows: rows(F, F, 'CC....', F, '..CC..', F, '....CC', F, F, F), minPressure: 0.2 },

  { name: 'chasm_single', archetype: 'GAP_PARKOUR', rows: rows(F, F, F, S, X, S, F, F, F, F), weight: 1.2 },
  { name: 'chasm_double', archetype: 'GAP_PARKOUR', rows: rows(F, S, X, S, F, F, S, X, S, F), minPressure: 0.12 },
  { name: 'chasm_long', archetype: 'GAP_PARKOUR', rows: rows(F, F, S, X, X, S, F, F, F, F), minPressure: 0.25, ring: true },
  { name: 'chasm_mega', archetype: 'GAP_PARKOUR', rows: rows(F, F, S, X, X, X, S, F, F, F), minPressure: 0.55, ring: true },
  { name: 'bridge_narrow', archetype: 'GAP_PARKOUR', rows: rows(F, F, 'G....G', 'GG..GG', 'GG..GG', 'GG..GG', 'G....G', F, F, F), minPressure: 0.08 },
  { name: 'bridge_zigzag', archetype: 'GAP_PARKOUR', rows: rows(F, F, 'GG..GG', 'GG..GG', 'GGG..G', 'GGG..G', 'GGGG..', 'GGG..G', F, F), minPressure: 0.45 },
  { name: 'stepping_stones', archetype: 'GAP_PARKOUR', rows: rows(F, F, 'GG..GG', '..GG..', 'GG..GG', F, '.GGGG.', F, F, F), minPressure: 0.3 },

  { name: 'split_center', archetype: 'SPLIT_DECISION', rows: rows(F, F, '..GG..', '..GG..', '..GG..', '..GG..', '..GG..', F, F, F) },
  { name: 'split_three', archetype: 'SPLIT_DECISION', rows: rows(F, F, '.G..G.', '.G..G.', '.G..G.', '.G..G.', '.G..G.', F, F, F), minPressure: 0.3 },
  { name: 'split_open', archetype: 'SPLIT_DECISION', rows: rows(F, F, F, F, F, F, F, F, F, F), weight: 0.6 },

  { name: 'pressure_open', archetype: 'BOSS_PRESSURE', rows: rows(F, F, F, F, F, F, F, F, F, F) },
  { name: 'pressure_holes', archetype: 'BOSS_PRESSURE', rows: rows(F, F, F, Q, F, Q, F, Q, F, F), minPressure: 0.2 },
  { name: 'pressure_chasm', archetype: 'BOSS_PRESSURE', rows: rows(F, F, F, F, S, X, S, F, F, F), minPressure: 0.35 },

  { name: 'breather_boost', archetype: 'BREATHER', rows: rows(S, S, '==BB==', S, S, S, '==BB==', S, S, S) },
  { name: 'breather_plain', archetype: 'BREATHER', rows: rows(S, F, F, F, F, F, F, F, F, S) },
];

export function hasGap(t: Template): boolean {
  return t.rows.some((r) => r.includes('G') || r.includes('?'));
}

export function eligibleTemplates(archetype: ChunkArchetype, levelId: number, pressure: number): Template[] {
  return TEMPLATES.filter((t) => {
    if (t.archetype !== archetype) return false;
    if ((t.minPressure ?? 0) > pressure) return false;
    if (levelId < FIRST_APPEARS.GAP && t.rows.some((r) => r.includes('G') || r.includes('?'))) return false;
    if (levelId < FIRST_APPEARS.CRUMBLE && t.rows.some((r) => r.includes('C'))) return false;
    return true;
  });
}

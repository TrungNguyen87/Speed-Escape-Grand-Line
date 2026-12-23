/**
 * Story levels as calibrated by `npm run measure`: which layout and pressure each level uses,
 * and the difficulty rating it was measured at.
 */
import data from '../data/levels.json';
import { generateLevel, type Level } from './generate';
import { difficultyOf } from './scale';

const clampId = (id: number) => Math.max(1, Math.min(1000, Math.floor(id)));

export function buildStoryLevel(levelId: number): Level {
  const i = clampId(levelId) - 1;
  return generateLevel(i + 1, { variant: data.variant[i], pressureAdjust: data.adjust[i] / 100 });
}

export function storyDifficulty(levelId: number) {
  return difficultyOf(data.rating[clampId(levelId) - 1]);
}

export const storyRatings: readonly number[] = data.rating;

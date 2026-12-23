/**
 * The difficulty scale shared by the calibration script and the game: the curve every level is
 * tuned towards, and how a measured rating is shown to players.
 */

/** Rating the 1,000 levels are calibrated to. Act and saga bosses sit above the curve. */
export function targetRating(levelId: number): number {
  const L = Math.max(1, Math.min(1000, levelId));
  const boss = L % 100 === 0 ? 1.45 : L % 25 === 0 ? 1.2 : 1;
  return (0.05 + 8.5 * Math.pow((L - 1) / 999, 1.6)) * boss;
}

export const THREAT_LABELS = ['Calm Sea', 'Choppy Waters', 'Storm Front', 'Grand Line', 'Yonko Class'] as const;

/** 1..10 threat level shown on the HUD (square-root scale, so early steps are still visible). */
export function threatOf(rating: number): { threat: number; label: string } {
  const threat = Math.max(1, Math.min(10, Math.round(1 + 9 * Math.sqrt(Math.max(0, rating) / 9))));
  return { threat, label: THREAT_LABELS[Math.floor((threat - 1) / 2)] };
}

export function difficultyOf(rating: number): { rating: number; clearOdds: number; threat: number; label: string } {
  return { rating, clearOdds: Math.exp(-rating), ...threatOf(rating) };
}

import { Gauge, Skull } from 'lucide-react';
import type { DifficultyInfo } from '../game/types';

const TONE = ['text-sky-200 border-sky-300/50', 'text-teal-200 border-teal-300/50', 'text-amber-200 border-amber-300/60', 'text-orange-200 border-orange-300/60', 'text-rose-200 border-rose-300/70'];

/** Measured difficulty of the current level: always a number and a name, never colour alone. */
export function ThreatBadge({ difficulty }: { difficulty: DifficultyInfo }) {
  const Icon = difficulty.threat >= 9 ? Skull : Gauge;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border bg-[#0b1526]/90 px-2 py-0.5 text-[11px] font-bold tabular-nums ${TONE[Math.floor((difficulty.threat - 1) / 2)]}`}
      title={`Estimated first-try clear chance: ${formatOdds(difficulty.clearOdds)}`}
    >
      <Icon className="w-3.5 h-3.5" />
      Threat {difficulty.threat}/10 · {difficulty.label}
    </span>
  );
}

export function formatOdds(odds: number): string {
  const percent = odds * 100;
  if (percent >= 99.5) return 'over 99%';
  if (percent >= 1) return `${Math.round(percent)}%`;
  return percent >= 0.1 ? `${percent.toFixed(1)}%` : 'under 0.1%';
}

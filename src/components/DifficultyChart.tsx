import { useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Bot, Play } from 'lucide-react';
import { storyRatings } from '../game/pcg/calibration';
import { difficultyOf, targetRating } from '../game/pcg/scale';
import { SAGA_CONFIGS } from '../game/sagas';
import { ThreatBadge, formatOdds } from './ThreatBadge';

const W = 720;
const H = 260;
const LEFT = 30;
const RIGHT = 8;
const TOP = 10;
const BOTTOM = 30;
const Y_MAX = 12;
const SERIES = '#338ced';
const REFERENCE = '#94a3b8';

const px = (level: number) => LEFT + ((level - 1) / 999) * (W - LEFT - RIGHT);
const py = (rating: number) => TOP + (1 - Math.min(rating, Y_MAX) / Y_MAX) * (H - TOP - BOTTOM);
const clampLevel = (level: number) => Math.max(1, Math.min(1000, Math.round(level)));
const line = (values: (level: number) => number, step: number) => {
  let d = '';
  for (let level = 1; level <= 1000; level += step) d += `${d ? 'L' : 'M'}${px(level).toFixed(1)} ${py(values(level)).toFixed(1)}`;
  return d;
};

interface Props {
  selected: number;
  onPlay: (level: number) => void;
  onWatch: (level: number) => void;
}

/** Measured difficulty of all 1,000 story levels against the curve they are tuned to. */
export function DifficultyChart({ selected, onPlay, onWatch }: Props) {
  const [picked, setPicked] = useState(selected);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const measured = useMemo(() => line((level) => storyRatings[level - 1], 1), []);
  const target = useMemo(() => line((level) => targetRating(level), 1), []);
  const sagas = useMemo(
    () =>
      SAGA_CONFIGS.map((saga) => {
        const slice = storyRatings.slice(saga.levelRange[0] - 1, saga.levelRange[1]);
        const mean = slice.reduce((a, b) => a + b, 0) / slice.length;
        const odds = slice.reduce((a, b) => a + Math.exp(-b), 0) / slice.length;
        return { saga, mean, odds, ...difficultyOf(mean) };
      }),
    []
  );

  const shown = hover ?? picked;
  const rating = storyRatings[shown - 1];
  const info = difficultyOf(rating);
  const flip = px(shown) > W * 0.64;

  const levelAt = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    return clampLevel(1 + ((x - LEFT) / (W - LEFT - RIGHT)) * 999);
  };
  const onKey = (e: KeyboardEvent<SVGSVGElement>) => {
    const step = e.shiftKey ? 25 : 1;
    if (e.key === 'ArrowLeft') setPicked((v) => clampLevel(v - step));
    else if (e.key === 'ArrowRight') setPicked((v) => clampLevel(v + step));
    else return;
    e.preventDefault();
    setHover(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-black text-amber-100">Difficulty by level</h3>
          <p className="text-[11px] text-slate-400">
            Rating = expected mistakes on one run, estimated by the verification bot from each input&rsquo;s timing window. A model, not player data.
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] font-bold text-slate-300">
          {!table && (
            <>
              <span className="flex items-center gap-1.5">
                <svg width="18" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="18" y2="3" stroke={SERIES} strokeWidth="2" />
                </svg>
                Measured
              </span>
              <span className="flex items-center gap-1.5">
                <svg width="18" height="6" aria-hidden="true">
                  <line x1="0" y1="3" x2="18" y2="3" stroke={REFERENCE} strokeWidth="2" strokeDasharray="5 3" />
                </svg>
                Target curve
              </span>
            </>
          )}
          <button type="button" onClick={() => setTable((v) => !v)} className="rounded-md border border-slate-600 px-2 py-1 hover:border-amber-300/60 cursor-pointer">
            {table ? 'Chart view' : 'Table view'}
          </button>
        </div>
      </div>

      {table ? (
        <table className="w-full text-xs tabular-nums">
          <thead className="text-slate-400 text-left">
            <tr className="border-b border-slate-700">
              <th className="py-1.5 font-bold">Saga</th>
              <th className="font-bold">Levels</th>
              <th className="font-bold text-right">Mean rating</th>
              <th className="font-bold text-right">Mean first-try clear</th>
              <th className="font-bold text-right">Threat</th>
            </tr>
          </thead>
          <tbody className="text-slate-200">
            {sagas.map((s) => (
              <tr key={s.saga.sagaId} className="border-b border-slate-800">
                <td className="py-1.5">{s.saga.shortName}</td>
                <td>
                  {s.saga.levelRange[0]}–{s.saga.levelRange[1]}
                </td>
                <td className="text-right">{s.mean.toFixed(2)}</td>
                <td className="text-right">{formatOdds(s.odds)}</td>
                <td className="text-right">
                  {s.threat}/10 · {s.label}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative rounded-xl border border-slate-700 bg-[#091323] p-2">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto touch-none outline-none focus-visible:ring-2 focus-visible:ring-amber-300 rounded-lg cursor-crosshair"
            tabIndex={0}
            role="img"
            aria-label={`Difficulty rating from level 1 to level 1000. Level ${shown}: ${rating.toFixed(2)}. Use left and right arrows to move.`}
            onPointerMove={(e) => setHover(levelAt(e))}
            onPointerLeave={() => setHover(null)}
            onPointerDown={(e) => setPicked(levelAt(e))}
            onKeyDown={onKey}
          >
            {[0, 3, 6, 9, 12].map((v) => (
              <g key={v}>
                <line x1={LEFT} x2={W - RIGHT} y1={py(v)} y2={py(v)} stroke="#1e293b" strokeWidth="1" />
                <text x={LEFT - 6} y={py(v) + 3.5} textAnchor="end" fontSize="10" fill="#94a3b8">
                  {v}
                </text>
              </g>
            ))}
            {SAGA_CONFIGS.map((s) => (
              <g key={s.sagaId}>
                {s.sagaId > 1 && <line x1={px(s.levelRange[0])} x2={px(s.levelRange[0])} y1={TOP} y2={H - BOTTOM} stroke="#1e293b" strokeWidth="1" />}
                <text x={px(s.levelRange[0] + 49.5)} y={H - BOTTOM + 14} textAnchor="middle" fontSize="10" fill="#94a3b8">
                  Saga {s.sagaId}
                </text>
              </g>
            ))}
            <text x={LEFT} y={H - 4} fontSize="10" fill="#64748b">
              Level 1
            </text>
            <text x={W - RIGHT} y={H - 4} textAnchor="end" fontSize="10" fill="#64748b">
              Level 1000
            </text>
            <path d={measured} fill="none" stroke={SERIES} strokeWidth="1.25" strokeLinejoin="round" />
            <path d={target} fill="none" stroke={REFERENCE} strokeWidth="2" strokeDasharray="6 4" />
            <line x1={px(shown)} x2={px(shown)} y1={TOP} y2={H - BOTTOM} stroke="#cbd5e1" strokeWidth="1" />
            <circle cx={px(shown)} cy={py(rating)} r="4.5" fill={SERIES} stroke="#091323" strokeWidth="2" />
          </svg>
          <div
            className="pointer-events-none absolute top-3 rounded-lg border border-slate-600 bg-[#0e1b30] px-2.5 py-1.5 text-[11px] shadow-lg whitespace-nowrap"
            style={flip ? { right: `${(1 - px(shown) / W) * 100 + 2}%` } : { left: `${(px(shown) / W) * 100 + 2}%` }}
          >
            <div className="text-slate-400 font-bold">Level {shown}</div>
            <div className="text-slate-100">
              <strong className="text-sm tabular-nums">{rating.toFixed(2)}</strong> rating
            </div>
            <div className="text-slate-100 tabular-nums">
              <strong>{formatOdds(info.clearOdds)}</strong> <span className="text-slate-400">first-try clear</span>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-[#091323] px-3 py-2">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-slate-200">
          <span className="tabular-nums">Level {picked}</span>
          <ThreatBadge difficulty={difficultyOf(storyRatings[picked - 1])} />
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => onWatch(picked)} className="flex items-center gap-1.5 rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-bold text-sky-200 hover:border-sky-300/60 cursor-pointer">
            <Bot className="w-3.5 h-3.5" /> Watch the bot
          </button>
          <button type="button" onClick={() => onPlay(picked)} className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-400 cursor-pointer">
            <Play className="w-3.5 h-3.5 fill-slate-950" /> Sail Lv. {picked}
          </button>
        </div>
      </div>
    </div>
  );
}

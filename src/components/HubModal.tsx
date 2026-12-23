import { useState } from 'react';
import { Anchor, ChartLine, Compass, Flame, Map, RefreshCw, Shield, Sparkles, Star, Users, X, Zap } from 'lucide-react';
import type { GrandLineEngine } from '../game/engine';
import { storyRatings } from '../game/pcg/calibration';
import { threatOf } from '../game/pcg/scale';
import {
  CREWMATE_DEFS,
  GEAR_DEFS,
  SAGA_CONFIGS,
  calcRebirthMult,
  calcRebirthReq,
  calcUpgradeCost,
  getMaxCrewSlots,
} from '../game/sagas';
import type { PlayerSave } from '../game/types';
import { DifficultyChart } from './DifficultyChart';

export type HubTab = 'upgrades' | 'crew' | 'haki' | 'sagas' | 'difficulty';

interface HubModalProps {
  engine: GrandLineEngine;
  save: PlayerSave;
  initialTab?: HubTab;
  onClose: () => void;
  onPlayLevel: (levelId: number) => void;
}

export function HubModal({ engine, save, initialTab = 'upgrades', onClose, onPlayLevel }: HubModalProps) {
  const [tab, setTab] = useState<HubTab>(initialTab);
  const [rollResult, setRollResult] = useState<{ name: string; rarity: string; isNew: boolean } | null>(null);
  const [selectedSagaId, setSelectedSagaId] = useState<number>(
    Math.min(10, Math.floor((save.selectedLevel - 1) / 100) + 1)
  );

  const speedCost = calcUpgradeCost(80, 1.58, save.speedUpgradeLevel);
  const jumpCost = calcUpgradeCost(140, 1.85, save.jumpUpgradeLevel);
  const obsCost = calcUpgradeCost(260, 2.25, save.hakiObservation);
  const armCost = calcUpgradeCost(260, 2.25, save.hakiArmament);
  const conqCost = calcUpgradeCost(260, 2.25, save.hakiConqueror);
  const rebirthReq = calcRebirthReq(save.rebirths);
  const maxSlots = getMaxCrewSlots(save.rebirths);
  const selectedSaga = SAGA_CONFIGS[selectedSagaId - 1] ?? SAGA_CONFIGS[0];

  const handleRoll = () => {
    const res = engine.rollCrewmate();
    if (res) {
      setRollResult({ name: res.def.name, rarity: res.def.rarity, isNew: res.isNew });
    }
  };

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060f1e]/80 p-3 sm:p-6">
      <div className="w-full max-w-4xl max-h-[88vh] flex flex-col rounded-2xl border border-amber-400/40 bg-[#0e1b30] text-amber-50 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-amber-400/25 bg-[#091323]">
          <div className="flex items-center gap-3">
            <Anchor className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-black tracking-wide uppercase">Grand Line Hub</h2>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-sm font-bold text-amber-300 tabular-nums">
              {save.berries.toLocaleString()} B
            </div>
            <div className="hidden sm:block text-xs font-semibold text-sky-300 tabular-nums">
              SPD {save.speedStat.toLocaleString()}
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-100 cursor-pointer"
              aria-label="Close Hub"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-slate-700/80 bg-[#0b1526] px-2 pt-2 gap-1 overflow-x-auto">
          {(
            [
              ['upgrades', 'Shipwright & Gears', Zap],
              ['crew', `Crew (${save.equippedCrew.length}/${maxSlots})`, Users],
              ['haki', 'Haki & Rebirth', Shield],
              ['sagas', '1,000-Level Map', Map],
              ['difficulty', 'Difficulty Curve', ChartLine],
            ] as const
          ).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-t-xl border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                tab === key
                  ? 'bg-[#0e1b30] text-amber-300 border-amber-400'
                  : 'text-slate-400 border-transparent hover:text-amber-100'
              }`}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {tab === 'upgrades' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-amber-400/25 bg-[#091323] p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-200 flex items-center gap-2">
                        <Zap className="w-4 h-4 text-amber-400" /> Soru Speed Training
                      </span>
                      <span className="text-xs font-bold text-sky-300 tabular-nums">Lv. {save.speedUpgradeLevel}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Permanently boosts Speed Stat (+{Math.round(12 + (save.speedUpgradeLevel + 1) * 8)} SPD).
                    </p>
                  </div>
                  <button
                    disabled={save.berries < speedCost}
                    onClick={() => engine.buySpeedUpgrade()}
                    className="w-full py-2 rounded-lg font-black text-sm tabular-nums bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 cursor-pointer"
                  >
                    Upgrade · {speedCost.toLocaleString()} B
                  </button>
                </div>

                <div className="rounded-xl border border-sky-400/25 bg-[#091323] p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sky-200 flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-sky-400" /> Geppo Jump Lift
                      </span>
                      <span className="text-xs font-bold text-sky-300 tabular-nums">Lv. {save.jumpUpgradeLevel}/12</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Higher jump arc and Sky-Walk lift over wide bridge chasms.
                    </p>
                  </div>
                  <button
                    disabled={save.berries < jumpCost || save.jumpUpgradeLevel >= 12}
                    onClick={() => engine.buyJumpUpgrade()}
                    className="w-full py-2 rounded-lg font-black text-sm tabular-nums bg-sky-500 hover:bg-sky-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 cursor-pointer"
                  >
                    {save.jumpUpgradeLevel >= 12 ? 'MAXED' : `Upgrade · ${jumpCost.toLocaleString()} B`}
                  </button>
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-widest text-amber-300/80 mb-2.5">
                  Gear Transformations
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
                  {GEAR_DEFS.map((g) => {
                    const unlocked = save.highestLevel >= g.unlockLevel;
                    const active = save.gearTier === g.tier;
                    return (
                      <button
                        key={g.tier}
                        disabled={!unlocked}
                        onClick={() => engine.selectGear(g.tier)}
                        className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-amber-400 bg-amber-500/20'
                            : unlocked
                              ? 'border-slate-600 bg-[#091323] hover:border-amber-300/60'
                              : 'border-slate-800 bg-slate-900/60 opacity-50 cursor-not-allowed'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-black" style={{ color: g.color }}>
                            {g.badge}
                          </span>
                          <span className="text-[10px] font-bold text-slate-400">
                            {unlocked ? (active ? 'EQUIPPED' : 'READY') : `LV ${g.unlockLevel}`}
                          </span>
                        </div>
                        <div className="text-xs font-bold mt-1 leading-tight">{g.name}</div>
                        <div className="text-[10px] text-slate-400 mt-1 leading-snug">{g.perk}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {tab === 'crew' && (
            <>
              <div className="rounded-xl border border-amber-400/35 bg-[#091323] p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h3 className="font-black text-amber-200">Tavern Crewmate Barrel</h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Recruit orbiting chibi companions for Speed/Berry multipliers &amp; live passives.
                  </p>
                  {rollResult && (
                    <div className="mt-2 text-xs font-bold text-emerald-300">
                      Recruited: {rollResult.name} ({rollResult.rarity}) {rollResult.isNew ? '— NEW!' : '— +15 SPD Bonus!'}
                    </div>
                  )}
                </div>
                <button
                  disabled={save.berries < 220}
                  onClick={handleRoll}
                  className="px-5 py-2.5 rounded-xl font-black text-sm bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 cursor-pointer tabular-nums"
                >
                  Open Barrel · 220 B
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {CREWMATE_DEFS.map((c) => {
                  const owned = save.unlockedCrew.includes(c.id);
                  const equipped = save.equippedCrew.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      disabled={!owned}
                      onClick={() => engine.toggleEquipCrew(c.id)}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        equipped
                          ? 'border-amber-400 bg-amber-500/15 cursor-pointer'
                          : owned
                            ? 'border-slate-700 bg-[#091323] hover:border-slate-500 cursor-pointer'
                            : 'border-slate-800/80 bg-slate-950/50 opacity-50 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full inline-block" style={{ backgroundColor: c.color }} />
                          <span className="font-bold text-sm">{c.name}</span>
                        </div>
                        <span className="text-[10px] font-bold uppercase text-amber-300/90">{c.rarity}</span>
                      </div>
                      <div className="text-[11px] text-slate-300 mt-1.5 tabular-nums">
                        {c.speedMult.toFixed(1)}× SPD · {c.berryMult.toFixed(1)}× B
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">{c.passiveDesc}</div>
                      <div className="text-[10px] font-bold mt-2 uppercase text-sky-300">
                        {equipped ? 'Active Companion' : owned ? 'Click to Equip' : 'Locked — Tavern Barrel'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </>
          )}

          {tab === 'haki' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {(
                  [
                    ['obs', 'Observation Haki', save.hakiObservation, obsCost, 'Extends telegraph timers & Berry magnet range.', '#38bdf8'],
                    ['arm', 'Armament Haki', save.hakiArmament, armCost, 'Grants +1 Haki hit shield per level during every run.', '#f59e0b'],
                    ['conq', "Conqueror's Haki", save.hakiConqueror, conqCost, 'Empowers aura intensity and bonus Bounty rewards.', '#ef4444'],
                  ] as const
                ).map(([key, title, lvl, cost, desc, color]) => (
                  <div key={key} className="rounded-xl border border-slate-700 bg-[#091323] p-4 flex flex-col justify-between gap-3">
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-sm" style={{ color }}>
                          {title}
                        </span>
                        <span className="text-xs font-bold tabular-nums text-slate-300">{lvl}/6</span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1.5">{desc}</p>
                    </div>
                    <button
                      disabled={lvl >= 6 || save.berries < cost}
                      onClick={() => engine.buyHaki(key)}
                      className="w-full py-2 rounded-lg font-black text-xs tabular-nums bg-slate-200 hover:bg-white disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 cursor-pointer"
                    >
                      {lvl >= 6 ? 'MASTERED' : `Train · ${cost.toLocaleString()} B`}
                    </button>
                  </div>
                ))}
              </div>

              <div className="rounded-xl border border-rose-500/40 bg-[#1a0d16] p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 font-black text-rose-300">
                    <Flame className="w-4 h-4" /> Rebirth Ritual — Tier {save.rebirths}
                  </div>
                  <p className="text-xs text-slate-300 mt-1 tabular-nums">
                    Current Permanent Multiplier: <strong>{calcRebirthMult(save.rebirths).toFixed(2)}×</strong> · Crew Slots: <strong>{maxSlots}</strong> · Road Poneglyphs: <strong>{save.poneglyphShards}</strong>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    Requires {rebirthReq.toLocaleString()} Speed Stat (resets Speed upgrades for permanent +1.25× Speed &amp; Berry boost).
                  </p>
                </div>
                <button
                  disabled={save.speedStat < rebirthReq}
                  onClick={() => engine.doRebirth()}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-black text-sm bg-rose-500 hover:bg-rose-400 disabled:bg-slate-800 disabled:text-slate-500 text-white cursor-pointer tabular-nums"
                >
                  <RefreshCw className="w-4 h-4" />
                  Rebirth ({rebirthReq.toLocaleString()} SPD)
                </button>
              </div>
            </div>
          )}

          {tab === 'sagas' && (
            <div className="space-y-4">
              {/* 10 Saga Selector Row */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {SAGA_CONFIGS.map((sg) => (
                  <button
                    key={sg.sagaId}
                    onClick={() => {
                      setSelectedSagaId(sg.sagaId);
                      engine.previewSaga(sg.levelRange[0]);
                    }}
                    className={`rounded-xl border px-3 py-2 text-left cursor-pointer transition-colors ${
                      selectedSagaId === sg.sagaId
                        ? 'border-amber-400 bg-amber-500/20'
                        : 'border-slate-700 bg-[#091323] hover:border-slate-500'
                    }`}
                  >
                    <div className="text-[10px] font-bold uppercase text-amber-300 tabular-nums">
                      Saga {sg.sagaId} · {sg.levelRange[0]}–{sg.levelRange[1]}
                    </div>
                    <div className="text-xs font-black truncate">{sg.shortName}</div>
                  </button>
                ))}
              </div>

              {/* Selected Saga Details */}
              <div className="rounded-xl border border-amber-400/30 bg-[#091323] p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
                    Saga {selectedSaga.sagaId} · Levels {selectedSaga.levelRange[0]}–{selectedSaga.levelRange[1]}
                  </div>
                  <h3 className="text-lg font-black text-amber-100">{selectedSaga.name}</h3>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Pursuer: <span className="text-rose-300 font-semibold">{selectedSaga.pursuerName}</span> · Capstone: {selectedSaga.capstoneBoss}
                  </div>
                </div>
                <button
                  onClick={() => {
                    onPlayLevel(selectedSaga.levelRange[0]);
                    onClose();
                  }}
                  className="flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-sm cursor-pointer"
                >
                  <Compass className="w-4 h-4" />
                  Sail Lv. {selectedSaga.levelRange[0]}
                </button>
              </div>

              {/* 100 Levels Grid inside selected Saga */}
              <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
                {Array.from({ length: 100 }, (_, i) => {
                  const lvl = selectedSaga.levelRange[0] + i;
                  const stars = save.levelStars[lvl] ?? 0;
                  const isBoss = lvl % 25 === 0;
                  const isFinale = lvl % 100 === 0;
                  return (
                    <button
                      key={lvl}
                      title={`Level ${lvl} · threat ${threatOf(storyRatings[lvl - 1]).threat}/10, ${threatOf(storyRatings[lvl - 1]).label}`}
                      onClick={() => {
                        onPlayLevel(lvl);
                        onClose();
                      }}
                      className={`h-12 rounded-lg border flex flex-col items-center justify-center cursor-pointer transition-colors tabular-nums ${
                        isFinale
                          ? 'border-amber-400 bg-amber-500/25 hover:bg-amber-500/40'
                          : isBoss
                            ? 'border-rose-400/70 bg-rose-500/15 hover:bg-rose-500/30'
                            : stars > 0
                              ? 'border-emerald-500/60 bg-emerald-500/10 hover:bg-emerald-500/25'
                              : 'border-slate-700 bg-slate-900/70 hover:border-amber-300/60'
                      }`}
                    >
                      <span className="text-xs font-black leading-none">{lvl}</span>
                      <span className="text-[9px] font-bold text-slate-400 leading-tight">T{threatOf(storyRatings[lvl - 1]).threat}</span>
                      <div className="flex gap-0.5">
                        {[1, 2, 3].map((st) => (
                          <Star
                            key={st}
                            className={`w-2.5 h-2.5 ${st <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-600'}`}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'difficulty' && (
            <DifficultyChart
              selected={save.selectedLevel}
              onPlay={(lvl) => {
                onPlayLevel(lvl);
                onClose();
              }}
              onWatch={(lvl) => {
                engine.startWatch(lvl);
                onClose();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ChevronDown,
  ChevronUp,
  Compass,
  Flame,
  Map,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { HubModal, type HubTab } from './components/HubModal';
import { TitleLockup } from './components/TitleLockup';
import { GrandLineEngine } from './game/engine';
import { CREWMATE_DEFS, GEAR_DEFS, getDailySeedLevel, loadSave } from './game/sagas';
import type { CameraMode, PlayerSave, RunHudSnapshot } from './game/types';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GrandLineEngine | null>(null);

  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [snap, setSnap] = useState<RunHudSnapshot | null>(null);
  const [hubOpen, setHubOpen] = useState<HubTab | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [camMode, setCamMode] = useState<CameraMode>('chase');

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new GrandLineEngine(
      el,
      (s) => setSnap(s),
      (sv) => setSave(sv)
    );
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((v) => !v);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const engine = engineRef.current;
  const phase = snap?.phase ?? 'title';
  const daily = getDailySeedLevel();
  const activeGear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, save.gearTier - 1))];

  const cycleCamera = () => {
    const next: CameraMode = camMode === 'chase' ? 'wide' : camMode === 'wide' ? 'dynamic' : 'chase';
    setCamMode(next);
    engine?.setCameraMode(next);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b1526]">
      {/* Isolated Full-Bleed WebGL Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* -------- TITLE SCREEN (Unobstructed Live 3D East Blue Diorama) -------- */}
      {phase === 'title' && !hubOpen && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-5 sm:p-8">
          {/* Calm Upper Left Lockup */}
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col items-start max-w-[500px] pointer-events-auto">
              <TitleLockup />
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  onClick={() => engine?.startLevel(save.selectedLevel)}
                  className="flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-black text-lg tracking-wide shadow-lg border-2 border-amber-200 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  SET SAIL · LV. {save.selectedLevel}
                </button>
                <button
                  onClick={() => setHubOpen('sagas')}
                  className="flex items-center gap-2 px-4 py-3.5 rounded-xl bg-[#0b1526]/90 hover:bg-[#162742] text-amber-100 font-bold text-sm border border-amber-400/50 cursor-pointer"
                >
                  <Map className="w-4 h-4 text-amber-400" />
                  1,000 Levels
                </button>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button
                  onClick={() => setHubOpen('upgrades')}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0b1526]/85 hover:bg-[#162742] text-amber-200 text-xs font-bold border border-slate-600/80 cursor-pointer"
                >
                  <Anchor className="w-3.5 h-3.5 text-amber-400" />
                  Hub &amp; Crew
                </button>
                <button
                  onClick={() => engine?.startEndless()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0b1526]/85 hover:bg-[#162742] text-sky-200 text-xs font-bold border border-slate-600/80 cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5 text-sky-400" />
                  Endless
                </button>
                <button
                  onClick={() => engine?.startDaily()}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0b1526]/85 hover:bg-[#162742] text-rose-200 text-xs font-bold border border-slate-600/80 cursor-pointer"
                >
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  Daily Lv.{daily.levelId}
                </button>
              </div>
            </div>

            {/* Minimal Top-Right Bounty & Audio */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <div className="px-3 py-1.5 rounded-lg bg-[#0b1526]/88 border border-amber-400/35 text-xs font-bold text-amber-200 tabular-nums">
                {save.berries.toLocaleString()} B · {save.bounty.toLocaleString()} Bounty
              </div>
              <button
                onClick={() => engine?.toggleMute()}
                className="p-2 rounded-lg bg-[#0b1526]/88 hover:bg-[#162742] border border-slate-600/70 text-amber-100 cursor-pointer"
                aria-label="Toggle Mute"
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Flat Control Hint Line */}
          <div className="flex items-center justify-center">
            <div className="px-4 py-1.5 rounded-lg bg-[#0b1526]/80 border border-amber-400/25 text-xs font-semibold text-amber-100/95 tracking-wide">
              A/D or Drag Steer · Space Jump &amp; Sky-Walk · Shift Burst · Esc Pause · H Dock
            </div>
          </div>
        </div>
      )}

      {/* -------- PLAYING HUD (Low Occlusion, Zero backdrop-filter) -------- */}
      {phase === 'playing' && snap && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left Course Progress */}
            <div className="rounded-xl bg-[#0b1526]/88 border border-amber-400/35 px-3.5 py-2 min-w-[210px] max-w-[300px]">
              <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                <span>
                  {snap.mode === 'endless' ? 'Endless' : snap.mode === 'daily' ? 'Daily' : `Lv. ${snap.levelId}`} · {snap.actName}
                </span>
                {snap.isBoss && <span className="text-rose-400">BOSS</span>}
              </div>
              <div className="mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-amber-400 transition-[width] duration-75"
                  style={{ width: `${Math.round(snap.progress * 100)}%` }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-slate-200 tabular-nums">
                <span>
                  {snap.distanceMeters.toLocaleString()}m{snap.mode !== 'endless' ? ` / ${snap.totalMeters.toLocaleString()}m` : ''}
                </span>
                <span className="text-rose-300">
                  {snap.pursuerName}: {snap.pursuerGap}m
                </span>
              </div>
            </div>

            {/* Center Event Banner */}
            {snap.bannerText && (
              <div className="hidden md:block px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-sm tracking-wide shadow-lg border border-amber-200">
                {snap.bannerText}
              </div>
            )}

            {/* Top-Right Stats & Quick Buttons */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <div className="rounded-xl bg-[#0b1526]/88 border border-amber-400/35 px-3 py-1.5 flex items-center gap-3 text-xs font-black tabular-nums">
                <span className="flex items-center gap-1 text-sky-300">
                  <Zap className="w-3.5 h-3.5" /> {snap.speedStat.toLocaleString()}
                </span>
                <span className="text-amber-300">{snap.berriesRun.toLocaleString()} B</span>
                {snap.maxShields > 0 && (
                  <span className="flex items-center gap-1 text-cyan-300">
                    <Shield className="w-3.5 h-3.5" /> {snap.shields}
                  </span>
                )}
              </div>
              <button
                onClick={() => engine?.toggleMute()}
                className="p-2 rounded-xl bg-[#0b1526]/88 hover:bg-[#162742] border border-slate-600/80 text-amber-100 cursor-pointer"
                aria-label="Mute"
              >
                {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                onClick={() => engine?.pause()}
                className="p-2 rounded-xl bg-[#0b1526]/88 hover:bg-[#162742] border border-slate-600/80 text-amber-100 cursor-pointer"
                aria-label="Pause"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Mobile Quick Action Buttons (Jump / Dash) */}
          <div className="flex sm:hidden justify-between items-end pb-14 px-1 pointer-events-auto">
            <button
              onClick={() => engine?.mobileDash()}
              className="w-16 h-16 rounded-full bg-amber-500/85 border-2 border-amber-200 text-slate-950 font-black text-xs shadow-lg"
            >
              BURST
            </button>
            <button
              onClick={() => engine?.mobileJump()}
              className="w-20 h-20 rounded-full bg-sky-500/85 border-2 border-sky-100 text-slate-950 font-black text-sm shadow-lg"
            >
              JUMP
            </button>
          </div>

          {/* Collapsible Bottom Control Dock */}
          <div className="flex flex-col items-center pointer-events-auto">
            <button
              onClick={() => setDockOpen((v) => !v)}
              className="flex items-center gap-1 px-3 py-0.5 rounded-t-lg bg-[#0b1526]/90 border border-b-0 border-amber-400/30 text-[10px] font-bold uppercase tracking-wider text-amber-200 cursor-pointer"
            >
              {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
              {dockOpen ? 'Hide Dock' : 'Show Dock'}
            </button>

            {dockOpen && (
              <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-2 rounded-xl bg-[#0b1526]/92 border border-amber-400/35 text-xs font-bold tabular-nums max-w-[94vw]">
                <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-amber-400/30">
                  {activeGear.badge} · {snap.worldVelocity} km/h
                </span>

                <span className="flex items-center gap-1 text-sky-300">
                  <Sparkles className="w-3.5 h-3.5" /> Jumps {snap.jumpsLeft}/{snap.maxJumps}
                </span>

                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400 text-[11px]">Burst</span>
                  <div className="w-16 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${Math.round(snap.dashReady * 100)}%` }}
                    />
                  </div>
                </div>

                {snap.activeFruit && (
                  <span className="px-2 py-0.5 rounded bg-purple-600 text-white">
                    {snap.activeFruit} {snap.fruitTimeLeft.toFixed(1)}s
                  </span>
                )}

                {snap.combo > 1 && <span className="text-amber-300">{snap.combo}× Combo</span>}

                <div className="hidden md:flex items-center gap-1">
                  {save.equippedCrew.map((id) => {
                    const def = CREWMATE_DEFS.find((c) => c.id === id);
                    if (!def) return null;
                    return (
                      <span
                        key={id}
                        title={def.name}
                        className="w-3.5 h-3.5 rounded-full border border-white/60 inline-block"
                        style={{ backgroundColor: def.color }}
                      />
                    );
                  })}
                </div>

                <button
                  onClick={cycleCamera}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-600 cursor-pointer capitalize"
                >
                  Cam: {camMode}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* -------- PAUSE MODAL -------- */}
      {phase === 'paused' && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f1e]/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-amber-400/40 bg-[#0e1b30] p-6 text-center shadow-2xl space-y-4">
            <h2 className="text-2xl font-black tracking-wide text-amber-300">PAUSED</h2>
            <p className="text-xs text-slate-400">
              {snap?.sagaName} · Level {snap?.levelId}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                onClick={() => engine?.resume()}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer"
              >
                Resume Run
              </button>
              <button
                onClick={() => engine?.restartLevel(false)}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-100 font-bold cursor-pointer"
              >
                Restart Level
              </button>
              <button
                onClick={() => setHubOpen('upgrades')}
                className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold cursor-pointer"
              >
                Open Grand Line Hub
              </button>
              <button
                onClick={() => engine?.returnToTitle()}
                className="w-full py-2 rounded-xl text-slate-400 hover:text-amber-100 text-sm font-semibold cursor-pointer"
              >
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------- VICTORY / GAME OVER MODAL -------- */}
      {(phase === 'victory' || phase === 'gameover') && snap?.lastResult && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f1e]/80 p-4">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/50 bg-[#0e1b30] p-6 text-center shadow-2xl space-y-4">
            <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
              {snap.lastResult.sagaName} · Level {snap.lastResult.levelId}
            </div>
            <h2
              className={`text-3xl font-black tracking-wide ${
                snap.lastResult.victory ? 'text-amber-300' : 'text-rose-400'
              }`}
            >
              {snap.lastResult.victory ? 'ESCAPED TO SHIP!' : 'KNOCKED OUT!'}
            </h2>

            {!snap.lastResult.victory && snap.lastResult.reason && (
              <p className="text-sm text-rose-200/90">{snap.lastResult.reason}</p>
            )}

            {snap.lastResult.victory && (
              <div className="flex items-center justify-center gap-2">
                {[1, 2, 3].map((st) => (
                  <Star
                    key={st}
                    className={`w-8 h-8 ${
                      st <= snap.lastResult!.starsEarned ? 'fill-amber-400 text-amber-400' : 'text-slate-700'
                    }`}
                  />
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 text-left bg-[#091323] rounded-xl border border-slate-700/80 p-3.5 text-xs font-bold tabular-nums">
              <div>
                <div className="text-slate-400">Distance</div>
                <div className="text-base text-slate-100">{snap.lastResult.distanceMeters.toLocaleString()}m</div>
              </div>
              <div>
                <div className="text-slate-400">Time</div>
                <div className="text-base text-slate-100">
                  {snap.lastResult.timeSeconds.toFixed(1)}s
                  {snap.lastResult.parTime > 0 && (
                    <span className="text-[10px] text-slate-400"> (par {snap.lastResult.parTime}s)</span>
                  )}
                </div>
              </div>
              <div>
                <div className="text-slate-400">Berries</div>
                <div className="text-base text-amber-300">+{snap.lastResult.berriesEarned.toLocaleString()} B</div>
              </div>
              <div>
                <div className="text-slate-400">Speed Gained</div>
                <div className="text-base text-sky-300">+{snap.lastResult.speedGained.toLocaleString()} SPD</div>
              </div>
            </div>

            {snap.lastResult.poneglyphFound && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-900/60 border border-rose-400/50 text-xs font-bold text-rose-200">
                Road Poneglyph Shard Acquired!
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {snap.lastResult.victory ? (
                <button
                  onClick={() => engine?.startNextLevel()}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base cursor-pointer"
                >
                  Next Level · Lv. {Math.min(1000, snap.lastResult.levelId + 1)}
                </button>
              ) : (
                <>
                  {snap.hasCheckpoint && (
                    <button
                      onClick={() => engine?.restartLevel(true)}
                      className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base cursor-pointer"
                    >
                      Respawn at Checkpoint
                    </button>
                  )}
                  <button
                    onClick={() => engine?.restartLevel(false)}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base cursor-pointer flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" /> Try Again
                  </button>
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => setHubOpen('upgrades')}
                  className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold text-sm cursor-pointer"
                >
                  Upgrades &amp; Crew
                </button>
                <button
                  onClick={() => engine?.returnToTitle()}
                  className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer"
                >
                  Title Screen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* -------- GRAND LINE HUB MODAL -------- */}
      {hubOpen && engine && (
        <HubModal
          engine={engine}
          save={save}
          initialTab={hubOpen}
          onClose={() => setHubOpen(null)}
          onPlayLevel={(lvl) => engine.startLevel(lvl)}
        />
      )}
    </div>
  );
}

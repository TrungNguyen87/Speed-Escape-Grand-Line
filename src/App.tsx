import { useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowDown,
  ArrowUp,
  Bot,
  Camera,
  ChartLine,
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
  Wind,
  Zap,
} from 'lucide-react';
import { HubModal, type HubTab } from './components/HubModal';
import { ThreatBadge, formatOdds } from './components/ThreatBadge';
import { TitleLockup } from './components/TitleLockup';
import { ViewPicker } from './components/ViewPicker';
import { CAMERA_VIEWS } from './game/camera';
import { GrandLineEngine } from './game/engine';
import { CREWMATE_DEFS, GEAR_DEFS, getDailySeedLevel, loadSave } from './game/sagas';
import type { PlayerSave, QualitySetting, RunHudSnapshot } from './game/types';

const panel = 'rounded-xl bg-[#0b1526]/88 border border-amber-400/35';
const iconButton = 'p-2 rounded-xl bg-[#0b1526]/88 hover:bg-[#162742] border border-slate-600/80 text-amber-100 cursor-pointer';
const menuButton = 'flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0b1526]/85 hover:bg-[#162742] text-xs font-bold border border-slate-600/80 cursor-pointer';
const touchButton = 'rounded-full border-2 text-slate-950 font-black shadow-lg select-none touch-none flex flex-col items-center justify-center';

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GrandLineEngine | null>(null);

  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [snap, setSnap] = useState<RunHudSnapshot | null>(null);
  const [hubOpen, setHubOpen] = useState<HubTab | null>(null);
  const [dockOpen, setDockOpen] = useState(true);
  const [viewsOpen, setViewsOpen] = useState(false);
  const [showGo, setShowGo] = useState(false);
  const [failed, setFailed] = useState(false);
  const lastPhase = useRef('title');

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    let engine: GrandLineEngine;
    try {
      engine = new GrandLineEngine(
        el,
        (s) => setSnap(s),
        (sv) => setSave(sv)
      );
    } catch (error) {
      console.error(error);
      setFailed(true);
      return;
    }
    engineRef.current = engine;
    if (import.meta.env.DEV) (window as unknown as { grandLine?: GrandLineEngine }).grandLine = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (engineRef.current) engineRef.current.menuOpen = hubOpen !== null;
  }, [hubOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((v) => !v);
      // after the game's own handler has ignored the key, close the hub
      if (e.code === 'Escape') setHubOpen(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const engine = engineRef.current;
  const phase = snap?.phase ?? 'title';
  const view = snap?.cameraView ?? save.cameraView;
  const viewName = CAMERA_VIEWS.find((v) => v.id === view)?.name ?? view;
  const daily = getDailySeedLevel();
  const activeGear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, save.gearTier - 1))];
  const inRun = phase === 'playing' || phase === 'countdown' || phase === 'finishing';
  const watching = snap?.mode === 'watch';

  // flash "GO!" as the countdown ends
  useEffect(() => {
    const from = lastPhase.current;
    lastPhase.current = phase;
    if (from !== 'countdown' || phase !== 'playing') return;
    setShowGo(true);
    const timer = window.setTimeout(() => setShowGo(false), 650);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (failed) {
    return (
      <div className="w-screen h-screen grid place-items-center bg-[#0b1526] p-6 text-center text-amber-100">
        <div>
          <h1 className="text-xl font-black">The ship can&rsquo;t leave port</h1>
          <p className="mt-2 text-sm text-slate-300">This game needs WebGL 2. Turn on hardware acceleration or try another browser.</p>
        </div>
      </div>
    );
  }

  const muteButton = (
    <button type="button" onClick={() => engine?.toggleMute()} className={iconButton} aria-label={save.muted ? 'Unmute' : 'Mute'}>
      {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0b1526]">
      {/* Full-bleed WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* -------- TITLE SCREEN -------- */}
      {phase === 'title' && !hubOpen && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-4 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex flex-col items-start max-w-[520px] pointer-events-auto">
              <TitleLockup />
              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => engine?.startLevel(save.selectedLevel)}
                  className="flex items-center gap-2.5 px-7 py-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-slate-950 font-black text-lg tracking-wide shadow-lg border-2 border-amber-200 cursor-pointer"
                >
                  <Play className="w-5 h-5 fill-slate-950" />
                  SET SAIL · LV. {save.selectedLevel}
                </button>
                <button
                  type="button"
                  onClick={() => setHubOpen('sagas')}
                  className="flex items-center gap-2 px-4 py-3.5 rounded-xl bg-[#0b1526]/90 hover:bg-[#162742] text-amber-100 font-bold text-sm border border-amber-400/50 cursor-pointer"
                >
                  <Map className="w-4 h-4 text-amber-400" />
                  1,000 Levels
                </button>
              </div>
              {snap && (
                <div className="mt-2.5">
                  <ThreatBadge difficulty={snap.difficulty} />
                </div>
              )}
              <div className="mt-2.5 flex flex-wrap gap-2">
                <button type="button" onClick={() => setHubOpen('upgrades')} className={`${menuButton} text-amber-200`}>
                  <Anchor className="w-3.5 h-3.5 text-amber-400" />
                  Hub &amp; Crew
                </button>
                <button type="button" onClick={() => engine?.startEndless()} className={`${menuButton} text-sky-200`}>
                  <Compass className="w-3.5 h-3.5 text-sky-400" />
                  Endless
                </button>
                <button type="button" onClick={() => engine?.startDaily()} className={`${menuButton} text-rose-200`}>
                  <Flame className="w-3.5 h-3.5 text-rose-400" />
                  Daily Lv.{daily.levelId}
                </button>
                <button type="button" onClick={() => engine?.startWatch()} className={`${menuButton} text-emerald-200`} title="Watch the verification bot clear this level">
                  <Bot className="w-3.5 h-3.5 text-emerald-400" />
                  Watch Bot
                </button>
                <button type="button" onClick={() => setHubOpen('difficulty')} className={`${menuButton} text-slate-200`}>
                  <ChartLine className="w-3.5 h-3.5 text-slate-300" />
                  Difficulty
                </button>
                <button type="button" onClick={() => setViewsOpen((v) => !v)} className={`${menuButton} text-slate-200`} aria-expanded={viewsOpen}>
                  <Camera className="w-3.5 h-3.5 text-slate-300" />
                  {viewName}
                </button>
              </div>
              {viewsOpen && (
                <div className={`${panel} mt-2 p-2 w-full`}>
                  <ViewPicker
                    view={view}
                    onPick={(v) => {
                      engine?.setCameraView(v);
                      setViewsOpen(false);
                    }}
                  />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 pointer-events-auto">
              <div className="hidden sm:block px-3 py-1.5 rounded-lg bg-[#0b1526]/88 border border-amber-400/35 text-xs font-bold text-amber-200 tabular-nums">
                {save.berries.toLocaleString()} B · {save.bounty.toLocaleString()} Bounty
              </div>
              {muteButton}
            </div>
          </div>

          <div className="flex items-center justify-center">
            <div className="hidden sm:block px-4 py-1.5 rounded-lg bg-[#0b1526]/80 border border-amber-400/25 text-[11px] font-semibold text-amber-100/95 tracking-wide text-center">
              A/D steer · Space/W jump, twice to sky-walk · S slide or dive · Shift burst · 1–8 or C camera · Q look back · wheel zoom · right-drag orbit · Esc pause
            </div>
            <div className="sm:hidden px-4 py-1.5 rounded-lg bg-[#0b1526]/80 border border-amber-400/25 text-[11px] font-semibold text-amber-100/95 text-center">
              Drag to steer · tap or swipe up to jump · swipe down to slide
            </div>
          </div>
        </div>
      )}

      {/* danger vignette when post-processing is off */}
      {inRun && engine?.lowQuality && snap && snap.pursuerGap < 30 && !watching && (
        <div
          className="absolute inset-0 z-10 pointer-events-none"
          style={{ boxShadow: `inset 0 0 130px 24px rgba(190, 18, 30, ${Math.min(0.8, (30 - snap.pursuerGap) / 26)})` }}
        />
      )}

      {/* -------- RUN HUD -------- */}
      {inRun && snap && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex flex-col items-start gap-1.5">
              <div className={`${panel} px-3.5 py-2 min-w-[196px] max-w-[300px]`}>
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <span>
                    {snap.mode === 'endless' ? `Endless · Lv. ${snap.levelId}` : snap.mode === 'daily' ? 'Daily' : `Lv. ${snap.levelId}`} · {snap.actName}
                  </span>
                  {snap.isBoss && <span className="text-rose-400">BOSS</span>}
                </div>
                {snap.totalMeters > 0 && (
                  <div className="relative mt-1.5 h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="absolute inset-y-0 left-0 bg-amber-400" style={{ width: `${snap.progress * 100}%` }} />
                    <div className="absolute inset-y-0 w-1 bg-rose-500" style={{ left: `calc(${snap.pursuerProgress * 100}% - 2px)` }} />
                  </div>
                )}
                <div className="mt-1 flex items-center justify-between gap-3 text-[11px] font-bold text-slate-200 tabular-nums">
                  <span>
                    {snap.distanceMeters.toLocaleString()}m{snap.totalMeters ? ` / ${snap.totalMeters.toLocaleString()}m` : ''}
                  </span>
                  <span className="text-rose-300">
                    {snap.pursuerName.split(' ')[0]} {snap.pursuerGap}m
                  </span>
                </div>
              </div>
              <ThreatBadge difficulty={snap.difficulty} />
            </div>

            {snap.bannerText && (
              <div className="hidden md:block px-5 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-sm tracking-wide shadow-lg border border-amber-200">
                {snap.bannerText}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pointer-events-auto">
              {!watching && (
                <div className={`${panel} px-3 py-1.5 flex items-center gap-3 text-xs font-black tabular-nums`}>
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
              )}
              <button type="button" onClick={(e) => (engine?.cycleCameraView(1), e.currentTarget.blur())} className={iconButton} aria-label={`Camera: ${viewName}. Change view`} title={`Camera: ${viewName}`}>
                <Camera className="w-4 h-4" />
              </button>
              {muteButton}
              <button type="button" onClick={() => engine?.pause()} className={iconButton} aria-label="Pause">
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* countdown */}
          <div className="absolute inset-x-0 top-[24%] flex flex-col items-center gap-2">
            {phase === 'countdown' && (
              <div className="px-8 py-2 rounded-2xl bg-[#0b1526]/85 border-2 border-amber-300 text-4xl font-black tracking-[0.2em] text-amber-200">
                READY
              </div>
            )}
            {showGo && <div className="text-6xl font-black tracking-widest text-amber-300 drop-shadow-[0_4px_0_#1b1024]">SET SAIL!</div>}
            {snap.bannerText && (
              <div className="md:hidden px-4 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black text-xs tracking-wide">{snap.bannerText}</div>
            )}
          </div>

          <div className="flex flex-col gap-2">
            {watching ? (
              <div className="self-center flex items-center gap-2 pointer-events-auto">
                <span className={`${panel} px-3 py-1.5 text-xs font-bold text-emerald-200 flex items-center gap-1.5`}>
                  <Bot className="w-4 h-4" /> Verification bot at the helm
                </span>
                <button type="button" onClick={() => engine?.startLevel(snap.levelId)} className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer">
                  Take the helm
                </button>
                <button type="button" onClick={() => engine?.returnToTitle()} className={`${panel} px-3 py-1.5 text-xs font-bold text-slate-200 cursor-pointer`}>
                  Exit
                </button>
              </div>
            ) : (
              <div className="flex sm:hidden justify-between items-end px-1 pointer-events-auto">
                <div className="flex gap-2">
                  <button type="button" onPointerDown={() => engine?.mobileSlide()} className={`${touchButton} w-16 h-16 bg-emerald-400/85 border-emerald-100 text-[11px]`}>
                    <ArrowDown className="w-4 h-4" /> SLIDE
                  </button>
                  <button type="button" onPointerDown={() => engine?.mobileDash()} className={`${touchButton} w-16 h-16 bg-amber-500/85 border-amber-200 text-[11px]`}>
                    <Wind className="w-4 h-4" /> BURST
                  </button>
                </div>
                <button type="button" onPointerDown={() => engine?.mobileJump()} className={`${touchButton} w-20 h-20 bg-sky-500/85 border-sky-100 text-sm`}>
                  <ArrowUp className="w-5 h-5" /> JUMP
                </button>
              </div>
            )}

            {/* collapsible bottom dock */}
            <div className="flex flex-col items-center pointer-events-auto">
              <button
                type="button"
                onClick={(e) => (setDockOpen((v) => !v), e.currentTarget.blur())}
                className="flex items-center gap-1 px-3 py-0.5 rounded-t-lg bg-[#0b1526]/90 border border-b-0 border-amber-400/30 text-[10px] font-bold uppercase tracking-wider text-amber-200 cursor-pointer"
              >
                {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                {dockOpen ? 'Hide Dock' : 'Show Dock'}
              </button>
              {dockOpen && (
                <div className={`${panel} flex flex-wrap items-center justify-center gap-3 px-4 py-2 text-xs font-bold tabular-nums max-w-[94vw]`}>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-amber-400/30">
                    {activeGear.badge} · {snap.worldVelocity} km/h
                  </span>
                  <span className="flex items-center gap-1 text-sky-300">
                    <Sparkles className="w-3.5 h-3.5" /> Jumps {snap.jumpsLeft}/{snap.maxJumps}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400 text-[11px]">Burst</span>
                    <div className="w-16 h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div className={`h-full ${snap.dashReady >= 1 ? 'bg-amber-300' : 'bg-amber-600'}`} style={{ width: `${Math.round(snap.dashReady * 100)}%` }} />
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
                      return <span key={id} title={def.name} className="w-3.5 h-3.5 rounded-full border border-white/60 inline-block" style={{ backgroundColor: def.color }} />;
                    })}
                  </div>
                  <span className="hidden sm:inline text-slate-400 text-[11px]">{viewName} view</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -------- PAUSE MODAL -------- */}
      {phase === 'paused' && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f1e]/70 p-4">
          <div className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-2xl border border-amber-400/40 bg-[#0e1b30] p-5 text-center shadow-2xl space-y-4">
            <div>
              <h2 className="text-2xl font-black tracking-wide text-amber-300">PAUSED</h2>
              <p className="text-xs text-slate-400">
                {snap?.sagaName} · Level {snap?.levelId}
              </p>
            </div>
            <ViewPicker view={view} onPick={(v) => engine?.setCameraView(v)} />
            <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-400">
              Graphics
              {(['auto', 'high', 'low'] as QualitySetting[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  aria-pressed={save.quality === q}
                  onClick={() => engine?.setQuality(q)}
                  className={`rounded-md border px-2.5 py-1 capitalize cursor-pointer ${save.quality === q ? 'border-amber-300 text-amber-200' : 'border-slate-700 text-slate-300'}`}
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2">
              <button type="button" onClick={() => engine?.resume()} className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black cursor-pointer">
                Resume Run
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => engine?.restartLevel(false)} className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-amber-100 font-bold text-sm cursor-pointer">
                  Restart Level
                </button>
                <button type="button" onClick={() => setHubOpen('upgrades')} className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold text-sm cursor-pointer">
                  Grand Line Hub
                </button>
              </div>
              <button type="button" onClick={() => engine?.returnToTitle()} className="w-full py-1.5 rounded-xl text-slate-400 hover:text-amber-100 text-sm font-semibold cursor-pointer">
                Return to Title
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------- VICTORY / GAME OVER MODAL -------- */}
      {(phase === 'victory' || phase === 'gameover') && snap?.lastResult && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-[#060f1e]/70 p-4">
          <div className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-amber-400/50 bg-[#0e1b30]/96 p-5 text-center shadow-2xl space-y-3.5">
            <div className="text-xs font-bold uppercase tracking-widest text-sky-300">
              {snap.lastResult.sagaName} · Level {snap.lastResult.levelId}
            </div>
            <h2 className={`text-3xl font-black tracking-wide ${snap.lastResult.victory ? 'text-amber-300' : 'text-rose-400'}`}>
              {watching ? (snap.lastResult.victory ? 'BOT CLEARED IT' : 'BOT WENT DOWN') : snap.lastResult.victory ? 'ESCAPED TO SHIP!' : 'KNOCKED OUT!'}
            </h2>
            {!snap.lastResult.victory && snap.lastResult.reason && <p className="text-sm text-rose-200/90">{snap.lastResult.reason}</p>}
            {snap.lastResult.victory && !watching && (
              <div className="flex items-center justify-center gap-2" aria-label={`${snap.lastResult.starsEarned} of 3 stars`}>
                {[1, 2, 3].map((st) => (
                  <Star key={st} className={`w-8 h-8 ${st <= snap.lastResult!.starsEarned ? 'fill-amber-400 text-amber-400' : 'text-slate-700'}`} />
                ))}
              </div>
            )}
            <div className="flex flex-col items-center gap-1">
              <ThreatBadge difficulty={snap.difficulty} />
              <span className="text-[11px] text-slate-400">Estimated first-try clear: {formatOdds(snap.difficulty.clearOdds)}</span>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-left bg-[#091323] rounded-xl border border-slate-700/80 p-3.5 text-xs font-bold tabular-nums">
              <div>
                <div className="text-slate-400">Distance</div>
                <div className="text-base text-slate-100">{snap.lastResult.distanceMeters.toLocaleString()}m</div>
              </div>
              <div>
                <div className="text-slate-400">Time</div>
                <div className="text-base text-slate-100">
                  {snap.lastResult.timeSeconds.toFixed(1)}s{snap.lastResult.parTime > 0 && <span className="text-[10px] text-slate-400"> (par {snap.lastResult.parTime}s)</span>}
                </div>
              </div>
              {!watching && (
                <>
                  <div>
                    <div className="text-slate-400">Berries</div>
                    <div className="text-base text-amber-300">+{snap.lastResult.berriesEarned.toLocaleString()} B</div>
                  </div>
                  <div>
                    <div className="text-slate-400">Speed Gained</div>
                    <div className="text-base text-sky-300">+{snap.lastResult.speedGained.toLocaleString()} SPD</div>
                  </div>
                </>
              )}
            </div>

            {snap.lastResult.poneglyphFound && (
              <div className="px-3 py-1.5 rounded-lg bg-rose-900/60 border border-rose-400/50 text-xs font-bold text-rose-200">Road Poneglyph Shard Acquired!</div>
            )}

            <div className="flex flex-col gap-2.5">
              {watching ? (
                <button type="button" onClick={() => engine?.startLevel(snap.lastResult!.levelId)} className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base cursor-pointer">
                  Your turn · Lv. {snap.lastResult.levelId}
                </button>
              ) : snap.lastResult.victory ? (
                <button
                  type="button"
                  onClick={() => (snap.mode === 'story' ? engine?.startNextLevel() : engine?.restartLevel(false))}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base cursor-pointer"
                >
                  {snap.mode === 'story' ? `Next Level · Lv. ${Math.min(1000, snap.lastResult.levelId + 1)}` : 'Sail Again'}
                </button>
              ) : (
                <>
                  {snap.hasCheckpoint && (
                    <button type="button" onClick={() => engine?.restartLevel(true)} className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-base cursor-pointer">
                      Respawn at Checkpoint
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => engine?.restartLevel(false)}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-base cursor-pointer flex items-center justify-center gap-2"
                  >
                    <RotateCcw className="w-4 h-4" /> Try Again
                  </button>
                  {snap.mode === 'story' && (
                    <button type="button" onClick={() => engine?.startWatch(snap.lastResult!.levelId)} className="w-full py-2 rounded-xl border border-slate-600 text-sky-200 font-bold text-sm cursor-pointer flex items-center justify-center gap-2 hover:border-sky-300/60">
                      <Bot className="w-4 h-4" /> Show me how
                    </button>
                  )}
                </>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setHubOpen('upgrades')} className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sky-200 font-bold text-sm cursor-pointer">
                  Upgrades &amp; Crew
                </button>
                <button type="button" onClick={() => engine?.returnToTitle()} className="py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm cursor-pointer">
                  Title Screen
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* -------- GRAND LINE HUB MODAL -------- */}
      {hubOpen && engine && (
        <HubModal engine={engine} save={save} initialTab={hubOpen} onClose={() => setHubOpen(null)} onPlayLevel={(lvl) => engine.startLevel(lvl)} />
      )}
    </div>
  );
}

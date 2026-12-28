import { useEffect, useRef, useState, type ReactNode } from 'react';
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
  Music,
  Pause,
  Play,
  RotateCcw,
  Shield,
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
import { original, styles } from './game/looks';
import { GrandLineEngine } from './game/engine';
import { CREWMATE_DEFS, GEAR_DEFS, getDailySeedLevel, loadSave } from './game/sagas';
import type { PlayerSave, QualitySetting, RunHudSnapshot } from './game/types';

const iconButton = 'btn w-10 h-10 !rounded-xl';
const chip = 'card !rounded-xl px-3 py-1 flex items-center gap-1.5 text-sm font-black tabular-nums';
const touchButton = 'rounded-full border-[3px] border-ink text-white font-display shadow-[0_5px_0_#2b1d16] active:translate-y-1 active:shadow-[0_1px_0_#2b1d16] select-none touch-none flex flex-col items-center justify-center';

const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

/** A gold coin, so berries read at a glance. */
function Coin() {
  return <span aria-hidden className="inline-block w-3.5 h-3.5 rounded-full border-2 border-ink bg-gold shadow-[inset_0_0_0_2px_#fff0b0]" />;
}

/** The runner's marker on the course bar. */
function Hat() {
  return (
    <svg viewBox="0 0 24 18" className="w-6 h-[18px]" aria-hidden>
      <ellipse cx="12" cy="12" rx="11" ry="4.5" fill="#ffd95c" stroke="#2b1d16" strokeWidth="2" />
      <path d="M5.5 11C5.5 2 18.5 2 18.5 11Z" fill="#ffd95c" stroke="#2b1d16" strokeWidth="2" />
      <path d="M5.8 8.5Q12 11 18.2 8.5L18.5 11Q12 14 5.5 11Z" fill="#d62828" />
    </svg>
  );
}

function CourseBar({ progress, pursuer }: { progress: number; pursuer: number }) {
  return (
    <div className="relative mt-2 mb-0.5 mx-1">
      <div className="h-3 rounded-full border-2 border-ink bg-parchment-deep overflow-hidden">
        <div className="h-full bg-gradient-to-b from-sky-300 to-sea" style={{ width: `${progress * 100}%` }} />
        <div className="absolute inset-y-0 left-0 bg-berry/80 rounded-l-full" style={{ width: `${Math.max(0, pursuer) * 100}%` }} />
      </div>
      <div className="absolute -top-2.5 -translate-x-1/2" style={{ left: `${progress * 100}%` }}>
        <Hat />
      </div>
      <Anchor className="absolute -right-2.5 -top-1 w-4 h-4 text-ink" aria-hidden />
    </div>
  );
}

function Toggle({ label, hint, on, onChange, icon }: { label: string; hint: string; on: boolean; onChange: (on: boolean) => void; icon: ReactNode }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={(e) => (onChange(!on), e.currentTarget.blur())}
      className="flex items-center gap-2 rounded-xl border-[3px] border-ink bg-white/70 hover:bg-white px-2.5 py-1.5 text-left cursor-pointer"
    >
      {icon}
      <span className="flex-1 min-w-0">
        <span className="block font-display text-sm leading-tight">{label}</span>
        <span className="block text-[10px] font-bold leading-tight opacity-65">{hint}</span>
      </span>
      <span className={`shrink-0 w-10 h-5 rounded-full border-2 border-ink p-0.5 ${on ? 'bg-leaf' : 'bg-stone-300'}`}>
        <span className={`block w-3 h-3 rounded-full bg-white border border-ink transition-transform ${on ? 'translate-x-5' : ''}`} />
      </span>
    </button>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GrandLineEngine | null>(null);

  const [save, setSave] = useState<PlayerSave>(() => loadSave());
  const [snap, setSnap] = useState<RunHudSnapshot | null>(null);
  const [hubOpen, setHubOpen] = useState<HubTab | null>(null);
  const [dressing, setDressing] = useState(false);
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
    if (engineRef.current) {
      engineRef.current.menuOpen = hubOpen !== null || dressing;
      engineRef.current.setDressing(dressing);
    }
  }, [hubOpen, dressing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyH') setDockOpen((v) => !v);
      // after the game's own handler has ignored the key, close the hub
      if (e.code === 'Escape') {
        setHubOpen(null);
        setDressing(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const engine = engineRef.current;
  const phase = snap?.phase ?? 'title';
  const view = snap?.cameraView ?? save.cameraView;
  const viewName = CAMERA_VIEWS.find((v) => v.id === view)?.name ?? view;
  const look = save.looks[save.leader] ?? original;
  const daily = getDailySeedLevel();
  const activeGear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, save.gearTier - 1))];
  const inRun = phase === 'playing' || phase === 'countdown' || phase === 'finishing';
  const watching = snap?.mode === 'watch';
  const result = snap?.lastResult;

  // flash "GO!" as the countdown ends
  useEffect(() => {
    const from = lastPhase.current;
    lastPhase.current = phase;
    if (from !== 'countdown' || phase !== 'playing') return;
    setShowGo(true);
    const timer = window.setTimeout(() => setShowGo(false), 750);
    return () => window.clearTimeout(timer);
  }, [phase]);

  if (failed) {
    return (
      <div className="w-screen h-screen grid place-items-center bg-deep p-6 text-center">
        <div className="card p-6 max-w-sm">
          <h1 className="text-2xl font-display">The ship can&rsquo;t leave port</h1>
          <p className="mt-2 text-sm font-bold">This game needs WebGL 2. Turn on hardware acceleration or try another browser.</p>
        </div>
      </div>
    );
  }

  const muteButton = (
    <button type="button" onClick={(e) => (engine?.toggleMute(), e.currentTarget.blur())} className={iconButton} aria-label={save.muted ? 'Unmute' : 'Mute'}>
      {save.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
    </button>
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-deep">
      {/* Full-bleed WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* -------- TITLE SCREEN -------- */}
      {phase === 'title' && !hubOpen && !dressing && (
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between gap-3 p-4 sm:p-7 short:p-2.5 text-ink">
          <div className="flex items-start justify-between gap-4 max-sm:flex-1 max-sm:items-stretch max-sm:min-h-0">
            <div className="flex flex-col items-start w-full max-w-[470px] short:max-w-[330px] max-h-[calc(100vh-1rem)] max-sm:max-h-full overflow-y-auto pointer-events-auto max-sm:pointer-events-none max-sm:[&>*]:pointer-events-auto pb-1">
              <div className="w-full short:w-[230px] shrink-0">
                <TitleLockup />
              </div>
              <button type="button" onClick={() => engine?.startLevel(save.selectedLevel)} className="btn btn-gold shrink-0 max-sm:mt-auto max-sm:self-center mt-3 sm:mt-4 short:mt-2 px-8 py-3 short:py-1.5 text-2xl short:text-lg !rounded-2xl">
                <Play className="w-6 h-6 fill-ink" />
                SET SAIL · LV. {save.selectedLevel}
              </button>
              {snap && (
                <div className="mt-3 short:hidden max-sm:hidden">
                  <ThreatBadge difficulty={snap.difficulty} />
                </div>
              )}
              <div className="mt-3 short:mt-2.5 grid grid-cols-3 gap-2 w-full max-w-[420px] short:max-w-[290px] max-sm:self-center shrink-0">
                <button type="button" onClick={() => setHubOpen('sagas')} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]">
                  <Map className="w-5 h-5 text-sea" />
                  1,000 Levels
                </button>
                <button type="button" onClick={() => setHubOpen('upgrades')} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]">
                  <Anchor className="w-5 h-5 text-wood" />
                  Hub &amp; Crew
                </button>
                <button type="button" onClick={() => engine?.startEndless()} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]">
                  <Compass className="w-5 h-5 text-leaf" />
                  Endless
                </button>
                <button type="button" onClick={() => engine?.startDaily()} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]">
                  <Flame className="w-5 h-5 text-berry" />
                  Daily Lv.{daily.levelId}
                </button>
                <button type="button" onClick={() => engine?.startWatch()} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]" title="Watch the verification bot clear this level">
                  <Bot className="w-5 h-5 text-sea" />
                  Watch Bot
                </button>
                <button type="button" onClick={() => setHubOpen('difficulty')} className="btn flex-col !gap-0.5 py-2 short:py-0.5 text-[13px] short:text-[11px]">
                  <ChartLine className="w-5 h-5 text-wood" />
                  Difficulty
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2 mt-2 w-full max-w-[420px] short:max-w-[290px] max-sm:self-center">
                <button type="button" onClick={() => setDressing(true)} className="btn btn-sea py-2 text-sm">
                  Runner &amp; Style
                </button>
                <button type="button" onClick={() => engine?.startEndless(true)} className="btn btn-gold py-2 text-sm">
                  ∞ Nonstop
                </button>
              </div>
              <button type="button" onClick={() => setViewsOpen((v) => !v)} className="btn mt-2.5 px-3 py-1 text-[13px] short:hidden max-sm:self-center" aria-expanded={viewsOpen}>
                <Camera className="w-4 h-4" />
                Camera: {viewName}
              </button>
              {viewsOpen && (
                <div className="card mt-2 p-2.5 w-full">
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

            <div className="absolute top-4 right-4 sm:static flex items-center gap-2 pointer-events-auto">
              <div className={`${chip} hidden sm:flex`}>
                <Coin /> {save.berries.toLocaleString()}
              </div>
              <div className={`${chip} hidden md:flex`}>Bounty {save.bounty.toLocaleString()}</div>
              {muteButton}
            </div>
          </div>

          <div className="flex items-center justify-center short:hidden max-sm:hidden">
            {isTouch ? (
              <div className="card !rounded-xl px-4 py-1.5 text-[11px] font-black text-center">Flick to steer · tap twice to double jump · swipe down to slide</div>
            ) : (
              <div className="card !rounded-xl px-4 py-1.5 text-[11px] font-black text-center leading-6">
                <span className="key">A</span> <span className="key">D</span> lane (hold to steer) · <span className="key">Space</span> jump, twice to double jump · <span className="key">S</span> slide or dive · <span className="key">Shift</span> burst ·{' '}
                <span className="key">C</span> camera · <span className="key">Q</span> look back · <span className="key">Esc</span> pause
              </div>
            )}
          </div>
        </div>
      )}

      {phase === 'title' && dressing && engine && (
        <section aria-label="Runner and style" className="absolute z-20 bottom-3 inset-x-3 mx-auto max-w-sm max-h-[46vh] overflow-auto card p-4 text-ink landscape:inset-x-auto landscape:left-3 landscape:bottom-1/2 landscape:translate-y-1/2 landscape:max-h-[94vh] landscape:w-[40vw]">
          <div className="flex items-center justify-between mb-2">
            <h2 className="font-display text-xl">Main runner</h2>
            <button type="button" className="btn btn-gold px-4 py-1" onClick={() => setDressing(false)}>Done</button>
          </div>
          <select aria-label="Main runner" className="w-full rounded-xl border-2 border-ink p-2 font-black bg-white" value={save.leader} onChange={e => engine.dressRunner(e.target.value)}>
            <option value="captain">Captain Rookie</option>
            {CREWMATE_DEFS.filter(c => save.unlockedCrew.includes(c.id)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <p className="my-2 text-xs font-bold">Recruit more runners in Hub &amp; Crew. Equipped perks stay active.</p>
          <div className="grid grid-cols-2 gap-2">
            {(Object.keys(styles) as (keyof typeof styles)[]).map(key => (
              <label key={key} className="text-xs font-black capitalize">{key === 'color' ? 'Hair color' : key}
                <select className="block w-full mt-1 p-1.5 rounded-lg border-2 border-ink bg-white text-sm" value={look[key]} onChange={e => engine.dressRunner(save.leader, { ...look, [key]: Number(e.target.value) })}>
                  {styles[key].map((name, i) => <option key={name} value={i}>{name}</option>)}
                </select>
              </label>
            ))}
            <button type="button" className="btn self-end text-xs py-2" onClick={() => engine.dressRunner(save.leader, original)}>Reset look</button>
          </div>
        </section>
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
        <div className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4 text-ink">
          <div className="flex items-start justify-between gap-2">
            <div className="flex flex-col items-start gap-2">
              <div className="card px-3 py-1.5 w-[210px] sm:w-[280px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[13px] sm:text-[15px] truncate">
                    {snap.mode === 'nonstop' ? 'Nonstop' : snap.mode === 'endless' ? `Endless · Lv. ${snap.levelId}` : snap.mode === 'daily' ? 'Daily' : `Lv. ${snap.levelId}`} · {snap.actName}
                  </span>
                  {snap.isBoss && <span className="shrink-0 rounded-md border-2 border-ink bg-berry px-1 text-[10px] font-black text-white">BOSS</span>}
                </div>
                {snap.totalMeters > 0 && <CourseBar progress={snap.progress} pursuer={snap.pursuerProgress} />}
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] font-black tabular-nums">
                  <span>
                    {snap.distanceMeters.toLocaleString()}
                    {snap.totalMeters ? ` / ${snap.totalMeters.toLocaleString()}` : ''} m
                  </span>
                  <span className={`truncate ${snap.pursuerGap < 30 ? 'text-berry animate-pulse' : 'opacity-70'}`}>
                    {snap.pursuerName.split(' ')[0]} {snap.pursuerGap} m
                  </span>
                </div>
              </div>
              <ThreatBadge difficulty={snap.difficulty} />
            </div>

            {snap.bannerText && (
              <div key={snap.bannerText} className="hidden lg:block animate-pop btn btn-gold px-5 py-1.5 text-base">
                {snap.bannerText}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2 pointer-events-auto">
              {!watching && (
                <div className={chip}>
                  <Coin /> {snap.berriesRun.toLocaleString()}
                  <span className="hidden sm:flex items-center gap-1 ml-2 text-sea">
                    <Zap className="w-3.5 h-3.5" /> {snap.speedStat.toLocaleString()}
                  </span>
                  {snap.maxShields > 0 && (
                    <span className="flex items-center gap-1 ml-2 text-sea">
                      <Shield className="w-3.5 h-3.5 fill-sky-200" /> {snap.shields}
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
          <div className="absolute inset-x-0 top-[24%] short:top-[31%] flex flex-col items-center gap-2 px-3">
            {phase === 'countdown' && <div className="shout text-6xl tracking-[0.14em]">READY</div>}
            {showGo && <div className="shout animate-pop text-7xl text-center">SET SAIL!</div>}
            {snap.bannerText && (
              <div key={snap.bannerText} className="lg:hidden animate-pop btn btn-gold px-4 py-1 text-sm text-center">
                {snap.bannerText}
              </div>
            )}
            {/* first-time prompt */}
            {snap.lesson && !watching && (
              <div className="flex justify-center" role="status">
                <div key={snap.lesson.title} className="card animate-pop px-4 py-1 text-center max-w-[92vw]">
                  <div className="font-display text-lg sm:text-xl text-berry">{snap.lesson.title}</div>
                  <div className="text-xs sm:text-sm font-black">{isTouch ? snap.lesson.touch : snap.lesson.keys}</div>
                </div>
              </div>
            )}
          </div>

          {/* combo */}
          {snap.combo >= 3 && !watching && (
            <div className="absolute right-3 sm:right-8 top-[34%] text-center" aria-live="off">
              <div key={snap.combo} className="shout animate-bump text-4xl sm:text-5xl">
                ×{snap.combo}
              </div>
              <div className="shout-sm text-base">COMBO</div>
            </div>
          )}

          <div className="flex flex-col gap-2">
            {watching ? (
              <div className="self-center flex flex-wrap justify-center items-center gap-2 pointer-events-auto">
                <span className={chip}>
                  <Bot className="w-4 h-4" /> Verification bot at the helm
                </span>
                <button type="button" onClick={() => engine?.startLevel(snap.levelId)} className="btn btn-gold px-3 py-1 text-sm">
                  Take the helm
                </button>
                <button type="button" onClick={() => engine?.returnToTitle()} className="btn px-3 py-1 text-sm">
                  Exit
                </button>
              </div>
            ) : (
              <div className={`${isTouch ? 'flex' : 'flex sm:hidden'} justify-between items-end px-1 short:-mb-12 pointer-events-none [&_button]:pointer-events-auto`}>
                <div className="flex gap-3">
                  <button type="button" onPointerDown={() => engine?.mobileSlide()} className={`${touchButton} w-[68px] h-[68px] bg-leaf text-[11px]`}>
                    <ArrowDown className="w-5 h-5" /> SLIDE
                  </button>
                  <button type="button" onPointerDown={() => engine?.mobileDash()} className={`${touchButton} w-[68px] h-[68px] text-[11px] ${snap.dashReady >= 1 ? 'bg-amber-500' : 'bg-stone-500'}`}>
                    <Wind className="w-5 h-5" /> BURST
                  </button>
                </div>
                <button type="button" onPointerDown={() => engine?.mobileJump()} className={`${touchButton} w-[84px] h-[84px] ${snap.jumpsLeft === 0 ? 'bg-stone-500' : snap.jumpsLeft < snap.maxJumps ? 'bg-sky-600 ring-4 ring-white/80' : 'bg-sea'} text-base`}>
                  <ArrowUp className="w-6 h-6" />
                  {snap.jumpsLeft > 0 && snap.jumpsLeft < snap.maxJumps ? 'DOUBLE' : 'JUMP'}
                </button>
              </div>
            )}

            {/* collapsible bottom dock */}
            <div className="flex flex-col items-center [&>*]:pointer-events-auto">
              <button
                type="button"
                onClick={(e) => (setDockOpen((v) => !v), e.currentTarget.blur())}
                className="flex items-center gap-1 px-3 rounded-t-lg border-[3px] border-b-0 border-ink bg-parchment-deep text-[10px] font-black uppercase tracking-wider cursor-pointer"
                aria-expanded={dockOpen}
              >
                {dockOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                {dockOpen ? 'Hide' : 'Gauges'}
              </button>
              {dockOpen && (
                <div className="card flex flex-wrap items-center justify-center gap-x-4 gap-y-1 px-4 py-1.5 text-xs font-black tabular-nums max-w-[96vw]">
                  <span className="rounded-lg border-2 border-ink bg-gold px-2 py-0.5 font-display text-sm">
                    {activeGear.badge} · {snap.worldVelocity} km/h
                  </span>
                  <span className="flex items-center gap-1.5" aria-label={`${snap.jumpsLeft} of ${snap.maxJumps} jumps ready`}>
                    JUMP
                    {Array.from({ length: snap.maxJumps }, (_, i) => (
                      <span key={i} className={`w-3 h-3 rounded-full border-2 border-ink ${i < snap.jumpsLeft ? 'bg-sky-400' : 'bg-white'}`} />
                    ))}
                  </span>
                  <span className="flex items-center gap-1.5">
                    BURST
                    <span className="w-24 h-3 rounded-full border-2 border-ink bg-white overflow-hidden">
                      <span className={`block h-full ${snap.dashReady >= 1 ? 'bg-gradient-to-b from-yellow-300 to-orange-400' : 'bg-stone-400'}`} style={{ width: `${Math.round(snap.dashReady * 100)}%` }} />
                    </span>
                    {!isTouch && <span className="key text-[10px]">Shift</span>}
                  </span>
                  {snap.activeFruit && (
                    <span className="rounded-lg border-2 border-ink bg-purple-600 text-white px-2 py-0.5">
                      {snap.activeFruit} {snap.fruitTimeLeft.toFixed(1)}s
                    </span>
                  )}
                  <span className="hidden md:flex items-center gap-1">
                    {save.equippedCrew.map((id) => {
                      const def = CREWMATE_DEFS.find((c) => c.id === id);
                      if (!def) return null;
                      return <span key={id} title={def.name} className="w-4 h-4 rounded-full border-2 border-ink inline-block" style={{ backgroundColor: def.color }} />;
                    })}
                  </span>
                  <span className="hidden lg:inline opacity-60">{viewName} view</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* -------- PAUSE MODAL -------- */}
      {phase === 'paused' && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-deep/60 p-3 text-ink">
          <div className="card w-full max-w-lg short:max-w-2xl max-h-[94vh] overflow-y-auto p-4 sm:p-5 short:p-3 text-center space-y-3.5 short:space-y-2">
            <div>
              <h2 className="text-4xl short:text-2xl font-display tracking-wide">PAUSED</h2>
              <p className="text-xs font-black opacity-60">
                {snap?.sagaName} · Level {snap?.levelId}
              </p>
            </div>
            <ViewPicker view={view} onPick={(v) => engine?.setCameraView(v)} />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Toggle label="Lane assist" hint="Tap hops a lane" on={save.laneAssist} onChange={(on) => engine?.setLaneAssist(on)} icon={<Compass className="w-4 h-4 shrink-0" />} />
              <Toggle label="Music" hint="Sea shanty synth" on={save.music} onChange={(on) => engine?.setMusic(on)} icon={<Music className="w-4 h-4 shrink-0" />} />
              <Toggle label="Sound" hint="M mutes all" on={!save.muted} onChange={() => engine?.toggleMute()} icon={<Volume2 className="w-4 h-4 shrink-0" />} />
            </div>
            <div className="flex items-center justify-center gap-2 text-xs font-black">
              Graphics
              {(['auto', 'high', 'low'] as QualitySetting[]).map((q) => (
                <button
                  key={q}
                  type="button"
                  aria-pressed={save.quality === q}
                  onClick={() => engine?.setQuality(q)}
                  className={`rounded-lg border-2 border-ink px-3 py-0.5 capitalize cursor-pointer ${save.quality === q ? 'bg-gold shadow-[0_2px_0_#2b1d16]' : 'bg-white/70'}`}
                >
                  {q}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2.5">
              <button type="button" onClick={() => engine?.resume()} className="btn btn-gold w-full py-2 text-xl">
                <Play className="w-5 h-5 fill-ink" /> Resume Run
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button type="button" onClick={() => engine?.restartLevel(false)} className="btn py-1.5">
                  <RotateCcw className="w-4 h-4" /> Restart Level
                </button>
                <button type="button" onClick={() => setHubOpen('upgrades')} className="btn btn-sea py-1.5">
                  <Anchor className="w-4 h-4" /> Grand Line Hub
                </button>
              </div>
              <button type="button" onClick={() => engine?.returnToTitle()} className="text-sm font-black underline underline-offset-4 opacity-60 hover:opacity-100 cursor-pointer">
                {snap?.mode === 'nonstop' ? 'Save rewards & return to title' : 'Return to Title'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* -------- VICTORY / GAME OVER MODAL -------- */}
      {(phase === 'victory' || phase === 'gameover') && snap && result && !hubOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-deep/45 p-3 text-ink">
          <div className="relative w-full max-w-md short:max-w-2xl max-h-[96vh] flex flex-col items-center">
            <h2 className={`shout animate-pop relative z-10 -mb-4 text-5xl sm:text-6xl short:!text-4xl text-center ${result.victory ? '' : '!text-[#ff6b5e]'}`}>
              {watching ? (result.victory ? 'BOT CLEARED IT' : 'BOT WENT DOWN') : result.victory ? 'ESCAPED!' : 'KNOCKED OUT!'}
            </h2>
            <div className="card w-full overflow-y-auto px-4 pt-7 pb-4 sm:px-5 short:pt-5 short:pb-2.5 text-center space-y-3 short:space-y-1.5">
              <div className="text-xs font-black uppercase tracking-widest text-sea">
                {result.sagaName} · Level {result.levelId}
              </div>
              {!result.victory && result.reason && <p className="text-sm font-black text-berry">{result.reason}</p>}
              {result.victory && !watching && (
                <div className="flex items-end justify-center gap-2" role="img" aria-label={`${result.starsEarned} of 3 stars`}>
                  {[1, 2, 3].map((st) => (
                    <span key={st} className={st <= result.starsEarned ? 'animate-pop' : ''} style={{ animationDelay: `${st * 0.22}s` }}>
                      <Star className={`${st === 2 ? 'w-16 h-16 short:w-10 short:h-10' : 'w-12 h-12 short:w-8 short:h-8'} stroke-ink ${st <= result.starsEarned ? 'fill-gold' : 'fill-parchment-deep'}`} strokeWidth={1.5} />
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-3 short:grid-cols-6 gap-2 short:gap-1 tabular-nums">
                {[
                  { label: 'Distance', value: `${result.distanceMeters.toLocaleString()} m`, show: true },
                  { label: result.parTime > 0 ? `Time · par ${result.parTime}s` : 'Time', value: `${result.timeSeconds.toFixed(1)}s`, show: true },
                  { label: 'Stylish moves', value: `${result.styleMoves}`, show: !watching },
                  { label: 'Berries', value: `+${result.berriesEarned.toLocaleString()}`, show: !watching },
                  { label: 'Speed', value: `+${result.speedGained.toLocaleString()}`, show: !watching },
                  { label: 'Hits taken', value: `${result.hitsTaken}`, show: !watching },
                ]
                  .filter((tile) => tile.show)
                  .map((tile) => (
                    <div key={tile.label} className="rounded-xl border-2 border-ink bg-white/70 px-1 py-1.5">
                      <div className="text-[10px] font-black uppercase opacity-60 leading-tight">{tile.label}</div>
                      <div className="font-display text-lg leading-tight">{tile.value}</div>
                    </div>
                  ))}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2 short:hidden">
                <ThreatBadge difficulty={snap.difficulty} />
                <span className="text-[11px] font-black opacity-60">First-try clear: {formatOdds(snap.difficulty.clearOdds)}</span>
              </div>

              {result.poneglyphFound && <div className="rounded-lg border-2 border-ink bg-rose-200 px-3 py-1 text-xs font-black">Road Poneglyph shard acquired!</div>}

              <div className="flex flex-col gap-2.5 short:gap-2 pt-0.5 short:[&_.btn]:py-1 short:[&_.btn]:text-sm">
                {watching ? (
                  <button type="button" onClick={() => engine?.startLevel(result.levelId)} className="btn btn-gold w-full py-2 text-xl">
                    Your turn · Lv. {result.levelId}
                  </button>
                ) : result.victory ? (
                  <button type="button" onClick={() => (snap.mode === 'story' ? engine?.startNextLevel() : engine?.restartLevel(false))} className="btn btn-gold w-full py-2 text-xl">
                    <Play className="w-5 h-5 fill-ink" />
                    {snap.mode === 'story' ? `Next Level · Lv. ${Math.min(1000, result.levelId + 1)}` : 'Sail Again'}
                  </button>
                ) : (
                  <>
                    {snap.hasCheckpoint && (
                      <button type="button" onClick={() => engine?.restartLevel(true)} className="btn btn-leaf w-full py-2 text-lg">
                        Respawn at Checkpoint
                      </button>
                    )}
                    <button type="button" onClick={() => engine?.restartLevel(false)} className="btn btn-gold w-full py-2 text-xl">
                      <RotateCcw className="w-5 h-5" /> Try Again
                    </button>
                    {snap.mode === 'story' && (
                      <button type="button" onClick={() => engine?.startWatch(result.levelId)} className="btn w-full py-1 text-sm">
                        <Bot className="w-4 h-4" /> Show me how
                      </button>
                    )}
                  </>
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <button type="button" onClick={() => setHubOpen('upgrades')} className="btn btn-sea py-1.5 text-sm">
                    Upgrades &amp; Crew
                  </button>
                  <button type="button" onClick={() => engine?.returnToTitle()} className="btn py-1.5 text-sm">
                    Title Screen
                  </button>
                </div>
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

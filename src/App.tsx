import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CarFront,
  Check,
  Flag,
  Flame,
  Home,
  Play,
  SkipForward,
  Smartphone,
  Star,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { GarageCrewModal } from './components/GarageCrewModal';
import { RadarMinimap } from './components/RadarMinimap';
import { SmartphoneModal } from './components/SmartphoneModal';
import { KarachiGameEngine } from './game/engine';
import { CHARACTERS, MISSIONS, type HudSnapshot } from './game/types';

function CharacterPortraitSvg({ accent, initials }: { accent: string; initials: string }) {
  return (
    <div
      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#161c26]"
      style={{ borderColor: accent }}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
        <rect width="64" height="64" fill="#171e2a" />
        <path d="M12 64 C14 44, 50 44, 52 64 Z" fill={accent} opacity="0.28" />
        <path d="M16 64 C18 46, 46 46, 48 64 Z" fill="#232a36" />
        <circle cx="32" cy="27" r="13" fill="#9e7456" />
        <path d="M19 25 C19 11, 45 11, 45 25 C41 18, 23 18, 19 25 Z" fill="#111419" />
      </svg>
      <span className="pointer-events-none absolute bottom-0.5 rounded bg-black/75 px-1 font-display text-[9px] font-bold tracking-wider text-white">
        {initials}
      </span>
    </div>
  );
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<KarachiGameEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [phoneOpen, setPhoneOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [missionsOpen, setMissionsOpen] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new KarachiGameEngine(container, (snap) => {
      setHud(snap);
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const char = hud ? CHARACTERS[hud.characterId] : CHARACTERS.bilal;
  const unreadCount = hud ? hud.messages.filter((m) => m.unread).length : 0;
  const introCaption =
    !hud || hud.introProgress < 0.35
      ? 'Rain-soaked Karachi. One midnight run.'
      : hud.introProgress < 0.72
        ? 'Fast streets. Clean drifts. Zero mercy.'
        : 'Welcome to Karachi Streets.';

  const goHome = () => {
    setPhoneOpen(false);
    setGarageOpen(false);
    setMissionsOpen(false);
    engineRef.current?.returnToStartScreen();
  };

  const launchMission = (missionId: string) => {
    setMissionsOpen(false);
    setGarageOpen(false);
    setPhoneOpen(false);
    engineRef.current?.startMission(missionId);
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#070a10] text-[#f4f1ea]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 z-0 h-full w-full" />

      {/* PRE-GAME CINEMATIC INTRO CLIP */}
      {hud?.phase === 'intro_splash' && (
        <div className="fixed inset-0 z-40 flex flex-col justify-between">
          <div className="flex h-16 items-center justify-between bg-black px-5 sm:h-20 sm:px-8">
            <span className="font-mono-num text-[11px] uppercase tracking-[0.22em] text-slate-400">
              Shahrah-e-Faisal · Night Run
            </span>
            <button
              onClick={() => engineRef.current?.skipIntroSplash()}
              className="flex items-center gap-1.5 rounded-lg border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/20"
            >
              <span>Skip</span>
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="pointer-events-none flex flex-col items-center px-6 pb-8 text-center">
            <h1 className="font-display text-4xl font-bold tracking-tight text-white drop-shadow-[0_4px_18px_rgba(0,0,0,0.95)] sm:text-6xl">
              Karachi Streets
            </h1>
            <p className="mt-2 text-sm font-medium text-[#f5b942] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)] sm:text-base">
              {introCaption}
            </p>
          </div>

          <div className="flex h-16 flex-col items-center justify-center gap-2 bg-black px-6 sm:h-20">
            <div className="h-1 w-full max-w-md overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full bg-[#f5b942] transition-[width] duration-100"
                style={{ width: `${Math.max(4, Math.round(hud.introProgress * 100))}%` }}
              />
            </div>
            <p className="font-mono-num text-[10px] uppercase tracking-[0.2em] text-slate-400">
              Loading City · {Math.round(hud.introProgress * 100)}%
            </p>
          </div>
        </div>
      )}

      {/* Subtle cinema edge scrims on clean Start Screen */}
      {hud?.phase === 'title' && (
        <>
          <div className="pointer-events-none fixed inset-x-0 top-0 z-10 h-28 bg-gradient-to-b from-black/75 to-transparent" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-40 bg-gradient-to-t from-black/85 to-transparent" />
        </>
      )}

      {/* TOP-LEFT: Minimal GTA brand mark / objective */}
      {hud && hud.phase !== 'intro_splash' && (
        <div className="pointer-events-none fixed left-4 top-4 z-20 max-w-[300px]">
          {hud.phase === 'title' ? (
            <div>
              <h1 className="font-display text-3xl font-bold leading-none tracking-tight text-white drop-shadow-[0_2px_12px_rgba(0,0,0,0.95)] sm:text-4xl">
                Karachi Streets
              </h1>
              <p className="mt-1 text-xs font-medium text-[#f5b942] drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                {hud.districtName}
              </p>
            </div>
          ) : hud.activeMission ? (
            <div className="rounded-xl border border-white/12 bg-[#080c12]/80 px-3.5 py-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#f5b942]">
                <span className="font-display tracking-wide">{hud.activeMission.title}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-num text-white">{hud.missionTimerSec}s</span>
              </div>
              <p className="mt-0.5 text-[11px] text-slate-300">
                {hud.activeMission.checkpoints[hud.checkpointIndex]?.label ?? 'Destination'}
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num text-white">{hud.distanceToTarget}m</span>
              </p>
            </div>
          ) : null}
        </div>
      )}

      {/* TOP-RIGHT: Clean GTA Cash, Health/Stamina Bars, Wanted Stars & Avatar */}
      {hud && hud.phase !== 'intro_splash' && (
        <div className="fixed right-4 top-4 z-20 flex items-start gap-3">
          <div className="flex flex-col items-end">
            <div className="flex items-center gap-2">
              {hud.wantedLevel > 0 && (
                <div className="flex items-center gap-0.5" aria-label={`Wanted level ${hud.wantedLevel}`}>
                  {[1, 2, 3].map((s) => (
                    <Star
                      key={s}
                      className={`h-3.5 w-3.5 ${
                        s <= hud.wantedLevel
                          ? 'fill-[#f5b942] text-[#f5b942]'
                          : 'fill-transparent text-white/25'
                      }`}
                    />
                  ))}
                </div>
              )}
              <span className="font-display font-mono-num text-2xl font-bold leading-none text-[#f5b942] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                ${hud.cash.toLocaleString()}
              </span>
            </div>

            <div className="mt-1.5 flex w-28 flex-col gap-1">
              <div className="h-2 w-full overflow-hidden rounded-sm bg-black/75 p-[1px]">
                <div
                  className="h-full transition-[width] duration-150"
                  style={{
                    width: `${Math.max(0, (hud.health / hud.maxHealth) * 100)}%`,
                    backgroundColor: hud.health < 35 ? '#ef4444' : '#f4f1ea',
                  }}
                />
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-sm bg-black/75 p-[1px]">
                <div
                  className="h-full bg-[#e14b4b] transition-[width] duration-150"
                  style={{ width: `${hud.stamina}%` }}
                />
              </div>
            </div>
          </div>

          <button
            onClick={() => {
              setPhoneOpen(false);
              setMissionsOpen(false);
              setGarageOpen((v) => !v);
            }}
            className="rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b942]"
            title="Garage & Crew"
          >
            <CharacterPortraitSvg accent={char.accentColor} initials={char.initials} />
          </button>
        </div>
      )}

      {/* LANDMARK PROMPT */}
      {hud?.phase === 'playing' && hud.nearbyLandmark && (
        <div className="fixed left-1/2 top-16 z-20 -translate-x-1/2">
          <button
            onClick={() => {
              if (hud.nearbyLandmark?.type === 'garage') {
                setGarageOpen(true);
              } else {
                engineRef.current?.interactLandmark();
              }
            }}
            className="rounded-xl border border-[#f5b942]/60 bg-[#0b1017]/90 px-4 py-2 text-xs font-semibold text-white shadow-lg transition-colors hover:bg-[#151e2c]"
          >
            E — {hud.nearbyLandmark.name}
          </button>
        </div>
      )}

      {/* BRIEF TOAST */}
      {hud?.statusToast && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-5 z-30 -translate-x-1/2 rounded-lg border border-white/15 bg-[#080c12]/88 px-3.5 py-1.5 text-xs font-medium text-[#f5b942]">
          {hud.statusToast}
        </div>
      )}

      {/* BOTTOM-LEFT: Circular Rotating GTA Minimap Radar */}
      {hud && hud.phase !== 'intro_splash' && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden sm:block">
          <RadarMinimap hud={hud} />
        </div>
      )}

      {/* CLEAN GTA-STYLE START SCREEN BAR (zero clutter — open city view!) */}
      {hud?.phase === 'title' && !garageOpen && !phoneOpen && !missionsOpen && (
        <div className="fixed bottom-7 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2.5">
          <button
            onClick={() => engineRef.current?.startFreeRoam()}
            className="touch-btn flex items-center gap-2 rounded-xl bg-[#f5b942] px-7 py-3 font-display text-sm font-bold tracking-wide text-[#0b0f17] shadow-xl transition-colors hover:bg-[#fbbf24]"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>Play</span>
          </button>
          <button
            onClick={() => setMissionsOpen(true)}
            className="touch-btn flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#080c12]/88 px-4 py-3 text-sm font-semibold text-white shadow-xl transition-colors hover:bg-white/15"
          >
            <Flag className="h-4 w-4 text-[#f5b942]" />
            <span>Missions</span>
          </button>
          <button
            onClick={() => {
              setPhoneOpen(false);
              setMissionsOpen(false);
              setGarageOpen(true);
            }}
            className="touch-btn flex items-center gap-1.5 rounded-xl border border-white/25 bg-[#080c12]/88 px-4 py-3 text-sm font-semibold text-white shadow-xl transition-colors hover:bg-white/15"
          >
            <Wrench className="h-4 w-4 text-[#f5b942]" />
            <span>Garage</span>
          </button>
        </div>
      )}

      {/* OPTIONAL MISSIONS DRAWER (hidden by default so screen stays clean like GTA!) */}
      {hud && missionsOpen && (
        <div
          className="fixed bottom-20 left-1/2 z-40 w-[380px] max-w-[92vw] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/15 bg-[#0c111a]/95 shadow-2xl"
          role="dialog"
          aria-label="Missions"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <p className="font-display text-sm font-bold tracking-wide text-white">Missions</p>
            <button
              onClick={() => setMissionsOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              aria-label="Close missions"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="space-y-2 p-3">
            {MISSIONS.map((m) => {
              const mChar = CHARACTERS[m.characterId];
              const isDone = hud.completedMissions.includes(m.id);
              return (
                <button
                  key={m.id}
                  onClick={() => launchMission(m.id)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2.5 text-left transition-colors hover:border-[#f5b942]/60 hover:bg-white/[0.09]"
                >
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 truncate text-xs font-bold text-white">
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: mChar.accentColor }}
                      />
                      <span className="truncate">{m.title}</span>
                    </p>
                    <p className="mt-0.5 font-mono-num text-[10px] text-slate-400">
                      ${m.rewardCash} · {m.timeLimitSec}s
                    </p>
                  </div>
                  {isDone ? (
                    <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                  ) : (
                    <Play className="h-3.5 w-3.5 shrink-0 text-[#f5b942]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ACTIVE DIALOGUE SUBTITLES */}
      {hud && hud.phase === 'playing' && hud.dialogue && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-20 w-[min(92vw,600px)] -translate-x-1/2 rounded-xl border border-white/10 bg-[#070a10]/86 px-5 py-2.5 text-center text-sm leading-snug text-white shadow-xl">
          <span className="font-semibold text-[#f5b942]">{hud.dialogue.speaker}:</span>{' '}
          {hud.dialogue.text}
        </div>
      )}

      {/* BOTTOM-RIGHT: Speedometer & Minimal GTA Controls Dock */}
      {hud && hud.phase !== 'title' && hud.phase !== 'intro_splash' && (
        <div className="fixed bottom-4 right-4 z-20 flex flex-col items-end gap-2">
          {hud.inVehicle && (
            <div className="pointer-events-none flex items-baseline gap-2 rounded-xl border border-white/12 bg-[#080c12]/80 px-3.5 py-1.5">
              <span className="font-display font-mono-num text-2xl font-bold leading-none text-white">
                {hud.speedKmh}
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                km/h
              </span>
              <span className="ml-1 font-mono-num text-xs font-bold text-[#f5b942]">
                G{hud.gear}
              </span>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-xl border border-white/12 bg-[#080c12]/88 p-1.5">
            <button
              onClick={goHome}
              className="rounded-lg p-1.5 text-slate-200 transition-colors hover:bg-white/10"
              title="Start Screen"
              aria-label="Start Screen"
            >
              <Home className="h-3.5 w-3.5 text-[#f5b942]" />
            </button>
            <button
              onClick={() => engineRef.current?.toggleCameraMode()}
              className="rounded-lg p-1.5 text-slate-200 transition-colors hover:bg-white/10"
              title="Toggle Camera (C)"
              aria-label="Toggle Camera"
            >
              <Camera className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => {
                setPhoneOpen(false);
                setMissionsOpen(false);
                setGarageOpen((v) => !v);
              }}
              className={`rounded-lg p-1.5 transition-colors ${
                garageOpen ? 'bg-[#f5b942] text-[#0c1017]' : 'text-slate-200 hover:bg-white/10'
              }`}
              title="Garage & Crew"
              aria-label="Garage"
            >
              <Wrench className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => engineRef.current?.toggleVehicleExit()}
              className="rounded-lg p-1.5 text-slate-200 transition-colors hover:bg-white/10"
              title="Exit / Enter Vehicle (F)"
              aria-label="Exit or Enter Vehicle"
            >
              <CarFront className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => {
                setGarageOpen(false);
                setMissionsOpen(false);
                setPhoneOpen((v) => !v);
              }}
              className={`relative rounded-lg p-1.5 transition-colors ${
                phoneOpen ? 'bg-[#f5b942] text-[#0c1017]' : 'text-slate-200 hover:bg-white/10'
              }`}
              title="Phone"
              aria-label="Phone"
            >
              <Smartphone className="h-3.5 w-3.5" />
              {unreadCount > 0 && !phoneOpen && (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#f5b942]" />
              )}
            </button>
            <button
              onClick={() => engineRef.current?.toggleMute()}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              title="Mute / Unmute"
              aria-label="Toggle mute"
            >
              {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* MULTI-TOUCH MOBILE CONTROLS (independent flags so steer + gas + nitro work simultaneously) */}
      {hud?.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-3 bottom-16 z-20 flex items-end justify-between sm:hidden">
          <div className="pointer-events-auto flex gap-2">
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ steerLeft: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steerLeft: false })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ steerLeft: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steerLeft: false })}
              className="touch-btn touch-none select-none flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0c111a]/85 text-sm font-bold text-white"
              aria-label="Steer left"
            >
              ◀
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ steerRight: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steerRight: false })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ steerRight: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steerRight: false })}
              className="touch-btn touch-none select-none flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0c111a]/85 text-sm font-bold text-white"
              aria-label="Steer right"
            >
              ▶
            </button>
          </div>
          <div className="pointer-events-auto flex gap-2">
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ boost: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ boost: false })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ boost: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ boost: false })}
              className="touch-btn touch-none select-none flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/25 text-sky-300"
              aria-label="Nitro boost"
            >
              <Flame className="h-5 w-5" />
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ brake: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ brake: false })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ brake: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ brake: false })}
              className="touch-btn touch-none select-none flex h-12 w-12 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/20 text-xs font-bold text-rose-200"
            >
              BRK
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ throttle: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ throttle: false })}
              onPointerCancel={() => engineRef.current?.setTouchInput({ throttle: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ throttle: false })}
              className="touch-btn touch-none select-none flex h-12 w-14 items-center justify-center rounded-xl border border-[#f5b942]/60 bg-[#f5b942]/90 text-xs font-bold text-[#0b0f17]"
            >
              GAS
            </button>
          </div>
        </div>
      )}

      {/* MISSION COMPLETE / FAILED OVERLAY */}
      {hud && (hud.phase === 'mission_complete' || hud.phase === 'mission_failed') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/65 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-[#0c111a] p-6 text-center shadow-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-[#f5b942]">
              {hud.phase === 'mission_complete' ? 'Mission Complete' : 'Mission Failed'}
            </p>
            <h2 className="mt-1 font-display text-2xl font-bold text-white">
              {hud.activeMission?.title ?? 'Run Finished'}
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              {hud.phase === 'mission_complete'
                ? `Earned $${hud.activeMission?.rewardCash ?? 0} and +${hud.activeMission?.rewardPoints ?? 0} pts.`
                : 'Time ran out. Try taking the Bazaar shortcut!'}
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                onClick={() => engineRef.current?.startMission(hud.activeMission?.id)}
                className="rounded-xl bg-[#f5b942] px-4 py-2 font-display text-sm font-bold text-[#0b0f17] hover:bg-[#fbbf24]"
              >
                {hud.phase === 'mission_complete' ? 'Replay' : 'Retry'}
              </button>
              <button
                onClick={() => engineRef.current?.startFreeRoam()}
                className="rounded-xl border border-white/20 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                Free Roam
              </button>
              <button
                onClick={goHome}
                className="flex items-center gap-1 rounded-xl border border-white/20 px-3.5 py-2 text-sm font-medium text-slate-200 hover:bg-white/10"
              >
                <Home className="h-3.5 w-3.5" />
                <span>Home</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* IN-GAME SMARTPHONE */}
      {hud && phoneOpen && (
        <SmartphoneModal
          hud={hud}
          onClose={() => setPhoneOpen(false)}
          onStartMission={(id) => launchMission(id)}
          onFreeRoam={() => engineRef.current?.startFreeRoam()}
          onSummonRide={() => engineRef.current?.summonRide()}
          onRepairCar={() => engineRef.current?.repairVehicle()}
          onSetRadio={(s) => engineRef.current?.setRadioStation(s)}
          onSetWeather={(w) => engineRef.current?.setWeather(w)}
          onToggleAutoTime={(enabled) => engineRef.current?.setAutoTimeSync(enabled)}
          onToggleVoice={() => engineRef.current?.toggleVoice()}
          onToggleMute={() => engineRef.current?.toggleMute()}
          onMarkRead={() => engineRef.current?.markMessagesRead()}
        />
      )}

      {/* GARAGE & CREW WHEEL */}
      {hud && garageOpen && (
        <GarageCrewModal
          hud={hud}
          onClose={() => setGarageOpen(false)}
          onSwitchCharacter={(id) => engineRef.current?.switchCharacter(id)}
          onSetOutfit={(id, idx) => engineRef.current?.setOutfit(id, idx)}
          onSelectVehicle={(vid) => engineRef.current?.selectOrBuyVehicle(vid)}
          onSetPaint={(hex) => engineRef.current?.setPaint(hex)}
          onSetUnderglow={(hex) => engineRef.current?.setUnderglow(hex)}
          onUpgrade={(stat) => engineRef.current?.upgradeStat(stat)}
          onLoadGlbCar={(file) => engineRef.current?.loadCustomCarGlb(file)}
          onLoadGlbChar={(file) => engineRef.current?.loadCustomCharGlb(file)}
          onActivateAsset={(id) => engineRef.current?.activateSavedAsset(id)}
          onDeleteAsset={(id) => engineRef.current?.deleteSavedAsset(id)}
          onRotateGlbCar={() => engineRef.current?.rotateCustomCar()}
          onScaleGlbCar={(s) => engineRef.current?.setCustomCarScale(s)}
          onClearGlbCar={() => engineRef.current?.clearCustomCar()}
          onRotateGlbChar={() => engineRef.current?.rotateCustomChar()}
          onScaleGlbChar={(s) => engineRef.current?.setCustomCharScale(s)}
          onClearGlbChar={() => engineRef.current?.clearCustomChar()}
        />
      )}
    </div>
  );
}

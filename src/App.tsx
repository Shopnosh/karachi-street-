import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CarFront,
  Flame,
  Smartphone,
  Star,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { GarageCrewModal } from './components/GarageCrewModal';
import { RadarMinimap } from './components/RadarMinimap';
import { SmartphoneModal } from './components/SmartphoneModal';
import { KarachiGameEngine } from './game/engine';
import { CHARACTERS, type HudSnapshot } from './game/types';

function CharacterPortraitSvg({ accent, initials }: { accent: string; initials: string }) {
  return (
    <div
      className="relative flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#161c26]"
      style={{ borderColor: accent }}
    >
      <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
        <rect width="64" height="64" fill="#171e2a" />
        {/* Stylized shoulders */}
        <path d="M12 64 C14 44, 50 44, 52 64 Z" fill={accent} opacity="0.28" />
        <path d="M16 64 C18 46, 46 46, 48 64 Z" fill="#232a36" />
        {/* Head */}
        <circle cx="32" cy="27" r="13" fill="#9e7456" />
        {/* Hair */}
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

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#070a10] text-[#f4f1ea]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div ref={mountRef} className="absolute inset-0 z-0 h-full w-full" />

      {/* Subtle top-bottom edge scrims during title screen so center street stays crystal clear */}
      {hud?.phase === 'title' && (
        <>
          <div className="pointer-events-none fixed inset-x-0 top-0 z-10 h-36 bg-gradient-to-b from-black/75 to-transparent" />
          <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 h-52 bg-gradient-to-t from-black/88 via-black/45 to-transparent" />
        </>
      )}

      {/* TOP-LEFT: Active mission objective or clean brand mark */}
      {hud && (
        <div className="pointer-events-none fixed left-4 top-4 z-20 max-w-[320px]">
          {hud.phase === 'title' ? (
            <div>
              <h1 className="font-display text-3xl font-bold leading-none tracking-tight text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
                Karachi Streets
              </h1>
              <p className="mt-1 text-xs font-medium text-[#f5b942] drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                Shahrah-e-Faisal · Open-World Action & Drift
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
                {hud.activeMission.checkpoints[hud.checkpointIndex]?.label ?? 'Final Destination'}
                <span aria-hidden="true"> · </span>
                <span className="font-mono-num text-white">{hud.distanceToTarget}m</span>
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-white/12 bg-[#080c12]/80 px-3.5 py-2">
              <p className="font-display text-xs font-bold tracking-wide text-white">Free Roam</p>
              <p className="text-[11px] text-slate-300">{hud.clockText} · Karachi</p>
            </div>
          )}
        </div>
      )}

      {/* TOP-RIGHT: GTA-style Cash, Health/Stamina Bars, Wanted Stars & Character Portrait */}
      {hud && (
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

            {/* Health & Stamina bars */}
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

            <p className="mt-1 font-mono-num text-[10px] text-slate-300/90 drop-shadow">
              {hud.rewardPoints} pts · {hud.ecoPoints} eco
            </p>
          </div>

          <button
            onClick={() => {
              setPhoneOpen(false);
              setGarageOpen((v) => !v);
            }}
            className="focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b942] rounded-full"
            title="Switch character or open garage"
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
            Press E — {hud.nearbyLandmark.name}
          </button>
        </div>
      )}

      {/* STATUS TOAST */}
      {hud?.statusToast && hud.phase === 'playing' && (
        <div className="pointer-events-none fixed left-1/2 top-5 z-20 -translate-x-1/2 rounded-lg border border-white/15 bg-[#080c12]/88 px-3.5 py-1.5 text-xs font-medium text-[#f5b942]">
          {hud.statusToast}
        </div>
      )}

      {/* BOTTOM-LEFT: Circular Rotating GTA Minimap Radar */}
      {hud && hud.phase !== 'title' && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden sm:block">
          <RadarMinimap hud={hud} />
        </div>
      )}
      {hud && hud.phase === 'title' && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-20 hidden sm:block">
          <RadarMinimap hud={hud} />
        </div>
      )}

      {/* TITLE SCREEN CTA BAR (compact bottom center, zero viewport occlusion!) */}
      {hud?.phase === 'title' && (
        <div className="fixed bottom-6 left-1/2 z-30 flex w-[min(92vw,580px)] -translate-x-1/2 flex-col items-center gap-3 text-center">
          <div className="rounded-xl border border-white/12 bg-[#080c12]/82 px-5 py-2.5 text-sm leading-snug text-white">
            <span className="font-semibold text-[#f5b942]">Raza:</span>{' '}
            &ldquo;Yaar Bilal, speed thodi barha! 12 baje se pehle Port Road pohanchna hai.&rdquo;
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              onClick={() => engineRef.current?.startMission('port_road_run')}
              className="touch-btn rounded-xl bg-[#f5b942] px-6 py-2.5 font-display text-sm font-bold tracking-wide text-[#0b0f17] shadow-lg transition-colors hover:bg-[#fbbf24]"
            >
              Play Chase Mission
            </button>
            <button
              onClick={() => engineRef.current?.startFreeRoam()}
              className="touch-btn rounded-xl border border-white/25 bg-[#0c111a]/88 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/15"
            >
              Free Roam
            </button>
          </div>
          <p className="text-[11px] text-slate-300/90">
            WASD / Arrows Drive · Shift Nitro · Space Drift · C Camera · F Exit Car
          </p>
        </div>
      )}

      {/* ACTIVE DIALOGUE SUBTITLES (exact screenshot placement & tone) */}
      {hud && hud.phase !== 'title' && hud.dialogue && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 z-20 w-[min(92vw,600px)] -translate-x-1/2 rounded-xl border border-white/10 bg-[#070a10]/86 px-5 py-2.5 text-center text-sm leading-snug text-white shadow-xl">
          <span className="font-semibold text-[#f5b942]">{hud.dialogue.speaker}:</span>{' '}
          {hud.dialogue.text}
        </div>
      )}

      {/* BOTTOM-RIGHT: Speedometer & Compact Controls Dock */}
      {hud && hud.phase !== 'title' && (
        <div className="fixed bottom-4 right-4 z-20 flex flex-col items-end gap-2">
          {hud.inVehicle && (
            <div className="pointer-events-none flex items-baseline gap-2 rounded-xl border border-white/12 bg-[#080c12]/82 px-3.5 py-1.5">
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

          <div className="flex items-center gap-1.5 rounded-xl border border-white/12 bg-[#080c12]/88 p-1.5">
            <button
              onClick={() => engineRef.current?.toggleCameraMode()}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
              title="Toggle Camera (C)"
            >
              <Camera className="h-3.5 w-3.5" />
              <span className="hidden sm:inline capitalize">{hud.cameraMode}</span>
            </button>
            <button
              onClick={() => {
                setPhoneOpen(false);
                setGarageOpen((v) => !v);
              }}
              className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                garageOpen ? 'bg-[#f5b942] text-[#0c1017]' : 'text-slate-200 hover:bg-white/10'
              }`}
              title="Garage & Character Wheel"
            >
              <Wrench className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Garage</span>
            </button>
            <button
              onClick={() => engineRef.current?.toggleVehicleExit()}
              className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
              title="Exit / Enter Vehicle (F)"
            >
              <CarFront className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{hud.inVehicle ? 'Exit' : 'Drive'}</span>
            </button>
            <button
              onClick={() => {
                setGarageOpen(false);
                setPhoneOpen((v) => !v);
              }}
              className={`relative flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                phoneOpen ? 'bg-[#f5b942] text-[#0c1017]' : 'text-slate-200 hover:bg-white/10'
              }`}
              title="Smartphone"
            >
              <Smartphone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Phone</span>
              {unreadCount > 0 && !phoneOpen && (
                <span className="ml-0.5 rounded bg-[#f5b942] px-1 font-mono-num text-[9px] font-bold text-[#0c1017]">
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              onClick={() => engineRef.current?.toggleMute()}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
              title="Mute / Unmute Audio"
              aria-label="Toggle mute"
            >
              {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* MOBILE / TOUCH CONTROLS (shown on small screens during active play) */}
      {hud?.phase === 'playing' && (
        <div className="pointer-events-none fixed inset-x-3 bottom-16 z-20 flex items-end justify-between sm:hidden">
          <div className="pointer-events-auto flex gap-2">
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ steer: -1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
              className="touch-btn flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0c111a]/85 text-sm font-bold text-white"
            >
              ◀
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ steer: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ steer: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ steer: 0 })}
              className="touch-btn flex h-12 w-12 items-center justify-center rounded-xl border border-white/20 bg-[#0c111a]/85 text-sm font-bold text-white"
            >
              ▶
            </button>
          </div>
          <div className="pointer-events-auto flex gap-2">
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ boost: true, throttle: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ boost: false, throttle: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ boost: false, throttle: 0 })}
              className="touch-btn flex h-12 w-12 items-center justify-center rounded-xl border border-sky-400/50 bg-sky-500/25 text-sky-300"
              aria-label="Nitro boost"
            >
              <Flame className="h-5 w-5" />
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ brake: true })}
              onPointerUp={() => engineRef.current?.setTouchInput({ brake: false })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ brake: false })}
              className="touch-btn flex h-12 w-12 items-center justify-center rounded-xl border border-rose-400/40 bg-rose-500/20 text-xs font-bold text-rose-200"
            >
              BRK
            </button>
            <button
              onPointerDown={() => engineRef.current?.setTouchInput({ throttle: 1 })}
              onPointerUp={() => engineRef.current?.setTouchInput({ throttle: 0 })}
              onPointerLeave={() => engineRef.current?.setTouchInput({ throttle: 0 })}
              className="touch-btn flex h-12 w-14 items-center justify-center rounded-xl border border-[#f5b942]/60 bg-[#f5b942]/90 text-xs font-bold text-[#0b0f17]"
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
                ? `Earned $${hud.activeMission?.rewardCash ?? 0} and +${hud.activeMission?.rewardPoints ?? 0} reward points.`
                : 'The cartel locked down Port Road before you arrived. Try the Bazaar shortcut!'}
            </p>
            <div className="mt-5 flex justify-center gap-2.5">
              <button
                onClick={() => engineRef.current?.startMission(hud.activeMission?.id)}
                className="rounded-xl bg-[#f5b942] px-5 py-2 font-display text-sm font-bold text-[#0b0f17] hover:bg-[#fbbf24]"
              >
                {hud.phase === 'mission_complete' ? 'Replay Run' : 'Retry Mission'}
              </button>
              <button
                onClick={() => engineRef.current?.startFreeRoam()}
                className="rounded-xl border border-white/20 px-4 py-2 text-sm font-medium text-white hover:bg-white/10"
              >
                Free Roam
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
          onStartMission={(id) => engineRef.current?.startMission(id)}
          onFreeRoam={() => engineRef.current?.startFreeRoam()}
          onSummonRide={() => engineRef.current?.summonRide()}
          onSetRadio={(s) => engineRef.current?.setRadioStation(s)}
          onSetWeather={(w) => engineRef.current?.setWeather(w)}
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
        />
      )}
    </div>
  );
}

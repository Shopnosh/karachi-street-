import { useState } from 'react';
import {
  Award,
  Car,
  Check,
  Clock,
  CloudRain,
  MapPin,
  MessageSquare,
  Moon,
  Radio,
  Shield,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  ACHIEVEMENTS,
  CHARACTERS,
  MISSIONS,
  VEHICLES,
  type HudSnapshot,
  type RadioStationId,
  type WeatherMode,
} from '../game/types';

interface SmartphoneModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onStartMission: (id: string) => void;
  onFreeRoam: () => void;
  onSummonRide: () => void;
  onRepairCar: () => void;
  onSetRadio: (station: RadioStationId) => void;
  onSetWeather: (weather: WeatherMode) => void;
  onToggleAutoTime: (enabled: boolean) => void;
  onToggleVoice: () => void;
  onToggleMute: () => void;
  onMarkRead: () => void;
}

type PhoneTab = 'messages' | 'missions' | 'bank' | 'radio';

export function SmartphoneModal({
  hud,
  onClose,
  onStartMission,
  onFreeRoam,
  onSummonRide,
  onRepairCar,
  onSetRadio,
  onSetWeather,
  onToggleAutoTime,
  onToggleVoice,
  onToggleMute,
  onMarkRead,
}: SmartphoneModalProps) {
  const [tab, setTab] = useState<PhoneTab>('missions');

  const handleTab = (t: PhoneTab) => {
    setTab(t);
    if (t === 'messages') onMarkRead();
  };

  return (
    <div
      className="fixed bottom-20 right-4 z-40 w-[308px] max-w-[92vw] overflow-hidden rounded-2xl border border-white/15 bg-[#0c111a]/95 text-[#f4f1ea] shadow-2xl"
      role="dialog"
      aria-label="In-game smartphone"
    >
      {/* Phone header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <p className="font-display text-sm font-bold tracking-wide text-[#f5b942]">Karachi OS</p>
          <p className="font-mono-num text-[11px] text-slate-400">{hud.districtName} · {hud.clockText}</p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-white/10 hover:text-white"
          aria-label="Close phone"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab strip */}
      <div className="grid grid-cols-4 border-b border-white/10 bg-[#080c12]">
        {[
          { id: 'missions' as PhoneTab, icon: MapPin, label: 'Jobs' },
          { id: 'messages' as PhoneTab, icon: MessageSquare, label: 'Msgs' },
          { id: 'bank' as PhoneTab, icon: Wallet, label: 'Bank' },
          { id: 'radio' as PhoneTab, icon: Radio, label: 'FM' },
        ].map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => handleTab(id)}
            className={`flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors ${
              tab === id
                ? 'bg-white/10 text-[#f5b942]'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Body */}
      <div className="slim-scroll max-h-[340px] overflow-y-auto p-3.5">
        {tab === 'missions' && (
          <div className="space-y-2.5">
            {MISSIONS.map((m) => {
              const char = CHARACTERS[m.characterId];
              const done = hud.completedMissions.includes(m.id);
              const active = hud.activeMission?.id === m.id && hud.phase === 'playing';
              return (
                <div
                  key={m.id}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-white">{m.title}</p>
                      <p className="text-[11px] text-slate-400">
                        {char.name} · ${m.rewardCash} · {done ? 'Completed' : `${m.timeLimitSec}s`}
                      </p>
                    </div>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">{m.subtitle}</p>
                  <button
                    onClick={() => {
                      onStartMission(m.id);
                      onClose();
                    }}
                    className={`mt-2.5 w-full rounded-lg py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? 'bg-white/15 text-white hover:bg-white/20'
                        : 'bg-[#f5b942] text-[#0c1017] hover:bg-[#fbbf24]'
                    }`}
                  >
                    {active ? 'Restart Mission' : 'Launch Mission'}
                  </button>
                </div>
              );
            })}

            <button
              onClick={() => {
                onFreeRoam();
                onClose();
              }}
              className="w-full rounded-lg border border-white/15 py-2 text-xs font-medium text-slate-200 transition-colors hover:bg-white/10"
            >
              Switch to Free Roam
            </button>
          </div>
        )}

        {tab === 'messages' && (
          <div className="space-y-2.5">
            {hud.messages.map((msg) => (
              <div key={msg.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#f5b942]">{msg.from}</span>
                  <span className="font-mono-num text-[10px] text-slate-500">{msg.time}</span>
                </div>
                <p className="text-[10px] text-slate-400">{msg.role}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{msg.text}</p>
              </div>
            ))}
          </div>
        )}

        {tab === 'bank' && (
          <div className="space-y-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3.5">
              <p className="text-[11px] text-slate-400">Street Wallet</p>
              <p className="font-display font-mono-num text-2xl font-bold text-[#f5b942]">
                ${hud.cash.toLocaleString()}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-2.5 text-xs">
                <div>
                  <p className="text-[10px] text-slate-400">Brand Rewards</p>
                  <p className="font-mono-num font-semibold text-white">{hud.rewardPoints} pts</p>
                </div>
                <div>
                  <p className="text-[10px] text-slate-400">Eco EV Score</p>
                  <p className="font-mono-num font-semibold text-emerald-400">{hud.ecoPoints} pts</p>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-sky-400" />
                  <p className="text-xs font-semibold text-white">Level {hud.playerLevel} · {hud.policeRank}</p>
                </div>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {hud.xp}/{hud.xpNext} XP
                </span>
              </div>
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-200"
                  style={{ width: `${Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpNext)) * 100))}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-white">Vehicle Integrity</p>
                <span
                  className={`font-mono-num text-xs font-bold ${
                    hud.vehicleHealth >= 65
                      ? 'text-emerald-400'
                      : hud.vehicleHealth >= 35
                        ? 'text-amber-400'
                        : 'text-rose-400'
                  }`}
                >
                  {hud.vehicleHealth}%
                </span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className={`h-full transition-[width] duration-200 ${
                    hud.vehicleHealth >= 65
                      ? 'bg-emerald-400'
                      : hud.vehicleHealth >= 35
                        ? 'bg-amber-400'
                        : 'bg-rose-400'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, hud.vehicleHealth))}%` }}
                />
              </div>
              <button
                onClick={() => onRepairCar()}
                disabled={hud.vehicleHealth >= 99}
                className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#f5b942] py-1.5 text-xs font-semibold text-[#0b0f17] transition-colors hover:bg-[#fbbf24] disabled:cursor-not-allowed disabled:bg-white/10 disabled:text-slate-400"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>{hud.vehicleHealth >= 99 ? 'Vehicle Mint Condition' : 'Repair Car ($150)'}</span>
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <p className="text-xs font-semibold text-white">Ride Hailing</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                Active: {VEHICLES[hud.vehicleId].name}
              </p>
              <button
                onClick={() => {
                  onSummonRide();
                  onClose();
                }}
                className="mt-2.5 flex w-full items-center justify-center gap-2 rounded-lg bg-sky-500/90 py-2 text-xs font-semibold text-[#08101a] transition-colors hover:bg-sky-400"
              >
                <Car className="h-3.5 w-3.5" />
                <span>Summon Ride Here</span>
              </button>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <Award className="h-3.5 w-3.5 text-[#f5b942]" />
                  <p className="text-xs font-semibold text-white">Achievements</p>
                </div>
                <span className="font-mono-num text-[10px] text-[#f5b942]">
                  {hud.achievements.length}/{ACHIEVEMENTS.length}
                </span>
              </div>
              <div className="space-y-1.5">
                {ACHIEVEMENTS.map((ach) => {
                  const unlocked = hud.achievements.includes(ach.id);
                  return (
                    <div
                      key={ach.id}
                      className={`flex items-start gap-2 rounded-lg border px-2 py-1.5 ${
                        unlocked
                          ? 'border-emerald-400/35 bg-emerald-400/10'
                          : 'border-white/5 bg-black/20 opacity-65'
                      }`}
                    >
                      <Check
                        className={`mt-0.5 h-3 w-3 shrink-0 ${
                          unlocked ? 'text-emerald-400' : 'text-slate-600'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-white">{ach.title}</p>
                        <p className="truncate text-[10px] text-slate-400">{ach.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {tab === 'radio' && (
          <div className="space-y-3.5">
            <div>
              <p className="mb-2 text-[11px] font-medium text-slate-400">Desi FM Radio</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'desi_fm' as RadioStationId, label: 'Desi Beat FM' },
                  { id: 'night_drive' as RadioStationId, label: 'Night Drive' },
                  { id: 'karachi_news' as RadioStationId, label: 'Traffic News' },
                  { id: 'off' as RadioStationId, label: 'Radio Off' },
                ].map((s) => (
                  <button
                    key={s.id}
                    onClick={() => onSetRadio(s.id)}
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium transition-colors ${
                      hud.radio === s.id
                        ? 'border-[#f5b942] bg-[#f5b942]/15 text-[#f5b942]'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <p className="text-[11px] font-medium text-slate-400">Weather & 24h Time</p>
                <button
                  onClick={() => onToggleAutoTime(!hud.autoTimeSync)}
                  className={`flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                    hud.autoTimeSync
                      ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                      : 'border-white/15 bg-white/[0.04] text-slate-400 hover:text-white'
                  }`}
                >
                  <Clock className="h-3 w-3" />
                  <span>Live 24h: {hud.autoTimeSync ? 'ON' : 'OFF'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: 'morning' as WeatherMode, label: 'Morning', icon: Sun },
                  { id: 'afternoon' as WeatherMode, label: 'Afternoon', icon: Sun },
                  { id: 'dusk' as WeatherMode, label: 'Evening', icon: Sunset },
                  { id: 'night_rain' as WeatherMode, label: 'Night', icon: Moon },
                  { id: 'monsoon' as WeatherMode, label: 'Monsoon', icon: CloudRain },
                ].map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => onSetWeather(id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                      hud.weather === id && !hud.autoTimeSync
                        ? 'border-sky-400 bg-sky-400/15 text-sky-300'
                        : hud.weather === id
                          ? 'border-[#f5b942]/60 bg-[#f5b942]/12 text-[#f5b942]'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 border-t border-white/10 pt-3">
              <button
                onClick={onToggleVoice}
                className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                  hud.voiceEnabled
                    ? 'border-emerald-400/60 bg-emerald-400/10 text-emerald-300'
                    : 'border-white/10 text-slate-400'
                }`}
              >
                Voice: {hud.voiceEnabled ? 'On' : 'Off'}
              </button>
              <button
                onClick={onToggleMute}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                {hud.muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                <span>{hud.muted ? 'Muted' : 'Sound On'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

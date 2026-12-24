import { useState } from 'react';
import { Car, Users, Wrench, X } from 'lucide-react';
import {
  CHARACTERS,
  PAINT_SWATCHES,
  UNDERGLOW_SWATCHES,
  VEHICLES,
  type CharacterId,
  type HudSnapshot,
  type VehicleId,
} from '../game/types';

interface GarageCrewModalProps {
  hud: HudSnapshot;
  onClose: () => void;
  onSwitchCharacter: (id: CharacterId) => void;
  onSetOutfit: (id: CharacterId, idx: number) => void;
  onSelectVehicle: (id: VehicleId) => void;
  onSetPaint: (hex: string) => void;
  onSetUnderglow: (hex: string) => void;
  onUpgrade: (stat: 'engineLevel' | 'turboLevel' | 'tireLevel') => void;
}

type ModalTab = 'crew' | 'vehicles' | 'tuning';

export function GarageCrewModal({
  hud,
  onClose,
  onSwitchCharacter,
  onSetOutfit,
  onSelectVehicle,
  onSetPaint,
  onSetUnderglow,
  onUpgrade,
}: GarageCrewModalProps) {
  const [tab, setTab] = useState<ModalTab>('tuning');
  const charList: CharacterId[] = ['bilal', 'kabir', 'raza', 'sara'];
  const vehicleList: VehicleId[] = ['gtr', 'ev_gt', 'bike', 'rickshaw'];

  return (
    <div
      className="fixed bottom-20 left-1/2 z-40 w-[440px] max-w-[94vw] -translate-x-1/2 overflow-hidden rounded-2xl border border-white/15 bg-[#0c111a]/95 text-[#f4f1ea] shadow-2xl"
      role="dialog"
      aria-label="Garage and Crew Customization"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <p className="font-display text-sm font-bold tracking-wide text-white">
            Ustaad Garage & Crew
          </p>
          <p className="font-mono-num text-[11px] text-[#f5b942]">
            Balance: ${hud.cash.toLocaleString()} · Eco: {hud.ecoPoints} pts
          </p>
        </div>
        <button
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          aria-label="Close garage"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-white/10 bg-[#080c12]">
        {[
          { id: 'tuning' as ModalTab, icon: Wrench, label: 'Tuning & Paint' },
          { id: 'vehicles' as ModalTab, icon: Car, label: 'Vehicles' },
          { id: 'crew' as ModalTab, icon: Users, label: 'Character Wheel' },
        ].map(({ id, icon: Icon, label }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`flex items-center justify-center gap-1.5 py-2.5 text-xs font-medium transition-colors ${
              tab === id ? 'bg-white/10 text-[#f5b942]' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      <div className="slim-scroll max-h-[320px] overflow-y-auto p-4">
        {tab === 'tuning' && (
          <div className="space-y-4">
            <div>
              <p className="mb-2 text-xs font-medium text-slate-300">Body Paint</p>
              <div className="flex flex-wrap gap-2">
                {PAINT_SWATCHES.map((s) => (
                  <button
                    key={s.hex}
                    onClick={() => onSetPaint(s.hex)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                      hud.garage.paintHex.toLowerCase() === s.hex.toLowerCase()
                        ? 'border-[#f5b942] bg-white/10 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/25"
                      style={{ backgroundColor: s.hex }}
                    />
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-slate-300">Street Underglow</p>
              <div className="flex flex-wrap gap-2">
                {UNDERGLOW_SWATCHES.map((s) => (
                  <button
                    key={s.hex}
                    onClick={() => onSetUnderglow(s.hex)}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] transition-colors ${
                      hud.garage.underglowHex.toLowerCase() === s.hex.toLowerCase()
                        ? 'border-sky-400 bg-white/10 text-white'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className="h-3 w-3 rounded-full border border-white/25"
                      style={{ backgroundColor: s.hex }}
                    />
                    <span>{s.name}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 border-t border-white/10 pt-3">
              {[
                { key: 'engineLevel' as const, label: 'Engine Block', level: hud.garage.engineLevel },
                { key: 'turboLevel' as const, label: 'Twin Turbo / Boost', level: hud.garage.turboLevel },
                { key: 'tireLevel' as const, label: 'Wet-Grip Tires', level: hud.garage.tireLevel },
              ].map((u) => {
                const maxed = u.level >= 3;
                const cost = u.level * 350;
                return (
                  <div
                    key={u.key}
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2"
                  >
                    <div>
                      <p className="text-xs font-semibold text-white">{u.label}</p>
                      <p className="font-mono-num text-[11px] text-slate-400">Level {u.level} / 3</p>
                    </div>
                    <button
                      disabled={maxed}
                      onClick={() => onUpgrade(u.key)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                        maxed
                          ? 'bg-white/10 text-slate-500'
                          : 'bg-[#f5b942] text-[#0c1017] hover:bg-[#fbbf24]'
                      }`}
                    >
                      {maxed ? 'Maxed' : `Upgrade $${cost}`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'vehicles' && (
          <div className="space-y-2.5">
            {vehicleList.map((vid) => {
              const spec = VEHICLES[vid];
              const unlocked = hud.garage.unlockedVehicles.includes(vid);
              const selected = hud.garage.selectedVehicle === vid;
              return (
                <div
                  key={vid}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.04] p-3"
                >
                  <div>
                    <p className="font-display text-sm font-bold text-white">
                      {spec.name}
                      {spec.isEV ? ' (EV)' : ''}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {spec.category} · Top {Math.round(spec.maxSpeed * 3.6)} km/h
                    </p>
                  </div>
                  <button
                    onClick={() => onSelectVehicle(vid)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      selected
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : unlocked
                          ? 'bg-white/15 text-white hover:bg-white/25'
                          : 'bg-[#f5b942] text-[#0c1017] hover:bg-[#fbbf24]'
                    }`}
                  >
                    {selected ? 'Active' : unlocked ? 'Drive' : `Buy $${spec.unlockCost}`}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'crew' && (
          <div className="space-y-2.5">
            {charList.map((cid) => {
              const c = CHARACTERS[cid];
              const active = hud.characterId === cid;
              const outfitIdx = hud.garage.outfitIndex[cid] ?? 0;
              return (
                <div
                  key={cid}
                  className="rounded-xl border border-white/10 bg-white/[0.04] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold text-[#0b0f17]"
                        style={{ backgroundColor: c.accentColor }}
                      >
                        {c.initials}
                      </div>
                      <div>
                        <p className="font-display text-sm font-bold text-white">{c.name}</p>
                        <p className="text-[11px] text-slate-400">{c.role}</p>
                      </div>
                    </div>
                    <button
                      onClick={() => onSwitchCharacter(cid)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        active
                          ? 'bg-white/15 text-[#f5b942]'
                          : 'bg-white/10 text-white hover:bg-white/20'
                      }`}
                    >
                      {active ? 'Selected' : 'Switch'}
                    </button>
                  </div>

                  {/* Outfit swatches */}
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {c.outfitColors.map((o, i) => (
                      <button
                        key={o.name}
                        onClick={() => onSetOutfit(cid, i)}
                        className={`rounded-md border px-2 py-1 text-[10px] ${
                          outfitIdx === i
                            ? 'border-[#f5b942] bg-white/10 text-white'
                            : 'border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {o.name}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

import { useRef, useState } from 'react';
import { Car, RotateCw, Trash2, Upload, Users, Wrench, X } from 'lucide-react';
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
  onLoadGlbCar: (file: File) => void;
  onLoadGlbChar: (file: File) => void;
  onActivateAsset: (id: string) => void;
  onDeleteAsset: (id: string) => void;
  onRotateGlbCar: () => void;
  onScaleGlbCar: (scale: number) => void;
  onClearGlbCar: () => void;
  onRotateGlbChar: () => void;
  onScaleGlbChar: (scale: number) => void;
  onClearGlbChar: () => void;
}

type ModalTab = 'crew' | 'vehicles' | 'tuning';

function formatBytesMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function GarageCrewModal({
  hud,
  onClose,
  onSwitchCharacter,
  onSetOutfit,
  onSelectVehicle,
  onSetPaint,
  onSetUnderglow,
  onUpgrade,
  onLoadGlbCar,
  onLoadGlbChar,
  onActivateAsset,
  onDeleteAsset,
  onRotateGlbCar,
  onScaleGlbCar,
  onClearGlbCar,
  onRotateGlbChar,
  onScaleGlbChar,
  onClearGlbChar,
}: GarageCrewModalProps) {
  const [tab, setTab] = useState<ModalTab>('vehicles');
  const carFileRef = useRef<HTMLInputElement | null>(null);
  const charFileRef = useRef<HTMLInputElement | null>(null);
  const charList: CharacterId[] = ['bilal', 'kabir', 'raza', 'sara'];
  const vehicleList: VehicleId[] = ['gtr', 'ev_gt', 'bike', 'rickshaw'];
  const savedCars = hud.savedAssets.filter((a) => a.category === 'car');
  const savedChars = hud.savedAssets.filter((a) => a.category === 'character');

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

      {/* Active in Game summary */}
      <div className="grid grid-cols-2 gap-2 border-b border-white/10 bg-[#0a0f18] px-4 py-2 text-[11px]">
        <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Active Car
          </p>
          <p className="truncate font-semibold text-[#f5b942]">
            {hud.customModelName ?? VEHICLES[hud.vehicleId].name}
          </p>
        </div>
        <div className="min-w-0 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-400">
            Active Character {hud.activeCustomCharId ? '(F: On Foot)' : ''}
          </p>
          <p className="truncate font-semibold text-sky-300">
            {hud.customCharName ?? CHARACTERS[hud.characterId].name}
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 border-b border-white/10 bg-[#080c12]">
        {[
          { id: 'vehicles' as ModalTab, icon: Car, label: 'Vehicles / .GLB' },
          { id: 'tuning' as ModalTab, icon: Wrench, label: 'Tuning & Paint' },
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

      <div className="slim-scroll max-h-[340px] overflow-y-auto p-4">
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
            {/* Persistent Multi-.GLB Car Library */}
            <div className="rounded-xl border border-[#f5b942]/45 bg-[#f5b942]/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold text-[#f5b942]">
                    My .GLB Vehicles ({savedCars.length})
                  </p>
                  <p className="text-[11px] text-slate-300">
                    GitHub models auto-apply to you &amp; road traffic
                  </p>
                </div>
                <input
                  ref={carFileRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onLoadGlbCar(f);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => carFileRef.current?.click()}
                  title="Optional: test a local .glb file from your PC"
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Test PC</span>
                </button>
              </div>

              {savedCars.length > 0 && (
                <div className="mt-2.5 space-y-1.5 border-t border-white/15 pt-2.5">
                  {savedCars.map((car) => {
                    const isActive = hud.activeCustomCarId === car.id;
                    const isHeavy = car.triCount > 45000;
                    return (
                      <div
                        key={car.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                          isActive
                            ? 'border-[#f5b942] bg-[#0c111a]/80'
                            : 'border-white/10 bg-[#0c111a]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{car.name}</p>
                          <p className="font-mono-num text-[10px] text-slate-400">
                            {formatBytesMb(car.sizeBytes)} · {car.triCount.toLocaleString()} tris
                            {isHeavy ? ' · Heavy' : ''}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            onClick={() => onActivateAsset(car.id)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                              isActive
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/15 text-white hover:bg-white/25'
                            }`}
                          >
                            {isActive ? 'In Game' : 'Drive'}
                          </button>
                          <button
                            onClick={() => onDeleteAsset(car.id)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            title="Delete saved car"
                            aria-label={`Delete ${car.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hud.customModelName && (
                <div className="mt-2.5 space-y-2 border-t border-white/15 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={onRotateGlbCar}
                      className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Rotate 90° ({hud.customModelRotDeg}°)</span>
                    </button>
                    <button
                      onClick={onClearGlbCar}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
                    >
                      Default Car
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="shrink-0">Size</span>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      value={hud.customModelScale}
                      onChange={(e) => onScaleGlbCar(Number(e.target.value))}
                      className="h-1.5 flex-1 accent-[#f5b942]"
                    />
                    <span className="font-mono-num w-9 text-right">
                      {hud.customModelScale.toFixed(2)}x
                    </span>
                  </div>
                </div>
              )}
            </div>

            {vehicleList.map((vid) => {
              const spec = VEHICLES[vid];
              const unlocked = hud.garage.unlockedVehicles.includes(vid);
              const selected = !hud.customModelName && hud.garage.selectedVehicle === vid;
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
            {/* Persistent Multi-.GLB Character Library */}
            <div className="rounded-xl border border-sky-400/40 bg-sky-500/10 p-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-bold text-sky-300">
                    My .GLB Characters ({savedChars.length})
                  </p>
                  <p className="text-[11px] text-slate-300">
                    GitHub models auto-apply to you &amp; street NPCs (F: On Foot)
                  </p>
                </div>
                <input
                  ref={charFileRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) onLoadGlbChar(f);
                    e.target.value = '';
                  }}
                />
                <button
                  onClick={() => charFileRef.current?.click()}
                  title="Optional: test a local .glb file from your PC"
                  className="flex shrink-0 items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20"
                >
                  <Upload className="h-3.5 w-3.5" />
                  <span>Test PC</span>
                </button>
              </div>

              {savedChars.length > 0 && (
                <div className="mt-2.5 space-y-1.5 border-t border-white/15 pt-2.5">
                  {savedChars.map((ch) => {
                    const isActive = hud.activeCustomCharId === ch.id;
                    return (
                      <div
                        key={ch.id}
                        className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 ${
                          isActive
                            ? 'border-sky-400 bg-[#0c111a]/80'
                            : 'border-white/10 bg-[#0c111a]/50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-white">{ch.name}</p>
                          <p className="font-mono-num text-[10px] text-slate-400">
                            {formatBytesMb(ch.sizeBytes)} · {ch.triCount.toLocaleString()} tris
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            onClick={() => onActivateAsset(ch.id)}
                            className={`rounded-md px-2.5 py-1 text-[11px] font-semibold ${
                              isActive
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-white/15 text-white hover:bg-white/25'
                            }`}
                          >
                            {isActive ? 'In Game' : 'Use'}
                          </button>
                          <button
                            onClick={() => onDeleteAsset(ch.id)}
                            className="rounded-md p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-300"
                            title="Delete saved character"
                            aria-label={`Delete ${ch.name}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {hud.customCharName && (
                <div className="mt-2.5 space-y-2 border-t border-white/15 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      onClick={onRotateGlbChar}
                      className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/20"
                    >
                      <RotateCw className="h-3.5 w-3.5" />
                      <span>Rotate 90° ({hud.customCharRotDeg}°)</span>
                    </button>
                    <button
                      onClick={onClearGlbChar}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-slate-300 hover:bg-white/10"
                    >
                      Default Char
                    </button>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-slate-300">
                    <span className="shrink-0">Size</span>
                    <input
                      type="range"
                      min={0.5}
                      max={1.8}
                      step={0.05}
                      value={hud.customCharScale}
                      onChange={(e) => onScaleGlbChar(Number(e.target.value))}
                      className="h-1.5 flex-1 accent-sky-400"
                    />
                    <span className="font-mono-num w-9 text-right">
                      {hud.customCharScale.toFixed(2)}x
                    </span>
                  </div>
                </div>
              )}
            </div>

            {charList.map((cid) => {
              const c = CHARACTERS[cid];
              const active = !hud.activeCustomCharId && hud.characterId === cid;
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

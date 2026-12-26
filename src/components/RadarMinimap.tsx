import { memo, useEffect, useRef } from 'react';
import type { HudSnapshot } from '../game/types';

interface RadarMinimapProps {
  hud: HudSnapshot;
}

export const RadarMinimap = memo(function RadarMinimap({ hud }: RadarMinimapProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = 148;
    const r = size / 2;
    const scale = 0.72; // px per meter

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 4, 0, Math.PI * 2);
    ctx.clip();

    // Base radar dark map surface
    ctx.fillStyle = '#182028';
    ctx.fillRect(0, 0, size, size);

    // Rotate map around player heading so "up" is forward
    ctx.translate(r, r);
    ctx.rotate(hud.playerYaw);

    // Draw buildings (skip off-radar boxes)
    ctx.fillStyle = '#252f3a';
    for (const b of hud.buildings) {
      const rx = (b.x - b.w / 2 - hud.playerX) * scale;
      const rz = (b.z - b.d / 2 - hud.playerZ) * scale;
      const rw = b.w * scale;
      const rd = b.d * scale;
      if (rx > r || rz > r || rx + rw < -r || rz + rd < -r) continue;
      ctx.fillRect(rx, rz, rw, rd);
    }

    // Draw roads
    ctx.strokeStyle = '#53606e';
    ctx.lineCap = 'square';
    for (const rd of hud.roads) {
      ctx.lineWidth = Math.max(4, rd.w * scale * 0.75);
      ctx.beginPath();
      ctx.moveTo((rd.x1 - hud.playerX) * scale, (rd.z1 - hud.playerZ) * scale);
      ctx.lineTo((rd.x2 - hud.playerX) * scale, (rd.z2 - hud.playerZ) * scale);
      ctx.stroke();
    }

    // Draw entities (landmarks, traffic, police, mafia, checkpoint)
    let checkpointVec: { x: number; z: number } | null = null;
    for (const ent of hud.entities) {
      const dx = (ent.x - hud.playerX) * scale;
      const dz = (ent.z - hud.playerZ) * scale;

      if (ent.type === 'checkpoint') {
        checkpointVec = { x: dx, z: dz };
        ctx.fillStyle = '#f5b942';
        ctx.beginPath();
        ctx.arc(dx, dz, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fff5d1';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (ent.type === 'police') {
        ctx.fillStyle = Math.floor(Date.now() / 220) % 2 === 0 ? '#ef4444' : '#3b82f6';
        ctx.beginPath();
        ctx.arc(dx, dz, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.type === 'mafia') {
        ctx.fillStyle = '#f97316';
        ctx.beginPath();
        ctx.arc(dx, dz, 3.8, 0, Math.PI * 2);
        ctx.fill();
      } else if (ent.type === 'chai') {
        ctx.fillStyle = '#f5b942';
        ctx.fillRect(dx - 2.5, dz - 2.5, 5, 5);
      } else if (ent.type === 'garage') {
        ctx.fillStyle = '#fb7185';
        ctx.fillRect(dx - 2.5, dz - 2.5, 5, 5);
      } else if (ent.type === 'ev') {
        ctx.fillStyle = '#34d399';
        ctx.fillRect(dx - 2.5, dz - 2.5, 5, 5);
      } else if (ent.type === 'safehouse') {
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(dx - 2.5, dz - 2.5, 5, 5);
      } else {
        ctx.fillStyle = 'rgba(220,228,236,0.55)';
        ctx.beginPath();
        ctx.arc(dx, dz, 1.9, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Rim-clamped golden mission waypoint dot so target is always visible
    if (checkpointVec) {
      const cos = Math.cos(hud.playerYaw);
      const sin = Math.sin(hud.playerYaw);
      const sx = checkpointVec.x * cos - checkpointVec.z * sin;
      const sy = checkpointVec.x * sin + checkpointVec.z * cos;
      const dist = Math.hypot(sx, sy);
      const maxR = r - 9;
      if (dist > maxR) {
        const bx = r + (sx / dist) * maxR;
        const by = r + (sy / dist) * maxR;
        ctx.fillStyle = '#f5b942';
        ctx.beginPath();
        ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0d1118';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    // North marker orbiting radar rim
    const nx = r + Math.sin(hud.playerYaw) * (r - 12);
    const ny = r - Math.cos(hud.playerYaw) * (r - 12);
    ctx.fillStyle = '#0b1017';
    ctx.beginPath();
    ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f4f1ea';
    ctx.font = '700 9px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny + 0.5);

    // Center player arrow (always pointing up)
    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#f4f1ea';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(5.5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5.5, 6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#0d1118';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }, [hud.playerX, hud.playerZ, hud.playerYaw, hud.entities, hud.roads, hud.buildings]);

  // SVG outer Health (emerald/red) + Nitro/EV (sky/amber) arc gauges
  const healthPct = Math.max(0, Math.min(1, hud.health / hud.maxHealth));
  const nitroPct = Math.max(0, Math.min(1, hud.nitro / 100));
  const halfCirc = Math.PI * 74;

  return (
    <div className="relative h-[156px] w-[156px] select-none">
      <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 160 160">
        <circle cx="80" cy="80" r="76" fill="rgba(8,12,18,0.85)" stroke="rgba(255,255,255,0.16)" strokeWidth="2" />
        {/* Left arc: Health */}
        <circle
          cx="80"
          cy="80"
          r="74"
          fill="none"
          stroke={healthPct < 0.35 ? '#ef4444' : '#34d399'}
          strokeWidth="4"
          strokeDasharray={`${halfCirc * 0.92 * healthPct} ${halfCirc * 2}`}
          transform="rotate(94 80 80)"
        />
        {/* Right arc: Nitro / EV Boost */}
        <circle
          cx="80"
          cy="80"
          r="74"
          fill="none"
          stroke="#38bdf8"
          strokeWidth="4"
          strokeDasharray={`${halfCirc * 0.92 * nitroPct} ${halfCirc * 2}`}
          transform="rotate(274 80 80)"
        />
      </svg>
      <canvas
        ref={canvasRef}
        width={148}
        height={148}
        className="absolute left-1 top-1 h-[148px] w-[148px] rounded-full"
      />
    </div>
  );
});

import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function finalizeColorTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

function finalizeDataTex(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.anisotropy = anisotropy;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  }
  tex.needsUpdate = true;
  return tex;
}

export interface TextureBundle {
  roadAlbedo: THREE.CanvasTexture;
  roadRoughness: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  sidewalkAlbedo: THREE.CanvasTexture;
  buildingFacades: THREE.CanvasTexture[];
  towerFacade: THREE.CanvasTexture;
  shopSigns: Record<string, THREE.CanvasTexture>;
  billboardTex: THREE.CanvasTexture[];
  contactShadow: THREE.CanvasTexture;
  beaconGrad: THREE.CanvasTexture;
  bulbHalo: THREE.CanvasTexture;
  wetPoolWarm: THREE.CanvasTexture;
  wetPoolCool: THREE.CanvasTexture;
  skyDome: THREE.CanvasTexture;
  awningStripesRed: THREE.CanvasTexture;
  awningStripesOrange: THREE.CanvasTexture;
  awningStripesBlue: THREE.CanvasTexture;
  dispose: () => void;
}

function drawGlowingSign(
  text: string,
  subtext: string,
  urduHint: string,
  bgTop: string,
  bgBot: string,
  accent: string,
  textColor: string,
  iconKind: 'chai' | 'mobile' | 'mart' | 'none',
  anisotropy: number
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 176);
  const bg = ctx.createLinearGradient(0, 0, 0, 176);
  bg.addColorStop(0, bgTop);
  bg.addColorStop(1, bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 176);

  // Subtle internal backlit glow
  const glow = ctx.createRadialGradient(256, 88, 24, 256, 88, 270);
  glow.addColorStop(0, 'rgba(255,255,255,0.22)');
  glow.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 512, 176);

  // Crisp glowing outer frame
  ctx.strokeStyle = accent;
  ctx.lineWidth = 7;
  ctx.strokeRect(7, 7, 498, 162);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(14, 14, 484, 148);

  // Optional side emblem matching reference screenshot
  let textOffsetX = 256;
  if (iconKind === 'chai') {
    textOffsetX = 296;
    // Glowing teacup + steam
    ctx.fillStyle = '#fff5e0';
    ctx.fillRect(46, 80, 62, 42);
    ctx.beginPath();
    ctx.arc(77, 122, 31, 0, Math.PI);
    ctx.fill();
    ctx.strokeStyle = '#fff5e0';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(108, 100, 13, -Math.PI / 2, Math.PI / 2);
    ctx.stroke();
    // Saucer
    ctx.fillRect(36, 136, 82, 8);
    // Steam wisps
    ctx.strokeStyle = 'rgba(255,235,190,0.85)';
    ctx.lineWidth = 4;
    [60, 77, 94].forEach((sx) => {
      ctx.beginPath();
      ctx.moveTo(sx, 72);
      ctx.quadraticCurveTo(sx - 6, 54, sx + 4, 40);
      ctx.stroke();
    });
  } else if (iconKind === 'mobile') {
    textOffsetX = 292;
    ctx.fillStyle = '#e0f2fe';
    ctx.fillRect(50, 38, 56, 98);
    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(56, 48, 44, 72);
    ctx.fillStyle = '#7dd3fc';
    ctx.fillRect(62, 56, 32, 24);
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(78, 128, 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Urdu script hint line
  if (urduHint) {
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = '600 24px serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(urduHint, textOffsetX, 44);
  }

  ctx.shadowColor = accent;
  ctx.shadowBlur = 10;
  ctx.fillStyle = textColor;
  ctx.font = '700 48px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, textOffsetX, urduHint ? 92 : 76);

  ctx.shadowBlur = 0;
  ctx.fillStyle = accent;
  ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
  ctx.fillText(subtext, textOffsetX, 136);

  // Subtle grime at bottom edge
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.fillRect(0, 158, 512, 18);

  return finalizeColorTex(c, anisotropy);
}

function drawDetailedFacade(
  baseColor: string,
  trimColor: string,
  warmLit: string,
  coolLit: string,
  rows: number,
  cols: number,
  seed: number,
  anisotropy: number,
  isTower = false
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 512);

  let s = seed * 1973;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  // Rain streaks & weathering concrete patches
  for (let i = 0; i < 160; i++) {
    const gx = rand() * 512;
    const gy = rand() * 512;
    const gw = 4 + rand() * 34;
    const gh = 22 + rand() * 110;
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(0,0,0,${0.06 + rand() * 0.12})`
        : `rgba(210,195,170,${0.02 + rand() * 0.04})`;
    ctx.fillRect(gx, gy, gw, gh);
  }

  const cellH = 512 / rows;
  const cellW = 512 / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * cellH;
    // Floor cornice ledge & underside shadow
    ctx.fillStyle = trimColor;
    ctx.fillRect(0, y + cellH - 11, 512, 8);
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.fillRect(0, y + cellH - 3, 512, 5);

    if (!isTower && r === rows - 1) {
      // Ground-floor corrugated shutters + warm glowing Karachi shops
      for (let k = 0; k < cols; k++) {
        const x = k * cellW + 8;
        const ww = cellW - 16;
        const shopOpen = rand() > 0.34;
        if (shopOpen) {
          const shopGlow = ctx.createLinearGradient(x, y + 12, x, y + cellH);
          const tone = rand() > 0.45 ? warmLit : coolLit;
          shopGlow.addColorStop(0, tone);
          shopGlow.addColorStop(0.6, tone);
          shopGlow.addColorStop(1, 'rgba(20,16,14,0.85)');
          ctx.fillStyle = shopGlow;
          ctx.fillRect(x, y + 10, ww, cellH - 14);
          // Interior shelves / racks silhouette
          ctx.fillStyle = 'rgba(15,18,22,0.55)';
          ctx.fillRect(x + 6, y + 26, ww * 0.36, 4);
          ctx.fillRect(x + 6, y + 40, ww * 0.36, 4);
          ctx.fillRect(x + ww * 0.56, y + cellH * 0.48, ww * 0.32, cellH * 0.48);
          // Bright ceiling tube light strip
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(x + 12, y + 14, ww - 24, 4);
        } else {
          ctx.fillStyle = '#1d222b';
          ctx.fillRect(x, y + 10, ww, cellH - 14);
          for (let sy = y + 14; sy < y + cellH - 6; sy += 5) {
            ctx.fillStyle = sy % 10 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.28)';
            ctx.fillRect(x, sy, ww, 2);
          }
        }
      }
      continue;
    }

    for (let k = 0; k < cols; k++) {
      const x = k * cellW + (isTower ? 10 : 16);
      const ww = cellW - (isTower ? 20 : 32);
      const wh = cellH - (isTower ? 22 : 36);
      const wy = y + (isTower ? 8 : 14);

      // Deep dark window frame
      ctx.fillStyle = '#090d14';
      ctx.fillRect(x - 3, wy - 3, ww + 6, wh + 6);

      const roll = rand();
      if (roll > (isTower ? 0.36 : 0.5)) {
        const useWarm = isTower ? roll > 0.72 : roll < 0.82;
        const winCol = useWarm ? warmLit : coolLit;
        const wg = ctx.createLinearGradient(0, wy, 0, wy + wh);
        wg.addColorStop(0, winCol);
        wg.addColorStop(1, useWarm ? '#8c5a2a' : '#2a5678');
        ctx.fillStyle = wg;
        ctx.fillRect(x, wy, ww, wh);
      } else {
        ctx.fillStyle = '#121926';
        ctx.fillRect(x, wy, ww, wh);
        // Subtle sky reflection slash
        ctx.fillStyle = 'rgba(130,170,220,0.14)';
        ctx.beginPath();
        ctx.moveTo(x, wy + wh);
        ctx.lineTo(x + ww * 0.5, wy);
        ctx.lineTo(x + ww * 0.72, wy);
        ctx.lineTo(x + ww * 0.22, wy + wh);
        ctx.fill();
      }

      // Window mullions
      ctx.fillStyle = 'rgba(10,12,18,0.78)';
      ctx.fillRect(x + ww / 2 - 1.5, wy, 3, wh);
      ctx.fillRect(x, wy + wh / 2 - 1, ww, 2.5);

      // Balcony iron railing on worn Karachi apartments
      if (!isTower && rand() > 0.3) {
        ctx.fillStyle = '#1d2026';
        ctx.fillRect(x - 8, wy + wh - 7, ww + 16, 4);
        for (let bx = x - 6; bx <= x + ww + 6; bx += 7) {
          ctx.fillRect(bx, wy + wh - 16, 2, 16);
        }
      }
    }
  }

  return finalizeColorTex(c, anisotropy);
}

function drawAwningTex(colorA: string, colorB: string, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 128);
  for (let x = 0; x < 256; x += 32) {
    ctx.fillStyle = (x / 32) % 2 === 0 ? colorA : colorB;
    ctx.fillRect(x, 0, 32, 128);
  }
  const shade = ctx.createLinearGradient(0, 0, 0, 128);
  shade.addColorStop(0, 'rgba(0,0,0,0.28)');
  shade.addColorStop(1, 'rgba(0,0,0,0.05)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 256, 128);
  return finalizeColorTex(c, anisotropy);
}

function drawWetPoolTex(rgbaCenter: string, rgbaMid: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 6, 128, 128, 126);
  g.addColorStop(0, rgbaCenter);
  g.addColorStop(0.45, rgbaMid);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createTextureBundle(anisotropy: number): TextureBundle {
  const all: THREE.CanvasTexture[] = [];
  const track = (t: THREE.CanvasTexture) => {
    all.push(t);
    return t;
  };

  // --- Fast 512 Wet Karachi Asphalt Road (instant startup on mobile & PC!) ---
  const [rc, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#1b1f26';
  rctx.fillRect(0, 0, 512, 512);

  // Fast asphalt micro-grain
  for (let i = 0; i < 2400; i++) {
    const v = 18 + Math.floor(Math.random() * 32);
    rctx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    rctx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Glossy dark rain tire tracks reflecting sky
  [90, 190, 280, 375].forEach((tx) => {
    const g = rctx.createLinearGradient(tx - 28, 0, tx + 28, 0);
    g.addColorStop(0, 'rgba(8,10,15,0)');
    g.addColorStop(0.5, 'rgba(8,10,16,0.58)');
    g.addColorStop(1, 'rgba(8,10,15,0)');
    rctx.fillStyle = g;
    rctx.fillRect(tx - 28, 0, 56, 512);
  });

  // Reflected golden & cool streaks baked smoothly into wet asphalt (zero runtime cost!)
  for (let i = 0; i < 16; i++) {
    const px = 45 + Math.random() * 422;
    const py = Math.random() * 512;
    const pw = 14 + Math.random() * 36;
    const ph = 42 + Math.random() * 100;
    const isWarm = Math.random() > 0.35;
    const pg = rctx.createRadialGradient(px, py, 3, px, py, ph * 0.5);
    pg.addColorStop(0, isWarm ? 'rgba(255,195,95,0.16)' : 'rgba(130,200,255,0.16)');
    pg.addColorStop(1, 'rgba(0,0,0,0)');
    rctx.fillStyle = pg;
    rctx.fillRect(px - pw, py - ph * 0.5, pw * 2, ph);
  }

  // Painted shoulder stripes
  rctx.fillStyle = 'rgba(225,214,188,0.68)';
  rctx.fillRect(17, 0, 7, 512);
  rctx.fillRect(488, 0, 7, 512);

  // Dashed lane lines
  rctx.fillStyle = 'rgba(242,226,184,0.82)';
  for (let y = 12; y < 512; y += 80) {
    rctx.fillRect(252, y, 8, 43);
  }
  rctx.fillStyle = 'rgba(225,232,240,0.44)';
  for (let y = 26; y < 512; y += 96) {
    rctx.fillRect(128, y, 5, 37);
    rctx.fillRect(379, y, 5, 37);
  }
  const roadAlbedo = track(finalizeColorTex(rc, anisotropy, 1, 9));

  // Lightweight puddle roughness map
  const [rgc, rgctx] = makeCanvas(256, 256);
  rgctx.fillStyle = '#5a5a5a';
  rgctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 16; i++) {
    const px = Math.random() * 256;
    const py = Math.random() * 256;
    const pr = 16 + Math.random() * 48;
    const grad = rgctx.createRadialGradient(px, py, 3, px, py, pr);
    grad.addColorStop(0, '#0c0c0c');
    grad.addColorStop(0.6, '#222222');
    grad.addColorStop(1, 'rgba(90,90,90,0)');
    rgctx.fillStyle = grad;
    rgctx.beginPath();
    rgctx.arc(px, py, pr, 0, Math.PI * 2);
    rgctx.fill();
  }
  const roadRoughness = track(finalizeDataTex(rgc, anisotropy, 1, 9));

  // Fast asphalt bump map
  const [bcMap, bmctx] = makeCanvas(128, 128);
  bmctx.fillStyle = '#808080';
  bmctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1200; i++) {
    const v = 96 + Math.floor(Math.random() * 68);
    bmctx.fillStyle = `rgb(${v},${v},${v})`;
    bmctx.fillRect(Math.random() * 128, Math.random() * 128, 2, 2);
  }
  const roadBump = track(finalizeDataTex(bmctx.canvas, anisotropy, 2, 18));

  // Sidewalk concrete pavers with yellow/black painted Karachi curb
  const [sc, sctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#33312e';
  sctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const v = 35 + Math.floor(Math.random() * 28);
    sctx.fillStyle = `rgb(${v},${v - 1},${v - 3})`;
    sctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  sctx.strokeStyle = '#1e1d1b';
  sctx.lineWidth = 4;
  for (let x = 0; x <= 256; x += 64) {
    sctx.beginPath();
    sctx.moveTo(x, 0);
    sctx.lineTo(x, 256);
    sctx.stroke();
  }
  for (let y = 0; y <= 256; y += 64) {
    sctx.beginPath();
    sctx.moveTo(0, y);
    sctx.lineTo(256, y);
    sctx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    sctx.fillStyle = (x / 64) % 2 === 0 ? '#c49d2d' : '#181a1d';
    sctx.fillRect(x, 238, 64, 18);
  }
  const sidewalkAlbedo = track(finalizeColorTex(sc, anisotropy, 2, 18));

  // Detailed Karachi facades
  const buildingFacades = [
    track(drawDetailedFacade('#3e3932', '#575046', '#ffcf86', '#cdeaff', 5, 4, 1, anisotropy)),
    track(drawDetailedFacade('#363a42', '#4c525d', '#f5be6b', '#b8e1ff', 6, 4, 2, anisotropy)),
    track(drawDetailedFacade('#443c32', '#5e5244', '#ffd894', '#d8f0ff', 4, 3, 3, anisotropy)),
    track(drawDetailedFacade('#2f353f', '#444d59', '#ffca78', '#9be2ff', 5, 5, 4, anisotropy)),
  ];

  const towerFacade = track(
    drawDetailedFacade('#151f30', '#233147', '#ffd285', '#9bd8ff', 12, 6, 11, anisotropy, true)
  );

  // Authentic backlit Karachi shop signs matching the screenshot
  const shopSigns: Record<string, THREE.CanvasTexture> = {
    chai: track(
      drawGlowingSign('CHAI DHABA', 'PARATHA · DOODH PATTI', 'چائے ڈھابہ', '#944a16', '#4a210a', '#ffd068', '#fffaf0', 'chai', anisotropy)
    ),
    shahrah: track(
      drawGlowingSign('SHAHRAH-E-FAISAL', 'KARACHI MAIN CORRIDOR', 'شاہراہ فیصل', '#1d3c78', '#0e1f42', '#f1f5f9', '#ffffff', 'none', anisotropy)
    ),
    mobile: track(
      drawGlowingSign('MOBILE SHOP', 'REPAIR · SIM · EASYPAISA', 'موبائل شاپ', '#1d4d8f', '#0d264a', '#7dd3fc', '#ffffff', 'mobile', anisotropy)
    ),
    supermart: track(
      drawGlowingSign('SUPER MART', '24 HRS · COLD DRINKS', 'سپر مارٹ', '#9b1c26', '#541016', '#facc15', '#fffbeb', 'mart', anisotropy)
    ),
    biryani: track(
      drawGlowingSign('KARACHI BIRYANI', 'SPICY DEGI · FRESH', 'کراچی بریانی', '#7c2414', '#3b1008', '#fb923c', '#fff7ed', 'none', anisotropy)
    ),
    garage: track(
      drawGlowingSign('USTAAD GARAGE', 'TUNING · TURBO · PAINT', 'استاد گیراج', '#26303c', '#121820', '#f59e0b', '#f8fafc', 'none', anisotropy)
    ),
    ev: track(
      drawGlowingSign('SOLAR EV HUB', 'FAST ECO CHARGE 0% FEE', 'سولر ای وی', '#0f514a', '#072a26', '#34d399', '#ecfdf5', 'none', anisotropy)
    ),
    port: track(
      drawGlowingSign('PORT ROAD →', 'DOCKS · CARGO TERMINAL', 'پورٹ روڈ', '#1b3d28', '#0e2216', '#facc15', '#ffffff', 'none', anisotropy)
    ),
  };

  const billboardTex = [
    track(drawGlowingSign('KARACHI SOLAR', 'CLEAN POWER · FAST EV', 'کراچی سولر', '#0f4742', '#06201e', '#34d399', '#ecfdf5', 'none', anisotropy)),
    track(drawGlowingSign('QALAM CHAI', 'HAR SHAM KI SHURUAT', 'قلم چائے', '#6e2124', '#320d0f', '#f5b942', '#fffbeb', 'chai', anisotropy)),
    track(drawGlowingSign('INDUS MOTORS', 'ELECTRIC GT SERIES', 'انڈس موٹرز', '#15305a', '#0a182d', '#38bdf8', '#f0f9ff', 'none', anisotropy)),
  ];

  // Radial soft contact shadow under cars & characters
  const [shc, shctx] = makeCanvas(128, 128);
  const shg = shctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  shg.addColorStop(0, 'rgba(0,0,0,0.88)');
  shg.addColorStop(0.55, 'rgba(0,0,0,0.46)');
  shg.addColorStop(1, 'rgba(0,0,0,0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(shc));

  // Vertical golden glowing checkpoint beacon gradient
  const [bc, bctx] = makeCanvas(64, 256);
  const bg = bctx.createLinearGradient(0, 256, 0, 0);
  bg.addColorStop(0, 'rgba(255, 224, 110, 0.98)');
  bg.addColorStop(0.24, 'rgba(255, 198, 56, 0.56)');
  bg.addColorStop(0.68, 'rgba(255, 180, 42, 0.16)');
  bg.addColorStop(1, 'rgba(255, 180, 42, 0)');
  bctx.fillStyle = bg;
  bctx.fillRect(0, 0, 64, 256);
  const beaconGrad = track(finalizeColorTex(bc, anisotropy));

  // Soft warm Edison bulb bokeh sprite
  const bulbHalo = track(
    drawWetPoolTex('rgba(255,244,210,1)', 'rgba(255,190,90,0.42)')
  );

  // Wet road glowing reflection decals
  const wetPoolWarm = track(
    drawWetPoolTex('rgba(255,196,96,0.46)', 'rgba(255,155,55,0.16)')
  );
  const wetPoolCool = track(
    drawWetPoolTex('rgba(165,220,255,0.48)', 'rgba(90,165,255,0.16)')
  );

  // Moody Karachi Rainy Night Sky Dome (gradient zenith -> glowing amber-blue horizon clouds)
  const [skc, skctx] = makeCanvas(512, 256);
  const skyGrad = skctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#070b14');
  skyGrad.addColorStop(0.38, '#101829');
  skyGrad.addColorStop(0.66, '#1c2436');
  skyGrad.addColorStop(0.84, '#2f2930');
  skyGrad.addColorStop(1, '#3b2e26'); // warm Karachi city smog glow at horizon!
  skctx.fillStyle = skyGrad;
  skctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 512;
    const cy = 60 + Math.random() * 145;
    const cr = 34 + Math.random() * 88;
    const cg = skctx.createRadialGradient(cx, cy, 4, cx, cy, cr);
    cg.addColorStop(0, 'rgba(65,78,108,0.18)');
    cg.addColorStop(1, 'rgba(0,0,0,0)');
    skctx.fillStyle = cg;
    skctx.fillRect(cx - cr, cy - cr * 0.45, cr * 2, cr * 0.9);
  }
  const skyDome = track(finalizeColorTex(skc, anisotropy));

  const awningStripesRed = track(drawAwningTex('#8c1d24', '#ebe6dc', anisotropy));
  const awningStripesOrange = track(drawAwningTex('#9e4a16', '#f2e8d5', anisotropy));
  const awningStripesBlue = track(drawAwningTex('#1c427a', '#e8edf5', anisotropy));

  return {
    roadAlbedo,
    roadRoughness,
    roadBump,
    sidewalkAlbedo,
    buildingFacades,
    towerFacade,
    shopSigns,
    billboardTex,
    contactShadow,
    beaconGrad,
    bulbHalo,
    wetPoolWarm,
    wetPoolCool,
    skyDome,
    awningStripesRed,
    awningStripesOrange,
    awningStripesBlue,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}

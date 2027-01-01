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

  // --- Professional Realistic Karachi Asphalt Road ---
  const [rc, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = '#343c47';
  rctx.fillRect(0, 0, 512, 512);

  // Subtle cross-road tonal bands (prevents flat wallpaper look)
  for (let i = 0; i < 6; i++) {
    const bx = i * 86;
    const bg = rctx.createLinearGradient(bx, 0, bx + 86, 0);
    bg.addColorStop(0, 'rgba(255,255,255,0)');
    bg.addColorStop(0.5, i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.06)');
    bg.addColorStop(1, 'rgba(255,255,255,0)');
    rctx.fillStyle = bg;
    rctx.fillRect(bx, 0, 86, 512);
  }

  // Multi-tone fine granite asphalt aggregate grain
  for (let i = 0; i < 6500; i++) {
    const v = 30 + Math.floor(Math.random() * 34);
    const sz = Math.random() > 0.85 ? 2 : 1;
    rctx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    rctx.fillRect(Math.random() * 512, Math.random() * 512, sz, sz);
  }

  // Subtle gutter drainage shadow right inside both curbs
  const leftGutter = rctx.createLinearGradient(0, 0, 32, 0);
  leftGutter.addColorStop(0, 'rgba(8,10,14,0.65)');
  leftGutter.addColorStop(1, 'rgba(8,10,14,0)');
  rctx.fillStyle = leftGutter;
  rctx.fillRect(0, 0, 32, 512);

  const rightGutter = rctx.createLinearGradient(480, 0, 512, 0);
  rightGutter.addColorStop(0, 'rgba(8,10,14,0)');
  rightGutter.addColorStop(1, 'rgba(8,10,14,0.65)');
  rctx.fillStyle = rightGutter;
  rctx.fillRect(480, 0, 32, 512);

  // Realistic worn tire tracks in all 4 lanes
  [88, 178, 334, 424].forEach((tx) => {
    const g = rctx.createLinearGradient(tx - 22, 0, tx + 22, 0);
    g.addColorStop(0, 'rgba(10,12,16,0)');
    g.addColorStop(0.5, 'rgba(10,12,16,0.34)');
    g.addColorStop(1, 'rgba(10,12,16,0)');
    rctx.fillStyle = g;
    rctx.fillRect(tx - 22, 0, 44, 512);
  });

  // Subtle sealed asphalt crack lines for real-world texture
  rctx.strokeStyle = 'rgba(14,17,22,0.45)';
  rctx.lineWidth = 1.5;
  rctx.beginPath();
  rctx.moveTo(148, 0);
  rctx.bezierCurveTo(154, 140, 140, 320, 150, 512);
  rctx.stroke();
  rctx.beginPath();
  rctx.moveTo(362, 0);
  rctx.bezierCurveTo(356, 180, 370, 360, 360, 512);
  rctx.stroke();

  // Crisp continuous white thermoplastic shoulder lines
  rctx.fillStyle = 'rgba(236,240,245,0.88)';
  rctx.fillRect(18, 0, 7, 512);
  rctx.fillRect(487, 0, 7, 512);

  // Authentic solid double-amber Karachi boulevard center divider (with dark inner gap)
  rctx.fillStyle = 'rgba(245,190,56,0.92)';
  rctx.fillRect(247, 0, 6, 512);
  rctx.fillRect(259, 0, 6, 512);

  // Clean crisp white dashed lane dividers (proper highway rhythm)
  rctx.fillStyle = 'rgba(234,239,246,0.72)';
  for (let y = 18; y < 512; y += 96) {
    rctx.fillRect(132, y, 5, 42);
    rctx.fillRect(375, y, 5, 42);
  }
  const roadAlbedo = track(finalizeColorTex(rc, anisotropy, 1, 1));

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

  // Crisp asphalt aggregate bump map for realistic headlight/streetlamp sheen
  const [bcMap, bmctx] = makeCanvas(256, 256);
  bmctx.fillStyle = '#7f7f7f';
  bmctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const v = 86 + Math.floor(Math.random() * 88);
    bmctx.fillStyle = `rgb(${v},${v},${v})`;
    bmctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const roadBump = track(finalizeDataTex(bmctx.canvas, anisotropy, 2, 16));

  // Interlocking concrete sidewalk pavers with crisp yellow/charcoal painted Karachi curb
  const [sc, sctx] = makeCanvas(256, 256);
  sctx.fillStyle = '#474542';
  sctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    const y = row * 32;
    const offset = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 9; col++) {
      const x = col * 32 + offset;
      const shade = 64 + ((row * 17 + col * 31) % 16);
      sctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 5})`;
      sctx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  for (let i = 0; i < 1200; i++) {
    const v = 42 + Math.floor(Math.random() * 26);
    sctx.fillStyle = `rgba(${v},${v},${v},0.35)`;
    sctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  // Yellow/charcoal painted kerb edge
  for (let x = 0; x < 256; x += 64) {
    sctx.fillStyle = (x / 64) % 2 === 0 ? '#d8aa2c' : '#20242b';
    sctx.fillRect(x, 238, 64, 18);
  }
  const sidewalkAlbedo = track(finalizeColorTex(sc, anisotropy, 2, 28));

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

  // Luminous Karachi Twilight / Night Sky Dome (vivid moonlight blue -> warm amber city horizon glow)
  const [skc, skctx] = makeCanvas(512, 256);
  const skyGrad = skctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0, '#233b66');
  skyGrad.addColorStop(0.36, '#365180');
  skyGrad.addColorStop(0.64, '#50648a');
  skyGrad.addColorStop(0.84, '#7a6266');
  skyGrad.addColorStop(1, '#9c725e'); // warm bright Karachi horizon glow
  skctx.fillStyle = skyGrad;
  skctx.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 42; i++) {
    const cx = Math.random() * 512;
    const cy = 60 + Math.random() * 145;
    const cr = 34 + Math.random() * 88;
    const cg = skctx.createRadialGradient(cx, cy, 4, cx, cy, cr);
    cg.addColorStop(0, 'rgba(135,165,215,0.22)');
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

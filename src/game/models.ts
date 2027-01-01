import * as THREE from 'three';
import type { CharacterId, VehicleId } from './types';

export interface VehicleRig {
  root: THREE.Group;
  bodyMesh?: THREE.Mesh[];
  underglowMat?: THREE.MeshBasicMaterial;
  brakeMat: THREE.MeshLambertMaterial;
  wheels: THREE.Object3D[];
  frontWheelPivots: THREE.Object3D[];
  lightBarRed?: THREE.MeshBasicMaterial;
  lightBarBlue?: THREE.MeshBasicMaterial;
  halfW: number;
  halfL: number;
  isBike?: boolean;
}

export interface CharacterRig {
  root: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  torso: THREE.Mesh;
  headGroup: THREE.Group;
  setOutfit: (primary: number, secondary: number) => void;
}

// Shared wheel & vehicle materials (prevents ~60+ duplicate materials)
const sharedWheelTireMat = new THREE.MeshLambertMaterial({ color: 0x111318 });
const sharedWheelLipMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
const sharedWheelDiscMat = new THREE.MeshLambertMaterial({ color: 0x8b949e });
const sharedSpokeMatCache = new Map<number, THREE.MeshLambertMaterial>();
const sharedCaliperMatCache = new Map<number, THREE.MeshLambertMaterial>();

function getSpokeMat(color: number): THREE.MeshLambertMaterial {
  let m = sharedSpokeMatCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    sharedSpokeMatCache.set(color, m);
  }
  return m;
}

function getCaliperMat(color: number): THREE.MeshLambertMaterial {
  let m = sharedCaliperMatCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    sharedCaliperMatCache.set(color, m);
  }
  return m;
}

function makeDetailedWheel(
  radius: number,
  width: number,
  rimColor = 0x5f6875,
  caliperColor = 0xc92a2a,
  detailed = false
): { pivot: THREE.Group; spin: THREE.Group } {
  const pivot = new THREE.Group();
  const spin = new THREE.Group();
  pivot.add(spin);

  const spokeMat = getSpokeMat(rimColor);

  const tireGeo = new THREE.CylinderGeometry(radius, radius, width, detailed ? 14 : 10);
  tireGeo.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tireGeo, sharedWheelTireMat);
  spin.add(tire);

  const discGeo = new THREE.CylinderGeometry(radius * 0.56, radius * 0.56, width + 0.02, detailed ? 12 : 8);
  discGeo.rotateZ(Math.PI / 2);
  const disc = new THREE.Mesh(discGeo, sharedWheelDiscMat);
  spin.add(disc);

  if (detailed) {
    const lipGeo = new THREE.TorusGeometry(radius * 0.72, radius * 0.06, 5, 14);
    lipGeo.rotateY(Math.PI / 2);
    const lipOut = new THREE.Mesh(lipGeo, sharedWheelLipMat);
    lipOut.position.x = width * 0.44;
    const lipIn = lipOut.clone();
    lipIn.position.x = -width * 0.44;
    spin.add(lipOut, lipIn);

    const caliper = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.72, radius * 0.3, radius * 0.22),
      getCaliperMat(caliperColor)
    );
    caliper.position.set(0, radius * 0.08, radius * 0.4);
    pivot.add(caliper);
  }

  for (let i = 0; i < (detailed ? 3 : 2); i++) {
    const spoke = new THREE.Mesh(
      new THREE.BoxGeometry(width + 0.03, radius * 1.32, radius * 0.14),
      spokeMat
    );
    spoke.rotation.x = (i * Math.PI) / (detailed ? 3 : 2);
    spin.add(spoke);
  }

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.17, radius * 0.17, width + 0.04, 6).rotateZ(Math.PI / 2),
    sharedWheelLipMat
  );
  spin.add(hub);

  return { pivot, spin };
}

let cachedSoftGlowTex: THREE.CanvasTexture | null = null;
function getSoftGlowTexture(): THREE.CanvasTexture {
  if (cachedSoftGlowTex) return cachedSoftGlowTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.35)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  }
  cachedSoftGlowTex = new THREE.CanvasTexture(c);
  return cachedSoftGlowTex;
}

function addContactShadow(
  parent: THREE.Group,
  shadowTex: THREE.Texture,
  w: number,
  l: number
) {
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(w, l),
    new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      depthWrite: false,
      opacity: 0.84,
    })
  );
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = 0.062;
  parent.add(plane);
}

function addHeadlightCones(
  parent: THREE.Group,
  xOffset: number,
  _y: number,
  zFront: number,
  haloTex?: THREE.Texture
) {
  if (!haloTex) return;
  const splashMat = new THREE.MeshBasicMaterial({
    map: haloTex,
    color: 0xdceeff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  [-xOffset, xOffset].forEach((x) => {
    const groundSplash = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 10.5), splashMat);
    groundSplash.rotation.x = -Math.PI / 2;
    groundSplash.position.set(x * 0.9, 0.06, zFront - 5.0);
    parent.add(groundSplash);
  });
}

/**
 * Showroom-grade procedural R34 GT-R inspired tuner coupe matching the attached street shot.
 * Forward direction is -Z.
 */
export function buildGtrCoupe(
  shadowTex: THREE.Texture,
  paintColor = 0x5f6874,
  underglowHex = '#9be8ff'
): VehicleRig {
  const root = new THREE.Group();
  const bodyMeshes: THREE.Mesh[] = [];
  addContactShadow(root, shadowTex, 3.25, 6.2);

  const paintMat = new THREE.MeshPhongMaterial({
    color: paintColor,
    specular: 0xc8d8ee,
    shininess: 92,
  });
  const carbonMat = new THREE.MeshLambertMaterial({ color: 0x11141a });
  const glassMat = new THREE.MeshPhongMaterial({
    color: 0x070f1d,
    specular: 0xaad0ff,
    shininess: 120,
  });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xf4faff });
  const amberSignalMat = new THREE.MeshBasicMaterial({ color: 0xffa834 });
  const brakeMat = new THREE.MeshLambertMaterial({
    color: 0xd91c1c,
    emissive: 0xff1e27,
    emissiveIntensity: 2.0,
  });
  const exhaustMat = new THREE.MeshLambertMaterial({ color: 0xc2cbd6 });

  // Sculpted extruded GT-R side silhouette (reduced bevelSegments for smooth FPS)
  const sideShape = new THREE.Shape();
  sideShape.moveTo(-2.36, 0.22);
  sideShape.lineTo(-2.36, 0.88);
  sideShape.lineTo(-1.82, 0.96);
  sideShape.lineTo(-1.26, 0.98);
  sideShape.lineTo(-0.58, 1.48);
  sideShape.lineTo(0.42, 1.49);
  sideShape.lineTo(1.06, 1.02);
  sideShape.lineTo(2.16, 0.84);
  sideShape.lineTo(2.42, 0.56);
  sideShape.lineTo(2.42, 0.22);
  sideShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(sideShape, {
    depth: 1.84,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.06,
    bevelSegments: 1,
  });
  bodyGeo.center();
  bodyGeo.rotateY(Math.PI / 2);
  const mainBody = new THREE.Mesh(bodyGeo, paintMat);
  mainBody.position.set(0, 0.88, 0);
  root.add(mainBody);
  bodyMeshes.push(mainBody);

  const glassShape = new THREE.Shape();
  glassShape.moveTo(-1.18, 0.99);
  glassShape.lineTo(-0.54, 1.43);
  glassShape.lineTo(0.38, 1.44);
  glassShape.lineTo(0.98, 1.01);
  glassShape.closePath();
  const glassGeo = new THREE.ExtrudeGeometry(glassShape, {
    depth: 1.82,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.02,
    bevelSegments: 1,
  });
  glassGeo.center();
  glassGeo.rotateY(Math.PI / 2);
  const greenhouse = new THREE.Mesh(glassGeo, glassMat);
  greenhouse.position.set(0, 1.24, 0.14);
  root.add(greenhouse);

  // Wide front aggressive splitter lip + aero skirts
  const splitter = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 0.52), carbonMat);
  splitter.position.set(0, 0.25, -2.36);
  root.add(splitter);

  const skirtL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.16, 2.75), carbonMat);
  skirtL.position.set(-0.98, 0.28, 0);
  const skirtR = skirtL.clone();
  skirtR.position.x = 0.98;
  root.add(skirtL, skirtR);

  // Deep front radiator / twin-turbo intercooler opening with brushed metal core
  const grilleRecess = new THREE.Mesh(
    new THREE.BoxGeometry(1.18, 0.28, 0.12),
    new THREE.MeshLambertMaterial({ color: 0x090b0f })
  );
  grilleRecess.position.set(0, 0.44, -2.47);
  root.add(grilleRecess);

  const intercooler = new THREE.Mesh(
    new THREE.BoxGeometry(1.06, 0.22, 0.08),
    new THREE.MeshLambertMaterial({ color: 0x8e99a6 })
  );
  intercooler.position.set(0, 0.44, -2.49);
  root.add(intercooler);

  // Side bumper air intakes
  const intakeMat = new THREE.MeshLambertMaterial({ color: 0x0a0c10 });
  [-0.78, 0.78].forEach((x) => {
    const intake = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.1), intakeMat);
    intake.position.set(x, 0.44, -2.47);
    root.add(intake);
  });

  // Flared muscular widebody wheel arches
  const archGeo = new THREE.BoxGeometry(0.16, 0.42, 1.12);
  [-0.99, 0.99].forEach((x) => {
    [-1.4, 1.4].forEach((z) => {
      const arch = new THREE.Mesh(archGeo, paintMat);
      arch.position.set(x, 0.62, z);
      root.add(arch);
      bodyMeshes.push(arch);
    });
  });

  // Hood NACA vent & sculpted crease
  const hoodVent = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.44), carbonMat);
  hoodVent.position.set(0, 0.99, -1.62);
  hoodVent.rotation.x = 0.12;
  root.add(hoodVent);

  // Iconic R34 upper grille badge
  const badge = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.09, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xe63946 })
  );
  badge.position.set(0, 0.73, -2.51);
  root.add(badge);

  // Recessed twin projector headlights + outer amber turn corners
  const hlHousingMat = new THREE.MeshLambertMaterial({ color: 0x10141c });
  [-0.68, 0.68].forEach((x) => {
    const housing = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.17, 0.14), hlHousingMat);
    housing.position.set(x, 0.75, -2.44);
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.12, 0.06), headlightMat);
    lens.position.set(x, 0.75, -2.5);
    const amber = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.07), amberSignalMat);
    amber.position.set(x > 0 ? x + 0.18 : x - 0.18, 0.75, -2.49);
    root.add(housing, lens, amber);
  });
  addHeadlightCones(root, 0.68, 0.72, -2.46, shadowTex);

  // Iconic GT-R Twin-Blade Rear Wing
  const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.06, 0.36), paintMat);
  wingBlade.position.set(0, 1.38, 2.08);
  wingBlade.rotation.x = 0.08;
  root.add(wingBlade);
  bodyMeshes.push(wingBlade);

  [-0.98, 0.98].forEach((x) => {
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.24, 0.42), carbonMat);
    endplate.position.set(x, 1.4, 2.08);
    root.add(endplate);
  });
  [-0.7, 0.7].forEach((x) => {
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.38, 0.24), paintMat);
    pylon.position.set(x, 1.19, 2.04);
    root.add(pylon);
    bodyMeshes.push(pylon);
  });

  // Side mirrors
  [-1.08, 1.08].forEach((x) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.2), paintMat);
    mirror.position.set(x, 1.08, -0.58);
    root.add(mirror);
    bodyMeshes.push(mirror);
  });

  // Quad Round GT-R Taillights!
  const tailGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.08, 16);
  tailGeo.rotateX(Math.PI / 2);
  [-0.74, -0.46, 0.46, 0.74].forEach((x) => {
    const tl = new THREE.Mesh(tailGeo, brakeMat);
    tl.position.set(x, 0.78, 2.41);
    root.add(tl);
  });

  // Rear carbon diffuser + dual burnt-titanium exhaust tips
  const diffuser = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.2, 0.22), carbonMat);
  diffuser.position.set(0, 0.32, 2.38);
  root.add(diffuser);
  const exGeo = new THREE.CylinderGeometry(0.08, 0.09, 0.3, 14).rotateX(Math.PI / 2);
  [-0.58, 0.58].forEach((x) => {
    const ex = new THREE.Mesh(exGeo, exhaustMat);
    ex.position.set(x, 0.31, 2.48);
    root.add(ex);
  });

  // Soft radial underglow (never a sharp solid rectangle on the road!)
  const hasGlow = underglowHex && underglowHex !== '#000000';
  const ugColor = new THREE.Color(hasGlow ? underglowHex : '#000000');
  const underglowMat = new THREE.MeshBasicMaterial({
    map: getSoftGlowTexture(),
    color: ugColor,
    transparent: true,
    opacity: hasGlow ? 0.34 : 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const underglowPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 5.8), underglowMat);
  underglowPlane.rotation.x = -Math.PI / 2;
  underglowPlane.position.y = 0.068;
  underglowPlane.visible = Boolean(hasGlow);
  root.add(underglowPlane);

  // Clean front/rear license plates
  const plateMat = new THREE.MeshBasicMaterial({ color: 0xe8edf7 });
  const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.13, 0.03), plateMat);
  frontPlate.position.set(0, 0.4, -2.53);
  const rearPlate = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.14, 0.03), plateMat);
  rearPlate.position.set(0, 0.56, 2.44);
  root.add(frontPlate, rearPlate);

  // 4 detailed 6-spoke wheels with red Brembo calipers
  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const wheelCoords: [number, number, boolean][] = [
    [-0.96, -1.42, true],
    [0.96, -1.42, true],
    [-0.96, 1.4, false],
    [0.96, 1.4, false],
  ];
  for (const [x, z, isFront] of wheelCoords) {
    const w = makeDetailedWheel(0.37, 0.3, 0x525a66, 0xd62828, true);
    w.pivot.position.set(x, 0.37, z);
    root.add(w.pivot);
    wheels.push(w.spin);
    if (isFront) frontWheelPivots.push(w.pivot);
  }

  return {
    root,
    bodyMesh: bodyMeshes,
    underglowMat,
    brakeMat,
    wheels,
    frontWheelPivots,
    halfW: 1.08,
    halfL: 2.5,
  };
}

export function buildEvGt(
  shadowTex: THREE.Texture,
  paintColor = 0x1c7c8c,
  underglowHex = '#34d399'
): VehicleRig {
  const rig = buildGtrCoupe(shadowTex, paintColor, underglowHex);
  const solarMat = new THREE.MeshPhongMaterial({
    color: 0x0a2136,
    specular: 0x5eead4,
    shininess: 110,
    emissive: 0x10b981,
    emissiveIntensity: 0.25,
  });
  const roofSolar = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.04, 1.15), solarMat);
  roofSolar.position.set(0, 1.56, 0.18);
  rig.root.add(roofSolar);

  const frontBar = new THREE.Mesh(
    new THREE.BoxGeometry(1.86, 0.06, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x5eead4 })
  );
  frontBar.position.set(0, 0.82, -2.47);
  rig.root.add(frontBar);
  return rig;
}

export function buildHeavyBike(shadowTex: THREE.Texture, paintColor = 0x20252e): VehicleRig {
  const root = new THREE.Group();
  const bodyMeshes: THREE.Mesh[] = [];
  addContactShadow(root, shadowTex, 1.5, 3.1);

  const bodyMat = new THREE.MeshPhongMaterial({
    color: paintColor,
    specular: 0xbfd4ee,
    shininess: 85,
  });
  const frameMat = new THREE.MeshLambertMaterial({ color: 0x14161a });
  const chromeMat = new THREE.MeshLambertMaterial({ color: 0xcbd5e1 });
  const brakeMat = new THREE.MeshLambertMaterial({
    color: 0xcc1e1e,
    emissive: 0xff2222,
    emissiveIntensity: 1.8,
  });

  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.56, 1.08), frameMat);
  engine.position.set(0, 0.56, 0);
  root.add(engine);

  // Sculpted sport tank
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.36, 0.78), bodyMat);
  tank.position.set(0, 0.98, -0.2);
  tank.rotation.x = 0.18;
  root.add(tank);
  bodyMeshes.push(tank);

  // Twin sport fairings
  [-0.27, 0.27].forEach((x) => {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.52), bodyMat);
    f.position.set(x, 0.82, -0.42);
    f.rotation.x = 0.22;
    root.add(f);
    bodyMeshes.push(f);
  });

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.14, 0.72), frameMat);
  seat.position.set(0, 0.88, 0.44);
  root.add(seat);

  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.48), bodyMat);
  tail.position.set(0, 0.98, 0.88);
  tail.rotation.x = -0.28;
  root.add(tail);
  bodyMeshes.push(tail);

  // USD Gold/Chrome Forks
  [-0.14, 0.14].forEach((x) => {
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.94, 6), chromeMat);
    fork.position.set(x, 0.76, -0.68);
    fork.rotation.x = 0.38;
    root.add(fork);
  });

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.9, 6), frameMat);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(0, 1.18, -0.46);
  root.add(bar);

  const hl = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.16, 0.1),
    new THREE.MeshBasicMaterial({ color: 0xf4faff })
  );
  hl.position.set(0, 0.98, -0.84);
  root.add(hl);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.08, 0.06), brakeMat);
  tl.position.set(0, 1.01, 1.1);
  root.add(tl);

  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 1.02, 7), chromeMat);
  exhaust.rotation.x = Math.PI / 2 - 0.22;
  exhaust.position.set(0.29, 0.48, 0.44);
  root.add(exhaust);

  const wFront = makeDetailedWheel(0.36, 0.19, 0x3b424d, 0xf59e0b, true);
  wFront.pivot.position.set(0, 0.36, -0.88);
  const wRear = makeDetailedWheel(0.37, 0.25, 0x3b424d, 0xf59e0b, true);
  wRear.pivot.position.set(0, 0.37, 0.84);
  root.add(wFront.pivot, wRear.pivot);

  return {
    root,
    bodyMesh: bodyMeshes,
    brakeMat,
    wheels: [wFront.spin, wRear.spin],
    frontWheelPivots: [wFront.pivot],
    halfW: 0.56,
    halfL: 1.25,
    isBike: true,
  };
}

export function buildRickshaw(shadowTex: THREE.Texture, paintColor = 0x226a47): VehicleRig {
  const root = new THREE.Group();
  const bodyMeshes: THREE.Mesh[] = [];
  addContactShadow(root, shadowTex, 2.25, 3.5);

  const greenMat = new THREE.MeshLambertMaterial({ color: paintColor });
  const yellowMat = new THREE.MeshLambertMaterial({ color: 0xe8b22e });
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x1a221d });
  const glassMat = new THREE.MeshLambertMaterial({
    color: 0x142230,
    transparent: true,
    opacity: 0.72,
  });
  const brakeMat = new THREE.MeshLambertMaterial({
    color: 0xc81e1e,
    emissive: 0xff2222,
    emissiveIntensity: 1.4,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.44, 2.62), yellowMat);
  base.position.set(0, 0.48, 0.08);
  root.add(base);

  const rear = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.54, 1.56), greenMat);
  rear.position.set(0, 0.88, 0.58);
  root.add(rear);
  bodyMeshes.push(rear);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.84, 0.68), greenMat);
  nose.position.set(0, 0.76, -0.95);
  root.add(nose);
  bodyMeshes.push(nose);

  const shield = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.58, 0.06), glassMat);
  shield.position.set(0, 1.4, -0.78);
  shield.rotation.x = -0.18;
  root.add(shield);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.2, 2.2), canopyMat);
  roof.position.set(0, 1.84, 0.25);
  root.add(roof);

  const poleGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.04, 4);
  [
    [-0.65, -0.74],
    [0.65, -0.74],
    [-0.65, 1.24],
    [0.65, 1.24],
  ].forEach(([x, z]) => {
    const p = new THREE.Mesh(poleGeo, yellowMat);
    p.position.set(x, 1.38, z);
    root.add(p);
  });

  const hl = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 6, 5),
    new THREE.MeshBasicMaterial({ color: 0xfff6d8 })
  );
  hl.position.set(0, 0.68, -1.31);
  root.add(hl);

  [-0.52, 0.52].forEach((x) => {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.13, 0.05), brakeMat);
    tl.position.set(x, 0.62, 1.4);
    root.add(tl);
  });

  const wFront = makeDetailedWheel(0.26, 0.18, 0x9aa4b2, 0xc92a2a, false);
  wFront.pivot.position.set(0, 0.26, -0.96);
  const wRL = makeDetailedWheel(0.26, 0.18, 0x9aa4b2, 0xc92a2a, false);
  wRL.pivot.position.set(-0.68, 0.26, 0.88);
  const wRR = makeDetailedWheel(0.26, 0.18, 0x9aa4b2, 0xc92a2a, false);
  wRR.pivot.position.set(0.68, 0.26, 0.88);
  root.add(wFront.pivot, wRL.pivot, wRR.pivot);

  return {
    root,
    bodyMesh: bodyMeshes,
    brakeMat,
    wheels: [wFront.spin, wRL.spin, wRR.spin],
    frontWheelPivots: [wFront.pivot],
    halfW: 0.82,
    halfL: 1.48,
  };
}

export function buildNpcVehicle(
  shadowTex: THREE.Texture,
  kind: 'sedan' | 'police' | 'mafia' | 'rickshaw',
  colorHex = 0x7c7f85
): VehicleRig {
  if (kind === 'rickshaw') return buildRickshaw(shadowTex, 0x226341);

  const root = new THREE.Group();
  const isSuv = kind === 'mafia';
  const w = isSuv ? 2.15 : 1.92;
  const l = isSuv ? 4.88 : 4.42;
  const h = isSuv ? 0.85 : 0.62;
  addContactShadow(root, shadowTex, w + 1.0, l + 1.2);

  const bodyMat = new THREE.MeshLambertMaterial({
    color: kind === 'police' ? 0xe8edf4 : kind === 'mafia' ? 0x101318 : colorHex,
  });
  const glassMat = new THREE.MeshLambertMaterial({ color: 0x09101d });
  const brakeMat = new THREE.MeshLambertMaterial({
    color: 0xc91e1e,
    emissive: 0xff2222,
    emissiveIntensity: 1.8,
  });

  const lower = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), bodyMat);
  lower.position.set(0, 0.36 + h / 2, 0);
  root.add(lower);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.24, isSuv ? 0.68 : 0.52, isSuv ? 2.72 : 2.15),
    glassMat
  );
  cabin.position.set(0, 0.36 + h + (isSuv ? 0.3 : 0.24), isSuv ? 0.28 : 0.15);
  root.add(cabin);

  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(w - 0.28, 0.08, isSuv ? 2.55 : 1.72),
    kind === 'police' ? new THREE.MeshLambertMaterial({ color: 0x173a7a }) : bodyMat
  );
  roofCap.position.set(0, 0.36 + h + (isSuv ? 0.66 : 0.52), isSuv ? 0.28 : 0.15);
  root.add(roofCap);

  let lightBarRed: THREE.MeshBasicMaterial | undefined;
  let lightBarBlue: THREE.MeshBasicMaterial | undefined;

  if (kind === 'police') {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, 0.18, l * 0.92),
      new THREE.MeshLambertMaterial({ color: 0x1d4ed8 })
    );
    stripe.position.set(0, 0.68, 0);
    root.add(stripe);

    lightBarRed = new THREE.MeshBasicMaterial({ color: 0xff2a3c });
    lightBarBlue = new THREE.MeshBasicMaterial({ color: 0x2f8cff });
    const redBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.28), lightBarRed);
    redBox.position.set(-0.34, 0.36 + h + 0.64, 0.08);
    const blueBox = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.28), lightBarBlue);
    blueBox.position.set(0.34, 0.36 + h + 0.64, 0.08);
    root.add(redBox, blueBox);
  } else if (kind === 'mafia') {
    lightBarRed = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
    const grilleBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.09, 0.08), lightBarRed);
    grilleBar.position.set(0, 0.72, -l / 2 - 0.02);
    root.add(grilleBar);
  }

  const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff7e2 });
  [-w * 0.34, w * 0.34].forEach((x) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.14, 0.06), hlMat);
    hl.position.set(x, 0.72, -l / 2 - 0.01);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.06), brakeMat);
    tl.position.set(x, 0.74, l / 2 + 0.01);
    root.add(hl, tl);
  });

  const wheels: THREE.Object3D[] = [];
  const frontWheelPivots: THREE.Object3D[] = [];
  const wr = isSuv ? 0.39 : 0.33;
  const wz = isSuv ? 1.52 : 1.32;
  [
    [-w / 2 + 0.02, -wz, true],
    [w / 2 - 0.02, -wz, true],
    [-w / 2 + 0.02, wz, false],
    [w / 2 - 0.02, wz, false],
  ].forEach(([x, z, isFront]) => {
    const wheel = makeDetailedWheel(wr, 0.24, kind === 'mafia' ? 0x2c3038 : 0x9aa4b2, 0xc92a2a, false);
    wheel.pivot.position.set(x as number, wr, z as number);
    root.add(wheel.pivot);
    wheels.push(wheel.spin);
    if (isFront) frontWheelPivots.push(wheel.pivot);
  });

  return {
    root,
    brakeMat,
    wheels,
    frontWheelPivots,
    lightBarRed,
    lightBarBlue,
    halfW: w * 0.52,
    halfL: l * 0.52,
  };
}

/**
 * Refined capsule-based articulated character rig for natural human silhouettes.
 */
export function buildCharacterRig(
  shadowTex: THREE.Texture,
  id: CharacterId | 'ped',
  primaryColor = 0x1a1d22,
  secondaryColor = 0x26354a,
  skinColor = 0x9e7456
): CharacterRig {
  const root = new THREE.Group();
  addContactShadow(root, shadowTex, 0.96, 0.96);

  const jacketMat = new THREE.MeshLambertMaterial({ color: primaryColor });
  const pantsMat = new THREE.MeshLambertMaterial({ color: secondaryColor });
  const skinMat = new THREE.MeshLambertMaterial({ color: skinColor });
  const shoeMat = new THREE.MeshLambertMaterial({ color: 0x181512 });
  const hairMat = new THREE.MeshLambertMaterial({ color: id === 'sara' ? 0x1a2638 : 0x110f0d });

  const legGeo = new THREE.CapsuleGeometry(0.095, 0.62, 3, 6);
  const shoeGeo = new THREE.BoxGeometry(0.17, 0.11, 0.28);
  const sleeveGeo = new THREE.CapsuleGeometry(0.072, 0.44, 3, 6);
  const handGeo = new THREE.SphereGeometry(0.064, 5, 4);

  const makeLeg = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 0.88, 0);
    const legMesh = new THREE.Mesh(legGeo, pantsMat);
    legMesh.position.y = -0.39;
    const shoe = new THREE.Mesh(shoeGeo, shoeMat);
    shoe.position.set(0, -0.81, -0.04);
    g.add(legMesh, shoe);
    root.add(g);
    return g;
  };

  const makeArm = (x: number) => {
    const g = new THREE.Group();
    g.position.set(x, 1.42, 0);
    const sleeve = new THREE.Mesh(sleeveGeo, jacketMat);
    sleeve.position.y = -0.25;
    const hand = new THREE.Mesh(handGeo, skinMat);
    hand.position.y = -0.54;
    g.add(sleeve, hand);
    root.add(g);
    return g;
  };

  const leftLeg = makeLeg(-0.125);
  const rightLeg = makeLeg(0.125);
  const leftArm = makeArm(-0.295);
  const rightArm = makeArm(0.295);

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.22, id === 'sara' ? 0.36 : 0.26, 4, 8),
    jacketMat
  );
  torso.scale.set(1.06, 1, 0.72);
  torso.position.y = id === 'sara' ? 1.12 : 1.18;
  root.add(torso);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.14, 0.042, 4, 8).rotateX(Math.PI / 2),
    jacketMat
  );
  collar.position.set(0, 1.47, 0.01);
  root.add(collar);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.66, 0);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 8, 6), skinMat);
  head.scale.set(0.95, 1.08, 0.98);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hair.position.set(0, 0.025, 0.01);
  hair.rotation.x = -0.2;
  headGroup.add(head, hair);

  if (id === 'raza') {
    const hoodBack = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), jacketMat);
    hoodBack.scale.set(1, 0.7, 0.75);
    hoodBack.position.set(0, -0.14, 0.11);
    headGroup.add(hoodBack);
  }
  root.add(headGroup);

  return {
    root,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    torso,
    headGroup,
    setOutfit: (primary: number, secondary: number) => {
      jacketMat.color.setHex(primary);
      pantsMat.color.setHex(secondary);
    },
  };
}

export function buildVehicleById(
  vehicleId: VehicleId,
  shadowTex: THREE.Texture,
  paintHex: string,
  underglowHex: string
): VehicleRig {
  const colorNum = new THREE.Color(paintHex).getHex();
  switch (vehicleId) {
    case 'ev_gt':
      return buildEvGt(shadowTex, colorNum, underglowHex);
    case 'bike':
      return buildHeavyBike(shadowTex, colorNum);
    case 'rickshaw':
      return buildRickshaw(shadowTex, colorNum);
    case 'gtr':
    default:
      return buildGtrCoupe(shadowTex, colorNum, underglowHex);
  }
}

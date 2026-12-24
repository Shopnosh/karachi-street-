import * as THREE from 'three';
import type { TextureBundle } from './textures';
import type { BuildingCollider, GameLandmark } from './types';

export interface CityBuildResult {
  group: THREE.Group;
  colliders: BuildingCollider[];
  landmarks: GameLandmark[];
  roads: { x1: number; z1: number; x2: number; z2: number; w: number }[];
  roadMat: THREE.MeshStandardMaterial;
  landmarkMeshes: Map<string, THREE.Group>;
  stringBulbMat: THREE.MeshBasicMaterial;
  streetLightGlows: THREE.MeshBasicMaterial[];
  seaMesh: THREE.Mesh;
  skyDome: THREE.Mesh;
}

export const CITY_ROADS: { x1: number; z1: number; x2: number; z2: number; w: number }[] = [
  { x1: 0, z1: 120, x2: 0, z2: -220, w: 20 },
  { x1: -195, z1: -162, x2: 155, z2: -162, w: 14 },
  { x1: -195, z1: -110, x2: 155, z2: -110, w: 13 },
  { x1: -195, z1: -35, x2: 155, z2: -35, w: 14 },
  { x1: -175, z1: 120, x2: -175, z2: -220, w: 18 },
  { x1: 130, z1: 120, x2: 130, z2: -220, w: 16 },
  { x1: -210, z1: 105, x2: 180, z2: 105, w: 18 },
];

export const CITY_LANDMARKS: GameLandmark[] = [
  { id: 'lm_chai', type: 'chai', name: 'Chai Dhaba', x: -13.5, z: -12, radius: 9 },
  { id: 'lm_garage', type: 'garage', name: 'Ustaad Garage', x: 15.5, z: -56, radius: 10 },
  { id: 'lm_ev', type: 'ev', name: 'Solar EV Hub', x: 15, z: -128, radius: 11 },
  { id: 'lm_safe', type: 'safehouse', name: 'Sea View Safehouse', x: 130, z: 95, radius: 12 },
];

function collectFestoonStringLights(
  parent: THREE.Group,
  zPos: number,
  spanX: number,
  height: number,
  bulbMatrices: THREE.Matrix4[],
  wireMat: THREE.LineBasicMaterial,
  offsetX = 0,
  offsetZ = 0,
  rotated = false
) {
  const pts: THREE.Vector3[] = [];
  const segs = 10;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const localX = -spanX / 2 + t * spanX;
    const sag = Math.sin(t * Math.PI) * 1.45;
    const y = height - sag;
    pts.push(new THREE.Vector3(localX, y, rotated ? 0 : zPos));
    if (i > 0 && i < segs) {
      const m = new THREE.Matrix4();
      const wx = rotated ? offsetX : localX;
      const wz = rotated ? offsetZ + localX : zPos;
      m.makeTranslation(wx, y - 0.14, wz);
      bulbMatrices.push(m);
    }
  }
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat);
  if (rotated) {
    line.position.set(offsetX, 0, offsetZ);
    line.rotation.y = Math.PI / 2;
  }
  parent.add(line);
}

function addStreetLamp(
  parent: THREE.Group,
  x: number,
  z: number,
  sideDir: number,
  poleMat: THREE.Material,
  glowMat: THREE.MeshBasicMaterial,
  haloMat: THREE.SpriteMaterial,
  wetPoolWarmTex: THREE.Texture,
  withExtras: boolean
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 8.6, 6), poleMat);
  pole.position.y = 4.3;
  const arm = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.11, 0.12), poleMat);
  arm.position.set(sideDir * 1.2, 8.45, 0);
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.14, 0.36), glowMat);
  lamp.position.set(sideDir * 2.25, 8.32, 0);
  g.add(pole, arm, lamp);

  if (withExtras) {
    const halo = new THREE.Sprite(haloMat);
    halo.position.set(sideDir * 2.25, 8.15, 0);
    halo.scale.set(5.2, 5.2, 1);

    const puddle = new THREE.Mesh(
      new THREE.PlaneGeometry(11.0, 15.0),
      new THREE.MeshBasicMaterial({
        map: wetPoolWarmTex,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    puddle.rotation.x = -Math.PI / 2;
    puddle.position.set(sideDir * 3.8, 0.055, 0);
    g.add(halo, puddle);
  }
  parent.add(g);
}

function addPalmTree(parent: THREE.Group, x: number, z: number, scale = 1) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.scale.setScalar(scale);

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x56412f, roughness: 0.92 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x204d2d,
    roughness: 0.85,
    side: THREE.DoubleSide,
  });

  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.32, 6.6, 8), trunkMat);
  trunk.position.y = 3.3;
  trunk.rotation.z = 0.08;
  trunk.castShadow = true;
  g.add(trunk);

  for (let i = 0; i < 7; i++) {
    const angle = (i / 7) * Math.PI * 2;
    const frond = new THREE.Mesh(new THREE.ConeGeometry(0.58, 3.4, 4), leafMat);
    frond.position.set(Math.cos(angle) * 1.2 + 0.25, 6.45, Math.sin(angle) * 1.2);
    frond.rotation.z = Math.cos(angle) * 1.2;
    frond.rotation.x = Math.sin(angle) * 1.2;
    g.add(frond);
  }
  parent.add(g);
}

function addThelaCart(parent: THREE.Group, x: number, z: number, rotY = 0, haloMat: THREE.SpriteMaterial) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b472a, roughness: 0.9 });
  const tarp = new THREE.MeshStandardMaterial({ color: 0xb83726, roughness: 0.82 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x9aa4b2, metalness: 0.7, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.86, 2.08), wood);
  body.position.y = 0.74;
  // Glass display counter + stacked fruit/snack boxes
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(0.9, 0.44, 1.45),
    new THREE.MeshPhysicalMaterial({ color: 0xffe4b8, transparent: true, opacity: 0.52, roughness: 0.1 })
  );
  glass.position.set(0, 1.38, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 2.28), tarp);
  top.position.y = 2.12;
  [
    [-0.58, -0.94],
    [0.58, -0.94],
    [-0.58, 0.94],
    [0.58, 0.94],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.02, 5), metal);
    p.position.set(px, 1.6, pz);
    g.add(p);
  });
  const warmLamp = new THREE.Mesh(
    new THREE.SphereGeometry(0.11, 6, 6),
    new THREE.MeshBasicMaterial({ color: 0xffe49e })
  );
  warmLamp.position.set(0, 1.94, 0);
  const glow = new THREE.Sprite(haloMat);
  glow.position.set(0, 1.94, 0);
  glow.scale.set(2.4, 2.4, 1);

  // Two cart wheels
  const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 12).rotateZ(Math.PI / 2);
  [-0.64, 0.64].forEach((wx) => {
    const w = new THREE.Mesh(wheelGeo, metal);
    w.position.set(wx, 0.32, 0.2);
    g.add(w);
  });

  g.add(body, glass, top, warmLamp, glow);
  parent.add(g);
}

export function buildKarachiCity(textures: TextureBundle): CityBuildResult {
  const group = new THREE.Group();
  const colliders: BuildingCollider[] = [];
  const landmarkMeshes = new Map<string, THREE.Group>();
  const streetLightGlows: THREE.MeshBasicMaterial[] = [];

  // Atmospheric gradient Night Sky Dome (deep navy -> glowing Karachi city haze)
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(520, 28, 18),
    new THREE.MeshBasicMaterial({
      map: textures.skyDome,
      side: THREE.BackSide,
      fog: false,
    })
  );
  group.add(skyDome);

  // Extended urban ground
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.85, metalness: 0.1 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.receiveShadow = true;
  group.add(ground);

  // Clifton Beach sand strip & Arabian Sea
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 75),
    new THREE.MeshStandardMaterial({ color: 0x4f4536, roughness: 0.95 })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0.015, 152);
  group.add(sand);

  const seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 520),
    new THREE.MeshPhysicalMaterial({
      color: 0x071426,
      roughness: 0.12,
      metalness: 0.55,
      clearcoat: 1,
    })
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -0.05, 440);
  group.add(seaMesh);

  // Ultra-realistic Wet Asphalt Road with Bump & Mirror-Puddle Roughness Map!
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.roadAlbedo,
    roughnessMap: textures.roadRoughness,
    bumpMap: textures.roadBump,
    bumpScale: 0.035,
    roughness: 0.42,
    metalness: 0.36,
    envMapIntensity: 1.4,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const r of CITY_ROADS) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const roadMesh = new THREE.Mesh(new THREE.PlaneGeometry(r.w, len), roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.rotation.z = angle;
    roadMesh.position.set((r.x1 + r.x2) / 2, 0.04, (r.z1 + r.z2) / 2);
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // Sidewalks lining Shahrah-e-Faisal
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: textures.sidewalkAlbedo,
    roughness: 0.65,
    metalness: 0.12,
  });
  [-13.5, 13.5].forEach((x) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(7, 0.24, 340), sidewalkMat);
    sw.position.set(x, 0.12, -50);
    sw.receiveShadow = true;
    group.add(sw);
  });

  const acMat = new THREE.MeshStandardMaterial({ color: 0x727880, roughness: 0.62, metalness: 0.35 });
  const signPostMat = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.5, metalness: 0.72 });
  const haloMatWarm = new THREE.SpriteMaterial({
    map: textures.bulbHalo,
    color: 0xffd078,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.72,
  });
  const haloMatCool = new THREE.SpriteMaterial({
    map: textures.bulbHalo,
    color: 0x99dcff,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    opacity: 0.52,
  });

  const addBuilding = (
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    facadeTex: THREE.Texture,
    skipCollider = false,
    isTower = false
  ) => {
    const bMat = new THREE.MeshStandardMaterial({
      map: facadeTex,
      roughness: isTower ? 0.35 : 0.76,
      metalness: isTower ? 0.55 : 0.1,
      emissive: new THREE.Color(isTower ? 0x1b2d4a : 0x14110e),
      emissiveMap: facadeTex,
      emissiveIntensity: isTower ? 0.85 : 0.42,
    });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x202329, roughness: 0.9 });
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [
      bMat,
      bMat,
      roofMat,
      roofMat,
      bMat,
      bMat,
    ]);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);

    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.35, 0.55, d + 0.35), roofMat);
    parapet.position.set(x, h + 0.28, z);
    group.add(parapet);

    if (isTower) {
      // Aviation warning red beacon atop skyscraper
      const redOrb = new THREE.Mesh(
        new THREE.SphereGeometry(0.45, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xff2b3a })
      );
      redOrb.position.set(x, h + 3.2, z);
      const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 3.0, 5), signPostMat);
      antenna.position.set(x, h + 1.5, z);
      group.add(antenna, redOrb);
    }

    if (!skipCollider) {
      colliders.push({
        x,
        z,
        w,
        d,
        minX: x - w / 2,
        maxX: x + w / 2,
        minZ: z - d / 2,
        maxZ: z + d / 2,
      });
    }
  };

  // Backlit Shopfront Signboard + Optional Awning + Wet Road Reflection Pool
  const addShopFront = (
    tex: THREE.Texture,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    awningTex: THREE.Texture | null,
    isWarm: boolean
  ) => {
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.rotation.y = rotY;

    // Backlit glowing metal lightbox frame
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.22),
      new THREE.MeshStandardMaterial({ color: 0x161920, roughness: 0.6 })
    );
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.13;
    fg.add(frame, face);

    if (awningTex) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.4, 0.1, 2.35),
        new THREE.MeshStandardMaterial({ map: awningTex, roughness: 0.85 })
      );
      awning.position.set(0, -1.25, 1.15);
      awning.rotation.x = 0.28;
      fg.add(awning);
    }
    group.add(fg);

    // Subtle colored light splash reflected across the wet street puddles!
    const roadX = x > 0 ? x - 6.5 : x + 6.5;
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(9.5, 12.5),
      new THREE.MeshBasicMaterial({
        map: isWarm ? textures.wetPoolWarm : textures.wetPoolCool,
        transparent: true,
        opacity: isWarm ? 0.56 : 0.46,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(roadX, 0.056, z);
    group.add(pool);
  };

  // --- HERO SHAHRAH-E-FAISAL CORRIDOR ---
  const heroLeftZ = [34, 14, -6, -24, -56, -78, -134, -188];
  const heroRightZ = [34, 12, -8, -26, -56, -80, -136, -188];

  heroLeftZ.forEach((z, i) => {
    const h = 15 + (i % 3) * 5;
    const x = -22.5;
    addBuilding(x, z, 13, h, 16, textures.buildingFacades[i % textures.buildingFacades.length]);
    // AC units + piping detail
    [5.2, 8.6].forEach((ay, k) => {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 1.08), acMat);
      ac.position.set(x + 6.75, ay, z + (k === 0 ? 3.2 : -3.0));
      group.add(ac);
    });
  });

  heroRightZ.forEach((z, i) => {
    const h = 16 + ((i + 1) % 3) * 5.5;
    const x = 22.5;
    addBuilding(x, z, 13, h, 16, textures.buildingFacades[(i + 2) % textures.buildingFacades.length]);
    [5.6, 9.2].forEach((ay, k) => {
      const ac = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.72, 1.08), acMat);
      ac.position.set(x - 6.75, ay, z + (k === 0 ? -2.8 : 3.2));
      group.add(ac);
    });
  });

  // Exact iconic glowing shopfronts matching the user's screenshot!
  addShopFront(textures.shopSigns.shahrah, -15.9, 4.1, 1.5, 6.6, 2.1, Math.PI / 2, textures.awningStripesBlue, false);
  addShopFront(textures.shopSigns.chai, -15.9, 4.1, -6.5, 6.4, 2.1, Math.PI / 2, textures.awningStripesOrange, true);
  addShopFront(textures.shopSigns.mobile, -15.9, 4.1, -14.2, 5.8, 2.0, Math.PI / 2, textures.awningStripesBlue, false);
  addShopFront(textures.shopSigns.biryani, -15.9, 4.1, -24.5, 6.4, 2.1, Math.PI / 2, textures.awningStripesRed, true);

  addShopFront(textures.shopSigns.supermart, 15.9, 4.1, -5.5, 6.6, 2.1, -Math.PI / 2, textures.awningStripesRed, true);
  addShopFront(textures.shopSigns.mobile, 15.9, 4.1, -16.5, 5.6, 1.9, -Math.PI / 2, textures.awningStripesBlue, false);
  addShopFront(textures.shopSigns.garage, 15.9, 4.2, -56, 7.2, 2.2, -Math.PI / 2, textures.awningStripesOrange, true);
  addShopFront(textures.shopSigns.ev, 15.9, 4.2, -132, 7.0, 2.2, -Math.PI / 2, null, false);

  // Port Road overhead gantry
  const portSignG = new THREE.Group();
  portSignG.position.set(0, 0, -150);
  const gPoleL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 9.0, 8), signPostMat);
  gPoleL.position.set(-10.5, 4.5, 0);
  const gPoleR = gPoleL.clone();
  gPoleR.position.x = 10.5;
  const gBar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.36, 0.36), signPostMat);
  gBar.position.set(0, 8.7, 0);
  portSignG.add(gPoleL, gPoleR, gBar);
  const pFace = new THREE.Mesh(
    new THREE.PlaneGeometry(9.8, 2.7),
    new THREE.MeshBasicMaterial({ map: textures.shopSigns.port })
  );
  pFace.position.set(0, 8.9, 0.25);
  portSignG.add(pFace);
  group.add(portSignG);

  // Batched InstancedMesh for ALL warm Edison string lights (1 draw call instead of 200+!)
  const stringBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x161920 });
  const bulbMatrices: THREE.Matrix4[] = [];
  for (let z = 14; z >= -142; z -= 14) {
    collectFestoonStringLights(group, z, 31, 9.2 - (z % 2 === 0 ? 0 : 0.4), bulbMatrices, wireMat);
  }
  for (let x = -28; x >= -145; x -= 18) {
    collectFestoonStringLights(group, 0, 18, 7.8, bulbMatrices, wireMat, x, -162, true);
  }
  const bulbGeo = new THREE.SphereGeometry(0.14, 5, 4);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, stringBulbMat, bulbMatrices.length);
  bulbMatrices.forEach((m, idx) => bulbInst.setMatrixAt(idx, m));
  bulbInst.instanceMatrix.needsUpdate = true;
  bulbInst.computeBoundingSphere();
  group.add(bulbInst);

  // Street lamps (halos & puddle reflections concentrated along hero vista to save fill-rate!)
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
  streetLightGlows.push(lampGlowMat);
  for (let z = 20; z >= -190; z -= 28) {
    const heroZone = z >= -95;
    addStreetLamp(group, -11.2, z, 1, signPostMat, lampGlowMat, haloMatWarm, textures.wetPoolWarm, heroZone);
    addStreetLamp(group, 11.2, z - 14, -1, signPostMat, lampGlowMat, haloMatWarm, textures.wetPoolWarm, heroZone);
  }

  // Street food thela carts with hanging lanterns
  addThelaCart(group, -12.4, -10.5, Math.PI / 2, haloMatWarm);
  addThelaCart(group, 12.4, -12.5, -Math.PI / 2, haloMatWarm);
  addThelaCart(group, -12.4, -66, Math.PI / 2, haloMatWarm);

  // Chai Dhaba outdoor wooden tea table & cool glow outside Super Mart
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.85 });
  const teaTable = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.0), tableMat);
  teaTable.position.set(-13.2, 0.58, -5.2);
  group.add(teaTable);

  const martDoorHalo = new THREE.Sprite(haloMatCool);
  martDoorHalo.position.set(14.6, 2.4, -5.5);
  martDoorHalo.scale.set(5.2, 5.2, 1);
  group.add(martDoorHalo);

  // Rooftop sponsor billboards high above avenue
  const addBillboard = (tex: THREE.Texture, x: number, y: number, z: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.y = rotY;
    const frame = new THREE.Mesh(
      new THREE.BoxGeometry(12.2, 5.4, 0.36),
      new THREE.MeshStandardMaterial({ color: 0x161a22, roughness: 0.7 })
    );
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 4.8),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.22;
    bg.add(frame, face);
    group.add(bg);
  };
  addBillboard(textures.billboardTex[1], -15, 21, -62, 0.16);
  addBillboard(textures.billboardTex[0], 17, 23, -95, -0.2);
  addBillboard(textures.billboardTex[2], 0, 26, -198, 0);

  // Illuminated Tall Karachi Skyline Towers fading into atmospheric horizon
  const towerPositions: [number, number, number, number, number][] = [
    [-36, -242, 28, 76, 26],
    [18, -264, 30, 96, 28],
    [68, -236, 24, 68, 24],
    [-95, -244, 26, 62, 24],
    [130, -252, 28, 82, 28],
    [-165, -250, 32, 72, 28],
    [175, -185, 24, 56, 24],
    [0, -305, 44, 118, 36],
  ];
  for (const [x, z, w, h, d] of towerPositions) {
    addBuilding(x, z, w, h, d, textures.towerFacade, true, true);
  }

  // City blocks across West Bazaar, Central & East
  const blockDefs: [number, number, number, number, number][] = [
    [-64, -72, 38, 16, 38],
    [-122, -72, 42, 14, 38],
    [-64, -135, 42, 13, 22],
    [-122, -135, 38, 12, 22],
    [-64, -190, 44, 18, 26],
    [-122, -190, 38, 15, 26],
    [-64, 20, 44, 16, 52],
    [-122, 20, 40, 14, 52],
    [64, -72, 44, 18, 38],
    [64, -136, 44, 14, 24],
    [64, -190, 44, 20, 26],
    [64, 20, 42, 16, 52],
    [164, -72, 28, 17, 42],
    [164, -135, 28, 15, 24],
    [164, 22, 28, 14, 56],
    [-212, -45, 28, 12, 54],
    [-212, 35, 28, 11, 58],
    [-212, -135, 28, 13, 46],
  ];
  blockDefs.forEach(([x, z, w, h, d], idx) => {
    addBuilding(x, z, w, h, d, textures.buildingFacades[idx % textures.buildingFacades.length]);
  });

  // Palm trees along Clifton Beach
  for (let x = -190; x <= 170; x += 28) {
    addPalmTree(group, x, 122, 0.92 + ((x * 13) % 3) * 0.12);
  }

  // Interactive Landmark Glow Rings
  const landmarkColors: Record<GameLandmark['type'], number> = {
    chai: 0xf5b942,
    garage: 0xfb7185,
    ev: 0x34d399,
    safehouse: 0x38bdf8,
  };
  for (const lm of CITY_LANDMARKS) {
    const lg = new THREE.Group();
    lg.position.set(lm.x, 0.08, lm.z);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.3, 32),
      new THREE.MeshBasicMaterial({
        color: landmarkColors[lm.type],
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    lg.add(ring);

    if (lm.type === 'ev') {
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.4, 4.2, 0.4),
        new THREE.MeshStandardMaterial({ color: 0x1a3f3a, metalness: 0.65, roughness: 0.38 })
      );
      post.position.set(3.2, 2.1, 0);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.28, 4.2),
        new THREE.MeshStandardMaterial({
          color: 0x0f766e,
          emissive: 0x10b981,
          emissiveIntensity: 0.45,
        })
      );
      canopy.position.set(0, 4.2, 0);
      lg.add(post, canopy);
    }

    group.add(lg);
    landmarkMeshes.set(lm.id, lg);
  }

  return {
    group,
    colliders,
    landmarks: CITY_LANDMARKS,
    roads: CITY_ROADS,
    roadMat,
    landmarkMeshes,
    stringBulbMat,
    streetLightGlows,
    seaMesh,
    skyDome,
  };
}

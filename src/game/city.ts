import * as THREE from 'three';
import type { TextureBundle } from './textures';
import type { BuildingCollider, GameLandmark } from './types';

export interface CullableEntry {
  obj: THREE.Object3D;
  x: number;
  z: number;
  maxDistSq: number;
}

export interface CityBuildResult {
  group: THREE.Group;
  colliders: BuildingCollider[];
  landmarks: GameLandmark[];
  roads: { x1: number; z1: number; x2: number; z2: number; w: number }[];
  roadMat: THREE.MeshPhongMaterial;
  landmarkMeshes: Map<string, THREE.Group>;
  stringBulbMat: THREE.MeshBasicMaterial;
  streetLightGlows: THREE.MeshBasicMaterial[];
  seaMesh: THREE.Mesh;
  skyDome: THREE.Mesh;
  cullableObjects: CullableEntry[];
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

// Build-time scratch math objects (zero runtime allocations)
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

const CULL_DIST_SQ = 180 * 180;
const TOWER_CULL_DIST_SQ = 420 * 420;

function collectFestoonStringLights(
  zPos: number,
  spanX: number,
  height: number,
  bulbMatrices: THREE.Matrix4[],
  wireVerts: number[],
  offsetX = 0,
  offsetZ = 0,
  rotated = false
) {
  const segs = 8;
  let prevX = 0;
  let prevY = 0;
  let prevZ = 0;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const localX = -spanX / 2 + t * spanX;
    const sag = Math.sin(t * Math.PI) * 1.45;
    const y = height - sag;
    const wx = rotated ? offsetX : localX;
    const wz = rotated ? offsetZ + localX : zPos;

    if (i > 0) {
      wireVerts.push(prevX, prevY, prevZ, wx, y, wz);
    }
    prevX = wx;
    prevY = y;
    prevZ = wz;

    if (i > 0 && i < segs) {
      const m = new THREE.Matrix4();
      m.makeTranslation(wx, y - 0.14, wz);
      bulbMatrices.push(m);
    }
  }
}

interface ThelaSharedAssets {
  wood: THREE.Material;
  tarp: THREE.Material;
  metal: THREE.Material;
  glass: THREE.Material;
  lampMat: THREE.Material;
  wheelGeo: THREE.BufferGeometry;
  poleGeo: THREE.BufferGeometry;
  lampGeo: THREE.BufferGeometry;
}

function addThelaCart(
  parent: THREE.Group,
  x: number,
  z: number,
  rotY: number,
  haloMat: THREE.SpriteMaterial,
  assets: ThelaSharedAssets,
  cullables: CullableEntry[]
) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rotY;
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.86, 2.08), assets.wood);
  body.position.y = 0.74;
  const glass = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.44, 1.45), assets.glass);
  glass.position.set(0, 1.38, 0);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.1, 2.28), assets.tarp);
  top.position.y = 2.12;
  [
    [-0.58, -0.94],
    [0.58, -0.94],
    [-0.58, 0.94],
    [0.58, 0.94],
  ].forEach(([px, pz]) => {
    const p = new THREE.Mesh(assets.poleGeo, assets.metal);
    p.position.set(px, 1.6, pz);
    g.add(p);
  });
  const warmLamp = new THREE.Mesh(assets.lampGeo, assets.lampMat);
  warmLamp.position.set(0, 1.94, 0);
  const glow = new THREE.Sprite(haloMat);
  glow.position.set(0, 1.94, 0);
  glow.scale.set(2.3, 2.3, 1);

  [-0.64, 0.64].forEach((wx) => {
    const w = new THREE.Mesh(assets.wheelGeo, assets.metal);
    w.position.set(wx, 0.32, 0.2);
    g.add(w);
  });

  g.add(body, glass, top, warmLamp, glow);
  g.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = true;
  });
  parent.add(g);
  cullables.push({ obj: g, x, z, maxDistSq: CULL_DIST_SQ });
}

export function buildKarachiCity(textures: TextureBundle): CityBuildResult {
  const group = new THREE.Group();
  const colliders: BuildingCollider[] = [];
  const landmarkMeshes = new Map<string, THREE.Group>();
  const streetLightGlows: THREE.MeshBasicMaterial[] = [];
  const cullableObjects: CullableEntry[] = [];

  // Atmospheric gradient Night Sky Dome (low-poly sphere, no shadows)
  const skyDome = new THREE.Mesh(
    new THREE.SphereGeometry(520, 14, 8),
    new THREE.MeshBasicMaterial({
      map: textures.skyDome,
      side: THREE.BackSide,
      fog: false,
    })
  );
  skyDome.castShadow = false;
  skyDome.receiveShadow = false;
  group.add(skyDome);

  // Extended urban ground (receives only the player's 1024x1024 PCFSoft shadow)
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 1400),
    new THREE.MeshLambertMaterial({ color: 0x242a34 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  ground.castShadow = false;
  ground.receiveShadow = true;
  group.add(ground);

  // Clifton Beach sand strip & Arabian Sea
  const sand = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 75),
    new THREE.MeshLambertMaterial({ color: 0x73634b })
  );
  sand.rotation.x = -Math.PI / 2;
  sand.position.set(0, 0.015, 152);
  sand.castShadow = false;
  sand.receiveShadow = false;
  group.add(sand);

  const seaMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 520),
    new THREE.MeshLambertMaterial({ color: 0x153659 })
  );
  seaMesh.rotation.x = -Math.PI / 2;
  seaMesh.position.set(0, -0.05, 440);
  seaMesh.castShadow = false;
  seaMesh.receiveShadow = false;
  group.add(seaMesh);

  // Clifton Beach coastal promenade wall & crisp shoreline foam
  const seaWall = new THREE.Mesh(
    new THREE.BoxGeometry(420, 0.52, 1.4),
    new THREE.MeshLambertMaterial({ color: 0x62666e })
  );
  seaWall.position.set(-15, 0.26, 114.6);
  seaWall.castShadow = false;
  seaWall.receiveShadow = false;
  group.add(seaWall);

  const seaFoam = new THREE.Mesh(
    new THREE.PlaneGeometry(1400, 6.5),
    new THREE.MeshBasicMaterial({ color: 0xcbe8ff, transparent: true, opacity: 0.42, depthWrite: false })
  );
  seaFoam.rotation.x = -Math.PI / 2;
  seaFoam.position.set(0, 0.025, 184);
  group.add(seaFoam);

  // Realistic Bump-Mapped Asphalt Roads with subtle specular sheen (ultra-fast Phong shader)
  const roadMat = new THREE.MeshPhongMaterial({
    map: textures.roadAlbedo,
    bumpMap: textures.roadBump,
    bumpScale: 0.04,
    specular: new THREE.Color(0x2d3542),
    shininess: 18,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  for (const r of CITY_ROADS) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const len = Math.hypot(dx, dz);
    const angle = Math.atan2(dx, dz);
    const isEastWest = Math.abs(dx) > Math.abs(dz);
    const geo = new THREE.PlaneGeometry(r.w, len);
    // Scale V coordinate proportionally to real road length so lane dashes stay crisp & uniform everywhere
    const uvAttr = geo.attributes.uv;
    const repeatY = Math.max(1, len / 24);
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setY(i, uvAttr.getY(i) * repeatY);
    }
    uvAttr.needsUpdate = true;

    const roadMesh = new THREE.Mesh(geo, roadMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.rotation.z = angle;
    roadMesh.position.set((r.x1 + r.x2) / 2, isEastWest ? 0.052 : 0.04, (r.z1 + r.z2) / 2);
    roadMesh.castShadow = false;
    roadMesh.receiveShadow = true;
    group.add(roadMesh);
  }

  // Clean unmarked asphalt Intersection Junction Pads (eliminates crossing yellow/white stripes!)
  const junctionMat = new THREE.MeshPhongMaterial({
    color: 0x313842,
    bumpMap: textures.roadBump,
    bumpScale: 0.035,
    specular: new THREE.Color(0x363f4d),
    shininess: 18,
  });
  const nsRoads = CITY_ROADS.filter((r) => Math.abs(r.z2 - r.z1) > Math.abs(r.x2 - r.x1));
  const ewRoads = CITY_ROADS.filter((r) => Math.abs(r.x2 - r.x1) > Math.abs(r.z2 - r.z1));
  for (const ns of nsRoads) {
    for (const ew of ewRoads) {
      const ix = ns.x1;
      const iz = ew.z1;
      const pad = new THREE.Mesh(
        new THREE.PlaneGeometry(ns.w + 0.4, ew.w + 0.4),
        junctionMat
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(ix, 0.055, iz);
      pad.castShadow = false;
      pad.receiveShadow = true;
      group.add(pad);
    }
  }

  // Sidewalks lining Shahrah-e-Faisal with raised Karachi yellow/slate concrete kerbs
  const sidewalkMat = new THREE.MeshLambertMaterial({
    map: textures.sidewalkAlbedo,
  });
  [-13.5, 13.5].forEach((x) => {
    const sw = new THREE.Mesh(new THREE.BoxGeometry(7, 0.24, 340), sidewalkMat);
    sw.position.set(x, 0.12, -50);
    sw.castShadow = false;
    sw.receiveShadow = false;
    group.add(sw);
  });

  // Painted concrete curb strips along Shahrah-e-Faisal road edges (between cross-streets)
  const curbYellowMat = new THREE.MeshLambertMaterial({ color: 0xd9a82b });
  const curbDarkMat = new THREE.MeshLambertMaterial({ color: 0x20252d });
  const curbGeo = new THREE.BoxGeometry(0.32, 0.26, 2.2);
  const curbYMatrices: THREE.Matrix4[] = [];
  const curbDMatrices: THREE.Matrix4[] = [];
  const medianSegs: [number, number][] = [
    [94, 18],
    [-25, 12],
    [-100, -45],
    [-152, -120],
    [-210, -172],
  ];
  for (const [zStart, zEnd] of medianSegs) {
    const zMin = Math.min(zStart, zEnd);
    const zMax = Math.max(zStart, zEnd);
    for (let z = zMin; z <= zMax; z += 2.25) {
      const isY = Math.abs(Math.round(z / 2.25)) % 2 === 0;
      [-10.0, 10.0].forEach((cx) => {
        _pos.set(cx, 0.13, z);
        _quat.identity();
        _scale.set(1, 1, 1);
        const m = new THREE.Matrix4().compose(_pos, _quat, _scale);
        if (isY) curbYMatrices.push(m);
        else curbDMatrices.push(m);
      });
    }
  }
  if (curbYMatrices.length > 0) {
    const imY = new THREE.InstancedMesh(curbGeo, curbYellowMat, curbYMatrices.length);
    curbYMatrices.forEach((m, i) => imY.setMatrixAt(i, m));
    imY.instanceMatrix.needsUpdate = true;
    group.add(imY);
  }
  if (curbDMatrices.length > 0) {
    const imD = new THREE.InstancedMesh(curbGeo, curbDarkMat, curbDMatrices.length);
    curbDMatrices.forEach((m, i) => imD.setMatrixAt(i, m));
    imD.instanceMatrix.needsUpdate = true;
    group.add(imD);
  }

  // Raised Shahrah-e-Faisal concrete center median islands + amber cat-eye reflectors (2 draw calls)
  const medianMat = new THREE.MeshLambertMaterial({ color: 0x3b4048 });
  const catEyeMat = new THREE.MeshBasicMaterial({ color: 0xffc845 });
  const catEyeGeo = new THREE.BoxGeometry(0.18, 0.04, 0.28);
  const catEyeMatrices: THREE.Matrix4[] = [];
  for (const [zStart, zEnd] of medianSegs) {
    const zMin = Math.min(zStart, zEnd);
    const zMax = Math.max(zStart, zEnd);
    const segLen = zMax - zMin;
    if (segLen < 8) continue;
    const midZ = (zMin + zMax) / 2;
    const island = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.22, segLen - 4), medianMat);
    island.position.set(0, 0.11, midZ);
    island.castShadow = false;
    island.receiveShadow = false;
    group.add(island);
    for (let z = zMin + 3; z <= zMax - 3; z += 5.5) {
      _pos.set(0, 0.23, z);
      _quat.identity();
      _scale.set(1, 1, 1);
      catEyeMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    }
  }
  if (catEyeMatrices.length > 0) {
    const catInst = new THREE.InstancedMesh(catEyeGeo, catEyeMat, catEyeMatrices.length);
    catEyeMatrices.forEach((m, i) => catInst.setMatrixAt(i, m));
    catInst.instanceMatrix.needsUpdate = true;
    group.add(catInst);
  }

  // Shared materials & InstancedMesh collectors (keeps draw calls well under 100!)
  const acMat = new THREE.MeshLambertMaterial({ color: 0x3b424c });
  const signPostMat = new THREE.MeshLambertMaterial({ color: 0x1c2028 });
  const shopFrameMat = new THREE.MeshLambertMaterial({ color: 0x161920 });
  const sharedRoofMat = new THREE.MeshLambertMaterial({ color: 0x202329 });
  const redBeaconMat = new THREE.MeshBasicMaterial({ color: 0xff2b3a });

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const acMatrices: THREE.Matrix4[] = [];
  const parapetMatrices: THREE.Matrix4[] = [];
  const antennaMatrices: THREE.Matrix4[] = [];
  const beaconMatrices: THREE.Matrix4[] = [];
  const lampPoleMatrices: THREE.Matrix4[] = [];
  const lampArmMatrices: THREE.Matrix4[] = [];
  const lampHeadMatrices: THREE.Matrix4[] = [];
  const palmTrunkMatrices: THREE.Matrix4[] = [];
  const palmFrondMatrices: THREE.Matrix4[] = [];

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
  const puddleMatWarm = new THREE.MeshBasicMaterial({
    map: textures.wetPoolWarm,
    transparent: true,
    opacity: 0.2,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const puddleMatCool = new THREE.MeshBasicMaterial({
    map: textures.wetPoolCool,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  // Cache 1 shared material per facade texture
  const facadeMatCache = new Map<THREE.Texture, THREE.MeshLambertMaterial>();
  const getFacadeMat = (tex: THREE.Texture, isTower: boolean) => {
    const existing = facadeMatCache.get(tex);
    if (existing) return existing;
    const mat = new THREE.MeshLambertMaterial({
      map: tex,
      emissive: new THREE.Color(isTower ? 0x324b75 : 0x2b231b),
      emissiveMap: tex,
      emissiveIntensity: isTower ? 1.12 : 0.72,
    });
    facadeMatCache.set(tex, mat);
    return mat;
  };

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
    const bMat = getFacadeMat(facadeTex, isTower);
    const mesh = new THREE.Mesh(unitBoxGeo, [
      bMat,
      bMat,
      sharedRoofMat,
      sharedRoofMat,
      bMat,
      bMat,
    ]);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, h / 2, z);
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.frustumCulled = true;
    group.add(mesh);

    cullableObjects.push({
      obj: mesh,
      x,
      z,
      maxDistSq: isTower ? TOWER_CULL_DIST_SQ : CULL_DIST_SQ,
    });

    // Parapet queued into single InstancedMesh
    _pos.set(x, h + 0.28, z);
    _quat.identity();
    _scale.set(w + 0.35, 0.55, d + 0.35);
    const pm = new THREE.Matrix4().compose(_pos, _quat, _scale);
    parapetMatrices.push(pm);

    if (isTower) {
      _pos.set(x, h + 1.5, z);
      _scale.set(1, 1, 1);
      antennaMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

      _pos.set(x, h + 3.2, z);
      beaconMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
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

  const awningMatCache = new Map<THREE.Texture, THREE.MeshLambertMaterial>();
  const getAwningMat = (tex: THREE.Texture) => {
    const ex = awningMatCache.get(tex);
    if (ex) return ex;
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    awningMatCache.set(tex, mat);
    return mat;
  };

  const addShopFront = (
    tex: THREE.Texture,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    rotY: number,
    awningTex: THREE.Texture | null,
    isWarm: boolean,
    withPool = false
  ) => {
    const fg = new THREE.Group();
    fg.position.set(x, y, z);
    fg.rotation.y = rotY;

    const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, h + 0.2, 0.22), shopFrameMat);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.13;
    fg.add(frame, face);

    if (awningTex) {
      const awning = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.4, 0.1, 2.35),
        getAwningMat(awningTex)
      );
      awning.position.set(0, -1.25, 1.15);
      awning.rotation.x = 0.28;
      fg.add(awning);
    }
    fg.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    });
    group.add(fg);
    cullableObjects.push({ obj: fg, x, z, maxDistSq: CULL_DIST_SQ });

    if (withPool) {
      const roadX = x > 0 ? x - 6.5 : x + 6.5;
      const pool = new THREE.Mesh(
        new THREE.PlaneGeometry(10, 13),
        isWarm ? puddleMatWarm : puddleMatCool
      );
      pool.rotation.x = -Math.PI / 2;
      pool.position.set(roadX, 0.056, z);
      pool.castShadow = false;
      pool.receiveShadow = false;
      group.add(pool);
      cullableObjects.push({ obj: pool, x: roadX, z, maxDistSq: CULL_DIST_SQ });
    }
  };

  // --- HERO SHAHRAH-E-FAISAL CORRIDOR ---
  const heroLeftZ = [34, 14, -6, -24, -56, -78, -134, -188];
  const heroRightZ = [34, 12, -8, -26, -56, -80, -136, -188];

  heroLeftZ.forEach((z, i) => {
    const h = 15 + (i % 3) * 5;
    const x = -22.5;
    addBuilding(x, z, 13, h, 16, textures.buildingFacades[i % textures.buildingFacades.length]);
    [5.6, 9.0].forEach((ay, k) => {
      _pos.set(x + 6.55, ay, z + (k === 0 ? 3.2 : -3.0));
      _quat.identity();
      _scale.set(0.42, 0.5, 0.86);
      acMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    });
  });

  heroRightZ.forEach((z, i) => {
    const h = 16 + ((i + 1) % 3) * 5.5;
    const x = 22.5;
    addBuilding(x, z, 13, h, 16, textures.buildingFacades[(i + 2) % textures.buildingFacades.length]);
    [5.8, 9.4].forEach((ay, k) => {
      _pos.set(x - 6.55, ay, z + (k === 0 ? -2.8 : 3.2));
      _quat.identity();
      _scale.set(0.42, 0.5, 0.86);
      acMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    });
  });

  // Iconic glowing shopfronts
  addShopFront(textures.shopSigns.shahrah, -15.9, 4.1, 1.5, 6.6, 2.1, Math.PI / 2, textures.awningStripesBlue, false, true);
  addShopFront(textures.shopSigns.chai, -15.9, 4.1, -6.5, 6.4, 2.1, Math.PI / 2, textures.awningStripesOrange, true, true);
  addShopFront(textures.shopSigns.mobile, -15.9, 4.1, -14.2, 5.8, 2.0, Math.PI / 2, textures.awningStripesBlue, false, false);
  addShopFront(textures.shopSigns.biryani, -15.9, 4.1, -24.5, 6.4, 2.1, Math.PI / 2, textures.awningStripesRed, true, false);

  addShopFront(textures.shopSigns.supermart, 15.9, 4.1, -5.5, 6.6, 2.1, -Math.PI / 2, textures.awningStripesRed, true, true);
  addShopFront(textures.shopSigns.mobile, 15.9, 4.1, -16.5, 5.6, 1.9, -Math.PI / 2, textures.awningStripesBlue, false, false);
  addShopFront(textures.shopSigns.garage, 15.9, 4.2, -56, 7.2, 2.2, -Math.PI / 2, textures.awningStripesOrange, true, false);
  addShopFront(textures.shopSigns.ev, 15.9, 4.2, -132, 7.0, 2.2, -Math.PI / 2, null, false, false);

  // Port Road overhead gantry
  const portSignG = new THREE.Group();
  portSignG.position.set(0, 0, -150);
  const gPoleL = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 9.0, 5), signPostMat);
  gPoleL.position.set(-10.5, 4.5, 0);
  const gPoleR = gPoleL.clone();
  gPoleR.position.x = 10.5;
  const gBar = new THREE.Mesh(new THREE.BoxGeometry(22, 0.36, 0.36), signPostMat);
  gBar.position.set(0, 8.7, 0);
  const pFace = new THREE.Mesh(
    new THREE.PlaneGeometry(9.8, 2.7),
    new THREE.MeshBasicMaterial({ map: textures.shopSigns.port })
  );
  pFace.position.set(0, 8.9, 0.25);
  portSignG.add(gPoleL, gPoleR, gBar, pFace);
  portSignG.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
    o.frustumCulled = true;
  });
  group.add(portSignG);
  cullableObjects.push({ obj: portSignG, x: 0, z: -150, maxDistSq: CULL_DIST_SQ });

  // Merged LineSegments for ALL festoon wires (1 draw call) + InstancedMesh for ALL bulbs (1 draw call)
  const stringBulbMat = new THREE.MeshBasicMaterial({ color: 0xffe4a0 });
  const wireMat = new THREE.LineBasicMaterial({ color: 0x161920 });
  const bulbMatrices: THREE.Matrix4[] = [];
  const wireVerts: number[] = [];
  for (let z = 14; z >= -142; z -= 14) {
    collectFestoonStringLights(z, 31, 9.2 - (z % 2 === 0 ? 0 : 0.4), bulbMatrices, wireVerts);
  }
  for (let x = -28; x >= -145; x -= 18) {
    collectFestoonStringLights(0, 18, 7.8, bulbMatrices, wireVerts, x, -162, true);
  }
  const wireGeo = new THREE.BufferGeometry();
  wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wireVerts, 3));
  const wireLines = new THREE.LineSegments(wireGeo, wireMat);
  wireLines.frustumCulled = true;
  group.add(wireLines);

  const bulbGeo = new THREE.SphereGeometry(0.085, 6, 5);
  const bulbInst = new THREE.InstancedMesh(bulbGeo, stringBulbMat, bulbMatrices.length);
  bulbMatrices.forEach((m, idx) => bulbInst.setMatrixAt(idx, m));
  bulbInst.instanceMatrix.needsUpdate = true;
  bulbInst.computeBoundingSphere();
  bulbInst.castShadow = false;
  bulbInst.receiveShadow = false;
  group.add(bulbInst);

  // Instanced Street Lamps (3 draw calls total instead of ~45!)
  const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe09c });
  streetLightGlows.push(lampGlowMat);
  const queueLamp = (x: number, z: number, sideDir: number, withHalo: boolean, withPuddle: boolean) => {
    _quat.identity();
    _pos.set(x, 4.3, z);
    _scale.set(1, 1, 1);
    lampPoleMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

    _pos.set(x + sideDir * 1.2, 8.45, z);
    lampArmMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

    _pos.set(x + sideDir * 2.25, 8.32, z);
    lampHeadMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

    if (withHalo) {
      const halo = new THREE.Sprite(haloMatWarm);
      halo.position.set(x + sideDir * 2.25, 8.15, z);
      halo.scale.set(5.0, 5.0, 1);
      group.add(halo);
      cullableObjects.push({ obj: halo, x, z, maxDistSq: CULL_DIST_SQ });
    }
    if (withPuddle) {
      const puddle = new THREE.Mesh(new THREE.PlaneGeometry(10.5, 14.0), puddleMatWarm);
      puddle.rotation.x = -Math.PI / 2;
      puddle.position.set(x + sideDir * 3.8, 0.055, z);
      puddle.castShadow = false;
      puddle.receiveShadow = false;
      group.add(puddle);
      cullableObjects.push({ obj: puddle, x, z, maxDistSq: CULL_DIST_SQ });
    }
  };
  for (let z = 20; z >= -190; z -= 28) {
    const heroHalo = z >= -70;
    const heroPuddle = z === 20 || z === -8 || z === -36;
    queueLamp(-11.2, z, 1, heroHalo, heroPuddle);
    queueLamp(11.2, z - 14, -1, heroHalo, false);
  }

  // Street food thela carts with shared assets
  const thelaAssets: ThelaSharedAssets = {
    wood: new THREE.MeshLambertMaterial({ color: 0x6b472a }),
    tarp: new THREE.MeshLambertMaterial({ color: 0xb83726 }),
    metal: new THREE.MeshLambertMaterial({ color: 0x9aa4b2 }),
    glass: new THREE.MeshLambertMaterial({ color: 0xffe4b8, transparent: true, opacity: 0.52 }),
    lampMat: new THREE.MeshBasicMaterial({ color: 0xffe49e }),
    wheelGeo: new THREE.CylinderGeometry(0.32, 0.32, 0.08, 8).rotateZ(Math.PI / 2),
    poleGeo: new THREE.CylinderGeometry(0.03, 0.03, 1.02, 4),
    lampGeo: new THREE.SphereGeometry(0.11, 5, 4),
  };
  addThelaCart(group, -12.4, -10.5, Math.PI / 2, haloMatWarm, thelaAssets, cullableObjects);
  addThelaCart(group, 12.4, -12.5, -Math.PI / 2, haloMatWarm, thelaAssets, cullableObjects);
  addThelaCart(group, -12.4, -66, Math.PI / 2, haloMatWarm, thelaAssets, cullableObjects);

  // Chai Dhaba outdoor wooden tea table & cool glow outside Super Mart
  const teaTable = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.72, 1.0), thelaAssets.wood);
  teaTable.position.set(-13.2, 0.58, -5.2);
  teaTable.castShadow = false;
  teaTable.receiveShadow = false;
  group.add(teaTable);
  cullableObjects.push({ obj: teaTable, x: -13.2, z: -5.2, maxDistSq: CULL_DIST_SQ });

  const martDoorHalo = new THREE.Sprite(haloMatCool);
  martDoorHalo.position.set(14.6, 2.4, -5.5);
  martDoorHalo.scale.set(5.2, 5.2, 1);
  group.add(martDoorHalo);
  cullableObjects.push({ obj: martDoorHalo, x: 14.6, z: -5.5, maxDistSq: CULL_DIST_SQ });

  // Rooftop sponsor billboards high above avenue
  const addBillboard = (tex: THREE.Texture, x: number, y: number, z: number, rotY = 0) => {
    const bg = new THREE.Group();
    bg.position.set(x, y, z);
    bg.rotation.y = rotY;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(12.2, 5.4, 0.36), shopFrameMat);
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(11.6, 4.8),
      new THREE.MeshBasicMaterial({ map: tex })
    );
    face.position.z = 0.22;
    bg.add(frame, face);
    bg.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    });
    group.add(bg);
    cullableObjects.push({ obj: bg, x, z, maxDistSq: TOWER_CULL_DIST_SQ });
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

  // --- Recognizable Karachi Landmarks (low-poly, zero extra lights/shadows for locked 60 FPS) ---
  // 1. Mazar-e-Quaid iconic white marble mausoleum dome on the northern skyline
  const marbleMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9, emissive: 0x334155, emissiveIntensity: 0.45 });
  const mazarGroup = new THREE.Group();
  mazarGroup.position.set(0, 0, -252);
  const mazarPlinth = new THREE.Mesh(new THREE.BoxGeometry(58, 4.5, 42), marbleMat);
  mazarPlinth.position.y = 2.25;
  const mazarCube = new THREE.Mesh(new THREE.BoxGeometry(26, 18, 26), marbleMat);
  mazarCube.position.y = 13.5;
  const mazarDome = new THREE.Mesh(new THREE.SphereGeometry(12.2, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), marbleMat);
  mazarDome.position.y = 22.0;
  const mazarFinial = new THREE.Mesh(
    new THREE.ConeGeometry(1.1, 6.2, 6),
    new THREE.MeshBasicMaterial({ color: 0xf5b942 })
  );
  mazarFinial.position.y = 36.2;
  mazarGroup.add(mazarPlinth, mazarCube, mazarDome, mazarFinial);
  group.add(mazarGroup);

  // 2. Saddar / Empress Market sandstone clocktower silhouette
  const sandStoneMat = new THREE.MeshLambertMaterial({ color: 0xb68d65 });
  const empressGroup = new THREE.Group();
  empressGroup.position.set(-56, 0, -142);
  const empBase = new THREE.Mesh(new THREE.BoxGeometry(20, 11, 14), sandStoneMat);
  empBase.position.y = 5.5;
  const empTower = new THREE.Mesh(new THREE.BoxGeometry(5.5, 22, 5.5), sandStoneMat);
  empTower.position.y = 21;
  const empClock = new THREE.Mesh(
    new THREE.CircleGeometry(1.65, 12),
    new THREE.MeshBasicMaterial({ color: 0xfff3d1 })
  );
  empClock.position.set(0, 26.5, 2.82);
  const empSpire = new THREE.Mesh(new THREE.ConeGeometry(3.4, 9.5, 4), new THREE.MeshLambertMaterial({ color: 0x3b2f26 }));
  empSpire.rotation.y = Math.PI / 4;
  empSpire.position.y = 36.5;
  empressGroup.add(empBase, empTower, empClock, empSpire);
  group.add(empressGroup);

  // 3. Burns Road Food Street & Clifton Beach entrance arches
  const addArch = (x: number, z: number, width: number, rotY: number, color: number) => {
    const ag = new THREE.Group();
    ag.position.set(x, 0, z);
    ag.rotation.y = rotY;
    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1e2530 });
    const barMat = new THREE.MeshBasicMaterial({ color });
    [-width / 2, width / 2].forEach((px) => {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 8.8, 1.1), pillarMat);
      p.position.set(px, 4.4, 0);
      ag.add(p);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 1.8, 1.35, 1.3), barMat);
    beam.position.set(0, 8.9, 0);
    ag.add(beam);
    group.add(ag);
  };
  addArch(-18, -161, 18, Math.PI / 2, 0xf59e0b); // Burns Road arch
  addArch(0, 108, 22, 0, 0x38bdf8); // Clifton Beach arch

  // Crisp zebra crosswalk stripes & white stop bars cleanly flanking Shahrah-e-Faisal intersections
  const stripeMat = new THREE.MeshBasicMaterial({
    color: 0xeef2f7,
    transparent: true,
    opacity: 0.84,
    depthWrite: false,
  });
  const stripeGeo = new THREE.PlaneGeometry(0.95, 3.1);
  const stopBarGeo = new THREE.PlaneGeometry(8.6, 0.48);
  const stripeMatrices: THREE.Matrix4[] = [];
  const stopBarMatrices: THREE.Matrix4[] = [];
  [-35, -110, -162].forEach((iz) => {
    [-9.2, 9.2].forEach((offsetZ) => {
      for (let sx = -8.0; sx <= 8.0; sx += 2.0) {
        _euler.set(-Math.PI / 2, 0, 0);
        _quat.setFromEuler(_euler);
        _pos.set(sx, 0.058, iz + offsetZ);
        _scale.set(1, 1, 1);
        stripeMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
      }
    });
    _euler.set(-Math.PI / 2, 0, 0);
    _quat.setFromEuler(_euler);
    _scale.set(1, 1, 1);
    // Northbound stop bar (right lane +X) & Southbound stop bar (left lane -X)
    _pos.set(5.2, 0.058, iz + 11.8);
    stopBarMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    _pos.set(-5.2, 0.058, iz - 11.8);
    stopBarMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
  });
  const stripeInst = new THREE.InstancedMesh(stripeGeo, stripeMat, stripeMatrices.length);
  stripeMatrices.forEach((m, idx) => stripeInst.setMatrixAt(idx, m));
  stripeInst.instanceMatrix.needsUpdate = true;
  group.add(stripeInst);

  const stopInst = new THREE.InstancedMesh(stopBarGeo, stripeMat, stopBarMatrices.length);
  stopBarMatrices.forEach((m, idx) => stopInst.setMatrixAt(idx, m));
  stopInst.instanceMatrix.needsUpdate = true;
  group.add(stopInst);

  // Instanced Palm Trees along Clifton Beach (2 draw calls total instead of ~56!)
  for (let x = -180; x <= 170; x += 44) {
    const s = 0.92 + (Math.abs(x * 13) % 3) * 0.12;
    _euler.set(0, 0, 0.08);
    _quat.setFromEuler(_euler);
    _pos.set(x, 3.3 * s, 122);
    _scale.set(s, s, s);
    palmTrunkMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));

    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      _euler.set(Math.sin(angle) * 1.2, 0, Math.cos(angle) * 1.2);
      _quat.setFromEuler(_euler);
      _pos.set(x + (Math.cos(angle) * 1.2 + 0.25) * s, 6.45 * s, 122 + Math.sin(angle) * 1.2 * s);
      palmFrondMatrices.push(new THREE.Matrix4().compose(_pos, _quat, _scale));
    }
  }

  // Build and attach all static InstancedMeshes (1 draw call each!)
  const pushInstanced = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    mats: THREE.Matrix4[]
  ) => {
    if (mats.length === 0) return;
    const im = new THREE.InstancedMesh(geo, mat, mats.length);
    for (let i = 0; i < mats.length; i++) {
      im.setMatrixAt(i, mats[i]);
    }
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.castShadow = false;
    im.receiveShadow = false;
    im.frustumCulled = true;
    group.add(im);
  };

  pushInstanced(unitBoxGeo, acMat, acMatrices);
  pushInstanced(unitBoxGeo, sharedRoofMat, parapetMatrices);
  pushInstanced(new THREE.CylinderGeometry(0.12, 0.2, 3.0, 4), signPostMat, antennaMatrices);
  pushInstanced(new THREE.SphereGeometry(0.45, 5, 4), redBeaconMat, beaconMatrices);
  pushInstanced(new THREE.CylinderGeometry(0.08, 0.14, 8.6, 5), signPostMat, lampPoleMatrices);
  pushInstanced(new THREE.BoxGeometry(2.6, 0.11, 0.12), signPostMat, lampArmMatrices);
  pushInstanced(new THREE.BoxGeometry(0.85, 0.14, 0.36), lampGlowMat, lampHeadMatrices);
  pushInstanced(
    new THREE.CylinderGeometry(0.18, 0.32, 6.6, 5),
    new THREE.MeshLambertMaterial({ color: 0x56412f }),
    palmTrunkMatrices
  );
  pushInstanced(
    new THREE.ConeGeometry(0.58, 3.4, 3),
    new THREE.MeshLambertMaterial({ color: 0x204d2d, side: THREE.DoubleSide }),
    palmFrondMatrices
  );

  // Clean scratch identity
  _mat4.identity();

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
      new THREE.RingGeometry(2.6, 3.3, 24),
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
        new THREE.MeshLambertMaterial({ color: 0x1a3f3a })
      );
      post.position.set(3.2, 2.1, 0);
      const canopy = new THREE.Mesh(
        new THREE.BoxGeometry(7.2, 0.28, 4.2),
        new THREE.MeshLambertMaterial({
          color: 0x0f766e,
          emissive: 0x10b981,
          emissiveIntensity: 0.45,
        })
      );
      canopy.position.set(0, 4.2, 0);
      lg.add(post, canopy);
    }

    lg.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
      o.frustumCulled = true;
    });
    group.add(lg);
    landmarkMeshes.set(lm.id, lg);
    cullableObjects.push({ obj: lg, x: lm.x, z: lm.z, maxDistSq: CULL_DIST_SQ });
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
    cullableObjects,
  };
}

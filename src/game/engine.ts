import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  deleteStoredAsset,
  getStoredAsset,
  listStoredAssets,
  saveStoredAsset,
  updateStoredAssetTransform,
  type CustomAssetMeta,
  type StoredAssetRecord,
} from './assetStore';
import { KarachiAudioEngine } from './audio';
import { buildKarachiCity, type CityBuildResult } from './city';
import {
  buildCharacterRig,
  buildNpcVehicle,
  buildVehicleById,
  type CharacterRig,
  type VehicleRig,
} from './models';
import { createTextureBundle, type TextureBundle } from './textures';
import {
  CHARACTERS,
  INITIAL_MESSAGES,
  MISSIONS,
  VEHICLES,
  type CameraMode,
  type CharacterId,
  type DialogueLine,
  type GameLandmark,
  type GamePhase,
  type GarageState,
  type HudSnapshot,
  type MinimapEntity,
  type MissionDefinition,
  type PhoneMessage,
  type RadioStationId,
  type VehicleId,
  type WeatherMode,
} from './types';

const SAVE_KEY = 'karachi_streets_save_v1';

interface SavePayload {
  cash: number;
  rewardPoints: number;
  ecoPoints: number;
  xp?: number;
  achievements?: string[];
  completedMissions: string[];
  garage: GarageState;
  activeCustomCarId?: string | null;
  activeCustomCharId?: string | null;
}

/**
 * Converts heavy Blender/Sketchfab PBR materials inside uploaded .GLB files
 * into classic fast Lambert shaders (preserving textures, colors, alpha & glow)
 * so even lots of custom models run smoothly like GTA Vice City.
 */
function optimizeGlbScene(model: THREE.Object3D, isCar = false): number {
  let triCount = 0;
  const matMap = new Map<THREE.Material, THREE.Material>();

  const convertMat = (src: THREE.Material): THREE.Material => {
    const cached = matMap.get(src);
    if (cached) return cached;

    if (
      src instanceof THREE.MeshStandardMaterial ||
      src instanceof THREE.MeshPhysicalMaterial
    ) {
      const col = src.color.clone();
      // Prevent ultra-dark untextured car paint (e.g. black patrol cars) from crushing into flat black
      if (isCar && !src.map && col.r < 0.08 && col.g < 0.08 && col.b < 0.08) {
        col.setHex(0x222730);
      }
      const fast = isCar
        ? new THREE.MeshPhongMaterial({
            color: col,
            map: src.map ?? null,
            emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
            emissiveMap: src.emissiveMap ?? null,
            emissiveIntensity: src.emissiveIntensity ?? 1,
            specular: new THREE.Color(0x525d6e),
            shininess: 46,
            transparent: src.transparent,
            opacity: src.opacity,
            alphaTest: src.alphaTest,
            side: src.side,
            vertexColors: src.vertexColors,
          })
        : new THREE.MeshLambertMaterial({
            color: col,
            map: src.map ?? null,
            emissive: src.emissive ? src.emissive.clone() : new THREE.Color(0x000000),
            emissiveMap: src.emissiveMap ?? null,
            emissiveIntensity: src.emissiveIntensity ?? 1,
            transparent: src.transparent,
            opacity: src.opacity,
            alphaTest: src.alphaTest,
            side: src.side,
            vertexColors: src.vertexColors,
          });
      if (fast.map) {
        fast.map.anisotropy = 1;
        fast.map.generateMipmaps = true;
      }
      matMap.set(src, fast);
      return fast;
    }
    return src;
  };

  model.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;
      const geo = mesh.geometry;
      if (geo) {
        if (geo.index) triCount += geo.index.count / 3;
        else if (geo.attributes.position) triCount += geo.attributes.position.count / 3;
      }
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map(convertMat);
      } else if (mesh.material) {
        mesh.material = convertMat(mesh.material);
      }
    }
  });

  return Math.round(triCount);
}

/**
 * Automatically detects the forward nose of any uploaded .GLB car/bus/bike/character
 * and returns the base Y-rotation (in degrees) needed so it faces -Z (game forward).
 * Works for sideways buses (size.x > size.z), Sketchfab FL/BL wheel naming, headlight/rear meshes,
 * and the standard glTF +Z forward convention.
 */
function computeAutoYawOffsetDeg(
  model: THREE.Object3D,
  category: 'car' | 'character',
  size: THREE.Vector3
): number {
  if (category === 'character') {
    // Standard glTF characters (Bilal, Mixamo/Sketchfab boys & girls) face +Z -> flip 180 to face -Z
    return 180;
  }

  model.updateMatrixWorld(true);
  const frontAcc = new THREE.Vector3();
  const backAcc = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const childBox = new THREE.Box3();
  let frontCount = 0;
  let backCount = 0;

  const frontRe = /(^fl$|^fr$|front|headlight|head_lamp|headlamp|bumper_f|grill|grille|hood|bonnet|windshield)/i;
  const backRe = /(^bl$|^br$|^rl$|^rr$|rear|taillight|tail_lamp|taillamp|bumper_r|exhaust|trunk|boot|spoiler)/i;

  model.traverse((obj) => {
    const nm = (obj.name || '').trim();
    if (!nm) return;
    const isFront = frontRe.test(nm);
    const isBack = backRe.test(nm);
    if (!isFront && !isBack) return;

    if ((obj as THREE.Mesh).isMesh) {
      childBox.setFromObject(obj);
      if (childBox.isEmpty()) return;
      childBox.getCenter(probe);
    } else {
      obj.getWorldPosition(probe);
    }
    if (isFront) {
      frontAcc.add(probe);
      frontCount += 1;
    } else {
      backAcc.add(probe);
      backCount += 1;
    }
  });

  if (frontCount > 0 && backCount > 0) {
    frontAcc.divideScalar(frontCount);
    backAcc.divideScalar(backCount);
    const dx = frontAcc.x - backAcc.x;
    const dz = frontAcc.z - backAcc.z;
    if (Math.hypot(dx, dz) > 0.05) {
      if (Math.abs(dz) >= Math.abs(dx)) {
        // Front along +Z needs 180°, front along -Z needs 0°
        return dz > 0 ? 180 : 0;
      }
      // Front along +X needs +90° (rotates +X -> -Z), front along -X needs -90° (rotates -X -> -Z)
      return dx > 0 ? 90 : 270;
    }
  }

  // Fallback by bounding box shape: sideways vehicles (e.g. Isuzu bus exported along X) align onto Z
  if (size.x > size.z * 1.15) {
    return 90;
  }

  // Standard glTF/Sketchfab vehicles face +Z -> flip 180° to drive forward along -Z
  return 180;
}

interface CharBones {
  leftArm?: THREE.Object3D;
  rightArm?: THREE.Object3D;
  leftLeg?: THREE.Object3D;
  rightLeg?: THREE.Object3D;
  leftArmBaseZ: number;
  rightArmBaseZ: number;
  leftLegBaseX: number;
  rightLegBaseX: number;
}

/**
 * Finds humanoid arm/leg bones in static T-pose .glb characters (like ReadyPlayerMe Bilal.glb)
 * and lowers outstretched arms cleanly to a relaxed natural standing/walking pose.
 */
function captureAndRelaxCharBones(root: THREE.Object3D): CharBones | undefined {
  let leftArm: THREE.Object3D | undefined;
  let rightArm: THREE.Object3D | undefined;
  let leftLeg: THREE.Object3D | undefined;
  let rightLeg: THREE.Object3D | undefined;

  root.traverse((obj) => {
    const n = (obj.name || '').toLowerCase();
    if (!leftArm && /(^|[:_])leftarm$|^upperarm_l$/i.test(n)) leftArm = obj;
    else if (!rightArm && /(^|[:_])rightarm$|^upperarm_r$/i.test(n)) rightArm = obj;
    else if (!leftLeg && /(^|[:_])leftupleg$|^thigh_l$/i.test(n)) leftLeg = obj;
    else if (!rightLeg && /(^|[:_])rightupleg$|^thigh_r$/i.test(n)) rightLeg = obj;
  });

  if (!leftArm && !rightArm && !leftLeg && !rightLeg) return undefined;

  // Lower stiff T-pose arms down naturally beside the torso
  if (leftArm) leftArm.rotation.x += 0.12;
  if (rightArm) rightArm.rotation.x += 0.12;
  if (leftArm && Math.abs(leftArm.rotation.z) < 0.35) leftArm.rotation.z = 1.15;
  if (rightArm && Math.abs(rightArm.rotation.z) < 0.35) rightArm.rotation.z = -1.15;

  return {
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    leftArmBaseZ: leftArm ? leftArm.rotation.z : 0,
    rightArmBaseZ: rightArm ? rightArm.rotation.z : 0,
    leftLegBaseX: leftLeg ? leftLeg.rotation.x : 0,
    rightLegBaseX: rightLeg ? rightLeg.rotation.x : 0,
  };
}

interface TrafficAgent {
  rig: VehicleRig;
  kind: 'sedan' | 'rickshaw' | 'police' | 'mafia' | 'seaside_bike';
  x: number;
  z: number;
  yaw: number;
  speed: number;
  baseSpeed: number;
  length: number;
  axis: 'x' | 'z';
  dir: 1 | -1;
  laneCoord: number;
  minBound: number;
  maxBound: number;
  isPursuit: boolean;
  hitCooldown: number;
  stuckTimer: number;
  customAssetId?: string;
}

interface PedAgent {
  rig: CharacterRig;
  x: number;
  z: number;
  dir: 1 | -1;
  minZ: number;
  maxZ: number;
  speed: number;
  phase: number;
  isCustomGlb?: boolean;
  customAssetId?: string;
  mixer?: THREE.AnimationMixer;
  charBones?: CharBones;
}

interface CustomModelProto {
  id: string;
  name: string;
  model: THREE.Object3D;
  animations: THREE.AnimationClip[];
  baseScale: number;
  autoYawDeg: number;
  rotDeg: number;
  userScale: number;
  triCount: number;
  isBus: boolean;
  isBike: boolean;
  length: number;
}

// Pre-allocated scratch math objects (zero GC allocations inside animate/physics loop)
const _camDesired = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camLookCurrent = new THREE.Vector3(0, 2.0, -40);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _tmpSize = new THREE.Vector3();
const _tmpCenter = new THREE.Vector3();
const _tmpBox = new THREE.Box3();
const _tmpColor = new THREE.Color();
const _introBilalTarget = new THREE.Vector3(-3.3, 0, 4.4);
const _introRazaTarget = new THREE.Vector3(-1.1, 0, 4.5);
const _CULL_TRAFFIC_SQ = 180 * 180;
const _CULL_PED_SQ = 90 * 90;

function enableHeroShadows(root: THREE.Object3D) {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      const mat = mesh.material as THREE.Material;
      const isEffectPlane =
        mat instanceof THREE.MeshBasicMaterial && (mat.transparent || mat.blending === THREE.AdditiveBlending);
      mesh.castShadow = !isEffectPlane;
      mesh.receiveShadow = false;
      mesh.frustumCulled = true;
    }
  });
}

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class KarachiGameEngine {
  private container: HTMLElement;
  private onHudUpdate: (snap: HudSnapshot) => void;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private isLowEnd: boolean;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private keyLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private ambientLight: THREE.AmbientLight;
  private fog: THREE.FogExp2;
  private textures: TextureBundle;
  private city: CityBuildResult;
  private audio: KarachiAudioEngine;

  // Rain particle system
  private rainLines: THREE.LineSegments;
  private rainPositions: Float32Array;
  private rainCount = 72;

  // Player vehicle + characters
  private playerVehicleRig: VehicleRig;
  private parkedBikeRig: VehicleRig;
  private bilalRig: CharacterRig;
  private razaRig: CharacterRig;
  private activeFootRig: CharacterRig;

  // Mission checkpoint beacon
  private beaconGroup: THREE.Group;
  private beaconRing: THREE.Mesh;
  private beaconCylinder: THREE.Mesh;

  // AI traffic & pedestrians
  private traffic: TrafficAgent[] = [];
  private peds: PedAgent[] = [];

  // Shared GLTF + Draco loader for fast compressed .glb cars, characters, and buildings
  private dracoLoader: DRACOLoader;
  private gltfLoader: GLTFLoader;
  private clock = new THREE.Clock();

  // Input state (independent flags for reliable multi-touch mobile controls)
  private keys = new Set<string>();
  private touchInput = {
    throttle: false,
    brake: false,
    steerLeft: false,
    steerRight: false,
    boost: false,
  };

  // Simulation state
  private phase: GamePhase = 'intro_splash';
  private splashTimer = 0;
  private readonly splashDuration = 4.6;
  private cash = 500;
  private rewardPoints = 120;
  private ecoPoints = 40;
  private xp = 0;
  private vehicleHealth = 100;
  private achievements: string[] = [];
  private health = 100;
  private maxHealth = 100;
  private stamina = 92;
  private nitro = 100;
  private wantedLevel = 0;
  private characterId: CharacterId = 'bilal';
  private cameraMode: CameraMode = 'chase';
  private weather: WeatherMode = 'night_rain';
  private autoTimeSync = true;
  private lastClockCheck = 0;
  private inVehicle = true;
  private completedMissions: string[] = [];
  private messages: PhoneMessage[] = [...INITIAL_MESSAGES];
  private garage: GarageState = {
    selectedVehicle: 'gtr',
    unlockedVehicles: ['gtr', 'rickshaw'],
    paintHex: '#5c636e',
    underglowHex: '#8be9ff',
    engineLevel: 1,
    turboLevel: 1,
    tireLevel: 1,
    outfitIndex: { bilal: 0, kabir: 0, raza: 0, sara: 0 },
  };

  // Physics kinematics (hero angle on left foreground matching reference screenshot!)
  private carX = -4.0;
  private carZ = 4.0;
  private carYaw = -2.42;
  private carSpeed = 0;
  private carSteer = 0;
  private carLateralVel = 0;

  private footX = -0.85;
  private footZ = 8.4;
  private footYaw = 0;

  // Mission & dialogue state
  private activeMission: MissionDefinition | null = MISSIONS[0];
  private checkpointIndex = 0;
  private missionTimerSec = MISSIONS[0].timeLimitSec;
  private dialogueQueue: DialogueLine[] = [];
  private currentDialogue: DialogueLine | null = null;
  private dialogueTimer = 0;
  private introTimer = 0;
  private statusToast: string | null = null;
  private toastTimer = 0;
  private shakeStrength = 0;
  private hitCooldown = 0;

  // Persistent multi-asset GLB car & character library state (IndexedDB)
  private savedAssets: CustomAssetMeta[] = [];
  private activeCustomCarId: string | null = null;
  private activeCustomCharId: string | null = null;

  private customModelName: string | null = null;
  private customModelUrl: string | null = null;
  private customModelWrapper: THREE.Group | null = null;
  private customModelBaseScale = 1;
  private customModelAutoYawDeg = 180;
  private customModelRotDeg = 0;
  private customModelScale = 1;

  private customCharName: string | null = null;
  private customCharUrl: string | null = null;
  private customCharWrapper: THREE.Group | null = null;
  private customCharBaseScale = 1;
  private customCharAutoYawDeg = 180;
  private customCharRotDeg = 0;
  private customCharScale = 1;
  private customCharMixer: THREE.AnimationMixer | null = null;
  private customCharBones: CharBones | undefined;
  private customCarProtos: CustomModelProto[] = [];
  private customCharProtos: CustomModelProto[] = [];

  // Loop & lifecycle
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private elapsed = 0;
  private lastHudEmit = 0;
  private currentLandmark: GameLandmark | null = null;
  private camFov = 58;
  private perfSampleFrames = 0;
  private perfSampleMs = 0;
  private perfAutoScaled = false;
  private activePixelRatio = 1;

  constructor(container: HTMLElement, onHudUpdate: (snap: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;
    this.loadSave();

    this.isSoftwareGl = detectSoftwareGl();
    this.isLowEnd =
      this.isSoftwareGl ||
      window.innerWidth < 768 ||
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isLowEnd,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.activePixelRatio = this.isSoftwareGl
      ? 0.8
      : this.isLowEnd
        ? Math.min(window.devicePixelRatio, 1.0)
        : Math.min(window.devicePixelRatio, 1.35);
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.shadowMap.enabled = !this.isLowEnd;
    if (this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    }
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });

    // Shared GLTFLoader + DRACOLoader (ready for heavy compressed .glb models)
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1220);
    this.fog = new THREE.FogExp2(0x0b1220, 0.0078);
    this.scene.fog = this.fog;

    this.camera = new THREE.PerspectiveCamera(
      58,
      (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight),
      0.25,
      420
    );

    // Balanced 3-light rig with bright fill so dusk/night shadows never crush dark
    this.ambientLight = new THREE.AmbientLight(0xd2e2fa, 0.95);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0x9fc2f0, 0x705d4a, 2.2);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffe9c7, 2.35);
    this.keyLight.position.set(22, 42, 20);
    this.keyLight.castShadow = !this.isLowEnd;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 110;
    this.keyLight.shadow.camera.left = -18;
    this.keyLight.shadow.camera.right = 18;
    this.keyLight.shadow.camera.top = 18;
    this.keyLight.shadow.camera.bottom = -18;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    // Procedural textures & Karachi city (cap anisotropy at 2 for crisp wet roads at 60 FPS)
    const maxAniso = Math.min(2, this.renderer.capabilities.getMaxAnisotropy());
    this.textures = createTextureBundle(maxAniso);
    this.city = buildKarachiCity(this.textures);
    this.scene.add(this.city.group);

    // Hero player vehicle (casts crisp 1024x1024 shadow)
    this.playerVehicleRig = buildVehicleById(
      this.garage.selectedVehicle,
      this.textures.contactShadow,
      this.garage.paintHex,
      this.garage.underglowHex
    );
    enableHeroShadows(this.playerVehicleRig.root);
    this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
    this.playerVehicleRig.root.rotation.y = this.carYaw;
    this.scene.add(this.playerVehicleRig.root);

    // Parked sport bike prop (hidden shadows for max FPS)
    this.parkedBikeRig = buildVehicleById('bike', this.textures.contactShadow, '#1a1f27', '#000000');
    this.parkedBikeRig.root.position.set(-8.2, 0, 5.2);
    this.parkedBikeRig.root.rotation.y = -2.18;
    this.scene.add(this.parkedBikeRig.root);

    // Built-in side characters stay hidden by default so only the player's active character appears
    const bilalOutfit = CHARACTERS.bilal.outfitColors[this.garage.outfitIndex.bilal] || CHARACTERS.bilal.outfitColors[0];
    this.bilalRig = buildCharacterRig(this.textures.contactShadow, 'bilal', bilalOutfit.primary, bilalOutfit.secondary);
    this.bilalRig.root.position.set(-1.15, 0, 8.2);
    this.bilalRig.root.rotation.y = 0.22;
    this.bilalRig.root.visible = false;
    this.scene.add(this.bilalRig.root);

    const razaOutfit = CHARACTERS.raza.outfitColors[this.garage.outfitIndex.raza] || CHARACTERS.raza.outfitColors[0];
    this.razaRig = buildCharacterRig(this.textures.contactShadow, 'raza', razaOutfit.primary, razaOutfit.secondary);
    this.razaRig.root.position.set(0.55, 0, 8.45);
    this.razaRig.root.rotation.y = -0.26;
    this.razaRig.root.visible = false;
    this.scene.add(this.razaRig.root);

    // Active player avatar when roaming on foot (hidden when driving inside car)
    this.activeFootRig = buildCharacterRig(
      this.textures.contactShadow,
      this.characterId,
      bilalOutfit.primary,
      bilalOutfit.secondary
    );
    enableHeroShadows(this.activeFootRig.root);
    this.activeFootRig.root.visible = false;
    this.scene.add(this.activeFootRig.root);

    // Golden vertical translucent checkpoint beacon (matching screenshot!)
    this.beaconGroup = new THREE.Group();
    this.beaconCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(3.4, 3.6, 15.5, 16, 1, true),
      new THREE.MeshBasicMaterial({
        map: this.textures.beaconGrad,
        color: 0xffd152,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    this.beaconCylinder.position.y = 7.75;
    this.beaconRing = new THREE.Mesh(
      new THREE.RingGeometry(3.0, 3.8, 24),
      new THREE.MeshBasicMaterial({
        color: 0xffd666,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.beaconRing.rotation.x = -Math.PI / 2;
    this.beaconRing.position.y = 0.1;
    const beaconPool = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 22),
      new THREE.MeshBasicMaterial({
        map: this.textures.wetPoolWarm,
        color: 0xffd152,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    beaconPool.rotation.x = -Math.PI / 2;
    beaconPool.position.y = 0.065;
    this.beaconGroup.add(this.beaconCylinder, this.beaconRing, beaconPool);
    this.scene.add(this.beaconGroup);
    this.updateBeaconPosition();

    // Rain streak lines
    this.rainPositions = new Float32Array(this.rainCount * 6);
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    for (let i = 0; i < this.rainCount; i++) {
      this.respawnRainDrop(i, 0, -20);
    }
    this.rainLines = new THREE.LineSegments(
      rainGeo,
      new THREE.LineBasicMaterial({
        color: 0xc2dfff,
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      })
    );
    this.scene.add(this.rainLines);

    // Populate lively Karachi traffic & sidewalk pedestrians
    this.spawnTraffic();
    this.spawnPedestrians();

    // Audio engine
    this.audio = new KarachiAudioEngine();

    // Set opening screenshot camera immediately
    this.camera.position.set(0.3, 2.35, 13.8);
    _camLookCurrent.set(0, 2.0, -40);
    this.camera.lookAt(_camLookCurrent);

    // Pre-compile shaders on real GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Apply initial live 24-hour time-of-day weather & lighting
    this.syncLiveClockWeather(true);

    // Events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    // Emit initial HUD snapshot immediately so React renders cleanly
    this.emitHud();

    // Auto-restore permanently saved .GLB cars & characters from IndexedDB
    void this.hydrateSavedAssets();

    // Start clock-driven loop
    this.clock.start();
    this.lastTime = performance.now();
    this.tick();
  }

  private respawnRainDrop(i: number, cx: number, cz: number) {
    const x = cx + (Math.random() - 0.5) * 90;
    const y = Math.random() * 28 + 2;
    const z = cz + (Math.random() - 0.5) * 90;
    const idx = i * 6;
    this.rainPositions[idx] = x;
    this.rainPositions[idx + 1] = y;
    this.rainPositions[idx + 2] = z;
    this.rainPositions[idx + 3] = x + 0.14;
    this.rainPositions[idx + 4] = y - 1.55;
    this.rainPositions[idx + 5] = z;
  }

  private spawnTraffic() {
    const sedans = [0x8b95a1, 0x3b4859, 0x8f3330, 0xd8dce2, 0x515862];
    const spawnList: {
      kind: TrafficAgent['kind'];
      axis: 'x' | 'z';
      lane: number;
      pos: number;
      dir: 1 | -1;
      speed: number;
      minB: number;
      maxB: number;
      isPursuit?: boolean;
    }[] = [
      // Shahrah-e-Faisal Northbound (RIGHT lane x = +5.4, dir = -1 heading toward -Z)
      { kind: 'sedan', axis: 'z', lane: 5.4, pos: -14, dir: -1, speed: 12.2, minB: -210, maxB: 105 },
      { kind: 'rickshaw', axis: 'z', lane: 5.4, pos: -58, dir: -1, speed: 10.6, minB: -210, maxB: 105 },
      { kind: 'sedan', axis: 'z', lane: 5.4, pos: -104, dir: -1, speed: 12.5, minB: -210, maxB: 105 },
      { kind: 'sedan', axis: 'z', lane: 5.4, pos: -152, dir: -1, speed: 11.8, minB: -210, maxB: 105 },
      // Shahrah-e-Faisal Southbound (LEFT lane x = -5.4, dir = +1 heading toward +Z)
      { kind: 'sedan', axis: 'z', lane: -5.4, pos: -26, dir: 1, speed: 12.0, minB: -210, maxB: 105 },
      { kind: 'police', axis: 'z', lane: -5.4, pos: -76, dir: 1, speed: 13.5, minB: -210, maxB: 105, isPursuit: true },
      { kind: 'rickshaw', axis: 'z', lane: -5.4, pos: -126, dir: 1, speed: 10.2, minB: -210, maxB: 105 },
      { kind: 'sedan', axis: 'z', lane: -5.4, pos: -176, dir: 1, speed: 11.6, minB: -210, maxB: 105 },
      // Old Bazaar shortcut traffic (centered neatly inside lanes)
      { kind: 'rickshaw', axis: 'x', lane: -165.5, pos: -95, dir: -1, speed: 8.6, minB: -185, maxB: 145 },
      { kind: 'mafia', axis: 'x', lane: -158.5, pos: -140, dir: 1, speed: 13.5, minB: -185, maxB: 145, isPursuit: true },
      { kind: 'sedan', axis: 'x', lane: -158.5, pos: 75, dir: 1, speed: 11.2, minB: -185, maxB: 145 },
      // Port Road Highway (separated opposite lanes)
      { kind: 'sedan', axis: 'z', lane: -179.5, pos: -80, dir: 1, speed: 14.0, minB: -210, maxB: 110 },
      { kind: 'rickshaw', axis: 'z', lane: -170.5, pos: 15, dir: -1, speed: 10.0, minB: -210, maxB: 110 },
      // East Avenue & mid cross streets (centered inside lane markings)
      { kind: 'sedan', axis: 'z', lane: 134, pos: -40, dir: 1, speed: 12.8, minB: -210, maxB: 110 },
      { kind: 'sedan', axis: 'x', lane: -113.2, pos: -105, dir: 1, speed: 11.5, minB: -185, maxB: 145 },
      { kind: 'rickshaw', axis: 'x', lane: -38.5, pos: 88, dir: -1, speed: 9.2, minB: -185, maxB: 145 },
      // Clifton Beach Seaside Bike Cruisers (auto-swaps to any uploaded quad/seaside bike .GLB!)
      { kind: 'seaside_bike', axis: 'x', lane: 128, pos: -35, dir: 1, speed: 11.5, minB: -145, maxB: 145 },
      { kind: 'seaside_bike', axis: 'x', lane: 138, pos: 55, dir: -1, speed: 12.2, minB: -145, maxB: 145 },
      { kind: 'seaside_bike', axis: 'x', lane: 109, pos: -70, dir: 1, speed: 13.0, minB: -185, maxB: 155 },
    ];

    spawnList.forEach((s, i) => {
      const rig =
        s.kind === 'seaside_bike'
          ? buildVehicleById('bike', this.textures.contactShadow, i % 2 === 0 ? '#e11d48' : '#0ea5e9', '#000000')
          : buildNpcVehicle(
              this.textures.contactShadow,
              s.kind,
              sedans[i % sedans.length]
            );
      const x = s.axis === 'z' ? s.lane : s.pos;
      const z = s.axis === 'z' ? s.pos : s.lane;
      const yaw = s.axis === 'z' ? (s.dir === -1 ? 0 : Math.PI) : s.dir === -1 ? Math.PI / 2 : -Math.PI / 2;
      rig.root.position.set(x, 0, z);
      rig.root.rotation.y = yaw;
      this.scene.add(rig.root);

      this.traffic.push({
        rig,
        kind: s.kind,
        x,
        z,
        yaw,
        speed: s.speed,
        baseSpeed: s.speed,
        length: s.kind === 'seaside_bike' ? 2.6 : s.kind === 'rickshaw' ? 3.2 : 4.9,
        axis: s.axis,
        dir: s.dir,
        laneCoord: s.lane,
        minBound: s.minB,
        maxBound: s.maxB,
        isPursuit: Boolean(s.isPursuit),
        hitCooldown: 0,
        stuckTimer: 0,
      });
    });
  }

  private spawnPedestrians() {
    const outfitSets: [number, number][] = [
      [0x6b6052, 0x2d2c28], // shalwar kameez earth
      [0x3c4d63, 0x1e242e], // slate tunic
      [0x6e3a32, 0x262120], // maroon kurta
      [0x54614f, 0x262925], // olive
      [0xc7cdd6, 0x2d333b], // white kameez
    ];
    for (let i = 0; i < 12; i++) {
      const side = i % 2 === 0 ? -12.8 : 12.8;
      // Start pedestrians ahead of the chase camera so nobody blocks the bottom HUD buttons
      const z = -6 - i * 9.5;
      const [p, s] = outfitSets[i % outfitSets.length];
      const rig = buildCharacterRig(this.textures.contactShadow, 'ped', p, s);
      rig.root.position.set(side, 0.22, z);
      this.scene.add(rig.root);
      this.peds.push({
        rig,
        x: side,
        z,
        dir: i % 3 === 0 ? 1 : -1,
        minZ: -126,
        maxZ: -2,
        speed: 1.5 + (i % 4) * 0.25,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  // --- Public Controls from React UI ---

  public startMission(missionId?: string) {
    this.audio.unlock();
    const targetMission =
      (missionId && MISSIONS.find((m) => m.id === missionId)) ||
      MISSIONS.find((m) => m.characterId === this.characterId) ||
      MISSIONS[0];

    this.activeMission = targetMission;
    this.characterId = targetMission.characterId;
    this.checkpointIndex = 0;
    this.missionTimerSec = targetMission.timeLimitSec;
    this.health = this.maxHealth;
    this.nitro = 100;
    this.inVehicle = true;
    this.wantedLevel = targetMission.id === 'port_road_run' ? 1 : 0;

    // Position player right on Shahrah-e-Faisal hero launch strip
    this.carX = -2.2;
    this.carZ = 4.2;
    this.carYaw = 0;
    this.carSpeed = 0;
    this.carLateralVel = 0;
    this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
    this.playerVehicleRig.root.rotation.y = this.carYaw;
    this.activeFootRig.root.visible = false;

    // Seat the player directly INSIDE the car and hide all extra characters for a clean GTA-style start
    this.bilalRig.root.visible = false;
    this.razaRig.root.visible = false;
    this.activeFootRig.root.visible = false;
    this.inVehicle = true;
    this.phase = 'playing';

    const firstLine = targetMission.checkpoints[0]?.dialogue;
    if (firstLine?.length) {
      this.dialogueQueue = [...firstLine];
      this.advanceDialogue();
    }
    this.showToast(`${targetMission.title}`);

    this.updateBeaconPosition();
    this.emitHud();
  }

  public skipIntroSplash() {
    this.audio.unlock();
    if (this.phase === 'intro_splash') {
      this.phase = 'title';
      this.splashTimer = this.splashDuration;
      this.syncTitlePreview();
      this.emitHud();
    }
  }

  public returnToStartScreen() {
    this.phase = 'title';
    this.activeMission = null;
    this.wantedLevel = 0;
    this.carSpeed = 0;
    this.carLateralVel = 0;
    this.currentDialogue = null;
    this.dialogueQueue = [];
    this.dialogueTimer = 0;
    this.carX = -4.0;
    this.carZ = 4.0;
    this.carYaw = -2.42;
    this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
    this.playerVehicleRig.root.rotation.y = this.carYaw;
    this.inVehicle = true;
    this.syncTitlePreview();
    this.updateBeaconPosition();
    this.showToast('Returned to Start Menu');
    this.emitHud();
  }

  private syncTitlePreview() {
    const isPreview = this.phase === 'title' || this.phase === 'intro_splash';
    if (!isPreview) return;
    // Clean GTA showcase: hide all extra built-in characters; only show the player's car & chosen avatar on title
    this.razaRig.root.visible = false;
    this.bilalRig.root.visible = false;
    this.activeFootRig.root.visible = false;
  }

  public startFreeRoam() {
    this.audio.unlock();
    this.activeMission = null;
    this.bilalRig.root.visible = false;
    this.razaRig.root.visible = false;
    this.activeFootRig.root.visible = false;
    this.phase = 'playing';
    this.wantedLevel = 0;
    this.inVehicle = true;

    // Seat the player (including custom .GLB character) directly INSIDE the car ready to drive!
    this.carX = -2.2;
    this.carZ = 4.2;
    this.carYaw = 0;
    this.carSpeed = 0;
    this.carLateralVel = 0;
    this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
    this.playerVehicleRig.root.rotation.y = this.carYaw;
    this.showToast('Free Roam — Press F anytime to exit car');

    this.updateBeaconPosition();
    this.emitHud();
  }

  public toggleCameraMode() {
    const order: CameraMode[] = ['chase', 'cinematic', 'drone'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.showToast(
      next === 'chase'
        ? 'Camera: 3rd-Person Chase'
        : next === 'cinematic'
        ? 'Camera: Cinematic Action'
        : 'Camera: Tactical Drone View'
    );
    this.emitHud();
  }

  public setWeather(w: WeatherMode) {
    this.autoTimeSync = false;
    this.weather = w;
    this.applyWeatherLighting();
    const label =
      w === 'morning'
        ? 'Morning'
        : w === 'afternoon'
          ? 'Afternoon'
          : w === 'dusk'
            ? 'Evening'
            : w === 'monsoon'
              ? 'Monsoon Rain'
              : 'Night';
    this.showToast(`Weather: ${label}`);
    this.emitHud();
  }

  public setAutoTimeSync(enabled: boolean) {
    this.autoTimeSync = enabled;
    if (enabled) {
      this.syncLiveClockWeather(true);
      this.showToast('Live 24h Real-Time Sky ON');
    } else {
      this.showToast('Manual Weather Mode');
    }
    this.emitHud();
  }

  private getLiveWeatherMode(): WeatherMode {
    const now = new Date();
    const h = now.getHours() + now.getMinutes() / 60;
    if (h >= 5 && h < 11) return 'morning';
    if (h >= 11 && h < 16.5) return 'afternoon';
    if (h >= 16.5 && h < 19.5) return 'dusk';
    return 'night_rain';
  }

  private syncLiveClockWeather(force = false) {
    if (!this.autoTimeSync) return;
    const mode = this.getLiveWeatherMode();
    if (force || mode !== this.weather) {
      this.weather = mode;
      this.applyWeatherLighting();
    }
  }

  private applyWeatherLighting() {
    const bg = (this.scene.background instanceof THREE.Color
      ? this.scene.background
      : (this.scene.background = new THREE.Color(0x1b2b4a)));

    if (this.weather === 'night_rain') {
      // Bright, vivid moonlight + warm street-lit night (crystal clear visibility everywhere!)
      bg.setHex(0x2c4268);
      this.fog.color.setHex(0x2c4268);
      this.fog.density = 0.0031;
      this.renderer.toneMappingExposure = 1.62;
      this.ambientLight.color.setHex(0xc8dcf7);
      this.ambientLight.intensity = 1.12;
      this.hemiLight.color.setHex(0xaac8f5);
      this.hemiLight.groundColor.setHex(0x886e56);
      this.hemiLight.intensity = 2.6;
      this.keyLight.color.setHex(0xfff4dd);
      this.keyLight.intensity = 2.55;
      this.city.roadMat.color.setHex(0xffffff);
      this.rainLines.visible = false;
      this.city.skyDome.visible = true;
      this.city.stringBulbMat.color.setHex(0xfff0b8);
      this.city.streetLightGlows.forEach((m) => m.color.setHex(0xffe8a8));
    } else if (this.weather === 'monsoon') {
      // Bright, crisp overcast rainy atmosphere (zero murky darkness)
      bg.setHex(0x354d6e);
      this.fog.color.setHex(0x3a5475);
      this.fog.density = 0.0046;
      this.renderer.toneMappingExposure = 1.54;
      this.ambientLight.color.setHex(0xd0e2fa);
      this.ambientLight.intensity = 0.96;
      this.hemiLight.color.setHex(0xa6c8f2);
      this.hemiLight.groundColor.setHex(0x736456);
      this.hemiLight.intensity = 2.35;
      this.keyLight.color.setHex(0xe8f2ff);
      this.keyLight.intensity = 2.25;
      this.city.roadMat.color.setHex(0xebf2fa);
      this.rainLines.visible = true;
      this.city.skyDome.visible = true;
      this.city.stringBulbMat.color.setHex(0xffe09c);
      this.city.streetLightGlows.forEach((m) => m.color.setHex(0xffe09c));
    } else if (this.weather === 'dusk') {
      // Bright warm golden-coral Karachi evening / sunset
      bg.setHex(0xa66368);
      this.fog.color.setHex(0xbd786c);
      this.fog.density = 0.0034;
      this.renderer.toneMappingExposure = 1.44;
      this.ambientLight.color.setHex(0xffdfc9);
      this.ambientLight.intensity = 0.85;
      this.hemiLight.color.setHex(0xffc7a6);
      this.hemiLight.groundColor.setHex(0x825d4c);
      this.hemiLight.intensity = 2.2;
      this.keyLight.color.setHex(0xffc185);
      this.keyLight.intensity = 2.75;
      this.city.roadMat.color.setHex(0xfcf0e8);
      this.rainLines.visible = false;
      this.city.skyDome.visible = false;
      this.city.stringBulbMat.color.setHex(0xffe4a8);
      this.city.streetLightGlows.forEach((m) => m.color.setHex(0xffe4a8));
    } else if (this.weather === 'afternoon') {
      // Bright sunlit midday Karachi sky
      bg.setHex(0x5ea8eb);
      this.fog.color.setHex(0x9bcdf5);
      this.fog.density = 0.0034;
      this.renderer.toneMappingExposure = 1.18;
      this.ambientLight.color.setHex(0xf0f7ff);
      this.ambientLight.intensity = 0.48;
      this.hemiLight.color.setHex(0xe8f4ff);
      this.hemiLight.groundColor.setHex(0x91806a);
      this.hemiLight.intensity = 2.15;
      this.keyLight.color.setHex(0xfff8e6);
      this.keyLight.intensity = 2.7;
      this.city.roadMat.color.setHex(0xf2f2ee);
      this.rainLines.visible = false;
      this.city.skyDome.visible = false;
      this.city.stringBulbMat.color.setHex(0xe2e8f0);
      this.city.streetLightGlows.forEach((m) => m.color.setHex(0xcbd5e1));
    } else {
      // Crisp bright Karachi morning
      bg.setHex(0x8cc2eb);
      this.fog.color.setHex(0xb3d6f2);
      this.fog.density = 0.0038;
      this.renderer.toneMappingExposure = 1.22;
      this.ambientLight.color.setHex(0xeef6ff);
      this.ambientLight.intensity = 0.52;
      this.hemiLight.color.setHex(0xdef0ff);
      this.hemiLight.groundColor.setHex(0x877864);
      this.hemiLight.intensity = 1.95;
      this.keyLight.color.setHex(0xffefd1);
      this.keyLight.intensity = 2.5;
      this.city.roadMat.color.setHex(0xe5e6e0);
      this.rainLines.visible = false;
      this.city.skyDome.visible = false;
      this.city.stringBulbMat.color.setHex(0xf4ead2);
      this.city.streetLightGlows.forEach((m) => m.color.setHex(0xf4ead2));
    }
  }

  public switchCharacter(id: CharacterId) {
    this.characterId = id;
    this.activeCustomCharId = null;
    this.customCharName = null;
    this.customCharWrapper = null;
    if (this.customCharUrl) {
      URL.revokeObjectURL(this.customCharUrl);
      this.customCharUrl = null;
    }
    const outfitIdx = this.garage.outfitIndex[id] ?? 0;
    const outfit = CHARACTERS[id].outfitColors[outfitIdx] || CHARACTERS[id].outfitColors[0];
    this.scene.remove(this.activeFootRig.root);
    this.activeFootRig = buildCharacterRig(
      this.textures.contactShadow,
      id,
      outfit.primary,
      outfit.secondary
    );
    enableHeroShadows(this.activeFootRig.root);
    this.activeFootRig.root.visible = !this.inVehicle && this.phase === 'playing';
    this.activeFootRig.root.position.set(this.footX, 0, this.footZ);
    this.scene.add(this.activeFootRig.root);
    this.syncTitlePreview();
    this.saveState();
    this.showToast(`Switched to ${CHARACTERS[id].name}`);
    this.emitHud();
  }

  public setOutfit(id: CharacterId, index: number) {
    this.garage.outfitIndex[id] = index;
    const outfit = CHARACTERS[id].outfitColors[index];
    if (outfit && id === this.characterId) {
      this.activeFootRig.setOutfit(outfit.primary, outfit.secondary);
    }
    this.saveState();
    this.emitHud();
  }

  public setPaint(hex: string) {
    this.garage.paintHex = hex;
    if (this.playerVehicleRig.bodyMesh) {
      const col = new THREE.Color(hex);
      this.playerVehicleRig.bodyMesh.forEach((m) => {
        const mat = m.material as THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;
        mat.color.copy(col);
      });
    }
    this.saveState();
    this.emitHud();
  }

  public setUnderglow(hex: string) {
    this.garage.underglowHex = hex;
    const mat = this.playerVehicleRig.underglowMat;
    if (mat) {
      const enabled = hex !== '#000000';
      mat.color.set(hex);
      mat.opacity = enabled ? 0.34 : 0;
      this.playerVehicleRig.root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh && (obj as THREE.Mesh).material === mat) {
          obj.visible = enabled;
        }
      });
    }
    this.saveState();
    this.emitHud();
  }

  public selectOrBuyVehicle(id: VehicleId) {
    const spec = VEHICLES[id];
    if (!this.garage.unlockedVehicles.includes(id)) {
      if (this.cash < spec.unlockCost) {
        this.showToast(`Need $${spec.unlockCost} to unlock ${spec.name}`);
        return;
      }
      this.cash -= spec.unlockCost;
      this.garage.unlockedVehicles.push(id);
      if (spec.isEV) {
        this.ecoPoints += 120;
      }
      this.showToast(`Unlocked ${spec.name}!`);
    }
    this.activeCustomCarId = null;
    this.customModelName = null;
    this.customModelWrapper = null;
    if (this.customModelUrl) {
      URL.revokeObjectURL(this.customModelUrl);
      this.customModelUrl = null;
    }
    this.garage.selectedVehicle = id;
    this.rebuildPlayerVehicle();
    this.saveState();
    this.emitHud();
  }

  private async hydrateBundledModels() {
    try {
      const res = await fetch('/models/manifest.json', { cache: 'no-cache' });
      if (!res.ok) return;
      const manifest = (await res.json()) as {
        cars?: { name: string; file: string; rotDeg?: number; scale?: number }[];
        characters?: { name: string; file: string; rotDeg?: number; scale?: number }[];
      };
      const existingIds = new Set(this.savedAssets.map((a) => a.id));

      const ingestList = async (
        items: { name: string; file: string; rotDeg?: number; scale?: number }[] | undefined,
        category: 'car' | 'character'
      ) => {
        if (!Array.isArray(items)) return;
        for (const item of items) {
          if (!item?.file) continue;
          const safeId = `bundled_${category}_${item.file.replace(/[^a-z0-9]/gi, '_')}`;
          if (existingIds.has(safeId)) continue;
          try {
            const fileRes = await fetch(item.file);
            if (!fileRes.ok) continue;
            const data = await fileRes.arrayBuffer();
            const record: StoredAssetRecord = {
              id: safeId,
              name: item.name || item.file.split('/').pop()?.replace(/\.(glb|gltf)$/i, '') || 'Model',
              category,
              data,
              rotDeg: item.rotDeg ?? 0,
              scale: item.scale ?? 1.0,
              sizeBytes: data.byteLength,
              triCount: 0,
              createdAt: Date.now(),
            };
            await saveStoredAsset(record);
            existingIds.add(safeId);
            if (category === 'car' && !this.activeCustomCarId) {
              this.activeCustomCarId = safeId;
            }
            if (category === 'character' && !this.activeCustomCharId) {
              this.activeCustomCharId = safeId;
            }
          } catch {
            // Skip unreadable bundled entry cleanly
          }
        }
      };

      await ingestList(manifest.cars, 'car');
      await ingestList(manifest.characters, 'character');
    } catch {
      // No bundled manifest or offline
    }
  }

  private async hydrateSavedAssets() {
    this.savedAssets = await listStoredAssets();
    if (this.disposed) return;

    // Auto-import any .GLB cars/characters permanently placed in public/models/manifest.json
    await this.hydrateBundledModels();
    if (this.disposed) return;
    this.savedAssets = await listStoredAssets();

    // One-time reset of stale manual rotDeg saved before automatic nose-orientation detection
    try {
      if (localStorage.getItem('ks_auto_yaw_v2') !== '1') {
        localStorage.setItem('ks_auto_yaw_v2', '1');
        for (const a of this.savedAssets) {
          if (a.rotDeg !== 0) {
            await updateStoredAssetTransform(a.id, { rotDeg: 0 });
          }
        }
        this.savedAssets = await listStoredAssets();
      }
    } catch {
      // Ignore storage restrictions
    }

    if (this.activeCustomCarId) {
      const rec = await getStoredAsset(this.activeCustomCarId);
      if (rec && rec.category === 'car') {
        await this.applyCarRecord(rec, true);
      } else {
        this.activeCustomCarId = null;
      }
    }
    if (this.activeCustomCharId) {
      const rec = await getStoredAsset(this.activeCustomCharId);
      if (rec && rec.category === 'character') {
        await this.applyCharRecord(rec, true);
      } else {
        this.activeCustomCharId = null;
      }
    }
    // Automatically upgrade road traffic & sidewalk pedestrians to use all saved/bundled .GLB models
    await this.rebuildWorldCustomModels();
    if (!this.disposed) this.emitHud();
  }

  private async buildPrototypeFromRecord(rec: StoredAssetRecord): Promise<CustomModelProto | null> {
    const blob = new Blob([rec.data], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      const model = gltf.scene;
      const triCount = optimizeGlbScene(model, rec.category === 'car');

      _tmpBox.setFromObject(model);
      _tmpBox.getSize(_tmpSize);
      _tmpBox.getCenter(_tmpCenter);
      const autoYawDeg = computeAutoYawOffsetDeg(model, rec.category, _tmpSize);
      model.position.set(-_tmpCenter.x, -_tmpBox.min.y, -_tmpCenter.z);

      const lower = rec.name.toLowerCase();
      const isBus = rec.category === 'car' && (lower.includes('bus') || lower.includes('truck') || lower.includes('van'));
      const isBike =
        rec.category === 'car' &&
        /(bike|moto|quad|atv|seaside|beach|scooter|cycle)/i.test(lower);
      const length = rec.category === 'car' ? (isBus ? 8.2 : isBike ? 2.6 : 4.85) : 0.7;
      const baseScale =
        rec.category === 'car'
          ? length / Math.max(_tmpSize.x, _tmpSize.z, 0.001)
          : 1.78 / Math.max(_tmpSize.y, 0.001);

      return {
        id: rec.id,
        name: rec.name,
        model,
        animations: gltf.animations || [],
        baseScale,
        autoYawDeg,
        rotDeg: rec.rotDeg ?? 0,
        userScale: rec.scale ?? 1,
        triCount,
        isBus,
        isBike,
        length,
      };
    } catch {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private async rebuildWorldCustomModels() {
    const carAssets = this.savedAssets.filter((a) => a.category === 'car');
    const charAssets = this.savedAssets.filter((a) => a.category === 'character');

    const newCarProtos: CustomModelProto[] = [];
    for (const meta of carAssets) {
      if (this.disposed) return;
      const rec = await getStoredAsset(meta.id);
      if (!rec) continue;
      const proto = await this.buildPrototypeFromRecord(rec);
      if (proto) {
        newCarProtos.push(proto);
        if (meta.triCount === 0 && proto.triCount > 0) {
          this.savedAssets = this.savedAssets.map((a) =>
            a.id === meta.id ? { ...a, triCount: proto.triCount } : a
          );
        }
      }
      // Yield a frame so the intro promo video never freezes during background .glb parsing
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    const newCharProtos: CustomModelProto[] = [];
    for (const meta of charAssets) {
      if (this.disposed) return;
      const rec = await getStoredAsset(meta.id);
      if (!rec) continue;
      const proto = await this.buildPrototypeFromRecord(rec);
      if (proto) {
        newCharProtos.push(proto);
        if (meta.triCount === 0 && proto.triCount > 0) {
          this.savedAssets = this.savedAssets.map((a) =>
            a.id === meta.id ? { ...a, triCount: proto.triCount } : a
          );
        }
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (this.disposed) return;
    this.customCarProtos = newCarProtos;
    this.customCharProtos = newCharProtos;

    // Replace city traffic with uploaded .GLB cars/buses and Clifton Beach seaside bikes with uploaded quad/bike .GLB
    if (this.customCarProtos.length > 0) {
      const cityCarProtos = this.customCarProtos.filter((p) => !p.isBike);
      const bikeProtos = this.customCarProtos.filter((p) => p.isBike);
      this.parkedBikeRig.root.visible = cityCarProtos.length === 0;
      const dummyBrakeMat = new THREE.MeshLambertMaterial({ color: 0xcc1e1e, emissive: 0xff1e27 });
      this.traffic.forEach((ag, i) => {
        const isSeaside = ag.kind === 'seaside_bike';
        // Keep built-in coastal bike on Clifton Beach if no bike/quad .GLB is uploaded yet
        const pool = isSeaside
          ? bikeProtos
          : cityCarProtos.length > 0
            ? cityCarProtos
            : this.customCarProtos;
        if (pool.length === 0) return;

        const proto = pool[i % pool.length];
        const clonedModel = proto.model.clone(true);
        const pivot = new THREE.Group();
        pivot.add(clonedModel);
        pivot.scale.setScalar(proto.baseScale * proto.userScale);
        pivot.rotation.y = THREE.MathUtils.degToRad(proto.autoYawDeg + proto.rotDeg);

        const root = new THREE.Group();
        const shadowW = proto.isBus ? 3.8 : proto.isBike ? 1.8 : 3.0;
        const shadowL = proto.isBus ? 9.2 : proto.isBike ? 3.2 : 5.6;
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(shadowW, shadowL),
          new THREE.MeshBasicMaterial({
            map: this.textures.contactShadow,
            transparent: true,
            depthWrite: false,
            opacity: 0.78,
          })
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = 0.062;
        root.add(shadowPlane, pivot);
        root.position.set(ag.x, 0, ag.z);
        root.rotation.y = ag.yaw;

        this.scene.remove(ag.rig.root);
        this.scene.add(root);
        ag.rig = {
          root,
          brakeMat: dummyBrakeMat,
          wheels: [],
          frontWheelPivots: [],
          halfW: proto.isBus ? 1.4 : proto.isBike ? 0.6 : 1.1,
          halfL: proto.length * 0.52,
        };
        ag.length = proto.length;
        ag.customAssetId = proto.id;
      });
    } else {
      this.parkedBikeRig.root.visible = true;
    }

    // Replace blocky sidewalk pedestrians with lightweight shared clones of all uploaded .GLB characters
    if (this.customCharProtos.length > 0) {
      const dummyLimb = new THREE.Group();
      const dummyTorso = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
      dummyTorso.visible = false;
      this.peds.forEach((p, i) => {
        const proto = this.customCharProtos[i % this.customCharProtos.length];
        // Use SkeletonUtils.clone so animated rigged Mixamo/RPM characters keep working skeletons
        const clonedModel = SkeletonUtils.clone(proto.model);
        const pivot = new THREE.Group();
        pivot.add(clonedModel);
        pivot.scale.setScalar(proto.baseScale * proto.userScale);
        pivot.rotation.y = THREE.MathUtils.degToRad(proto.autoYawDeg + proto.rotDeg);

        let mixer: THREE.AnimationMixer | undefined;
        let charBones: CharBones | undefined;
        if (proto.animations.length > 0) {
          mixer = new THREE.AnimationMixer(clonedModel);
          const action = mixer.clipAction(proto.animations[0]);
          action.time = Math.random() * 1.2;
          action.play();
        } else {
          charBones = captureAndRelaxCharBones(clonedModel);
        }

        const root = new THREE.Group();
        const shadowPlane = new THREE.Mesh(
          new THREE.PlaneGeometry(0.95, 0.95),
          new THREE.MeshBasicMaterial({
            map: this.textures.contactShadow,
            transparent: true,
            depthWrite: false,
            opacity: 0.72,
          })
        );
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = 0.03;
        root.add(shadowPlane, pivot);
        root.position.set(p.x, 0.22, p.z);
        root.rotation.y = p.dir === -1 ? 0 : Math.PI;

        this.scene.remove(p.rig.root);
        this.scene.add(root);
        p.rig = {
          root,
          leftLeg: dummyLimb,
          rightLeg: dummyLimb,
          leftArm: dummyLimb,
          rightArm: dummyLimb,
          torso: dummyTorso,
          headGroup: dummyLimb,
          setOutfit: () => {},
        };
        p.isCustomGlb = true;
        p.customAssetId = proto.id;
        p.mixer = mixer;
        p.charBones = charBones;
      });
    }
  }

  private syncCustomClonesTransform(assetId: string, category: 'car' | 'character', rotDeg: number, userScale: number) {
    if (category === 'car') {
      const proto = this.customCarProtos.find((p) => p.id === assetId);
      if (!proto) return;
      proto.rotDeg = rotDeg;
      proto.userScale = userScale;
      for (const ag of this.traffic) {
        if (ag.customAssetId === assetId && ag.rig.root.children[1]) {
          const pivot = ag.rig.root.children[1];
          pivot.rotation.y = THREE.MathUtils.degToRad(proto.autoYawDeg + rotDeg);
          pivot.scale.setScalar(proto.baseScale * userScale);
        }
      }
    } else {
      const proto = this.customCharProtos.find((p) => p.id === assetId);
      if (!proto) return;
      proto.rotDeg = rotDeg;
      proto.userScale = userScale;
      for (const ped of this.peds) {
        if (ped.customAssetId === assetId && ped.rig.root.children[1]) {
          const pivot = ped.rig.root.children[1];
          pivot.rotation.y = THREE.MathUtils.degToRad(proto.autoYawDeg + rotDeg);
          pivot.scale.setScalar(proto.baseScale * userScale);
        }
      }
    }
  }

  private async applyCarRecord(rec: StoredAssetRecord, silent = false) {
    if (this.customModelUrl) {
      URL.revokeObjectURL(this.customModelUrl);
      this.customModelUrl = null;
    }
    const blob = new Blob([rec.data], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    this.customModelUrl = url;

    const gltf = await this.gltfLoader.loadAsync(url);
    const model = gltf.scene;
    const triCount = optimizeGlbScene(model, true);

    // Do NOT rotate un-centered .glb wheel meshes (their pivots often sit at car origin, making tires float over the roof)
    const autoWheels: THREE.Object3D[] = [];

    _tmpBox.setFromObject(model);
    _tmpBox.getSize(_tmpSize);
    _tmpBox.getCenter(_tmpCenter);

    const lower = rec.name.toLowerCase();
    const isBus = lower.includes('bus') || lower.includes('truck') || lower.includes('van');
    const isBike = /(bike|moto|quad|atv|seaside|beach|scooter|cycle)/i.test(lower);
    const targetLen = isBus ? 8.2 : isBike ? 2.6 : 4.85;
    const maxHoriz = Math.max(_tmpSize.x, _tmpSize.z, 0.001);
    const baseScale = targetLen / maxHoriz;
    const autoYawDeg = computeAutoYawOffsetDeg(model, 'car', _tmpSize);
    this.customModelBaseScale = baseScale;
    this.customModelAutoYawDeg = autoYawDeg;
    this.customModelScale = rec.scale;
    this.customModelRotDeg = rec.rotDeg;

    model.position.set(-_tmpCenter.x, -_tmpBox.min.y, -_tmpCenter.z);

    const innerPivot = new THREE.Group();
    innerPivot.add(model);
    innerPivot.scale.setScalar(baseScale * this.customModelScale);
    innerPivot.rotation.y = THREE.MathUtils.degToRad(this.customModelAutoYawDeg + this.customModelRotDeg);

    const root = new THREE.Group();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(isBus ? 3.8 : isBike ? 1.8 : 3.1, isBus ? 9.2 : isBike ? 3.2 : 5.8),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.062;

    // Soft radial underglow (never a sharp white rectangle on the road!)
    const hasGlow = this.garage.underglowHex && this.garage.underglowHex !== '#000000';
    const underglowMat = new THREE.MeshBasicMaterial({
      map: this.textures.bulbHalo,
      color: new THREE.Color(hasGlow ? this.garage.underglowHex : '#000000'),
      transparent: true,
      opacity: hasGlow ? 0.34 : 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const underglowPlane = new THREE.Mesh(new THREE.PlaneGeometry(isBus ? 4.2 : 3.2, isBus ? 8.8 : 5.4), underglowMat);
    underglowPlane.rotation.x = -Math.PI / 2;
    underglowPlane.position.y = 0.068;
    underglowPlane.visible = Boolean(hasGlow);

    const dummyBrakeMat = new THREE.MeshLambertMaterial({
      color: 0xcc1e1e,
      emissive: 0xff1e27,
      emissiveIntensity: 1.5,
    });

    root.add(shadowPlane, underglowPlane, innerPivot);
    root.position.set(this.carX, 0, this.carZ);
    root.rotation.y = this.carYaw;

    this.scene.remove(this.playerVehicleRig.root);
    this.customModelWrapper = innerPivot;
    this.customModelName = rec.name;
    this.activeCustomCarId = rec.id;
    this.playerVehicleRig = {
      root,
      underglowMat,
      brakeMat: dummyBrakeMat,
      wheels: autoWheels,
      frontWheelPivots: [],
      halfW: 1.1,
      halfL: 2.5,
    };
    enableHeroShadows(innerPivot);
    this.scene.add(root);
    this.saveState();
    if (!silent) {
      this.audio.playCheckpoint();
      const heavyNote = triCount > 45000 ? ' (High poly — low-poly recommended)' : '';
      this.showToast(`Active Car: ${rec.name}${heavyNote}`);
    }
    this.emitHud();
  }

  private async applyCharRecord(rec: StoredAssetRecord, silent = false) {
    if (this.customCharUrl) {
      URL.revokeObjectURL(this.customCharUrl);
      this.customCharUrl = null;
    }
    const blob = new Blob([rec.data], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    this.customCharUrl = url;

    const gltf = await this.gltfLoader.loadAsync(url);
    const model = gltf.scene;
    const triCount = optimizeGlbScene(model);

    _tmpBox.setFromObject(model);
    _tmpBox.getSize(_tmpSize);
    _tmpBox.getCenter(_tmpCenter);

    const baseScale = 1.78 / Math.max(_tmpSize.y, 0.001);
    const autoYawDeg = computeAutoYawOffsetDeg(model, 'character', _tmpSize);
    this.customCharBaseScale = baseScale;
    this.customCharAutoYawDeg = autoYawDeg;
    this.customCharScale = rec.scale;
    this.customCharRotDeg = rec.rotDeg;

    model.position.set(-_tmpCenter.x, -_tmpBox.min.y, -_tmpCenter.z);

    const innerPivot = new THREE.Group();
    innerPivot.add(model);
    innerPivot.scale.setScalar(baseScale * this.customCharScale);
    innerPivot.rotation.y = THREE.MathUtils.degToRad(this.customCharAutoYawDeg + this.customCharRotDeg);

    const root = new THREE.Group();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.95),
      new THREE.MeshBasicMaterial({
        map: this.textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity: 0.78,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.03;
    root.add(shadowPlane, innerPivot);
    root.position.set(this.footX, 0, this.footZ);
    root.rotation.y = this.footYaw;
    root.visible = !this.inVehicle;

    const dummyLimb = new THREE.Group();
    const dummyTorso = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01));
    dummyTorso.visible = false;

    this.scene.remove(this.activeFootRig.root);
    this.customCharWrapper = innerPivot;
    if (this.customCharMixer) {
      this.customCharMixer.stopAllAction();
      this.customCharMixer = null;
    }
    this.customCharBones = undefined;
    if (gltf.animations && gltf.animations.length > 0) {
      this.customCharMixer = new THREE.AnimationMixer(model);
      this.customCharMixer.clipAction(gltf.animations[0]).play();
    } else {
      this.customCharBones = captureAndRelaxCharBones(model);
    }
    this.customCharName = rec.name;
    this.activeCustomCharId = rec.id;
    this.activeFootRig = {
      root,
      leftLeg: dummyLimb,
      rightLeg: dummyLimb,
      leftArm: dummyLimb,
      rightArm: dummyLimb,
      torso: dummyTorso,
      headGroup: dummyLimb,
      setOutfit: () => {},
    };
    enableHeroShadows(innerPivot);
    this.scene.add(root);

    // Keep all built-in characters hidden; keep the player seated inside the car during play (press F to step out)
    this.bilalRig.root.visible = false;
    this.razaRig.root.visible = false;
    if (this.phase === 'title' || this.phase === 'intro_splash') {
      this.syncTitlePreview();
    } else {
      root.visible = !this.inVehicle;
    }

    this.saveState();
    if (!silent) {
      this.audio.playCheckpoint();
      const heavyNote = triCount > 45000 ? ' (High poly)' : '';
      this.showToast(`Equipped: ${rec.name} (Press F to exit/enter car)${heavyNote}`);
    }
    this.emitHud();
  }

  public async loadCustomCarGlb(file: File) {
    this.audio.unlock();
    this.showToast(`Saving & optimizing ${file.name}...`);
    this.emitHud();
    try {
      const data = await file.arrayBuffer();
      const probeUrl = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
      let rotDeg = 0;
      let triCount = 0;
      try {
        const gltf = await this.gltfLoader.loadAsync(probeUrl);
        triCount = optimizeGlbScene(gltf.scene);
        _tmpBox.setFromObject(gltf.scene);
        _tmpBox.getSize(_tmpSize);
        rotDeg = _tmpSize.x > _tmpSize.z * 1.15 ? 90 : 0;
      } finally {
        URL.revokeObjectURL(probeUrl);
      }
      const record: StoredAssetRecord = {
        id: `car_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.(glb|gltf)$/i, ''),
        category: 'car',
        data,
        rotDeg,
        scale: 1.0,
        sizeBytes: data.byteLength,
        triCount,
        createdAt: Date.now(),
      };
      await saveStoredAsset(record);
      this.savedAssets = await listStoredAssets();
      await this.applyCarRecord(record);
      void this.rebuildWorldCustomModels();
    } catch {
      this.showToast('Could not load GLB (verify valid .glb/.gltf file)');
      this.emitHud();
    }
  }

  public async loadCustomCharGlb(file: File) {
    this.audio.unlock();
    this.showToast(`Saving & optimizing ${file.name}...`);
    this.emitHud();
    try {
      const data = await file.arrayBuffer();
      const probeUrl = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }));
      let triCount = 0;
      try {
        const gltf = await this.gltfLoader.loadAsync(probeUrl);
        triCount = optimizeGlbScene(gltf.scene);
      } finally {
        URL.revokeObjectURL(probeUrl);
      }
      const record: StoredAssetRecord = {
        id: `char_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name.replace(/\.(glb|gltf)$/i, ''),
        category: 'character',
        data,
        rotDeg: 0,
        scale: 1.0,
        sizeBytes: data.byteLength,
        triCount,
        createdAt: Date.now(),
      };
      await saveStoredAsset(record);
      this.savedAssets = await listStoredAssets();
      await this.applyCharRecord(record);
      void this.rebuildWorldCustomModels();
    } catch {
      this.showToast('Could not load Character GLB');
      this.emitHud();
    }
  }

  public async activateSavedAsset(id: string) {
    const rec = await getStoredAsset(id);
    if (!rec) return;
    try {
      if (rec.category === 'car') {
        await this.applyCarRecord(rec);
      } else {
        await this.applyCharRecord(rec);
      }
    } catch {
      this.showToast('Could not activate saved model');
    }
  }

  public async deleteSavedAsset(id: string) {
    await deleteStoredAsset(id);
    if (this.activeCustomCarId === id) {
      this.clearCustomCar();
    }
    if (this.activeCustomCharId === id) {
      this.clearCustomChar();
    }
    this.savedAssets = await listStoredAssets();
    void this.rebuildWorldCustomModels();
    this.showToast('Removed saved .GLB model');
    this.emitHud();
  }

  public rotateCustomCar() {
    if (!this.customModelWrapper) return;
    this.customModelRotDeg = (this.customModelRotDeg + 90) % 360;
    this.customModelWrapper.rotation.y = THREE.MathUtils.degToRad(
      this.customModelAutoYawDeg + this.customModelRotDeg
    );
    if (this.activeCustomCarId) {
      void updateStoredAssetTransform(this.activeCustomCarId, { rotDeg: this.customModelRotDeg });
      this.savedAssets = this.savedAssets.map((a) =>
        a.id === this.activeCustomCarId ? { ...a, rotDeg: this.customModelRotDeg } : a
      );
      this.syncCustomClonesTransform(this.activeCustomCarId, 'car', this.customModelRotDeg, this.customModelScale);
    }
    this.showToast(`Car angle: ${this.customModelRotDeg}°`);
    this.emitHud();
  }

  public setCustomCarScale(scale: number) {
    if (!this.customModelWrapper) return;
    this.customModelScale = THREE.MathUtils.clamp(scale, 0.5, 2.0);
    this.customModelWrapper.scale.setScalar(this.customModelBaseScale * this.customModelScale);
    if (this.activeCustomCarId) {
      void updateStoredAssetTransform(this.activeCustomCarId, { scale: this.customModelScale });
      this.savedAssets = this.savedAssets.map((a) =>
        a.id === this.activeCustomCarId ? { ...a, scale: this.customModelScale } : a
      );
      this.syncCustomClonesTransform(this.activeCustomCarId, 'car', this.customModelRotDeg, this.customModelScale);
    }
    this.emitHud();
  }

  public rotateCustomChar() {
    if (!this.customCharWrapper) return;
    this.customCharRotDeg = (this.customCharRotDeg + 90) % 360;
    this.customCharWrapper.rotation.y = THREE.MathUtils.degToRad(
      this.customCharAutoYawDeg + this.customCharRotDeg
    );
    if (this.activeCustomCharId) {
      void updateStoredAssetTransform(this.activeCustomCharId, { rotDeg: this.customCharRotDeg });
      this.savedAssets = this.savedAssets.map((a) =>
        a.id === this.activeCustomCharId ? { ...a, rotDeg: this.customCharRotDeg } : a
      );
      this.syncCustomClonesTransform(this.activeCustomCharId, 'character', this.customCharRotDeg, this.customCharScale);
    }
    this.showToast(`Character angle: ${this.customCharRotDeg}°`);
    this.emitHud();
  }

  public setCustomCharScale(scale: number) {
    if (!this.customCharWrapper) return;
    this.customCharScale = THREE.MathUtils.clamp(scale, 0.5, 2.0);
    this.customCharWrapper.scale.setScalar(this.customCharBaseScale * this.customCharScale);
    if (this.activeCustomCharId) {
      void updateStoredAssetTransform(this.activeCustomCharId, { scale: this.customCharScale });
      this.savedAssets = this.savedAssets.map((a) =>
        a.id === this.activeCustomCharId ? { ...a, scale: this.customCharScale } : a
      );
      this.syncCustomClonesTransform(this.activeCustomCharId, 'character', this.customCharRotDeg, this.customCharScale);
    }
    this.emitHud();
  }

  public clearCustomCar() {
    this.activeCustomCarId = null;
    this.customModelName = null;
    this.customModelWrapper = null;
    if (this.customModelUrl) {
      URL.revokeObjectURL(this.customModelUrl);
      this.customModelUrl = null;
    }
    this.rebuildPlayerVehicle();
    this.saveState();
    this.showToast('Restored default Karachi vehicle');
    this.emitHud();
  }

  public clearCustomChar() {
    this.switchCharacter(this.characterId);
  }

  public upgradeStat(stat: 'engineLevel' | 'turboLevel' | 'tireLevel') {
    const current = this.garage[stat];
    if (current >= 3) {
      this.showToast('Already maxed out!');
      return;
    }
    const cost = current * 350;
    if (this.cash < cost) {
      this.showToast(`Need $${cost} for upgrade`);
      return;
    }
    this.cash -= cost;
    this.garage[stat] = current + 1;
    this.audio.playCheckpoint();
    this.showToast(`Upgraded to Level ${current + 1}!`);
    this.saveState();
    this.emitHud();
  }

  private rebuildPlayerVehicle() {
    this.scene.remove(this.playerVehicleRig.root);
    this.playerVehicleRig = buildVehicleById(
      this.garage.selectedVehicle,
      this.textures.contactShadow,
      this.garage.paintHex,
      this.garage.underglowHex
    );
    enableHeroShadows(this.playerVehicleRig.root);
    this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
    this.playerVehicleRig.root.rotation.y = this.carYaw;
    this.scene.add(this.playerVehicleRig.root);
  }

  public summonRide() {
    this.audio.playHorn();
    if (!this.inVehicle) {
      this.carX = this.footX + 2.2;
      this.carZ = this.footZ - 2.0;
      this.carYaw = this.footYaw;
      this.carSpeed = 0;
      this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
      this.playerVehicleRig.root.rotation.y = this.carYaw;
    }
    this.showToast(`${VEHICLES[this.garage.selectedVehicle].name} delivered!`);
    this.emitHud();
  }

  public interactLandmark() {
    if (!this.currentLandmark) return;
    if (this.currentLandmark.type === 'chai') {
      this.stamina = 100;
      this.health = Math.min(this.maxHealth, this.health + 45);
      this.cash = Math.max(0, this.cash - 15);
      this.audio.playCheckpoint();
      this.showToast('Chai Paratha enjoyed — Stamina & Health restored!');
    } else if (this.currentLandmark.type === 'ev') {
      this.nitro = 100;
      this.ecoPoints += 45;
      this.rewardPoints += 25;
      this.audio.playCheckpoint();
      this.showToast('Solar EV Fast Charge complete (+45 Eco Pts)');
    } else if (this.currentLandmark.type === 'safehouse') {
      this.health = this.maxHealth;
      this.stamina = 100;
      this.wantedLevel = 0;
      this.saveState();
      this.audio.playCheckpoint();
      this.showToast('Rested at Sea View Safehouse — Game Saved');
    } else if (this.currentLandmark.type === 'garage') {
      this.showToast('Open Garage tab to tune paint, turbo & tires');
    }
    this.emitHud();
  }

  public toggleVehicleExit() {
    if (this.phase !== 'playing') return;
    if (this.inVehicle) {
      this.inVehicle = false;
      this.footX = this.carX + Math.cos(this.carYaw) * 2.1;
      this.footZ = this.carZ - Math.sin(this.carYaw) * 2.1;
      this.footYaw = this.carYaw;
      this.activeFootRig.root.position.set(this.footX, 0, this.footZ);
      this.activeFootRig.root.rotation.y = this.footYaw;
      this.activeFootRig.root.visible = true;
      this.carSpeed = 0;
      this.showToast('On Foot — Press F near vehicle to enter');
    } else {
      const dist = Math.hypot(this.footX - this.carX, this.footZ - this.carZ);
      if (dist < 6.5) {
        this.inVehicle = true;
        this.activeFootRig.root.visible = false;
        this.showToast(`Driving ${VEHICLES[this.garage.selectedVehicle].name}`);
      } else {
        this.showToast('Move closer to your vehicle or summon via Phone');
      }
    }
    this.emitHud();
  }

  public setRadioStation(station: RadioStationId) {
    this.audio.unlock();
    this.audio.setRadioStation(station);
    this.emitHud();
  }

  public toggleMute() {
    this.audio.unlock();
    this.audio.setMuted(!this.audio.muted);
    this.emitHud();
  }

  public toggleVoice() {
    this.audio.voiceEnabled = !this.audio.voiceEnabled;
    this.emitHud();
  }

  public setTouchInput(patch: Partial<typeof this.touchInput>) {
    this.audio.unlock();
    Object.assign(this.touchInput, patch);
  }

  public honk() {
    this.audio.unlock();
    this.audio.playHorn();
  }

  public markMessagesRead() {
    this.messages = this.messages.map((m) => ({ ...m, unread: false }));
    this.emitHud();
  }

  private showToast(msg: string) {
    this.statusToast = msg;
    this.toastTimer = 2.8;
  }

  private advanceDialogue() {
    const next = this.dialogueQueue.shift() || null;
    this.currentDialogue = next;
    this.dialogueTimer = next ? next.duration : 0;
    if (next) {
      this.audio.speakDialogue(next.speakerId, next.text);
    }
  }

  private updateBeaconPosition() {
    if (!this.activeMission) {
      this.beaconGroup.visible = false;
      return;
    }
    const cp = this.activeMission.checkpoints[this.checkpointIndex];
    if (!cp) {
      this.beaconGroup.visible = false;
      return;
    }
    this.beaconGroup.visible = true;
    this.beaconGroup.position.set(cp.x, 0, cp.z);
  }

  // --- Event Listeners ---

  private handleResize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.setSize(w, h);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
      e.preventDefault();
    }
    this.keys.add(k);
    this.audio.unlock();

    if (k === 'c') this.toggleCameraMode();
    if (k === 'h') this.honk();
    if (k === 'f') this.toggleVehicleExit();
    if (k === 'e') this.interactLandmark();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.key.toLowerCase());
  };

  // --- Persistence ---

  private loadSave() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<SavePayload>;
      if (typeof parsed.cash === 'number') this.cash = parsed.cash;
      if (typeof parsed.rewardPoints === 'number') this.rewardPoints = parsed.rewardPoints;
      if (typeof parsed.ecoPoints === 'number') this.ecoPoints = parsed.ecoPoints;
      if (typeof parsed.xp === 'number') this.xp = parsed.xp;
      if (Array.isArray(parsed.achievements)) this.achievements = parsed.achievements;
      if (Array.isArray(parsed.completedMissions)) this.completedMissions = parsed.completedMissions;
      if (parsed.garage) {
        this.garage = { ...this.garage, ...parsed.garage };
      }
      if (typeof parsed.activeCustomCarId === 'string' || parsed.activeCustomCarId === null) {
        this.activeCustomCarId = parsed.activeCustomCarId;
      }
      if (typeof parsed.activeCustomCharId === 'string' || parsed.activeCustomCharId === null) {
        this.activeCustomCharId = parsed.activeCustomCharId;
      }
    } catch {
      // ignore corrupted save
    }
  }

  private saveState() {
    try {
      const payload: SavePayload = {
        cash: Math.round(this.cash),
        rewardPoints: Math.round(this.rewardPoints),
        ecoPoints: Math.round(this.ecoPoints),
        xp: Math.round(this.xp),
        achievements: this.achievements,
        completedMissions: this.completedMissions,
        garage: this.garage,
        activeCustomCarId: this.activeCustomCarId,
        activeCustomCharId: this.activeCustomCharId,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }

  public repairVehicle() {
    if (this.vehicleHealth >= 99) {
      this.showToast('Vehicle already in perfect condition');
      return;
    }
    const cost = 150;
    if (this.cash < cost) {
      this.showToast(`Need $${cost} to repair vehicle`);
      return;
    }
    this.cash -= cost;
    this.vehicleHealth = 100;
    this.health = Math.min(this.maxHealth, this.health + 40);
    this.audio.playCheckpoint();
    this.showToast('Vehicle repaired to 100%!');
    this.saveState();
    this.emitHud();
  }

  private getDistrictName(x: number, z: number): string {
    if (z > 82) return 'Clifton Beach';
    if (z < -138 && x < -14) return 'Saddar · Empress Market';
    if (z < -138 && x >= -14) return 'Burns Road Food Street';
    if (x < -120) return 'Port Road Highway';
    return 'Shahrah-e-Faisal';
  }

  private getPoliceRank(): string {
    if (this.wantedLevel >= 3) return 'Most Wanted';
    if (this.wantedLevel === 2) return 'Wanted';
    if (this.wantedLevel === 1) return 'Traffic Watch';
    return this.xp >= 300 ? 'Trusted Citizen' : 'Clean Record';
  }

  private unlockAchievement(id: string, title: string, xpGain = 50) {
    if (this.achievements.includes(id)) return;
    this.achievements.push(id);
    this.xp += xpGain;
    this.showToast(`Achievement: ${title} (+${xpGain} XP)`);
    this.saveState();
  }

  // --- Core Simulation Loop ---

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    // Frame-rate independent clamped deltaTime via THREE.Clock (locks fast arcade feel across all displays)
    const dt = Math.min(this.clock.getDelta(), 0.05) || 0.016;
    const now = performance.now();
    const rawFrameMs = this.lastTime > 0 ? now - this.lastTime : 16.7;
    this.lastTime = now;
    this.elapsed += dt;

    // Auto-detect PCs without dedicated GPU / slow mobile browsers and switch to smooth mode
    if (!this.perfAutoScaled && this.elapsed > 2.0 && rawFrameMs < 500) {
      this.perfSampleFrames += 1;
      this.perfSampleMs += rawFrameMs;
      if (this.perfSampleFrames >= 40) {
        const avgMs = this.perfSampleMs / this.perfSampleFrames;
        if (avgMs > 38) {
          this.applyFastFallback();
        }
        this.perfSampleFrames = 0;
        this.perfSampleMs = 0;
      }
    }

    this.stepSimulation(dt);
    this.renderer.render(this.scene, this.camera);

    if (now - this.lastHudEmit > 150) {
      this.emitHud();
      this.lastHudEmit = now;
    }

    // Run smooth native requestAnimationFrame everywhere (removes artificial 80ms / 12 FPS software-GL cap)
    this.frameId = requestAnimationFrame(this.tick);
  };

  private applyFastFallback() {
    this.perfAutoScaled = true;
    this.isLowEnd = true;
    this.activePixelRatio = Math.min(window.devicePixelRatio, 0.85);
    this.renderer.setPixelRatio(this.activePixelRatio);
    this.renderer.shadowMap.enabled = false;
    this.keyLight.castShadow = false;
    this.camera.far = 260;
    this.camera.updateProjectionMatrix();
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.renderer.setSize(w, h);
    this.rainLines.geometry.setDrawRange(0, Math.floor(this.rainCount * 0.45) * 2);
  }

  private stepSimulation(dt: number) {
    // Timers
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.statusToast = null;
    }
    if (this.hitCooldown > 0) this.hitCooldown -= dt;
    if (this.shakeStrength > 0) this.shakeStrength = Math.max(0, this.shakeStrength - dt * 2.5);

    if (this.dialogueTimer > 0) {
      this.dialogueTimer -= dt;
      if (this.dialogueTimer <= 0) {
        this.advanceDialogue();
      }
    }

    // Check real-world 24-hour live clock every 5 seconds when Auto Time Sync is ON
    if (this.autoTimeSync && this.elapsed - this.lastClockCheck > 5) {
      this.lastClockCheck = this.elapsed;
      this.syncLiveClockWeather(false);
    }

    // Subtle beacon pulse rotation
    if (this.beaconGroup.visible) {
      this.beaconCylinder.rotation.y += dt * 0.9;
      const s = 1 + Math.sin(this.elapsed * 3.2) * 0.08;
      this.beaconRing.scale.set(s, s, 1);
    }

    // Distance culling beyond 180 units for static city props/buildings + dynamic traffic/peds
    const cullX = this.inVehicle ? this.carX : this.footX;
    const cullZ = this.inVehicle ? this.carZ : this.footZ;
    const cullList = this.city.cullableObjects;
    for (let i = 0; i < cullList.length; i++) {
      const e = cullList[i];
      const dx = e.x - cullX;
      const dz = e.z - cullZ;
      e.obj.visible = dx * dx + dz * dz <= e.maxDistSq;
    }

    // Step traffic & pedestrians in all phases so Karachi always feels alive
    this.stepTraffic(dt);
    this.stepPedestrians(dt);

    // Pre-game cinematic loading video sequence (live 3D fly-through down Shahrah-e-Faisal!)
    if (this.phase === 'intro_splash') {
      this.splashTimer += dt;
      const p = Math.min(1, this.splashTimer / this.splashDuration);
      const ease = 1 - Math.pow(1 - p, 2.2);
      this.camera.position.set(
        THREE.MathUtils.lerp(-4.5, 0.25, ease) + Math.sin(this.elapsed * 0.6) * 0.35,
        THREE.MathUtils.lerp(11.5, 2.35, ease),
        THREE.MathUtils.lerp(-78, 13.6, ease)
      );
      this.camera.lookAt(
        THREE.MathUtils.lerp(0, -0.1, ease),
        THREE.MathUtils.lerp(2.8, 2.05, ease),
        THREE.MathUtils.lerp(-140, -44, ease)
      );
      this.updateRain(dt, 0, THREE.MathUtils.lerp(-90, -18, ease));
      if (this.splashTimer >= this.splashDuration) {
        this.phase = 'title';
        this.syncTitlePreview();
        this.emitHud();
      }
      return;
    }

    // Subtle standing breathing animation on title screen
    if (this.phase === 'title') {
      this.bilalRig.torso.position.y = 1.16 + Math.sin(this.elapsed * 2.1) * 0.014;
      this.razaRig.torso.position.y = 1.16 + Math.sin(this.elapsed * 2.4 + 1) * 0.014;
      // Gentle living street camera drift echoing screenshot
      this.camera.position.set(
        0.25 + Math.sin(this.elapsed * 0.25) * 0.45,
        2.35 + Math.sin(this.elapsed * 0.35) * 0.08,
        13.6
      );
      this.camera.lookAt(-0.1, 2.05, -44);
      this.updateRain(dt, 0, -18);
      this.audio.updateContinuous(0, false, false, false, this.weather === 'monsoon' ? 1 : 0.45, 0, this.elapsed);
      return;
    }

    if (this.phase === 'intro_cutscene') {
      this.introTimer += dt;
      const t = Math.min(1, this.introTimer / 3.2);
      // Smoothly swing GT-R from hero street angle to launch alignment heading down Shahrah-e-Faisal!
      this.carX = THREE.MathUtils.damp(this.carX, -2.2, 2.2, dt);
      this.carZ = THREE.MathUtils.damp(this.carZ, 4.2, 2.2, dt);
      this.carYaw = THREE.MathUtils.damp(this.carYaw, 0, 2.6, dt);
      this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
      this.playerVehicleRig.root.rotation.y = this.carYaw;

      // Walk Bilal & Raza toward the GT-R doors smoothly
      this.bilalRig.root.position.lerp(_introBilalTarget, dt * 2.1);
      this.razaRig.root.position.lerp(_introRazaTarget, dt * 2.1);
      this.animateWalk(this.bilalRig, this.introTimer * 8);
      this.animateWalk(this.razaRig, this.introTimer * 8 + 1);

      // Smooth swoop behind the GT-R
      _camDesired.set(
        THREE.MathUtils.lerp(0.25, this.carX + 0.35, t),
        THREE.MathUtils.lerp(2.35, 3.15, t),
        THREE.MathUtils.lerp(13.6, this.carZ + 8.8, t)
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-5 * dt));
      this.camera.lookAt(this.carX, 1.45, this.carZ - 14);

      if (this.introTimer >= 2.1) {
        this.bilalRig.root.visible = false;
        this.razaRig.root.visible = false;
      }
      if (this.introTimer >= 3.25) {
        this.carX = -2.2;
        this.carZ = 4.2;
        this.carYaw = 0;
        this.phase = 'playing';
        this.showToast('Drive! Reach Port Road before 12:00 AM');
      }
      this.updateRain(dt, this.carX, this.carZ - 12);
      return;
    }

    // Active Gameplay
    const spec = VEHICLES[this.garage.selectedVehicle];
    let speedRatio = 0;
    let drifting = false;

    if (this.phase === 'playing') {
      if (this.inVehicle) {
        const up =
          this.keys.has('w') ||
          this.keys.has('arrowup') ||
          this.touchInput.throttle ||
          this.touchInput.boost;
        const down = this.keys.has('s') || this.keys.has('arrowdown') || this.touchInput.brake;
        const left = this.keys.has('a') || this.keys.has('arrowleft') || this.touchInput.steerLeft;
        const right = this.keys.has('d') || this.keys.has('arrowright') || this.touchInput.steerRight;
        const handbrake = this.keys.has(' ');
        const boost = (this.keys.has('shift') || this.touchInput.boost) && this.nitro > 4;

        const engineMult = 1 + (this.garage.engineLevel - 1) * 0.14;
        const turboMult = boost ? 1.35 + (this.garage.turboLevel - 1) * 0.1 : 1;
        const maxSpd = spec.maxSpeed * engineMult * turboMult;

        if (boost && up) {
          this.nitro = Math.max(0, this.nitro - (spec.isEV ? 12 : 20) * dt);
        } else {
          this.nitro = Math.min(100, this.nitro + (spec.isEV ? 10 : 7) * dt);
        }

        const accel = spec.accel * engineMult * (boost ? 1.72 : 1);
        if (up) {
          this.carSpeed += accel * dt;
        } else if (down) {
          if (this.carSpeed > 1) this.carSpeed -= accel * 1.9 * dt;
          else this.carSpeed -= accel * 0.85 * dt;
        } else {
          // Crisp arcade rolling drag
          this.carSpeed *= Math.exp(-1.9 * dt);
          if (Math.abs(this.carSpeed) < 0.2) this.carSpeed = 0;
        }

        if (handbrake) {
          this.carSpeed *= Math.exp(-3.2 * dt);
        }

        this.carSpeed = THREE.MathUtils.clamp(this.carSpeed, -18, maxSpd);

        // Snappy arcade steering & grip
        const targetSteer = (left ? 1 : 0) - (right ? 1 : 0);
        this.carSteer = THREE.MathUtils.damp(this.carSteer, targetSteer, 12.5, dt);

        const tireGrip = 1 + (this.garage.tireLevel - 1) * 0.18;
        const rainSlip = this.weather === 'monsoon' ? 0.84 : this.weather === 'night_rain' ? 0.92 : 1.0;
        const speedTurnFactor = THREE.MathUtils.clamp(Math.abs(this.carSpeed) / 7.5, 0, 1);
        const dirSign = this.carSpeed >= -0.2 ? 1 : -1;
        const driftBonus = handbrake ? 1.52 : 1;
        this.carYaw += this.carSteer * spec.handling * driftBonus * speedTurnFactor * dirSign * dt;

        // High-grip lateral control with clean drift slip on handbrake
        const targetLat = this.carSteer * Math.abs(this.carSpeed) * (handbrake ? 0.34 : 0.08 / (tireGrip * rainSlip));
        this.carLateralVel = THREE.MathUtils.damp(this.carLateralVel, targetLat, handbrake ? 4.0 : 10.5, dt);
        drifting = (handbrake || Math.abs(this.carLateralVel) > 2.4) && Math.abs(this.carSpeed) > 10;

        // Forward vector (-Z in Three.js local space rotated by yaw)
        _fwd.set(-Math.sin(this.carYaw), 0, -Math.cos(this.carYaw));
        _right.set(Math.cos(this.carYaw), 0, -Math.sin(this.carYaw));

        const nextX = this.carX + (_fwd.x * this.carSpeed - _right.x * this.carLateralVel) * dt;
        const nextZ = this.carZ + (_fwd.z * this.carSpeed - _right.z * this.carLateralVel) * dt;

        // World bounds (keep inside Karachi map + Arabian Sea edge!)
        this.carX = THREE.MathUtils.clamp(nextX, -205, 165);
        this.carZ = THREE.MathUtils.clamp(nextZ, -208, 128);

        // Building AABB collision pushout
        const r = this.playerVehicleRig.halfW + 0.45;
        for (const b of this.city.colliders) {
          if (
            this.carX > b.minX - r &&
            this.carX < b.maxX + r &&
            this.carZ > b.minZ - r &&
            this.carZ < b.maxZ + r
          ) {
            const penL = Math.abs(this.carX - (b.minX - r));
            const penR = Math.abs(b.maxX + r - this.carX);
            const penT = Math.abs(this.carZ - (b.minZ - r));
            const penB = Math.abs(b.maxZ + r - this.carZ);
            const m = Math.min(penL, penR, penT, penB);
            if (m === penL) this.carX = b.minX - r;
            else if (m === penR) this.carX = b.maxX + r;
            else if (m === penT) this.carZ = b.minZ - r;
            else this.carZ = b.maxZ + r;

            if (Math.abs(this.carSpeed) > 6 && this.hitCooldown <= 0) {
              this.audio.playImpact(Math.abs(this.carSpeed) / 35);
              this.shakeStrength = Math.min(0.65, Math.abs(this.carSpeed) / 55);
              this.hitCooldown = 0.35;
              const dmg = Math.abs(this.carSpeed) * 0.16;
              this.health = Math.max(0, this.health - dmg * 0.85);
              this.vehicleHealth = Math.max(0, this.vehicleHealth - dmg * 1.15);
            }
            this.carSpeed *= -0.25;
          }
        }

        // Apply visual transform + wheel spinning + brake lights + body tilt
        this.playerVehicleRig.root.position.set(this.carX, 0, this.carZ);
        this.playerVehicleRig.root.rotation.y = this.carYaw;
        this.playerVehicleRig.root.rotation.z = THREE.MathUtils.damp(
          this.playerVehicleRig.root.rotation.z,
          this.carSteer * (spec.isEV ? 0.04 : 0.055) * (spec.id === 'bike' ? 3.2 : 1) * speedTurnFactor,
          8,
          dt
        );
        this.playerVehicleRig.wheels.forEach((w) => {
          w.rotation.x -= this.carSpeed * dt * 2.4;
        });
        this.playerVehicleRig.frontWheelPivots.forEach((p) => {
          p.rotation.y = this.carSteer * 0.42;
        });
        this.playerVehicleRig.brakeMat.emissiveIntensity = down || handbrake ? 3.2 : 1.1;

        speedRatio = Math.min(1, Math.abs(this.carSpeed) / spec.maxSpeed);

        // Passive Eco points when driving EV!
        if (spec.isEV && this.carSpeed > 8) {
          this.ecoPoints += dt * 1.4;
        }
      } else {
        // On-foot free roam movement
        const up = this.keys.has('w') || this.keys.has('arrowup') || this.touchInput.throttle;
        const down = this.keys.has('s') || this.keys.has('arrowdown') || this.touchInput.brake;
        const left = this.keys.has('a') || this.keys.has('arrowleft') || this.touchInput.steerLeft;
        const right = this.keys.has('d') || this.keys.has('arrowright') || this.touchInput.steerRight;

        const move = (up ? 1 : 0) - (down ? 1 : 0);
        const turn = (left ? 1 : 0) - (right ? 1 : 0);
        this.footYaw += turn * 2.8 * dt;
        const runSpeed = this.keys.has('shift') ? 8.5 : 4.8;
        if (move !== 0) {
          this.footX -= Math.sin(this.footYaw) * move * runSpeed * dt;
          this.footZ -= Math.cos(this.footYaw) * move * runSpeed * dt;
          if (this.customCharMixer) {
            this.customCharMixer.update(dt * (runSpeed > 6 ? 1.35 : 0.95));
          } else if (this.customCharBones) {
            const s = Math.sin(this.elapsed * (runSpeed > 6 ? 11 : 7.5)) * 0.42;
            if (this.customCharBones.leftLeg) this.customCharBones.leftLeg.rotation.x = this.customCharBones.leftLegBaseX + s;
            if (this.customCharBones.rightLeg) this.customCharBones.rightLeg.rotation.x = this.customCharBones.rightLegBaseX - s;
            if (this.customCharBones.leftArm) this.customCharBones.leftArm.rotation.x = -s * 0.55;
            if (this.customCharBones.rightArm) this.customCharBones.rightArm.rotation.x = s * 0.55;
          } else {
            this.animateWalk(this.activeFootRig, this.elapsed * (runSpeed > 6 ? 12 : 8));
          }
        } else {
          this.activeFootRig.leftLeg.rotation.x = 0;
          this.activeFootRig.rightLeg.rotation.x = 0;
          this.activeFootRig.leftArm.rotation.x = 0;
          this.activeFootRig.rightArm.rotation.x = 0;
        }
        this.activeFootRig.root.position.set(this.footX, 0, this.footZ);
        this.activeFootRig.root.rotation.y = this.footYaw;
      }

      // Stamina gentle drain
      this.stamina = Math.max(12, this.stamina - dt * 0.22);

      // Check active mission checkpoints & timer
      if (this.activeMission) {
        this.missionTimerSec -= dt;
        const cp = this.activeMission.checkpoints[this.checkpointIndex];
        const px = this.inVehicle ? this.carX : this.footX;
        const pz = this.inVehicle ? this.carZ : this.footZ;
        if (cp && Math.hypot(px - cp.x, pz - cp.z) < cp.radius) {
          this.audio.playCheckpoint();
          if (cp.dialogue?.length) {
            this.dialogueQueue.push(...cp.dialogue);
            if (!this.currentDialogue) this.advanceDialogue();
          }
          if (cp.spawnPursuit) {
            this.wantedLevel = Math.min(3, this.wantedLevel + 1);
            this.showToast('Mafia scouts & police alerted!');
          }
          this.checkpointIndex++;
          if (this.checkpointIndex >= this.activeMission.checkpoints.length) {
            // Mission Complete!
            this.phase = 'mission_complete';
            this.cash += this.activeMission.rewardCash;
            this.rewardPoints += this.activeMission.rewardPoints;
            if (!this.completedMissions.includes(this.activeMission.id)) {
              this.completedMissions.push(this.activeMission.id);
              this.xp += 180;
              this.unlockAchievement('karachi_badshah', 'Karachi Badshah', 100);
            }
            this.wantedLevel = 0;
            this.saveState();
            this.showToast(`Mission Complete! +$${this.activeMission.rewardCash}`);
          } else {
            this.updateBeaconPosition();
          }
        }
        if (this.missionTimerSec <= 0 && this.phase === 'playing') {
          this.phase = 'mission_failed';
          this.showToast('Midnight passed! Retry the run.');
        }
      }

      if (this.health <= 0 && this.phase === 'playing') {
        this.phase = 'mission_failed';
        this.showToast('Vehicle totaled!');
      }

      // Nearby landmark detection
      const px = this.inVehicle ? this.carX : this.footX;
      const pz = this.inVehicle ? this.carZ : this.footZ;
      this.currentLandmark =
        this.city.landmarks.find((lm) => Math.hypot(px - lm.x, pz - lm.z) < lm.radius) || null;
    }

    // Update camera smoothly based on mode (3rd-Person Chase / Cinematic / Tactical Drone)
    this.updateCamera(dt, speedRatio);

    // Move shadow-casting key light rig smoothly with player so shadows stay razor sharp
    const focusX = this.inVehicle ? this.carX : this.footX;
    const focusZ = this.inVehicle ? this.carZ : this.footZ;
    this.keyLight.position.set(focusX + 30, 58, focusZ + 28);
    this.keyLight.target.position.set(focusX, 0, focusZ);

    this.updateRain(dt, focusX, focusZ - 10);

    const rainAmt = this.weather === 'monsoon' ? 1 : this.weather === 'night_rain' ? 0.55 : 0;
    this.audio.updateContinuous(
      speedRatio,
      this.inVehicle && this.phase === 'playing',
      spec.isEV,
      drifting,
      rainAmt,
      this.wantedLevel,
      this.elapsed
    );
  }

  private updateCamera(dt: number, speedRatio: number) {
    const px = this.inVehicle ? this.carX : this.footX;
    const pz = this.inVehicle ? this.carZ : this.footZ;
    const yaw = this.inVehicle ? this.carYaw : this.footYaw;

    const targetFov = 58 + speedRatio * 14;
    this.camFov = THREE.MathUtils.damp(this.camFov, targetFov, 5.5, dt);
    if (Math.abs(this.camera.fov - this.camFov) > 0.15) {
      this.camera.fov = this.camFov;
      this.camera.updateProjectionMatrix();
    }

    if (this.cameraMode === 'chase') {
      const dist = this.inVehicle ? 8.8 + speedRatio * 2.2 : 5.4;
      const h = this.inVehicle ? 3.25 : 2.6;
      _camDesired.set(px + Math.sin(yaw) * dist, h, pz + Math.cos(yaw) * dist);
      _camTarget.set(px - Math.sin(yaw) * 6, this.inVehicle ? 1.35 : 1.5, pz - Math.cos(yaw) * 6);
    } else if (this.cameraMode === 'cinematic') {
      const sweep = Math.sin(this.elapsed * 0.45) * 4.2;
      _camDesired.set(
        px + Math.sin(yaw) * 7.5 + Math.cos(yaw) * sweep,
        2.35 + Math.sin(this.elapsed * 0.7) * 0.6,
        pz + Math.cos(yaw) * 7.5 - Math.sin(yaw) * sweep
      );
      _camTarget.set(px - Math.sin(yaw) * 8, 1.3, pz - Math.cos(yaw) * 8);
    } else {
      // Top-down 3D tactical drone view
      _camDesired.set(px + Math.sin(yaw) * 4, 34 + speedRatio * 12, pz + Math.cos(yaw) * 14);
      _camTarget.set(px - Math.sin(yaw) * 4, 0, pz - Math.cos(yaw) * 4);
    }

    // Screen shake on collision
    if (this.shakeStrength > 0.01) {
      _camDesired.x += (Math.random() - 0.5) * this.shakeStrength;
      _camDesired.y += (Math.random() - 0.5) * this.shakeStrength * 0.6;
    }

    // Frame-rate independent exponential camera damping (zero jitter on 60/120/144Hz)
    const camSmooth = 1 - Math.exp(-10 * dt);
    this.camera.position.lerp(_camDesired, camSmooth);
    _camLookCurrent.lerp(_camTarget, camSmooth);
    this.camera.lookAt(_camLookCurrent);
  }

  private stepTraffic(dt: number) {
    const px = this.inVehicle ? this.carX : this.footX;
    const pz = this.inVehicle ? this.carZ : this.footZ;

    for (const ag of this.traffic) {
      if (ag.hitCooldown > 0) ag.hitCooldown -= dt;

      // Police & Mafia lightbar flashing
      if (ag.rig.lightBarRed) {
        const flash = Math.sin(this.elapsed * 16) > 0;
        if (ag.kind === 'police' && ag.rig.lightBarBlue) {
          ag.rig.lightBarRed.color.setHex(flash ? 0xff2233 : 0x220508);
          ag.rig.lightBarBlue.color.setHex(flash ? 0x081a38 : 0x2a8cff);
        } else {
          ag.rig.lightBarRed.color.setHex(flash ? 0xffa629 : 0x452008);
        }
      }

      if (ag.isPursuit && this.wantedLevel > 0 && this.phase === 'playing') {
        // Active chase pursuit toward player!
        const dx = px - ag.x;
        const dz = pz - ag.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 6.5 && dist < 170) {
          const desiredYaw = Math.atan2(-dx, -dz);
          let diff = desiredYaw - ag.yaw;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          ag.yaw += THREE.MathUtils.clamp(diff, -2.1 * dt, 2.1 * dt);
          const chaseSpd = (ag.kind === 'police' ? 21 : 22.5) + this.wantedLevel * 2;
          ag.x -= Math.sin(ag.yaw) * chaseSpd * dt;
          ag.z -= Math.cos(ag.yaw) * chaseSpd * dt;
          ag.rig.wheels.forEach((w) => (w.rotation.x -= chaseSpd * dt * 2.1));
        }
      } else {
        // Deadlock-free traffic cruise: main boulevard (Z) ALWAYS has right-of-way over cross streets (X)
        let targetSpeed = ag.baseSpeed;
        for (let j = 0; j < this.traffic.length; j++) {
          const other = this.traffic[j];
          if (other === ag) continue;
          const sepMin = (ag.length + other.length) * 0.5 + 4.8;
          if (other.axis === ag.axis && other.dir === ag.dir) {
            const lateral = ag.axis === 'z' ? Math.abs(other.x - ag.x) : Math.abs(other.z - ag.z);
            if (lateral < 3.4) {
              const ahead = ag.axis === 'z' ? (other.z - ag.z) * ag.dir : (other.x - ag.x) * ag.dir;
              if (ahead > 0 && ahead < sepMin + 7.5) {
                targetSpeed = ahead < sepMin ? 0 : Math.min(targetSpeed, other.speed * 0.9);
              }
            }
          } else if (ag.axis === 'x' && other.axis === 'z') {
            // Only cross-street cars yield briefly if a main-road vehicle is inside the crossing box
            const aheadX = (other.x - ag.x) * ag.dir;
            if (aheadX > 0 && aheadX < 12 && Math.abs(other.z - ag.z) < 9.5) {
              targetSpeed = 0;
            }
          }
        }

        // Stuck safety valve: no vehicle can ever sit deadlocked forever
        if (targetSpeed < 0.5) {
          ag.stuckTimer += dt;
          if (ag.stuckTimer > 1.8) targetSpeed = ag.baseSpeed * 0.85;
        } else {
          ag.stuckTimer = 0;
        }

        ag.speed += (targetSpeed - ag.speed) * Math.min(1, dt * 6);

        if (ag.axis === 'z') {
          ag.z += ag.dir * ag.speed * dt;
          if (ag.z > ag.maxBound) ag.z = ag.minBound;
          if (ag.z < ag.minBound) ag.z = ag.maxBound;
          ag.yaw = ag.dir === -1 ? 0 : Math.PI;
        } else {
          ag.x += ag.dir * ag.speed * dt;
          if (ag.x > ag.maxBound) ag.x = ag.minBound;
          if (ag.x < ag.minBound) ag.x = ag.maxBound;
          ag.yaw = ag.dir === -1 ? Math.PI / 2 : -Math.PI / 2;
        }
        ag.rig.wheels.forEach((w) => (w.rotation.x -= ag.speed * dt * 2.0));
      }

      ag.rig.root.position.set(ag.x, 0, ag.z);
      ag.rig.root.rotation.y = ag.yaw;

      // Distance culling: hide vehicles beyond 180 units (zero-allocation squared check)
      const camDx = ag.x - px;
      const camDz = ag.z - pz;
      ag.rig.root.visible = camDx * camDx + camDz * camDz <= _CULL_TRAFFIC_SQ;

      // Player vs Traffic collision
      const hitRadius = Math.max(2.9, ag.length * 0.56);
      if (this.phase === 'playing' && this.inVehicle && ag.hitCooldown <= 0) {
        const d = Math.hypot(this.carX - ag.x, this.carZ - ag.z);
        if (d < hitRadius) {
          ag.hitCooldown = 0.7;
          const pushX = (this.carX - ag.x) / Math.max(0.1, d);
          const pushZ = (this.carZ - ag.z) / Math.max(0.1, d);
          this.carX += pushX * 1.1;
          this.carZ += pushZ * 1.1;
          this.carSpeed *= 0.45;
          this.health = Math.max(0, this.health - (ag.isPursuit ? 10 : 5));
          this.vehicleHealth = Math.max(0, this.vehicleHealth - (ag.isPursuit ? 14 : 8));
          if (this.vehicleHealth < 30 && this.vehicleHealth > 20) {
            this.showToast('Car damaged! Open Phone → Repair ($150)');
          }
          this.shakeStrength = 0.45;
          this.audio.playImpact(0.75);
          if (ag.kind === 'police') {
            this.wantedLevel = Math.min(3, this.wantedLevel + 1);
          }
        }
      }
    }
  }

  private stepPedestrians(dt: number) {
    const px = this.inVehicle ? this.carX : this.footX;
    const pz = this.inVehicle ? this.carZ : this.footZ;
    for (const p of this.peds) {
      p.z += p.dir * p.speed * dt;
      if (p.z > p.maxZ) p.dir = -1;
      if (p.z < p.minZ) p.dir = 1;
      const dx = p.x - px;
      const dz = p.z - pz;
      const visible = dx * dx + dz * dz <= _CULL_PED_SQ;
      p.rig.root.visible = visible;
      if (!visible) continue;
      if (p.mixer) {
        p.mixer.update(dt * (0.85 + (p.speed - 1.5) * 0.25));
        p.rig.root.position.set(p.x, 0.22, p.z);
      } else if (p.charBones) {
        const s = Math.sin(this.elapsed * 5.2 + p.phase) * 0.36;
        if (p.charBones.leftLeg) p.charBones.leftLeg.rotation.x = p.charBones.leftLegBaseX + s;
        if (p.charBones.rightLeg) p.charBones.rightLeg.rotation.x = p.charBones.rightLegBaseX - s;
        if (p.charBones.leftArm) p.charBones.leftArm.rotation.x = -s * 0.48;
        if (p.charBones.rightArm) p.charBones.rightArm.rotation.x = s * 0.48;
        p.rig.root.position.set(p.x, 0.22 + Math.abs(Math.sin(this.elapsed * 5.2 + p.phase)) * 0.03, p.z);
      } else {
        const bob = p.isCustomGlb ? Math.abs(Math.sin(this.elapsed * 5.2 + p.phase)) * 0.03 : 0;
        p.rig.root.position.set(p.x, 0.22 + bob, p.z);
        if (!p.isCustomGlb) {
          this.animateWalk(p.rig, this.elapsed * 5.2 + p.phase);
        }
      }
      p.rig.root.rotation.y = p.dir === -1 ? 0 : Math.PI;
    }
  }

  private animateWalk(rig: CharacterRig, t: number) {
    const s = Math.sin(t) * 0.46;
    rig.leftLeg.rotation.x = s;
    rig.rightLeg.rotation.x = -s;
    rig.leftArm.rotation.x = -s * 0.7;
    rig.rightArm.rotation.x = s * 0.7;
  }

  private updateRain(dt: number, cx: number, cz: number) {
    if (!this.rainLines.visible) return;
    const fallSpeed = this.weather === 'monsoon' ? 44 : 30;
    const pos = this.rainPositions;
    for (let i = 0; i < this.rainCount; i++) {
      const idx = i * 6;
      pos[idx + 1] -= fallSpeed * dt;
      pos[idx + 4] -= fallSpeed * dt;
      pos[idx] -= 1.8 * dt;
      pos[idx + 3] -= 1.8 * dt;
      if (pos[idx + 1] < 0) {
        this.respawnRainDrop(i, cx, cz);
      }
    }
    (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
  }

  private emitHud() {
    const px = this.inVehicle ? this.carX : this.footX;
    const pz = this.inVehicle ? this.carZ : this.footZ;
    const pyaw = this.inVehicle ? this.carYaw : this.footYaw;
    const cp = this.activeMission?.checkpoints[this.checkpointIndex];
    const dist = cp ? Math.round(Math.hypot(px - cp.x, pz - cp.z)) : 0;

    const entities: MinimapEntity[] = [];
    for (const lm of this.city.landmarks) {
      entities.push({ x: lm.x, z: lm.z, type: lm.type, label: lm.name });
    }
    for (const t of this.traffic) {
      entities.push({
        x: t.x,
        z: t.z,
        type: t.kind === 'police' ? 'police' : t.kind === 'mafia' ? 'mafia' : 'traffic',
      });
    }
    if (cp) {
      entities.push({ x: cp.x, z: cp.z, type: 'checkpoint', label: cp.label });
    }

    const speedKmh = Math.round(Math.abs(this.carSpeed) * 3.6);
    const gear = speedKmh < 2 ? 1 : Math.min(6, 1 + Math.floor(speedKmh / 28));

    // Live 24-hour real-world clock display
    const nowDate = new Date();
    const clockText = nowDate.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    const districtName = this.getDistrictName(px, pz);
    if (this.phase === 'playing') {
      this.unlockAchievement('first_drive', 'Karachi Rookie', 30);
      if (speedKmh >= 120) this.unlockAchievement('speed_120', 'Shahrah Racer', 60);
      if (districtName.includes('Saddar')) this.unlockAchievement('saddar_explorer', 'Saddar Explorer', 50);
      if (districtName.includes('Burns Road')) this.unlockAchievement('burns_road', 'Burns Road Foodie', 50);
      if (districtName.includes('Clifton')) this.unlockAchievement('clifton_breeze', 'Clifton Breeze', 50);
    }
    const playerLevel = 1 + Math.floor(this.xp / 200);
    const xpNext = 200;

    this.onHudUpdate({
      phase: this.phase,
      cash: Math.round(this.cash),
      rewardPoints: Math.round(this.rewardPoints),
      ecoPoints: Math.round(this.ecoPoints),
      health: Math.round(this.health),
      maxHealth: this.maxHealth,
      stamina: Math.round(this.stamina),
      nitro: Math.round(this.nitro),
      speedKmh,
      gear,
      wantedLevel: this.wantedLevel,
      characterId: this.characterId,
      vehicleId: this.garage.selectedVehicle,
      inVehicle: this.inVehicle,
      cameraMode: this.cameraMode,
      weather: this.weather,
      autoTimeSync: this.autoTimeSync,
      radio: this.audio.radioStation,
      voiceEnabled: this.audio.voiceEnabled,
      muted: this.audio.muted,
      activeMission: this.activeMission,
      checkpointIndex: this.checkpointIndex,
      missionTimerSec: Math.max(0, Math.round(this.missionTimerSec)),
      distanceToTarget: dist,
      dialogue: this.currentDialogue,
      nearbyLandmark: this.currentLandmark,
      playerX: px,
      playerZ: pz,
      playerYaw: pyaw,
      entities,
      roads: this.city.roads,
      buildings: this.city.colliders,
      completedMissions: [...this.completedMissions],
      garage: { ...this.garage, outfitIndex: { ...this.garage.outfitIndex } },
      messages: this.messages,
      statusToast: this.statusToast,
      clockText,
      districtName,
      vehicleHealth: Math.round(this.vehicleHealth),
      playerLevel,
      xp: Math.round(this.xp % 200),
      xpNext,
      policeRank: this.getPoliceRank(),
      achievements: [...this.achievements],
      customModelName: this.customModelName,
      customModelRotDeg: this.customModelRotDeg,
      customModelScale: this.customModelScale,
      customCharName: this.customCharName,
      customCharRotDeg: this.customCharRotDeg,
      customCharScale: this.customCharScale,
      activeCustomCarId: this.activeCustomCarId,
      activeCustomCharId: this.activeCustomCharId,
      savedAssets: this.savedAssets,
      introProgress: Math.min(1, this.splashTimer / this.splashDuration),
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    if (this.customModelUrl) {
      URL.revokeObjectURL(this.customModelUrl);
      this.customModelUrl = null;
    }
    if (this.customCharUrl) {
      URL.revokeObjectURL(this.customCharUrl);
      this.customCharUrl = null;
    }
    this.dracoLoader.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}

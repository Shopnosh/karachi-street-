import type { CustomAssetMeta } from './assetStore';

export type CharacterId = 'bilal' | 'kabir' | 'raza' | 'sara';

export type CameraMode = 'chase' | 'cinematic' | 'drone';

export type WeatherMode = 'night_rain' | 'monsoon' | 'dusk' | 'afternoon' | 'morning';

export type VehicleId = 'gtr' | 'ev_gt' | 'bike' | 'rickshaw';

export type GamePhase =
  | 'intro_splash'
  | 'title'
  | 'intro_cutscene'
  | 'playing'
  | 'mission_complete'
  | 'mission_failed';

export type RadioStationId = 'off' | 'desi_fm' | 'night_drive' | 'karachi_news';

export interface CharacterProfile {
  id: CharacterId;
  name: string;
  role: string;
  accentColor: string;
  outfitColors: { name: string; primary: number; secondary: number; hex: string }[];
  missionTitle: string;
  missionSummary: string;
  voicePitch: number;
  voiceRate: number;
  initials: string;
}

export interface VehicleSpec {
  id: VehicleId;
  name: string;
  category: string;
  maxSpeed: number; // m/s
  accel: number;
  handling: number;
  isEV: boolean;
  defaultColor: number;
  unlockCost: number;
}

export interface GarageState {
  selectedVehicle: VehicleId;
  unlockedVehicles: VehicleId[];
  paintHex: string;
  underglowHex: string;
  engineLevel: number; // 1-3
  turboLevel: number; // 1-3
  tireLevel: number; // 1-3
  outfitIndex: Record<CharacterId, number>;
}

export interface DialogueLine {
  speaker: string;
  speakerId: CharacterId | 'dispatch';
  text: string;
  duration: number;
}

export interface MissionCheckpoint {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  dialogue?: DialogueLine[];
  spawnPursuit?: boolean;
}

export interface MissionDefinition {
  id: string;
  characterId: CharacterId;
  title: string;
  subtitle: string;
  timeLimitSec: number;
  rewardCash: number;
  rewardPoints: number;
  checkpoints: MissionCheckpoint[];
}

export interface PhoneMessage {
  id: string;
  from: string;
  role: string;
  text: string;
  time: string;
  unread?: boolean;
}

export interface MinimapEntity {
  x: number;
  z: number;
  type: 'police' | 'mafia' | 'traffic' | 'checkpoint' | 'chai' | 'garage' | 'ev' | 'safehouse';
  label?: string;
}

export interface GameLandmark {
  id: string;
  type: 'chai' | 'garage' | 'ev' | 'safehouse';
  name: string;
  x: number;
  z: number;
  radius: number;
}

export interface BuildingCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  x: number;
  z: number;
  w: number;
  d: number;
}

export interface HudSnapshot {
  phase: GamePhase;
  cash: number;
  rewardPoints: number;
  ecoPoints: number;
  health: number;
  maxHealth: number;
  stamina: number; // energy / hunger refillable at Chai Dhaba
  nitro: number; // 0-100 (or EV battery charge)
  speedKmh: number;
  gear: number;
  wantedLevel: number; // 0-3
  characterId: CharacterId;
  vehicleId: VehicleId;
  inVehicle: boolean;
  cameraMode: CameraMode;
  weather: WeatherMode;
  autoTimeSync: boolean;
  radio: RadioStationId;
  voiceEnabled: boolean;
  muted: boolean;
  activeMission: MissionDefinition | null;
  checkpointIndex: number;
  missionTimerSec: number;
  distanceToTarget: number;
  dialogue: DialogueLine | null;
  nearbyLandmark: GameLandmark | null;
  playerX: number;
  playerZ: number;
  playerYaw: number;
  entities: MinimapEntity[];
  roads: { x1: number; z1: number; x2: number; z2: number; w: number }[];
  buildings: BuildingCollider[];
  completedMissions: string[];
  garage: GarageState;
  messages: PhoneMessage[];
  statusToast: string | null;
  clockText: string;
  districtName: string;
  vehicleHealth: number; // 0-100 integrity
  playerLevel: number;
  xp: number;
  xpNext: number;
  policeRank: string;
  achievements: string[];
  customModelName: string | null;
  customModelRotDeg: number;
  customModelScale: number;
  customCharName: string | null;
  customCharRotDeg: number;
  customCharScale: number;
  activeCustomCarId: string | null;
  activeCustomCharId: string | null;
  savedAssets: CustomAssetMeta[];
  introProgress: number;
}

export const CHARACTERS: Record<CharacterId, CharacterProfile> = {
  bilal: {
    id: 'bilal',
    name: 'Bilal',
    role: 'Street Hustler',
    accentColor: '#f5b942',
    outfitColors: [
      { name: 'Leather Jacket', primary: 0x1d2026, secondary: 0x2a3b52, hex: '#1d2026' },
      { name: 'Street Bomber', primary: 0x4b261d, secondary: 0x1f242c, hex: '#4b261d' },
      { name: 'Emir Black', primary: 0x111318, secondary: 0x9c7b30, hex: '#111318' },
    ],
    missionTitle: 'Port Road Midnight Run',
    missionSummary: 'Beat the 12:00 AM deadline through the Bazaar shortcut before mafia scouts lock Port Road.',
    voicePitch: 0.92,
    voiceRate: 1.04,
    initials: 'BL',
  },
  kabir: {
    id: 'kabir',
    name: 'Inspector Kabir',
    role: 'Undercover Officer',
    accentColor: '#38bdf8',
    outfitColors: [
      { name: 'Covert Navy', primary: 0x1c2c40, secondary: 0x272a30, hex: '#1c2c40' },
      { name: 'Night Ops', primary: 0x15181e, secondary: 0x334155, hex: '#15181e' },
      { name: 'Bazaar Kurta', primary: 0x474139, secondary: 0x22262e, hex: '#474139' },
    ],
    missionTitle: 'Ghost Signal',
    missionSummary: 'Collect mafia ledger drops across Shahrah-e-Faisal and reach the dock safehouse undetected.',
    voicePitch: 0.85,
    voiceRate: 0.98,
    initials: 'KB',
  },
  raza: {
    id: 'raza',
    name: 'Raza',
    role: 'Street Racer',
    accentColor: '#fb7185',
    outfitColors: [
      { name: 'Grey Hoodie', primary: 0x3d434a, secondary: 0x4e4a3d, hex: '#3d434a' },
      { name: 'Track Red', primary: 0x7c1d26, secondary: 0x1d2026, hex: '#7c1d26' },
      { name: 'Midnight Volt', primary: 0x1e293b, secondary: 0x0ea5e9, hex: '#1e293b' },
    ],
    missionTitle: 'Clifton Drift Sprint',
    missionSummary: 'Tear down the rain-slick boulevard and beach strip to claim the fastest split time.',
    voicePitch: 1.05,
    voiceRate: 1.12,
    initials: 'RZ',
  },
  sara: {
    id: 'sara',
    name: 'Dr. Sara',
    role: 'Street Medic',
    accentColor: '#34d399',
    outfitColors: [
      { name: 'Medic Coat', primary: 0xdce3e8, secondary: 0x0f766e, hex: '#dce3e8' },
      { name: 'Emergency Teal', primary: 0x0f766e, secondary: 0x1f2937, hex: '#0f766e' },
      { name: 'Night Field', primary: 0x334155, secondary: 0x10b981, hex: '#334155' },
    ],
    missionTitle: 'Lifeline Express',
    missionSummary: 'Deliver emergency trauma kits past congested chowks to the underground clinic.',
    voicePitch: 1.18,
    voiceRate: 1.02,
    initials: 'DS',
  },
};

export const VEHICLES: Record<VehicleId, VehicleSpec> = {
  gtr: {
    id: 'gtr',
    name: 'R34 Street Coupe',
    category: 'Modified Tuner',
    maxSpeed: 58,
    accel: 38,
    handling: 3.15,
    isEV: false,
    defaultColor: 0x5c636e,
    unlockCost: 0,
  },
  ev_gt: {
    id: 'ev_gt',
    name: 'Indus EV Volt',
    category: 'Eco Electric GT',
    maxSpeed: 64,
    accel: 46,
    handling: 3.35,
    isEV: true,
    defaultColor: 0x1c7c8c,
    unlockCost: 900,
  },
  bike: {
    id: 'bike',
    name: '650cc Street Fighter',
    category: 'Heavy Bike',
    maxSpeed: 60,
    accel: 42,
    handling: 3.7,
    isEV: false,
    defaultColor: 0x252830,
    unlockCost: 450,
  },
  rickshaw: {
    id: 'rickshaw',
    name: 'Qingqi Turbo 3W',
    category: 'Desi Auto Rickshaw',
    maxSpeed: 36,
    accel: 24,
    handling: 3.4,
    isEV: false,
    defaultColor: 0x236947,
    unlockCost: 0,
  },
};

export const MISSIONS: MissionDefinition[] = [
  {
    id: 'port_road_run',
    characterId: 'bilal',
    title: 'Port Road Midnight Run',
    subtitle: 'Beat the 12:00 AM cutoff with Raza',
    timeLimitSec: 110,
    rewardCash: 1200,
    rewardPoints: 250,
    checkpoints: [
      {
        id: 'cp1',
        label: 'Shahrah-e-Faisal Signal',
        x: 0,
        z: -80,
        radius: 11,
        dialogue: [
          {
            speaker: 'Raza',
            speakerId: 'raza',
            text: 'Yaar Bilal, speed thodi barha! 12 baje se pehle Port Road nahi pohanche to mafia ke bande maal le jayenge.',
            duration: 4.8,
          },
          {
            speaker: 'Bilal',
            speakerId: 'bilal',
            text: 'Tu bas aas-paas nazar rakh Raza, police aur unke scouts har signal par khade hain. Aaj gaadi nahi rukegi!',
            duration: 4.6,
          },
        ],
        spawnPursuit: true,
      },
      {
        id: 'cp2',
        label: 'Bazaar Chowk Turn',
        x: 0,
        z: -162,
        radius: 12,
        dialogue: [
          {
            speaker: 'Raza',
            speakerId: 'raza',
            text: 'Saamne wale chowk se left lena, wahan shortcut hai... par khabardaar, rasta bohat tang hai!',
            duration: 4.8,
          },
          {
            speaker: 'Bilal',
            speakerId: 'bilal',
            text: 'Tu bas seat belt baandh ke baith, ab dekh tera bhai kaise nikalta hai!',
            duration: 4.0,
          },
        ],
      },
      {
        id: 'cp3',
        label: 'Old Bazaar Shortcut',
        x: -110,
        z: -162,
        radius: 12,
        dialogue: [
          {
            speaker: 'Raza',
            speakerId: 'raza',
            text: 'Oye shaabash! Mafia ke SUV peeche reh gaye — seedha Port Road utar ja!',
            duration: 4.0,
          },
        ],
      },
      {
        id: 'cp4',
        label: 'Port Road Entry',
        x: -175,
        z: -60,
        radius: 13,
        dialogue: [
          {
            speaker: 'Bilal',
            speakerId: 'bilal',
            text: 'Samandar ki hawa aa rahi hai — bas aakhri sprint bacha hai!',
            duration: 3.6,
          },
        ],
      },
      {
        id: 'cp5',
        label: 'Port Road Docks',
        x: -175,
        z: 95,
        radius: 16,
      },
    ],
  },
  {
    id: 'kabir_ghost_signal',
    characterId: 'kabir',
    title: 'Ghost Signal',
    subtitle: 'Secure the cartel manifest before dawn',
    timeLimitSec: 125,
    rewardCash: 1500,
    rewardPoints: 300,
    checkpoints: [
      {
        id: 'k1',
        label: 'Tower Relay',
        x: 0,
        z: -110,
        radius: 12,
        spawnPursuit: true,
        dialogue: [
          {
            speaker: 'Inspector Kabir',
            speakerId: 'kabir',
            text: 'Manifest ka signal mil gaya. East avenue se ho kar mafia adda cross karna hoga.',
            duration: 4.2,
          },
        ],
      },
      {
        id: 'k2',
        label: 'East Electronics Market',
        x: 130,
        z: -110,
        radius: 13,
        dialogue: [
          {
            speaker: 'Dispatch',
            speakerId: 'dispatch',
            text: 'Kabir, Don ke guards block laga rahe hain. Coastal safehouse ki taraf niklo!',
            duration: 4.0,
          },
        ],
      },
      {
        id: 'k3',
        label: 'Sea View Safehouse',
        x: 130,
        z: 95,
        radius: 15,
      },
    ],
  },
  {
    id: 'raza_clifton_sprint',
    characterId: 'raza',
    title: 'Clifton Drift Sprint',
    subtitle: 'Outrun the underground cartel crew',
    timeLimitSec: 95,
    rewardCash: 1350,
    rewardPoints: 280,
    checkpoints: [
      {
        id: 'r1',
        label: 'Main Boulevard Apex',
        x: 0,
        z: -162,
        radius: 13,
        dialogue: [
          {
            speaker: 'Raza',
            speakerId: 'raza',
            text: 'Tires garam hain, rain slick asphalt par clean drift maaro!',
            duration: 3.8,
          },
        ],
      },
      {
        id: 'r2',
        label: 'East Ring Flyover',
        x: 130,
        z: -162,
        radius: 13,
        spawnPursuit: true,
      },
      {
        id: 'r3',
        label: 'Clifton Beach Finish',
        x: 60,
        z: 118,
        radius: 16,
      },
    ],
  },
  {
    id: 'sara_lifeline',
    characterId: 'sara',
    title: 'Lifeline Express',
    subtitle: 'Deliver trauma kits to the clinic',
    timeLimitSec: 105,
    rewardCash: 1400,
    rewardPoints: 320,
    checkpoints: [
      {
        id: 's1',
        label: 'Chai Dhaba Pickup',
        x: -22,
        z: -35,
        radius: 11,
        dialogue: [
          {
            speaker: 'Dr. Sara',
            speakerId: 'sara',
            text: 'First-aid supplies mil gayi. Jaldi west bazaar ke rastay clinic pohanchna hai!',
            duration: 4.0,
          },
        ],
      },
      {
        id: 's2',
        label: 'Bazaar Medical Drop',
        x: -110,
        z: -162,
        radius: 13,
      },
      {
        id: 's3',
        label: 'Underground Safe Clinic',
        x: 130,
        z: 40,
        radius: 16,
      },
    ],
  },
];

export const PAINT_SWATCHES = [
  { name: 'Gunmetal Grey', hex: '#5c636e' },
  { name: 'Midnight Obsidian', hex: '#181c24' },
  { name: 'Crimson Drift', hex: '#9e202c' },
  { name: 'Indus Teal', hex: '#1c7c8c' },
  { name: 'Saffron Gold', hex: '#c88d2a' },
  { name: 'Pearl Silver', hex: '#c4ccd6' },
];

export const UNDERGLOW_SWATCHES = [
  { name: 'Ice Cyan', hex: '#8be9ff' },
  { name: 'Karachi Gold', hex: '#f5b942' },
  { name: 'Emerald EV', hex: '#34d399' },
  { name: 'Street Red', hex: '#fb7185' },
  { name: 'Off', hex: '#000000' },
];

export const INITIAL_MESSAGES: PhoneMessage[] = [
  {
    id: 'm1',
    from: 'Raza',
    role: 'Street Racer',
    text: 'Bilal bhai, GT-R ready khari hai Shahrah-e-Faisal par. 12 baje se pehle Port Road nikalna hai!',
    time: '11:46 PM',
    unread: true,
  },
  {
    id: 'm2',
    from: 'Inspector Kabir',
    role: 'Intelligence',
    text: 'Mafia scouts signal par active hain. Bazaar wala left shortcut use karna agar police piche lage.',
    time: '11:44 PM',
    unread: true,
  },
  {
    id: 'm3',
    from: 'Dr. Sara',
    role: 'Street Medic',
    text: 'Agar gaadi ya stamina kam ho to Chai Dhaba ya Solar EV Hub par ruk jana. Stay safe!',
    time: '11:40 PM',
  },
];

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first_drive', title: 'Karachi Rookie', desc: 'Start driving on Shahrah-e-Faisal' },
  { id: 'speed_120', title: 'Shahrah Racer', desc: 'Hit 120 km/h speed' },
  { id: 'saddar_explorer', title: 'Saddar Explorer', desc: 'Visit Saddar & Empress Market' },
  { id: 'burns_road', title: 'Burns Road Foodie', desc: 'Drive through Burns Road' },
  { id: 'clifton_breeze', title: 'Clifton Breeze', desc: 'Reach Clifton Beach coastline' },
  { id: 'karachi_badshah', title: 'Karachi Badshah', desc: 'Complete a mission & earn respect' },
];

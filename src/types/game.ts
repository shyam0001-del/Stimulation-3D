export type CampusZone =
  | 'Main Entrance Gate & Bus Bay'
  | 'Central 12M Spine Avenue'
  | 'Main Building (East Portico)'
  | 'PG Block'
  | 'Central Library'
  | 'First Year Block'
  | 'Student Service Block'
  | 'Landscape Garden & HT Tower'
  | 'Computer Science Block (CSE)'
  | 'AC Sheet Workshop Sheds'
  | 'Cricket Stadium & Pavilion'
  | 'Sports Courts & Exam Hall'
  | 'Boy\'s Hostel & West Campus'
  | 'Racha Kalwa Perimeter Canal';

export interface VehicleInteractionState {
  vehicleId: string;
  vehicleName: string;
  isDriving: boolean;
  speedKmh: number;
}

export interface CharacterPreset {
  id: string;
  name: string;
  department: string;
  badge: string;
  description: string;
  modelUrl: string;
  gender: 'male' | 'female' | 'custom';
  hasBackpack?: boolean;
  outfit: {
    primaryColor: string;
    accentColor: string;
    backpackColor: string;
    tag: string;
  };
}

export const CHARACTER_PRESETS: CharacterPreset[] = [
  {
    id: 'remy',
    name: 'Remy',
    department: 'Visiting Faculty • AI Lab',
    badge: 'Guest Researcher',
    description: 'Mixamo Rigged Humanoid • Academic Attire • Full Idle, Walk, Run & Jump Animations',
    modelUrl: '/models/remy.glb',
    gender: 'male',
    hasBackpack: false,
    outfit: {
      primaryColor: '#2563eb', // Academic Blue
      accentColor: '#1e293b',  // Dark Formal Trim
      backpackColor: '#000000',
      tag: 'Academic Formal',
    },
  },
  {
    id: 'aarav-cse',
    name: 'Aarav',
    department: 'CSE • Computer Science',
    badge: 'Coding Club Lead',
    description: '3rd Year CSE • Coding Club Lead • Casual Teal & Navy CVR Hoodie',
    modelUrl: '/models/avatar_male.glb',
    gender: 'male',
    hasBackpack: true,
    outfit: {
      primaryColor: '#0d9488', // Teal CVR hoodie
      accentColor: '#1e293b',  // Dark navy jeans
      backpackColor: '#f97316',// Orange college backpack
      tag: 'Teal & Navy',
    },
  },
];

export interface GameState {
  fps: number;
  currentZone: CampusZone;
  zoneDescription: string;
  playerPosition: {
    x: number;
    y: number;
    z: number;
  };
  playerRotationY: number; // yaw angle in radians for minimap heading arrow
  playerSpeed: number; // in m/s
  isSprinting: boolean;
  isGrounded: boolean;
  isPointerLocked: boolean;
  vehicleInteraction?: VehicleInteractionState | null;
  activeCharacterId?: string;
  activeCharacterName?: string;
  dayNight?: {
    mode: 'REAL_TIME' | 'PREVIEW' | 'ACCELERATED';
    formattedTime24: string;
    formattedTime12: string;
    formattedDate: string;
    minutesSinceMidnight: number;
    phase: string;
    solarElevationDeg: number;
    solarAzimuthDeg: number;
    sunriseFormatted: string;
    sunsetFormatted: string;
    moonPhaseName: string;
    moonIlluminationPct: number;
    moonElevationDeg: number;
    moonAzimuthDeg: number;
  };
  audio?: AudioSettingsState;
  cloudShadow?: CloudShadowDiagnosticState;
  animDiag?: {
    actionName: string;
    actionTime: number;
    actionDuration: number;
    actionWeight: number;
    timeScale: number;
    paused: boolean;
    enabled: boolean;
    idleWeight: number;
    walkWeight: number;
    runWeight: number;
    jumpWeight: number;
    leftHipDeg: number;
    rightHipDeg: number;
    leftKneeDeg: number;
    rightKneeDeg: number;
    grounded: boolean;
    blocked: boolean;
    stairState: string;
    traversalState: string;
    landingTimer: number;
    poseInterp: boolean;
  };
}

export interface CloudShadowDiagnosticState {
  enabled: boolean;
  strength: number;
  cloudCoverage: number;
  debugVisualization: boolean;
  windDirX: number;
  windDirZ: number;
  cloudSpeed: number;
}

export interface AudioSettingsState {
  masterVolume: number;
  environmentalVolume: number;
  birdVolume: number;
  windVolume: number;
  footstepVolume: number;
  muted: boolean;
  isUnlocked: boolean;
  isLoaded: boolean;
}

export interface LandmarkLocation {
  name: CampusZone;
  shortLabel: string;
  x: number;
  y: number;
  z: number;
  description: string;
}

export const CVR_LANDMARKS: LandmarkLocation[] = [
  {
    name: 'Main Entrance Gate & Bus Bay',
    shortLabel: 'Main Gate',
    x: 25.0,
    y: 1.0,
    z: -184.0,
    description: 'Sandstone Monument, CVR Medallion, Wrought-Iron Gates & North Bus Bay',
  },
  {
    name: 'Central 12M Spine Avenue',
    shortLabel: '12M Spine',
    x: 25,
    y: 1.5,
    z: -110,
    description: '12m Wide Central Avenue Spine connecting North Gate to Campus Core',
  },
  {
    name: 'Main Building (East Portico)',
    shortLabel: 'Main Building',
    x: 12,
    y: 1.5,
    z: -75,
    description: 'East-Facing Overhanging Portico, Dark Granite Pillars & Royal-Blue Sign',
  },
  {
    name: 'Landscape Garden & HT Tower',
    shortLabel: 'Landscape',
    x: 75,
    y: 1.5,
    z: -85,
    description: 'Lush Garden Park, Pathways, Shaded Trees & 36m Steel Lattice HT Tower',
  },
  {
    name: 'PG Block',
    shortLabel: 'PG Block',
    x: -65,
    y: 1.5,
    z: -75,
    description: '4-Story Postgraduate & Engineering Research Wing West of Main Building',
  },
  {
    name: 'Central Library',
    shortLabel: 'Library',
    x: 8.5,
    y: 1.5,
    z: -23,
    description: '3-Story Central Academic Library with Spacious Entrance Garden',
  },
  {
    name: 'First Year Block',
    shortLabel: 'First Year',
    x: -55,
    y: 1.5,
    z: -10,
    description: '4-Story Freshman Engineering Academic Complex',
  },
  {
    name: 'Student Service Block',
    shortLabel: 'Student Service',
    x: -8,
    y: 1.5,
    z: 7,
    description: 'Student Center, Administrative Counters & Amenities Block',
  },
  {
    name: 'Computer Science Block (CSE)',
    shortLabel: 'CSE Block',
    x: 34.0,
    y: 1.5,
    z: -28.75,
    description: 'Tree-Lined Walkway, Middle Entrance, Descending Cellar & 4-Story CSE Block',
  },
  {
    name: 'AC Sheet Workshop Sheds',
    shortLabel: 'Workshops',
    x: 48,
    y: 1.5,
    z: 10,
    description: 'Pitched Terracotta-Red Workshop Sheds (Buildings 1, 2, and 3)',
  },
  {
    name: 'Cricket Stadium & Pavilion',
    shortLabel: 'Cricket Oval',
    x: 82,
    y: 1.5,
    z: 78,
    description: 'Athletic Turf Oval, Central Pitch & Stepped Spectator Pavilion',
  },
  {
    name: 'Sports Courts & Exam Hall',
    shortLabel: 'Sports Courts',
    x: 0,
    y: 1.5,
    z: 52,
    description: 'Basketball & Volleyball Courts, Exam Hall & Utilities',
  },
  {
    name: 'Boy\'s Hostel & West Campus',
    shortLabel: 'Boy\'s Hostel',
    x: -155,
    y: 1.5,
    z: 115,
    description: 'Multi-Story Residential Hostel Block & South-West Grounds',
  },
  {
    name: 'Racha Kalwa Perimeter Canal',
    shortLabel: 'Racha Kalwa',
    x: 152,
    y: 1.5,
    z: 20,
    description: 'Curving Rain Water Canal & Stone Embankments on Campus Perimeter',
  },
];

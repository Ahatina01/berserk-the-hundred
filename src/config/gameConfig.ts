/**
 * All balance and presentation values live here.
 * Tweak freely — nothing else should hard-code gameplay numbers.
 */

export type Difficulty = 'easy' | 'normal' | 'hard';

export interface DifficultyPreset {
  label: string;
  enemyDamage: number;
  enemyHealth: number;
  playerDamage: number;
  playerHealth: number;
  tokenBonus: number;
  staminaRegen: number;
  maxActive: number;
}

export const DIFFICULTIES: Record<Difficulty, DifficultyPreset> = {
  easy: {
    label: 'Легко',
    enemyDamage: 0.68,
    enemyHealth: 0.8,
    playerDamage: 1.15,
    playerHealth: 1.2,
    tokenBonus: -1,
    staminaRegen: 1.15,
    maxActive: 9,
  },
  normal: {
    label: 'Нормально',
    enemyDamage: 1,
    enemyHealth: 1,
    playerDamage: 1,
    playerHealth: 1,
    tokenBonus: 0,
    staminaRegen: 1,
    maxActive: 12,
  },
  hard: {
    label: 'Сложно',
    enemyDamage: 1.28,
    enemyHealth: 1.15,
    playerDamage: 0.95,
    playerHealth: 0.9,
    tokenBonus: 1,
    staminaRegen: 0.88,
    maxActive: 15,
  },
};

export interface GameSettings {
  sensitivity: number;
  musicVolume: number;
  sfxVolume: number;
  difficulty: Difficulty;
  resolution: number;
  dither: boolean;
  grain: boolean;
  vignette: boolean;
  jitter: boolean;
  scanlines: boolean;
  screenShake: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  sensitivity: 1,
  musicVolume: 0.55,
  sfxVolume: 0.8,
  difficulty: 'normal',
  resolution: 360,
  dither: true,
  grain: true,
  vignette: true,
  jitter: true,
  scanlines: false,
  screenShake: true,
};

export const WORLD = {
  seed: 1997,
  arenaRadius: 34,
  hardRadius: 37.5,
  groundSize: 120,
  groundSegments: 96,
  treeCount: 150,
  innerTreeCount: 11,
  rockCount: 58,
  bushCount: 120,
  grassCount: 720,
  leafCount: 540,
  branchCount: 85,
  torchCount: 7,
  fogDensity: 0.032,
  fogColor: 0x0c151d,
  moonColor: 0xb4c9dc,
  moonIntensity: 2.15,
  ambientSky: 0x2b3b4c,
  ambientGround: 0x151411,
  ambientIntensity: 1.08,
  enemySpawnRadiusMin: 30,
  enemySpawnRadiusMax: 38,
};

export interface AttackDef {
  id: string;
  name: string;
  windup: number;
  active: number;
  recover: number;
  damage: number;
  range: number;
  arc: number; // radians
  stamina: number;
  knockback: number;
  hitstop: number;
  shake: number;
  lunge: number;
  unblockable: boolean;
  multiHit?: number[]; // normalized active-phase moments, for special attacks
}

export const RAGE = {
  max: 100,
  perKill: 5,
  healingPerKill: 10,
  duration: 15,
  activationDuration: 0.48,
  damage: 2.5,
  attackSpeed: 1.4,
  moveSpeed: 1.15,
  attackStamina: 0,
  knockback: 1.45,
};

// The heavy strike is tuned to 90% of a swordsman's base health. Scale it
// with soldier health on each difficulty. The sweep has a lethal floor for
// soldiers, while Samson receives the configured damage with his usual rules.
export const SOLDIER_ATTACK_BALANCE = {
  sweepMinHealthRatio: 1,
};

export const PLAYER = {
  maxHealth: 300,
  maxStamina: 175,
  staminaRegen: 33.0625,
  staminaRegenDelay: 0.7,
  walkSpeed: 4.5,
  runSpeed: 7.3,
  sprintSpeed: 9.8,
  blockSpeed: 2.15,
  acceleration: 46,
  deceleration: 34,
  turnSpeed: 13,
  capsuleRadius: 0.53,
  height: 2.34,
  hurtInvulnerability: 0.45,
  hurtStagger: 0.23,
  block: {
    angle: Math.PI * 0.62,
    staminaPerDamage: 0.95,
    breakStagger: 1.3,
    moveFactor: 0.48,
    chipDamage: 0.06,
  },
  dodge: {
    duration: 0.4,
    speed: 12.5,
    stamina: 23,
    iframeStart: 0.04,
    iframeEnd: 0.28,
    cooldown: 0.18,
  },
  sprint: {
    staminaDrain: 13,
  },
  attacks: {
    normal: [
      {
        id: 'normal1',
        name: 'Рубящий удар',
        windup: 0.16,
        active: 0.13,
        recover: 0.32,
        damage: 50.4,
        range: 3.6,
        arc: Math.PI * 0.72,
        stamina: 8,
        knockback: 3.2,
        hitstop: 0.055,
        shake: 0.22,
        lunge: 0.78,
        unblockable: false,
      },
      {
        id: 'normal2',
        name: 'Обратный удар',
        windup: 0.15,
        active: 0.13,
        recover: 0.34,
        damage: 54,
        range: 3.7,
        arc: Math.PI * 0.78,
        stamina: 8,
        knockback: 3.7,
        hitstop: 0.06,
        shake: 0.26,
        lunge: 0.68,
        unblockable: false,
      },
      {
        id: 'normal3',
        name: 'Удар сверху',
        windup: 0.2,
        active: 0.17,
        recover: 0.44,
        damage: 79.2,
        range: 3.8,
        arc: Math.PI * 0.92,
        stamina: 11,
        knockback: 5.8,
        hitstop: 0.085,
        shake: 0.38,
        lunge: 0.92,
        unblockable: false,
      },
    ] as AttackDef[],
    heavy: {
      id: 'heavy',
      name: 'Тяжёлый удар',
      windup: 0.62,
      active: 0.16,
      recover: 0.62,
      damage: 64.8,
      range: 4.2,
      arc: Math.PI * 0.62,
      stamina: 26,
      knockback: 7,
      hitstop: 0.12,
      shake: 0.62,
      lunge: 1.14,
      unblockable: true,
    } as AttackDef,
    spin: {
      id: 'spin',
      name: 'Размашистая атака',
      windup: 0.34,
      active: 0.46,
      recover: 0.72,
      damage: 190,
      range: 4.4,
      arc: Math.PI * (200 / 180),
      stamina: 34,
      knockback: 6.2,
      hitstop: 0.1,
      shake: 0.55,
      lunge: 0.4,
      unblockable: true,
    } as AttackDef,
  },
  comboWindow: 0.34,
};

export type EnemyTypeId = 'swordsman' | 'shieldman' | 'spearman' | 'heavy';

export interface EnemyTypeDef {
  id: EnemyTypeId;
  label: string;
  health: number;
  damage: number;
  speed: number;
  radius: number;
  scale: number;
  attackRange: number;
  attackArc: number;
  windup: number;
  active: number;
  recover: number;
  cooldownMin: number;
  cooldownMax: number;
  knockbackResist: number;
  staggerResist: number;
  guard: number;
  guardReduction: number;
  preferRange: number;
  weight: [number, number, number, number];
}

export const ENEMY_TYPES: Record<EnemyTypeId, EnemyTypeDef> = {
  swordsman: {
    id: 'swordsman',
    label: 'Мечник',
    health: 72,
    damage: 16,
    speed: 4.35,
    radius: 0.46,
    scale: 0.98,
    attackRange: 2.25,
    attackArc: Math.PI * 0.6,
    windup: 0.55,
    active: 0.12,
    recover: 0.72,
    cooldownMin: 1.1,
    cooldownMax: 2.4,
    knockbackResist: 0,
    staggerResist: 0.02,
    guard: 0,
    guardReduction: 0.2,
    preferRange: 2.0,
    weight: [1, 0.6, 0.35, 0.22],
  },
  shieldman: {
    id: 'shieldman',
    label: 'Щитоносец',
    health: 104,
    damage: 13,
    speed: 3.15,
    radius: 0.5,
    scale: 1.0,
    attackRange: 2.3,
    attackArc: Math.PI * 0.55,
    windup: 0.68,
    active: 0.13,
    recover: 0.9,
    cooldownMin: 1.5,
    cooldownMax: 2.9,
    knockbackResist: 0.2,
    staggerResist: 0.12,
    guard: 0.72,
    guardReduction: 0.16,
    preferRange: 2.1,
    weight: [0, 0.28, 0.28, 0.2],
  },
  spearman: {
    id: 'spearman',
    label: 'Копейщик',
    health: 58,
    damage: 18,
    speed: 3.8,
    radius: 0.44,
    scale: 1.02,
    attackRange: 3.65,
    attackArc: Math.PI * 0.3,
    windup: 0.7,
    active: 0.14,
    recover: 0.86,
    cooldownMin: 1.25,
    cooldownMax: 2.6,
    knockbackResist: 0,
    staggerResist: 0,
    guard: 0,
    guardReduction: 0.2,
    preferRange: 3.15,
    weight: [0, 0.24, 0.24, 0.16],
  },
  heavy: {
    id: 'heavy',
    label: 'Тяжёлый воин',
    health: 190,
    damage: 27,
    speed: 2.55,
    radius: 0.62,
    scale: 1.16,
    attackRange: 2.65,
    attackArc: Math.PI * 0.66,
    windup: 0.95,
    active: 0.16,
    recover: 1.05,
    cooldownMin: 1.7,
    cooldownMax: 3.1,
    knockbackResist: 0.65,
    staggerResist: 0.6,
    guard: 0,
    guardReduction: 0.2,
    preferRange: 2.3,
    weight: [0, 0.08, 0.2, 0.38],
  },
};

export const DIRECTOR = {
  totalEnemies: 99,
  initialSpawn: 6,
  spawnInterval: 1.45,
  spawnBatchMin: 2,
  spawnBatchMax: 4,
  activeCap: [10, 12, 14, 16], // by phase
  attackTokens: [3, 4, 4, 5],
  tokenCooldown: 0.17,
  reinforcementDelay: 1.1,
  phaseKills: [0, 24, 55, 82],
};

export interface BossAttackDef {
  id: string;
  name: string;
  windup: number;
  active: number;
  recover: number;
  range: number;
  arc: number;
  damage: number;
  knockback: number;
  cooldown: number;
  effect: 'sweep' | 'smash' | 'spin' | 'bash' | 'quake' | 'fury';
  hitMoments: number[]; // normalized within the active phase
  shockwave?: number;
}

export const BOSS = {
  maxHealth: 1450,
  radius: 1.15,
  scale: 1.62,
  moveSpeed: 2.7,
  phase2Speed: 3.4,
  attackCooldown: 1.15,
  phase2Threshold: 0.3,
  poise: 130,
  phase2Poise: 180,
  poiseRegen: 5,
  shieldGuard: 0.34,
  shieldReduction: 0.42,
  introDuration: 5.2,
  attacks: [
    {
      id: 'sweep',
      name: 'Взмах цепом',
      windup: 0.95,
      active: 0.42,
      recover: 1.1,
      range: 6.2,
      arc: Math.PI * 0.86,
      damage: 34,
      knockback: 7,
      cooldown: 1.5,
      effect: 'sweep',
      hitMoments: [0.36],
    },
    {
      id: 'smash',
      name: 'Железный обвал',
      windup: 1.25,
      active: 0.22,
      recover: 1.15,
      range: 4.8,
      arc: Math.PI * 0.55,
      damage: 44,
      knockback: 9,
      cooldown: 1.7,
      effect: 'smash',
      hitMoments: [0.45],
      shockwave: 5.4,
    },
    {
      id: 'spin',
      name: 'Железное колесо',
      windup: 0.8,
      active: 0.55,
      recover: 1.2,
      range: 5.4,
      arc: Math.PI * 2,
      damage: 31,
      knockback: 6,
      cooldown: 1.8,
      effect: 'spin',
      hitMoments: [0.3],
    },
    {
      id: 'bash',
      name: 'Удар щитом',
      windup: 0.5,
      active: 0.16,
      recover: 0.72,
      range: 3.1,
      arc: Math.PI * 0.52,
      damage: 25,
      knockback: 5,
      cooldown: 1.2,
      effect: 'bash',
      hitMoments: [0.4],
    },
    {
      id: 'quake',
      name: 'Сотрясение земли',
      windup: 1.55,
      active: 0.36,
      recover: 1.35,
      range: 7.4,
      arc: Math.PI * 2,
      damage: 39,
      knockback: 8,
      cooldown: 2.4,
      effect: 'quake',
      hitMoments: [0.55],
      shockwave: 7.8,
    },
    {
      id: 'fury',
      name: 'Ярость цепа',
      windup: 0.7,
      active: 1.2,
      recover: 1.0,
      range: 6.4,
      arc: Math.PI * 1.25,
      damage: 26,
      knockback: 5,
      cooldown: 1.5,
      effect: 'fury',
      hitMoments: [0.22, 0.5, 0.78],
    },
  ] as BossAttackDef[],
  phase2Extra: ['fury', 'fury', 'quake'],
};

export const CAMERA = {
  fov: 60,
  near: 0.1,
  far: 170,
  distance: 7.05,
  minDistance: 1.15,
  height: 1.66,
  shoulder: 0.35,
  pitchDefault: 0.33,
  pitchMin: -0.08,
  pitchMax: 0.84,
  smoothing: 11,
  collisionPadding: 0.35,
};

export const EFFECTS = {
  maxBlood: 220,
  maxSparks: 140,
  maxDust: 180,
  maxTrailSamples: 10,
  corpseLimit: 14,
  corpseLifetime: 26,
  hitstopScale: 1,
};

// Vite substitutes this manifest when building the single-file distribution.
declare const __STANDALONE_MEDIA__: Readonly<Record<string, string>>;

function mediaUrl(path: string): string {
  return typeof __STANDALONE_MEDIA__ === 'undefined'
    ? path
    : __STANDALONE_MEDIA__[path] ?? '';
}

export const ASSETS = {
  introVideo: mediaUrl('assets/cutscenes/intro.mp4'),
  endingVideo: mediaUrl('assets/cutscenes/ending.mp4'),
  music: {
    menu: mediaUrl('assets/audio/menu.mp3'),
    battle: mediaUrl('assets/audio/battle.mp3'),
    boss: mediaUrl('assets/audio/boss.mp3'),
    ending: mediaUrl('assets/audio/ending.mp3'),
  },
};

export type MusicTrack = 'menu' | 'battle' | 'boss' | 'ending' | 'none';

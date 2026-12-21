export type FighterId = 'danya' | 'dasha' | 'karina' | 'maxim' | 'rustam' | 'yulia';

export type ArenaId = 'tram' | 'overpass' | 'courtyard';

export type AiDifficulty = 'easy' | 'normal' | 'hard' | 'extreme';

export type GameMode = 'arcade' | 'versus' | 'online' | 'training';

export type AttackKind =
  | 'light'
  | 'heavy'
  | 'uppercut'
  | 'sweep'
  | 'airKick'
  | 'special';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'jump'
  | 'crouch'
  | 'block'
  | 'attack'
  | 'special'
  | 'parry'
  | 'hitstun'
  | 'knockdown'
  | 'wakeup'
  | 'victory'
  | 'defeat';

export interface AttackSpec {
  id: AttackKind;
  name: string;
  damage: number;
  chipDamage: number;
  startup: number;      // seconds
  active: number;       // seconds
  recovery: number;     // seconds
  reach: number;        // world units
  heightOffset: number; // world Y offset of hitbox center
  hitRadius: number;
  knockbackX: number;
  launchY: number;
  hitstun: number;
  blockstun: number;
  low?: boolean;
  overhead?: boolean;
  antiAir?: boolean;
  lungeSpeed?: number;
  energyGain: number;
  energyCost?: number;
}

export interface FighterSpec {
  id: FighterId;
  name: string;
  title: string;
  role: string;
  portrait: string;
  refSheet: string;
  accentHex: string;
  accentColor: number;
  secondaryHex: string;
  // Balanced stats (visible 1-5 stars in select screen)
  ratings: {
    hp: number;
    speed: number;
    power: number;
    range: number;
  };
  // Gameplay tuning
  maxHp: number;
  moveSpeed: number;
  jumpForce: number;
  gravityScale: number;
  damageScale: number;
  blockChipMult: number;
  scaleX: number;
  scaleY: number;
  specialName: string;
  specialDesc: string;
  specialType: 'dash' | 'flash' | 'uppercut' | 'parry' | 'noir' | 'projectile';
  specialCooldown: number;
  // Visual appearance palette derived faithfully from char_ref & turnarounds
  palette: {
    fur: number;
    innerEar: number;
    hair: number;
    shirt: number;
    pants: number;
    shoes: number;
    eyes: number;
    beard?: number;
    glasses?: number;
    glassesLens?: number;
    lipstick?: number;
    jacket?: number;
    accent?: number;
  };
  hairStyle: 'curly' | 'long' | 'wavy' | 'short' | 'slick' | 'ponytail';
  earStyle: 'floppy' | 'pointed';
  hasBeard?: boolean;
  beardStyle?: 'goatee' | 'full';
  hasGlasses?: boolean;
  glassesStyle?: 'rect' | 'aviator';
  hasSeptum?: boolean;
  hasHoopEarring?: boolean;
  hasLeatherJacket?: boolean;
  hasPhone?: boolean;
  attacks: Record<AttackKind, AttackSpec>;
}

export const FIGHTERS: FighterSpec[] = [
  {
    id: 'danya',
    name: 'DANYA',
    title: 'УЛИЧНЫЙ БОЕЦ',
    role: 'All-Rounder / Rushdown',
    portrait: './portraits_pixel/danya.png',
    refSheet: './refs/danya.jpg',
    accentHex: '#22d3ee',
    accentColor: 0x22d3ee,
    secondaryHex: '#0284c7',
    ratings: { hp: 3, speed: 4, power: 3, range: 3 },
    maxHp: 1000,
    moveSpeed: 6.3,
    jumpForce: 13.0,
    gravityScale: 1.0,
    damageScale: 1.0,
    blockChipMult: 1.0,
    scaleX: 1.0,
    scaleY: 1.0,
    specialName: 'НЕОНОВЫЙ ТАРАН',
    specialDesc: 'Рывок головой с синим неоновым следом, пробивает стойку и отбрасывает.',
    specialType: 'dash',
    specialCooldown: 5.0,
    palette: {
      fur: 0xe7dfd2,
      innerEar: 0xd4a69a,
      hair: 0x2b1d14,
      shirt: 0x181a1f,
      pants: 0x1e222a,
      shoes: 0x14161a,
      eyes: 0xa4742a,
      beard: 0x221710,
    },
    hairStyle: 'curly',
    earStyle: 'floppy',
    hasBeard: true,
    beardStyle: 'goatee',
    attacks: {
      light: {
        id: 'light', name: 'ДВОЙКА', damage: 52, chipDamage: 8, startup: 0.08, active: 0.11, recovery: 0.15,
        reach: 1.85, heightOffset: 1.65, hitRadius: 0.72, knockbackX: 2.8, launchY: 0, hitstun: 0.24, blockstun: 0.14, lungeSpeed: 2.2, energyGain: 9,
      },
      heavy: {
        id: 'heavy', name: 'ХУК В КОРПУС', damage: 96, chipDamage: 16, startup: 0.14, active: 0.13, recovery: 0.24,
        reach: 2.05, heightOffset: 1.48, hitRadius: 0.82, knockbackX: 5.5, launchY: 2.0, hitstun: 0.36, blockstun: 0.2, lungeSpeed: 3.1, energyGain: 14,
      },
      uppercut: {
        id: 'uppercut', name: 'АППЕРКОТ', damage: 118, chipDamage: 18, startup: 0.14, active: 0.14, recovery: 0.28,
        reach: 1.9, heightOffset: 2.1, hitRadius: 0.85, knockbackX: 4.5, launchY: 10.6, hitstun: 0.56, blockstun: 0.22, antiAir: true, lungeSpeed: 1.6, energyGain: 16,
      },
      sweep: {
        id: 'sweep', name: 'ПОДСЕЧКА', damage: 78, chipDamage: 12, startup: 0.12, active: 0.14, recovery: 0.28,
        reach: 2.2, heightOffset: 0.5, hitRadius: 0.8, knockbackX: 4.2, launchY: 5.4, hitstun: 0.5, blockstun: 0.2, low: true, lungeSpeed: 2.0, energyGain: 11,
      },
      airKick: {
        id: 'airKick', name: 'ПРЫЖКОВЫЙ УДАР', damage: 82, chipDamage: 12, startup: 0.08, active: 0.28, recovery: 0.14,
        reach: 1.95, heightOffset: 1.2, hitRadius: 0.82, knockbackX: 4.6, launchY: 2.2, hitstun: 0.34, blockstun: 0.18, overhead: true, energyGain: 12,
      },
      special: {
        id: 'special', name: 'НЕОНОВЫЙ ТАРАН', damage: 142, chipDamage: 28, startup: 0.13, active: 0.28, recovery: 0.26,
        reach: 2.1, heightOffset: 1.55, hitRadius: 0.95, knockbackX: 11.2, launchY: 4.4, hitstun: 0.54, blockstun: 0.26, lungeSpeed: 16.5, energyGain: 0, energyCost: 30,
      },
    },
  },
  {
    id: 'dasha',
    name: 'DASHA',
    title: 'КОНТР-АТАКЕР',
    role: 'Counter / Mid-range',
    portrait: './portraits_pixel/dasha.png',
    refSheet: './refs/dasha.jpg',
    accentHex: '#facc15',
    accentColor: 0xfacc15,
    secondaryHex: '#ca8a04',
    ratings: { hp: 3, speed: 4, power: 3, range: 4 },
    maxHp: 980,
    moveSpeed: 6.45,
    jumpForce: 13.2,
    gravityScale: 0.98,
    damageScale: 1.0,
    blockChipMult: 0.95,
    scaleX: 0.96,
    scaleY: 0.99,
    specialName: 'БЛИК ОПРАВЫ',
    specialDesc: 'Золотая вспышка дугой от очков. Оглушает врага и открывает комбо.',
    specialType: 'flash',
    specialCooldown: 5.5,
    palette: {
      fur: 0xf0ebe3,
      innerEar: 0xe3b8b2,
      hair: 0x261a14,
      shirt: 0xf2f2f2,
      pants: 0x252830,
      shoes: 0xdedbd5,
      eyes: 0x2b1d14,
      glasses: 0xd9a84e,
      glassesLens: 0x191210,
    },
    hairStyle: 'long',
    earStyle: 'pointed',
    hasGlasses: true,
    glassesStyle: 'rect',
    hasSeptum: true,
    attacks: {
      light: {
        id: 'light', name: 'ДЖЕБ С ОТСКОКОМ', damage: 50, chipDamage: 8, startup: 0.07, active: 0.1, recovery: 0.14,
        reach: 2.05, heightOffset: 1.68, hitRadius: 0.72, knockbackX: 3.4, launchY: 0, hitstun: 0.25, blockstun: 0.14, lungeSpeed: 1.4, energyGain: 10,
      },
      heavy: {
        id: 'heavy', name: 'ХЛЁСТКИЙ РАЗВОРОТ', damage: 94, chipDamage: 15, startup: 0.13, active: 0.14, recovery: 0.22,
        reach: 2.38, heightOffset: 1.55, hitRadius: 0.85, knockbackX: 6.2, launchY: 2.4, hitstun: 0.36, blockstun: 0.2, lungeSpeed: 2.5, energyGain: 14,
      },
      uppercut: {
        id: 'uppercut', name: 'ДИАГОНАЛЬ ВВЕРХ', damage: 112, chipDamage: 16, startup: 0.12, active: 0.14, recovery: 0.26,
        reach: 2.15, heightOffset: 2.15, hitRadius: 0.88, knockbackX: 4.8, launchY: 10.2, hitstun: 0.55, blockstun: 0.2, antiAir: true, lungeSpeed: 1.2, energyGain: 15,
      },
      sweep: {
        id: 'sweep', name: 'СКОЛЬЖЕНИЕ', damage: 74, chipDamage: 11, startup: 0.11, active: 0.16, recovery: 0.25,
        reach: 2.45, heightOffset: 0.48, hitRadius: 0.82, knockbackX: 4.8, launchY: 5.0, hitstun: 0.48, blockstun: 0.18, low: true, lungeSpeed: 5.2, energyGain: 11,
      },
      airKick: {
        id: 'airKick', name: 'ВОЗДУШНЫЙ ХАЙКИК', damage: 80, chipDamage: 12, startup: 0.08, active: 0.28, recovery: 0.14,
        reach: 2.15, heightOffset: 1.25, hitRadius: 0.82, knockbackX: 4.4, launchY: 2.0, hitstun: 0.32, blockstun: 0.18, overhead: true, energyGain: 12,
      },
      special: {
        id: 'special', name: 'БЛИК ОПРАВЫ', damage: 118, chipDamage: 22, startup: 0.16, active: 0.2, recovery: 0.22,
        reach: 4.0, heightOffset: 1.85, hitRadius: 1.25, knockbackX: 2.2, launchY: 1.5, hitstun: 1.05, blockstun: 0.3, lungeSpeed: 0.5, energyGain: 0, energyCost: 30,
      },
    },
  },
  {
    id: 'karina',
    name: 'KARINA',
    title: 'ВОЗДУШНЫЙ АКРОБАТ',
    role: 'Air Mobility / Rushdown',
    portrait: './portraits_pixel/karina.png',
    refSheet: './refs/karina.jpg',
    accentHex: '#7dd3fc',
    accentColor: 0x7dd3fc,
    secondaryHex: '#f4a9b8',
    ratings: { hp: 3, speed: 5, power: 2, range: 3 },
    maxHp: 960,
    moveSpeed: 7.1,
    jumpForce: 15.2,
    gravityScale: 0.88,
    damageScale: 0.94,
    blockChipMult: 1.05,
    scaleX: 0.95,
    scaleY: 0.97,
    specialName: 'ОБЛАЧНЫЙ АППЕРКОТ',
    specialDesc: 'Стремительный подскок с вихрем, высоко подбрасывает для воздушного комбо.',
    specialType: 'uppercut',
    specialCooldown: 4.8,
    palette: {
      fur: 0xf1eae0,
      innerEar: 0xe3b8ac,
      hair: 0x422d1f,
      shirt: 0xf3b3bf,
      pants: 0x78a2cc,
      shoes: 0xf4f5f7,
      eyes: 0x78552a,
    },
    hairStyle: 'wavy',
    earStyle: 'floppy',
    attacks: {
      light: {
        id: 'light', name: 'БЫСТРАЯ СЕРИЯ', damage: 46, chipDamage: 7, startup: 0.06, active: 0.1, recovery: 0.12,
        reach: 1.85, heightOffset: 1.62, hitRadius: 0.72, knockbackX: 2.4, launchY: 0.5, hitstun: 0.25, blockstun: 0.13, lungeSpeed: 3.4, energyGain: 9,
      },
      heavy: {
        id: 'heavy', name: 'РАЗВОРОТНЫЙ ПИНОК', damage: 82, chipDamage: 13, startup: 0.11, active: 0.14, recovery: 0.2,
        reach: 2.15, heightOffset: 1.72, hitRadius: 0.84, knockbackX: 4.8, launchY: 4.2, hitstun: 0.38, blockstun: 0.18, lungeSpeed: 3.8, energyGain: 13,
      },
      uppercut: {
        id: 'uppercut', name: 'ПРЫЖОК В НЕБО', damage: 98, chipDamage: 14, startup: 0.11, active: 0.15, recovery: 0.24,
        reach: 1.9, heightOffset: 2.2, hitRadius: 0.86, knockbackX: 3.4, launchY: 11.4, hitstun: 0.6, blockstun: 0.2, antiAir: true, lungeSpeed: 2.2, energyGain: 15,
      },
      sweep: {
        id: 'sweep', name: 'АКРО-ПОДСЕЧКА', damage: 68, chipDamage: 10, startup: 0.1, active: 0.13, recovery: 0.22,
        reach: 2.08, heightOffset: 0.48, hitRadius: 0.78, knockbackX: 3.6, launchY: 5.5, hitstun: 0.48, blockstun: 0.16, low: true, lungeSpeed: 3.2, energyGain: 11,
      },
      airKick: {
        id: 'airKick', name: 'ДВОЙНОЙ ПИНОК', damage: 86, chipDamage: 13, startup: 0.06, active: 0.32, recovery: 0.12,
        reach: 2.1, heightOffset: 1.2, hitRadius: 0.9, knockbackX: 4.0, launchY: 3.4, hitstun: 0.42, blockstun: 0.2, overhead: true, energyGain: 14,
      },
      special: {
        id: 'special', name: 'ОБЛАЧНЫЙ АППЕРКОТ', damage: 126, chipDamage: 22, startup: 0.09, active: 0.28, recovery: 0.28,
        reach: 2.2, heightOffset: 2.2, hitRadius: 1.0, knockbackX: 3.6, launchY: 12.6, hitstun: 0.72, blockstun: 0.24, antiAir: true, lungeSpeed: 4.8, energyGain: 0, energyCost: 30,
      },
    },
  },
  {
    id: 'maxim',
    name: 'MAXIM',
    title: 'ХЛАДНОКРОВНЫЙ УДАРНИК',
    role: 'Bruiser / Parry',
    portrait: './portraits_pixel/maxim.png',
    refSheet: './refs/maxim.jpg',
    accentHex: '#e2e8f0',
    accentColor: 0xe2e8f0,
    secondaryHex: '#64748b',
    ratings: { hp: 5, speed: 2, power: 5, range: 2 },
    maxHp: 1220,
    moveSpeed: 5.05,
    jumpForce: 11.8,
    gravityScale: 1.12,
    damageScale: 1.14,
    blockChipMult: 0.55,
    scaleX: 1.13,
    scaleY: 1.06,
    specialName: 'ХОЛОДНЫЙ РАСЧЁТ',
    specialDesc: 'Стойка парирования с пробивным ударом. При контратаке — крит + волна.',
    specialType: 'parry',
    specialCooldown: 5.2,
    palette: {
      fur: 0xe7dfd1,
      innerEar: 0xd1a398,
      hair: 0x6e533c,
      shirt: 0x15171c,
      pants: 0x1c2026,
      shoes: 0x0f1115,
      eyes: 0x8f6629,
      beard: 0x5c4430,
    },
    hairStyle: 'short',
    earStyle: 'floppy',
    hasBeard: true,
    beardStyle: 'goatee',
    attacks: {
      light: {
        id: 'light', name: 'ПРЯМОЙ КОПЫТОМ', damage: 64, chipDamage: 11, startup: 0.11, active: 0.12, recovery: 0.19,
        reach: 1.9, heightOffset: 1.72, hitRadius: 0.82, knockbackX: 4.5, launchY: 0, hitstun: 0.28, blockstun: 0.18, lungeSpeed: 1.8, energyGain: 10,
      },
      heavy: {
        id: 'heavy', name: 'ТЯЖЁЛЫЙ СВЕРХУ', damage: 124, chipDamage: 24, startup: 0.18, active: 0.15, recovery: 0.29,
        reach: 2.1, heightOffset: 1.6, hitRadius: 0.92, knockbackX: 8.2, launchY: 3.8, hitstun: 0.44, blockstun: 0.26, overhead: true, lungeSpeed: 2.4, energyGain: 16,
      },
      uppercut: {
        id: 'uppercut', name: 'СИЛОВОЙ АППЕРКОТ', damage: 138, chipDamage: 22, startup: 0.16, active: 0.15, recovery: 0.32,
        reach: 1.95, heightOffset: 2.2, hitRadius: 0.92, knockbackX: 5.5, launchY: 11.2, hitstun: 0.62, blockstun: 0.24, antiAir: true, energyGain: 18,
      },
      sweep: {
        id: 'sweep', name: 'ТЯЖЁЛАЯ ПОДСЕЧКА', damage: 92, chipDamage: 16, startup: 0.15, active: 0.15, recovery: 0.32,
        reach: 2.15, heightOffset: 0.5, hitRadius: 0.88, knockbackX: 5.8, launchY: 5.2, hitstun: 0.54, blockstun: 0.22, low: true, energyGain: 12,
      },
      airKick: {
        id: 'airKick', name: 'МОЩНЫЙ СБРОС', damage: 96, chipDamage: 16, startup: 0.1, active: 0.28, recovery: 0.16,
        reach: 1.95, heightOffset: 1.25, hitRadius: 0.88, knockbackX: 6.2, launchY: 2.2, hitstun: 0.38, blockstun: 0.22, overhead: true, energyGain: 13,
      },
      special: {
        id: 'special', name: 'ХОЛОДНЫЙ РАСЧЁТ', damage: 158, chipDamage: 28, startup: 0.28, active: 0.18, recovery: 0.24,
        reach: 2.6, heightOffset: 1.65, hitRadius: 1.12, knockbackX: 11.8, launchY: 5.5, hitstun: 0.65, blockstun: 0.3, lungeSpeed: 8.5, energyGain: 0, energyCost: 30,
      },
    },
  },
  {
    id: 'rustam',
    name: 'RUSTAM',
    title: 'НУАРНЫЙ КОНТРПАНЧЕР',
    role: 'Heavy Mid-range',
    portrait: './portraits_pixel/rustam.png',
    refSheet: './refs/rustam.jpg',
    accentHex: '#cbd5e1',
    accentColor: 0xcbd5e1,
    secondaryHex: '#475569',
    ratings: { hp: 4, speed: 2, power: 4, range: 4 },
    maxHp: 1120,
    moveSpeed: 5.3,
    jumpForce: 12.2,
    gravityScale: 1.06,
    damageScale: 1.06,
    blockChipMult: 0.72,
    scaleX: 1.06,
    scaleY: 1.03,
    specialName: 'НУАРНЫЙ СТОП-КАДР',
    specialDesc: 'Арена уходит в ч/б, враг замедляется, а Рустам бьёт тяжёлым хуком.',
    specialType: 'noir',
    specialCooldown: 6.5,
    palette: {
      fur: 0xdcd7cf,
      innerEar: 0xb8a39e,
      hair: 0x1e1d1c,
      shirt: 0x141416,
      jacket: 0x1b1c20,
      pants: 0x1c1e24,
      shoes: 0x0e0f12,
      eyes: 0x3b3532,
      beard: 0x1c1a19,
      glasses: 0xa6aab3,
      glassesLens: 0x454952,
    },
    hairStyle: 'slick',
    earStyle: 'floppy',
    hasBeard: true,
    beardStyle: 'full',
    hasGlasses: true,
    glassesStyle: 'aviator',
    hasLeatherJacket: true,
    attacks: {
      light: {
        id: 'light', name: 'ДЖЕБ В КОЖАКЕ', damage: 58, chipDamage: 10, startup: 0.1, active: 0.12, recovery: 0.17,
        reach: 2.15, heightOffset: 1.7, hitRadius: 0.8, knockbackX: 3.8, launchY: 0, hitstun: 0.27, blockstun: 0.17, lungeSpeed: 1.6, energyGain: 10,
      },
      heavy: {
        id: 'heavy', name: 'РАЗМАШИСТЫЙ ХУК', damage: 112, chipDamage: 20, startup: 0.16, active: 0.15, recovery: 0.27,
        reach: 2.52, heightOffset: 1.62, hitRadius: 0.9, knockbackX: 7.4, launchY: 2.8, hitstun: 0.42, blockstun: 0.24, lungeSpeed: 2.8, energyGain: 15,
      },
      uppercut: {
        id: 'uppercut', name: 'ТАРАН ПЛЕЧОМ', damage: 122, chipDamage: 20, startup: 0.15, active: 0.15, recovery: 0.29,
        reach: 2.25, heightOffset: 2.05, hitRadius: 0.9, knockbackX: 6.2, launchY: 9.8, hitstun: 0.56, blockstun: 0.24, antiAir: true, lungeSpeed: 3.8, energyGain: 16,
      },
      sweep: {
        id: 'sweep', name: 'НИЗКИЙ ПОДСЕК', damage: 84, chipDamage: 14, startup: 0.14, active: 0.14, recovery: 0.28,
        reach: 2.42, heightOffset: 0.5, hitRadius: 0.85, knockbackX: 5.2, launchY: 5.0, hitstun: 0.52, blockstun: 0.2, low: true, energyGain: 12,
      },
      airKick: {
        id: 'airKick', name: 'НУАРНЫЙ КИК', damage: 88, chipDamage: 14, startup: 0.09, active: 0.28, recovery: 0.15,
        reach: 2.15, heightOffset: 1.25, hitRadius: 0.86, knockbackX: 5.4, launchY: 2.0, hitstun: 0.36, blockstun: 0.2, overhead: true, energyGain: 13,
      },
      special: {
        id: 'special', name: 'НУАРНЫЙ СТОП-КАДР', damage: 154, chipDamage: 26, startup: 0.22, active: 0.22, recovery: 0.26,
        reach: 3.05, heightOffset: 1.7, hitRadius: 1.15, knockbackX: 11.4, launchY: 4.5, hitstun: 0.65, blockstun: 0.28, lungeSpeed: 11.5, energyGain: 0, energyCost: 35,
      },
    },
  },
  {
    id: 'yulia',
    name: 'YULIA',
    title: 'ТРИКСТЕР-ЗОНЕР',
    role: 'Zoner / Poke',
    portrait: './portraits_pixel/yulia.png',
    refSheet: './refs/yulia.jpg',
    accentHex: '#f472b6',
    accentColor: 0xf472b6,
    secondaryHex: '#ec4899',
    ratings: { hp: 2, speed: 4, power: 3, range: 5 },
    maxHp: 900,
    moveSpeed: 6.55,
    jumpForce: 13.4,
    gravityScale: 0.96,
    damageScale: 0.98,
    blockChipMult: 1.1,
    scaleX: 0.94,
    scaleY: 0.98,
    specialName: 'ВСПЫШКА КАМЕРЫ',
    specialDesc: 'Розовый iPhone выпускает дальнобойный луч вспышки и отбрасывает соперника.',
    specialType: 'projectile',
    specialCooldown: 4.5,
    palette: {
      fur: 0xf2ece4,
      innerEar: 0xe3b1ab,
      hair: 0xcfb18a,
      shirt: 0x151519,
      pants: 0x191a20,
      shoes: 0x111115,
      eyes: 0x6b4f2b,
      lipstick: 0x7e1e2b,
      accent: 0xf4b6c8,
    },
    hairStyle: 'ponytail',
    earStyle: 'floppy',
    hasHoopEarring: true,
    hasPhone: true,
    attacks: {
      light: {
        id: 'light', name: 'ХЛЁСТКИЙ ТЫЧОК', damage: 48, chipDamage: 8, startup: 0.07, active: 0.1, recovery: 0.14,
        reach: 2.1, heightOffset: 1.66, hitRadius: 0.72, knockbackX: 3.8, launchY: 0, hitstun: 0.24, blockstun: 0.14, lungeSpeed: 1.2, energyGain: 10,
      },
      heavy: {
        id: 'heavy', name: 'ВЫПАД НОГОЙ', damage: 90, chipDamage: 15, startup: 0.13, active: 0.14, recovery: 0.23,
        reach: 2.55, heightOffset: 1.5, hitRadius: 0.85, knockbackX: 8.6, launchY: 2.4, hitstun: 0.36, blockstun: 0.2, lungeSpeed: 2.2, energyGain: 14,
      },
      uppercut: {
        id: 'uppercut', name: 'РАЗРЫВ КЛИНЧА', damage: 104, chipDamage: 16, startup: 0.12, active: 0.14, recovery: 0.26,
        reach: 2.05, heightOffset: 2.05, hitRadius: 0.86, knockbackX: 7.4, launchY: 9.8, hitstun: 0.52, blockstun: 0.2, antiAir: true, lungeSpeed: -1.5, energyGain: 15,
      },
      sweep: {
        id: 'sweep', name: 'ОТСКОК-ПОДСЕЧКА', damage: 72, chipDamage: 11, startup: 0.11, active: 0.13, recovery: 0.24,
        reach: 2.32, heightOffset: 0.48, hitRadius: 0.8, knockbackX: 5.5, launchY: 4.8, hitstun: 0.48, blockstun: 0.18, low: true, lungeSpeed: -2.6, energyGain: 11,
      },
      airKick: {
        id: 'airKick', name: 'ВОЗДУШНЫЙ ВЫПАД', damage: 78, chipDamage: 12, startup: 0.08, active: 0.28, recovery: 0.14,
        reach: 2.15, heightOffset: 1.2, hitRadius: 0.82, knockbackX: 5.8, launchY: 2.0, hitstun: 0.32, blockstun: 0.18, overhead: true, energyGain: 12,
      },
      special: {
        id: 'special', name: 'ВСПЫШКА КАМЕРЫ', damage: 114, chipDamage: 20, startup: 0.14, active: 0.1, recovery: 0.24,
        reach: 1.8, heightOffset: 1.72, hitRadius: 0.72, knockbackX: 9.6, launchY: 3.0, hitstun: 0.42, blockstun: 0.22, lungeSpeed: -1.8, energyGain: 0, energyCost: 25,
      },
    },
  },
];

export const ARENAS: {
  id: ArenaId;
  name: string;
  subtitle: string;
  bgColor: number;
  fogColor: number;
  ambientHex: string;
  weather: 'mist' | 'rain' | 'drizzle';
  image: string;
}[] = [
  {
    id: 'tram',
    name: 'ТРАМВАЙНАЯ ЛИНИЯ',
    subtitle: 'Пар, рельсы и неон OZON',
    bgColor: 0x0c131c,
    fogColor: 0x111a26,
    ambientHex: '#38bdf8',
    weather: 'mist',
    image: './arenas/tram.jpg',
  },
  {
    id: 'overpass',
    name: 'ПОД ЭСТАКАДОЙ',
    subtitle: 'Ливень, поезд и GOATED-пилон',
    bgColor: 0x0b1018,
    fogColor: 0x0e1520,
    ambientHex: '#f472b6',
    weather: 'rain',
    image: './arenas/overpass.jpg',
  },
  {
    id: 'courtyard',
    name: 'МОКРЫЙ ДВОР',
    subtitle: 'Гаражи, морось и отражения',
    bgColor: 0x0d1218,
    fogColor: 0x121922,
    ambientHex: '#f5c542',
    weather: 'drizzle',
    image: './arenas/courtyard.jpg',
  },
];

export function randomArenaId(): ArenaId {
  return ARENAS[Math.floor(Math.random() * ARENAS.length)].id;
}

export function getFighter(id: FighterId): FighterSpec {
  return FIGHTERS.find((f) => f.id === id) ?? FIGHTERS[0];
}

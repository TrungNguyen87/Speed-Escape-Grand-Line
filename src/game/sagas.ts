import type { CrewmateDef, GearDef, PlayerSave, SagaConfig } from './types';

export const SAGA_CONFIGS: SagaConfig[] = [
  {
    sagaId: 1,
    name: 'East Blue Breakout',
    shortName: 'East Blue',
    levelRange: [1, 100],
    acts: ['Shells Yard', 'Circus Harbor', 'Floating Restaurant', 'Sawshark Park'],
    capstoneBoss: "Sawshark Tyrant's Collapsing Tower",
    pursuerType: 'MARINE_PHALANX',
    pursuerName: 'Marine Phalanx',
    palette: {
      skyTop: '#2472b8',
      skyBottom: '#bae6fd',
      fogColor: '#9fd8f8',
      oceanColor: '#0e7490',
      oceanDeep: '#083344',
      deckPrimary: '#b57c45',
      deckSecondary: '#986332',
      sideWall: '#613c1d',
      railColor: '#d9b382',
      accent: '#f59e0b',
      keyLight: '#fff3d6',
      hemiSky: '#a8e0ff',
      hemiGround: '#3b5266',
      pursuerColor: '#1e3a8a',
      pursuerEmissive: '#ef4444',
      deckStyle: 'wood',
    },
    wfcWeights: { SOLID_DECK: 0.72, GAP: 0.08, BOOST_PAD: 0.08, CRUMBLE: 0.05, QUICKSAND: 0.04, ICE: 0.03 },
    obstaclePool: ['ROLLING_BOULDER', 'SWINGING_GATE', 'CANNONBALL_AOE'],
    fogDensity: 0.0068,
    shipTier: 1,
  },
  {
    sagaId: 2,
    name: 'Alabasta Sandstorm Run',
    shortName: 'Alabasta',
    levelRange: [101, 200],
    acts: ['Reverse Currents', 'Prehistoric Jungle', 'Snowy Peak Ascent', 'Alubarna Desert'],
    capstoneBoss: "Desert Warlord's Quicksand Abyss",
    pursuerType: 'SABLES_STORM',
    pursuerName: 'Sables Storm',
    palette: {
      skyTop: '#b45309',
      skyBottom: '#fde68a',
      fogColor: '#e8c27a',
      oceanColor: '#b57a3c',
      oceanDeep: '#78481d',
      deckPrimary: '#d6ae72',
      deckSecondary: '#be9154',
      sideWall: '#7c5527',
      railColor: '#f3d9a4',
      accent: '#ea580c',
      keyLight: '#ffe8b5',
      hemiSky: '#ffd99e',
      hemiGround: '#6b4720',
      pursuerColor: '#92400e',
      pursuerEmissive: '#f59e0b',
      deckStyle: 'sandstone',
    },
    wfcWeights: { SOLID_DECK: 0.56, QUICKSAND: 0.16, GAP: 0.1, BOOST_PAD: 0.08, ICE: 0.06, CRUMBLE: 0.04 },
    obstaclePool: ['ROLLING_BOULDER', 'SWINGING_GATE', 'CANNONBALL_AOE', 'TIDAL_SLASH'],
    fogDensity: 0.0085,
    shipTier: 2,
  },
  {
    sagaId: 3,
    name: 'Sky Island Ascent',
    shortName: 'Skypiea',
    levelRange: [201, 300],
    acts: ['Knock-Up Geyser', 'Cloud Reefs', 'Upper Yard Ruins', 'Golden Bell Ark'],
    capstoneBoss: "Lightning God's Maxim Skyfall",
    pursuerType: 'RAIGO_CLOUD',
    pursuerName: 'Raigo Sphere',
    palette: {
      skyTop: '#1e40af',
      skyBottom: '#a9cdfa',
      fogColor: '#93bdf0',
      oceanColor: '#c6dcf7',
      oceanDeep: '#5b83c0',
      deckPrimary: '#dceafc',
      deckSecondary: '#bcd6f5',
      sideWall: '#93c5fd',
      railColor: '#facc15',
      accent: '#38bdf8',
      keyLight: '#fffbe6',
      hemiSky: '#e0f2fe',
      hemiGround: '#7dd3fc',
      pursuerColor: '#1e1b4b',
      pursuerEmissive: '#38bdf8',
      deckStyle: 'cloud',
    },
    wfcWeights: { SOLID_DECK: 0.54, GAP: 0.18, CRUMBLE: 0.12, BOOST_PAD: 0.1, ICE: 0.06 },
    obstaclePool: ['LIGHTNING_AOE', 'ROLLING_BOULDER', 'SWINGING_GATE', 'SPINNING_BLADE'],
    fogDensity: 0.0062,
    shipTier: 3,
  },
  {
    sagaId: 4,
    name: 'Water 7 & Judicial Island',
    shortName: 'Water 7',
    levelRange: [301, 400],
    acts: ['Canal Docks', 'Puffing Sea Train', 'Judicial Courthouse', 'Bridge of Hesitation'],
    capstoneBoss: 'Buster Call Fleet Bombardment',
    pursuerType: 'AQUA_LAGUNA',
    pursuerName: 'Aqua Laguna',
    palette: {
      skyTop: '#0369a1',
      skyBottom: '#99f6e4',
      fogColor: '#72cbd0',
      oceanColor: '#0284c7',
      oceanDeep: '#0c4a6e',
      deckPrimary: '#94a3b8',
      deckSecondary: '#64748b',
      sideWall: '#334155',
      railColor: '#e2e8f0',
      accent: '#06b6d4',
      keyLight: '#f0f9ff',
      hemiSky: '#a5f3fc',
      hemiGround: '#1e3a5f',
      pursuerColor: '#0c4a6e',
      pursuerEmissive: '#22d3ee',
      deckStyle: 'canal',
    },
    wfcWeights: { SOLID_DECK: 0.56, GAP: 0.14, CRUMBLE: 0.1, BOOST_PAD: 0.1, SEA_PRISM: 0.06, ICE: 0.04 },
    obstaclePool: ['CANNONBALL_AOE', 'SWINGING_GATE', 'TIDAL_SLASH', 'ROLLING_BOULDER'],
    fogDensity: 0.0072,
    shipTier: 3,
  },
  {
    sagaId: 5,
    name: 'Florian Triangle & Sabaody',
    shortName: 'Sabaody',
    levelRange: [401, 500],
    acts: ['Mist Graveyard', 'Shadow Fortress', 'Bubble Mangroves', 'Marine Raid Grove'],
    capstoneBoss: "Light Admiral's Photonic Intercept",
    pursuerType: 'LIGHT_WALL',
    pursuerName: 'Photonic Dawn',
    palette: {
      skyTop: '#312e81',
      skyBottom: '#a78bfa',
      fogColor: '#6d5e9e',
      oceanColor: '#1e1b4b',
      oceanDeep: '#0f172a',
      deckPrimary: '#52525b',
      deckSecondary: '#3f3f46',
      sideWall: '#27272a',
      railColor: '#fde047',
      accent: '#c084fc',
      keyLight: '#fef08a',
      hemiSky: '#c4b5fd',
      hemiGround: '#312e81',
      pursuerColor: '#fef08a',
      pursuerEmissive: '#eab308',
      deckStyle: 'gothic',
    },
    wfcWeights: { SOLID_DECK: 0.54, GAP: 0.12, CRUMBLE: 0.1, BOOST_PAD: 0.1, SEA_PRISM: 0.08, QUICKSAND: 0.06 },
    obstaclePool: ['LASER_SWEEP', 'SWINGING_GATE', 'LIGHTNING_AOE', 'ROLLING_BOULDER'],
    fogDensity: 0.0082,
    shipTier: 3,
  },
  {
    sagaId: 6,
    name: 'Summit War Gauntlet',
    shortName: 'Marineford',
    levelRange: [501, 600],
    acts: ['Impel Levels 1–3', 'Impel Levels 4–6', 'Frozen Bay Clash', 'Execution Plaza'],
    capstoneBoss: "Red Dog's Volcanic Cataclysm",
    pursuerType: 'ADMIRAL_MAGMA',
    pursuerName: 'Admiral Magma Wave',
    palette: {
      skyTop: '#450a0a',
      skyBottom: '#dc2626',
      fogColor: '#7f1d1d',
      oceanColor: '#1e3a5f',
      oceanDeep: '#0b192c',
      deckPrimary: '#bae6fd',
      deckSecondary: '#93c5fd',
      sideWall: '#475569',
      railColor: '#f97316',
      accent: '#fb923c',
      keyLight: '#ffedd5',
      hemiSky: '#fca5a5',
      hemiGround: '#1e293b',
      pursuerColor: '#7f1d1d',
      pursuerEmissive: '#f97316',
      deckStyle: 'ice',
    },
    wfcWeights: { SOLID_DECK: 0.5, ICE: 0.2, LAVA: 0.13, BOOST_PAD: 0.08, SEA_PRISM: 0.05, GAP: 0.04 },
    obstaclePool: ['MAGMA_FIST_AOE', 'ROLLING_BOULDER', 'CANNONBALL_AOE', 'SWINGING_GATE'],
    fogDensity: 0.008,
    shipTier: 3,
  },
  {
    sagaId: 7,
    name: 'Deep Sea & Punk Hazard',
    shortName: 'Punk Hazard',
    levelRange: [601, 700],
    acts: ['Bubble Descent', 'Coral Palace', 'Glacier Lab', 'Volcano Research'],
    capstoneBoss: "Gas Master's Collapsing Reactor",
    pursuerType: 'SHINOKUNI_GAS',
    pursuerName: 'Shinokuni Gas',
    palette: {
      skyTop: '#0f766e',
      skyBottom: '#67e8f9',
      fogColor: '#257c85',
      oceanColor: '#0e7490',
      oceanDeep: '#082f49',
      deckPrimary: '#f472b6',
      deckSecondary: '#38bdf8',
      sideWall: '#1e293b',
      railColor: '#a7f3d0',
      accent: '#a855f7',
      keyLight: '#e0f2fe',
      hemiSky: '#5eead4',
      hemiGround: '#4c1d95',
      pursuerColor: '#581c87',
      pursuerEmissive: '#c084fc',
      deckStyle: 'coral',
    },
    wfcWeights: { SOLID_DECK: 0.48, ICE: 0.14, LAVA: 0.12, GAP: 0.1, BOOST_PAD: 0.08, SEA_PRISM: 0.08 },
    obstaclePool: ['MAGMA_FIST_AOE', 'LASER_SWEEP', 'TIDAL_SLASH', 'ROLLING_BOULDER'],
    fogDensity: 0.0084,
    shipTier: 3,
  },
  {
    sagaId: 8,
    name: 'Dressrosa & Whole Cake',
    shortName: 'Dressrosa',
    levelRange: [701, 800],
    acts: ['Colosseum Ring', 'Birdcage Streets', 'Seducing Woods', 'Cake Chateau'],
    capstoneBoss: "Empress's Hunger Tantrum Chase",
    pursuerType: 'BIRDCAGE_FLAME',
    pursuerName: 'Birdcage Inferno',
    palette: {
      skyTop: '#9d174d',
      skyBottom: '#fda4af',
      fogColor: '#c95c7c',
      oceanColor: '#be185d',
      oceanDeep: '#500724',
      deckPrimary: '#f1d4a7',
      deckSecondary: '#e5b884',
      sideWall: '#7f1d1d',
      railColor: '#fef08a',
      accent: '#f43f5e',
      keyLight: '#fff1f2',
      hemiSky: '#fecdd3',
      hemiGround: '#831843',
      pursuerColor: '#9f1239',
      pursuerEmissive: '#fb7185',
      deckStyle: 'colosseum',
    },
    wfcWeights: { SOLID_DECK: 0.5, CRUMBLE: 0.12, GAP: 0.12, BOOST_PAD: 0.1, QUICKSAND: 0.08, LAVA: 0.08 },
    obstaclePool: ['BIRDCAGE_CURTAIN', 'TIDAL_SLASH', 'SWINGING_GATE', 'MAGMA_FIST_AOE'],
    fogDensity: 0.0074,
    shipTier: 4,
  },
  {
    sagaId: 9,
    name: 'Wano & Onigashima Raid',
    shortName: 'Onigashima',
    levelRange: [801, 900],
    acts: ['Bamboo Wastes', 'Udon Mines', 'Skull Dome Halls', 'Floating Rooftop'],
    capstoneBoss: "Azure Dragon's Cloud-Shatter",
    pursuerType: 'DRUM_DRAGON',
    pursuerName: 'Flaming Drum Dragon',
    palette: {
      skyTop: '#1e1033',
      skyBottom: '#6b21a8',
      fogColor: '#431963',
      oceanColor: '#311042',
      oceanDeep: '#12071b',
      deckPrimary: '#7f1d1d',
      deckSecondary: '#581c87',
      sideWall: '#1f122d',
      railColor: '#f59e0b',
      accent: '#ef4444',
      keyLight: '#fde68a',
      hemiSky: '#d8b4fe',
      hemiGround: '#450a0a',
      pursuerColor: '#991b1b',
      pursuerEmissive: '#fb923c',
      deckStyle: 'lacquer',
    },
    wfcWeights: { SOLID_DECK: 0.48, LAVA: 0.14, GAP: 0.12, CRUMBLE: 0.08, BOOST_PAD: 0.1, SEA_PRISM: 0.08 },
    obstaclePool: ['SPINNING_BLADE', 'LIGHTNING_AOE', 'MAGMA_FIST_AOE', 'BIRDCAGE_CURTAIN'],
    fogDensity: 0.0082,
    shipTier: 4,
  },
  {
    sagaId: 10,
    name: 'Egghead, Elbaf & Laugh Tale',
    shortName: 'Laugh Tale',
    levelRange: [901, 1000],
    acts: ['Future Lab Island', "Giant's Bridge", 'Lodestar Tempest', 'Road to Laugh Tale'],
    capstoneBoss: 'World-Shaker Finale: Dawn of the World',
    pursuerType: 'MOTHER_FLAME',
    pursuerName: 'Mother Flame Beam',
    palette: {
      skyTop: '#0f172a',
      skyBottom: '#fbbf24',
      fogColor: '#69729e',
      oceanColor: '#0284c7',
      oceanDeep: '#0f172a',
      deckPrimary: '#e2e8f0',
      deckSecondary: '#cbd5e1',
      sideWall: '#1e293b',
      railColor: '#38bdf8',
      accent: '#facc15',
      keyLight: '#fff7d6',
      hemiSky: '#7dd3fc',
      hemiGround: '#78350f',
      pursuerColor: '#f59e0b',
      pursuerEmissive: '#fef08a',
      deckStyle: 'holo',
    },
    wfcWeights: { SOLID_DECK: 0.48, BOOST_PAD: 0.14, GAP: 0.12, ICE: 0.08, LAVA: 0.1, SEA_PRISM: 0.08 },
    obstaclePool: ['LASER_SWEEP', 'SPINNING_BLADE', 'LIGHTNING_AOE', 'BIRDCAGE_CURTAIN', 'MAGMA_FIST_AOE'],
    fogDensity: 0.0056,
    shipTier: 4,
  },
];

export const GEAR_DEFS: GearDef[] = [
  {
    tier: 1,
    name: 'Base Rookie',
    unlockLevel: 1,
    speedGainMult: 1,
    berryMult: 1,
    extraJumps: 0,
    color: '#ef4444',
    badge: 'R1',
    perk: 'Standard run & Sky-Walk',
  },
  {
    tier: 2,
    name: 'Gear 2 (Second)',
    unlockLevel: 50,
    speedGainMult: 1.5,
    berryMult: 1.25,
    extraJumps: 0,
    color: '#f472b6',
    badge: 'G2',
    perk: '+50% Speed Gain & steam jets',
  },
  {
    tier: 3,
    name: 'Gear 3 (Giant Stride)',
    unlockLevel: 150,
    speedGainMult: 2.0,
    berryMult: 1.6,
    extraJumps: 0,
    color: '#f59e0b',
    badge: 'G3',
    perk: 'Shockwave landing clears nearby rocks',
  },
  {
    tier: 4,
    name: 'Gear 4 (Bound-Bounce)',
    unlockLevel: 350,
    speedGainMult: 3.0,
    berryMult: 2.2,
    extraJumps: 1,
    color: '#a855f7',
    badge: 'G4',
    perk: '+1 Jump & elastic hazard bounce',
  },
  {
    tier: 5,
    name: 'Gear 5 (Sun God)',
    unlockLevel: 650,
    speedGainMult: 5.0,
    berryMult: 3.5,
    extraJumps: 2,
    color: '#f8fafc',
    badge: 'G5',
    perk: '+2 Jumps, bounce aura & 5× Speed',
  },
];

export const CREWMATE_DEFS: CrewmateDef[] = [
  { id: 'koby', name: 'Cabin Boy', role: 'Chore Runner', rarity: 'Common', speedMult: 1.2, berryMult: 1.1, color: '#60a5fa', accent: '#f8fafc', passiveDesc: 'Sweeps stray Berries nearby', passiveKey: 'magnet' },
  { id: 'chopper', name: 'Reindeer Doctor', role: 'Medic', rarity: 'Rare', speedMult: 1.5, berryMult: 1.2, color: '#f472b6', accent: '#38bdf8', passiveDesc: '+1 Free Hit Shield per run', passiveKey: 'shield' },
  { id: 'usopp', name: 'Brave Sniper', role: 'Sharpshooter', rarity: 'Rare', speedMult: 1.8, berryMult: 1.3, color: '#a3e635', accent: '#92400e', passiveDesc: 'Shatters upcoming boulders every 6s', passiveKey: 'sniper' },
  { id: 'zoro', name: 'Three-Sword Master', role: 'Swordsman', rarity: 'Epic', speedMult: 2.5, berryMult: 1.5, color: '#22c55e', accent: '#1e293b', passiveDesc: 'Slices gates & blades every 7s', passiveKey: 'slicer' },
  { id: 'nami', name: 'Cat Burglar', role: 'Navigator', rarity: 'Epic', speedMult: 2.0, berryMult: 3.0, color: '#fb923c', accent: '#38bdf8', passiveDesc: '3× Berry gain & wide magnet', passiveKey: 'navigator' },
  { id: 'sanji', name: 'Black-Leg Chef', role: 'Cook', rarity: 'Epic', speedMult: 2.8, berryMult: 1.8, color: '#facc15', accent: '#111827', passiveDesc: '+1 Extra Sky-Walk jump charge', passiveKey: 'skywalk' },
  { id: 'franky', name: 'Cyborg Shipwright', role: 'Shipwright', rarity: 'Legendary', speedMult: 4.0, berryMult: 2.2, color: '#06b6d4', accent: '#ef4444', passiveDesc: 'Auto Coup de Burst dash every 14s', passiveKey: 'boost' },
  { id: 'brook', name: 'Soul Musician', role: 'Musician', rarity: 'Legendary', speedMult: 4.2, berryMult: 2.4, color: '#e2e8f0', accent: '#7c3aed', passiveDesc: 'Slows ice drift & buffs jumps', passiveKey: 'freeze' },
  { id: 'jinbe', name: 'First Son of Sea', role: 'Helmsman', rarity: 'Legendary', speedMult: 3.6, berryMult: 5.0, color: '#0ea5e9', accent: '#f59e0b', passiveDesc: 'Nullifies quicksand slowdowns', passiveKey: 'swimmer' },
  { id: 'ace', name: 'Fire Fist Ally', role: 'Commander', rarity: 'Mythic', speedMult: 6.5, berryMult: 3.5, color: '#f97316', accent: '#facc15', passiveDesc: 'Burns incoming AOE blasts every 9s', passiveKey: 'burn' },
  { id: 'nika', name: 'Sun God Spirit', role: 'Liberator', rarity: 'Mythic', speedMult: 10.0, berryMult: 6.0, color: '#ffffff', accent: '#fde047', passiveDesc: 'Triggers Liberation Fever shields', passiveKey: 'liberation' },
];

export function getSagaConfig(levelId: number): SagaConfig {
  const clamped = Math.max(1, Math.min(1000, Math.floor(levelId)));
  const idx = Math.min(9, Math.floor((clamped - 1) / 100));
  return SAGA_CONFIGS[idx];
}

export function getActInfo(levelId: number): { actIndex: number; actName: string } {
  const saga = getSagaConfig(levelId);
  const inSaga = ((Math.max(1, Math.min(1000, levelId)) - 1) % 100);
  const actIndex = Math.min(3, Math.floor(inSaga / 25));
  return { actIndex, actName: saga.acts[actIndex] };
}

export function calcMilestoneMult(levelId: number): number {
  if (levelId % 100 === 0) return 1.5;
  if (levelId % 25 === 0) return 1.25;
  return 1.0;
}

/** Blueprint §8.1 Course length scaled for punchy, exciting browser runs */
export function calcCourseLengthMeters(levelId: number): number {
  const L = Math.max(1, Math.min(1000, levelId));
  // Scaled to ~400m (Lv.1, ~18s) -> ~2100m (Lv.1000 finale) so every run feels brisk & intense
  const base = 360 + 1.35 * L + 68 * Math.log(1 + L);
  return Math.round(base * calcMilestoneMult(L));
}

/** Blueprint §8.2 Logarithmic Velocity Soft-Cap mapped into 3D world units/sec */
export function speedStatToWorldVelocity(speedStat: number): number {
  const v = 13.5 + 8.6 * Math.log10(1 + Math.max(0, speedStat) / 10);
  return Math.min(46, v);
}

/** Expected minimum forward speed for fair PCG verification at Level L */
export function calcExpectedSpeedStat(levelId: number): number {
  return Math.round(12 + levelId * 1.65 + Math.pow(levelId, 1.32) * 0.4);
}

/** Lowest run speed for level L. The game never runs slower, so every verified level stays fair. */
export function calcMinSpeed(levelId: number): number {
  return speedStatToWorldVelocity(calcExpectedSpeedStat(levelId));
}

/**
 * Overall design pressure 0..1 that drives the generator (obstacle beat rate, hazard mix, gap size).
 * Smoothly rises with level, with extra squeeze on act bosses and saga finales.
 */
export function calcPressure(levelId: number): number {
  const L = Math.max(1, Math.min(1000, levelId));
  const base = 0.04 + 0.92 * Math.pow((L - 1) / 999, 0.8);
  const milestone = L % 100 === 0 ? 0.06 : L % 25 === 0 ? 0.035 : 0;
  return base + milestone;
}

/** Blueprint §8.4 pursuer wave speed: just below the level's expected speed. */
export function calcWaveVelocity(levelId: number): number {
  return calcMinSpeed(levelId) * 0.84;
}

/** Blueprint §6 "First Appears" column: the level at which each mechanic enters the game. */
export const FIRST_APPEARS = {
  LOW_BARRIER: 1,
  BARRICADE: 2,
  HIGH_BEAM: 3,
  ROLLING_BOULDER: 5,
  GAP: 15,
  SWINGING_GATE: 20,
  QUICKSAND: 105,
  ICE: 155,
  CRUMBLE: 210,
  LIGHTNING_AOE: 230,
  CANNONBALL_AOE: 350,
  LASER_SWEEP: 475,
  SEA_PRISM: 505,
  LAVA: 551,
  MAGMA_FIST_AOE: 560,
  BIRDCAGE_CURTAIN: 726,
  TIDAL_SLASH: 760,
  SPINNING_BLADE: 820,
} as const;

/** Telegraph duration with Observation Haki bonus */
export function calcTelegraphDuration(levelId: number, obsHaki: number): number {
  return Math.max(0.55, 1.25 - 0.55 * (Math.min(1000, levelId) / 1000)) + 0.08 * obsHaki;
}

export function getCrewMultipliers(equippedIds: string[]): { speedMult: number; berryMult: number; passives: Set<string> } {
  let speedMult = 1;
  let berryMult = 1;
  const passives = new Set<string>();
  for (const id of equippedIds) {
    const def = CREWMATE_DEFS.find((c) => c.id === id);
    if (def) {
      speedMult += (def.speedMult - 1) * 0.65;
      berryMult += (def.berryMult - 1) * 0.65;
      passives.add(def.passiveKey);
    }
  }
  return { speedMult, berryMult, passives };
}

export function calcRebirthReq(rebirths: number): number {
  return Math.floor(150 * Math.pow(2.35, rebirths));
}

export function calcRebirthMult(rebirths: number): number {
  return 1 + rebirths * 1.25;
}

export function calcUpgradeCost(baseCost: number, ratio: number, level: number): number {
  return Math.floor(baseCost * Math.pow(ratio, level));
}

export function calcBerryClearReward(levelId: number, crewBerryMult: number, rebirths: number, gearTier: number): number {
  const gear = GEAR_DEFS[Math.max(0, Math.min(GEAR_DEFS.length - 1, gearTier - 1))];
  return Math.floor(
    110 * Math.pow(1.0085, levelId) * calcMilestoneMult(levelId) * crewBerryMult * calcRebirthMult(rebirths) * gear.berryMult
  );
}

export function getMaxCrewSlots(rebirths: number): number {
  return Math.min(5, 3 + Math.floor(rebirths / 2));
}

export const SAVE_KEY = 'grandline_speed_escape_save_v1';

export function createDefaultSave(): PlayerSave {
  return {
    highestLevel: 1,
    selectedLevel: 1,
    berries: 150,
    bounty: 30_000,
    speedStat: 18,
    speedUpgradeLevel: 0,
    jumpUpgradeLevel: 0,
    hakiObservation: 0,
    hakiArmament: 0,
    hakiConqueror: 0,
    gearTier: 1,
    rebirths: 0,
    poneglyphShards: 0,
    unlockedCrew: ['koby'],
    equippedCrew: ['koby'],
    levelStars: {},
    endlessBestMeters: 0,
    dailyBestDate: '',
    dailyBestTime: 0,
    muted: false,
    totalRuns: 0,
    totalBerriesEarned: 0,
    cameraView: 'chase',
    quality: 'auto',
  };
}

export function loadSave(): PlayerSave {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<PlayerSave>;
    return { ...createDefaultSave(), ...parsed };
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: PlayerSave): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch {
    // ignore storage quota errors
  }
}

export function getDailySeedLevel(): { dateStr: string; levelId: number; seedSalt: number } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth() + 1;
  const d = now.getDate();
  const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const seedSalt = y * 10000 + m * 100 + d;
  const levelId = 100 + ((seedSalt * 37) % 850);
  return { dateStr, levelId, seedSalt };
}

// Campaign world data. Faction names, leaders, town names, colors and places all live here.
// Change the names freely; the map, labels, flags and panels read from this file.
// Map layout: x grows east and z grows south. The realm is wide: settlements sit between
// x -390..770 and z -575..320. The Sultanate of Sahra holds the far north-east desert.

export const FACTIONS = {
  grey: {
    name: 'Kingdom of the Grey',
    short: 'The Grey', // HUD nickname
    leader: 'Owen Grayson',
    color: '#b62d2a', // red
    deep: '#1c1a1e', // black
    trait: 'Strong steel',
    good: 'wool', // trade good taken from its villages and war parties
    flag: 'Red field with a black raven',
    emblem: 'raven',
  },
  atland: {
    name: 'Atland Kingdom',
    short: 'Atland', // HUD nickname
    leader: 'Poseidus Krakus',
    color: '#6fb7e3', // light blue
    deep: '#1f3f7a', // navy
    trait: 'Archery',
    good: 'fish',
    // Future update: boat building and speed.
    flag: 'Light blue and white field with a navy kraken',
    emblem: 'kraken',
  },
  azarath: {
    name: 'Kingdom of Azarath',
    short: 'Azarath', // HUD nickname
    leader: 'Trigosi Satini',
    color: '#df7a24', // orange
    deep: '#8d271b', // red
    trait: 'Heavy weaponry',
    good: 'ore',
    flag: 'Orange field with a red volcano',
    emblem: 'volcano',
  },
  sahra: {
    name: 'Sultanate of Sahra',
    short: 'Sahra', // HUD nickname
    leader: 'Sultan Tariq Nadir',
    color: '#8e5bb5', // purple
    deep: '#3f2a5c', // deep plum
    trait: 'Swift riders',
    good: 'spice',
    flag: 'Purple field with a gold sun',
    emblem: 'sun',
  },
  // Forest kingdom on an island across the eastern sea. Reach it by boat.
  sylvanor: {
    name: 'Kingdom of Sylvanor',
    short: 'Sylvanor', // HUD nickname
    leader: 'King Edric Thorne',
    color: '#3f8f55', // forest green
    deep: '#173d26', // dark pine
    trait: 'Forest archers',
    good: 'timber',
    flag: 'Green field with a gold oak tree',
    emblem: 'tree',
  },
  // Snowy kingdom south of the Grey and Atland.
  normark: {
    name: 'Kingdom of Normark',
    short: 'Normark', // HUD nickname
    leader: 'King Harald Norr',
    color: '#3d7f9e', // cold steel blue
    deep: '#0f2f42', // deep ice
    trait: 'Hardy warriors',
    good: 'furs',
    flag: 'Ice-blue field with a white snowflake',
    emblem: 'snowflake',
  },
  // Outlaws: bands of deserters and bandits who serve no king and fly no banner.
  // They are not a kingdom in the Diplomacy panel and never make war or peace.
  outlaw: {
    name: 'Outlaws',
    short: 'Outlaws',
    leader: 'No king',
    color: '#a07b4f', // brown
    deep: '#33261b',
    trait: 'None',
    good: 'wool',
    flag: 'A ragged brown banner with no crest',
    emblem: 'none',
  },
};

export const PLAYER_FACTION = 'grey';

export const PARTY = {
  name: 'The Grey',
  leader: 'Owen Grayson',
  startTown: 'grey-city',
  speed: 10, // map units per second
  maxTroops: 200, // big armies: up to 200 soldiers ride with you
  troopsPerFood: 5, // each day the troops eat 1 food per 5 soldiers (at least 1)
};

// Troops you can recruit in your own towns. Cost is in gold. Recruits are raw men and
// women: train them at a training field and pick one of the three branches.
export const TROOPS = {
  foot: { name: 'Footman', plural: 'Footmen', cost: 20, desc: 'Spearmen and axemen who hold the line.' },
  archer: { name: 'Archer', plural: 'Archers', cost: 30, desc: 'Bowmen who soften the foe before the clash. They carry a dagger for close fights.' },
  rider: { name: 'Rider', plural: 'Riders', cost: 45, desc: 'Mounted warriors who break the enemy line.' },
};
export const RECRUIT = { name: 'Recruit', plural: 'Recruits', cost: 12, desc: 'Raw recruits. Train them at a training field and choose a branch.' };
// Ranks in each branch. Every soldier starts as a recruit, then branches into infantry,
// archery or cavalry, and can be trained up through four ranks.
export const TROOP_BRANCHES = {
  foot: {
    name: 'Infantry', trainCost: 10,
    ranks: [
      { name: 'Footman', plural: 'Footmen' },
      { name: 'Veteran Footman', plural: 'Veteran Footmen' },
      { name: 'Man-at-Arms', plural: 'Men-at-Arms' },
      { name: 'Grey Guard', plural: 'Grey Guard' },
    ],
  },
  archer: {
    name: 'Archers', trainCost: 16,
    ranks: [
      { name: 'Archer', plural: 'Archers' },
      { name: 'Veteran Archer', plural: 'Veteran Archers' },
      { name: 'Marksman', plural: 'Marksmen' },
      { name: 'Master Bowman', plural: 'Master Bowmen' },
    ],
  },
  rider: {
    name: 'Cavalry', trainCost: 24,
    ranks: [
      { name: 'Rider', plural: 'Riders' },
      { name: 'Veteran Rider', plural: 'Veteran Riders' },
      { name: 'Lancer', plural: 'Lancers' },
      { name: 'Knight', plural: 'Knights' },
    ],
  },
};
export const TRAINING_RULES = {
  promoteCosts: [25, 55, 100], // gold to promote to rank 2, 3 and 4
  rankDamageBonus: 0.07, // +7% soldier damage for each rank above the first
};

// Items. Weapons have four kinds of look: swords are balanced, axes and mauls hit harder
// and knock foes back but swing slower, and spears reach farther. A bow shoots arrows from
// afar instead: bonus = arrow damage share, swing = draw speed, range = shooting distance in
// metres. Armor adds health and heavier armor slows your horse a little.
// weapon: skill = the weapon skill it uses (onehand, twohand, polearm or archery),
// bonus = damage share (0.3 = +30%), swing = swing speed, reach = extra reach in metres,
// knock = knockback share. armor: bonus = health points, speed = horse speed share.
// Goods have no bonus; sell them in your own towns for gold.
export const ITEMS = {
  iron_sword: { name: 'Iron Sword', type: 'weapon', skill: 'onehand', look: 'sword', value: 30, bonus: 0, swing: 1.0, reach: 0, knock: 1.0, desc: 'A plain rider’s sword. Balanced damage, speed and reach. One-handed.' },
  iron_axe: { name: 'Iron Axe', type: 'weapon', skill: 'onehand', look: 'axe', value: 30, bonus: 0.35, swing: 0.85, reach: 0.05, knock: 1.4, desc: 'Axe. +35% damage and heavy knockback, but swings 15% slower. One-handed.' },
  iron_spear: { name: 'Iron Spear', type: 'weapon', skill: 'polearm', look: 'spear', value: 30, bonus: 0.15, swing: 0.92, reach: 0.95, knock: 0.8, desc: 'Spear. +15% damage and 0.95 m more reach, so you strike before a sword can touch you. Polearm.' },
  war_hammer: { name: 'War Hammer', type: 'weapon', skill: 'twohand', look: 'hammer', value: 35, bonus: 0.5, swing: 0.72, reach: 0.05, knock: 1.9, desc: 'Warhammer. +50% damage and huge knockback, but swings 28% slower. Two-handed.' },
  hunting_bow: { name: 'Hunting Bow', type: 'weapon', skill: 'archery', look: 'bow', bow: true, value: 30, bonus: 0.2, swing: 1.0, range: 38, knock: 1.0, desc: 'Bow. Shoot arrows at foes from afar. Click a foe or press J to shoot; draws slower than a sword swings.' },
  leather_jerkin: { name: 'Leather Jerkin', type: 'armor', value: 25, bonus: 10, speed: 1.0, desc: '+10 health. Light leather that does not slow your horse.' },
  // Kingdom of the Grey: strong steel.
  grey_steel: { name: 'Grey Steel Blade', type: 'weapon', skill: 'onehand', look: 'sword', value: 180, bonus: 0.3, swing: 1.0, reach: 0.1, knock: 1.05, desc: 'Sword. +30% damage and 0.1 m more reach. Forged in Grey City. One-handed.' },
  grey_war_axe: { name: 'Grey War Axe', type: 'weapon', skill: 'onehand', look: 'axe', value: 230, bonus: 0.5, swing: 0.8, reach: 0.15, knock: 1.6, desc: 'Axe. +50% damage and heavy knockback, but swings 20% slower. One-handed.' },
  grey_spear: { name: 'Grey Longspear', type: 'weapon', skill: 'polearm', look: 'spear', value: 170, bonus: 0.3, swing: 0.9, reach: 1.2, knock: 0.85, desc: 'Spear. +30% damage and 1.2 m more reach. A long ash shaft with a steel head, forged in Grey City. Polearm.' },
  grey_hauberk: { name: 'Grey Hauberk', type: 'armor', value: 170, bonus: 28, speed: 0.98, desc: '+28 health. Chain mail that hardly slows your horse.' },
  grey_plate: { name: 'Grey Plate', type: 'armor', value: 280, bonus: 45, speed: 0.93, desc: '+45 health. Strong steel plate. Your horse is 7% slower.' },
  // Atland Kingdom: archery and light gear.
  kraken_sabre: { name: 'Kraken Sabre', type: 'weapon', skill: 'onehand', look: 'sword', value: 200, bonus: 0.25, swing: 1.2, reach: 0.05, knock: 0.9, desc: 'Sabre. +25% damage and swings 20% faster. A curved blade from Atland. One-handed.' },
  tide_spear: { name: 'Tide Spear', type: 'weapon', skill: 'polearm', look: 'spear', value: 210, bonus: 0.35, swing: 0.9, reach: 0.8, knock: 1.0, desc: 'Spear. +35% damage and 0.8 m more reach, but swings 10% slower. Polearm.' },
  kraken_scale: { name: 'Kraken Scale', type: 'armor', value: 150, bonus: 22, speed: 1.0, desc: '+22 health. Light scales that do not slow your horse.' },
  tidal_mail: { name: 'Tidal Mail', type: 'armor', value: 250, bonus: 35, speed: 0.98, desc: '+35 health. Light mail worn by Atland riders.' },
  // Kingdom of Azarath: heavy weaponry.
  volcano_maul: { name: 'Volcano Maul', type: 'weapon', skill: 'twohand', look: 'hammer', value: 280, bonus: 0.6, swing: 0.72, reach: 0.2, knock: 2.0, desc: 'Maul. +60% damage and huge knockback, but swings 28% slower. Two-handed.' },
  ash_halberd: { name: 'Ash Halberd', type: 'weapon', skill: 'twohand', look: 'sword', value: 220, bonus: 0.4, swing: 0.88, reach: 0.5, knock: 1.2, desc: 'Halberd. +40% damage and 0.5 m more reach, but swings 12% slower. Two-handed.' },
  cinder_mail: { name: 'Cinder Mail', type: 'armor', value: 230, bonus: 36, speed: 0.97, desc: '+36 health. Dark mail from the mountain forges.' },
  ember_plate: { name: 'Ember Plate', type: 'armor', value: 360, bonus: 55, speed: 0.9, desc: '+55 health. Thick plate from Azarath. Your horse is 10% slower.' },
  // Sultanate of Sahra: swift riders and desert steel.
  scimitar: { name: 'Scimitar', type: 'weapon', skill: 'onehand', look: 'sword', value: 210, bonus: 0.3, swing: 1.15, reach: 0.05, knock: 0.95, desc: 'Sword. +30% damage and swings 15% faster. A curved blade from the desert. One-handed.' },
  sand_lance: { name: 'Sand Lance', type: 'weapon', skill: 'polearm', look: 'spear', value: 220, bonus: 0.35, swing: 0.9, reach: 1.0, knock: 0.9, desc: 'Spear. +35% damage and 1.0 m more reach. A long rider’s lance from Sahra. Polearm.' },
  dune_mail: { name: 'Dune Mail', type: 'armor', value: 200, bonus: 30, speed: 0.98, desc: '+30 health. Light mail under desert cloth.' },
  sun_plate: { name: 'Sun Plate', type: 'armor', value: 320, bonus: 48, speed: 0.92, desc: '+48 health. Gilded plate from Qasr Sahra. Your horse is 8% slower.' },
  // Kingdom of Sylvanor: yew bows and greenwood gear.
  yew_longbow: { name: 'Yew Longbow', type: 'weapon', skill: 'archery', look: 'bow', bow: true, value: 240, bonus: 0.35, swing: 0.95, range: 46, knock: 1.0, desc: 'Bow. +35% arrow damage and 46 m range. Cut from a yew grown on the forest isle. Draws slower than a short bow.' },
  oakheart_axe: { name: 'Oakheart Axe', type: 'weapon', skill: 'onehand', look: 'axe', value: 210, bonus: 0.42, swing: 0.88, reach: 0.1, knock: 1.45, desc: 'Axe. +42% damage and strong knockback, but swings 12% slower. One-handed.' },
  greenwood_mail: { name: 'Greenwood Mail', type: 'armor', value: 210, bonus: 30, speed: 0.99, desc: '+30 health. Leaf-shaped scales over green cloth.' },
  // Kingdom of Normark: frost axes and thick furs.
  frost_axe: { name: 'Frost Axe', type: 'weapon', skill: 'onehand', look: 'axe', value: 230, bonus: 0.48, swing: 0.82, reach: 0.12, knock: 1.6, desc: 'Axe. +48% damage and heavy knockback, but swings 18% slower. One-handed.' },
  ice_spear: { name: 'Ice Spear', type: 'weapon', skill: 'polearm', look: 'spear', value: 215, bonus: 0.34, swing: 0.9, reach: 1.0, knock: 0.9, desc: 'Spear. +34% damage and 1.0 m more reach. A long spear from the snow country. Polearm.' },
  bear_pelt: { name: 'Bear Pelt Armor', type: 'armor', value: 220, bonus: 34, speed: 1.0, desc: '+34 health. Thick furs that do not slow your horse.' },
  fish: { name: 'Salted Fish', type: 'good', value: 26, desc: 'Atland’s trade good. Sell it in one of your towns.' },
  ore: { name: 'Iron Ore', type: 'good', value: 34, desc: 'Azarath ore for the forges. Sell it in one of your towns.' },
  wool: { name: 'Wool Bales', type: 'good', value: 22, desc: 'Grey wool, soft and warm. Sell it in one of your towns.' },
  spice: { name: 'Desert Spice', type: 'good', value: 38, desc: 'Sahra’s trade good. Sell it in one of your towns.' },
  timber: { name: 'Timber', type: 'good', value: 28, desc: 'Sylvanor timber from the forest isle. Sell it in one of your towns.' },
  furs: { name: 'Furs', type: 'good', value: 36, desc: 'Normark furs, warm and thick. Sell them in one of your towns.' },
  relic: { name: 'Golden Icon', type: 'good', value: 140, desc: 'A prize from a captured capital. Sell it in one of your towns.' },
};

// Food you buy for your party. Each unit feeds the party like one point of food and lasts
// `keeps` days before it spoils. Cheap food spoils fast; costly food keeps for a long ride.
// A new purchase of a kind starts its spoilage clock again.
export const FOODS = {
  bread: { name: 'Bread', value: 4, keeps: 5, desc: 'Fresh loaves. Cheap, but they go stale in 5 days.' },
  cheese: { name: 'Cheese', value: 6, keeps: 10, desc: 'Farm cheese. Keeps 10 days.' },
  dried_fish: { name: 'Dried Fish', value: 8, keeps: 20, desc: 'Dried fish from the coast. Keeps 20 days.' },
  salted_meat: { name: 'Salted Meat', value: 10, keeps: 35, desc: 'Salted meat in a barrel. Keeps 35 days.' },
  grain: { name: 'Grain', value: 12, keeps: 60, desc: 'Dry grain in sacks. Keeps 60 days.' },
};
export const FOOD_RULES = {
  buyAmount: 5, // units bought at once in a market
  startStock: { bread: 12, cheese: 10, dried_fish: 8 }, // what your party carries at the start
  lootKind: 'salted_meat', // food taken from battles and raids is salted meat
};

// Weapons the player can pick when a new campaign starts.
export const START_WEAPON_CHOICES = ['iron_sword', 'iron_axe', 'iron_spear', 'war_hammer', 'hunting_bow'];

// What your party starts with.
export const START = {
  gold: 260,
  food: 30,
  troops: { foot: 10, archer: 6, rider: 6 },
  weapon: 'iron_sword',
  armor: 'leather_jerkin',
  inventory: [],
};

// Faction battle traits. meleeMul scales soldier melee damage; rangedMul scales arrow damage;
// rangeMul scales bow range; riderMul scales mounted damage on top of meleeMul (Grey riders
// and the player). The player's own weapon and armor come from ITEMS.
export const FACTION_TRAITS = {
  grey: { meleeMul: 1.1, riderMul: 1.3, rangedMul: 1.0, rangeMul: 1.0, desc: 'Grey soldiers hit 10% harder in melee. Grey riders and you hit 30% harder on top of that.' },
  atland: { meleeMul: 1.0, rangedMul: 1.25, rangeMul: 1.15, desc: 'Atland archers shoot 25% harder and 15% farther.' },
  azarath: { meleeMul: 1.2, rangedMul: 1.0, rangeMul: 1.0, desc: 'Azarath soldiers hit 20% harder in melee.' },
  sahra: { meleeMul: 1.05, riderMul: 1.4, rangedMul: 1.0, rangeMul: 1.0, desc: 'Sahra riders hit 40% harder from the saddle.' },
  sylvanor: { meleeMul: 1.0, rangedMul: 1.25, rangeMul: 1.15, desc: 'Sylvanor archers shoot 25% harder and 15% farther.' },
  normark: { meleeMul: 1.15, rangedMul: 1.0, rangeMul: 1.0, desc: 'Normark soldiers hit 15% harder in melee.' },
};

// Enemy warbands that ride the map. Every warband has a captain who leads it in battle:
// when the captain falls, that warband loses heart and starts to run.
// Lords march to take back their own capital or Grey City; captains and raiders burn Grey
// villages. ox and oz are where the warband musters, measured from its capital's centre.
export const ENEMY_PARTIES = [
  { id: 'poseidus', name: 'Poseidus Krakus', faction: 'atland', role: 'lord', captain: 'Poseidus Krakus', captainHp: 170, speed: 3.5, ox: 10.4, oz: 2.1, troops: { foot: 14, archer: 16, rider: 8 } },
  { id: 'nikos', name: 'Captain Nikos', faction: 'atland', role: 'captain', captain: 'Captain Nikos', captainHp: 140, speed: 3.8, ox: 17.3, oz: 12.0, troops: { foot: 10, archer: 14, rider: 4 } },
  { id: 'thaleia', name: 'Captain Thaleia', faction: 'atland', role: 'captain', captain: 'Captain Thaleia', captainHp: 140, speed: 3.9, ox: 2.3, oz: 15.8, troops: { foot: 8, archer: 12, rider: 6 } },
  { id: 'atland-raiders', name: 'Atland Raiders', faction: 'atland', role: 'raider', captain: 'Captain Brannoc', charId: 'brannoc', captainHp: 110, speed: 4.4, ox: 16.5, oz: -5.3, troops: { foot: 8, archer: 8, rider: 2 } },
  { id: 'trigosi', name: 'Trigosi Satini', faction: 'azarath', role: 'lord', captain: 'Trigosi Satini', captainHp: 170, speed: 3.2, ox: 10.4, oz: 2.1, troops: { foot: 22, archer: 6, rider: 10 } },
  { id: 'vasko', name: 'Captain Vasko', faction: 'azarath', role: 'captain', captain: 'Captain Vasko', captainHp: 140, speed: 3.6, ox: 17.3, oz: 12.0, troops: { foot: 18, archer: 4, rider: 6 } },
  { id: 'drago', name: 'Captain Drago', faction: 'azarath', role: 'captain', captain: 'Captain Drago', captainHp: 140, speed: 3.7, ox: 2.3, oz: 15.8, troops: { foot: 16, archer: 4, rider: 6 } },
  { id: 'azarath-raiders', name: 'Azarath Raiders', faction: 'azarath', role: 'raider', captain: 'Captain Ulric', charId: 'ulric', captainHp: 110, speed: 4.1, ox: 16.5, oz: -5.3, troops: { foot: 10, archer: 3, rider: 3 } },
  { id: 'tariq', name: 'Sultan Tariq Nadir', faction: 'sahra', role: 'lord', captain: 'Sultan Tariq Nadir', captainHp: 170, speed: 3.6, ox: 10.4, oz: 2.1, troops: { foot: 14, archer: 8, rider: 18 } },
  { id: 'rashid', name: 'Captain Rashid', faction: 'sahra', role: 'captain', captain: 'Captain Rashid', captainHp: 140, speed: 4.0, ox: 17.3, oz: 12.0, troops: { foot: 10, archer: 6, rider: 14 } },
  { id: 'jamil', name: 'Captain Jamil', faction: 'sahra', role: 'captain', captain: 'Captain Jamil', captainHp: 140, speed: 4.1, ox: 2.3, oz: 15.8, troops: { foot: 12, archer: 6, rider: 10 } },
  { id: 'sahra-raiders', name: 'Sahra Raiders', faction: 'sahra', role: 'raider', captain: 'Captain Hakim', charId: 'hakim', captainHp: 110, speed: 4.6, ox: 16.5, oz: -5.3, troops: { foot: 6, archer: 4, rider: 8 } },
  { id: 'edric', name: 'King Edric Thorne', faction: 'sylvanor', role: 'lord', captain: 'King Edric Thorne', captainHp: 170, speed: 3.6, ox: 10.4, oz: 2.1, troops: { foot: 12, archer: 18, rider: 8 } },
  { id: 'roderick', name: 'Captain Roderick', faction: 'sylvanor', role: 'captain', captain: 'Captain Roderick', captainHp: 140, speed: 3.9, ox: 17.3, oz: 12.0, troops: { foot: 8, archer: 14, rider: 4 } },
  { id: 'elowen', name: 'Captain Elowen', faction: 'sylvanor', role: 'captain', captain: 'Captain Elowen', captainHp: 140, speed: 4.0, ox: 2.3, oz: 15.8, troops: { foot: 8, archer: 12, rider: 6 } },
  { id: 'sylvanor-raiders', name: 'Sylvanor Raiders', faction: 'sylvanor', role: 'raider', captain: 'Captain Bracken', charId: 'bracken', captainHp: 110, speed: 4.4, ox: 16.5, oz: -5.3, troops: { foot: 6, archer: 10, rider: 2 } },
  { id: 'harald', name: 'King Harald Norr', faction: 'normark', role: 'lord', captain: 'King Harald Norr', captainHp: 170, speed: 3.4, ox: 10.4, oz: 2.1, troops: { foot: 22, archer: 6, rider: 12 } },
  { id: 'soren', name: 'Captain Soren', faction: 'normark', role: 'captain', captain: 'Captain Soren', captainHp: 140, speed: 3.8, ox: 17.3, oz: 12.0, troops: { foot: 16, archer: 4, rider: 6 } },
  { id: 'ingrid', name: 'Captain Ingrid', faction: 'normark', role: 'captain', captain: 'Captain Ingrid', captainHp: 140, speed: 3.9, ox: 2.3, oz: 15.8, troops: { foot: 14, archer: 6, rider: 6 } },
  { id: 'normark-raiders', name: 'Normark Raiders', faction: 'normark', role: 'raider', captain: 'Captain Vidar', charId: 'vidar', captainHp: 110, speed: 4.3, ox: 16.5, oz: -5.3, troops: { foot: 10, archer: 3, rider: 4 } },
];

// Your own lords. King Owen Grayson's war parties ride out of Grey City to hunt the
// kingdom's enemies. Each has his own host, captain and place on the map.
export const PLAYER_LORDS = [
  { id: 'noah', name: 'Lord Noah Cross', faction: 'grey', role: 'lord', captain: 'Lord Noah Cross', captainHp: 160, speed: 4.0, ox: 12.5, oz: 11.0, troops: { foot: 12, archer: 8, rider: 8 } },
  { id: 'amin', name: 'Lord Amin Luma', faction: 'grey', role: 'lord', captain: 'Lord Amin Luma', captainHp: 160, speed: 4.1, ox: -12.5, oz: 11.0, troops: { foot: 14, archer: 6, rider: 6 } },
];

// The captain who leads the castle garrison of each capital.
export const CAPITAL_CAPTAIN = { grey: 'Captain Aldric', atland: 'Captain Nereus', azarath: 'Captain Kael', sahra: 'Captain Zahir', sylvanor: 'Captain Aldous', normark: 'Captain Haldor' };

// Enemy forces for raids and sieges. Villages field a small militia; towns and capitals a garrison.
export const VILLAGE_MILITIA = {
  grey: { foot: 10, archer: 4, rider: 2 },
  atland: { foot: 7, archer: 8, rider: 2 },
  azarath: { foot: 12, archer: 3, rider: 2 },
  sahra: { foot: 8, archer: 4, rider: 6 },
  sylvanor: { foot: 6, archer: 9, rider: 2 },
  normark: { foot: 11, archer: 3, rider: 4 },
};
export const CAPITAL_GARRISON = {
  atland: { foot: 24, archer: 28, rider: 10 },
  azarath: { foot: 34, archer: 10, rider: 16 },
  grey: { foot: 26, archer: 18, rider: 14 },
  sahra: { foot: 28, archer: 12, rider: 22 },
  sylvanor: { foot: 20, archer: 26, rider: 12 },
  normark: { foot: 30, archer: 10, rider: 18 },
};
// How many defenders of a castle can stand on the walls as archers (at most).
export const WALL_ARCHER_MAX = 12;

// Settlement income and militia. Tax is paid each day to the owner. A town's garrison is
// large and grows every day; a village keeps only a few militia. garrisonMax is the most
// soldiers you may station behind the walls. Free militia growth stops at growMax.
export const SETTLEMENT_RULES = {
  town: { tax: 25, garrison: 14, garrisonMax: 60, growDays: 1, growMax: 20 },
  village: { tax: 8, garrison: 3, garrisonMax: 15, growDays: 3, growMax: 6 },
};
export const RAID_RECOVERY_DAYS = 2; // a raided village pays no tax and cannot be raided again until it recovers
export const ENEMY_SIEGE_DAYS = 4; // days a lord camps outside a town before he storms it
export const ENEMY_RAID_DAYS = 1; // days a warband spends at a village before the raid is done
// Days a rival lord musters at home before he rides to war at the start of a campaign.
export const LORD_MUSTER_DAYS = 6;
// War parties this close to a capital ride to aid its garrison when it is attacked.
export const CAPITAL_AID_RANGE = 140;

// Town contracts. Every town you own posts work for you: break a war party, raid a village,
// or bring goods to the town. Rewards are in gold, and offers run out after a few days.
export const CONTRACT_RULES = {
  maxActive: 3,
  offersPerTown: 3,
  daysMin: 5,
  daysMax: 8,
  bounty: { outlaw: [50, 75], raider: [70, 95], captain: [110, 145], lord: [190, 230] },
  raid: [60, 95],
  deliverGoods: ['fish', 'ore', 'wool', 'spice', 'timber', 'furs'], // goods taken from enemy villages
  deliverMin: 2,
  deliverMax: 3,
  deliverBonusMin: 30,
  deliverBonusMax: 60,
};

// Royal quests of King Owen Grayson. Each one pays gold the first time you do it.
export const ROYAL_QUESTS = [
  { id: 'raid', title: 'First Blood', desc: 'Raid one enemy village.', reward: 80 },
  { id: 'warband', title: 'Break Their Host', desc: 'Defeat one enemy war party in battle.', reward: 140 },
  { id: 'capital', title: 'Take Their Seat', desc: 'Storm one rival capital.', reward: 300 },
  { id: 'peace', title: 'Word of Peace', desc: 'Make peace with one rival kingdom.', reward: 120 },
];

// Results of battle, in the style of Mount & Blade. Fallen soldiers may be only wounded,
// beaten enemies can be taken prisoner, and a defeated rival lord or captain is held in
// your party until you ransom him or lock him in the dungeon of your capital.
export const PRISONER_GOLD = 12; // gold for each captured soldier sold in one of your towns
export const WOUNDED_HEAL_SHARE = 0.34; // share of your wounded who return to the ranks each day
// Gold to ransom a captured rival leader early. Every enemy warband has a leader:
// a lord (king) or a captain.
export const LORD_RANSOM = {
  poseidus: 240, trigosi: 260, tariq: 260, edric: 250, harald: 250,
  nikos: 160, thaleia: 160, vasko: 160, drago: 160, rashid: 160, jamil: 160,
  roderick: 160, elowen: 160, soren: 160, ingrid: 160,
  'atland-raiders': 110, 'azarath-raiders': 110, 'sahra-raiders': 110,
  'sylvanor-raiders': 110, 'normark-raiders': 110,
};

// Outlaw warbands. They serve no king, so you can beat them for loot, experience and
// town bounty gold without starting a war. They rob caravans on the roads and villages
// whose militia they can beat, then ride back to camp with their plunder.
export const OUTLAW_RULES = {
  respawnDays: 3, // days a beaten band needs to gather again
  robSeekRange: 200, // a band rides at the nearest caravan this close
  robReach: 3.4, // this close it robs the caravan
  robGoldMin: 20,
  robGoldMax: 45,
  robGoodsMin: 1,
  robGoodsMax: 2,
  plunderMax: 80, // stolen gold a band may carry; you take it as loot when you beat the band
  raidSeekRange: 680, // a band rides at the nearest village this close, in any kingdom
  raidNeed: 0.9, // this share of the militia's strength means a clean raid (few losses)
  raidMinShare: 0.35, // below this share of the militia's strength the band will not attack
  raidLossShare: 0.12, // share of the band lost in a clean raid
  raidHardLossShare: 0.3, // share of the band lost when the militia is stronger than the band
  raidGoldMin: 12,
  raidGoldMax: 26,
  growPerDay: 2, // new deserters who join an alive band each day, up to its starting size
  minRaidMen: 3, // a band with fewer men stays low and does not raid
};
export const HOST_BONUS_CAP = 220; // a returning lord's host grows to match your party, up to this many

// Diplomacy with the rival kingdoms. Each kingdom is at war, at peace or allied with
// the Grey. All rival kingdoms start at peace with each other. The player can declare war;
// a rival king can also try to break the peace by raiding a Grey village, but only when
// his favour is low. Favour runs from -100 to 100: gifts and won battles raise it, raids
// lower it, and it rises each day of peace.
export const DIP_FACTIONS = ['atland', 'azarath', 'sahra', 'sylvanor', 'normark'];
// Relations between the rival kingdoms themselves. Each pair is at war, at peace or
// allied. A pair at war fights: their war parties hunt each other, skirmish on the map and
// raid each other's villages. Favour between a pair runs from -100 to 100. The kingdoms
// start on good terms and spend the first days trading and making alliances. Old claims
// build up as the days pass, so wars tend to come later. Only one rival war is fought at a
// time: a king already at war will not open a second war.
export const RIVAL_DIPLOMACY_RULES = {
  startRelations: {
    'atland|azarath': -7, 'atland|sahra': 11, 'azarath|sahra': 6,
    'atland|normark': 7, 'atland|sylvanor': 8, 'azarath|normark': -5, 'azarath|sylvanor': -3,
    'normark|sahra': 1, 'normark|sylvanor': 4, 'sahra|sylvanor': 2,
  },
  minRelation: -100,
  maxRelation: 100,
  incidentChance: 0.06, // chance each day of peace on day 1 that a border incident lowers the pair's favour
  tensionPerDay: 0.014, // incident chance added for each day of the campaign as old claims build up
  incidentChanceMax: 0.34, // incidents stop growing at this chance
  incidentLoss: 3, // favour lost between a pair in a border incident
  tradeChance: 0.32, // chance each day of peace that trade raises the pair's favour
  tradeGain: 2, // favour gained between a pair from trade
  warNeed: -14, // a pair whose favour falls to this may go to war
  warMinDays: 3, // days of peace before a king may declare war on a rival; making peace starts a new wait
  warChance: 0.22, // chance each day that a pair at low favour goes to war
  oneWarAtATime: true, // a king already at war with a rival does not open a second war
  warDrift: 2, // favour gained each day of war as both sides tire of it
  peaceWarDays: 4, // days of war before kings will hear of peace
  peaceChance: 0.16, // base chance each day after that of making peace
  peaceChanceStep: 0.05, // extra peace chance for each day of war beyond peaceWarDays
  allianceNeed: 15, // favour needed before two rivals swear an alliance
  allianceMinDays: 3, // days of peace before two rivals may swear an alliance
  allianceChance: 0.18, // chance each day that a pair at high favour swears an alliance
  allyBreakFavour: 2, // an alliance ends if favour falls below this
  allyBreakChance: 0.12, // chance each day that a cold alliance is dissolved
  raidLoss: 6, // favour lost between a pair when one raids the other's village
  skirmishLoss: 2, // favour lost between a pair after a skirmish
};
export const DIPLOMACY_RULES = {
  startRelation: -10,
  minRelation: -100,
  maxRelation: 100,
  giftCost: 50, // gold for a gift
  giftGain: 8, // favour from a gift (one gift per day to each kingdom)
  peaceNeed: 10, // favour needed before a kingdom will hear a peace offer
  peaceTribute: 60, // gold paid for peace
  allianceNeed: 45, // favour needed before a kingdom at peace will swear an alliance
  allianceTribute: 150, // gold paid for an alliance
  allyAnger: 25, // favour lost by the other kingdom when you ally with its old enemy
  peaceDrift: 1, // favour gained each day at peace
  warVictoryGain: 5, // favour gained when you beat their war party or castle defence
  warDefeatLoss: 4, // favour lost when they beat you
  raidLoss: 8, // favour lost when you raid their village
  raidFailLoss: 3, // favour lost when a raid on them fails
  imprisonLoss: 8, // favour lost when you lock their leader in your dungeon
  ransomGain: 6, // favour gained when you ransom their leader
  kingRaidMinDays: 3, // days of peace before a rival king may try a raid
  kingRaidChance: 0.20, // chance each day that a king with low favour sends a raid
  kingRaidMaxFavour: -15, // a king only breaks the peace at this favour or lower; favour starts at -10 and rises in peace
  kingRaidLoss: 25, // favour lost by the Grey when a king breaks the peace
};

// A grand tournament at Grey City. You invite every kingdom: the kings, ladies and castle
// captains of kingdoms at peace with the Grey come to watch and to fight, and your own
// lords and captain attend. Five rounds are fought in the fighting pit for a bigger prize,
// and a feast in the great hall follows. At the feast you can speak with every guest.
export const GRAND_TOURNAMENT = {
  cost: 120, // gold to plan the games and send messengers to every kingdom
  prize: 600, // gold for the champion
  rounds: 5, // 1 and 2 foot melees, 3 mounted, 4 melee, 5 free-for-all
  greetFavour: 2, // favour gained by greeting a guest from a rival kingdom at the feast (once per guest)
};

// The Last Chapter, after the war is won: all five capitals are yours, but a king must
// also rule in peace. Keep the peace in the Grey's lands for peaceDays days (no Grey
// village raided), then hold the coronation games at Grey City. Rival kings come to the
// games and the feast, and the champion is crowned before them all.
export const FINALE_RULES = {
  peaceDays: 30, // days of peace in the Grey's lands
  rounds: GRAND_TOURNAMENT.rounds, // same fighting pit format as a grand tournament
  prize: 1000, // gold for the champion of the coronation games
};

// Weather and time of day. Weather is local to the land where your riders are: rain in the
// green lands and the forest isle, snow in the cold south of Normark and sandstorms in the
// desert of Sahra. Night, dawn, dusk and storms cut how far your riders can spot, and rain,
// snow and sand slow travel. The same weather and light follow you into battle.
export const WEATHER_RULES = {
  clear: { name: 'Clear', sightMul: 1, speedMul: 1, line: 'The sky clears.' },
  rain: { name: 'Rain', sightMul: 0.8, speedMul: 0.88, line: 'Rain sets in over the land.' },
  snow: { name: 'Snow', sightMul: 0.7, speedMul: 0.8, line: 'Snow begins to fall.' },
  sandstorm: { name: 'Sandstorm', sightMul: 0.5, speedMul: 0.72, line: 'A sandstorm rises out of Sahra.' },
};
// The weather a land can have and how often (the chances add up to 1).
export const WEATHER_BY_LAND = {
  green: [['clear', 0.52], ['rain', 0.48]],
  forest: [['clear', 0.42], ['rain', 0.58]],
  desert: [['clear', 0.58], ['sandstorm', 0.42]],
  snow: [['clear', 0.42], ['snow', 0.58]],
};
export const WEATHER_CHANGE_CHANCE = 0.45; // chance each new day that the weather turns
// How far your riders can see by the light of day.
export const PHASE_SIGHT = { Night: 0.55, Dawn: 0.85, Morning: 1, Midday: 1, Afternoon: 1, Dusk: 0.8 };

// Skills you raise with skill points earned from experience. Each rank has the listed effect.
// The four weapon skills match the `skill` field on weapon items. Only the skill that
// matches the weapon in your hand adds damage; the others wait for you to equip that kind.
export const SKILLS = {
  onehand: { name: 'One-Handed', desc: '+8% damage with swords, sabres and axes per rank.' },
  twohand: { name: 'Two-Handed', desc: '+8% damage with war hammers, mauls and halberds per rank.' },
  polearm: { name: 'Polearms', desc: '+8% damage with spears and lances per rank.' },
  archery: { name: 'Archery', desc: '+8% bow arrow damage per rank.' },
  strength: { name: 'Strength', desc: '+12 health in battle per rank.' },
  riding: { name: 'Riding', desc: '+4% horse speed per rank.' },
  leadership: { name: 'Leadership', desc: '+10 soldiers in your party per rank.' },
  tactics: { name: 'Tactics', desc: '+5% damage for your soldiers per rank.' },
  steward: { name: 'Steward', desc: '+10% taxes from your settlements per rank.' },
  barter: { name: 'Barter', desc: 'Gear costs 5% less and goods sell for 5% more in your towns per rank.' },
  scavenger: { name: 'Scavenger', desc: '+10% loot gold from battles and raids per rank.' },
  surgeon: { name: 'Field Surgeon', desc: 'Half your fallen men are only wounded, plus 6 in 100 more per rank.' },
  pathfinder: { name: 'Pathfinder', desc: '+6% travel speed on the campaign map per rank.' },
  politics: { name: 'Politics', desc: '+1 favour each day with every kingdom at peace per rank.' },
};
export const SKILL_MAX_RANK = 5;

// Courtship of a rival kingdom's noble daughter. You must ride to her father's capital and
// speak with her in person; a courtship gift or good talk raises courtship, and a high
// enough courtship wins her hand. Marriage raises the kingdom's favour and makes peace and
// alliance easier to agree.
export const COURTS = {
  atland: { lady: 'Lady Thalassa Krakus', kin: 'daughter of Poseidus Krakus', capital: 'atlandus', kingId: 'poseidus', ladyId: 'thalassa' },
  azarath: { lady: 'Lady Vespera Satini', kin: 'daughter of Trigosi Satini', capital: 'azarath', kingId: 'trigosi', ladyId: 'vespera' },
  sahra: { lady: 'Lady Amira Nadir', kin: 'daughter of Sultan Tariq Nadir', capital: 'qasr-sahra', kingId: 'tariq', ladyId: 'amira' },
  sylvanor: { lady: 'Lady Maerwyn Thorne', kin: 'daughter of King Edric Thorne', capital: 'sylvanor', kingId: 'edric', ladyId: 'maerwyn' },
  normark: { lady: 'Lady Sigrun Norr', kin: 'daughter of King Harald Norr', capital: 'norhold', kingId: 'harald', ladyId: 'sigrun' },
};
// What a lady says when you speak with her in person at her court or at a feast. Each gain
// (greeting, compliment, story) can be won once a day; the gift is also once a day.
export const LADY_TALK = {
  atland: {
    greet: 'She looks up from the window over the bay. ‘Owen Grayson. The hall is brighter since they called your name.’',
    compliment: 'You say the Grey riders are the finest in the north. She smiles. ‘They say much the same of their king.’',
    story: 'You tell her of Grey City, its forges and its lords. ‘A hard land with a warm hall,’ she says. ‘I would like to see it.’',
    home: '‘Atland lives by the tide,’ she says. ‘When the boats come in, the whole city smells of salt and fish. I miss it when I am away.’',
    gift: 'She turns the gift over in her hands. ‘For me? You are too kind, my lord.’',
  },
  azarath: {
    greet: '‘So the Grey king climbs our mountain,’ Vespera says, with a gleam in her eye. ‘You must be braver than the stories say.’',
    compliment: 'You praise the fire in her eyes. ‘Flattery,’ she says, ‘but from a king across the mountains, I will take it.’',
    story: 'You speak of Grey City and its raven banner. ‘I have heard it is cold,’ she says. ‘I do not mind the cold. I mind being bored.’',
    home: '‘Azarath is all fire and stone,’ she says. ‘My father’s forges never sleep. Some nights the whole valley glows.’',
    gift: '‘Gold from the lowlands,’ she says, turning your gift in the firelight. ‘I will keep it, Owen.’',
  },
  sahra: {
    greet: '‘The Grey king rides far,’ Amira says, and her veil shifts with her smile. ‘The desert is glad to see you, Owen.’',
    compliment: 'You say the sun itself came down to walk in the palace. She laughs. ‘A grey king with a poet’s tongue. My father warned me about you.’',
    story: 'You tell her of green hills and grey rain. ‘Rain,’ she whispers. ‘I have never seen more than a storm on the dunes. Tell me more.’',
    home: '‘Sahra is a sea of sand,’ she says. ‘It is harsh to strangers, but it keeps those who love it. I am glad it kept you a while.’',
    gift: '‘Spices from the south road,’ she says. ‘You chose well. I will think of you when I burn them.’',
  },
  sylvanor: {
    greet: '‘You crossed the sea to find us,’ Maerwyn says. ‘The trees told me a rider was coming, but they did not say he would be a king.’',
    compliment: 'You say the hall smells of rain and green things. She smiles. ‘Then you are already home, Owen Grayson.’',
    story: 'You tell her of Grey City, its forges and its lords. ‘Stone and steel,’ she says. ‘We build with oak here. Both hold up a roof.’',
    home: '‘Sylvanor is all leaves and songbirds,’ she says. ‘Our ships go out for fish and come back with stories. I will show you the wood if you stay.’',
    gift: 'She turns your gift over in the lamplight. ‘From the far shore, for me? I will keep it by the window.’',
  },
  normark: {
    greet: '‘So the Grey king has come to the snow,’ Sigrun says, and her breath fogs in the cold. ‘Sit by the fire, Owen. You are too thin for this wind.’',
    compliment: 'You say the snow makes her hall shine like a pearl. She laughs. ‘A king with a poet’s tongue. The winter is long; keep talking.’',
    story: 'You tell her of grey rain and green hills. ‘I have seen the green lands only in summer,’ she says. ‘Tell me of the rains.’',
    home: '‘Normark is white for half the year,’ she says. ‘It is hard, but the fires are warm and the people are true. Stay for the feast.’',
    gift: '‘Wool from the south, and so soft,’ she says. ‘I will wear it to the winter feast and think of you.’',
  },
};
export const COURTSHIP_RULES = {
  giftCost: 30, // gold for a courtship gift
  giftGain: 8, // courtship from a gift (one a day)
  giftFavour: 2, // kingdom favour from a courtship gift
  greetGain: 2, // courtship from greeting her in person (once a day)
  complimentGain: 3, // courtship from a compliment (once a day)
  storyGain: 3, // courtship from telling her of your court and battles (once a day)
  marryNeed: 60, // courtship needed before she will hear a proposal
  marryTribute: 100, // gold paid as a dowry
  marryRelation: 20, // kingdom favour gained by the marriage
  marriedPeaceNeed: 0, // a married kingdom will hear of peace at any favour
  marriedAllianceNeed: 30, // and an alliance at this favour instead of the normal need
  marriedDriftBonus: 1, // extra favour each day of peace while married
  warBreakLoss: 30, // favour lost when you declare war on your wife's kingdom and she leaves you
  warStayNeed: 70, // if courtship is this high when war is declared on her homeland, she stays loyal
};

// Courier letters. Every named lord, lady, king, captain and castle captain can write and
// receive letters through the courier service. A letter takes a day to reach its reader,
// and a reply takes a day to ride back.
export const LETTER_CHARACTERS = {
  // Your own lords and the captain of Grey City.
  noah: { name: 'Lord Noah Cross', title: 'Lord of the Grey', faction: 'grey', role: 'lord' },
  amin: { name: 'Lord Amin Luma', title: 'Lord of the Grey', faction: 'grey', role: 'lord' },
  aldric: { name: 'Captain Aldric', title: 'Captain of Grey City', faction: 'grey', role: 'keep', capitalId: 'grey-city' },
  // Atland.
  poseidus: { name: 'Poseidus Krakus', title: 'King of Atland', faction: 'atland', role: 'king' },
  thalassa: { name: 'Lady Thalassa Krakus', title: 'Daughter of Atland', faction: 'atland', role: 'lady', court: 'atland' },
  nikos: { name: 'Captain Nikos', title: 'Captain of Atland', faction: 'atland', role: 'captain' },
  thaleia: { name: 'Captain Thaleia', title: 'Captain of Atland', faction: 'atland', role: 'captain' },
  brannoc: { name: 'Captain Brannoc', title: 'Raider of Atland', faction: 'atland', role: 'captain' },
  nereus: { name: 'Captain Nereus', title: 'Captain of Atlandus', faction: 'atland', role: 'keep', capitalId: 'atlandus' },
  // Azarath.
  trigosi: { name: 'Trigosi Satini', title: 'King of Azarath', faction: 'azarath', role: 'king' },
  vespera: { name: 'Lady Vespera Satini', title: 'Daughter of Azarath', faction: 'azarath', role: 'lady', court: 'azarath' },
  vasko: { name: 'Captain Vasko', title: 'Captain of Azarath', faction: 'azarath', role: 'captain' },
  drago: { name: 'Captain Drago', title: 'Captain of Azarath', faction: 'azarath', role: 'captain' },
  ulric: { name: 'Captain Ulric', title: 'Raider of Azarath', faction: 'azarath', role: 'captain' },
  kael: { name: 'Captain Kael', title: 'Captain of Azarath', faction: 'azarath', role: 'keep', capitalId: 'azarath' },
  // Sahra.
  tariq: { name: 'Sultan Tariq Nadir', title: 'Sultan of Sahra', faction: 'sahra', role: 'king' },
  amira: { name: 'Lady Amira Nadir', title: 'Daughter of Sahra', faction: 'sahra', role: 'lady', court: 'sahra' },
  rashid: { name: 'Captain Rashid', title: 'Captain of Sahra', faction: 'sahra', role: 'captain' },
  jamil: { name: 'Captain Jamil', title: 'Captain of Sahra', faction: 'sahra', role: 'captain' },
  hakim: { name: 'Captain Hakim', title: 'Raider of Sahra', faction: 'sahra', role: 'captain' },
  zahir: { name: 'Captain Zahir', title: 'Captain of Qasr Sahra', faction: 'sahra', role: 'keep', capitalId: 'qasr-sahra' },
  // Sylvanor.
  edric: { name: 'King Edric Thorne', title: 'King of Sylvanor', faction: 'sylvanor', role: 'king' },
  maerwyn: { name: 'Lady Maerwyn Thorne', title: 'Daughter of Sylvanor', faction: 'sylvanor', role: 'lady', court: 'sylvanor' },
  roderick: { name: 'Captain Roderick', title: 'Captain of Sylvanor', faction: 'sylvanor', role: 'captain' },
  elowen: { name: 'Captain Elowen', title: 'Captain of Sylvanor', faction: 'sylvanor', role: 'captain' },
  bracken: { name: 'Captain Bracken', title: 'Raider of Sylvanor', faction: 'sylvanor', role: 'captain' },
  aldous: { name: 'Captain Aldous', title: 'Captain of Sylvanor', faction: 'sylvanor', role: 'keep', capitalId: 'sylvanor' },
  // Normark.
  harald: { name: 'King Harald Norr', title: 'King of Normark', faction: 'normark', role: 'king' },
  sigrun: { name: 'Lady Sigrun Norr', title: 'Daughter of Normark', faction: 'normark', role: 'lady', court: 'normark' },
  soren: { name: 'Captain Soren', title: 'Captain of Normark', faction: 'normark', role: 'captain' },
  ingrid: { name: 'Captain Ingrid', title: 'Captain of Normark', faction: 'normark', role: 'captain' },
  vidar: { name: 'Captain Vidar', title: 'Raider of Normark', faction: 'normark', role: 'captain' },
  haldor: { name: 'Captain Haldor', title: 'Captain of Norhold', faction: 'normark', role: 'keep', capitalId: 'norhold' },
};
export const LETTER_RULES = {
  postage: 2, // gold the courier asks to carry one letter
  travelDays: 1, // days a letter takes to reach its reader
  replyDays: 1, // days a reply takes to come back
  maxLetters: 60, // most letters kept in the courier bag
  greetingFavour: 1, // favour gained by a courteous letter to a rival captain or king (once a day per kingdom)
  greetingCourt: 1, // courtship gained by a courting letter to a lady (once a day per lady)
  ladyLetterGain: 2, // courtship gained when you answer a lady's letter
  offerDays: 5, // days a letter that offers peace talks or an alliance stays open
  offerEvery: 4, // days before a rival king writes again about peace or an alliance
};

// Ways to storm a walled town. Each takes a different number of days to build. While the
// camp is building, your lords may ride to join the siege and the enemy's war parties may
// ride to defend the castle.
export const SIEGE_METHODS = {
  ram: { name: 'Battering Ram', short: 'Ram', days: 1, desc: 'Fastest to build. The ram rolls up to the gate and smashes it open.' },
  catapult: { name: 'Catapult', short: 'Catapult', days: 2, desc: 'Takes two days. The catapult batters a gap in the castle wall before the assault.' },
  ramp: { name: 'Siege Ramp', short: 'Ramp', days: 3, desc: 'Slowest to build. Your men must wheel the ramp to the wall and defend it on the way.' },
};

// A village granted to one of your lords is his to tax and care for. In return his war
// party grows a little each day, up to a cap for each village he holds.
export const FIEF_RULES = {
  troopsPerDay: 1, // soldiers the lord gains each day for each village he holds
  troopsCap: 12, // most extra soldiers each village can give his party
};

// Companions who ride in your party. Hire them in a town you own. Each has one talent that
// helps you while he or she rides with you and is not away carrying a letter. They gain
// levels from won battles and from carrying your letters by hand, and each level makes
// the talent stronger.
export const COMPANION_RULES = {
  maxLevel: 5,
  xpBase: 25, // XP needed for the first level
  xpStep: 20, // extra XP needed for each level after the first
  xpBattleBase: 10, // XP a companion gains for a won battle
  xpBattlePerFoe: 0.5, // extra XP for each enemy slain in the fight
  xpBattleMax: 26, // most XP one battle can give a companion
  xpLetter: 12, // XP for carrying one of your letters by hand
  surgeonShare: 0.04, // extra share of fallen men saved from death per level
  surgeonCap: 0.9, // most of the fallen any surgeon can save
  scoutSight: 14, // farther you spot enemy war parties per level
  engineerDays: 1, // siege build days cut at level 1, and one more every 2 levels after
  engineerMinDays: 1, // a siege engine always takes at least this many days
  traderBuy: 0.03, // goods cost this share less per level
  traderSell: 0.04, // goods sell for this share more per level
};

export const COMPANIONS = {
  mira: {
    name: 'Mira Ashdown', talent: 'surgeon', talentName: 'Field Surgeon', cost: 60,
    desc: 'A field surgeon from the Grey hills. She keeps her needles and salves close and rides to the fallen.',
    lines: [
      '‘Hold still, my king. A clean bandage and a night of rest save more men than any sword.’',
      '‘I sewed six wounds after the last fight. Two of those men will ride again by morning.’',
      '‘Every fallen man I can save is one more sword for the Grey. That is thanks enough for me.’',
    ],
  },
  tam: {
    name: 'Tam Rooke', talent: 'scout', talentName: 'Scout', cost: 45,
    desc: 'A hunter who knows every ridge and deer path in every kingdom. He rides ahead and watches for war parties.',
    lines: [
      '‘There is a war party two hills east, my king. They have not seen us yet.’',
      '‘Wet ground and a low sun show every track. I will find them before they find you.’',
      '‘A good scout is never seen and always sees. I am still working on the first part.’',
    ],
  },
  oswin: {
    name: 'Oswin Cray', talent: 'engineer', talentName: 'Engineer', cost: 70,
    desc: 'A builder of bridges, gates and siege engines. He cuts timber faster than most men can cut bread.',
    lines: [
      '‘Give me a day and twenty men with axes and I will bring down any gate you name.’',
      '‘A siege is mostly waiting, my king. Let me shorten the wait.’',
      '‘I built the bridge at Millbrook. It is still standing. The catapult will be better.’',
    ],
  },
  sela: {
    name: 'Sela Marr', talent: 'trader', talentName: 'Trader', cost: 55,
    desc: 'A merchant’s daughter from Port Blackwater who can spot a poor price from across the market.',
    lines: [
      '‘Buy in the town that makes a thing, my king, and sell it where it is missed.’',
      '‘A good bargain is not taking less than a thing is worth. It is paying less than the next town will.’',
      '‘I talked a caravan master down by a third this morning. He thanked me for it, too.’',
    ],
  },
};

// Loyalty of your lords. A lord's loyalty runs from 0 to 100 and starts at 60. Gifts, new
// villages and a fair share of loot raise it; taking back a fief angers him. A sullen lord
// takes fewer risks on his own. One with no loyalty left leaves your service and rides for
// a rival king. A captured rival captain can be offered a place in the Grey the same way:
// he starts with low loyalty and must be won over like any other lord.
export const LORD_LOYALTY_RULES = {
  start: 60,
  min: 0,
  max: 100,
  grantGain: 12, // loyalty a lord gains when a settlement is granted to him
  revokeLoss: 25, // loyalty a lord loses when a fief is taken back
  giftCost: 40,
  giftGain: 8, // gift once a day per lord
  shareLootShare: 0.15, // share of the storm loot each lord takes when he fights beside you
  shareLootGain: 6, // loyalty a lord gains from his fair share of loot
  driftUp: 1, // loyalty creeps back toward start each day while you do not wrong him
  lowLoyalty: 30, // below this a lord takes fewer risks and stays home unless ordered
  complaintBelow: 35,
  complaintEvery: 5, // days between complaint letters from a sullen lord
  leaveAt: 0, // at this loyalty a lord leaves for a rival king
  turnCost: 120, // gold to offer a captured rival captain a place in the Grey
  turnFavourLoss: 10, // favour lost with his old kingdom when he turns his cloak
  turnStart: 40, // loyalty a turned captain starts with
};

// Public execution. A captured rival leader can be put to death before the crowd in one
// of your towns instead of being ransomed or locked up. Your own lords are shaken by it,
// and the leader's kingdom and its allies will not forgive you. If a rival king is put
// to death, a captain under him is crowned in his place and rules that land in his stead.
export const EXECUTION_RULES = {
  loyaltyLoss: 50, // loyalty lost by each of your lords
  relationLoss: 50, // favour lost with the executed leader's kingdom
  allyRelationLoss: 25, // favour lost with each kingdom allied to that kingdom
};

// A rival leader slain in battle. If your own strike fells a rival lord, king or captain in
// a battle you win, there is a small chance he dies of the blow. The result is the
// opposite of a public execution: your lords take heart, the beaten kingdom makes peace
// and pays you tribute while it recovers, and the other kingdoms praise the deed. While a
// kingdom recovers it pays tribute each day and will not break the peace.
export const SLAY_RULES = {
  chance: 0.1, // chance in 1 that the beaten leader dies from your own strike
  loyaltyGain: 50, // loyalty each of your lords gains
  favourGain: 50, // favour the beaten kingdom gains with you
  otherFavourGain: 25, // favour every other kingdom gains with you
  tributeGold: 150, // gold the beaten kingdom pays at once
  tributePerDay: 20, // gold it pays each day while it recovers
  tributeDays: 8, // days the beaten kingdom pays tribute and keeps the peace
};

// Small events on the map. Between the wars a little happens each day: a village fire, a
// good harvest, a letter from a lady, a lord asking for help against raiders, or a
// captured merchant who pays for his freedom.
export const SMALL_EVENT_RULES = {
  chance: 0.3, // chance each day that one small event happens
  firstDay: 2, // no small events before this day
  cooldownDays: 2, // days after one event before another can happen
  harvestGrain: 3, // Grain sent by a good harvest
  merchantGoldMin: 25,
  merchantGoldMax: 50, // gold a captured merchant pays for his freedom
  aidDays: 3, // days a lord waits for help against raiders
  aidReward: 70, // gold he pays for breaking a raider war band
  aidLoyaltyGain: 6, // loyalty he gains when you answer his call
  aidFailLoyaltyLoss: 5, // loyalty he loses when the raiders are not stopped in time
};

// Trade between towns. Each trade good is cheap where it is made (its kingdom's home
// good) and costs more far away. Every town also has its own daily price drift, so the
// best place to buy and sell changes from day to day.
export const TRADE_RULES = {
  goods: ['fish', 'ore', 'wool', 'spice', 'timber', 'furs'],
  buyMarkup: 1.1, // you pay this share above the town's local price
  sellMarkdown: 0.9, // you get this share below the town's local price
  barterBuy: 0.03, // buying goods costs 3% less per rank of Barter
  driftMin: 0.88, // lowest daily local price factor
  driftMax: 1.16, // highest daily local price factor
  refreshChance: 0.35, // chance each day that a town's price for a good changes
};
// Local price factor of each trade good by the kingdom that rules the town.
export const TRADE_GOOD_MUL = {
  grey: { wool: 0.7, fish: 1.0, ore: 1.15, spice: 1.35, timber: 1.3, furs: 1.35 },
  atland: { fish: 0.7, ore: 1.05, wool: 1.15, spice: 1.3, timber: 1.2, furs: 1.3 },
  azarath: { ore: 0.7, wool: 1.05, fish: 1.15, spice: 1.2, timber: 1.15, furs: 1.25 },
  sahra: { spice: 0.7, fish: 1.0, ore: 1.2, wool: 1.3, timber: 1.35, furs: 1.4 },
  sylvanor: { timber: 0.7, furs: 1.1, fish: 1.05, ore: 1.2, wool: 1.2, spice: 1.35 },
  normark: { furs: 0.7, fish: 1.05, wool: 1.1, ore: 1.15, spice: 1.3, timber: 1.25 },
};

// Boat building. A shipwright in a port town builds you a boat for gold. With a boat you
// can cross the eastern sea to the forest kingdom of Sylvanor. Towns with `port: true` in
// the settlement list have a shipyard.
export const BOAT_RULES = {
  name: 'Boat',
  cost: 150, // gold paid to the shipwright
  days: 1, // days the shipwright needs to finish the boat
  desc: 'A strong boat with a sail. With it you can cross the eastern sea to the forest kingdom of Sylvanor.',
};

// War fleets. When a kingdom (or the Grey's lords) goes to war with a foe on the far
// side of the eastern sea, its shipwrights build boats at a port town. After a few days
// its war parties can sail across the sea.
export const WAR_FLEET_RULES = {
  buildDays: 2, // days the shipwrights need to launch boats for the war parties
  seaSpeedMul: 0.85, // boats move a little slower than riders on land
  fallbackPort: 'port-blackwater', // shipyard used if a kingdom holds no port town of its own
};

// Merchant caravans: one for each rival kingdom rolls between towns with goods to sell.
// Meet a caravan on the road to trade, escort it to its next town for a fee, or rob it.
export const CARAVAN_RULES = {
  speed: 2.6, // map units per second (you can catch them)
  goodsMin: 2,
  goodsMax: 5, // of each trade good when a caravan restocks
  goldMin: 120,
  goldMax: 220, // gold a caravan carries to buy goods from you
  sellMul: 1.08, // you pay this share of a good's value to buy from a caravan
  buyMul: 0.92, // you get this share of a good's value to sell to a caravan
  barterSell: 0.03, // buying from a caravan costs 3% less per rank of Barter
  crossShare: 0.35, // share of trips that head for another kingdom's town
  escortPayMin: 25,
  escortPayMax: 120, // gold for guarding a caravan to its next town (more for a longer road)
  escortPayPerUnit: 0.28, // gold per map unit between the caravan and its next town
  escortRange: 55, // you must be this close to the caravan when it reaches the town
  robFavourLoss: 12, // favour lost with the caravan's kingdom when you rob it
};

// Settlement upgrades. A settlement you own builds one upgrade at a time. Each upgrade has
// levels: the next level costs more gold and takes more days, and its effect grows. A
// village has its own three upgrades; cities and capitals share the town upgrades; and a
// capital alone may build the royal upgrades. scope: 'village' | 'town' | 'capital'.
export const PROJECT_RULES = {
  farm: {
    name: 'Farm', scope: 'village',
    levels: [
      { cost: 70, days: 1, taxBonus: 0.5, desc: 'Village tax rises 50%.' },
      { cost: 130, days: 2, taxBonus: 1.0, desc: 'Village tax rises 100%.' },
      { cost: 200, days: 2, taxBonus: 1.5, desc: 'Village tax rises 150%.' },
    ],
  },
  watchpost: {
    name: 'Watch post', scope: 'village',
    levels: [
      { cost: 90, days: 2, sight: 90, desc: 'Your riders spot enemy war parties within 90 map units of this village instead of 62.' },
      { cost: 160, days: 2, sight: 125, desc: 'Your riders spot enemy war parties within 125 map units of this village.' },
    ],
  },
  palisade: {
    name: 'Palisade', scope: 'village',
    levels: [
      { cost: 80, days: 2, garrisonBonus: 5, growBonus: 2, desc: 'The village keeps 2 more militia and can hold 5 more soldiers in its garrison.' },
      { cost: 140, days: 2, garrisonBonus: 10, growBonus: 4, desc: 'The village keeps 4 more militia and can hold 10 more soldiers in its garrison.' },
      { cost: 220, days: 3, garrisonBonus: 15, growBonus: 6, desc: 'The village keeps 6 more militia and can hold 15 more soldiers in its garrison.' },
    ],
  },
  market: {
    name: 'Market', scope: 'town',
    levels: [
      { cost: 160, days: 2, taxBonus: 0.2, sellBonus: 0.15, desc: 'Taxes from this town rise 20%, and goods sell for 15% more here.' },
      { cost: 280, days: 3, taxBonus: 0.4, sellBonus: 0.3, desc: 'Taxes from this town rise 40%, and goods sell for 30% more here.' },
      { cost: 440, days: 4, taxBonus: 0.65, sellBonus: 0.45, desc: 'Taxes from this town rise 65%, and goods sell for 45% more here.' },
    ],
  },
  watchtower: {
    name: 'Watchtower', scope: 'town',
    levels: [
      { cost: 130, days: 2, sight: 105, desc: 'Your riders spot enemy war parties within 105 map units of this town instead of 62.' },
      { cost: 220, days: 3, sight: 140, desc: 'Your riders spot enemy war parties within 140 map units of this town.' },
      { cost: 330, days: 3, sight: 185, desc: 'Your riders spot enemy war parties within 185 map units of this town.' },
    ],
  },
  mill: {
    name: 'Mill', scope: 'town',
    levels: [
      { cost: 110, days: 2, grainPerDay: 1, desc: 'Your party gets 1 Grain each day while you hold this town.' },
      { cost: 190, days: 2, grainPerDay: 2, desc: 'Your party gets 2 Grain each day while you hold this town.' },
      { cost: 290, days: 3, grainPerDay: 3, desc: 'Your party gets 3 Grain each day while you hold this town.' },
    ],
  },
  infirmary: {
    name: 'Infirmary', scope: 'town',
    levels: [
      { cost: 150, days: 2, healBonus: 0.1, desc: 'While you hold this town, 1 wounded soldier in 10 more heals each day.' },
      { cost: 250, days: 3, healBonus: 0.2, desc: 'While you hold this town, 2 wounded soldiers in 10 more heal each day.' },
    ],
  },
  treasury: {
    name: 'Royal treasury', scope: 'capital',
    levels: [
      { cost: 240, days: 3, goldPerDay: 15, desc: 'The royal treasury pays 15 more gold into your chest each day.' },
      { cost: 380, days: 3, goldPerDay: 30, desc: 'The royal treasury pays 30 more gold into your chest each day.' },
      { cost: 560, days: 4, goldPerDay: 50, desc: 'The royal treasury pays 50 more gold into your chest each day.' },
    ],
  },
  barracks: {
    name: 'Royal barracks', scope: 'capital',
    levels: [
      { cost: 200, days: 2, garrisonBonus: 10, desc: 'The capital can hold 10 more soldiers in its garrison.' },
      { cost: 340, days: 3, garrisonBonus: 20, desc: 'The capital can hold 20 more soldiers in its garrison.' },
      { cost: 520, days: 4, garrisonBonus: 35, desc: 'The capital can hold 35 more soldiers in its garrison.' },
    ],
  },
  academy: {
    name: 'Royal academy', scope: 'capital',
    levels: [
      { cost: 300, days: 3, xpBonus: 0.15, desc: 'Your party earns 15% more experience from won battles.' },
      { cost: 500, days: 4, xpBonus: 0.3, desc: 'Your party earns 30% more experience from won battles.' },
    ],
  },
};
export const PROJECT_ORDER = ['farm', 'watchpost', 'palisade', 'market', 'watchtower', 'mill', 'infirmary', 'treasury', 'barracks', 'academy'];

// Rival kingdoms at peace with the Grey sometimes hold a tournament or a feast in their
// capital. Ride there as a guest: fight in the tournament for a prize and favour, or
// greet the guests at the feast.
export const RIVAL_EVENT_RULES = {
  chance: 0.1, // chance each day that a kingdom at peace with the Grey plans an event
  firstDay: 4, // no rival events are planned before this day
  leadDays: 2, // days between the invitation and the event
  lengthDays: 3, // days the event runs
  feastShare: 0.45, // share of events that are feasts (the rest are tournaments)
  tournamentEntry: 20, // gold to enter a rival kingdom's tournament
  tournamentPrize: 350, // gold for winning it
  tournamentRounds: 3, // melee, mounted melee, then a free-for-all
  tournamentFavour: 6, // favour with the host kingdom for winning the tournament
  feastFavour: 2, // favour from greeting a guest at a rival feast (once a day each)
};

// The map is spread out wide. Settlement positions are multiplied by MAP_SPREAD, so the
// roads, labels and war parties all move outward with the land.
export const MAP_SPREAD = 1.6;

// Outlaw bands and their camps. x and z are camp positions in base units, spread out by
// MAP_SPREAD like the settlements. Each band has a chief who leads it in battle. Small
// bands live off caravans; the Broken Banner is big enough to raid Grey villages too.
export const OUTLAW_PARTIES = [
  { id: 'blackwood-outlaws', name: 'Blackwood Outlaws', outlaw: true, faction: 'outlaw', role: 'outlaw', captain: 'Hooded Wat', captainHp: 100, speed: 4.5, x: -5, z: 170, troops: { foot: 5, archer: 3, rider: 1 } },
  { id: 'broken-banner', name: 'The Broken Banner', outlaw: true, faction: 'outlaw', role: 'outlaw', captain: 'Sergeant Cul', captainHp: 115, speed: 4.3, x: 45, z: 185, troops: { foot: 7, archer: 3, rider: 4 } },
  { id: 'sand-jackals', name: 'Sand Jackals', outlaw: true, faction: 'outlaw', role: 'outlaw', captain: 'Ressa the Knife', captainHp: 105, speed: 5.0, x: 505, z: -300, troops: { foot: 4, archer: 2, rider: 4 } },
].map((o) => ({ ...o, x: Math.round(o.x * MAP_SPREAD), z: Math.round(o.z * MAP_SPREAD) }));

// kind: 'town' has a keep and walls; 'village' is a small hamlet.
// The capitals have capital: true. The old villages are now walled cities.
// market: gear sold in that town (only while you own it). lootGood: goods you take from raids.
const BASE_SETTLEMENTS = [
  // Kingdom of the Grey: west and south-west.
  { id: 'grey-city', name: 'Grey City', kind: 'town', capital: true, faction: 'grey', x: -100, z: 120, market: ['grey_steel', 'grey_war_axe', 'grey_spear', 'grey_hauberk', 'grey_plate', 'iron_spear'], lootGood: 'wool', desc: 'Capital of the Kingdom of the Grey. Owen Grayson rules from the keep beneath the raven banner.' },
  { id: 'rockford', name: 'Rockford', kind: 'town', faction: 'grey', x: -330, z: 280, market: ['iron_spear', 'leather_jerkin'], lootGood: 'wool', desc: 'A walled city on the western road, known for sturdy ploughs and its stone market hall.' },
  { id: 'tempe', name: 'Tempe', kind: 'town', faction: 'grey', x: -390, z: 70, market: ['iron_spear'], lootGood: 'wool', desc: 'A quiet walled city on the western downs.' },
  { id: 'portland', name: 'Portland', kind: 'town', faction: 'grey', x: -230, z: 85, market: ['iron_sword', 'iron_axe'], lootGood: 'wool', desc: 'A market city where Grey riders water their horses.' },
  { id: 'byron', name: 'Byron', kind: 'town', faction: 'grey', x: -240, z: 190, market: ['grey_spear', 'grey_hauberk'], lootGood: 'wool', desc: 'A city of smiths whose forges temper strong steel for the kingdom.' },
  { id: 'winnebago', name: 'Winnebago', kind: 'town', faction: 'grey', x: -120, z: 310, market: ['iron_axe', 'leather_jerkin'], lootGood: 'wool', desc: 'A southern walled city of herders and grain growers.' },
  { id: 'ashby', name: 'Ashby', kind: 'village', faction: 'grey', x: -350, z: 160, lootGood: 'wool', desc: 'A village of charcoal burners and sheep folds.' },
  { id: 'millbrook', name: 'Millbrook', kind: 'village', faction: 'grey', x: -40, z: 235, lootGood: 'wool', desc: 'A village beside a slow mill stream.' },
  { id: 'dunmere', name: 'Dunmere', kind: 'village', faction: 'grey', x: -240, z: 315, lootGood: 'wool', desc: 'A village of fowlers and reed cutters on the southern marsh.' },

  // Atland Kingdom: east and south-east, along the sea.
  { id: 'atlandus', name: 'Atlandus', kind: 'town', capital: true, faction: 'atland', x: 260, z: 100, market: ['kraken_sabre', 'tide_spear', 'kraken_scale', 'tidal_mail'], lootGood: 'fish', desc: 'Capital of Atland Kingdom. Poseidus Krakus rules from its high halls above the bay. A wide moat and a long bridge guard its gate.' },
  { id: 'nabooki', name: 'Nabooki', kind: 'town', faction: 'atland', x: 80, z: 270, market: ['hunting_bow', 'leather_jerkin'], lootGood: 'fish', desc: 'A walled city of archers and fletchers in the southern fields.' },
  { id: 'valrha', name: 'Valrha', kind: 'town', faction: 'atland', x: 280, z: 300, market: ['kraken_sabre'], lootGood: 'fish', desc: 'A southern walled city of weavers and net menders.' },
  { id: 'lantis', name: 'Lantis', kind: 'town', faction: 'atland', x: 100, z: 20, market: ['iron_spear', 'hunting_bow'], lootGood: 'fish', desc: 'A city of bowyers in the green heart of Atland.' },
  { id: 'port-blackwater', name: 'Port Blackwater', kind: 'town', faction: 'atland', port: true, x: 400, z: 170, market: ['tidal_mail', 'tide_spear'], lootGood: 'fish', desc: 'Atland’s walled port on the eastern sea. Fishers and bowmen gather here, and its shipyard builds boats for the crossing to Sylvanor.' },
  { id: 'aquari', name: 'Aquari', kind: 'town', faction: 'atland', port: true, x: 370, z: -60, market: ['kraken_scale'], lootGood: 'fish', desc: 'A walled city of fishers and skiffs on the northern shore. Its shipwrights build boats for the sea crossing.' },
  { id: 'fennwick', name: 'Fennwick', kind: 'village', faction: 'atland', x: 190, z: 190, lootGood: 'fish', desc: 'A village of reed cutters and eel fishers.' },
  { id: 'saltmere', name: 'Saltmere', kind: 'village', faction: 'atland', x: 420, z: 40, lootGood: 'fish', desc: 'A village of salt pans on the eastern coast.' },
  { id: 'thornby', name: 'Thornby', kind: 'village', faction: 'atland', x: 170, z: 320, lootGood: 'fish', desc: 'A village of hedgers and net weavers.' },

  // Kingdom of Azarath: north, on the slopes below the mountains. Its border towns sit
  // well north, leaving a wide stretch of open land between Azarath and the Grey.
  { id: 'azarath', name: 'Azarath', kind: 'town', capital: true, faction: 'azarath', x: 0, z: -260, market: ['volcano_maul', 'ash_halberd', 'cinder_mail', 'ember_plate'], lootGood: 'ore', desc: 'Capital of the Kingdom of Azarath. Trigosi Satini arms his hosts with heavy weapons from the mountain forges. A steep climb leads up to its gate.' },
  { id: 'mordu', name: 'Mordu', kind: 'town', faction: 'azarath', x: -230, z: -290, market: ['ash_halberd', 'iron_spear'], lootGood: 'ore', desc: 'A hard mountain city of miners and smiths.' },
  { id: 'mustafall', name: 'Mustafall', kind: 'town', faction: 'azarath', x: 230, z: -285, market: ['volcano_maul'], lootGood: 'ore', desc: 'A walled city of quarries and sled roads in the far north.' },
  { id: 'black-hill', name: 'Black Hill', kind: 'town', faction: 'azarath', x: -390, z: -205, market: ['cinder_mail', 'iron_axe'], lootGood: 'ore', desc: 'A dark walled city on the western moors.' },
  { id: 'scortch-valley', name: 'Scortch Valley', kind: 'town', faction: 'azarath', x: 60, z: -170, market: ['iron_spear', 'leather_jerkin'], lootGood: 'ore', desc: 'A dry valley city whose forges burn hot day and night.' },
  { id: 'underland', name: 'Underland', kind: 'town', faction: 'azarath', x: -180, z: -175, market: ['ember_plate'], lootGood: 'ore', desc: 'A walled city in the low hills below Azarath.' },
  { id: 'cinderwatch', name: 'Cinderwatch', kind: 'village', faction: 'azarath', x: -60, z: -220, lootGood: 'ore', desc: 'A village of charcoal burners on the road below the castle.' },
  { id: 'grimhold', name: 'Grimhold', kind: 'village', faction: 'azarath', x: 140, z: -210, lootGood: 'ore', desc: 'A village of stonecutters and rope makers.' },
  { id: 'ashfall', name: 'Ashfall', kind: 'village', faction: 'azarath', x: -330, z: -260, lootGood: 'ore', desc: 'A village of tanners and ash gatherers in the far hills.' },

  // Sultanate of Sahra: the far north-east, where the green land gives way to the desert.
  { id: 'qasr-sahra', name: 'Qasr Sahra', kind: 'town', capital: true, faction: 'sahra', x: 640, z: -470, market: ['scimitar', 'sand_lance', 'dune_mail', 'sun_plate'], lootGood: 'spice', desc: 'Capital of the Sultanate of Sahra. Sultan Tariq Nadir rules from a palace of pale stone above the oasis. His riders are the fastest in the realm.' },
  { id: 'zubayr', name: 'Zubayr', kind: 'town', faction: 'sahra', x: 470, z: -520, market: ['dune_mail', 'iron_spear'], lootGood: 'spice', desc: 'A walled desert city of well diggers and camel traders on the north-west road.' },
  { id: 'miraaj', name: 'Miraaj', kind: 'town', faction: 'sahra', x: 480, z: -365, market: ['scimitar', 'hunting_bow'], lootGood: 'spice', desc: 'A walled market city at the western gate of the desert, where caravans rest.' },
  { id: 'tadmor', name: 'Tadmor', kind: 'town', faction: 'sahra', x: 690, z: -330, market: ['sand_lance', 'dune_mail'], lootGood: 'spice', desc: 'A southern desert city of horse breeders and saddle makers.' },
  { id: 'dunesend', name: 'Dunesend', kind: 'town', faction: 'sahra', x: 770, z: -505, market: ['sun_plate', 'scimitar'], lootGood: 'spice', desc: 'The last walled city before the eastern dunes, home to the Sultan’s swiftest riders.' },
  { id: 'khalis', name: 'Khalis', kind: 'village', faction: 'sahra', x: 545, z: -575, lootGood: 'spice', desc: 'A village of spice growers beside a spring in the northern sands.' },
  { id: 'sabbah', name: 'Sabbah', kind: 'village', faction: 'sahra', x: 750, z: -410, lootGood: 'spice', desc: 'A village of weavers and dyers in the eastern dunes.' },
  { id: 'qanaf', name: 'Qanaf', kind: 'village', faction: 'sahra', x: 600, z: -345, lootGood: 'spice', desc: 'A village of herdsmen on the road south of the palace.' },

  // Kingdom of Sylvanor: a forest island across the eastern sea. Reach it by boat from a
  // port town such as Port Blackwater, Aquari or Oakhaven on the island's west shore.
  { id: 'sylvanor', name: 'Sylvanor', kind: 'town', capital: true, faction: 'sylvanor', x: 780, z: 60, market: ['yew_longbow', 'oakheart_axe', 'greenwood_mail', 'hunting_bow'], lootGood: 'timber', desc: 'Capital of the Kingdom of Sylvanor. King Edric Thorne rules from a hall of living oak, ringed by tall green trees.' },
  { id: 'oakhaven', name: 'Oakhaven', kind: 'town', faction: 'sylvanor', port: true, x: 702, z: 105, market: ['yew_longbow', 'greenwood_mail'], lootGood: 'timber', desc: 'The island’s harbour town on the west shore. Its shipyard builds boats for the crossing to the mainland.' },
  { id: 'mossford', name: 'Mossford', kind: 'town', faction: 'sylvanor', x: 850, z: 110, market: ['oakheart_axe', 'leather_jerkin'], lootGood: 'timber', desc: 'A walled town of sawyers and coopers on the east side of the isle.' },
  { id: 'thornwood', name: 'Thornwood', kind: 'town', faction: 'sylvanor', x: 775, z: 205, market: ['hunting_bow', 'greenwood_mail'], lootGood: 'timber', desc: 'A walled town of bowyers in the deep woods of the south isle.' },
  { id: 'ferncombe', name: 'Ferncombe', kind: 'village', faction: 'sylvanor', x: 742, z: 155, lootGood: 'timber', desc: 'A village of charcoal burners and fern gatherers in a green dell.' },
  { id: 'willowmere', name: 'Willowmere', kind: 'village', faction: 'sylvanor', x: 815, z: 35, lootGood: 'timber', desc: 'A village of fisher folk beside a willow pond.' },

  // Kingdom of Normark: the snowy south, below the Grey and Atland.
  { id: 'norhold', name: 'Norhold', kind: 'town', capital: true, faction: 'normark', x: 0, z: 520, market: ['frost_axe', 'ice_spear', 'bear_pelt'], lootGood: 'furs', desc: 'Capital of the Kingdom of Normark. King Harald Norr rules from a great timber hall beneath the snow peaks, warmed by long fires.' },
  { id: 'skalberg', name: 'Skalberg', kind: 'town', faction: 'normark', x: -240, z: 465, market: ['frost_axe', 'iron_axe'], lootGood: 'furs', desc: 'A walled town of hunters and trappers on the western snowfields.' },
  { id: 'snowmere', name: 'Snowmere', kind: 'town', faction: 'normark', x: 240, z: 460, market: ['bear_pelt', 'hunting_bow'], lootGood: 'furs', desc: 'A walled town beside a frozen lake on the eastern snowfields.' },
  { id: 'whitecliff', name: 'Whitecliff', kind: 'town', faction: 'normark', x: -90, z: 615, market: ['ice_spear', 'leather_jerkin'], lootGood: 'furs', desc: 'A walled town of miners below the white cliffs in the far south.' },
  { id: 'holmvik', name: 'Holmvik', kind: 'village', faction: 'normark', x: -345, z: 545, lootGood: 'furs', desc: 'A village of fowlers and fishers on the western ice.' },
  { id: 'driftvale', name: 'Driftvale', kind: 'village', faction: 'normark', x: 330, z: 540, lootGood: 'furs', desc: 'A village of herdsmen who keep shaggy cattle in the snow.' },
  { id: 'frostwick', name: 'Frostwick', kind: 'village', faction: 'normark', x: 85, z: 442, lootGood: 'furs', desc: 'A village of woodcutters on the road down from the Grey hills.' },
];
export const SETTLEMENTS = BASE_SETTLEMENTS.map((s) => ({ ...s, x: Math.round(s.x * MAP_SPREAD), z: Math.round(s.z * MAP_SPREAD) }));

// Roads between settlements. They are drawn as curved tracks and help avoid trees.
export const ROADS = [
  // Grey lands
  ['grey-city', 'rockford'],
  ['grey-city', 'portland'],
  ['grey-city', 'byron'],
  ['grey-city', 'winnebago'],
  ['grey-city', 'ashby'],
  ['grey-city', 'millbrook'],
  ['ashby', 'rockford'],
  ['ashby', 'tempe'],
  ['tempe', 'portland'],
  ['byron', 'winnebago'],
  ['byron', 'dunmere'],
  ['winnebago', 'dunmere'],
  ['rockford', 'dunmere'],
  ['dunmere', 'millbrook'],
  ['byron', 'portland'],
  ['portland', 'winnebago'],
  // Atland lands
  ['atlandus', 'nabooki'],
  ['atlandus', 'valrha'],
  ['atlandus', 'lantis'],
  ['atlandus', 'port-blackwater'],
  ['atlandus', 'aquari'],
  ['port-blackwater', 'valrha'],
  ['port-blackwater', 'aquari'],
  ['port-blackwater', 'saltmere'],
  ['aquari', 'saltmere'],
  ['nabooki', 'fennwick'],
  ['fennwick', 'thornby'],
  ['thornby', 'valrha'],
  ['fennwick', 'lantis'],
  ['fennwick', 'atlandus'],
  // Azarath lands
  ['azarath', 'mordu'],
  ['azarath', 'mustafall'],
  ['azarath', 'black-hill'],
  ['azarath', 'underland'],
  ['azarath', 'scortch-valley'],
  ['azarath', 'cinderwatch'],
  ['azarath', 'grimhold'],
  ['mordu', 'black-hill'],
  ['mordu', 'ashfall'],
  ['mustafall', 'grimhold'],
  ['mustafall', 'scortch-valley'],
  ['cinderwatch', 'underland'],
  ['cinderwatch', 'scortch-valley'],
  ['grimhold', 'scortch-valley'],
  ['underland', 'black-hill'],
  ['ashfall', 'black-hill'],
  // Sahra lands
  ['qasr-sahra', 'zubayr'],
  ['qasr-sahra', 'miraaj'],
  ['qasr-sahra', 'tadmor'],
  ['qasr-sahra', 'dunesend'],
  ['qasr-sahra', 'khalis'],
  ['qasr-sahra', 'qanaf'],
  ['tadmor', 'dunesend'],
  ['tadmor', 'sabbah'],
  ['dunesend', 'sabbah'],
  ['zubayr', 'khalis'],
  ['miraaj', 'qanaf'],
  ['miraaj', 'tadmor'],
  // Border roads between the realms
  ['grey-city', 'azarath'],
  ['grey-city', 'atlandus'],
  ['tempe', 'black-hill'],
  ['portland', 'underland'],
  ['scortch-valley', 'lantis'],
  ['mustafall', 'aquari'],
  ['winnebago', 'nabooki'],
  ['millbrook', 'fennwick'],
  ['thornby', 'winnebago'],
  ['miraaj', 'aquari'],
  ['miraaj', 'mustafall'],
  ['zubayr', 'mustafall'],
  ['tadmor', 'saltmere'],
  // Sylvanor roads on the forest isle
  ['sylvanor', 'oakhaven'],
  ['sylvanor', 'mossford'],
  ['sylvanor', 'thornwood'],
  ['sylvanor', 'ferncombe'],
  ['sylvanor', 'willowmere'],
  ['oakhaven', 'ferncombe'],
  ['ferncombe', 'thornwood'],
  ['mossford', 'thornwood'],
  ['mossford', 'willowmere'],
  // Normark roads in the snowy south
  ['norhold', 'skalberg'],
  ['norhold', 'snowmere'],
  ['norhold', 'whitecliff'],
  ['norhold', 'frostwick'],
  ['norhold', 'holmvik'],
  ['skalberg', 'holmvik'],
  ['snowmere', 'driftvale'],
  ['whitecliff', 'holmvik'],
  ['whitecliff', 'driftvale'],
  ['whitecliff', 'frostwick'],
  ['snowmere', 'frostwick'],
  // Roads from the Grey and Atland down into Normark
  ['dunmere', 'skalberg'],
  ['millbrook', 'frostwick'],
  ['winnebago', 'frostwick'],
  ['thornby', 'snowmere'],
  ['valrha', 'snowmere'],
];

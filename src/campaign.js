// Campaign map: world map, settlements, party travel and town visits.
// Names, factions and places come from campaignData.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeMounted } from './models.js';
import { CharacterPreview, attachRiderFigure } from './charModels.js';
import {
  FACTIONS, SETTLEMENTS, ROADS, PARTY, PLAYER_FACTION, TROOPS, ITEMS, START,
  FACTION_TRAITS, ENEMY_PARTIES, PLAYER_LORDS, VILLAGE_MILITIA, CAPITAL_GARRISON, CAPITAL_CAPTAIN, WALL_ARCHER_MAX,
  SETTLEMENT_RULES, RAID_RECOVERY_DAYS, ENEMY_SIEGE_DAYS, ENEMY_RAID_DAYS, LORD_MUSTER_DAYS, CAPITAL_AID_RANGE, CONTRACT_RULES, ROYAL_QUESTS,
  PRISONER_GOLD, WOUNDED_HEAL_SHARE, LORD_RANSOM, HOST_BONUS_CAP,
  DIPLOMACY_RULES, DIP_FACTIONS, RIVAL_DIPLOMACY_RULES, SKILLS, SKILL_MAX_RANK, COURTS, COURTSHIP_RULES,
  SIEGE_METHODS, FIEF_RULES, LETTER_CHARACTERS, LETTER_RULES,
  MAP_SPREAD, RECRUIT, TROOP_BRANCHES, TRAINING_RULES,
  FOODS, FOOD_RULES, GRAND_TOURNAMENT, FINALE_RULES, LADY_TALK,
  WEATHER_RULES, WEATHER_BY_LAND, WEATHER_CHANGE_CHANCE, PHASE_SIGHT,
  TRADE_RULES, TRADE_GOOD_MUL, CARAVAN_RULES, PROJECT_RULES, PROJECT_ORDER, RIVAL_EVENT_RULES,
  COMPANION_RULES, COMPANIONS, LORD_LOYALTY_RULES, EXECUTION_RULES, SLAY_RULES, SMALL_EVENT_RULES,
  OUTLAW_PARTIES, OUTLAW_RULES, BOAT_RULES, WAR_FLEET_RULES,
} from './campaignData.js';

const $ = (id) => document.getElementById(id);
const TAU = Math.PI * 2;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Screen box of an element in logical view pixels (works while the phone view is turned sideways).
function logicalRect(el) {
  const r = el.getBoundingClientRect();
  if (document.body.classList.contains('force-landscape')) {
    return { l: r.top, t: window.innerWidth - r.right, r: r.bottom, b: window.innerWidth - r.left };
  }
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
}
const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ------------------------------------------------------------ Map layout
const PAD_H = 0.14;
const S = MAP_SPREAD; // the whole land is spread out by this factor
// The map reaches east for the forest isle of Sylvanor and south for the snows of Normark.
// These edges are in base units; every world coordinate is multiplied by S.
const MAP_X0 = -520;
const MAP_X1 = 1080;
const MAP_Z0 = -650;
const MAP_Z1 = 700;
const MAP_W = (MAP_X1 - MAP_X0) * S; // painted ground plane size (x and z)
const MAP_D = (MAP_Z1 - MAP_Z0) * S;
const MAP_CENTER = new THREE.Vector3(((MAP_X0 + MAP_X1) / 2) * S, 0, ((MAP_Z0 + MAP_Z1) / 2) * S);
// The north-east desert of the Sultanate of Sahra, in world units.
const DESERT = { x: 620 * S, z: -465 * S, rx: 215 * S, rz: 175 * S, seed: 1.3 };
// The eastern sea, the forest island of Sylvanor in it, and the snowy south of Normark.
const SEA = { x: 735 * S, z: 100 * S, rx: 228 * S, rz: 300 * S, seed: 3.4, sea: true };
const FOREST_ISLE = { x: 775 * S, z: 100 * S, rx: 112 * S, rz: 180 * S, seed: 6.2 };
const SNOW = { x: 20 * S, z: 525 * S, rx: 400 * S, rz: 175 * S, seed: 5.6 };
// Lakes and the eastern sea. Each one has an uneven, natural outline.
const LAKES = [
  { x: -450 * S, z: -320 * S, rx: 70 * S, rz: 30 * S, seed: 2.1 }, // northern lake by Black Hill
  SEA, // the eastern sea by Port Blackwater, Aquari and the forest isle
  { x: 592 * S, z: -438 * S, rx: 15 * S, rz: 10 * S, seed: 4.7, oasis: true }, // oasis beside Qasr Sahra
];
// Land and water outlines: the radius changes gently all around, so no shape is a plain oval.
function edgeWobble(a, seed) {
  return 0.12 * Math.sin(3 * a + seed) + 0.07 * Math.sin(5 * a + seed * 2.1) + 0.045 * Math.sin(8 * a + seed * 3.7) + 0.022 * Math.sin(13 * a + seed * 5.3);
}
function inBlob(x, z, b, grow = 0) {
  const rx = b.rx + grow;
  const rz = b.rz + grow;
  if (rx <= 0 || rz <= 0) return false;
  const nx = (x - b.x) / rx;
  const nz = (z - b.z) / rz;
  const d = Math.hypot(nx, nz);
  if (d > 1.35) return false;
  return d < 1 + edgeWobble(Math.atan2(nz, nx), b.seed);
}
function inDesert(x, z, grow = 0) {
  return inBlob(x, z, DESERT, grow);
}
function inForestIsle(x, z, grow = 0) {
  return inBlob(x, z, FOREST_ISLE, grow);
}
function inSnow(x, z, grow = 0) {
  return inBlob(x, z, SNOW, grow);
}
// Open sea: water of the eastern sea that is not the forest island.
function inSeaWater(x, z) {
  return inBlob(x, z, SEA) && !inForestIsle(x, z, -6 * S);
}
// True for a point on the forest island (its settlements, war parties and camps).
function onIsland(x, z) {
  return inForestIsle(x, z, 16 * S);
}
// Two points lie on the same landmass (both on the forest isle, or both on the mainland).
function sameLand(x1, z1, x2, z2) {
  return onIsland(x1, z1) === onIsland(x2, z2);
}
// Trace the same outline on the painted ground. cx, cy, rx, ry are in canvas pixels.
function blobPath(g, cx, cy, rx, ry, seed, scale = 1, steps = 80) {
  g.beginPath();
  for (let i = 0; i <= steps; i += 1) {
    const a = (i / steps) * TAU;
    const r = (1 + edgeWobble(a, seed)) * scale;
    const x = cx + Math.cos(a) * rx * r;
    const y = cy + Math.sin(a) * ry * r;
    if (i === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}
const CAM_PITCH = THREE.MathUtils.degToRad(60);
const CAM_FOV = 32;
const CAM_HALF_Z = ((MAP_Z1 - MAP_Z0) / 2) * S; // camera view around the map centre, scaled with the map
const CAM_HALF_X = ((MAP_X1 - MAP_X0) / 2) * S;
const CAM_ZOOM_MAX = 3; // zoom 1 shows the whole map; zoomed in this far you see war parties clearly
const PLAY_BOUNDS = { minX: (MAP_X0 + 30) * S, maxX: (MAP_X1 - 30) * S, minZ: (MAP_Z0 + 25) * S, maxZ: (MAP_Z1 - 25) * S };
const DAY_LENGTH = 120; // seconds of travel for one full day
const CAMPAIGN_SPEEDS = [1, 2, 4]; // the ×1, ×2 and ×4 speed buttons on the map
const CHRONICLE_MAX_DAYS = 30; // days kept in the Summary panel
// Food is bought by kind (see FOODS): cheap kinds spoil fast, costly kinds keep for weeks.
const ENCOUNTER_RANGE = 3.6; // map units: warbands this close come to blows
const ENEMY_SIGHT_RANGE = 105; // enemy war parties are hidden beyond this distance from your riders
const SETTLEMENT_SIGHT_RANGE = 62; // your own towns and lords also spot parties this close
const SAVE_KEY = 'ironfield-campaign-v3';
const SAVE_VERSION = 3;
// Version of the rival castle garrison table. Older saves raise their rival town garrisons once.
const GARRISON_VERSION = 2;
const XP_LEVEL_BASE = 100; // experience for level 2
const XP_LEVEL_STEP = 60; // extra experience for each level after that
const TOURNAMENT_ENTRY = 20; // gold to enter a tournament
const TOURNAMENT_PRIZE = 300; // gold for winning all three rounds
const TOURNAMENT_ROUNDS = 3; // rounds 1 and 2 are melees; round 3 is a free-for-all
const MODEL_SCALE = 1.5; // map models and tokens are drawn this much bigger than on the old map
// Warband strength: riders are worth more than foot, archers a little more.
const UNIT_STRENGTH = { foot: 1, archer: 1.15, rider: 1.35 };
// Share of the foe's strength a warband needs before it looks for a fight. An outmatched
// warband keeps away from you; a stronger one rides at you and attacks.
const BOLDNESS = { lord: 0.8, captain: 0.9, raider: 1.0, outlaw: 0.95, ally: 0.9 };
const HUNT_RANGE = 20; // a warband that wants a fight rides at you inside this range
const AVOID_RANGE = 15; // an outmatched warband backs away from you inside this range
const RIVAL_RANGE = 28; // rival warbands close in on each other inside this range
const RIVAL_AVOID = 16; // and an outmatched rival backs away inside this range
const RIVAL_CLASH = 6.5; // rival warbands this close fight a skirmish on the map
const ALLY_REFIT_SHARE = 0.6; // your lord rides home to raise a new host when fewer men are left than this share
const ALLY_HUNT_RANGE = 55; // an allied kingdom's war party hunts a hostile warband only when it is this close; otherwise it raids
const PHASES = [[0.05, 'Night'], [0.22, 'Dawn'], [0.36, 'Morning'], [0.52, 'Midday'], [0.7, 'Afternoon'], [0.84, 'Dusk']];

function phaseName(t) {
  for (const [end, name] of PHASES) if (t < end) return name;
  return 'Night';
}

// Light and sky tint on the campaign map by time of day and by weather. Clear midday keeps
// the old bright look; night is dark blue; storms gray the sky, fog and light.
const MAP_LIGHT = {
  Dawn: { hemi: 1.0, sun: 1.5, sunColor: 0xffc79a, sky: 0xffd8c4, fog: 0xd8bba6, fogMul: [0.92, 0.95] },
  Morning: { hemi: 1.35, sun: 2.2, sunColor: 0xfff0d2, sky: 0xfffaf2, fog: 0xd9cdb2, fogMul: [1, 1] },
  Midday: { hemi: 1.48, sun: 2.5, sunColor: 0xfff0d2, sky: 0xffffff, fog: 0xd9cdb2, fogMul: [1, 1] },
  Afternoon: { hemi: 1.36, sun: 2.2, sunColor: 0xffe2b8, sky: 0xfff1dc, fog: 0xd9c7a8, fogMul: [1, 1] },
  Dusk: { hemi: 0.95, sun: 1.35, sunColor: 0xffb077, sky: 0xe9aa8a, fog: 0xc79a7e, fogMul: [0.95, 0.97] },
  Night: { hemi: 0.42, sun: 0.4, sunColor: 0x9db6ef, sky: 0x33477a, fog: 0x1e2a46, fogMul: [0.88, 0.92] },
};
const MAP_WEATHER = {
  clear: { hemi: 1, sun: 1, sky: 0xffffff, fog: 0xffffff, fogMul: [1, 1] },
  rain: { hemi: 0.82, sun: 0.72, sky: 0x8f9ba7, fog: 0x8f9aa4, fogMul: [0.92, 0.95] },
  snow: { hemi: 0.95, sun: 0.8, sky: 0xeaf0f5, fog: 0xe4eaf0, fogMul: [0.9, 0.93] },
  sandstorm: { hemi: 0.88, sun: 0.72, sky: 0xdba964, fog: 0xd2a463, fogMul: [0.7, 0.82] },
};

function skyTexture() {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 512;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0.0, '#2b5a99');
  grad.addColorStop(0.3, '#5f93c6');
  grad.addColorStop(0.48, '#cdd9d6');
  grad.addColorStop(0.54, '#f0ddb8');
  grad.addColorStop(0.68, '#dfcaa2');
  grad.addColorStop(1.0, '#c4af88');
  g.fillStyle = grad;
  g.fillRect(0, 0, 16, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Painted ground: grass, soft meadows, farm fields, the north-east desert and worn ground
// around each settlement. The top of the canvas is north.
function groundTexture() {
  const rand = makeRng(9001);
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 800;
  const g = c.getContext('2d');
  const px = (x) => ((x - MAP_X0 * S) / MAP_W) * 1024;
  const py = (z) => ((z - MAP_Z0 * S) / MAP_D) * 800;

  g.fillStyle = '#7b9851';
  g.fillRect(0, 0, 1024, 800);

  const washes = ['rgba(120,150,78,0.5)', 'rgba(148,160,86,0.42)', 'rgba(102,132,66,0.5)', 'rgba(170,160,96,0.3)', 'rgba(136,148,80,0.42)'];
  for (let i = 0; i < 165; i += 1) {
    const x = rand() * 1024;
    const y = rand() * 800;
    const r = 36 + rand() * 110;
    g.fillStyle = washes[(rand() * washes.length) | 0];
    g.beginPath();
    g.ellipse(x, y, r, r * (0.45 + rand() * 0.5), rand() * 3.14, 0, TAU);
    g.fill();
  }

  // Farm fields: soft rectangles in wheat and olive tones.
  const fields = ['rgba(205,184,104,0.5)', 'rgba(186,170,96,0.45)', 'rgba(160,172,88,0.45)', 'rgba(134,156,76,0.5)', 'rgba(214,196,120,0.38)'];
  for (let i = 0; i < 126; i += 1) {
    const x = 60 + rand() * 904;
    const y = 50 + rand() * 700;
    const w = 34 + rand() * 62;
    const h = 18 + rand() * 30;
    g.save();
    g.translate(x, y);
    g.rotate((rand() - 0.5) * 0.7);
    g.fillStyle = fields[(rand() * fields.length) | 0];
    g.fillRect(-w / 2, -h / 2, w, h);
    g.restore();
  }

  // Speckle grass dots.
  for (let i = 0; i < 10500; i += 1) {
    g.fillStyle = rand() > 0.5 ? 'rgba(162,182,106,0.25)' : 'rgba(84,110,56,0.25)';
    g.fillRect(rand() * 1024, rand() * 800, 2, 2);
  }

  // The north-east desert of Sahra: pale sand, dune bands and dry scrub.
  // Its outline is uneven, and soft outer layers fade the sand into the grass.
  {
    const dx = px(DESERT.x);
    const dy = py(DESERT.z);
    const drx = (DESERT.rx / MAP_W) * 1024 * 1.16;
    const dry = (DESERT.rz / MAP_D) * 800 * 1.16;
    for (let k = 8; k >= 1; k -= 1) {
      blobPath(g, dx, dy, drx, dry, DESERT.seed, 1 + k * 0.011);
      g.fillStyle = 'rgba(214,188,128,0.13)';
      g.fill();
    }
    blobPath(g, dx, dy, drx, dry, DESERT.seed, 1);
    g.fillStyle = 'rgba(214,188,128,0.9)';
    g.fill();
    g.save();
    blobPath(g, dx, dy, drx, dry, DESERT.seed, 1);
    g.clip();
    g.fillStyle = 'rgba(214,188,128,0.9)';
    g.fillRect(0, 0, 1024, 800);
    const sandTones = ['rgba(236,214,158,0.55)', 'rgba(196,164,102,0.5)', 'rgba(224,198,138,0.5)', 'rgba(182,148,90,0.42)'];
    for (let i = 0; i < 170; i += 1) {
      const x = rand() * 1024;
      const y = rand() * 800;
      const r = 18 + rand() * 70;
      g.fillStyle = sandTones[(rand() * sandTones.length) | 0];
      g.beginPath();
      g.ellipse(x, y, r, r * (0.22 + rand() * 0.3), (rand() - 0.5) * 0.5, 0, TAU);
      g.fill();
    }
    // Sand ridges like dune crests.
    g.strokeStyle = 'rgba(168,134,80,0.35)';
    g.lineWidth = 2;
    for (let i = 0; i < 80; i += 1) {
      const x = rand() * 1024;
      const y = rand() * 800;
      const w = 18 + rand() * 44;
      g.beginPath();
      g.moveTo(x - w / 2, y);
      g.quadraticCurveTo(x, y - w * 0.24, x + w / 2, y);
      g.stroke();
    }
    // Dry scrub dots.
    for (let i = 0; i < 700; i += 1) {
      g.fillStyle = rand() > 0.5 ? 'rgba(146,134,86,0.4)' : 'rgba(120,132,78,0.32)';
      g.fillRect(rand() * 1024, rand() * 800, 2, 2);
    }
    g.restore();
  }

  // The snowy south of Normark: white snow, soft drifts and blue ice tarns.
  {
    const sx = px(SNOW.x);
    const sy = py(SNOW.z);
    const srx = (SNOW.rx / MAP_W) * 1024 * 1.14;
    const sry = (SNOW.rz / MAP_D) * 800 * 1.14;
    for (let k = 8; k >= 1; k -= 1) {
      blobPath(g, sx, sy, srx, sry, SNOW.seed, 1 + k * 0.011);
      g.fillStyle = 'rgba(232,240,246,0.14)';
      g.fill();
    }
    blobPath(g, sx, sy, srx, sry, SNOW.seed, 1);
    g.fillStyle = 'rgba(232,240,246,0.94)';
    g.fill();
    g.save();
    blobPath(g, sx, sy, srx, sry, SNOW.seed, 1);
    g.clip();
    g.fillStyle = 'rgba(232,240,246,0.94)';
    g.fillRect(0, 0, 1024, 800);
    const snowTones = ['rgba(255,255,255,0.5)', 'rgba(206,222,234,0.5)', 'rgba(190,212,228,0.42)', 'rgba(178,204,222,0.35)'];
    for (let i = 0; i < 150; i += 1) {
      const x = rand() * 1024;
      const y = rand() * 800;
      const r = 16 + rand() * 64;
      g.fillStyle = snowTones[(rand() * snowTones.length) | 0];
      g.beginPath();
      g.ellipse(x, y, r, r * (0.28 + rand() * 0.32), (rand() - 0.5) * 0.5, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 22; i += 1) {
      const x = rand() * 1024;
      const y = rand() * 800;
      const r = 10 + rand() * 34;
      g.fillStyle = 'rgba(150,190,214,0.55)';
      g.beginPath();
      g.ellipse(x, y, r, r * (0.4 + rand() * 0.3), rand() * 3.14, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 900; i += 1) {
      g.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.55)' : 'rgba(196,214,228,0.4)';
      g.fillRect(rand() * 1024, rand() * 800, 2, 2);
    }
    g.restore();
  }

  // Worn ground around each settlement.
  for (const s of SETTLEMENTS) {
    const x = px(s.x);
    const y = py(s.z);
    const r = s.kind === 'town' ? 84 : 44;
    const grad = g.createRadialGradient(x, y, 2, x, y, r);
    grad.addColorStop(0, 'rgba(178,156,110,0.75)');
    grad.addColorStop(0.6, 'rgba(170,150,102,0.4)');
    grad.addColorStop(1, 'rgba(170,150,102,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
  }

  // Lakes, the eastern sea and the oasis: sand shores, shallow water and a deeper middle.
  for (const l of LAKES) {
    const lx = px(l.x);
    const ly = py(l.z);
    const lrx = (l.rx / MAP_W) * 1024;
    const lry = (l.rz / MAP_D) * 800;
    const shore = l.oasis ? 'rgba(222,200,146,0.85)' : 'rgba(199,182,137,0.88)';
    const shallow = l.oasis ? 'rgba(88,178,165,0.92)' : 'rgba(112,166,193,0.93)';
    const deep = l.oasis ? 'rgba(47,143,138,0.96)' : 'rgba(77,134,168,0.96)';
    const rim = l.sea ? 1.16 : (l.oasis ? 1.32 : 1.2);
    blobPath(g, lx, ly, lrx, lry, l.seed, rim);
    g.fillStyle = shore;
    g.fill();
    blobPath(g, lx, ly, lrx, lry, l.seed, 1);
    g.fillStyle = shallow;
    g.fill();
    blobPath(g, lx, ly, lrx, lry, l.seed, 0.78);
    g.fillStyle = deep;
    g.fill();
    // Small wave marks on the water.
    g.save();
    blobPath(g, lx, ly, lrx, lry, l.seed, 0.94);
    g.clip();
    const wr = makeRng(4100 + Math.round(l.x));
    g.lineCap = 'round';
    const waves = l.oasis ? 5 : Math.round((lrx * lry) / 90) + 12;
    for (let i = 0; i < waves; i += 1) {
      const wx = lx + (wr() - 0.5) * lrx * 2.1;
      const wy = ly + (wr() - 0.5) * lry * 2.1;
      const ww = 6 + wr() * 16;
      g.strokeStyle = 'rgba(214,235,242,0.22)';
      g.lineWidth = 1 + wr();
      g.beginPath();
      g.moveTo(wx - ww / 2, wy);
      g.quadraticCurveTo(wx, wy - ww * 0.22, wx + ww / 2, wy);
      g.stroke();
    }
    g.restore();
  }

  // The forest island of Sylvanor: pale shore, deep green forest floor and tree clumps.
  {
    const ix = px(FOREST_ISLE.x);
    const iy = py(FOREST_ISLE.z);
    const irx = (FOREST_ISLE.rx / MAP_W) * 1024;
    const iry = (FOREST_ISLE.rz / MAP_D) * 800;
    blobPath(g, ix, iy, irx, iry, FOREST_ISLE.seed, 1.09);
    g.fillStyle = 'rgba(206,190,148,0.95)';
    g.fill();
    blobPath(g, ix, iy, irx, iry, FOREST_ISLE.seed, 1);
    g.fillStyle = '#4e7a3f';
    g.fill();
    g.save();
    blobPath(g, ix, iy, irx, iry, FOREST_ISLE.seed, 0.98);
    g.clip();
    const forestTones = ['rgba(92,134,66,0.6)', 'rgba(58,98,52,0.55)', 'rgba(116,150,74,0.45)', 'rgba(44,82,46,0.5)'];
    for (let i = 0; i < 150; i += 1) {
      const x = ix + (rand() - 0.5) * irx * 2.2;
      const y = iy + (rand() - 0.5) * iry * 2.2;
      const r = 8 + rand() * 30;
      g.fillStyle = forestTones[(rand() * forestTones.length) | 0];
      g.beginPath();
      g.ellipse(x, y, r, r * (0.5 + rand() * 0.4), rand() * 3.14, 0, TAU);
      g.fill();
    }
    for (let i = 0; i < 500; i += 1) {
      g.fillStyle = rand() > 0.5 ? 'rgba(140,176,96,0.4)' : 'rgba(36,70,40,0.4)';
      g.fillRect(ix + (rand() - 0.5) * irx * 2, iy + (rand() - 0.5) * iry * 2, 2, 2);
    }
    g.restore();
    // Worn ground around the island settlements sits on top of the forest floor.
    for (const s of SETTLEMENTS) {
      if (!onIsland(s.x, s.z)) continue;
      const x = px(s.x);
      const y = py(s.z);
      const r = s.kind === 'town' ? 84 : 44;
      const grad = g.createRadialGradient(x, y, 2, x, y, r);
      grad.addColorStop(0, 'rgba(178,156,110,0.75)');
      grad.addColorStop(0.6, 'rgba(170,150,102,0.4)');
      grad.addColorStop(1, 'rgba(170,150,102,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ------------------------------------------------------------ Campaign
export function createCampaign(opts = {}) {
  const audio = opts.audio || null;
  const sfxc = (name, ...args) => {
    if (audio && typeof audio[name] === 'function') audio[name](...args);
  };
  const canvas = opts.canvas || $('game');
  let travelStepT = 0;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd9cdb2, 1500 * S, 3400 * S);
  const camera = new THREE.PerspectiveCamera(CAM_FOV, 1, 40, 7200 * S);
  // Map view: zoom in and pan to look at a part of the map. Zoom 1 shows the whole map.
  let camZoom = 1;
  const camFocus = { x: MAP_CENTER.x, z: MAP_CENTER.z };
  let viewHalfX = CAM_HALF_X;
  let viewHalfZ = CAM_HALF_Z;

  const fallbackFaction = FACTIONS[PLAYER_FACTION] || Object.values(FACTIONS)[0];
  const places = SETTLEMENTS.map((s) => ({
    ...s,
    owner: s.faction,
    factionDef: FACTIONS[s.faction] || fallbackFaction,
    radius: s.kind === 'town' ? 7.0 : 4.0,
    raidedDay: 0,
    captured: false,
    lord: null, // a Grey village granted to one of your lords (his to tax and care for)
    flagMesh: null,
    offers: [], // town contract board
    dungeon: [], // captured lords and captains locked up in this town (capitals only)
    projects: {}, // settlement upgrades built here: id → level (see PROJECT_RULES)
    build: null, // upgrade under construction: { id, level, daysLeft }
    prices: rollGoodPrices(), // daily local price factor for each trade good
    // Grey settlements hold a militia that grows each few days. Enemy settlements hold
    // their defense force (a village militia or a capital garrison).
    garrison: s.faction === PLAYER_FACTION
      ? { foot: SETTLEMENT_RULES[s.kind].garrison, archer: 0, rider: 0 }
      : (s.kind === 'town' ? capitalGarrisonFor(s.faction) : { ...(VILLAGE_MILITIA[s.faction] || VILLAGE_MILITIA.atland) }),
  }));
  const byId = new Map(places.map((p) => [p.id, p]));

  // ---------- Sky and light
  // The sky color, fog and lights change with the time of day and the weather.
  const skyMat = new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4300 * S, 24, 16), skyMat);
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xdce9ff, 0x7d6a45, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.2);
  sun.position.set(-420, 500, 300);
  scene.add(sun);

  // ---------- Weather effects
  // Rain, snow or sand drifting over the land in view: one instanced mesh reused for all.
  const WEATHER_FX_MAX = 640;
  const weatherFxMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, fog: false });
  const weatherFx = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), weatherFxMat, WEATHER_FX_MAX);
  weatherFx.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  weatherFx.frustumCulled = false;
  weatherFx.visible = false;
  scene.add(weatherFx);
  const weatherSeeds = [];
  {
    const r = makeRng(7711);
    for (let i = 0; i < WEATHER_FX_MAX; i += 1) {
      weatherSeeds.push({ x: (r() - 0.5) * 2, y: r(), z: (r() - 0.5) * 2, s: 0.5 + r(), p: r() * TAU });
    }
  }
  const weatherDummy = new THREE.Object3D();
  const weatherColor = new THREE.Color();
  let lastWeatherLook = '';
  let fogBaseNear = 1500 * S;
  let fogBaseFar = 3400 * S;

  // ---------- Ground
  // Draw order for the flat map layers: base ground, then painted ground, then roads.
  // The layers never share a depth, so they cannot flicker against each other when the map pans.
  const baseGround = new THREE.Mesh(new THREE.PlaneGeometry(3800 * S, 3800 * S), new THREE.MeshLambertMaterial({ color: 0x789650 }));
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.set(MAP_CENTER.x, -0.08, MAP_CENTER.z);
  baseGround.renderOrder = -3;
  scene.add(baseGround);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W, MAP_D), new THREE.MeshLambertMaterial({ map: groundTexture() }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(MAP_CENTER.x, 0, MAP_CENTER.z);
  ground.renderOrder = -2;
  scene.add(ground);

  // ---------- Roads
  // Roads are painted over the ground without a depth test, before the map models.
  const roadPts = [];
  const roadMat = new THREE.MeshBasicMaterial({ color: 0xc4ad7e, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  for (let r = 0; r < ROADS.length; r += 1) {
    const a = byId.get(ROADS[r][0]);
    const b = byId.get(ROADS[r][1]);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const bend = ((r % 2 ? 1 : -1) * (0.055 + ((r * 37) % 9) * 0.007)) * len;
    const cx = (a.x + b.x) / 2 + nx * bend;
    const cz = (a.z + b.z) / 2 + nz * bend;
    const SEG = 30;
    const HALF = 0.9;
    const pos = [];
    const idx = [];
    for (let i = 0; i <= SEG; i += 1) {
      const t = i / SEG;
      const u = 1 - t;
      const x = u * u * a.x + 2 * u * t * cx + t * t * b.x;
      const z = u * u * a.z + 2 * u * t * cz + t * t * b.z;
      const tx = 2 * u * (cx - a.x) + 2 * t * (b.x - cx);
      const tz = 2 * u * (cz - a.z) + 2 * t * (b.z - cz);
      const tl = Math.hypot(tx, tz) || 1;
      const ox = (-tz / tl) * HALF;
      const oz = (tx / tl) * HALF;
      pos.push(x + ox, 0.035, z + oz, x - ox, 0.035, z - oz);
      roadPts.push({ x, z });
      if (i < SEG) {
        // Roads stop at the water's edge instead of running over it.
        const tm = (i + 0.5) / SEG;
        const um = 1 - tm;
        const mx = um * um * a.x + 2 * um * tm * cx + tm * tm * b.x;
        const mz = um * um * a.z + 2 * um * tm * cz + tm * tm * b.z;
        if (!LAKES.some((l) => inBlob(mx, mz, l, 1.5))) {
          const k = i * 2;
          idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx);
    const road = new THREE.Mesh(geo, roadMat);
    road.renderOrder = -1;
    scene.add(road);
  }

  // ---------- Mountains behind Azarath, low hills along the far edges
  const hRand = makeRng(555);
  const hills = [];
  for (let i = 0; i < 26; i += 1) {
    hills.push({ x: (-540 + i * 62 + (hRand() - 0.5) * 24) * S, z: (674 + hRand() * 18) * S, r: (24 + hRand() * 16) * S, h: (10 + hRand() * 12) * 0.8 });
  }
  for (let i = 0; i < 9; i += 1) {
    hills.push({ x: (-505 - hRand() * 33) * S, z: (-300 + i * 75 + hRand() * 20) * S, r: (32 + hRand() * 18) * S, h: (10 + hRand() * 11) * 0.8 });
  }
  for (let i = 0; i < 5; i += 1) {
    hills.push({ x: (110 + i * 66 + hRand() * 15) * S, z: (668 + hRand() * 14) * S, r: (22 + hRand() * 12) * S, h: (8 + hRand() * 7) * 0.8 });
  }
  const mountains = [];
  for (let i = 0; i < 16; i += 1) {
    mountains.push({
      x: (-300 + i * 40 + (hRand() - 0.5) * 18) * S,
      z: (-362 - hRand() * 22) * S,
      r: (18 + hRand() * 11) * S,
      h: 34 + hRand() * 22,
      rot: hRand() * 6,
    });
  }
  // Snow peaks along the south edge of Normark.
  for (let i = 0; i < 14; i += 1) {
    mountains.push({
      x: (-430 + i * 66 + (hRand() - 0.5) * 22) * S,
      z: (652 + hRand() * 20) * S,
      r: (16 + hRand() * 10) * S,
      h: 30 + hRand() * 20,
      rot: hRand() * 6,
    });
  }
  {
    const hillInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(1, 1, 7),
      new THREE.MeshLambertMaterial({ color: 0x6f8a66, flatShading: true }),
      hills.length
    );
    const dummy = new THREE.Object3D();
    hills.forEach((hl, i) => {
      dummy.position.set(hl.x, hl.h / 2 - 0.2, hl.z);
      dummy.rotation.set(0, hRand() * 6, 0);
      dummy.scale.set(hl.r, hl.h, hl.r * (0.75 + hRand() * 0.4));
      dummy.updateMatrix();
      hillInst.setMatrixAt(i, dummy.matrix);
    });
    hillInst.instanceMatrix.needsUpdate = true;
    scene.add(hillInst);

    const rockMat = new THREE.MeshLambertMaterial({ color: 0x8f938c, flatShading: true });
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xf2f3ef, flatShading: true });
    const footMat = new THREE.MeshLambertMaterial({ color: 0x5f7259, flatShading: true });
    const rockInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), rockMat, mountains.length);
    const snowInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), snowMat, mountains.length);
    const footInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), footMat, mountains.length);
    mountains.forEach((mt, i) => {
      dummy.position.set(mt.x, mt.h / 2 - 0.3, mt.z);
      dummy.rotation.set(0, mt.rot, 0);
      dummy.scale.set(mt.r, mt.h, mt.r * 0.9);
      dummy.updateMatrix();
      rockInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(mt.x, mt.h * 0.3, mt.z);
      dummy.scale.set(mt.r * 1.28, mt.h * 0.6, mt.r * 1.16);
      dummy.updateMatrix();
      footInst.setMatrixAt(i, dummy.matrix);
      dummy.position.set(mt.x, mt.h * 0.78, mt.z);
      dummy.scale.set(mt.r * 0.34, mt.h * 0.44, mt.r * 0.31);
      dummy.updateMatrix();
      snowInst.setMatrixAt(i, dummy.matrix);
    });
    for (const m of [footInst, rockInst, snowInst]) {
      m.instanceMatrix.needsUpdate = true;
      scene.add(m);
    }
  }

  // ---------- Sand dunes through the Sahra desert
  {
    const duneRand = makeRng(7771);
    const dunes = [];
    const dcx = DESERT.x / S;
    const dcz = DESERT.z / S;
    for (let i = 0; i < 120 && dunes.length < 24; i += 1) {
      const a = duneRand() * TAU;
      const rr = Math.sqrt(duneRand()) * 0.86;
      const x = (dcx + Math.cos(a) * 215 * rr) * S;
      const z = (dcz + Math.sin(a) * 175 * rr) * S;
      if (!inDesert(x, z, -24 * S)) continue;
      if (places.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + 18)) continue;
      if (LAKES.some((l) => inBlob(x, z, l, 10))) continue;
      if (roadPts.some((pt) => Math.hypot(x - pt.x, z - pt.z) < 7)) continue;
      dunes.push({ x, z, r: (9 + duneRand() * 11) * S, h: 2.2 + duneRand() * 3.0, rot: duneRand() * 6 });
    }
    const duneMat = new THREE.MeshLambertMaterial({ color: 0xdcbe80, flatShading: true });
    const duneInst = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 8), duneMat, Math.max(1, dunes.length));
    const dummy = new THREE.Object3D();
    dunes.forEach((dn, i) => {
      dummy.position.set(dn.x, dn.h / 2 - 0.15, dn.z);
      dummy.rotation.set(0, dn.rot, 0);
      dummy.scale.set(dn.r, dn.h, dn.r * 0.6);
      dummy.updateMatrix();
      duneInst.setMatrixAt(i, dummy.matrix);
    });
    duneInst.count = dunes.length;
    duneInst.instanceMatrix.needsUpdate = true;
    scene.add(duneInst);
  }

  // ---------- Trees
  const tRand = makeRng(20261);
  const trees = [];
  const treeOk = (x, z, margin = 0) => {
    if (x < (MAP_X0 + 5) * S || x > (MAP_X1 - 5) * S || z < (MAP_Z0 + 5) * S || z > (MAP_Z1 - 5) * S) return false;
    if (inDesert(x, z, -18 * S)) return false;
    for (const p of places) if (Math.hypot(x - p.x, z - p.z) < p.radius + 6.3 + margin) return false;
    for (const pt of roadPts) if (Math.hypot(x - pt.x, z - pt.z) < 3.3) return false;
    for (const l of LAKES) if (inBlob(x, z, l, 5) && !inForestIsle(x, z, -10 * S)) return false;
    for (const hl of hills) if (Math.hypot(x - hl.x, z - hl.z) < hl.r + 1.5) return false;
    for (const mt of mountains) if (Math.hypot(x - mt.x, z - mt.z) < mt.r * 1.3 + 3) return false;
    return true;
  };
  const addTree = (x, z) => {
    if (trees.length >= 3400 || !treeOk(x, z)) return;
    const isPine = inSnow(x, z, -10 * S) ? true : tRand() > 0.42;
    trees.push({ x, z, isPine, h: (isPine ? 3.3 + tRand() * 2.6 : 2.9 + tRand() * 2.2) * 1.35, rot: tRand() * 6 });
  };
  const treeSpanX = (MAP_X1 - MAP_X0 - 90) * S;
  const treeSpanZ = (MAP_Z1 - MAP_Z0 - 90) * S;
  for (let c = 0; c < 320; c += 1) {
    const cx = (MAP_X0 + 45) * S + tRand() * treeSpanX;
    const cz = (MAP_Z0 + 45) * S + tRand() * treeSpanZ;
    if (!treeOk(cx, cz, 4.5)) continue;
    const n = 4 + Math.floor(tRand() * 6);
    for (let i = 0; i < n; i += 1) addTree(cx + (tRand() - 0.5) * 50, cz + (tRand() - 0.5) * 44);
  }
  for (let i = 0; i < 1300; i += 1) addTree((MAP_X0 + 45) * S + tRand() * treeSpanX, (MAP_Z0 + 45) * S + tRand() * treeSpanZ);
  // Dense woods on the Sylvanor isle.
  for (let c = 0; c < 60; c += 1) {
    const cx = FOREST_ISLE.x + (tRand() - 0.5) * FOREST_ISLE.rx * 1.4;
    const cz = FOREST_ISLE.z + (tRand() - 0.5) * FOREST_ISLE.rz * 1.4;
    if (!treeOk(cx, cz, 3.5)) continue;
    const n = 4 + Math.floor(tRand() * 5);
    for (let i = 0; i < n; i += 1) addTree(cx + (tRand() - 0.5) * 40, cz + (tRand() - 0.5) * 36);
  }
  {
    const pineCount = trees.filter((t) => t.isPine).length;
    const leafCount = trees.length - pineCount;
    const trunkInst = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.28, 1, 6), new THREE.MeshLambertMaterial({ color: 0x4a3524 }), trees.length);
    const pineMat = new THREE.MeshLambertMaterial({ color: 0x315a33 });
    const coneGeo = new THREE.ConeGeometry(1, 1, 6);
    const pineLow = new THREE.InstancedMesh(coneGeo, pineMat, Math.max(1, pineCount));
    const pineHigh = new THREE.InstancedMesh(coneGeo, pineMat, Math.max(1, pineCount));
    const leafInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x557a36 }), Math.max(1, leafCount));
    const dummy = new THREE.Object3D();
    let pi = 0;
    let li = 0;
    trees.forEach((t, i) => {
      const h = t.h;
      dummy.position.set(t.x, h * 0.2, t.z);
      dummy.rotation.set(0, t.rot, 0);
      dummy.scale.set(h * 0.24, h * 0.42, h * 0.24);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      if (t.isPine) {
        dummy.position.set(t.x, h * 0.52, t.z);
        dummy.rotation.set(0, t.rot, 0);
        dummy.scale.set(h * 0.34, h * 0.55, h * 0.34);
        dummy.updateMatrix();
        pineLow.setMatrixAt(pi, dummy.matrix);
        dummy.position.set(t.x, h * 0.83, t.z);
        dummy.scale.set(h * 0.24, h * 0.42, h * 0.24);
        dummy.updateMatrix();
        pineHigh.setMatrixAt(pi, dummy.matrix);
        pi += 1;
      } else {
        dummy.position.set(t.x, h * 0.74, t.z);
        dummy.rotation.set(tRand(), t.rot, tRand());
        dummy.scale.set(h * 0.33, h * 0.35, h * 0.33);
        dummy.updateMatrix();
        leafInst.setMatrixAt(li, dummy.matrix);
        li += 1;
      }
    });
    pineLow.count = pineCount;
    pineHigh.count = pineCount;
    leafInst.count = leafCount;
    for (const m of [trunkInst, pineLow, pineHigh, leafInst]) {
      m.instanceMatrix.needsUpdate = true;
      scene.add(m);
    }
  }

  // ---------- Settlements
  const G_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  const G_CONE4 = new THREE.ConeGeometry(0.7071, 1, 4).toNonIndexed();
  const G_CYL = new THREE.CylinderGeometry(1, 1, 1, 18).toNonIndexed();
  const _m = new THREE.Matrix4();
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  const _p = new THREE.Vector3();
  const _s = new THREE.Vector3();
  function bakeSpecs(parent, specs) {
    const buckets = new Map();
    for (const sp of specs) {
      const geo = sp.geo.clone();
      _e.set(sp.rx, sp.ry, sp.rz);
      _q.setFromEuler(_e);
      _p.set(sp.x, sp.y, sp.z);
      _s.set(sp.sx, sp.sy, sp.sz);
      _m.compose(_p, _q, _s);
      geo.applyMatrix4(_m);
      let arr = buckets.get(sp.mat);
      if (!arr) {
        arr = [];
        buckets.set(sp.mat, arr);
      }
      arr.push(geo);
    }
    for (const [mat, arr] of buckets) {
      const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
      if (merged) parent.add(new THREE.Mesh(merged, mat));
    }
  }

  const houseWallMats = [0xd8c8a4, 0xc6b28c, 0xe0d2b4].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  const roofMats = [0x8a4a34, 0x7a5a3a, 0x6f4a3c, 0x9a6a3f, 0x5c5148].map((c) => new THREE.MeshLambertMaterial({ color: c }));
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xcfc3a4 });
  const stoneDarkMat = new THREE.MeshLambertMaterial({ color: 0x9a8f78 });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x5a4028 });
  const dirtMat = new THREE.MeshLambertMaterial({ color: 0xb29d74 });
  const goldMat = new THREE.MeshLambertMaterial({ color: 0xd7b25c });
  const deepCache = new Map();
  const roofFor = (f) => {
    if (!deepCache.has(f)) deepCache.set(f, new THREE.MeshLambertMaterial({ color: f.deep }));
    return deepCache.get(f);
  };

  // Painted faction flags, drawn once per faction. The emblem and field come from FACTIONS.
  const flagCanvasCache = new Map();
  const flagUrlCache = new Map();
  const flagMatCache = new Map();
  function flagCanvas(f) {
    if (flagCanvasCache.has(f)) return flagCanvasCache.get(f);
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 96;
    const g = c.getContext('2d');
    const emblem = f.emblem || 'none';
    if (emblem === 'raven') {
      // Red field with a black raven in flight.
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
      g.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      g.lineWidth = 6;
      g.strokeRect(3, 3, 154, 90);
      g.fillStyle = f.deep;
      // wings
      g.beginPath();
      g.moveTo(78, 46); g.lineTo(20, 16); g.lineTo(40, 38); g.lineTo(26, 44); g.lineTo(66, 58);
      g.closePath(); g.fill();
      g.beginPath();
      g.moveTo(86, 46); g.lineTo(144, 16); g.lineTo(124, 38); g.lineTo(138, 44); g.lineTo(98, 58);
      g.closePath(); g.fill();
      // tail
      g.beginPath();
      g.moveTo(68, 58); g.lineTo(46, 78); g.lineTo(62, 74); g.lineTo(72, 84); g.lineTo(80, 64);
      g.closePath(); g.fill();
      // body, head, beak
      g.beginPath(); g.ellipse(82, 54, 17, 13, 0, 0, TAU); g.fill();
      g.beginPath(); g.arc(100, 43, 10, 0, TAU); g.fill();
      g.beginPath(); g.moveTo(107, 39); g.lineTo(130, 46); g.lineTo(108, 50); g.closePath(); g.fill();
      g.fillStyle = '#f4ead2';
      g.beginPath(); g.arc(103, 41, 2.2, 0, TAU); g.fill();
    } else if (emblem === 'kraken') {
      // Light blue and white field with a navy kraken.
      g.fillStyle = '#f6f4ec';
      g.fillRect(0, 0, 160, 96);
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 24);
      g.fillRect(0, 72, 160, 24);
      g.strokeStyle = f.deep;
      g.lineCap = 'round';
      g.lineWidth = 7;
      // tentacles
      g.beginPath(); g.moveTo(72, 50); g.bezierCurveTo(52, 58, 48, 72, 28, 72); g.stroke();
      g.beginPath(); g.moveTo(88, 50); g.bezierCurveTo(108, 58, 112, 72, 132, 72); g.stroke();
      g.beginPath(); g.moveTo(77, 52); g.bezierCurveTo(68, 64, 74, 74, 56, 84); g.stroke();
      g.beginPath(); g.moveTo(83, 52); g.bezierCurveTo(92, 64, 86, 74, 104, 84); g.stroke();
      // mantle
      g.fillStyle = f.deep;
      g.beginPath(); g.ellipse(80, 36, 15, 21, 0, 0, TAU); g.fill();
      g.fillStyle = '#f6f4ec';
      g.beginPath(); g.arc(73, 34, 3.4, 0, TAU); g.fill();
      g.beginPath(); g.arc(87, 34, 3.4, 0, TAU); g.fill();
      g.fillStyle = f.deep;
      g.beginPath(); g.arc(73, 34, 1.6, 0, TAU); g.fill();
      g.beginPath(); g.arc(87, 34, 1.6, 0, TAU); g.fill();
    } else if (emblem === 'volcano') {
      // Orange field with a red volcano and hot lava streams.
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
      g.fillStyle = '#b3271c';
      g.beginPath();
      g.moveTo(16, 86); g.lineTo(58, 38); g.lineTo(72, 24); g.lineTo(82, 36); g.lineTo(90, 40);
      g.lineTo(98, 28); g.lineTo(112, 38); g.lineTo(144, 86);
      g.closePath(); g.fill();
      g.fillStyle = f.deep;
      g.beginPath();
      g.moveTo(16, 86); g.lineTo(58, 38); g.lineTo(72, 24); g.lineTo(82, 36); g.lineTo(86, 86);
      g.closePath(); g.fill();
      g.strokeStyle = '#ffb347';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(85, 42); g.bezierCurveTo(88, 54, 79, 62, 82, 78); g.stroke();
      g.beginPath(); g.moveTo(91, 43); g.bezierCurveTo(100, 54, 106, 64, 114, 80); g.stroke();
    } else if (emblem === 'sun') {
      // Purple field with a gold sun and long rays.
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
      g.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      g.lineWidth = 6;
      g.strokeRect(3, 3, 154, 90);
      g.fillStyle = '#f2c14e';
      g.beginPath(); g.arc(80, 48, 16, 0, TAU); g.fill();
      g.strokeStyle = '#f2c14e';
      g.lineCap = 'round';
      g.lineWidth = 5;
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * TAU;
        const len = i % 2 ? 23 : 32;
        g.beginPath();
        g.moveTo(80 + Math.cos(a) * 21, 48 + Math.sin(a) * 21);
        g.lineTo(80 + Math.cos(a) * len, 48 + Math.sin(a) * len);
        g.stroke();
      }
      g.fillStyle = f.deep;
      g.beginPath(); g.arc(80, 48, 8, 0, TAU); g.fill();
    } else if (emblem === 'tree') {
      // Green field with a gold oak tree.
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
      g.strokeStyle = 'rgba(0, 0, 0, 0.4)';
      g.lineWidth = 6;
      g.strokeRect(3, 3, 154, 90);
      g.fillStyle = '#6b4a2a';
      g.fillRect(74, 56, 12, 26);
      g.fillStyle = '#e2c15e';
      for (const [cx2, cy2, r] of [[80, 40, 20], [62, 50, 14], [98, 50, 14], [70, 30, 13], [90, 30, 13]]) {
        g.beginPath();
        g.arc(cx2, cy2, r, 0, TAU);
        g.fill();
      }
      g.fillStyle = f.deep;
      g.beginPath();
      g.arc(80, 42, 5, 0, TAU);
      g.fill();
    } else if (emblem === 'snowflake') {
      // Ice-blue field with a white snowflake.
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.lineWidth = 4;
      g.strokeRect(5, 5, 150, 86);
      g.strokeStyle = '#f4f9fc';
      g.lineCap = 'round';
      g.lineWidth = 6;
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * TAU;
        g.beginPath();
        g.moveTo(80, 48);
        g.lineTo(80 + Math.cos(a) * 30, 48 + Math.sin(a) * 30);
        g.stroke();
        for (const s of [-0.6, 0.6]) {
          g.beginPath();
          g.moveTo(80 + Math.cos(a) * 19, 48 + Math.sin(a) * 19);
          g.lineTo(80 + Math.cos(a + s) * 27, 48 + Math.sin(a + s) * 27);
          g.stroke();
        }
      }
      g.fillStyle = f.deep;
      g.beginPath();
      g.arc(80, 48, 6, 0, TAU);
      g.fill();
    } else {
      g.fillStyle = f.color;
      g.fillRect(0, 0, 160, 96);
    }
    flagCanvasCache.set(f, c);
    return c;
  }
  const flagUrl = (f) => {
    if (!flagUrlCache.has(f)) flagUrlCache.set(f, flagCanvas(f).toDataURL());
    return flagUrlCache.get(f);
  };
  const flagMatFor = (f) => {
    if (!flagMatCache.has(f)) {
      const tex = new THREE.CanvasTexture(flagCanvas(f));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      flagMatCache.set(f, new THREE.MeshLambertMaterial({ map: tex }));
    }
    return flagMatCache.get(f);
  };
  const flags = [];

  function makePlaceModel(s) {
    const rng = makeRng(hashStr(s.id));
    const f = s.factionDef;
    const town = s.kind === 'town';
    const R = town ? 4.7 : 2.7;
    const g = new THREE.Group();
    g.position.set(s.x, 0, s.z);
    g.scale.setScalar(MODEL_SCALE);
    const specs = [];
    const add = (geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) => specs.push({ geo, mat, sx, sy, sz, x, y, z, rx, ry, rz });

    add(G_CYL, dirtMat, R, PAD_H, R, 0, PAD_H / 2, 0);
    if (town) {
      // Every capital is a castle: curtain wall with battlements, corner towers,
      // a gatehouse facing south and a keep with a tall tower inside.
      const WALL_R = 4.18;
      const wallLen = 2 * WALL_R * Math.sin(TAU / 24) + 0.08;
      for (let i = 0; i < 12; i += 1) {
        const a = (i / 12) * TAU;
        if (i === 3) continue; // the gatehouse stands on the south side
        const wx = Math.cos(a) * WALL_R;
        const wz = Math.sin(a) * WALL_R;
        add(G_BOX, stoneDarkMat, 0.46, 1.0, wallLen, wx, PAD_H + 0.5, wz, 0, -a);
        // Merlons on top of the wall.
        const tx = -Math.sin(a);
        const tz = Math.cos(a);
        for (const off of [-0.55, 0.55]) {
          add(G_BOX, stoneMat, 0.5, 0.26, 0.24, wx + tx * off, PAD_H + 1.13, wz + tz * off, 0, -a);
        }
      }
      // Corner towers at east, west and north.
      for (const i of [0, 6, 9]) {
        const a = (i / 12) * TAU;
        const gx = Math.cos(a) * WALL_R;
        const gz = Math.sin(a) * WALL_R;
        add(G_CYL, stoneMat, 0.84, 1.75, 0.84, gx, PAD_H + 0.875, gz);
        add(G_CYL, stoneDarkMat, 0.98, 0.28, 0.98, gx, PAD_H + 1.85, gz);
        add(G_CONE4, roofFor(f), 1.34, 0.9, 1.34, gx, PAD_H + 1.99 + 0.45, gz, 0, Math.PI / 4);
      }
      // Gatehouse on the south wall: two towers around a wooden gate.
      for (const gx of [-0.8, 0.8]) {
        add(G_CYL, stoneMat, 0.62, 1.6, 0.62, gx, PAD_H + 0.8, 4.2);
        add(G_CONE4, roofFor(f), 1.02, 0.72, 1.02, gx, PAD_H + 1.6 + 0.36, 4.2, 0, Math.PI / 4);
      }
      add(G_BOX, stoneMat, 2.0, 0.34, 0.72, 0, PAD_H + 1.08, 4.2);
      add(G_BOX, woodMat, 0.92, 0.9, 0.28, 0, PAD_H + 0.45, 4.24);
      // Keep with a tall tower.
      add(G_BOX, stoneMat, 2.0, 2.0, 2.0, 0, PAD_H + 1.0, -0.2, 0, 0.35);
      add(G_BOX, stoneDarkMat, 2.24, 0.26, 2.24, 0, PAD_H + 2.12, -0.2, 0, 0.35);
      add(G_CONE4, roofFor(f), 2.5, 1.0, 2.5, 0, PAD_H + 2.25 + 0.5, -0.2, 0, Math.PI / 4 + 0.35);
      add(G_CYL, stoneMat, 0.7, 3.6, 0.7, -0.95, PAD_H + 1.8, -0.95);
      add(G_CYL, stoneDarkMat, 0.84, 0.26, 0.84, -0.95, PAD_H + 3.7, -0.95);
      add(G_CONE4, roofFor(f), 1.3, 1.0, 1.3, -0.95, PAD_H + 3.83 + 0.5, -0.95, 0, Math.PI / 4 + 0.3);
    }
    const count = town ? 5 : 4;
    for (let i = 0; i < count; i += 1) {
      const a = (i / count) * TAU + (rng() - 0.5) * 0.4 + (town ? 0.4 : 0);
      const rad = town ? 2.05 + rng() * 0.85 : 1.05 + rng() * 0.85;
      const hx = Math.cos(a) * rad;
      const hz = Math.sin(a) * rad;
      const rot = -a + (rng() - 0.5) * 0.5;
      const w = (town ? 1.25 : 1.0) + rng() * 0.45;
      const d = 0.9 + rng() * 0.3;
      const wallH = 0.55 + rng() * 0.3;
      const wallMat = houseWallMats[(rng() * houseWallMats.length) | 0];
      const roofMat = roofMats[(rng() * roofMats.length) | 0];
      add(G_BOX, wallMat, w, wallH, d, hx, PAD_H + wallH / 2, hz, 0, rot);
      const roofH = 0.5 + rng() * 0.25;
      add(G_CONE4, roofMat, w * 1.15, roofH, d * 1.15, hx, PAD_H + wallH + roofH / 2, hz, 0, Math.PI / 4 + rot);
    }

    let px;
    let py;
    let pz;
    if (town) {
      px = -0.95;
      pz = -0.95;
      py = PAD_H + 3.6 + 1.0;
    } else {
      px = 0;
      pz = 0;
      py = PAD_H;
    }
    const poleH = town ? 1.15 : 1.3;
    add(G_BOX, woodMat, 0.07, poleH, 0.07, px, py + poleH / 2, pz);
    add(G_BOX, goldMat, 0.16, 0.16, 0.16, px, py + poleH + 0.05, pz);
    bakeSpecs(g, specs);

    const pivot = new THREE.Group();
    pivot.position.set(px, py + poleH - 0.26, pz);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.54, 0.04), flagMatFor(f));
    flag.position.x = 0.5;
    pivot.add(flag);
    g.add(pivot);
    flags.push({ pivot, phase: rng() * TAU });
    s.flagMesh = flag;
    scene.add(g);
    return g;
  }

  for (const p of places) {
    makePlaceModel(p);
    p.anchor = new THREE.Vector3(p.x, p.kind === 'town' ? 9.4 : 4.3, p.z);
  }

  // ---------- Party token
  const partyModel = makeMounted('red', { isPlayer: true, noRider: true, faction: PLAYER_FACTION, rank: 3 });
  partyModel.root.scale.setScalar(3.2);
  attachRiderFigure(partyModel, 'owen', { height: 1.24, y: 0.06 });
  scene.add(partyModel.root);
  // ---------- Boat token: sails the party across the eastern sea once a boat is built
  const boatModel = new THREE.Group();
  {
    const hullMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xc4a36a });
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xf2ece0, side: THREE.DoubleSide });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.0), hullMat);
    hull.position.y = 0.31;
    boatModel.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 4), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.position.set(0, 0.31, 2.55);
    bow.scale.set(1.2, 1, 0.62);
    boatModel.add(bow);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 3.2), trimMat);
    deck.position.y = 0.64;
    boatModel.add(deck);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 8), hullMat);
    mast.position.set(0, 2.2, -0.1);
    boatModel.add(mast);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.1), sailMat);
    sail.position.set(0, 2.35, 0.02);
    boatModel.add(sail);
    const sailMark = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.06), new THREE.MeshLambertMaterial({ color: 0xb62d2a }));
    sailMark.position.set(0, 2.4, 0.05);
    boatModel.add(sailMark);
    boatModel.scale.setScalar(2.4);
    boatModel.visible = false;
    scene.add(boatModel);
  }
  // A small boat in the kingdom's colours, shown when a war party sails the eastern sea.
  function warbandBoatModel(w) {
    if (w._boat) return w._boat;
    const F = FACTIONS[w.faction] || fallbackFaction;
    const g = new THREE.Group();
    const hullMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2c });
    const trimMat = new THREE.MeshLambertMaterial({ color: 0xc4a36a });
    const sailMat = new THREE.MeshLambertMaterial({ color: 0xf2ece0, side: THREE.DoubleSide });
    const hull = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.62, 4.0), hullMat);
    hull.position.y = 0.31;
    g.add(hull);
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 4), hullMat);
    bow.rotation.x = Math.PI / 2;
    bow.rotation.z = Math.PI / 4;
    bow.position.set(0, 0.31, 2.55);
    bow.scale.set(1.2, 1, 0.62);
    g.add(bow);
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 3.2), trimMat);
    deck.position.y = 0.64;
    g.add(deck);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 3.2, 8), hullMat);
    mast.position.set(0, 2.2, -0.1);
    g.add(mast);
    const sail = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.1), sailMat);
    sail.position.set(0, 2.35, 0.02);
    g.add(sail);
    const mark = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.06), new THREE.MeshLambertMaterial({ color: new THREE.Color(F.color) }));
    mark.position.set(0, 2.4, 0.05);
    g.add(mark);
    g.scale.setScalar(2.0);
    g.visible = false;
    scene.add(g);
    w._boat = g;
    return g;
  }
  const partyColor = new THREE.Color(fallbackFaction.color);
  const partyRing = new THREE.Mesh(
    new THREE.RingGeometry(1.7, 2.15, 32),
    new THREE.MeshBasicMaterial({ color: partyColor, transparent: true, opacity: 0.9, depthWrite: false })
  );
  partyRing.rotation.x = -Math.PI / 2;
  partyRing.position.y = 0.08;
  scene.add(partyRing);

  // Destination marker: a pulsing gold ring.
  const destRingMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide });
  const destRing = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.665, 40), destRingMat);
  destRing.rotation.x = -Math.PI / 2;
  destRing.position.y = 0.09;
  destRing.visible = false;
  scene.add(destRing);

  const home = byId.get(PARTY.startTown) || places[0];
  const party = { x: home.x, z: home.z + home.radius + 1.8, yaw: 0, moving: false, speed: 0, onWater: false };
  let partyPhase = 0;

  // ---------- Labels and HUD
  const $hud = $('campaign-hud');
  const $labels = $('camp-labels');
  const $day = $('camp-day');
  const $phase = $('camp-phase');
  const $status = $('camp-status');
  const $legend = $('camp-legend');
  const $panel = $('town-panel');
  const $townKind = $('town-kind');
  const $townName = $('town-name');
  const $townDesc = $('town-desc');
  const $townDot = $('town-dot');
  const $townOwner = $('town-owner-name');
  const $townLeader = $('town-leader');
  const $townTrait = $('town-trait');
  const $res = $('camp-res');
  const $toast = $('camp-toast');
  const $townActions = $('town-actions');
  const $townStatus = $('town-status');
  const $partyPanel = $('party-panel');
  const $ordersPanel = $('orders-panel');
  const $ordersTitle = $('orders-title');
  const $ordersInfo = $('orders-info');
  const $ordersActions = $('orders-actions');
  const $ordersStatus = $('orders-status');
  const $diplomacyPanel = $('diplomacy-panel');
  const $diplomacyActions = $('diplomacy-actions');
  const $diplomacyStatus = $('diplomacy-status');
  const $courierPanel = $('courier-panel');
  const $courierActions = $('courier-actions');
  const $courierStatus = $('courier-status');
  const $courierBtn = $('camp-courier-btn');
  const $realmPanel = $('realm-panel');
  const $realmInfo = $('realm-info');
  const $realmList = $('realm-list');
  const $realmStatus = $('realm-status');
  const speedBtns = Array.from(document.querySelectorAll('#camp-speed-btns button[data-speed]'));
  const $summaryPanel = $('summary-panel');
  const $summaryList = $('summary-list');
  const $summaryBtn = $('camp-clock');
  const $summaryLabel = $('camp-summary-label');
  const $winPanel = $('camp-win');
  const $winEyebrow = $('camp-win-eyebrow');
  const $winTitle = $('camp-win-title');
  const $winText = $('camp-win-text');
  const $winBtn = $('camp-win-btn');
  const $alert = $('camp-alert');
  const $defeatPanel = $('camp-defeat');
  const $defeatText = $('camp-defeat-text');
  const $defeatBtn = $('camp-defeat-btn');
  $('camp-party').textContent = PARTY.name;

  const labels = places.map((p) => {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `camp-label ${p.kind}`;
    el.style.setProperty('--fcol', p.factionDef.color);
    if (p.capital) {
      const flag = document.createElement('i');
      flag.className = 'camp-flag';
      flag.style.backgroundImage = `url(${flagUrl(p.factionDef)})`;
      el.append(flag);
    }
    el.append(document.createTextNode(p.name));
    el.title = `${p.name} · ${p.factionDef.name}`;
    el.addEventListener('click', () => travelTo(p));
    $labels.appendChild(el);
    return { place: p, el };
  });

  const usedFactions = [];
  for (const p of places) if (!usedFactions.includes(p.faction)) usedFactions.push(p.faction);
  for (const id of usedFactions) {
    const f = FACTIONS[id] || fallbackFaction;
    const item = document.createElement('div');
    item.className = 'legend-item';
    const dot = document.createElement('i');
    dot.style.backgroundColor = f.color;
    dot.style.backgroundImage = `url(${flagUrl(f)})`;
    const name = document.createElement('span');
    name.textContent = f.short || f.name;
    item.append(dot, name);
    $legend.appendChild(item);
  }

  // ---------- War parties on the map
  // Each warband has a mounted model, a colored ring and a clickable label. Enemy warbands ride
  // each rival kingdom. Your own lords (Lord Noah Cross, Lord Amin Luma) ride for
  // the Grey and hunt the kingdom's enemies.
  function makeWarband(def, isAlly) {
    const f = FACTIONS[def.faction] || fallbackFaction;
    const home = places.find((p) => p.capital && p.faction === def.faction) || places[0];
    const isLord = def.role === 'lord';
    const isOutlaw = def.role === 'outlaw';
    const leadsWarParty = isLord || def.role === 'captain' || isOutlaw;
    // Each named leader rides his or her own model, shown once the party is on screen.
    // Outlaws have no named model, so their horse carries a built-in rider in their colors.
    const cid = def.charId || partyCharId(def);
    const model = makeMounted('red', { noRider: !isOutlaw, faction: def.faction, rank: isLord ? 3 : 2 });
    model.root.scale.setScalar((leadsWarParty ? 1.9 : 1.6) * MODEL_SCALE);
    scene.add(model.root);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.0 * MODEL_SCALE, 1.25 * MODEL_SCALE, 28),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(f.color), transparent: true, opacity: 0.9, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    scene.add(ring);
    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = `camp-label enemy-label${isAlly ? ' ally-label' : ''}`;
    labelEl.style.setProperty('--fcol', f.color);
    labelEl.title = isOutlaw ? `${def.name} · outlaw band` : `${def.name} · ${f.name}`;
    $labels.appendChild(labelEl);
    const spot = isOutlaw ? { x: def.x, z: def.z } : homeSpot(def, home);
    const wb = {
      ...def,
      baseName: def.name,
      baseCaptain: def.captain || def.name,
      baseRole: def.role,
      baseCharId: cid,
      ally: isAlly,
      seen: isAlly, // enemy warbands only appear when your riders or lords spot them
      defTroops: { ...def.troops },
      troops: { ...def.troops },
      factionDef: f,
      charId: cid,
      figureLoaded: false,
      figureLoading: false,
      x: spot.x,
      z: spot.z,
      yaw: 0,
      alive: true,
      executed: false,
      state: isAlly || isOutlaw ? 'march' : 'muster',
      readyDay: isAlly ? 1 : (isLord ? LORD_MUSTER_DAYS : (def.role === 'captain' ? 2 : 1)),
      respawnDay: 0,
      siegeDaysLeft: 0,
      raidDaysLeft: 0, // time left on a village raid, in days
      targetId: null,
      huntId: null,
      raidId: null,
      aidId: null, // a capital this war party rides to aid
      siegeAidId: null, // a town your lord rides to besiege with you
      order: null, // a raid ordered by the player: { type: 'raid', placeId }
      lastRaidId: null,
      campX: spot.x, // outlaws ride home to this camp
      campZ: spot.z,
      plunder: 0, // gold an outlaw band has stolen; you take it when you beat the band
      lastRobDay: 0, // day the band last robbed a caravan
      speedNow: 0,
      phase: Math.random() * TAU,
      model,
      ring,
      labelEl,
    };
    if (isAlly) {
      labelEl.addEventListener('click', () => {
        if (wb.alive) openOrders(wb);
      });
    } else {
      labelEl.addEventListener('click', () => openMeetParty(wb));
    }
    return wb;
  }
  const enemyParties = ENEMY_PARTIES.map((def) => makeWarband(def, false));
  // Outlaw bands ride under no banner. They join the enemy war parties so that sight,
  // encounters, battles and saves all treat them the same way on the map.
  for (const def of OUTLAW_PARTIES) enemyParties.push(makeWarband(def, false));
  const allyParties = PLAYER_LORDS.map((def) => makeWarband(def, true));
  const warbands = () => enemyParties.concat(allyParties);
  // Put a warband leader's model on the saddle the first time the party is shown.
  function ensureWarbandFigure(wb) {
    if (!wb || wb.figureLoaded || wb.figureLoading || !wb.charId) return;
    wb.figureLoading = true;
    attachRiderFigure(wb.model, wb.charId, { height: 1.26, y: 0.08 }).then((fig) => {
      wb.figureLoading = false;
      if (fig) wb.figureLoaded = true;
    });
  }
  for (const ap of allyParties) ensureWarbandFigure(ap);

  // ---------- Merchant caravans on the map
  // One caravan for each rival kingdom rolls between towns with trade goods. Meet it on the
  // road to trade, escort it to its next town for a fee, or rob it at the cost of favour.
  function rollCaravanGoods(c) {
    const R = CARAVAN_RULES;
    c.goods = {};
    for (const g of TRADE_RULES.goods) c.goods[g] = randInt(R.goodsMin, R.goodsMax);
    c.gold = randInt(R.goldMin, R.goldMax);
  }
  function pickCaravanDest(c) {
    const R = CARAVAN_RULES;
    // A caravan keeps to its own landmass: it cannot cross the sea.
    const here = (p) => sameLand(c.x, c.z, p.x, p.z);
    const own = places.filter((p) => p.kind === 'town' && p.owner === c.faction && here(p));
    let pool = own;
    if (Math.random() < R.crossShare) {
      const other = places.filter((p) => p.kind === 'town' && p.owner !== c.faction && here(p));
      if (other.length) pool = other;
    }
    if (!pool.length) pool = places.filter((p) => p.kind === 'town' && here(p));
    const fresh = pool.filter((p) => Math.hypot(p.x - c.x, p.z - c.z) > 24);
    const list = fresh.length ? fresh : pool;
    const pick = list[Math.floor(Math.random() * list.length)];
    if (pick) {
      c.destId = pick.id;
      const dist = Math.hypot(pick.x - c.x, pick.z - c.z);
      c.escortReward = clamp(Math.round(dist * R.escortPayPerUnit + randInt(0, 10)), R.escortPayMin, R.escortPayMax);
    }
  }
  function makeCaravan(f) {
    const F = FACTIONS[f];
    const C = COURTS[f] || {};
    const homeP = byId.get(C.capital) || places[0];
    const model = makeMounted('red', { noRider: true, faction: f, rank: 1 });
    model.root.scale.setScalar(1.7 * MODEL_SCALE);
    scene.add(model.root);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.95 * MODEL_SCALE, 1.15 * MODEL_SCALE, 26),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#e2b962'), transparent: true, opacity: 0.85, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    scene.add(ring);
    const labelEl = document.createElement('button');
    labelEl.type = 'button';
    labelEl.className = 'camp-label enemy-label caravan-label';
    labelEl.style.setProperty('--fcol', F.color);
    labelEl.title = `${F.short} merchant caravan`;
    $labels.appendChild(labelEl);
    const c = {
      id: `${f}-caravan`, caravan: true, name: `${F.short} caravan`, faction: f, factionDef: F,
      homeId: homeP.id, destId: null,
      x: homeP.x + 5, z: homeP.z + 5, yaw: 0,
      speed: CARAVAN_RULES.speed, speedNow: 0, wait: 0,
      goods: {}, gold: 0, alive: true, escort: false, escortReward: 0,
      phase: Math.random() * TAU, model, ring, labelEl,
    };
    labelEl.addEventListener('click', () => openCaravan(c));
    rollCaravanGoods(c);
    return c;
  }
  const caravans = DIP_FACTIONS.map((f) => makeCaravan(f));
  function resetCaravans() {
    for (const c of caravans) {
      const homeP = byId.get(c.homeId) || places[0];
      c.x = clamp(homeP.x + 5, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      c.z = clamp(homeP.z + 5, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      c.yaw = 0; c.wait = 0; c.escort = false; c.escortReward = 0; c.alive = true; c.speedNow = 0;
      rollCaravanGoods(c);
      pickCaravanDest(c);
      syncCaravanVisual(c);
    }
  }
  function syncCaravanVisual(c) {
    const show = c.alive && dipStatus(c.faction) !== 'conquered';
    c.model.root.visible = show;
    c.ring.visible = show;
    if (!show) { c.labelEl.style.display = 'none'; return; }
    c.model.root.position.set(c.x, 0, c.z);
    c.model.root.rotation.y = c.yaw;
    c.ring.position.set(c.x, 0.08, c.z);
    const dest = c.destId ? byId.get(c.destId) : null;
    c.labelEl.textContent = `${c.name}${c.escort ? ' · escort' : ''}${dest ? ` → ${dest.name}` : ''}`;
  }
  function arriveCaravan(c, dest) {
    const F = c.factionDef;
    if (c.escort) {
      const R = CARAVAN_RULES;
      const near = Math.hypot(party.x - c.x, party.z - c.z) <= R.escortRange;
      const pay = c.escortReward || 0;
      c.escort = false;
      c.escortReward = 0;
      if (near && pay > 0) {
        army.gold += pay;
        const msg = `You escorted the ${F.short} caravan safely to ${dest.name}. The merchants pay you ${pay} gold.`;
        sfxc('coin');
        showToast(msg);
        pendingReport = msg;
        lastReport = pendingReport;
        save();
      } else if (!near) {
        const msg = `The ${F.short} caravan reached ${dest.name} without your escort. No escort pay.`;
        showToast(msg);
        pendingReport = msg;
        lastReport = pendingReport;
        save();
      }
    }
    rollCaravanGoods(c);
    c.wait = 1.4;
    pickCaravanDest(c);
    syncCaravanVisual(c);
  }
  function updateCaravans(dt) {
    for (const c of caravans) {
      c.speedNow = 0;
      if (dipStatus(c.faction) === 'conquered') {
        if (c.alive) { c.alive = false; syncCaravanVisual(c); }
        continue;
      }
      if (!c.alive) { c.alive = true; syncCaravanVisual(c); }
      if (!c.destId || !byId.get(c.destId)) pickCaravanDest(c);
      const dest = c.destId ? byId.get(c.destId) : null;
      if (!dest) continue;
      if (c.wait > 0) {
        c.wait = Math.max(0, c.wait - dt);
        animateEnemy(c, dt);
        continue;
      }
      const dist = Math.hypot(dest.x - c.x, dest.z - c.z);
      if (dist <= dest.radius + 1.5) {
        arriveCaravan(c, dest);
        animateEnemy(c, dt);
        continue;
      }
      moveEnemyToward(c, dest.x, dest.z, c.speed, dt);
      animateEnemy(c, dt);
    }
  }

  // ---------- State
  let active = false;
  let lw = 0;
  let lh = 0;
  let day = 1;
  let dayTime = 0.3;
  let campSpeed = 1; // map speed: the ×1, ×2 and ×4 buttons make the day and travel go faster
  let dest = null;
  let atTown = null;
  let openPanelFor = null;
  let partyOpen = false;
  let ordersFor = null; // the captain whose orders panel is open
  let ordersMsg = '';
  let pausedOpen = false; // the map pause overlay
  let winOpen = false;
  let winShown = false;
  let winMode = 'won'; // which screen the win overlay shows: 'won' or 'crowned'
  // The Last Chapter after the war is won: rule in peace for FINALE_RULES.peaceDays days,
  // then hold the coronation games at Grey City.
  const finale = { started: false, peaceDays: 0, peaceBrokenDay: 0, endedDay: 0, done: false };
  // Weather where the party rides: 'clear', 'rain', 'snow' or 'sandstorm'.
  const weather = { kind: 'clear', region: 'green' };
  let defeatOpen = false;
  let defeatBy = '';
  let encounterCooldown = 0;
  let saveTimer = 0;
  let savedAt = 0;
  let lastReport = '';
  let pendingReport = '';
  let chronicle = []; // day updates for the Summary panel: [{ day, items: [text] }]
  let summaryUnread = 0; // days written since the player last opened the Summary
  let summaryOpen = false;
  let townMsg = '';
  let lastSmallEventDay = 0; // day the last small event on the map happened
  let aidCall = null; // a lord's call for help against raiders: { lordId, lordName, placeId, untilDay, reward }
  const army = {
    gold: START.gold,
    // Food on hand by kind (see FOODS) and the day-clock of how long each kind has been
    // carried, which decides when it spoils.
    foodStock: { ...FOOD_RULES.startStock },
    foodAge: {},
    troops: { ...START.troops },
    // Raw recruits who have not yet been trained into a branch.
    recruits: 0,
    // Soldiers in each branch by rank: [rank 1, rank 2, rank 3, rank 4]. The branch
    // totals in army.troops always match the sum of these ranks.
    troopRanks: { foot: [0, 0, 0, 0], archer: [0, 0, 0, 0], rider: [0, 0, 0, 0] },
    // Wounded soldiers heal in camp and do not fight until they are fit again.
    wounded: { foot: 0, archer: 0, rider: 0 },
    // Captured enemy soldiers and rival leaders (lords and captains), held until sold,
    // ransomed or locked in the dungeon of your capital.
    prisoners: 0,
    captiveLords: [],
    inv: START.inventory.map((it) => ({ ...it })),
    weapon: START.weapon,
    armor: START.armor,
  };
  // Boat built by a shipwright in a port town. With a boat the party can cross the sea.
  const boat = { owned: false, order: null }; // order: { portId, readyDay }
  let boatWarned = false;
  // War fleets for the rival kingdoms and for the Grey's lords. Each entry is
  // { orderDay, readyDay, portId, saidReady } while boats are building or ready.
  const fleets = {};
  function resetFleets() {
    for (const k of Object.keys(fleets)) delete fleets[k];
  }
  let questsDone = []; // ids of royal quests already paid out
  const contracts = { active: [], seq: 0 }; // town contracts you have accepted
  // Diplomacy with the rival kingdoms. Each one is at war, at peace or allied with the
  // Grey. Favour runs from -100 to 100: gifts and won battles raise it, raids lower it.
  let diplomacyOpen = false;
  let diplomacyMsg = '';
  const dip = {};
  function resetDiplomacy() {
    for (const f of DIP_FACTIONS) {
      dip[f] = { status: 'peace', relation: DIPLOMACY_RULES.startRelation, sinceDay: 1, giftDay: 0, letterDay: 0, offerDay: 0, tributeDaysLeft: 0, tributePerDay: 0 };
    }
  }
  resetDiplomacy();
  // Relations between the rival kingdoms themselves. Each pair
  // is at war, at peace or allied, with its own favour. Their war parties act on these wars.
  const rivalDip = {};
  function rivalKey(a, b) {
    return a < b ? `${a}|${b}` : `${b}|${a}`;
  }
  function resetRivalDiplomacy() {
    const RD = RIVAL_DIPLOMACY_RULES;
    for (const k of Object.keys(rivalDip)) delete rivalDip[k];
    const ids = DIP_FACTIONS.slice();
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const key = rivalKey(ids[i], ids[j]);
        rivalDip[key] = {
          status: 'peace',
          relation: RD.startRelations[key] != null ? RD.startRelations[key] : 0,
          sinceDay: 1,
          warDay: 0,
        };
      }
    }
  }
  resetRivalDiplomacy();
  resetTroopRanks();
  for (const ep of warbands()) syncEnemyVisual(ep);
  resetCaravans();
  // Skills: experience from battles raises your level and gives skill points to spend.
  const skills = { level: 1, xp: 0, points: 1, ranks: {} };
  for (const id of Object.keys(SKILLS)) skills.ranks[id] = 0;
  // Companions hired into your party, by companion id: { level, xp, awayUntilDay, awayTo }.
  // While a companion carries a letter by hand, awayUntilDay is set and the talent rests.
  const companions = {};
  function resetCompanions() {
    for (const k of Object.keys(companions)) delete companions[k];
  }
  // Loyalty of your lords, by warband id: { value, giftDay, complaintDay }.
  const lordLoyalty = {};
  function resetLordLoyalty() {
    for (const k of Object.keys(lordLoyalty)) delete lordLoyalty[k];
    for (const ap of allyParties) {
      lordLoyalty[ap.id] = { value: ap.turned ? LORD_LOYALTY_RULES.turnStart : LORD_LOYALTY_RULES.start, giftDay: 0, complaintDay: 0 };
    }
  }
  resetLordLoyalty();
  // Crowns of the rival kingdoms: { charId, name, title } for the reigning ruler. Each
  // starts with its founding king. If a king is put to death, a captain under him is
  // crowned in his place, and the crown follows that lord for letters, courts, feasts and
  // war parties.
  const crowns = {};
  const BASE_LEADERS = Object.fromEntries(Object.keys(FACTIONS).map((f) => [f, FACTIONS[f].leader]));
  function baseKingId(faction) {
    for (const id of Object.keys(LETTER_CHARACTERS)) {
      const C = LETTER_CHARACTERS[id];
      if (C.role === 'king' && C.faction === faction) return id;
    }
    return null;
  }
  function resetCrowns() {
    for (const k of Object.keys(crowns)) delete crowns[k];
    for (const f of Object.keys(FACTIONS)) FACTIONS[f].leader = BASE_LEADERS[f];
    for (const f of DIP_FACTIONS) {
      const id = baseKingId(f);
      const C = id ? LETTER_CHARACTERS[id] : null;
      crowns[f] = { charId: id, name: BASE_LEADERS[f], title: C ? C.title : `Ruler of ${FACTIONS[f].short}` };
    }
  }
  resetCrowns();
  function setCrown(faction, cr) {
    crowns[faction] = { ...cr };
    if (FACTIONS[faction]) FACTIONS[faction].leader = cr.name;
  }
  function rulerName(faction) {
    const cr = crowns[faction];
    return (cr && cr.name) || (FACTIONS[faction] || fallbackFaction).leader;
  }
  // The crown a warband leader now wears, if he is the reigning king of his realm.
  function crownCharForParty(ep) {
    if (!ep || !DIP_FACTIONS.includes(ep.faction)) return null;
    const cr = crowns[ep.faction];
    return cr && cr.charId === ep.charId ? cr : null;
  }
  // True for the old king of a realm after another lord has been crowned in his place.
  function deposedKing(id) {
    const base = LETTER_CHARACTERS[id];
    if (!base || base.role !== 'king') return false;
    const cr = crowns[base.faction];
    return !!(cr && cr.charId !== id);
  }
  function resetSkills() {
    skills.level = 1;
    skills.xp = 0;
    skills.points = 1;
    for (const id of Object.keys(SKILLS)) skills.ranks[id] = 0;
  }
  function skillRank(id) {
    return skills.ranks[id] || 0;
  }
  function xpForNext() {
    return XP_LEVEL_BASE + (skills.level - 1) * XP_LEVEL_STEP;
  }
  function maxTroops() {
    return PARTY.maxTroops + 10 * skillRank('leadership');
  }
  // Weapon skill that matches the weapon in your hand ('onehand', 'twohand', 'polearm', 'archery').
  function weaponSkillFor(id) {
    const it = ITEMS[id];
    return (it && it.skill) || 'onehand';
  }
  // Prices with the Barter skill: you pay less for gear and get more for goods.
  function gearPrice(id) {
    const it = ITEMS[id];
    return it ? Math.max(1, Math.round(it.value * (1 - 0.05 * skillRank('barter')))) : 0;
  }
  function sellPrice(id) {
    const it = ITEMS[id];
    return it ? Math.max(1, Math.round(it.value * (1 + 0.05 * skillRank('barter')))) : 0;
  }
  // Local trade prices. A good is cheap in the kingdom that makes it and dear far away;
  // each town's own daily drift shifts the price a little.
  function rollGoodPrices() {
    const R = TRADE_RULES;
    const o = {};
    for (const g of R.goods) o[g] = R.driftMin + Math.random() * (R.driftMax - R.driftMin);
    return o;
  }
  function driftGoodPrices() {
    const R = TRADE_RULES;
    for (const p of places) {
      if (!p.prices) p.prices = rollGoodPrices();
      for (const g of R.goods) {
        if (Math.random() < R.refreshChance) p.prices[g] = R.driftMin + Math.random() * (R.driftMax - R.driftMin);
      }
    }
  }
  function goodTownFactor(p, id) {
    if (!p) return 1;
    const tbl = TRADE_GOOD_MUL[p.owner] || TRADE_GOOD_MUL.grey || {};
    const base = tbl[id] != null ? tbl[id] : 1;
    const drift = p.prices && typeof p.prices[id] === 'number' ? p.prices[id] : 1;
    return base * drift;
  }
  function goodBuyPriceAt(p, id) {
    const it = ITEMS[id];
    if (!it || !p) return 0;
    const R = TRADE_RULES;
    const trader = 1 - COMPANION_RULES.traderBuy * companionTalentLevel('trader');
    return Math.max(1, Math.round(it.value * goodTownFactor(p, id) * R.buyMarkup * (1 - R.barterBuy * skillRank('barter')) * trader));
  }
  function goodSellPriceAt(p, id) {
    const it = ITEMS[id];
    if (!it) return 0;
    if (!TRADE_RULES.goods.includes(id)) return sellPrice(id);
    const R = TRADE_RULES;
    let mul = goodTownFactor(p, id) * R.sellMarkdown * (1 + 0.05 * skillRank('barter'));
    if (p && p.kind === 'town') mul *= 1 + projectEffect(p, 'market', 'sellBonus');
    mul *= 1 + COMPANION_RULES.traderSell * companionTalentLevel('trader');
    return Math.max(1, Math.round(it.value * mul));
  }
  function caravanSellPrice(id) {
    const it = ITEMS[id];
    if (!it) return 0;
    const R = CARAVAN_RULES;
    const trader = 1 - COMPANION_RULES.traderBuy * companionTalentLevel('trader');
    return Math.max(1, Math.round(it.value * R.sellMul * (1 - R.barterSell * skillRank('barter')) * trader));
  }
  function caravanBuyPrice(id) {
    const it = ITEMS[id];
    if (!it) return 0;
    const R = CARAVAN_RULES;
    const trader = 1 + COMPANION_RULES.traderSell * companionTalentLevel('trader');
    return Math.max(1, Math.round(it.value * R.buyMul * (1 + 0.05 * skillRank('barter')) * trader));
  }
  // Companions: hired help who ride in your party. Each has one talent and gains levels
  // from won battles and from carrying your letters by hand. A companion who is away
  // carrying a letter lends no talent until back.
  function hiredCompanions() {
    return Object.keys(companions).filter((id) => COMPANIONS[id]);
  }
  function companionPresent(id) {
    const c = companions[id];
    return !!c && day >= (c.awayUntilDay || 0);
  }
  function companionXpNext(level) {
    return COMPANION_RULES.xpBase + (Math.max(1, level) - 1) * COMPANION_RULES.xpStep;
  }
  function companionTalentId(talent) {
    let best = null;
    for (const id of hiredCompanions()) {
      if (COMPANIONS[id].talent !== talent || !companionPresent(id)) continue;
      if (!best || companions[id].level > companions[best].level) best = id;
    }
    return best;
  }
  function companionTalentLevel(talent) {
    const id = companionTalentId(talent);
    return id ? companions[id].level : 0;
  }
  function companionFree() {
    for (const id of hiredCompanions()) if (companionPresent(id)) return id;
    return null;
  }
  function companionXpFor(id, n) {
    const c = companions[id];
    const R = COMPANION_RULES;
    if (!c || !(n > 0)) return 0;
    c.xp += Math.floor(n);
    let levels = 0;
    while (c.level < R.maxLevel && c.xp >= companionXpNext(c.level)) {
      c.xp -= companionXpNext(c.level);
      c.level += 1;
      levels += 1;
    }
    if (c.level >= R.maxLevel) c.xp = 0;
    return levels;
  }
  // Days the engineer cuts from a siege engine (never below the minimum).
  function companionSiegeCut(totalDays) {
    const lv = companionTalentLevel('engineer');
    if (!lv) return 0;
    const R = COMPANION_RULES;
    const cut = R.engineerDays + Math.floor((lv - 1) / 2);
    return Math.min(Math.max(0, totalDays - R.engineerMinDays), cut);
  }
  function companionEffectText(id) {
    const C = COMPANIONS[id];
    const R = COMPANION_RULES;
    const c = companions[id];
    if (!C || !c) return '';
    if (!companionPresent(id)) return 'Away from the party, so the talent waits.';
    const lv = c.level;
    if (C.talent === 'surgeon') return `Saves ${Math.round(R.surgeonShare * lv * 100)} more of every 100 fallen men from death.`;
    if (C.talent === 'scout') return `You spot enemy war parties ${R.scoutSight * lv} farther away.`;
    if (C.talent === 'engineer') {
      const cut = R.engineerDays + Math.floor((lv - 1) / 2);
      return `Siege engines take ${cut} ${cut === 1 ? 'day' : 'days'} less to build, but never less than ${R.engineerMinDays} ${R.engineerMinDays === 1 ? 'day' : 'days'}.`;
    }
    return `Goods cost ${Math.round(R.traderBuy * lv * 100)}% less and sell for ${Math.round(R.traderSell * lv * 100)}% more in towns and at caravans.`;
  }
  function doHireCompanion(id) {
    const p = openPanelFor;
    const C = COMPANIONS[id];
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !C || companions[id]) return false;
    if (army.gold < C.cost) { townSay(`${C.name} asks ${C.cost} gold. You have ${army.gold}.`); renderTownPanel(); return false; }
    army.gold -= C.cost;
    companions[id] = { level: 1, xp: 0, awayUntilDay: 0, awayTo: '' };
    const msg = `${C.name} joins your party as your ${C.talentName.toLowerCase()}.`;
    townSay(msg);
    showToast(msg);
    sfxc('good');
    save();
    refreshPanels();
    return true;
  }
  const compTalk = { id: null, text: '' };
  const compTalkIdx = {};
  function talkCompanion(id) {
    const C = COMPANIONS[id];
    const c = companions[id];
    if (!C || !c) return false;
    if (!companionPresent(id)) {
      compTalk.id = id;
      compTalk.text = `${C.name} is away carrying your letter${c.awayTo ? ` to ${c.awayTo}` : ''}. The talent rests until tomorrow.`;
    } else {
      const i = compTalkIdx[id] || 0;
      compTalkIdx[id] = i + 1;
      compTalk.id = id;
      compTalk.text = C.lines[i % C.lines.length];
    }
    sfxc('click');
    renderPartyPanel();
    return true;
  }
  // Every companion with you gains XP after a won battle.
  function companionBattleXp(enemySlain) {
    const R = COMPANION_RULES;
    const xpGain = Math.min(R.xpBattleMax, R.xpBattleBase + Math.floor((enemySlain || 0) * R.xpBattlePerFoe));
    const notes = [];
    for (const id of hiredCompanions()) {
      if (!companionPresent(id)) continue;
      const lv = companionXpFor(id, xpGain);
      notes.push(`${COMPANIONS[id].name} +${xpGain} XP${lv ? ` · level ${companions[id].level}` : ''}`);
    }
    return notes;
  }
  // Companions who carried a letter by hand come back at the start of the new day.
  function updateCompanionsDay() {
    const msgs = [];
    for (const id of hiredCompanions()) {
      const c = companions[id];
      if (c.awayUntilDay && day >= c.awayUntilDay) {
        c.awayUntilDay = 0;
        msgs.push(`${COMPANIONS[id].name} is back from carrying your letter${c.awayTo ? ` to ${c.awayTo}` : ''}.`);
        c.awayTo = '';
      }
    }
    return msgs;
  }
  // Loot gold with the Scavenger skill.
  function lootGold(base) {
    return Math.round(base * (1 + 0.1 * skillRank('scavenger')));
  }
  // Which land a point lies in: 'desert', 'snow', 'forest' or 'green'.
  function landOf(x, z) {
    if (inDesert(x, z)) return 'desert';
    if (inSnow(x, z)) return 'snow';
    if (onIsland(x, z)) return 'forest';
    return 'green';
  }
  function rollWeatherKind(land) {
    const table = WEATHER_BY_LAND[land] || WEATHER_BY_LAND.green;
    let r = Math.random();
    for (const [kind, chance] of table) {
      if (r < chance) return kind;
      r -= chance;
    }
    return 'clear';
  }
  function weatherRule() {
    return WEATHER_RULES[weather.kind] || WEATHER_RULES.clear;
  }
  // How far the party can spot: storms, night, dawn and dusk all cut the view.
  function weatherSightMul() {
    return weatherRule().sightMul * (PHASE_SIGHT[phaseName(dayTime)] || 1);
  }
  function weatherInfo() {
    const rule = weatherRule();
    return {
      kind: weather.kind,
      name: rule.name,
      region: weather.region,
      sightMul: +weatherSightMul().toFixed(2),
      speedMul: +rule.speedMul.toFixed(2),
      sightRange: +(ENEMY_SIGHT_RANGE * weatherSightMul()).toFixed(1),
      travelSpeed: +travelSpeed().toFixed(2),
    };
  }
  // When the party rides into another land, the weather there takes over.
  function ensureWeatherRegion() {
    const land = landOf(party.x, party.z);
    if (weather.region === land) return false;
    weather.region = land;
    const kind = rollWeatherKind(land);
    const changed = kind !== weather.kind;
    weather.kind = kind;
    return changed;
  }
  // A new day: the sky may turn over the land where the party rides.
  function updateWeatherDay() {
    const land = landOf(party.x, party.z);
    weather.region = land;
    if (Math.random() >= WEATHER_CHANGE_CHANCE) return '';
    const kind = rollWeatherKind(land);
    if (kind === weather.kind) return '';
    weather.kind = kind;
    return weatherRule().line;
  }
  // Map travel speed with the Pathfinder skill. Rain, snow and sand slow the party.
  function travelSpeed() {
    return PARTY.speed * (1 + 0.06 * skillRank('pathfinder')) * weatherRule().speedMul;
  }
  // Add experience. Returns how many levels were gained.
  function addXp(n) {
    if (!(n > 0)) return 0;
    skills.xp += Math.floor(n);
    let levels = 0;
    while (skills.xp >= xpForNext()) {
      skills.xp -= xpForNext();
      skills.level += 1;
      skills.points += 1;
      levels += 1;
    }
    return levels;
  }
  function spendSkill(id) {
    if (!SKILLS[id] || skills.points <= 0 || skillRank(id) >= SKILL_MAX_RANK) return false;
    skills.points -= 1;
    skills.ranks[id] = skillRank(id) + 1;
    sfxc('good');
    refreshPanels();
    save();
    return true;
  }
  // Courtship with the noble daughter of each rival kingdom.
  const court = {};
  function resetCourtship() {
    for (const f of DIP_FACTIONS) {
      court[f] = { value: 0, status: 'none', giftDay: 0, greetDay: 0, complimentDay: 0, storyDay: 0, visitDay: 0, letterDay: 0 };
    }
  }
  resetCourtship();
  // Courier letters. Items are letters to or from the player. A letter rides for a day;
  // incoming letters show up when they arrive, and a letter you send brings a reply.
  const letters = { seq: 0, items: [] };
  let lettersOpen = false;
  let lettersTab = 'inbox'; // 'inbox' | 'write' | 'sent'
  let lettersTo = null; // character id while you write to him or her
  let lettersMsg = '';
  // The realm panel: a list of all your lands and the lords you can award them to.
  let realmOpen = false;
  let realmMsg = '';
  function resetLetters() {
    letters.seq = 0;
    letters.items = [];
    lettersOpen = false;
    lettersTab = 'inbox';
    lettersTo = null;
    lettersMsg = '';
  }
  function courtStatusLabel(s) {
    if (s === 'married') return 'Married';
    if (s === 'courting') return 'Courting';
    return 'Not courting';
  }
  function peaceNeedFor(f) {
    return court[f] && court[f].status === 'married' ? COURTSHIP_RULES.marriedPeaceNeed : DIPLOMACY_RULES.peaceNeed;
  }
  function allianceNeedFor(f) {
    return court[f] && court[f].status === 'married' ? COURTSHIP_RULES.marriedAllianceNeed : DIPLOMACY_RULES.allianceNeed;
  }
  // A tournament in one of your towns: three rounds of duels for a prize. A grand
  // tournament at Grey City has five rounds, a bigger prize and guests from every kingdom;
  // a feast in the great hall follows it.
  let tournament = null; // { placeId, round, grand, rounds, prize, guests }
  // A feast after a grand tournament: { placeId, guests: [charId], greeted: { charId: true } }.
  let feast = null;
  // Face-to-face talk with a character (lady, king, captain or lord) or with a war party
  // met on the map. talk.mode is 'char' for a conversation or 'meet' for the meeting screen.
  const talk = { open: false, mode: 'char', partyId: null, charId: null, caravanId: null, context: 'map', text: '' };
  const talkGreetDays = {}; // charId -> day when you last gained favour by speaking with him
  // A siege camp outside an enemy town: { placeId, method, daysLeft, totalDays }.
  let siegeOp = null;
  // Rival kingdoms at peace sometimes hold a tournament or a feast in their capital:
  // { kind: 'tournament' | 'feast', placeId, startDay, endDay, guests: [charId] }.
  const rivalEvents = {};
  function resetRivalEvents() {
    for (const k of Object.keys(rivalEvents)) delete rivalEvents[k];
  }
  function rivalEventGuests(f, kind) {
    if (kind !== 'feast') return [];
    const out = [];
    const C = COURTS[f] || {};
    const kid = kingIdFor(f);
    if (kid && LETTER_CHARACTERS[kid]) out.push(kid);
    if (C.ladyId && LETTER_CHARACTERS[C.ladyId] && court[f] && court[f].status !== 'married') out.push(C.ladyId);
    for (const id of Object.keys(LETTER_CHARACTERS)) {
      const G = LETTER_CHARACTERS[id];
      if (G.faction === f && G.role === 'keep' && !out.includes(id)) out.push(id);
    }
    // Kings and castle captains of kingdoms allied with the host come to the feast too.
    for (const o of DIP_FACTIONS) {
      if (o === f) continue;
      const pair = rivalPair(f, o);
      if (!pair || pair.status !== 'alliance') continue;
      const kidO = kingIdFor(o);
      if (kidO && LETTER_CHARACTERS[kidO] && !out.includes(kidO)) out.push(kidO);
      for (const id of Object.keys(LETTER_CHARACTERS)) {
        const G = LETTER_CHARACTERS[id];
        if (G.faction === o && G.role === 'keep' && !out.includes(id)) out.push(id);
      }
    }
    return out;
  }
  function scheduleRivalEvent(f, kind, startDay = day + RIVAL_EVENT_RULES.leadDays) {
    const C = COURTS[f];
    const place = C ? byId.get(C.capital) : null;
    if (!place || place.kind !== 'town') return null;
    const start = Math.max(1, Math.floor(startDay));
    rivalEvents[f] = {
      kind: kind === 'feast' ? 'feast' : 'tournament',
      placeId: place.id,
      startDay: start,
      endDay: start + RIVAL_EVENT_RULES.lengthDays - 1,
      guests: rivalEventGuests(f, kind),
    };
    return rivalEvents[f];
  }
  // The rival event under way at this place, if any.
  function rivalEventAt(p) {
    if (!p || p.owner === PLAYER_FACTION) return null;
    const ev = rivalEvents[p.owner];
    if (!ev || ev.placeId !== p.id) return null;
    if (day < ev.startDay || day > ev.endDay) return null;
    const st = dipStatus(p.owner);
    if (st !== 'peace' && st !== 'alliance') return null;
    return ev;
  }
  function updateRivalEvents() {
    const notes = [];
    const R = RIVAL_EVENT_RULES;
    for (const f of DIP_FACTIONS) {
      const F = FACTIONS[f];
      const ev = rivalEvents[f];
      const status = dipStatus(f);
      const capital = byId.get((COURTS[f] || {}).capital);
      if (ev) {
        const cancelled = status === 'war' || status === 'conquered' || !capital || capital.owner !== f;
        if (cancelled || day > ev.endDay) {
          if (tournament && tournament.foreign === f) tournament = null;
          if (cancelled && status === 'war' && day <= ev.endDay) {
            notes.push(`${F.leader}'s ${ev.kind} at ${capital ? capital.name : 'the capital'} is called off: ${F.short} is at war with the Grey.`);
          }
          rivalEvents[f] = null;
          continue;
        }
        if (day === ev.startDay) {
          notes.push(ev.kind === 'tournament'
            ? `A tournament begins at ${capital.name}! ${F.leader} welcomes guests at peace with ${F.short}.`
            : `A feast begins in the great hall of ${capital.name}! ${F.leader} welcomes guests at peace with ${F.short}.`);
        }
        continue;
      }
      if (day < R.firstDay) continue;
      if (status !== 'peace' && status !== 'alliance') continue;
      if (Math.random() >= R.chance) continue;
      const kind = Math.random() < R.feastShare ? 'feast' : 'tournament';
      scheduleRivalEvent(f, kind);
      notes.push(`${F.leader} of ${F.short} invites you to a ${kind} at ${capital ? capital.name : 'the capital'} in ${R.leadDays} days.`);
    }
    return notes;
  }
  const hudText = { day: '', phase: '', status: '', res: '', courier: '', summary: '' };

  // Keep the rank lists in step with the branch totals in army.troops. When men are
  // lost the greenest rank goes first; new branch soldiers join at rank 1.
  function resetTroopRanks() {
    for (const k of ['foot', 'archer', 'rider']) {
      army.troopRanks[k] = [0, 0, 0, 0];
      army.troopRanks[k][0] = Math.max(0, Math.floor(army.troops[k] || 0));
    }
  }
  function syncTroopRanks() {
    for (const k of ['foot', 'archer', 'rider']) {
      let arr = Array.isArray(army.troopRanks[k]) && army.troopRanks[k].length === 4
        ? army.troopRanks[k].map((n) => Math.max(0, Math.floor(n || 0)))
        : [0, 0, 0, 0];
      let sum = arr.reduce((a, b) => a + b, 0);
      const want = Math.max(0, Math.floor(army.troops[k] || 0));
      for (let i = 0; i < 4 && sum > want; i += 1) {
        const cut = Math.min(arr[i], sum - want);
        arr[i] -= cut;
        sum -= cut;
      }
      if (sum < want) {
        arr[0] += want - sum;
        sum = want;
      }
      army.troopRanks[k] = arr;
      army.troops[k] = want;
    }
  }
  function branchRankCount(kind, rank) {
    const arr = army.troopRanks[kind];
    return arr && arr[rank] ? arr[rank] : 0;
  }
  function removeFromRank(kind, fromRank = 0) {
    const arr = army.troopRanks[kind];
    if (!arr) return false;
    for (let i = fromRank; i < 4; i += 1) {
      if (arr[i] > 0) {
        arr[i] -= 1;
        army.troops[kind] = Math.max(0, army.troops[kind] - 1);
        return true;
      }
    }
    return false;
  }
  function addToRank(kind, rank = 0) {
    if (!TROOP_BRANCHES[kind]) return;
    if (!Array.isArray(army.troopRanks[kind])) army.troopRanks[kind] = [0, 0, 0, 0];
    army.troopRanks[kind][rank] += 1;
    army.troops[kind] += 1;
  }
  // Average rank of your trained soldiers gives a small battle bonus.
  function rankBattleMul() {
    let men = 0;
    let ranks = 0;
    for (const k of ['foot', 'archer', 'rider']) {
      for (let i = 0; i < 4; i += 1) {
        const n = branchRankCount(k, i);
        men += n;
        ranks += n * i;
      }
    }
    if (!men) return 1;
    return 1 + TRAINING_RULES.rankDamageBonus * (ranks / men);
  }
  // Healthy soldiers who can fight. Recruits do not fight until they are trained.
  function healthyTroops() {
    return army.troops.foot + army.troops.archer + army.troops.rider;
  }
  function woundedTotal() {
    return army.wounded.foot + army.wounded.archer + army.wounded.rider;
  }
  // Party size: healthy soldiers, wounded who heal in camp and raw recruits.
  function totalTroops() {
    return healthyTroops() + woundedTotal() + (army.recruits || 0);
  }
  function foodPerDay() {
    return Math.max(1, Math.ceil(totalTroops() / PARTY.troopsPerFood));
  }
  // ---------- Food: each kind has its own stock and spoilage clock.
  function foodTotal() {
    let n = 0;
    for (const k of Object.keys(FOODS)) n += army.foodStock[k] || 0;
    return n;
  }
  // Days before a kind of food spoils. 0 means you carry none of it.
  function foodDaysLeft(kind) {
    const F = FOODS[kind];
    if (!F || !(army.foodStock[kind] > 0)) return 0;
    return Math.max(0, F.keeps - (army.foodAge[kind] || 0) + 1);
  }
  function addFood(kind, qty) {
    if (!FOODS[kind] || !(qty > 0)) return 0;
    army.foodStock[kind] = (army.foodStock[kind] || 0) + Math.floor(qty);
    army.foodAge[kind] = 0; // what you just bought is fresh
    return army.foodStock[kind];
  }
  function resetFood() {
    army.foodStock = {};
    army.foodAge = {};
    for (const k of Object.keys(FOODS)) {
      army.foodStock[k] = Math.max(0, Math.floor(FOOD_RULES.startStock[k] || 0));
      army.foodAge[k] = 0;
    }
  }
  // One day passes: each kind you carry ages, and a kind that reaches its keeps limit spoils.
  function spoilFood() {
    const notes = [];
    for (const k of Object.keys(FOODS)) {
      const qty = army.foodStock[k] || 0;
      if (qty <= 0) { army.foodAge[k] = 0; continue; }
      army.foodAge[k] = (army.foodAge[k] || 0) + 1;
      if (army.foodAge[k] > FOODS[k].keeps) {
        army.foodStock[k] = 0;
        army.foodAge[k] = 0;
        notes.push(`${qty} ${FOODS[k].name} went stale`);
      }
    }
    return notes;
  }
  // The troops eat the food that spoils soonest first. Returns { enough, eaten }.
  function eatFood(need) {
    const kinds = Object.keys(FOODS).filter((k) => (army.foodStock[k] || 0) > 0)
      .sort((a, b) => foodDaysLeft(a) - foodDaysLeft(b));
    let left = need;
    for (const k of kinds) {
      if (left <= 0) break;
      const take = Math.min(army.foodStock[k], left);
      army.foodStock[k] -= take;
      left -= take;
    }
    return { enough: left <= 0, eaten: need - left };
  }
  // One line listing what food you carry and how many days each kind has left.
  function foodStockNote() {
    const bits = Object.keys(FOODS).filter((k) => (army.foodStock[k] || 0) > 0)
      .map((k) => `${army.foodStock[k]} ${FOODS[k].name} (${foodDaysLeft(k)} ${foodDaysLeft(k) === 1 ? 'day' : 'days'} left)`);
    return bits.length ? ` You carry: ${bits.join(', ')}.` : ' You carry no food.';
  }
  function itemQty(id) {
    const slot = army.inv.find((it) => it.id === id);
    return slot ? slot.qty : 0;
  }
  function addItem(id, qty = 1) {
    if (!ITEMS[id] || qty <= 0) return;
    const slot = army.inv.find((it) => it.id === id);
    if (slot) slot.qty += qty;
    else army.inv.push({ id, qty });
  }
  function removeItem(id, qty = 1) {
    const slot = army.inv.find((it) => it.id === id);
    if (!slot) return false;
    slot.qty -= qty;
    if (slot.qty <= 0) army.inv = army.inv.filter((it) => it !== slot);
    return true;
  }
  // Take troops from the largest squad first, so losses are spread out. Raw recruits go
  // only when no trained soldiers are left.
  function loseTroops(count) {
    for (let i = 0; i < count; i += 1) {
      const kinds = Object.keys(army.troops).filter((k) => army.troops[k] > 0);
      if (!kinds.length) {
        if (army.recruits > 0) army.recruits -= 1;
        else break;
        continue;
      }
      kinds.sort((a, b) => army.troops[b] - army.troops[a]);
      removeFromRank(kinds[0], 0);
    }
  }
  // Fallen soldiers: about half of them are only wounded and heal in camp.
  function splitWounded(lost, totalLost) {
    // Half the fallen are only wounded. Each Field Surgeon rank, and a surgeon companion, saves more of them.
    const share = Math.min(COMPANION_RULES.surgeonCap, 0.5 + 0.06 * skillRank('surgeon') + COMPANION_RULES.surgeonShare * companionTalentLevel('surgeon'));
    const want = totalLost > 0 ? Math.min(totalLost, Math.max(1, Math.round(totalLost * share))) : 0;
    const w = { foot: 0, archer: 0, rider: 0 };
    let got = 0;
    for (const k of Object.keys(w)) {
      w[k] = Math.floor((lost[k] || 0) * share);
      got += w[k];
    }
    // Round the share up: the next wounded man comes from the kind that lost the most.
    const order = Object.keys(w).sort((a, b) => ((lost[b] || 0) - w[b]) - ((lost[a] || 0) - w[a]));
    for (const k of order) {
      if (got >= want) break;
      if ((lost[k] || 0) > w[k]) {
        w[k] += 1;
        got += 1;
      }
    }
    return w;
  }
  // Each day some of the wounded are fit to fight again.
  function healWounded() {
    const total = woundedTotal();
    if (total <= 0) return 0;
    let heal = Math.max(1, Math.ceil(total * (WOUNDED_HEAL_SHARE + bestOwnedEffect('infirmary', 'healBonus'))));
    let healed = 0;
    for (const k of Object.keys(army.wounded)) {
      const n = Math.min(army.wounded[k], heal);
      if (n <= 0) continue;
      army.wounded[k] -= n;
      army.troops[k] += n;
      if (army.troopRanks[k]) army.troopRanks[k][0] += n;
      heal -= n;
      healed += n;
      if (heal <= 0) break;
    }
    return healed;
  }
  function getBattleLoadout() {
    const w = ITEMS[army.weapon];
    const a = ITEMS[army.armor];
    const ww = w && w.type === 'weapon' ? w : {};
    const aa = a && a.type === 'armor' ? a : {};
    return {
      damageMul: (1 + (ww.bonus || 0)) * (1 + 0.08 * skillRank(weaponSkillFor(army.weapon))),
      hpBonus: (aa.bonus || 0) + 12 * skillRank('strength'),
      reachBonus: ww.reach || 0,
      swingMul: ww.swing || 1,
      knockMul: ww.knock || 1,
      moveMul: (aa.speed || 1) * (1 + 0.04 * skillRank('riding')),
      bow: !!ww.bow,
      look: ww.look || 'sword',
      range: ww.range || 0,
    };
  }
  function mapBlocked() {
    return !!openPanelFor || partyOpen || ordersFor || diplomacyOpen || lettersOpen || summaryOpen || realmOpen || winOpen || defeatOpen || pausedOpen || talk.open;
  }

  // ---------- Settlement, enemy and save helpers
  function isRaided(p) {
    return p.raidedDay > 0 && day - p.raidedDay < RAID_RECOVERY_DAYS;
  }
  function recoveryDaysLeft(p) {
    if (!isRaided(p)) return 0;
    return Math.max(0, RAID_RECOVERY_DAYS - (day - p.raidedDay));
  }
  // ---------- Settlement upgrades
  // Each upgrade has levels (see PROJECT_RULES). p.projects[id] is the level built so far;
  // 0 or missing means not built yet. Old saves stored true, which counts as level 1.
  function projectMaxLevel(id) {
    const P = PROJECT_RULES[id];
    return P && P.levels ? P.levels.length : 0;
  }
  function projectScopeOk(p, id) {
    const P = PROJECT_RULES[id];
    if (!p || !P) return false;
    if (P.scope === 'village') return p.kind === 'village';
    if (P.scope === 'town') return p.kind === 'town';
    if (P.scope === 'capital') return p.kind === 'town' && !!p.capital;
    return false;
  }
  function projectLevel(p, id) {
    const v = p && p.projects ? p.projects[id] : 0;
    if (v === true) return 1;
    const n = typeof v === 'number' ? Math.floor(v) : 0;
    return Math.max(0, Math.min(projectMaxLevel(id), n));
  }
  // The value of one effect (taxBonus, sight, grainPerDay…) at the level built in this place.
  function projectEffect(p, id, key, fallback = 0) {
    const lvl = projectLevel(p, id);
    if (lvl <= 0) return fallback;
    const P = PROJECT_RULES[id];
    const L = P && P.levels ? P.levels[lvl - 1] : null;
    return L && typeof L[key] === 'number' ? L[key] : fallback;
  }
  // The best effect of an upgrade among all places you own (used by town-wide talents).
  function bestOwnedEffect(id, key) {
    let best = 0;
    for (const p of places) {
      if (p.owner !== PLAYER_FACTION || !projectScopeOk(p, id)) continue;
      const v = projectEffect(p, id, key);
      if (v > best) best = v;
    }
    return best;
  }
  // The most soldiers a settlement can hold behind its walls: its base garrison room plus
  // the levels of its barracks (capital) or palisade (village).
  function garrisonCap(p) {
    return SETTLEMENT_RULES[p.kind].garrisonMax
      + projectEffect(p, 'barracks', 'garrisonBonus')
      + projectEffect(p, 'palisade', 'garrisonBonus');
  }
  // The garrison stops growing on its own at this size: the base growth cap plus the
  // palisade's extra militia, never more than the walls can hold.
  function garrisonGrowMax(p) {
    const rule = SETTLEMENT_RULES[p.kind];
    return Math.min(rule.growMax + projectEffect(p, 'palisade', 'growBonus'), garrisonCap(p));
  }
  function enemyTotal(ep) {
    return ep.troops.foot + ep.troops.archer + ep.troops.rider;
  }
  // Soldiers behind the walls. A garrison lists troop kinds, so you can pick which
  // footmen, archers and riders stay to hold the castle.
  function zeroGarrison() {
    return { foot: 0, archer: 0, rider: 0 };
  }
  function garrisonTroops(p) {
    const g = p.garrison;
    if (typeof g === 'number') {
      // A plain number (old saves): split it into foot, archers and riders.
      const n = Math.max(0, g);
      const archer = Math.round(n * 0.35);
      const foot = Math.round(n * 0.5);
      return { foot, archer, rider: Math.max(0, n - foot - archer) };
    }
    const o = g || {};
    return { foot: Math.max(0, o.foot || 0), archer: Math.max(0, o.archer || 0), rider: Math.max(0, o.rider || 0) };
  }
  function garrisonTotal(p) {
    const t = garrisonTroops(p);
    return t.foot + t.archer + t.rider;
  }
  // The rank of each soldier in a garrison, branch by branch. A garrison can be saved with
  // only branch counts (old saves), so missing ranks count as rank 0 soldiers and extra
  // ranks are trimmed to match the counts.
  function garrisonRanks(p) {
    const totals = garrisonTroops(p);
    const out = { foot: [0, 0, 0, 0], archer: [0, 0, 0, 0], rider: [0, 0, 0, 0] };
    const raw = p.garrison && typeof p.garrison === 'object' ? p.garrison.ranks : null;
    for (const kind of Object.keys(out)) {
      let sum = 0;
      for (let r = 0; r < 4; r += 1) {
        const n = raw && Array.isArray(raw[kind]) ? Math.max(0, Math.floor(raw[kind][r] || 0)) : 0;
        out[kind][r] = n;
        sum += n;
      }
      // Losses come out of the lowest ranks first; missing men join at rank 0.
      for (let r = 0; r < 4 && sum > totals[kind]; r += 1) {
        const cut = Math.min(out[kind][r], sum - totals[kind]);
        out[kind][r] -= cut;
        sum -= cut;
      }
      if (sum < totals[kind]) out[kind][0] += totals[kind] - sum;
    }
    return out;
  }
  // Store a garrison's totals and, for your own settlements, the ranks of its soldiers.
  function setGarrison(p, totals, ranks) {
    const g = { foot: Math.max(0, totals.foot || 0), archer: Math.max(0, totals.archer || 0), rider: Math.max(0, totals.rider || 0) };
    if (ranks && p.owner === PLAYER_FACTION) g.ranks = ranks;
    p.garrison = g;
    return g;
  }
  // Take soldiers out of the ranks of a garrison, lowest rank first in each branch.
  function loseGarrisonRanks(p, lost) {
    const ranks = garrisonRanks(p);
    for (const k of ['foot', 'archer', 'rider']) {
      let cut = Math.max(0, Math.floor((lost && lost[k]) || 0));
      for (let r = 0; r < 4 && cut > 0; r += 1) {
        const take = Math.min(ranks[k][r], cut);
        ranks[k][r] -= take;
        cut -= take;
      }
    }
    return ranks;
  }
  // Lose soldiers from a garrison: the largest branch loses first, and within a branch the
  // lowest rank goes first.
  function loseFromGarrison(p, count) {
    const g = garrisonTroops(p);
    const lost = { foot: 0, archer: 0, rider: 0 };
    let left = Math.max(0, Math.floor(count));
    while (left > 0) {
      let k = null;
      for (const q of ['foot', 'archer', 'rider']) {
        if (g[q] > lost[q] && (k == null || g[q] > g[k])) k = q;
      }
      if (k == null) break;
      lost[k] += 1;
      left -= 1;
    }
    const ranks = loseGarrisonRanks(p, lost);
    for (const k of ['foot', 'archer', 'rider']) g[k] -= lost[k];
    setGarrison(p, g, ranks);
  }
  // Add soldiers to a garrison at a chosen branch and rank.
  function addGarrisonRank(p, kind, rank = 0, n = 1) {
    const g = garrisonTroops(p);
    const ranks = garrisonRanks(p);
    g[kind] = (g[kind] || 0) + n;
    ranks[kind][rank] += n;
    setGarrison(p, g, ranks);
  }
  // A rival capital's full castle garrison.
  function capitalGarrisonFor(factionId) {
    const g = CAPITAL_GARRISON[factionId] || CAPITAL_GARRISON.atland;
    return { foot: g.foot, archer: g.archer, rider: g.rider };
  }
  function capitalGarrisonSize(factionId) {
    const g = capitalGarrisonFor(factionId);
    return g.foot + g.archer + g.rider;
  }
  // The garrison a settlement holds when it is fresh, recovers from a raid, or changes hands.
  function defaultGarrison(p) {
    if (p.owner === PLAYER_FACTION) {
      const rule = SETTLEMENT_RULES[p.kind];
      return { foot: rule.garrison, archer: 0, rider: 0 };
    }
    if (p.kind === 'town') return capitalGarrisonFor(p.owner);
    return { ...(VILLAGE_MILITIA[p.faction] || VILLAGE_MILITIA.atland) };
  }
  // Where a warband musters beside its capital.
  function homeSpot(ep, home) {
    const isLord = ep.role === 'lord';
    const dx = (ep.ox != null ? ep.ox : (isLord ? home.radius + 3.3 : home.radius + 6.9)) * S;
    const dz = (ep.oz != null ? ep.oz : (isLord ? 2.1 : -3.6)) * S;
    return { x: home.x + dx, z: home.z + dz };
  }
  // Fog of war: an enemy warband is seen near your own party, your own lords, or your
  // own towns and villages. Far off parties stay hidden. Night and storms cut the sight.
  function enemySeenByPlayer(ep) {
    if (ep.ally) return true;
    const sight = weatherSightMul();
    if (Math.hypot(ep.x - party.x, ep.z - party.z) <= (ENEMY_SIGHT_RANGE + COMPANION_RULES.scoutSight * companionTalentLevel('scout')) * sight) return true;
    for (const p of places) {
      if (p.owner !== PLAYER_FACTION) continue;
      const tower = (p.kind === 'village'
        ? projectEffect(p, 'watchpost', 'sight')
        : projectEffect(p, 'watchtower', 'sight')) || SETTLEMENT_SIGHT_RANGE;
      if (Math.hypot(ep.x - p.x, ep.z - p.z) <= tower * sight) return true;
    }
    for (const ap of allyParties) {
      if (ap.alive && Math.hypot(ep.x - ap.x, ep.z - ap.z) <= ENEMY_SIGHT_RANGE * 0.75 * sight) return true;
    }
    return false;
  }
  function updateWarbandVisibility() {
    for (const ep of enemyParties) {
      const seen = ep.alive && enemySeenByPlayer(ep);
      if (ep.seen !== seen) {
        ep.seen = seen;
        syncEnemyVisual(ep);
      }
    }
  }
  // Days before a beaten or captured warband rides out again.
  function respawnWait(ep) {
    if (ep.role === 'outlaw') return OUTLAW_RULES.respawnDays;
    return ep.role === 'raider' ? 3 : 4;
  }
  // The name of the leader of a warband: a lord (king) or a captain.
  function captiveName(ep) {
    return ep.captain || ep.name;
  }
  function ransomFor(id) {
    const ep = enemyParties.find((e) => e.id === id);
    if (ep && crownCharForParty(ep)) return LORD_RANSOM.poseidus || 240;
    return LORD_RANSOM[id] || 150;
  }
  // Prisoners locked in the dungeon of one of your towns.
  function dungeonOf(p) {
    return p && Array.isArray(p.dungeon) ? p.dungeon : [];
  }
  // A town where you can lock up captives: a capital that you own.
  function canImprisonAt(p) {
    return !!(p && p.owner === PLAYER_FACTION && p.kind === 'town' && p.capital);
  }
  // True while a captive leader is locked in a dungeon.
  function isImprisoned(id) {
    return places.some((p) => dungeonOf(p).includes(id));
  }
  // A capital that changes hands loses its prisoners: they go back to their kingdom.
  function freeDungeon(p) {
    const names = [];
    for (const id of dungeonOf(p)) {
      const ep = enemyParties.find((e) => e.id === id);
      if (ep) {
        ep.respawnDay = day + 2;
        names.push(captiveName(ep));
      }
    }
    p.dungeon = [];
    return names;
  }
  function dungeonSentence(names) {
    if (!names.length) return '';
    const verb = names.length === 1 ? 'is' : 'are';
    return ` ${names.join(' and ')} ${verb} freed from the dungeon.`;
  }
  // Warband strength: riders count for more than foot, archers a little more than foot.
  function troopStrength(t) {
    return (t.foot || 0) * UNIT_STRENGTH.foot + (t.archer || 0) * UNIT_STRENGTH.archer + (t.rider || 0) * UNIT_STRENGTH.rider;
  }
  function warbandTotal(w) {
    return w.troops.foot + w.troops.archer + w.troops.rider;
  }
  function warbandStrength(w) {
    return troopStrength(w.troops);
  }
  function playerStrength() {
    return troopStrength(army.troops);
  }
  // True when a warband thinks it can win a fight against a foe of the given strength.
  // An outmatched warband will not attack: it keeps its distance instead.
  function wantsFight(w, foeStrength) {
    const need = w.ally ? BOLDNESS.ally : (BOLDNESS[w.role] || 0.95);
    return warbandStrength(w) >= foeStrength * need;
  }
  function loseFromTroops(troops, count) {
    const t = { ...troops };
    for (let i = 0; i < count; i += 1) {
      const kinds = Object.keys(t).filter((k) => t[k] > 0);
      if (!kinds.length) break;
      kinds.sort((a, b) => t[b] - t[a]);
      t[kinds[0]] -= 1;
    }
    return t;
  }
  function factionHome(faction) {
    return places.find((p) => p.capital && p.owner === faction) || places.find((p) => p.owner === faction) || null;
  }
  // ---------- War fleets across the eastern sea
  // A kingdom at war with a foe on the far shore sets its shipwrights to build boats at a
  // port town. Once the boats are ready its war parties and your lords can sail across.
  function portOf(faction) {
    const owned = places.find((p) => p.port && p.owner === faction);
    if (owned) return owned;
    return places.find((p) => p.port && p.id === WAR_FLEET_RULES.fallbackPort) || places.find((p) => p.port) || null;
  }
  function fleetReady(faction) {
    const f = fleets[faction];
    return !!(f && f.readyDay && day >= f.readyDay);
  }
  function fleetBuilding(faction) {
    const f = fleets[faction];
    return !!(f && f.readyDay && day < f.readyDay);
  }
  function canSailWarband(w) {
    return !!w && w.role !== 'outlaw' && fleetReady(w.faction);
  }
  // A warband reaches a point overland on its own shore, or across the sea by boat.
  function canReachPoint(w, x, z) {
    return sameLand(w.x, w.z, x, z) || canSailWarband(w);
  }
  // Two warbands meet only on the same shore, or both on the water.
  function partiesMeet(a, b) {
    const aw = inSeaWater(a.x, a.z);
    const bw = inSeaWater(b.x, b.z);
    return aw || bw ? aw && bw : sameLand(a.x, a.z, b.x, b.z);
  }
  // A kingdom needs boats when it is at war with a kingdom that holds land across the sea.
  function factionNeedsFleet(faction) {
    const home = factionHome(faction);
    if (!home) return false;
    const homeIsle = onIsland(home.x, home.z);
    for (const q of places) {
      if (q.owner === faction || !factionsAtWar(faction, q.owner)) continue;
      if (onIsland(q.x, q.z) !== homeIsle) return true;
    }
    return false;
  }
  function fleetMessage(faction, ready) {
    const F = FACTIONS[faction] || fallbackFaction;
    const f = fleets[faction];
    const port = f && f.portId ? byId.get(f.portId) : null;
    const place = port ? port.name : 'a harbour';
    const days = WAR_FLEET_RULES.buildDays;
    const dayWord = `${days} ${days === 1 ? 'day' : 'days'}`;
    if (faction === PLAYER_FACTION) {
      return ready
        ? `Your lords' boats are ready at ${place}! They can now cross the eastern sea.`
        : `Your shipwrights lay down boats at ${place} for your lords. They will be ready in ${dayWord}.`;
    }
    return ready
      ? `${F.short}'s boats are ready at ${place}! Its war parties can now cross the eastern sea.`
      : `${F.short} lays down boats at ${place}. Its war parties will cross the eastern sea in ${dayWord}.`;
  }
  // Start building boats for any kingdom at war across the sea, and announce finished boats.
  function updateFleets() {
    const notes = [];
    for (const faction of [PLAYER_FACTION, ...DIP_FACTIONS]) {
      if (faction !== PLAYER_FACTION && dipStatus(faction) === 'conquered') continue;
      const f = fleets[faction];
      if (!f) {
        if (!factionNeedsFleet(faction)) continue;
        if (!warbands().some((w) => w.faction === faction && w.role !== 'outlaw')) continue;
        const port = portOf(faction);
        fleets[faction] = { orderDay: day, readyDay: day + WAR_FLEET_RULES.buildDays, portId: port ? port.id : null, saidReady: false };
        notes.push(fleetMessage(faction, false));
        continue;
      }
      if (!f.saidReady && day >= f.readyDay) {
        f.saidReady = true;
        notes.push(fleetMessage(faction, true));
      }
    }
    return notes;
  }
  // The trade good of a kingdom's villages and war parties.
  function factionGood(faction) {
    const F = FACTIONS[faction];
    return (F && F.good) || 'fish';
  }
  function greyVillages() {
    return places.filter((p) => p.kind === 'village' && p.owner === PLAYER_FACTION);
  }
  function greyCity() {
    return byId.get('grey-city');
  }
  // A returning rival lord brings a fresh host. Late in the war it grows to match your party.
  function hostTroops(ep) {
    const t = { ...ep.defTroops };
    if (ep.role !== 'lord') return t;
    const base = t.foot + t.archer + t.rider;
    const want = Math.min(HOST_BONUS_CAP, Math.max(base, totalTroops() + 2));
    // Atland adds archers and riders; Azarath adds footmen and riders; Sahra adds riders.
    const mix = ep.faction === 'atland' ? ['archer', 'rider', 'archer', 'foot']
      : ep.faction === 'sahra' ? ['rider', 'foot', 'rider', 'archer']
      : ['foot', 'rider', 'foot', 'archer'];
    for (let i = 0; i < want - base; i += 1) t[mix[i % mix.length]] += 1;
    return t;
  }
  // Where a rival lord marches: first to take back his own capital, then Grey City,
  // then any other town you hold. With no town of yours left he raids your villages.
  function lordTarget(ep) {
    const mineTowns = places.filter((p) => p.kind === 'town' && p.owner === PLAYER_FACTION && canReachPoint(ep, p.x, p.z));
    const own = mineTowns.find((p) => p.faction === ep.faction);
    if (own) return own;
    const gc = greyCity();
    if (gc && gc.owner === PLAYER_FACTION && canReachPoint(ep, gc.x, gc.z)) return gc;
    return mineTowns[0] || null;
  }
  // Push the party away from a warband after a lost fight, so the next clash is not instant.
  function pushAwayFrom(ep, dist) {
    const dx = party.x - ep.x;
    const dz = party.z - ep.z;
    const d = Math.hypot(dx, dz) || 1;
    party.x = clamp(ep.x + (dx / d) * dist, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
    party.z = clamp(ep.z + (dz / d) * dist, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    encounterCooldown = 7;
  }
  function taxOf(p) {
    if (p.owner !== PLAYER_FACTION || isRaided(p) || p.lord) return 0;
    const base = SETTLEMENT_RULES[p.kind].tax;
    let mul = 1 + 0.1 * skillRank('steward');
    mul += p.kind === 'village' ? projectEffect(p, 'farm', 'taxBonus') : projectEffect(p, 'market', 'taxBonus');
    return Math.round(base * mul);
  }
  function lordOf(p) {
    return p && p.lord ? allyParties.find((a) => a.id === p.lord) : null;
  }
  function fiefsOf(lordId) {
    return places.filter((p) => p.lord === lordId);
  }
  function taxesPerDay() {
    let sum = 0;
    for (const p of places) sum += taxOf(p);
    return sum;
  }
  // Lord loyalty. Each lord of yours has a loyalty value: gifts, new fiefs and a fair share
  // of loot raise it; taking back a fief lowers it. A sullen lord takes no risks on his
  // own, writes a complaint, and at zero leaves to serve a rival king.
  function loyaltyOf(id) {
    return lordLoyalty[id] ? lordLoyalty[id].value : 0;
  }
  function adjustLoyalty(id, delta) {
    const L = lordLoyalty[id];
    if (!L) return null;
    L.value = clamp(Math.round(L.value + delta), LORD_LOYALTY_RULES.min, LORD_LOYALTY_RULES.max);
    return L.value;
  }
  function loyaltyLabel(v) {
    const R = LORD_LOYALTY_RULES;
    if (v <= R.leaveAt) return 'about to leave';
    if (v < R.lowLoyalty) return 'sullen';
    if (v < R.start) return 'cool';
    return 'loyal';
  }
  // Remove a warband from the map for good (its model, ring and label go too).
  function disposeWarbandVisual(w) {
    if (!w) return;
    scene.remove(w.model.root);
    scene.remove(w.ring);
    if (w._boat) {
      scene.remove(w._boat);
      w._boat = null;
    }
    if (w.labelEl && w.labelEl.parentNode) w.labelEl.parentNode.removeChild(w.labelEl);
  }
  // A newly turned captain rides as a lord of the Grey: he gets a new lord's name and host.
  function turnedLordDef(def) {
    const nm = String(def.captain || def.name || '').replace(/^Captain\s+/, '');
    return {
      id: def.id, name: `Lord ${nm}`, faction: PLAYER_FACTION, role: 'lord',
      captain: def.captain || def.name, captainHp: def.captainHp || 150, speed: def.speed || 4,
      troops: { ...(def.troops || def.defTroops || { foot: 10, archer: 5, rider: 5 }) },
    };
  }
  // A lord whose loyalty has run out leaves your service and rides for a rival king. He
  // gives up his fiefs and becomes a war party of that kingdom. Returns { name, faction }.
  function lordLeaves(ap) {
    if (!ap || !allyParties.includes(ap)) return null;
    for (const p of places) if (p.lord === ap.id) p.lord = null;
    // He seeks the king most likely to welcome him: one at war with the Grey first, then
    // the rival who likes the Grey least.
    const atWar = DIP_FACTIONS.filter((f) => dip[f] && dip[f].status === 'war');
    const faction = (atWar.length ? atWar : DIP_FACTIONS.slice().sort((a, b) => ((dip[a] || {}).relation || 0) - ((dip[b] || {}).relation || 0)))[0] || 'atland';
    const F = FACTIONS[faction] || fallbackFaction;
    const def = {
      id: ap.id, name: ap.name, faction, role: 'lord', captain: ap.captain || ap.name,
      captainHp: ap.captainHp || 160, speed: ap.speed || 4, troops: { ...ap.troops },
    };
    allyParties.splice(allyParties.indexOf(ap), 1);
    delete lordLoyalty[ap.id];
    disposeWarbandVisual(ap);
    const ep = makeWarband(def, false);
    ep.traitor = true;
    ep.traitorDef = { id: def.id, name: def.name, faction, role: 'lord', captain: def.captain, captainHp: def.captainHp, speed: def.speed, charId: ep.charId, troops: { ...ap.defTroops } };
    ep.defTroops = { ...ap.defTroops };
    ep.troops = { ...def.troops };
    ep.x = ap.x;
    ep.z = ap.z;
    ep.yaw = ap.yaw;
    ep.state = 'march';
    ep.readyDay = day + 1;
    ep.seen = enemySeenByPlayer(ep);
    enemyParties.push(ep);
    syncEnemyVisual(ep);
    return { name: def.name, faction, short: F.short, leader: F.leader };
  }
  // A sullen lord writes a complaint by courier. It reaches your door the next day.
  function complaintBody(ap) {
    const fiefs = fiefsOf(ap.id);
    const land = fiefs.length
      ? `I hold ${fiefs.map((p) => p.name).join(' and ')}, and the taxes barely keep my horses fed and my men paid.`
      : 'I hold no land of my own, and my hall is thin.';
    const v = loyaltyOf(ap.id);
    if (ap.id === 'noah') {
      return `Owen,\n\nI have ridden for the Grey since before the ravens nested on Grey City’s walls, and I have asked for little. ${land} My loyalty is ${v} in 100, and it will not rise by itself.\n\nGrant me a village, send a gift, or let me share the plunder of your wars. A lord who is not valued begins to look at other banners.\n\n${ap.name}`;
    }
    return `Owen,\n\nI write plainly, as a soldier should. ${land} The men ask when they will be paid, and I have no good answer. My loyalty is ${v} in 100.\n\nRemember your friends, my king. Send a gift, grant me land, or share with me the loot of your victories. A man who is overlooked looks elsewhere for a lord.\n\n${ap.name}`;
  }
  function queueComplaint(ap) {
    addLetter({
      from: ap.id, to: 'player', sentDay: day, arriveDay: day + LETTER_RULES.travelDays,
      kind: 'complaint', subject: `A complaint from ${ap.name}`, body: complaintBody(ap),
      faction: PLAYER_FACTION, delivered: false, read: false,
    });
  }
  // Every new day: loyalty creeps back toward start for a lord you do not wrong; a sullen
  // lord writes a complaint now and then; a lord with no loyalty left leaves for a rival king.
  function updateLordLoyalty() {
    const R = LORD_LOYALTY_RULES;
    const msgs = [];
    for (const ap of [...allyParties]) {
      const L = lordLoyalty[ap.id];
      if (!L) continue;
      if (L.value <= R.leaveAt) {
        const left = lordLeaves(ap);
        if (left) {
          msgs.push(`${left.name} has left your service and rides for ${left.leader} of ${left.short}!`);
          sfxc('warn');
        }
        continue;
      }
      if (L.value < R.start) L.value = Math.min(R.start, L.value + R.driftUp);
      if (L.value < R.complaintBelow && (L.complaintDay === 0 || day >= L.complaintDay + R.complaintEvery)) {
        L.complaintDay = day;
        queueComplaint(ap);
      }
    }
    return msgs;
  }
  function doLordGift(lordId) {
    const ap = allyParties.find((a) => a.id === lordId);
    const L = lordLoyalty[lordId];
    const R = LORD_LOYALTY_RULES;
    if (!ap || !L) return false;
    if (L.giftDay === day) { ordersMsg = `${ap.name} has already had a gift from you today.`; renderOrdersPanel(); return false; }
    if (army.gold < R.giftCost) { ordersMsg = `A fitting gift costs ${R.giftCost} gold. You have ${army.gold}.`; renderOrdersPanel(); return false; }
    army.gold -= R.giftCost;
    L.giftDay = day;
    const v = adjustLoyalty(lordId, R.giftGain);
    ordersMsg = `You give ${ap.name} a gift of ${R.giftCost} gold. His loyalty is now ${v}/100.`;
    sfxc('coin');
    showToast(ordersMsg);
    save();
    renderOrdersPanel();
    updateHud();
    return true;
  }
  // Offer a captured rival captain a place in the Grey. He brings his old host, becomes one
  // of your lords and must earn his keep: he starts with low loyalty. His old kingdom
  // loses favour with you.
  function doTurnLord(id) {
    const p = openPanelFor;
    const ep = enemyParties.find((e) => e.id === id);
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !ep || ep.turned) return false;
    if (ep.role !== 'captain') return false;
    const inParty = army.captiveLords.includes(id);
    const inDungeon = dungeonOf(p).includes(id);
    if (!inParty && !inDungeon) return false;
    const R = LORD_LOYALTY_RULES;
    if (army.gold < R.turnCost) { townSay(`A place in the Grey needs a gift of ${R.turnCost} gold. You have ${army.gold}.`); renderTownPanel(); return false; }
    army.gold -= R.turnCost;
    army.captiveLords = army.captiveLords.filter((x) => x !== id);
    p.dungeon = dungeonOf(p).filter((x) => x !== id);
    ep.turned = true;
    ep.alive = false;
    ep.state = 'gone';
    ep.siegeDaysLeft = 0;
    ep.targetId = null;
    ep.aidId = null;
    ep.troops = { ...ep.defTroops };
    syncEnemyVisual(ep);
    const def = turnedLordDef({ ...ep, troops: { ...ep.defTroops } });
    const ap = makeWarband(def, true);
    ap.turned = true;
    allyParties.push(ap);
    ensureWarbandFigure(ap);
    syncEnemyVisual(ap);
    lordLoyalty[ap.id] = { value: R.turnStart, giftDay: 0, complaintDay: 0 };
    const note = bumpRelation(ep.faction, -R.turnFavourLoss);
    townSay(`${captiveName(ep)} kneels and swears service to the Grey as ${ap.name}. He rides out from Grey City with ${warbandTotal(ap)} men. His loyalty is ${R.turnStart}/100 and must be earned.${note}`);
    showToast(`${ap.name} turns his cloak and joins the Grey.`);
    sfxc('good');
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }
  // Take extra warbands off the map before a new campaign starts: lords who turned to the
  // Grey and Grey lords who left for a rival king.
  function removeExtraWarbands() {
    for (let i = allyParties.length - 1; i >= 0; i -= 1) {
      if (!allyParties[i].turned) continue;
      disposeWarbandVisual(allyParties[i]);
      allyParties.splice(i, 1);
    }
    for (let i = enemyParties.length - 1; i >= 0; i -= 1) {
      if (!enemyParties[i].traitor) continue;
      disposeWarbandVisual(enemyParties[i]);
      enemyParties.splice(i, 1);
    }
    for (const ep of enemyParties) { ep.turned = false; ep.traitor = false; ep.traitorDef = null; }
  }
  function applyPlaceLook(p) {
    const l = labels.find((x) => x.place === p);
    if (l) {
      l.el.style.setProperty('--fcol', p.factionDef.color);
      const flag = l.el.querySelector('.camp-flag');
      if (flag) flag.style.backgroundImage = `url(${flagUrl(p.factionDef)})`;
      l.el.title = `${p.name} · ${p.factionDef.name}`;
    }
    if (p.flagMesh) p.flagMesh.material = flagMatFor(p.factionDef);
  }
  function syncEnemyVisual(ep) {
    const show = ep.alive && (ep.ally || ep.seen !== false);
    const atSea = show && inSeaWater(ep.x, ep.z);
    ep.model.root.visible = show && !atSea;
    ep.ring.visible = show && !atSea;
    const boat = atSea ? warbandBoatModel(ep) : ep._boat;
    if (boat) boat.visible = atSea;
    if (atSea) {
      boat.position.set(ep.x, 0.1, ep.z);
      boat.rotation.y = ep.yaw;
    }
    // A war party of a kingdom at peace sits at home: show it as a neutral party.
    ep.labelEl.classList.toggle('peace-label', !ep.ally && dipStatus(ep.faction) === 'peace');
    if (!show) {
      ep.labelEl.style.display = 'none';
      return;
    }
    ensureWarbandFigure(ep);
    ep.model.root.position.set(ep.x, 0, ep.z);
    ep.model.root.rotation.y = ep.yaw;
    ep.ring.position.set(ep.x, 0.08, ep.z);
    const ordPlace = ep.order && ep.order.type !== 'attack' && ep.order.placeId ? byId.get(ep.order.placeId) : null;
    const ordFoe = ep.order && ep.order.type === 'attack' ? enemyParties.find((e) => e.id === ep.order.partyId) : null;
    const raidPlace = ep.state === 'raid' ? byId.get(ep.raidId || ep.targetId) : null;
    ep.labelEl.textContent = `${ep.name} · ${enemyTotal(ep)}${ep.aidId ? ' · aid' : ''}${raidPlace ? ` · raids ${raidPlace.name}` : ''}${ordPlace ? ` · raid ${ordPlace.name}` : ''}${ordFoe ? ` · attack ${ordFoe.name}` : ''}`;
    ep.labelEl.classList.toggle('siege', ep.state === 'siege' || ep.state === 'raid');
  }
  function animateEnemy(ep, dt) {
    const m = ep.model;
    const sp = ep.speedNow || 0;
    const sf = clamp(sp / 5, 0, 1);
    ep.phase += dt * (3 + sp * 1.15);
    const show = ep.alive && (ep.ally || ep.seen !== false);
    const atSea = show && inSeaWater(ep.x, ep.z);
    const boat = atSea ? warbandBoatModel(ep) : ep._boat;
    if (boat) boat.visible = atSea;
    m.root.visible = show && !atSea;
    ep.ring.visible = show && !atSea;
    if (atSea) {
      boat.position.set(ep.x, 0.1 + Math.sin(ep.phase * 0.6) * 0.08, ep.z);
      boat.rotation.y = ep.yaw;
      boat.rotation.z = Math.sin(ep.phase * 0.5) * 0.03;
    }
    const amp = 0.06 + 0.6 * sf;
    const offs = [0, Math.PI, Math.PI, 0];
    for (let i = 0; i < 4; i += 1) m.legs[i].rotation.x = Math.sin(ep.phase + offs[i]) * amp;
    m.body.position.y = m.bodyY + Math.abs(Math.sin(ep.phase)) * 0.075 * sf;
    m.torso.rotation.x += (0.05 + 0.25 * sf - m.torso.rotation.x) * (1 - Math.exp(-8 * dt));
    m.root.position.set(ep.x, 0, ep.z);
    m.root.rotation.y = ep.yaw;
    ep.ring.position.set(ep.x, 0.08, ep.z);
  }
  function resetEnemyParties() {
    for (const ep of warbands()) {
      // Undo any crown a lord took in an earlier campaign.
      if (ep.baseName) ep.name = ep.baseName;
      if (ep.baseCaptain) ep.captain = ep.baseCaptain;
      if (ep.baseRole) ep.role = ep.baseRole;
      if (ep.baseCharId) ep.charId = ep.baseCharId;
      const home = places.find((p) => p.capital && p.faction === ep.faction) || places[0];
      const isLord = ep.role === 'lord';
      const isOutlaw = ep.role === 'outlaw';
      const spot = isOutlaw ? { x: ep.campX, z: ep.campZ } : homeSpot(ep, home);
      ep.troops = { ...ep.defTroops };
      ep.x = spot.x;
      ep.z = spot.z;
      ep.yaw = 0;
      ep.alive = true;
      ep.executed = false;
      ep.state = ep.ally || isOutlaw ? 'march' : 'muster';
      ep.readyDay = ep.ally ? 1 : (isOutlaw ? 1 : (isLord ? LORD_MUSTER_DAYS : (ep.role === 'captain' ? 2 : 1)));
      ep.respawnDay = 0;
      ep.siegeDaysLeft = 0;
      ep.raidDaysLeft = 0;
      ep.targetId = null;
      ep.huntId = null;
      ep.raidId = null;
      ep.aidId = null;
      ep.siegeAidId = null;
      ep.order = null;
      ep.rivalId = null;
      ep.lastRaidId = null;
      ep.plunder = 0;
      ep.lastRobDay = 0;
      ep.speedNow = 0;
      ep.seen = ep.ally;
      syncEnemyVisual(ep);
    }
  }
  // ---------- Town contracts and royal quests
  function contractKey(type, targetId) {
    return `${type}:${targetId}`;
  }
  // Targets already promised by an offer or an active contract.
  function openTargetKeys() {
    const s = new Set();
    for (const c of contracts.active) s.add(contractKey(c.type, c.targetId));
    for (const p of places) for (const c of p.offers || []) s.add(contractKey(c.type, c.targetId));
    return s;
  }
  function contractCandidates() {
    const taken = openTargetKeys();
    return {
      bounty: enemyParties.filter((e) => e.alive && atWarWithGrey(e.faction) && !taken.has(contractKey('bounty', e.id))),
      raid: places.filter((p) => p.kind === 'village' && atWarWithGrey(p.owner) && !taken.has(contractKey('raid', p.id))),
      deliver: CONTRACT_RULES.deliverGoods.filter((g) => ITEMS[g] && !taken.has(contractKey('deliver', g))),
    };
  }
  function randInt(lo, hi) {
    return lo + Math.floor(Math.random() * (hi - lo + 1));
  }
  function makeOffer(p, type, cands) {
    contracts.seq += 1;
    const id = `ct${contracts.seq}`;
    const expiresDay = day + randInt(CONTRACT_RULES.daysMin, CONTRACT_RULES.daysMax);
    const base = { id, type, issuerId: p.id, need: 1, expiresDay };
    if (type === 'bounty' && cands.bounty.length) {
      const e = cands.bounty[Math.floor(Math.random() * cands.bounty.length)];
      const r = CONTRACT_RULES.bounty[e.role] || CONTRACT_RULES.bounty.captain;
      return { ...base, targetId: e.id, targetName: e.name, reward: randInt(r[0], r[1]), title: `Break ${e.name}` };
    }
    if (type === 'raid' && cands.raid.length) {
      const q = cands.raid[Math.floor(Math.random() * cands.raid.length)];
      const r = CONTRACT_RULES.raid;
      return { ...base, targetId: q.id, targetName: q.name, reward: randInt(r[0], r[1]), title: `Raid ${q.name}` };
    }
    if (type === 'deliver' && cands.deliver.length) {
      const g = cands.deliver[Math.floor(Math.random() * cands.deliver.length)];
      const need = randInt(CONTRACT_RULES.deliverMin, CONTRACT_RULES.deliverMax);
      const reward = need * ITEMS[g].value + randInt(CONTRACT_RULES.deliverBonusMin, CONTRACT_RULES.deliverBonusMax);
      return { ...base, targetId: g, targetName: ITEMS[g].name, need, reward, title: `Deliver ${need} ${ITEMS[g].name} to ${p.name}` };
    }
    return null;
  }
  // Fill a town's contract board up to the offer limit. Only towns you own post work.
  function rollOffers(p) {
    if (!p.offers) p.offers = [];
    if (p.kind !== 'town' || p.owner !== PLAYER_FACTION) return;
    const cands = contractCandidates();
    const types = ['bounty', 'raid', 'deliver'].sort(() => Math.random() - 0.5);
    for (const t of types) {
      if (p.offers.length >= CONTRACT_RULES.offersPerTown) break;
      const c = makeOffer(p, t, cands);
      if (c) {
        p.offers.push(c);
        cands[t] = [];
      }
    }
  }
  function contractDaysText(c) {
    const d = Math.max(0, c.expiresDay - day);
    if (d <= 0) return 'last day';
    return `${d} ${d === 1 ? 'day' : 'days'} left`;
  }
  // One line that says what a contract asks for, used in the town and party panels.
  function contractLine(c) {
    if (c.type === 'bounty') return `Break ${c.targetName} in battle · ${contractDaysText(c)}`;
    if (c.type === 'raid') return `Win a raid on ${c.targetName} · ${contractDaysText(c)}`;
    const town = byId.get(c.issuerId);
    return `Bring ${c.need} ${ITEMS[c.targetId].name} to ${town ? town.name : 'town'} (you have ${itemQty(c.targetId)}) · ${contractDaysText(c)}`;
  }
  function validContract(c) {
    return !!c && typeof c.id === 'string' && ['bounty', 'raid', 'deliver'].includes(c.type)
      && typeof c.targetId === 'string' && typeof c.reward === 'number' && typeof c.title === 'string';
  }
  // Accept a contract posted in the town you are visiting.
  function doAcceptContract(id) {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town') return false;
    if (contracts.active.length >= CONTRACT_RULES.maxActive) {
      townSay(`You can hold at most ${CONTRACT_RULES.maxActive} contracts. Finish one first.`);
      return false;
    }
    const idx = (p.offers || []).findIndex((c) => c.id === id);
    if (idx < 0) return false;
    const c = p.offers.splice(idx, 1)[0];
    contracts.active.push(c);
    townSay(`Contract accepted: ${c.title}. Reward ${c.reward} gold.`);
    sfxc('contract');
    save();
    return true;
  }
  // Hand over goods for a deliver contract in the town that posted it.
  function doDeliverContract(id) {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town') return false;
    const c = contracts.active.find((x) => x.id === id);
    if (!c || c.type !== 'deliver' || c.issuerId !== p.id) return false;
    const good = ITEMS[c.targetId];
    if (!good) return false;
    if (itemQty(c.targetId) < c.need) {
      townSay(`You need ${c.need} ${good.name}. You have ${itemQty(c.targetId)}.`);
      return false;
    }
    removeItem(c.targetId, c.need);
    contracts.active = contracts.active.filter((x) => x !== c);
    army.gold += c.reward;
    townSay(`Contract complete: ${c.title}. +${c.reward} gold.`);
    sfxc('contract');
    sfxc('coin');
    save();
    return true;
  }
  // A won fight moves contracts and royal quests forward. Returns lines for the result card.
  function noteProgress(contractType, targetId, questKind) {
    const notes = [];
    if (contractType && targetId) {
      for (const c of [...contracts.active]) {
        if (c.type !== contractType || c.targetId !== targetId) continue;
        contracts.active = contracts.active.filter((x) => x !== c);
        army.gold += c.reward;
        notes.push(`Contract complete: ${c.title} (+${c.reward} gold).`);
      }
    }
    if (questKind) {
      for (const q of ROYAL_QUESTS) {
        if (q.id !== questKind || questsDone.includes(q.id)) continue;
        questsDone.push(q.id);
        army.gold += q.reward;
        notes.push(`Royal quest complete: ${q.title} (+${q.reward} gold).`);
      }
    }
    if (notes.length) sfxc('quest');
    return notes;
  }
  // A town that changes hands stops posting work, and its open contracts lapse.
  function clearTownWork(p) {
    p.offers = [];
    contracts.active = contracts.active.filter((c) => c.issuerId !== p.id);
  }
  function save() {
    try {
      const data = {
        v: SAVE_VERSION,
        garrisonVersion: GARRISON_VERSION,
        day,
        dayTime,
        speed: campSpeed,
        weather: { kind: weather.kind, region: weather.region },
        mapSpread: S,
        party: { x: party.x, z: party.z, yaw: party.yaw },
        army: {
          gold: army.gold,
          foodStock: { ...army.foodStock },
          foodAge: { ...army.foodAge },
          troops: { ...army.troops },
          recruits: army.recruits || 0,
          troopRanks: Object.fromEntries(['foot', 'archer', 'rider'].map((k) => [k, [...(army.troopRanks[k] || [0, 0, 0, 0])]])),
          wounded: { ...army.wounded },
          prisoners: army.prisoners,
          captiveLords: [...army.captiveLords],
          inv: army.inv.map((it) => ({ ...it })),
          weapon: army.weapon,
          armor: army.armor,
        },
        boat: { owned: boat.owned, order: boat.order ? { ...boat.order } : null },
        places: places.map((p) => ({
          id: p.id, owner: p.owner, captured: p.captured, raidedDay: p.raidedDay, desc: p.desc,
          garrison: p.owner === PLAYER_FACTION ? { ...garrisonTroops(p), ranks: garrisonRanks(p) } : garrisonTroops(p),
          offers: (p.offers || []).map((c) => ({ ...c })),
          dungeon: [...dungeonOf(p)],
          lord: p.lord || null,
          projects: Object.fromEntries(Object.keys(p.projects || {}).filter((k) => p.projects[k]).map((k) => [k, projectLevel(p, k)])),
          build: p.build ? { ...p.build } : null,
          prices: { ...(p.prices || {}) },
        })),
        enemies: enemyParties.map((ep) => ({
          id: ep.id, x: ep.x, z: ep.z, yaw: ep.yaw, alive: ep.alive, state: ep.state,
          respawnDay: ep.respawnDay, readyDay: ep.readyDay, siegeDaysLeft: ep.siegeDaysLeft, raidDaysLeft: ep.raidDaysLeft || 0,
          targetId: ep.targetId, lastRaidId: ep.lastRaidId, raidId: ep.raidId || null, aidId: ep.aidId || null, troops: { ...ep.troops },
          plunder: ep.plunder || 0, lastRobDay: ep.lastRobDay || 0,
          turned: !!ep.turned, executed: !!ep.executed, traitor: ep.traitorDef ? { ...ep.traitorDef, troops: { ...ep.traitorDef.troops } } : null,
        })),
        allies: allyParties.map((ap) => ({
          id: ap.id, x: ap.x, z: ap.z, yaw: ap.yaw, alive: ap.alive, state: ap.state,
          respawnDay: ap.respawnDay, readyDay: ap.readyDay, huntId: ap.huntId, raidId: ap.raidId, aidId: ap.aidId || null,
          order: ap.order ? { ...ap.order } : null, turned: !!ap.turned,
          troops: { ...ap.troops },
        })),
        contracts: { active: contracts.active.map((c) => ({ ...c })), seq: contracts.seq },
        diplomacy: Object.fromEntries(DIP_FACTIONS.map((f) => [f, { ...dip[f] }])),
        rivalDiplomacy: Object.fromEntries(Object.entries(rivalDip).map(([k, v]) => [k, { ...v }])),
        fleets: Object.fromEntries(Object.entries(fleets).map(([f, v]) => [f, { ...v }])),
        skills: { level: skills.level, xp: skills.xp, points: skills.points, ranks: { ...skills.ranks } },
        courtship: Object.fromEntries(DIP_FACTIONS.map((f) => [f, { ...court[f] }])),
        letters: { seq: letters.seq, items: letters.items.map((l) => ({ ...l })) },
        companions: Object.fromEntries(hiredCompanions().map((id) => [id, { level: companions[id].level, xp: companions[id].xp, awayUntilDay: companions[id].awayUntilDay || 0, awayTo: companions[id].awayTo || '' }])),
        lordLoyalty: Object.fromEntries(Object.keys(lordLoyalty).map((id) => [id, { ...lordLoyalty[id] }])),
        tournament: tournament ? { ...tournament, guests: tournament.guests ? [...tournament.guests] : [] } : null,
        feast: feast ? { placeId: feast.placeId, guests: [...feast.guests], greeted: { ...feast.greeted }, coronation: !!feast.coronation } : null,
        rivalEvents: Object.fromEntries(DIP_FACTIONS.map((f) => [f, rivalEvents[f] ? { ...rivalEvents[f], guests: [...rivalEvents[f].guests] } : null])),
        caravans: caravans.map((c) => ({ id: c.id, x: c.x, z: c.z, yaw: c.yaw, destId: c.destId, wait: c.wait, escort: c.escort, escortReward: c.escortReward, goods: { ...c.goods }, gold: c.gold, alive: c.alive })),
        talkGreetDays: { ...talkGreetDays },
        siege: siegeOp ? { ...siegeOp } : null,
        smallEvents: { lastDay: lastSmallEventDay, aidCall: aidCall ? { ...aidCall } : null },
        crowns: Object.fromEntries(DIP_FACTIONS.filter((f) => crowns[f]).map((f) => [f, { ...crowns[f] }])),
        questsDone: [...questsDone],
        chronicle: chronicle.map((d) => ({ day: d.day, items: [...d.items] })),
        lastReport,
        winShown,
        finale: { started: finale.started, peaceDays: finale.peaceDays, peaceBrokenDay: finale.peaceBrokenDay, endedDay: finale.endedDay, done: finale.done },
        defeatOpen,
        defeatBy,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      savedAt = Date.now();
    } catch {
      // Storage can be blocked (private mode). The game still works without saving.
    }
  }
  function clearSave() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Ignore blocked storage.
    }
  }
  function hasSave() {
    try {
      return !!localStorage.getItem(SAVE_KEY);
    } catch {
      return false;
    }
  }
  function load() {
    let data;
    try {
      data = JSON.parse(localStorage.getItem(SAVE_KEY) || 'null');
    } catch {
      data = null;
    }
    if (!data || data.v !== SAVE_VERSION) return false;
    day = Math.max(1, data.day || 1);
    dayTime = typeof data.dayTime === 'number' ? data.dayTime : 0.3;
    // Saved map speed. Older saves have none, so they start at normal speed.
    campSpeed = CAMPAIGN_SPEEDS.includes(Number(data.speed)) ? Number(data.speed) : 1;
    // Saves from before the wider map have old positions. Stretch them to the new land.
    const coordScale = data.mapSpread ? S / data.mapSpread : S;
    // Diplomacy. Older saves have none, so they start at peace with the rival kingdoms.
    resetDiplomacy();
    const sdip = data.diplomacy || {};
    for (const f of DIP_FACTIONS) {
      const s = sdip[f];
      if (!s) continue;
      const d = dip[f];
      if (s.status === 'war' || s.status === 'peace' || s.status === 'alliance' || s.status === 'conquered') d.status = s.status;
      if (typeof s.relation === 'number') d.relation = clamp(s.relation, DIPLOMACY_RULES.minRelation, DIPLOMACY_RULES.maxRelation);
      if (typeof s.sinceDay === 'number') d.sinceDay = s.sinceDay;
      if (typeof s.giftDay === 'number') d.giftDay = s.giftDay;
      if (typeof s.letterDay === 'number') d.letterDay = s.letterDay;
      if (typeof s.offerDay === 'number') d.offerDay = s.offerDay;
      // Tribute from a beaten kingdom. Older saves have none.
      if (typeof s.tributeDaysLeft === 'number') d.tributeDaysLeft = clamp(Math.floor(s.tributeDaysLeft), 0, 999);
      if (typeof s.tributePerDay === 'number') d.tributePerDay = Math.max(0, Math.floor(s.tributePerDay));
    }
    // Crowns of the rival kingdoms. Older saves keep their founding kings.
    resetCrowns();
    if (data.crowns && typeof data.crowns === 'object') {
      for (const f of DIP_FACTIONS) {
        const sc = data.crowns[f];
        if (!sc || typeof sc !== 'object') continue;
        const C = LETTER_CHARACTERS[sc.charId];
        if (!C || C.faction !== f) continue;
        setCrown(f, {
          charId: sc.charId,
          name: typeof sc.name === 'string' && sc.name ? sc.name : C.name,
          title: typeof sc.title === 'string' && sc.title ? sc.title : C.title,
        });
      }
    }
    // Rival relations. Older saves have none, so the rival kingdoms start at peace.
    resetRivalDiplomacy();
    const srival = data.rivalDiplomacy || {};
    for (const key of Object.keys(rivalDip)) {
      const s = srival[key];
      if (!s) continue;
      const p = rivalDip[key];
      if (s.status === 'war' || s.status === 'peace' || s.status === 'alliance') p.status = s.status;
      if (typeof s.relation === 'number') p.relation = clamp(s.relation, RIVAL_DIPLOMACY_RULES.minRelation, RIVAL_DIPLOMACY_RULES.maxRelation);
      if (typeof s.sinceDay === 'number') p.sinceDay = s.sinceDay;
      if (typeof s.warDay === 'number') p.warDay = s.warDay;
    }
    // War fleets. Older saves have none; boats start building again when a war needs them.
    resetFleets();
    if (data.fleets && typeof data.fleets === 'object') {
      for (const f of [PLAYER_FACTION, ...DIP_FACTIONS]) {
        const sf = data.fleets[f];
        if (!sf || typeof sf !== 'object') continue;
        const port = sf.portId ? byId.get(sf.portId) : null;
        fleets[f] = {
          orderDay: Math.max(1, Math.floor(sf.orderDay || 1)),
          readyDay: Math.max(1, Math.floor(sf.readyDay || 1)),
          portId: port && port.port ? port.id : null,
          saidReady: !!sf.saidReady,
        };
      }
    }
    // Skills, courtship, tournament and siege camp. Older saves start fresh.
    resetSkills();
    let oldWeaponRank = 0;
    if (data.skills) {
      skills.level = Math.max(1, Math.floor(data.skills.level || 1));
      skills.xp = Math.max(0, Math.floor(data.skills.xp || 0));
      skills.points = Math.max(0, Math.floor(data.skills.points || 0));
      for (const id of Object.keys(SKILLS)) {
        if (data.skills.ranks && typeof data.skills.ranks[id] === 'number') {
          skills.ranks[id] = clamp(Math.floor(data.skills.ranks[id]), 0, SKILL_MAX_RANK);
        }
      }
      // Older saves have one Weapon Master rank. Move it to the skill of the carried weapon.
      if (data.skills.ranks && typeof data.skills.ranks.weapon === 'number') {
        oldWeaponRank = clamp(Math.floor(data.skills.ranks.weapon), 0, SKILL_MAX_RANK);
      }
    }
    resetCourtship();
    const scourt = data.courtship || {};
    for (const f of DIP_FACTIONS) {
      const s = scourt[f];
      if (!s) continue;
      court[f].value = clamp(Math.floor(s.value || 0), 0, 100);
      if (s.status === 'none' || s.status === 'courting' || s.status === 'married') court[f].status = s.status;
      court[f].giftDay = s.giftDay || 0;
      court[f].greetDay = s.greetDay || 0;
      court[f].complimentDay = s.complimentDay || 0;
      court[f].storyDay = s.storyDay || 0;
      court[f].visitDay = s.visitDay || 0;
      court[f].letterDay = s.letterDay || 0;
    }
    // Letters. Older saves have none, so the courier bag starts empty.
    resetLetters();
    const slet = data.letters;
    if (slet && Array.isArray(slet.items)) {
      letters.seq = Math.max(0, Math.floor(slet.seq || 0));
      letters.items = slet.items.filter((l) => l && typeof l === 'object'
        && typeof l.id === 'number'
        && (l.from === 'player' || LETTER_CHARACTERS[l.from])
        && (l.to === 'player' || LETTER_CHARACTERS[l.to]))
        .map((l) => ({
          id: l.id,
          from: l.from,
          to: l.to,
          sentDay: Math.max(1, Math.floor(l.sentDay || 1)),
          arriveDay: Math.max(1, Math.floor(l.arriveDay || 1)),
          kind: l.kind || 'note',
          topic: l.topic || '',
          subject: typeof l.subject === 'string' ? l.subject : '',
          body: typeof l.body === 'string' ? l.body : '',
          faction: typeof l.faction === 'string' && (l.faction === PLAYER_FACTION || DIP_FACTIONS.includes(l.faction)) ? l.faction : null,
          offer: l.offer === 'peace' || l.offer === 'alliance' ? l.offer : null,
          expiresDay: Math.max(0, Math.floor(l.expiresDay || 0)),
          arrived: !!l.arrived,
          delivered: l.delivered !== false,
          read: l.read !== false,
          done: !!l.done,
          result: typeof l.result === 'string' ? l.result : '',
        }));
      for (const l of letters.items) if (l.id > letters.seq) letters.seq = l.id;
      trimLetters();
    }
    tournament = null;
    if (data.tournament && byId.get(data.tournament.placeId)) {
      const grand = !!data.tournament.grand;
      const foreign = !grand && data.tournament.foreign && DIP_FACTIONS.includes(data.tournament.foreign) ? data.tournament.foreign : null;
      const rounds = grand ? GRAND_TOURNAMENT.rounds : foreign ? RIVAL_EVENT_RULES.tournamentRounds : TOURNAMENT_ROUNDS;
      tournament = {
        placeId: data.tournament.placeId,
        round: clamp(Math.floor(data.tournament.round || 1), 1, rounds),
        grand,
        rounds,
        prize: grand ? GRAND_TOURNAMENT.prize : foreign ? RIVAL_EVENT_RULES.tournamentPrize : TOURNAMENT_PRIZE,
        guests: Array.isArray(data.tournament.guests) ? data.tournament.guests.filter((id) => LETTER_CHARACTERS[id]) : [],
      };
      if (foreign) tournament.foreign = foreign;
    }
    feast = null;
    if (data.feast && byId.get(data.feast.placeId) && Array.isArray(data.feast.guests)) {
      const guests = data.feast.guests.filter((id) => LETTER_CHARACTERS[id]);
      if (guests.length) {
        feast = { placeId: data.feast.placeId, guests, greeted: {}, coronation: !!data.feast.coronation };
        for (const id of guests) if (data.feast.greeted && data.feast.greeted[id]) feast.greeted[id] = true;
      }
    }
    for (const k of Object.keys(talkGreetDays)) delete talkGreetDays[k];
    if (data.talkGreetDays && typeof data.talkGreetDays === 'object') {
      for (const [id, d] of Object.entries(data.talkGreetDays)) if (typeof d === 'number') talkGreetDays[id] = d;
    }
    talk.open = false;
    siegeOp = null;
    if (data.siege && byId.get(data.siege.placeId) && SIEGE_METHODS[data.siege.method]) {
      siegeOp = {
        placeId: data.siege.placeId,
        method: data.siege.method,
        daysLeft: Math.max(0, Math.floor(data.siege.daysLeft || 0)),
        totalDays: Math.max(1, Math.floor(data.siege.totalDays || SIEGE_METHODS[data.siege.method].days)),
      };
    }
    if (data.party) {
      party.x = clamp((data.party.x || 0) * coordScale, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      party.z = clamp((data.party.z || 0) * coordScale, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      party.yaw = data.party.yaw || 0;
    }
    // Boat. Older saves have none.
    boat.owned = false;
    boat.order = null;
    boatWarned = false;
    if (data.boat && typeof data.boat === 'object') {
      boat.owned = !!data.boat.owned;
      const bo = data.boat.order;
      const bp = bo && bo.portId ? byId.get(bo.portId) : null;
      if (!boat.owned && bp && bp.port) boat.order = { portId: bp.id, readyDay: Math.max(1, Math.floor(bo.readyDay || 1)) };
    }
    party.onWater = boat.owned && inSeaWater(party.x, party.z);
    if (data.army) {
      army.gold = Math.max(0, data.army.gold || 0);
      army.foodStock = {};
      army.foodAge = {};
      for (const k of Object.keys(FOODS)) {
        army.foodStock[k] = Math.max(0, Math.floor((data.army.foodStock && data.army.foodStock[k]) || 0));
        army.foodAge[k] = Math.max(0, Math.floor((data.army.foodAge && data.army.foodAge[k]) || 0));
      }
      if (!data.army.foodStock && typeof data.army.food === 'number') {
        // Older saves carry one number for food. It becomes grain, which keeps for a long time.
        army.foodStock.grain = Math.max(0, Math.floor(data.army.food || 0));
      }
      army.troops = { ...START.troops, ...(data.army.troops || {}) };
      army.recruits = Math.max(0, Math.floor(data.army.recruits || 0));
      army.troopRanks = {};
      for (const k of ['foot', 'archer', 'rider']) {
        const sr = data.army.troopRanks && Array.isArray(data.army.troopRanks[k]) ? data.army.troopRanks[k] : null;
        army.troopRanks[k] = sr && sr.length === 4 ? sr.map((n) => Math.max(0, Math.floor(n || 0))) : [0, 0, 0, 0];
      }
      syncTroopRanks();
      army.wounded = { foot: 0, archer: 0, rider: 0, ...(data.army.wounded || {}) };
      army.prisoners = Math.max(0, data.army.prisoners || 0);
      army.captiveLords = Array.isArray(data.army.captiveLords)
        ? data.army.captiveLords.filter((id) => enemyParties.some((e) => e.id === id))
        : [];
      army.inv = (data.army.inv || []).filter((it) => ITEMS[it.id]).map((it) => ({ id: it.id, qty: Math.max(1, it.qty || 1) }));
      army.weapon = ITEMS[data.army.weapon] ? data.army.weapon : START.weapon;
      army.armor = ITEMS[data.army.armor] ? data.army.armor : START.armor;
    }
    if (oldWeaponRank > 0) {
      const ws = weaponSkillFor(army.weapon);
      skills.ranks[ws] = clamp(Math.max(skills.ranks[ws] || 0, oldWeaponRank), 0, SKILL_MAX_RANK);
    }
    // Extra warbands from the last campaign: captains who turned to the Grey (saved in
    // `allies`) and Grey lords who left for a rival king (saved in `enemies`). A lord who
    // left your service is saved as a traitor war party, so he is no ally any more.
    if (Array.isArray(data.allies)) {
      const savedAllyIds = new Set(data.allies.map((a) => a && a.id));
      for (let i = allyParties.length - 1; i >= 0; i -= 1) {
        if (savedAllyIds.has(allyParties[i].id)) continue;
        disposeWarbandVisual(allyParties[i]);
        allyParties.splice(i, 1);
      }
    }
    for (const sa of Array.isArray(data.allies) ? data.allies : []) {
      if (allyParties.some((a) => a.id === sa.id)) continue;
      const def = ENEMY_PARTIES.find((d) => d.id === sa.id && d.role === 'captain');
      if (!def) continue;
      const ap = makeWarband(turnedLordDef(def), true);
      ap.turned = true;
      allyParties.push(ap);
      ensureWarbandFigure(ap);
      const old = enemyParties.find((e) => e.id === def.id);
      if (old) { old.turned = true; old.alive = false; old.state = 'gone'; old.respawnDay = 0; syncEnemyVisual(old); }
    }
    for (const se of Array.isArray(data.enemies) ? data.enemies : []) {
      if (!se.traitor || enemyParties.some((e) => e.id === se.id)) continue;
      const d = se.traitor;
      if (!d || typeof d.id !== 'string') continue;
      const ep = makeWarband({
        id: d.id, name: d.name || 'Oathbreaker', faction: FACTIONS[d.faction] && d.faction !== PLAYER_FACTION ? d.faction : 'atland',
        role: 'lord', captain: d.captain || d.name || 'Oathbreaker', captainHp: d.captainHp || 160, speed: d.speed || 4, charId: d.charId || undefined,
        troops: { ...(d.troops || { foot: 10, archer: 5, rider: 5 }) },
      }, false);
      ep.traitor = true;
      ep.traitorDef = { ...d, troops: { ...(d.troops || {}) } };
      ep.defTroops = { ...(d.troops || ep.defTroops) };
      enemyParties.push(ep);
    }
    // Companions and lords' loyalty. Older saves start with none hired and content lords.
    resetCompanions();
    if (data.companions && typeof data.companions === 'object') {
      for (const id of Object.keys(COMPANIONS)) {
        const sc = data.companions[id];
        if (!sc) continue;
        companions[id] = {
          level: clamp(Math.floor(sc.level || 1), 1, COMPANION_RULES.maxLevel),
          xp: Math.max(0, Math.floor(sc.xp || 0)),
          awayUntilDay: Math.max(0, Math.floor(sc.awayUntilDay || 0)),
          awayTo: typeof sc.awayTo === 'string' ? sc.awayTo : '',
        };
      }
    }
    resetLordLoyalty();
    for (const ap of allyParties) {
      const sl = data.lordLoyalty && data.lordLoyalty[ap.id];
      if (!sl) continue;
      const L = lordLoyalty[ap.id];
      L.value = clamp(Math.floor(sl.value != null ? sl.value : L.value), LORD_LOYALTY_RULES.min, LORD_LOYALTY_RULES.max);
      L.giftDay = Math.max(0, Math.floor(sl.giftDay || 0));
      L.complaintDay = Math.max(0, Math.floor(sl.complaintDay || 0));
    }
    for (const sp of data.places || []) {
      const p = byId.get(sp.id);
      if (!p) continue;
      p.owner = FACTIONS[sp.owner] ? sp.owner : p.faction;
      p.factionDef = FACTIONS[p.owner] || fallbackFaction;
      p.captured = !!sp.captured;
      p.raidedDay = sp.raidedDay || 0;
      if (typeof sp.desc === 'string') p.desc = sp.desc;
      if (sp.garrison && typeof sp.garrison === 'object') {
        p.garrison = { foot: Math.max(0, sp.garrison.foot || 0), archer: Math.max(0, sp.garrison.archer || 0), rider: Math.max(0, sp.garrison.rider || 0) };
        if (p.owner === PLAYER_FACTION && sp.garrison.ranks && typeof sp.garrison.ranks === 'object') {
          p.garrison.ranks = sp.garrison.ranks;
          p.garrison.ranks = garrisonRanks(p);
        }
      } else if (typeof sp.garrison === 'number') {
        p.garrison = sp.garrison;
      }
      p.offers = Array.isArray(sp.offers) ? sp.offers.filter(validContract).map((c) => ({ ...c })) : null;
      p.dungeon = Array.isArray(sp.dungeon)
        ? sp.dungeon.filter((id) => enemyParties.some((e) => e.id === id))
        : [];
      p.lord = sp.lord && allyParties.some((a) => a.id === sp.lord) ? sp.lord : null;
      p.projects = {};
      if (sp.projects && typeof sp.projects === 'object') {
        for (const id of PROJECT_ORDER) {
          const v = sp.projects[id];
          if (!v) continue;
          // Old saves stored true for a built project: that is level 1.
          const lvl = v === true ? 1 : Math.max(0, Math.min(projectMaxLevel(id), Math.floor(Number(v) || 0)));
          if (lvl > 0) p.projects[id] = lvl;
        }
      }
      p.build = sp.build && PROJECT_RULES[sp.build.id]
        ? {
            id: sp.build.id,
            daysLeft: Math.max(0, Math.floor(sp.build.daysLeft || 0)),
            level: clamp(
              Math.floor(Number(sp.build.level) || 0) || projectLevel(p, sp.build.id) + 1,
              1,
              projectMaxLevel(sp.build.id),
            ),
          }
        : null;
      p.prices = rollGoodPrices();
      if (sp.prices && typeof sp.prices === 'object') {
        for (const g of TRADE_RULES.goods) {
          if (typeof sp.prices[g] === 'number') p.prices[g] = clamp(sp.prices[g], TRADE_RULES.driftMin, TRADE_RULES.driftMax);
        }
      }
      applyPlaceLook(p);
    }
    // Saves from before the stronger rival garrisons give each rival town its new garrison once.
    let garrisonChanged = false;
    if (data.garrisonVersion !== GARRISON_VERSION) {
      for (const p of places) {
        if (p.kind === 'town' && p.owner !== PLAYER_FACTION) {
          p.garrison = capitalGarrisonFor(p.owner);
          garrisonChanged = true;
        }
      }
    }
    for (const se of data.enemies || []) {
      const ep = enemyParties.find((e) => e.id === se.id);
      if (!ep) continue;
      if (ep.turned) {
        ep.alive = false;
        ep.state = 'gone';
        ep.respawnDay = 0;
        syncEnemyVisual(ep);
        continue;
      }
      ep.executed = !!se.executed;
      if (ep.executed) {
        ep.alive = false;
        ep.state = 'gone';
        ep.siegeDaysLeft = 0;
        ep.targetId = null;
        ep.aidId = null;
        syncEnemyVisual(ep);
        continue;
      }
      ep.x = clamp(se.x * coordScale, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      ep.z = clamp(se.z * coordScale, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      ep.yaw = se.yaw || 0;
      ep.alive = !!se.alive;
      ep.state = se.state || 'muster';
      ep.respawnDay = se.respawnDay || 0;
      ep.readyDay = se.readyDay || 0;
      ep.siegeDaysLeft = se.siegeDaysLeft || 0;
      ep.targetId = se.targetId || null;
      ep.lastRaidId = se.lastRaidId || null;
      ep.raidId = se.raidId || null;
      ep.raidDaysLeft = Math.max(0, Number(se.raidDaysLeft) || 0);
      ep.plunder = clamp(Math.floor(se.plunder || 0), 0, OUTLAW_RULES.plunderMax);
      ep.lastRobDay = Math.max(0, Math.floor(se.lastRobDay || 0));
      const aidPlace = se.aidId ? byId.get(se.aidId) : null;
      ep.aidId = aidPlace && aidPlace.kind === 'town' ? aidPlace.id : null;
      // A kingdom at peace or allied with the Grey keeps no siege, hunt or aid duty.
      if (dipStatus(ep.faction) !== 'war') {
        if (ep.state === 'siege' || ep.state === 'aid' || ep.state === 'hunt' || ep.state === 'flee' || ep.state === 'engage') ep.state = 'muster';
        ep.siegeDaysLeft = 0;
        ep.targetId = null;
        ep.aidId = null;
      }
      // A raid from an older or broken save must still make sense: keep it only when the
      // raiders are still at a village that makes sense to raid.
      if (ep.state === 'raid') {
        const rv = byId.get(ep.raidId || ep.targetId);
        const st = dipStatus(ep.faction);
        const okRaid = !!(rv && rv.kind === 'village' && ep.raidDaysLeft > 0 && (ep.role === 'outlaw'
          || (st === 'war' && rv.owner === PLAYER_FACTION && !isRaided(rv))
          || (st === 'peace' && rv.owner !== PLAYER_FACTION && rivalWarFoes(ep.faction).includes(rv.owner) && !isRaided(rv))));
        if (okRaid) {
          ep.raidId = rv.id;
          ep.targetId = rv.id;
        } else {
          ep.state = 'march';
          ep.raidDaysLeft = 0;
          ep.raidId = null;
          ep.targetId = null;
        }
      }
      ep.troops = { ...ep.defTroops, ...(se.troops || {}) };
      // A lord who was crowned king leads his host as the ruler of his realm.
      const crown = crownCharForParty(ep);
      if (crown) {
        ep.name = crown.name;
        ep.captain = crown.name;
        ep.role = 'lord';
      }
      syncEnemyVisual(ep);
    }
    for (const sa of data.allies || []) {
      const ap = allyParties.find((e) => e.id === sa.id);
      if (!ap) continue;
      ap.x = clamp(sa.x * coordScale, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      ap.z = clamp(sa.z * coordScale, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      ap.yaw = sa.yaw || 0;
      ap.alive = !!sa.alive;
      ap.state = sa.state || 'march';
      ap.respawnDay = sa.respawnDay || 0;
      ap.readyDay = sa.readyDay || 0;
      ap.huntId = sa.huntId || null;
      ap.raidId = sa.raidId || null;
      const aidPlace = sa.aidId ? byId.get(sa.aidId) : null;
      ap.aidId = aidPlace && aidPlace.kind === 'town' && aidPlace.owner === PLAYER_FACTION ? aidPlace.id : null;
      ap.siegeAidId = null;
      const ordPlace = sa.order && sa.order.type === 'raid' ? byId.get(sa.order.placeId) : null;
      const ordFoe = sa.order && sa.order.type === 'attack' ? enemyParties.find((e) => e.id === sa.order.partyId) : null;
      ap.order = ordPlace ? { type: 'raid', placeId: ordPlace.id }
        : (ordFoe ? { type: 'attack', partyId: ordFoe.id } : null);
      ap.troops = { ...ap.defTroops, ...(sa.troops || {}) };
      syncEnemyVisual(ap);
    }
    // Rival tournaments and feasts. Older saves have none.
    resetRivalEvents();
    if (data.rivalEvents && typeof data.rivalEvents === 'object') {
      for (const f of DIP_FACTIONS) {
        const se = data.rivalEvents[f];
        const place = se && se.placeId ? byId.get(se.placeId) : null;
        if (!se || !place || place.kind !== 'town') continue;
        rivalEvents[f] = {
          kind: se.kind === 'feast' ? 'feast' : 'tournament',
          placeId: place.id,
          startDay: Math.max(1, Math.floor(se.startDay || 1)),
          endDay: Math.max(1, Math.floor(se.endDay || 1)),
          guests: Array.isArray(se.guests) ? se.guests.filter((id) => LETTER_CHARACTERS[id]) : rivalEventGuests(f, se.kind === 'feast' ? 'feast' : 'tournament'),
        };
        if (!rivalEvents[f].guests.length && rivalEvents[f].kind === 'feast') rivalEvents[f].guests = rivalEventGuests(f, 'feast');
      }
    }
    // Small events on the map and a lord's call for help. Older saves have none.
    lastSmallEventDay = 0;
    aidCall = null;
    if (data.smallEvents && typeof data.smallEvents === 'object') {
      lastSmallEventDay = Math.max(0, Math.floor(data.smallEvents.lastDay || 0));
      const ac = data.smallEvents.aidCall;
      const acPlace = ac && ac.placeId ? byId.get(ac.placeId) : null;
      if (ac && typeof ac === 'object' && acPlace && acPlace.kind === 'village' && typeof ac.lordId === 'string') {
        aidCall = {
          lordId: ac.lordId,
          lordName: String(ac.lordName || 'Your lord'),
          placeId: acPlace.id,
          untilDay: Math.max(1, Math.floor(ac.untilDay || day)),
          reward: Math.max(0, Math.floor(ac.reward != null ? ac.reward : SMALL_EVENT_RULES.aidReward)),
        };
      }
    }
    // Merchant caravans. Older saves start them fresh at their home capitals.
    resetCaravans();
    for (const sc of Array.isArray(data.caravans) ? data.caravans : []) {
      const c = caravans.find((x) => x.id === sc.id);
      if (!c) continue;
      c.x = clamp(sc.x * coordScale, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      c.z = clamp(sc.z * coordScale, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      c.yaw = sc.yaw || 0;
      const dest = sc.destId ? byId.get(sc.destId) : null;
      if (dest && dest.kind === 'town') c.destId = dest.id;
      c.wait = Math.max(0, sc.wait || 0);
      c.escort = !!sc.escort;
      c.escortReward = Math.max(0, Math.floor(sc.escortReward || 0));
      c.gold = Math.max(0, Math.floor(sc.gold || 0));
      c.goods = {};
      for (const g of TRADE_RULES.goods) c.goods[g] = Math.max(0, Math.floor((sc.goods && sc.goods[g]) || 0));
      c.alive = sc.alive !== false;
      syncCaravanVisual(c);
    }
    contracts.active = data.contracts && Array.isArray(data.contracts.active)
      ? data.contracts.active.filter(validContract).map((c) => ({ ...c }))
      : [];
    contracts.seq = Math.max(0, (data.contracts && data.contracts.seq) || 0);
    questsDone = Array.isArray(data.questsDone)
      ? data.questsDone.filter((id) => ROYAL_QUESTS.some((q) => q.id === id))
      : [];
    // A town of yours with no saved board gets fresh offers.
    for (const p of places) {
      if (p.offers === null) {
        p.offers = [];
        rollOffers(p);
      }
    }
    // Daily summary. Older saves have none.
    chronicle = [];
    if (Array.isArray(data.chronicle)) {
      for (const d of data.chronicle) {
        if (!d || !Array.isArray(d.items)) continue;
        const items = d.items.filter((t) => typeof t === 'string' && t);
        if (!items.length) continue;
        chronicle.push({ day: Math.max(1, Math.floor(d.day || 1)), items: items.slice(0, 60) });
      }
      chronicle = chronicle.slice(-CHRONICLE_MAX_DAYS);
    }
    summaryUnread = 0;
    lastReport = data.lastReport || '';
    winShown = !!data.winShown;
    finale.started = !!(data.finale && data.finale.started);
    finale.done = !!(data.finale && data.finale.done);
    finale.peaceDays = data.finale && typeof data.finale.peaceDays === 'number' ? Math.max(0, Math.floor(data.finale.peaceDays)) : 0;
    finale.peaceBrokenDay = data.finale && typeof data.finale.peaceBrokenDay === 'number' ? Math.floor(data.finale.peaceBrokenDay) : 0;
    finale.endedDay = data.finale && typeof data.finale.endedDay === 'number' ? Math.floor(data.finale.endedDay) : 0;
    winMode = 'won';
    weather.kind = data.weather && WEATHER_RULES[data.weather.kind] ? data.weather.kind : 'clear';
    weather.region = landOf(party.x, party.z);
    defeatOpen = !!data.defeatOpen;
    defeatBy = data.defeatBy || '';
    updateWarbandVisibility();
    if (garrisonChanged) save();
    return true;
  }
  // Start a fresh campaign. The player may pick a starting weapon: sword, axe, warhammer or bow.
  function resetCampaign(weaponId) {
    clearSave();
    day = 1;
    dayTime = 0.3;
    campSpeed = 1;
    army.gold = START.gold;
    resetFood();
    army.troops = { ...START.troops };
    army.recruits = 0;
    resetTroopRanks();
    army.wounded = { foot: 0, archer: 0, rider: 0 };
    army.prisoners = 0;
    army.captiveLords = [];
    army.inv = START.inventory.map((it) => ({ ...it }));
    army.weapon = ITEMS[weaponId] && ITEMS[weaponId].type === 'weapon' ? weaponId : START.weapon;
    army.armor = START.armor;
    for (const p of places) {
      const def = SETTLEMENTS.find((s) => s.id === p.id);
      if (!def) continue;
      p.owner = def.faction;
      p.factionDef = FACTIONS[def.faction] || fallbackFaction;
      p.captured = false;
      p.raidedDay = 0;
      p.desc = def.desc;
      p.garrison = defaultGarrison(p);
      p.offers = [];
      p.dungeon = [];
      p.projects = {};
      p.build = null;
      p.prices = rollGoodPrices();
      applyPlaceLook(p);
    }
    resetDiplomacy();
    resetRivalDiplomacy();
    resetFleets();
    resetCrowns();
    removeExtraWarbands();
    resetLordLoyalty();
    resetCompanions();
    compTalk.id = null;
    compTalk.text = '';
    resetEnemyParties();
    resetRivalEvents();
    resetCaravans();
    resetSkills();
    resetCourtship();
    resetLetters();
    pausedOpen = false;
    tournament = null;
    feast = null;
    talk.open = false;
    for (const k of Object.keys(talkGreetDays)) delete talkGreetDays[k];
    siegeOp = null;
    lastSmallEventDay = 0;
    aidCall = null;
    chronicle = [];
    summaryUnread = 0;
    for (const p of places) p.lord = null;
    contracts.active = [];
    contracts.seq = 0;
    questsDone = [];
    for (const p of places) if (p.kind === 'town' && p.owner === PLAYER_FACTION) rollOffers(p);
    boat.owned = false;
    boat.order = null;
    boatWarned = false;
    party.x = home.x;
    party.z = home.z + home.radius + 1.8;
    party.yaw = 0;
    party.moving = false;
    party.speed = 0;
    party.onWater = false;
    dest = null;
    destRing.visible = false;
    atTown = null;
    openPanelFor = null;
    partyOpen = false;
    $ordersPanel.classList.add('hidden');
    ordersFor = null;
    ordersMsg = '';
    diplomacyOpen = false;
    diplomacyMsg = '';
    $diplomacyPanel.classList.add('hidden');
    $courierPanel.classList.add('hidden');
    $summaryPanel.classList.add('hidden');
    $realmPanel.classList.add('hidden');
    summaryOpen = false;
    realmOpen = false;
    realmMsg = '';
    camZoom = 1;
    camFocus.x = MAP_CENTER.x;
    camFocus.z = MAP_CENTER.z;
    applyCamera();
    placeLabels();
    winOpen = false;
    winShown = false;
    resetFinale();
    weather.kind = 'clear';
    weather.region = landOf(party.x, party.z);
    lastWeatherLook = '';
    defeatOpen = false;
    defeatBy = '';
    encounterCooldown = 0;
    clearMapPointers();
    // A new campaign opens in peace. Tell the player how to start a war.
    lastReport = 'All the kingdoms are at peace. Open Diplomacy when you are ready to declare war, or attack a war party on the road.';
    pendingReport = lastReport;
    townMsg = '';
    $panel.classList.add('hidden');
    $partyPanel.classList.add('hidden');
    const talkElR = $('talk-panel');
    if (talkElR) talkElR.classList.add('hidden');
    showTalkModel(null);
    $winPanel.classList.add('hidden');
    $defeatPanel.classList.add('hidden');
    $labels.style.display = '';
    updateHud();
    updateLabelStates();
    refreshPanels();
    animateParty(0, 0);
    updateWarbandVisibility();
    if (active && audio) audio.startCampaignMusic();
    save();
  }
  function triggerDefeat(ep) {
    const gc = greyCity();
    siegeOp = null;
    tournament = null;
    defeatOpen = true;
    defeatBy = ep ? ep.name : '';
    if (audio) audio.stopCampaignMusic();
    sfxc('defeat');
    if (gc) {
      gc.owner = ep ? ep.faction : 'atland';
      gc.factionDef = FACTIONS[gc.owner] || fallbackFaction;
      gc.garrison = zeroGarrison();
      clearTownWork(gc);
      freeDungeon(gc);
      applyPlaceLook(gc);
    }
    $defeatText.textContent = `${defeatBy || 'The enemy'} has taken Grey City. The raven banner is down.`;
    $defeatPanel.classList.remove('hidden');
    $labels.style.display = 'none';
    $panel.classList.add('hidden');
    $partyPanel.classList.add('hidden');
    $diplomacyPanel.classList.add('hidden');
    $courierPanel.classList.add('hidden');
    $summaryPanel.classList.add('hidden');
    $realmPanel.classList.add('hidden');
    summaryOpen = false;
    realmOpen = false;
    realmMsg = '';
    lettersOpen = false;
    lettersMsg = '';
    openPanelFor = null;
    partyOpen = false;
    diplomacyOpen = false;
    party.moving = false;
    party.speed = 0;
    dest = null;
    destRing.visible = false;
    updateHud();
    updateLabelStates();
    save();
  }
  // Each day a lord besieging one of your towns wears down its garrison (and his own host).
  // Grey City falling ends the war; a captured capital falling is retaken by its old kingdom.
  function resolveSieges() {
    const msgs = [];
    for (const ep of enemyParties) {
      if (!ep.alive || ep.state !== 'siege') continue;
      if (dipStatus(ep.faction) !== 'war') {
        ep.state = 'march';
        ep.siegeDaysLeft = 0;
        ep.targetId = null;
        syncEnemyVisual(ep);
        continue;
      }
      const target = ep.targetId ? byId.get(ep.targetId) : null;
      if (!target || target.kind !== 'town' || target.owner !== PLAYER_FACTION) {
        ep.state = 'march';
        ep.siegeDaysLeft = 0;
        ep.targetId = null;
        continue;
      }
      ep.siegeDaysLeft -= 1;
      if (ep.siegeDaysLeft > 0) {
        syncEnemyVisual(ep);
        msgs.push(`${ep.name} still besieges ${target.name}: ${ep.siegeDaysLeft} ${ep.siegeDaysLeft === 1 ? 'day' : 'days'} left. Ride to ${target.name} and defend its castle.`);
        continue;
      }
      const assaultAid = aidersFor(target.id);
      // The assault! If you are in the town, you take command of the walls.
      if (atTown === target && healthyTroops() >= 1 && opts.onBattle) {
        const fight = {
          type: 'siege', side: 'defend', placeId: target.id, placeName: target.name,
          foeFaction: ep.faction, foeTroops: { ...ep.troops }, partyId: ep.id, partyName: ep.name,
          aidIds: assaultAid.map((a) => a.id),
        };
        pendingReport = `${ep.name} storms ${target.name}! You take command of the walls.`;
        lastReport = pendingReport;
        exit();
        opts.onBattle(fight);
        return '';
      }
      // No one of yours stands on the walls: the garrison, and any war parties aiding it, hold the castle alone.
      const garrison = garrisonTotal(target);
      const aidMen = assaultAid.reduce((n, a) => n + enemyTotal(a), 0);
      const defense = garrison + aidMen;
      const enemy = enemyTotal(ep);
      const aidNames = assaultAid.length ? ` with ${assaultAid.map((a) => a.name).join(' and ')} at its side` : '';
      if (enemy > defense) {
        // The castle is stormed. Grey City falling ends the war; a captured capital changes hands again.
        const enemyLoss = Math.min(enemy, Math.max(1, Math.ceil(defense * 0.5)));
        ep.troops = loseFromTroops(ep.troops, enemyLoss);
        target.garrison = zeroGarrison();
        // The aiding war parties are broken with the garrison.
        for (const a of assaultAid) {
          const before = enemyTotal(a);
          a.troops = loseFromTroops(a.troops, Math.min(before, Math.max(1, Math.ceil(before * 0.5))));
          a.aidId = null;
          if (enemyTotal(a) <= 0) scatterWarband(a);
          else {
            a.state = 'march';
            a.readyDay = day + 1;
            syncEnemyVisual(a);
          }
        }
        if (target.id === 'grey-city') {
          triggerDefeat(ep);
          return '';
        }
        const def = SETTLEMENTS.find((s) => s.id === target.id);
        const backFaction = target.faction;
        setOwner(target, ep.faction);
        clearTownWork(target);
        const freedNames = freeDungeon(target);
        target.captured = false;
        target.raidedDay = 0;
        target.garrison = capitalGarrisonFor(ep.faction);
        if (def) target.desc = def.desc;
        // The old kingdom's villages return with its capital.
        const backIds = claimKingdom(backFaction, ep.faction);
        winShown = false;
        resetFinale();
        ep.siegeDaysLeft = 0;
        ep.targetId = null;
        ep.state = 'march';
        ep.readyDay = day + 1;
        // The lord camps by the walls he has just taken back.
        ep.x = target.x - target.radius - 2.7;
        ep.z = target.z;
        syncEnemyVisual(ep);
        const backNote = backIds.length ? ` Its villages return to ${target.factionDef.short}.` : '';
        msgs.push(`${ep.name} stormed ${target.name}${aidNames}! The garrison could not hold the walls, and the ${target.factionDef.short} banner flies over it again.${backNote}${dungeonSentence(freedNames)}`);
        sfxc('warn');
        continue;
      }
      // The garrison and any aiding war parties throw the attackers back.
      const driveLoss = Math.min(enemy, Math.max(1, Math.ceil(enemy * 0.5)));
      ep.troops = loseFromTroops(ep.troops, driveLoss);
      let wallLoss = Math.max(0, Math.min(defense - 1, Math.ceil(enemy * 0.25)));
      const gTake = Math.min(wallLoss, Math.max(0, garrison - 1));
      loseFromGarrison(target, gTake);
      wallLoss -= gTake;
      for (const a of assaultAid) {
        if (wallLoss <= 0) break;
        const before = enemyTotal(a);
        const loss = Math.min(before, wallLoss);
        a.troops = loseFromTroops(a.troops, loss);
        wallLoss -= loss;
        if (enemyTotal(a) <= 0) scatterWarband(a);
        else syncEnemyVisual(a);
      }
      ep.siegeDaysLeft = 0;
      ep.targetId = null;
      if (enemyTotal(ep) <= 0) {
        ep.alive = false;
        ep.state = 'dead';
        ep.respawnDay = day + respawnWait(ep);
        syncEnemyVisual(ep);
        msgs.push(`${target.name}'s garrison${aidNames} threw back ${ep.name}!`);
      } else {
        ep.state = 'march';
        ep.readyDay = day + 2;
        syncEnemyVisual(ep);
        msgs.push(`${target.name}'s garrison${aidNames} held the castle and drove ${ep.name} back!`);
      }
      sfxc('good');
    }
    const msg = msgs.join(' ');
    if (msg) {
      pendingReport = msg;
      lastReport = pendingReport;
    }
    return msg;
  }
  function moveEnemyToward(ep, tx, tz, speed, dt) {
    const dx = tx - ep.x;
    const dz = tz - ep.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.001) return;
    const step = Math.min(speed * dt, dist);
    const nx = clamp(ep.x + (dx / dist) * step, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
    const nz = clamp(ep.z + (dz / dist) * step, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    // Only a warband whose kingdom has boats may cross the open sea. Others stop at the shore.
    const water = inSeaWater(nx, nz);
    if (water && !canSailWarband(ep)) {
      ep.speedNow = 0;
      return;
    }
    ep.x = nx;
    ep.z = nz;
    const wantYaw = Math.atan2(dx, dz);
    ep.yaw += clamp(wrapAngle(wantYaw - ep.yaw), -4 * dt, 4 * dt);
    ep.speedNow = water ? speed * WAR_FLEET_RULES.seaSpeedMul : speed;
  }
  // A rival warband of another kingdom near this one, if any.
  function nearestRival(w, range) {
    let best = null;
    let bd = range;
    for (const o of warbands()) {
      if (o === w || !o.alive || !factionsAtWar(w.faction, o.faction) || o.state === 'siege') continue;
      if (!partiesMeet(w, o)) continue;
      const d = Math.hypot(o.x - w.x, o.z - w.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }
  // Ride away from another party, staying inside the play area.
  function backAwayFrom(w, from, dist, speed, dt) {
    const dx = w.x - from.x;
    const dz = w.z - from.z;
    const d = Math.hypot(dx, dz) || 1;
    const ax = clamp(w.x + (dx / d) * dist, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
    const az = clamp(w.z + (dz / d) * dist, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    moveEnemyToward(w, ax, az, speed, dt);
  }
  // A war party of a kingdom allied with the Grey: it aids Grey towns under siege, hunts the
  // Grey's enemies and raids their villages. It is not yours to order about.
  function updateAlliedKingdomParty(ep, dt) {
    if (warbandStrength(ep) < troopStrength(ep.defTroops) * ALLY_REFIT_SHARE) {
      ep.alive = false;
      ep.state = 'dead';
      ep.targetId = null;
      ep.aidId = null;
      ep.respawnDay = day + 2;
      syncEnemyVisual(ep);
      const msg = `${ep.name} of ${ep.factionDef.short} has too few men left and rides home to raise a new host.`;
      showToast(msg);
      pendingReport = msg;
      lastReport = pendingReport;
      save();
      return;
    }
    // Ride to aid a Grey town under siege.
    const aided = ep.aidId ? byId.get(ep.aidId) : null;
    const stillSieged = !!(aided && aided.kind === 'town' && aided.owner === PLAYER_FACTION
      && enemyParties.some((e) => e.alive && e.state === 'siege' && e.targetId === aided.id));
    if (!stillSieged) {
      ep.aidId = null;
      let best = null;
      let bd = CAPITAL_AID_RANGE;
      for (const q of places) {
        if (q.kind !== 'town' || q.owner !== PLAYER_FACTION) continue;
        if (!canReachPoint(ep, q.x, q.z)) continue;
        if (!enemyParties.some((e) => e.alive && e.state === 'siege' && e.targetId === q.id)) continue;
        const d = Math.hypot(q.x - ep.x, q.z - ep.z);
        if (d <= bd) {
          bd = d;
          best = q;
        }
      }
      if (best) {
        ep.aidId = best.id;
        ep.targetId = null;
        const msg = `${ep.name} of ${ep.factionDef.short} rides to aid ${best.name}!`;
        sfxc('good');
        showToast(msg);
        pendingReport = msg;
        lastReport = pendingReport;
        save();
      }
    }
    if (ep.aidId) {
      const town = byId.get(ep.aidId);
      const spot = aidSpot(town, enemyParties.indexOf(ep));
      ep.state = 'aid';
      if (Math.hypot(spot.x - ep.x, spot.z - ep.z) > 1.2) moveEnemyToward(ep, spot.x, spot.z, ep.speed, dt);
      syncEnemyVisual(ep);
      return;
    }
    // Hunt a hostile war party it thinks it can beat.
    ep.state = 'march';
    let foe = null;
    let fd = Infinity;
    for (const o of warbands()) {
      if (o === ep || !o.alive || o.state === 'siege') continue;
      if (!factionsAtWar(ep.faction, o.faction) || isFriendlyWarband(o)) continue;
      if (!partiesMeet(ep, o)) continue;
      if (!wantsFight(ep, warbandStrength(o))) continue;
      const d = Math.hypot(o.x - ep.x, o.z - ep.z);
      if (d <= ALLY_HUNT_RANGE && d < fd) {
        fd = d;
        foe = o;
      }
    }
    if (foe) {
      ep.targetId = null;
      if (fd > RIVAL_CLASH) moveEnemyToward(ep, foe.x, foe.z, ep.speed, dt);
      return;
    }
    // Raid the nearest village of a kingdom at war with the ally.
    let v = null;
    let vd = Infinity;
    for (const q of places) {
      if (q.kind !== 'village' || q.owner === PLAYER_FACTION || !factionsAtWar(ep.faction, q.owner) || isRaided(q)) continue;
      if (!canReachPoint(ep, q.x, q.z)) continue;
      const d = Math.hypot(q.x - ep.x, q.z - ep.z);
      if (d < vd) {
        vd = d;
        v = q;
      }
    }
    if (v) {
      const d = Math.hypot(v.x - ep.x, v.z - ep.z);
      if (d <= v.radius + 2.4) allyRaid(ep, v);
      else moveEnemyToward(ep, v.x, v.z, ep.speed, dt);
      return;
    }
    // Nothing to do: ride home.
    const home = factionHome(ep.faction);
    if (home) {
      const spot = homeSpot(ep, home);
      if (Math.hypot(spot.x - ep.x, spot.z - ep.z) > 1.6) moveEnemyToward(ep, spot.x, spot.z, ep.speed * 0.7, dt);
    }
  }
  // A war party of a kingdom at peace with the Grey but at war with another rival kingdom:
  // it hunts the rival's war parties and raids the rival's villages.
  function updateRivalWarParty(ep, dt) {
    ep.siegeDaysLeft = 0;
    ep.aidId = null;
    // 1. An enemy warband of the rival kingdom nearby: fight it or give ground.
    const rival = nearestRival(ep, RIVAL_RANGE);
    if (rival) {
      const dRival = Math.hypot(rival.x - ep.x, rival.z - ep.z);
      if (wantsFight(ep, warbandStrength(rival))) {
        ep.state = 'engage';
        ep.rivalId = rival.id;
        moveEnemyToward(ep, rival.x, rival.z, ep.speed, dt);
        return;
      }
      if (dRival <= RIVAL_AVOID) {
        ep.state = 'flee';
        ep.rivalId = rival.id;
        backAwayFrom(ep, rival, 14, ep.speed * 0.95, dt);
        return;
      }
    }
    if (ep.state === 'engage' || ep.state === 'flee' || ep.state === 'hunt') {
      ep.state = 'march';
      ep.rivalId = null;
    }
    if (day < ep.readyDay) return;
    // 2. Raid the nearest village of the rival kingdom it is at war with.
    const foes = rivalWarFoes(ep.faction).filter((f) => f !== PLAYER_FACTION);
    if (!foes.length) return;
    let v = ep.targetId ? byId.get(ep.targetId) : null;
    if (v && (v.kind !== 'village' || !foes.includes(v.owner) || !canReachPoint(ep, v.x, v.z))) v = null;
    if (!v) {
      const all = places.filter((q) => q.kind === 'village' && foes.includes(q.owner) && q.owner !== PLAYER_FACTION && canReachPoint(ep, q.x, q.z));
      const fresh = all.filter((q) => !isRaided(q) && !raidedNow(q) && q.id !== ep.lastRaidId);
      const pool = fresh.length ? fresh : all;
      let bd = Infinity;
      v = null;
      for (const q of pool) {
        const d = Math.hypot(q.x - ep.x, q.z - ep.z);
        if (d < bd) {
          bd = d;
          v = q;
        }
      }
    }
    if (v) {
      ep.targetId = v.id;
      const d = Math.hypot(v.x - ep.x, v.z - ep.z);
      const reach = v.radius + 2.4;
      if (d <= reach) {
        startRaidOnVillage(ep, v);
        const ownerF = FACTIONS[v.owner] || fallbackFaction;
        rivalReport(`${ep.name} of ${ep.factionDef.short} has started to raid ${v.name}, a village of ${ownerF.short}!`);
        return;
      }
      moveEnemyToward(ep, v.x, v.z, ep.speed, dt);
      return;
    }
    // 3. Nothing to raid: ride home.
    const home = factionHome(ep.faction);
    if (home) {
      const spot = homeSpot(ep, home);
      if (Math.hypot(spot.x - ep.x, spot.z - ep.z) > 1.6) moveEnemyToward(ep, spot.x, spot.z, ep.speed * 0.7, dt);
    }
  }
  // A short report about fighting between the rival kingdoms.
  function rivalReport(msg) {
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
  }
  // Append one line to the Summary for the day it happened. A day that already has an
  // entry keeps it; a day with no news yet gets a new one.
  function addChronicleNote(text) {
    if (!text) return;
    const last = chronicle[chronicle.length - 1];
    if (last && last.day === day) {
      if (last.items.length < 60) last.items.push(text);
    } else {
      addChronicleDay(day, [text]);
    }
    if (summaryOpen) renderSummaryPanel();
  }
  // Outlaw news: always write it to the Summary; tell the player only when the band was
  // seen (or when it is one of your own villages that was raided).
  function outlawReport(msg, seen, cue) {
    addChronicleNote(msg);
    if (seen) {
      if (cue) sfxc(cue);
      showToast(msg);
      pendingReport = msg;
      lastReport = pendingReport;
    }
    save();
  }
  // An outlaw band falls on a caravan and takes some of its gold and goods as plunder.
  function outlawRobCaravan(ep, c) {
    const R = OUTLAW_RULES;
    const gold = Math.min(Math.max(0, c.gold || 0), randInt(R.robGoldMin, R.robGoldMax));
    const taken = [];
    let goodsLeft = randInt(R.robGoodsMin, R.robGoodsMax);
    for (const g of TRADE_RULES.goods) {
      if (goodsLeft <= 0) break;
      const n = c.goods[g] || 0;
      if (n <= 0 || Math.random() < 0.3) continue;
      const take = Math.min(n, goodsLeft, randInt(1, R.robGoodsMax));
      if (take <= 0) continue;
      c.goods[g] = n - take;
      goodsLeft -= take;
      taken.push(`${take} ${ITEMS[g].name}`);
    }
    if (gold <= 0 && !taken.length) {
      ep.lastRobDay = day;
      ep.state = 'march';
      return;
    }
    c.gold = Math.max(0, c.gold - gold);
    ep.plunder = Math.min(R.plunderMax, (ep.plunder || 0) + gold);
    ep.lastRobDay = day;
    ep.state = 'march';
    ep.targetId = null;
    c.wait = Math.max(c.wait || 0, 2.4); // the caravan halts to gather itself
    const F = c.factionDef || FACTIONS[c.faction] || fallbackFaction;
    const msg = `${ep.name} robbed the ${F.short} caravan: ${gold} gold${taken.length ? ` and ${taken.join(', ')}` : ''}. They carry the loot back to their camp.`;
    outlawReport(msg, !!ep.seen, 'warn');
  }
  // An outlaw band raids a village of any kingdom. Its militia fights back: a weak militia
  // cannot stop the raid, a strong one makes the band pay in blood for every raid.
  function outlawRaidVillage(ep, v) {
    const R = OUTLAW_RULES;
    const defenders = garrisonTotal(v);
    const defStr = troopStrength(garrisonTroops(v));
    const bandStr = warbandStrength(ep);
    const ownerF = FACTIONS[v.owner] || fallbackFaction;
    const place = v.owner === PLAYER_FACTION ? v.name : `${v.name}, a village of ${ownerF.short}`;
    ep.raidId = null;
    ep.targetId = null;
    ep.raidDaysLeft = 0;
    ep.state = 'march';
    let msg;
    let cue;
    if (defenders > 0 && bandStr < defStr * R.raidMinShare) {
      // The militia is far too strong: they beat the band back.
      const loss = Math.min(enemyTotal(ep), Math.max(1, Math.ceil(enemyTotal(ep) * R.raidHardLossShare)));
      ep.troops = loseFromTroops(ep.troops, loss);
      ep.lastRaidId = v.id;
      ep.readyDay = day + 1;
      msg = `${v.name}'s militia drove off ${ep.name}!`;
      cue = 'good';
    } else {
      // The band falls on the village. A stronger militia makes the fight costly.
      const share = defenders > 0 && bandStr < defStr * R.raidNeed ? R.raidHardLossShare : R.raidLossShare;
      const loss = Math.min(enemyTotal(ep), Math.max(1, Math.ceil(enemyTotal(ep) * share)));
      ep.troops = loseFromTroops(ep.troops, loss);
      v.raidedDay = day;
      v.garrison = zeroGarrison();
      resetFinalePeace();
      ep.lastRaidId = v.id;
      const gold = randInt(R.raidGoldMin, R.raidGoldMax);
      ep.plunder = Math.min(R.plunderMax, (ep.plunder || 0) + gold);
      msg = `${ep.name} raided ${place}! The village pays no tax until it recovers.`;
      cue = 'warn';
    }
    if (enemyTotal(ep) <= 0) scatterWarband(ep);
    syncEnemyVisual(ep);
    updateLabelStates();
    outlawReport(msg, !!ep.seen || v.owner === PLAYER_FACTION, cue);
  }
  // ---------- Village raids take time
  // A raiding warband stops at the edge of the village and needs about a day to plunder it.
  // That gives you time to ride to the village and drive the raiders off in battle. While
  // your party stands in the village, the raiders hold off.
  function raidedNow(p) {
    return enemyParties.some((e) => e.alive && e.state === 'raid' && (e.raidId === p.id || e.targetId === p.id));
  }
  function startRaidOnVillage(ep, v) {
    ep.state = 'raid';
    ep.raidDaysLeft = ENEMY_RAID_DAYS;
    ep.raidId = v.id;
    ep.targetId = v.id;
    ep.speedNow = 0;
    // Stand at the edge of the village on the side the warband came from.
    const dx = ep.x - v.x;
    const dz = ep.z - v.z;
    const d = Math.hypot(dx, dz) || 1;
    ep.x = clamp(v.x + (dx / d) * (v.radius + 2.0), PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
    ep.z = clamp(v.z + (dz / d) * (v.radius + 2.0), PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    ep.yaw = Math.atan2(v.x - ep.x, v.z - ep.z);
    syncEnemyVisual(ep);
    updateLabelStates();
  }
  function cancelRaid(ep) {
    ep.state = 'march';
    ep.raidDaysLeft = 0;
    ep.raidId = null;
    ep.targetId = null;
    syncEnemyVisual(ep);
    updateLabelStates();
  }
  function tickEnemyRaid(ep, dt) {
    const v = byId.get(ep.raidId || ep.targetId);
    const st = dipStatus(ep.faction);
    const ok = !!(v && v.kind === 'village' && !isRaided(v) && (st === 'war'
      ? v.owner === PLAYER_FACTION
      : st === 'peace' && v.owner !== PLAYER_FACTION && rivalWarFoes(ep.faction).includes(v.owner)));
    if (!ok) { cancelRaid(ep); return; }
    // You stand in the village: the raiders hold off while your host is there.
    if (atTown === v && healthyTroops() >= 1) return;
    ep.raidDaysLeft -= dt / DAY_LENGTH;
    if (ep.raidDaysLeft > 0) return;
    ep.raidDaysLeft = 0;
    if (st === 'war') finishAtWarRaid(ep, v);
    else finishRivalRaid(ep, v);
  }
  function tickOutlawRaid(ep, dt) {
    const v = byId.get(ep.raidId || ep.targetId);
    if (!v || v.kind !== 'village' || isRaided(v)) { cancelRaid(ep); return; }
    if (atTown === v && healthyTroops() >= 1) return;
    ep.raidDaysLeft -= dt / DAY_LENGTH;
    if (ep.raidDaysLeft > 0) return;
    ep.raidDaysLeft = 0;
    outlawRaidVillage(ep, v);
  }
  // A war party at war with the Grey finishes its raid on one of your villages.
  function finishAtWarRaid(ep, v) {
    const defenders = garrisonTotal(v);
    if (defenders > 0) {
      const enemyLoss = Math.min(enemyTotal(ep), Math.max(1, Math.ceil(defenders * 0.5)));
      const militiaLoss = Math.min(defenders, Math.max(1, Math.ceil(enemyTotal(ep) * 0.25)));
      ep.troops = loseFromTroops(ep.troops, enemyLoss);
      loseFromGarrison(v, militiaLoss);
    }
    ep.raidDaysLeft = 0;
    ep.raidId = null;
    ep.targetId = null;
    ep.state = 'march';
    let msg;
    let cue;
    if (enemyTotal(ep) <= 0) {
      ep.alive = false;
      ep.state = 'dead';
      ep.respawnDay = day + respawnWait(ep);
      msg = `${v.name}'s militia drove off ${ep.name}!`;
      cue = 'good';
    } else {
      v.raidedDay = day;
      v.garrison = zeroGarrison();
      resetFinalePeace();
      ep.lastRaidId = v.id;
      msg = `${ep.name} raided ${v.name}! It pays no tax until it recovers.`;
      cue = 'warn';
    }
    syncEnemyVisual(ep);
    updateLabelStates();
    if (cue) sfxc(cue);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
  }
  // A rival war party finishes its raid on a village of another rival kingdom.
  function finishRivalRaid(ep, v) {
    const ownerF = FACTIONS[v.owner] || fallbackFaction;
    const defenders = garrisonTotal(v);
    if (defenders > 0) {
      const enemyLoss = Math.min(enemyTotal(ep), Math.max(1, Math.ceil(defenders * 0.5)));
      const militiaLoss = Math.min(defenders, Math.max(1, Math.ceil(enemyTotal(ep) * 0.25)));
      ep.troops = loseFromTroops(ep.troops, enemyLoss);
      loseFromGarrison(v, militiaLoss);
    }
    ep.raidDaysLeft = 0;
    ep.raidId = null;
    ep.targetId = null;
    ep.state = 'march';
    let msg;
    if (enemyTotal(ep) <= 0) {
      ep.alive = false;
      ep.state = 'dead';
      ep.respawnDay = day + respawnWait(ep);
      msg = `${v.name}'s militia drove off ${ep.name} of ${ep.factionDef.short}!`;
    } else {
      v.raidedDay = day;
      v.garrison = zeroGarrison();
      ep.lastRaidId = v.id;
      bumpRival(ep.faction, v.owner, -RIVAL_DIPLOMACY_RULES.raidLoss);
      msg = `${ep.name} of ${ep.factionDef.short} raided ${v.name}, a village of ${ownerF.short}!`;
    }
    syncEnemyVisual(ep);
    updateLabelStates();
    rivalReport(msg);
  }
  // Move one outlaw band for a tick: hunt the player when stronger, ride down the nearest
  // caravan in sight, raid the nearest village its band can take in any kingdom (choosing
  // another kingdom than its last raid when it can), otherwise hold its camp.
  function updateOutlawParty(ep, dt) {
    const R = OUTLAW_RULES;
    ep.speedNow = 0;
    if (day < ep.readyDay) return;
    const dPlayer = Math.hypot(party.x - ep.x, party.z - ep.z);
    if (healthyTroops() >= 1 && dPlayer <= HUNT_RANGE) {
      if (wantsFight(ep, playerStrength())) {
        ep.state = 'hunt';
        ep.targetId = null;
        ep.raidId = null;
        moveEnemyToward(ep, party.x, party.z, ep.speed * 1.05, dt);
        return;
      }
      if (dPlayer <= AVOID_RANGE) {
        ep.state = 'flee';
        ep.targetId = null;
        ep.raidId = null;
        backAwayFrom(ep, party, 14, ep.speed * 1.15, dt);
        return;
      }
    }
    if (ep.state === 'hunt' || ep.state === 'flee') ep.state = 'march';
    // 1. A caravan in sight (every caravan belongs to a rival kingdom): ride it down and
    // rob it, once a day.
    if (ep.lastRobDay !== day) {
      let c = null;
      let cd = R.robSeekRange;
      for (const cv of caravans) {
        if (!cv.alive) continue;
        if (!sameLand(ep.x, ep.z, cv.x, cv.z)) continue;
        const d = Math.hypot(cv.x - ep.x, cv.z - ep.z);
        if (d < cd) {
          cd = d;
          c = cv;
        }
      }
      if (c) {
        ep.state = 'rob';
        ep.targetId = null;
        ep.raidId = null;
        if (cd <= R.robReach) outlawRobCaravan(ep, c);
        else moveEnemyToward(ep, c.x, c.z, ep.speed * 1.05, dt);
        return;
      }
    }
    // 2. A village of any kingdom whose militia the band can take on.
    const canRaid = enemyTotal(ep) >= R.minRaidMen;
    let v = ep.raidId ? byId.get(ep.raidId) : null;
    if (v && (!canRaid || v.kind !== 'village' || isRaided(v) || !sameLand(ep.x, ep.z, v.x, v.z) ||
      warbandStrength(ep) < troopStrength(garrisonTroops(v)) * R.raidMinShare)) v = null;
    if (!v && canRaid) {
      ep.raidId = null;
      const lastOwned = ep.lastRaidId && byId.get(ep.lastRaidId) ? byId.get(ep.lastRaidId).owner : null;
      let near = null;
      let nearD = Infinity;
      let other = null;
      let otherD = Infinity;
      for (const q of places) {
        if (q.kind !== 'village' || isRaided(q) || raidedNow(q) || q.id === ep.lastRaidId) continue;
        if (!sameLand(ep.x, ep.z, q.x, q.z)) continue;
        if (warbandStrength(ep) < troopStrength(garrisonTroops(q)) * R.raidMinShare) continue;
        const d = Math.hypot(q.x - ep.x, q.z - ep.z);
        if (d > R.raidSeekRange) continue;
        if (d < nearD) {
          nearD = d;
          near = q;
        }
        // A village of another kingdom than the last one raided comes first.
        if (q.owner !== lastOwned && d < otherD) {
          otherD = d;
          other = q;
        }
      }
      v = other || near;
      if (v) ep.raidId = v.id;
    }
    if (v) {
      const d = Math.hypot(v.x - ep.x, v.z - ep.z);
      if (d <= v.radius + 2.4) {
        startRaidOnVillage(ep, v);
        const ownerF = FACTIONS[v.owner] || fallbackFaction;
        const place = v.owner === PLAYER_FACTION ? v.name : `${v.name}, a village of ${ownerF.short}`;
        const msg = v.owner === PLAYER_FACTION
          ? `${ep.name} has started to raid ${v.name}! Ride to ${v.name} and drive them off before the raid is done.`
          : `${ep.name} has started to raid ${place}!`;
        outlawReport(msg, !!ep.seen || v.owner === PLAYER_FACTION, 'warn');
      } else {
        ep.state = 'march';
        ep.targetId = null;
        moveEnemyToward(ep, v.x, v.z, ep.speed, dt);
      }
      return;
    }
    // 3. Nothing to take: hold the camp.
    ep.state = 'muster';
    ep.targetId = null;
    if (Math.hypot(ep.campX - ep.x, ep.campZ - ep.z) > 2.2) moveEnemyToward(ep, ep.campX, ep.campZ, ep.speed * 0.75, dt);
  }
  function updateEnemyParties(dt) {
    for (const ep of enemyParties) {
      ep.speedNow = 0;
      if (ep.executed) continue;
      if (!ep.alive) {
        if (day >= ep.respawnDay && !isImprisoned(ep.id)) {
          if (ep.role === 'outlaw') {
            // A beaten band gathers again at its camp, with new men and empty pockets.
            ep.alive = true;
            ep.troops = { ...ep.defTroops };
            ep.x = ep.campX;
            ep.z = ep.campZ;
            ep.yaw = 0;
            ep.state = 'march';
            ep.readyDay = day + 1;
            ep.targetId = null;
            ep.raidId = null;
            ep.raidDaysLeft = 0;
            ep.lastRaidId = null;
            ep.plunder = 0;
            ep.lastRobDay = 0;
            syncEnemyVisual(ep);
          } else {
            const home = factionHome(ep.faction);
            if (home) {
              const spot = homeSpot(ep, home);
              ep.alive = true;
              ep.troops = hostTroops(ep);
              ep.x = spot.x;
              ep.z = spot.z;
              ep.yaw = 0;
              ep.state = 'muster';
              ep.readyDay = day + 1;
              ep.siegeDaysLeft = 0;
              ep.raidDaysLeft = 0;
              ep.raidId = null;
              ep.targetId = null;
              syncEnemyVisual(ep);
            }
          }
        }
        continue;
      }
      // A raid on a village: the warband waits at the village edge until the raid is done.
      if (ep.state === 'raid') {
        if (ep.role === 'outlaw') tickOutlawRaid(ep, dt);
        else tickEnemyRaid(ep, dt);
        animateEnemy(ep, dt);
        continue;
      }
      // Outlaw bands follow their own rules: no kingdom, no sieges and no wars.
      if (ep.role === 'outlaw') {
        updateOutlawParty(ep, dt);
        animateEnemy(ep, dt);
        continue;
      }
      if (ep.state === 'siege') {
        animateEnemy(ep, dt);
        continue;
      }
      // A kingdom at peace keeps its war parties at home. An allied kingdom's war parties
      // fight the Grey's enemies and aid your towns instead.
      const dipState = dipStatus(ep.faction);
      if (dipState === 'peace') {
        // A kingdom at peace with the Grey usually keeps its war parties home. But a
        // kingdom at war with another rival sends its war parties out to fight that war.
        if (rivalWarFoes(ep.faction).length) {
          updateRivalWarParty(ep, dt);
          animateEnemy(ep, dt);
          continue;
        }
        ep.state = 'muster';
        ep.targetId = null;
        ep.rivalId = null;
        ep.siegeDaysLeft = 0;
        ep.aidId = null;
        const home = factionHome(ep.faction);
        if (home) {
          const spot = homeSpot(ep, home);
          if (Math.hypot(spot.x - ep.x, spot.z - ep.z) > 1.6) moveEnemyToward(ep, spot.x, spot.z, ep.speed * 0.7, dt);
        }
        animateEnemy(ep, dt);
        continue;
      }
      if (dipState === 'alliance') {
        updateAlliedKingdomParty(ep, dt);
        animateEnemy(ep, dt);
        continue;
      }
      // A warband of the castle's kingdom rides to aid a town you are besieging.
      if (ep.aidId) {
        const aidPlace = byId.get(ep.aidId);
        const besieged = !!(siegeOp && siegeOp.placeId === ep.aidId && aidPlace && aidPlace.owner === ep.faction);
        if (besieged) {
          const spot = aidSpot(aidPlace, enemyParties.indexOf(ep));
          ep.state = 'aid';
          if (Math.hypot(spot.x - ep.x, spot.z - ep.z) > 1.2) moveEnemyToward(ep, spot.x, spot.z, ep.speed, dt);
          syncEnemyVisual(ep);
          animateEnemy(ep, dt);
          continue;
        }
        ep.aidId = null;
      }
      // 1. You are near. A warband that likes its chances rides at you; an outmatched one
      //    backs away and keeps its distance. Strength decides: 15 men shy away from 30.
      const dPlayer = Math.hypot(party.x - ep.x, party.z - ep.z);
      if (healthyTroops() >= 1 && !party.onWater && sameLand(ep.x, ep.z, party.x, party.z) && dPlayer <= HUNT_RANGE) {
        if (wantsFight(ep, playerStrength())) {
          ep.state = 'hunt';
          ep.rivalId = null;
          moveEnemyToward(ep, party.x, party.z, ep.speed * 1.05, dt);
          animateEnemy(ep, dt);
          continue;
        }
        if (dPlayer <= AVOID_RANGE) {
          ep.state = 'flee';
          ep.rivalId = null;
          backAwayFrom(ep, party, 14, ep.speed * 1.15, dt);
          animateEnemy(ep, dt);
          continue;
        }
      }
      // 2. A warband of another kingdom is near. The same rule applies between rivals:
      //    the one that likes its chances attacks, the other one gives ground.
      const rival = nearestRival(ep, RIVAL_RANGE);
      if (rival) {
        const dRival = Math.hypot(rival.x - ep.x, rival.z - ep.z);
        if (wantsFight(ep, warbandStrength(rival))) {
          ep.state = 'engage';
          ep.rivalId = rival.id;
          moveEnemyToward(ep, rival.x, rival.z, ep.speed, dt);
          animateEnemy(ep, dt);
          continue;
        }
        if (dRival <= RIVAL_AVOID) {
          ep.state = 'flee';
          ep.rivalId = rival.id;
          backAwayFrom(ep, rival, 14, ep.speed * 0.95, dt);
          animateEnemy(ep, dt);
          continue;
        }
      }
      if (ep.state === 'hunt' || ep.state === 'flee' || ep.state === 'engage') {
        ep.state = 'march';
        ep.targetId = null;
        ep.rivalId = null;
      }
      if (day < ep.readyDay) {
        animateEnemy(ep, dt);
        continue;
      }
      let target = ep.targetId ? byId.get(ep.targetId) : null;
      if (target && (target.owner !== PLAYER_FACTION || !canReachPoint(ep, target.x, target.z))) target = null;
      if (!target) {
        target = null;
        ep.targetId = null;
        // Only places on the same shore can be reached, or across the sea once the kingdom has boats.
        const reach = greyVillages().filter((p) => canReachPoint(ep, p.x, p.z));
        if (ep.role === 'lord') {
          const seat = lordTarget(ep);
          // A lord who cannot outnumber a castle's garrison raids villages instead.
          if (seat && (seat.kind !== 'town' || enemyTotal(ep) > garrisonTotal(seat))) target = seat;
          if (!target) {
            const vs = reach.filter((p) => !isRaided(p) && !raidedNow(p) && p.id !== ep.lastRaidId);
            const pool = vs.length ? vs : reach;
            if (pool.length) target = pool[Math.floor(Math.random() * pool.length)];
          }
        } else {
          const vs = reach.filter((p) => !isRaided(p) && p.id !== ep.lastRaidId);
          const pool = vs.length ? vs : reach;
          if (pool.length) target = pool[Math.floor(Math.random() * pool.length)];
        }
        if (!target) {
          const home = factionHome(ep.faction);
          if (home) moveEnemyToward(ep, home.x, home.z, ep.speed * 0.6, dt);
          animateEnemy(ep, dt);
          continue;
        }
        ep.targetId = target.id;
      }
      const reach = target.radius + 2.4;
      const dist = Math.hypot(target.x - ep.x, target.z - ep.z);
      if (dist <= reach) {
        if (target.kind === 'town') {
          const slot = enemyParties.filter((e) => e.alive && e.state === 'siege').length;
          ep.state = 'siege';
          ep.siegeDaysLeft = ENEMY_SIEGE_DAYS;
          // Besiegers stand side by side on the west side of the walls.
          ep.x = target.x - target.radius - 2.7;
          ep.z = target.z - 0.6 + slot * 3.3;
          ep.yaw = Math.atan2(target.x - ep.x, target.z - ep.z);
          syncEnemyVisual(ep);
          const msg = `${ep.name} has begun the siege of ${target.name}! Go to ${target.name} and defend its castle within ${ENEMY_SIEGE_DAYS} days.`;
          sfxc('warn');
          showToast(msg);
          pendingReport = msg;
          lastReport = pendingReport;
          save();
        } else if (isRaided(target) || raidedNow(target)) {
          // Another raid already took or is working on this village: look for other work.
          ep.targetId = null;
          syncEnemyVisual(ep);
        } else {
          startRaidOnVillage(ep, target);
          const msg = `${ep.name} has started to raid ${target.name}! Ride to ${target.name} and drive them off before the raid is done.`;
          sfxc('warn');
          showToast(msg);
          pendingReport = msg;
          lastReport = pendingReport;
          save();
        }
      } else {
        moveEnemyToward(ep, target.x, target.z, ep.speed, dt);
      }
      animateEnemy(ep, dt);
    }
  }
  // Two warbands of rival kingdoms in reach of each other fight a quick skirmish on the map.
  function resolveRivalClashes() {
    const all = warbands();
    for (let i = 0; i < all.length; i += 1) {
      const a = all[i];
      if (!a.alive || a.state === 'siege') continue;
      for (let j = i + 1; j < all.length; j += 1) {
        const b = all[j];
        if (!b.alive || b.state === 'siege' || !factionsAtWar(a.faction, b.faction)) continue;
        if (!partiesMeet(a, b)) continue;
        if (Math.hypot(a.x - b.x, a.z - b.z) > RIVAL_CLASH) continue;
        skirmish(a, b);
      }
    }
  }
  // The stronger host wins. The loser loses about half its men and is thrown back, or is
  // scattered if wiped out. The winner pays in blood too.
  function skirmish(a, b) {
    const sa = warbandStrength(a);
    const sb = warbandStrength(b);
    const ra = sa * (0.85 + Math.random() * 0.3);
    const rb = sb * (0.85 + Math.random() * 0.3);
    const win = ra >= rb ? a : b;
    const lose = win === a ? b : a;
    const loserTotal = warbandTotal(lose);
    const loserLoss = Math.min(loserTotal, Math.max(1, Math.ceil(loserTotal * (0.45 + Math.random() * 0.25))));
    lose.troops = loseFromTroops(lose.troops, loserLoss);
    const winBefore = warbandTotal(win);
    const ratio = Math.min(sa, sb) / Math.max(0.1, Math.max(sa, sb));
    const winLoss = Math.min(Math.max(0, winBefore - 1), Math.ceil(winBefore * (0.1 + 0.22 * ratio)));
    win.troops = loseFromTroops(win.troops, winLoss);
    const wiped = warbandTotal(lose) <= 0;
    lose.siegeDaysLeft = 0;
    lose.raidDaysLeft = 0;
    lose.raidId = null;
    lose.targetId = null;
    lose.rivalId = null;
    if (wiped) {
      lose.alive = false;
      lose.state = 'dead';
      lose.respawnDay = day + respawnWait(lose);
    } else {
      // Thrown back from the field.
      lose.state = 'flee';
      const dx = lose.x - win.x;
      const dz = lose.z - win.z;
      const d = Math.hypot(dx, dz) || 1;
      lose.x = clamp(win.x + (dx / d) * 10, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      lose.z = clamp(win.z + (dz / d) * 10, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    }
    if (win.ally) {
      win.huntId = null;
      win.raidId = null;
    } else {
      win.state = 'march';
      win.targetId = null;
      win.raidId = null;
      win.raidDaysLeft = 0;
    }
    win.rivalId = null;
    // A skirmish between two rival kingdoms makes both sides tire of their war a little.
    if (win.faction !== PLAYER_FACTION && lose.faction !== PLAYER_FACTION) {
      const pair = rivalPair(win.faction, lose.faction);
      if (pair && pair.status === 'war') {
        pair.relation = clamp(pair.relation + RIVAL_DIPLOMACY_RULES.skirmishLoss, RIVAL_DIPLOMACY_RULES.minRelation, RIVAL_DIPLOMACY_RULES.maxRelation);
      }
    }
    syncEnemyVisual(lose);
    syncEnemyVisual(win);
    const outlawFight = win.role === 'outlaw' || lose.role === 'outlaw';
    const msg = outlawFight
      ? (wiped
        ? `${win.name} scattered ${lose.name}! ${win.name} lost ${winLoss} ${winLoss === 1 ? 'man' : 'men'}.`
        : `${win.name} beat ${lose.name} off. ${lose.name} lost ${loserLoss} ${loserLoss === 1 ? 'man' : 'men'} and fell back; ${win.name} lost ${winLoss}.`)
      : (wiped
        ? `${win.name} broke ${lose.name}'s war party and scattered it! ${win.name} lost ${winLoss} ${winLoss === 1 ? 'man' : 'men'}.`
        : `${win.name} beat ${lose.name} in a skirmish. ${lose.name} lost ${loserLoss} ${loserLoss === 1 ? 'man' : 'men'} and fell back; ${win.name} lost ${winLoss}.`);
    if (win.ally && !lose.ally) sfxc('good');
    else if (lose.ally && !win.ally) sfxc('warn');
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
  }
  // A war party with no men left is scattered and musters again a few days later.
  function scatterWarband(w) {
    w.alive = false;
    w.state = 'dead';
    w.targetId = null;
    w.siegeDaysLeft = 0;
    w.aidId = null;
    w.respawnDay = day + respawnWait(w);
    syncEnemyVisual(w);
  }
  // Where a war party waits when it rides to aid a castle: beside the south gate, away from the attackers.
  function aidSpot(place, i) {
    return { x: place.x + (i - 0.5) * 5.2, z: place.z + place.radius + 1.4 };
  }
  // War parties of the kingdom that owns a capital, close enough to come to the aid of its garrison.
  function capitalAid(place) {
    if (!place || place.kind !== 'town') return [];
    return warbands().filter((w) => w.alive && w.faction === place.owner && w.state !== 'siege'
      && (w.aidId === place.id || Math.hypot(w.x - place.x, w.z - place.z) <= CAPITAL_AID_RANGE));
  }
  // War parties that came to aid the garrison in this fight.
  function fightAid(fight) {
    return (fight.aidIds || []).map((id) => warbands().find((w) => w.id === id)).filter((w) => w && w.alive);
  }
  function addTroops(a, b) {
    return { foot: (a.foot || 0) + (b.foot || 0), archer: (a.archer || 0) + (b.archer || 0), rider: (a.rider || 0) + (b.rider || 0) };
  }
  // The nearest enemy warband your lord thinks he can beat. He keeps away from hosts
  // that are too strong for him, and raids villages instead.
  function nearestEnemyTo(w) {
    let best = null;
    let bd = Infinity;
    for (const o of enemyParties) {
      if (!o.alive || o.state === 'siege') continue;
      if (!atWarWithGrey(o.faction)) continue;
      if (o.role === 'outlaw') continue; // lords ride after outlaws only when you order it
      if (!partiesMeet(w, o)) continue;
      if (!wantsFight(w, warbandStrength(o))) continue;
      const d = Math.hypot(o.x - w.x, o.z - w.z);
      if (d < bd) {
        bd = d;
        best = o;
      }
    }
    return best;
  }
  // An allied captain reports what he did: toast, report line and save.
  function allyReport(msg) {
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
  }
  // An allied captain raids a settlement. A village loses its militia and pays no tax
  // until it recovers. A town loses part of its garrison and you take a share of the loot.
  function allyRaid(ap, p) {
    if (p.kind === 'village') {
      const loss = Math.min(Math.max(0, warbandTotal(ap) - 1), Math.max(1, Math.ceil(garrisonTotal(p) * 0.25)));
      ap.troops = loseFromTroops(ap.troops, loss);
      p.raidedDay = day;
      p.garrison = zeroGarrison();
      ap.lastRaidId = p.id;
      ap.raidId = null;
      ap.order = null;
      syncEnemyVisual(ap);
      const msg = `${ap.name} raided ${p.name}! The village pays no tax until it recovers.`;
      sfxc('loot');
      allyReport(msg);
      return msg;
    }
    // Town: strike the garrison, take gold and fall back.
    const garrison = garrisonTotal(p);
    const defLoss = Math.min(Math.max(0, garrison - 1), Math.max(1, Math.ceil(garrison * 0.4)));
    loseFromGarrison(p, defLoss);
    const loss = Math.min(Math.max(0, warbandTotal(ap) - 1), Math.max(1, Math.ceil(garrison * 0.2)));
    ap.troops = loseFromTroops(ap.troops, loss);
    p.raidedDay = day;
    ap.lastRaidId = p.id;
    ap.order = null;
    const gold = 40 + Math.floor(Math.random() * 31);
    army.gold += gold;
    const dx = ap.x - p.x;
    const dz = ap.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    ap.x = clamp(p.x + (dx / d) * 12, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
    ap.z = clamp(p.z + (dz / d) * 12, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
    syncEnemyVisual(ap);
    updateLabelStates();
    const msg = `${ap.name} raided the lands of ${p.name}! You gain ${gold} gold. ${p.name}'s garrison lost ${defLoss} ${defLoss === 1 ? 'man' : 'men'} and will recover in ${RAID_RECOVERY_DAYS} days. ${ap.name} lost ${loss} ${loss === 1 ? 'man' : 'men'}.`;
    sfxc('coin');
    allyReport(msg);
    return msg;
  }
  // Your lords: Lord Noah Cross and Lord Amin Luma ride out to hunt enemy war parties.
  // With no warband to fight they raid the nearest enemy village. A beaten lord rides out
  // from Grey City again after a few days. Click a lord on the map to give him an order.
  function updateAllyParties(dt) {
    for (const ap of allyParties) {
      ap.speedNow = 0;
      // A sullen lord (loyalty under the threshold) takes fewer risks: no aid rides and no
      // hunting of his own. He still obeys an order you give him.
      const loyal = loyaltyOf(ap.id) >= LORD_LOYALTY_RULES.lowLoyalty;
      if (!ap.alive) {
        if (day >= ap.respawnDay) {
          const gc = greyCity();
          if (gc && gc.owner === PLAYER_FACTION) {
            const spot = homeSpot(ap, gc);
            ap.alive = true;
            ap.troops = { ...ap.defTroops };
            ap.x = spot.x;
            ap.z = spot.z;
            ap.yaw = 0;
            ap.state = 'march';
            ap.huntId = null;
            ap.raidId = null;
            syncEnemyVisual(ap);
          }
        }
        continue;
      }
      if (day < ap.readyDay) {
        animateEnemy(ap, dt);
        continue;
      }
      // A lord whose host has been cut down rides home to raise a new one.
      if (warbandStrength(ap) < troopStrength(ap.defTroops) * ALLY_REFIT_SHARE) {
        ap.alive = false;
        ap.state = 'dead';
        ap.huntId = null;
        ap.raidId = null;
        ap.respawnDay = day + 2;
        syncEnemyVisual(ap);
        const msg = `${ap.name} has too few men left to fight on and rides home to raise a new host.`;
        showToast(msg);
        pendingReport = msg;
        lastReport = pendingReport;
        save();
        continue;
      }
      // Ride to join a siege camp of yours outside an enemy town.
      if (ap.siegeAidId) {
        const sp = byId.get(ap.siegeAidId);
        if (!loyal || !siegeOp || siegeOp.placeId !== ap.siegeAidId || !sp || sp.owner === PLAYER_FACTION || !atWarWithGrey(sp.owner)) {
          ap.siegeAidId = null;
        } else {
          ap.state = 'march';
          ap.huntId = null;
          ap.raidId = null;
          const spot = { x: sp.x - sp.radius - 6 - allyParties.indexOf(ap) * 4, z: sp.z + 2 };
          if (Math.hypot(spot.x - ap.x, spot.z - ap.z) > 1.4) moveEnemyToward(ap, spot.x, spot.z, ap.speed, dt);
          syncEnemyVisual(ap);
          animateEnemy(ap, dt);
          continue;
        }
      }
      // A capital of yours is under siege and your lord is near: he rides to aid its garrison.
      const aided = ap.aidId ? byId.get(ap.aidId) : null;
      const stillSieged = !!(aided && aided.kind === 'town' && aided.owner === PLAYER_FACTION
        && enemyParties.some((e) => e.alive && e.state === 'siege' && e.targetId === aided.id));
      if (!stillSieged) {
        ap.aidId = null;
        let best = null;
        let bd = CAPITAL_AID_RANGE;
        for (const q of (loyal ? places : [])) {
          if (q.kind !== 'town' || q.owner !== PLAYER_FACTION) continue;
          if (!enemyParties.some((e) => e.alive && e.state === 'siege' && e.targetId === q.id)) continue;
          const d = Math.hypot(q.x - ap.x, q.z - ap.z);
          if (d <= bd) {
            bd = d;
            best = q;
          }
        }
        if (best) {
          ap.aidId = best.id;
          ap.huntId = null;
          ap.raidId = null;
          const msg = `${ap.name} rides to aid ${best.name}!`;
          sfxc('good');
          showToast(msg);
          pendingReport = msg;
          lastReport = pendingReport;
          save();
        }
      }
      if (ap.aidId) {
        // Stand with the garrison until the siege ends.
        const town = byId.get(ap.aidId);
        const spot = aidSpot(town, allyParties.indexOf(ap));
        ap.state = 'aid';
        if (Math.hypot(spot.x - ap.x, spot.z - ap.z) > 1.2) moveEnemyToward(ap, spot.x, spot.z, ap.speed, dt);
        syncEnemyVisual(ap);
        animateEnemy(ap, dt);
        continue;
      }
      // An attack ordered by the player: ride at the chosen enemy war party.
      if (ap.order && ap.order.type === 'attack') {
        const foe = enemyParties.find((e) => e.id === ap.order.partyId && e.alive && atWarWithGrey(e.faction));
        if (!foe) {
          ap.order = null;
          ap.huntId = null;
          syncEnemyVisual(ap);
          updateLabelStates();
        } else {
          ap.state = 'march';
          ap.huntId = foe.id;
          ap.raidId = null;
          const d = Math.hypot(foe.x - ap.x, foe.z - ap.z);
          if (d <= RIVAL_CLASH && foe.role === 'outlaw') skirmish(ap, foe);
          else if (d > RIVAL_CLASH) moveEnemyToward(ap, foe.x, foe.z, ap.speed, dt);
          animateEnemy(ap, dt);
          continue;
        }
      }
      // A raid ordered by the player: ride to the chosen settlement and raid it.
      if (ap.order && ap.order.type === 'raid') {
        const target = byId.get(ap.order.placeId);
        if (!target || target.owner === PLAYER_FACTION || isRaided(target)) {
          ap.order = null;
          syncEnemyVisual(ap);
          if (target && target.owner !== PLAYER_FACTION) {
            allyReport(`${ap.name} called off the raid on ${target.name}: it was already raided.`);
          }
          updateLabelStates();
        } else {
          ap.state = 'march';
          ap.huntId = null;
          ap.raidId = null;
          const d = Math.hypot(target.x - ap.x, target.z - ap.z);
          if (d <= target.radius + 2.4) {
            allyRaid(ap, target);
          } else {
            moveEnemyToward(ap, target.x, target.z, ap.speed, dt);
            animateEnemy(ap, dt);
          }
          continue;
        }
      }
      // A sullen lord takes no risks on his own: he stays by Grey City unless you order him out.
      if (!loyal) {
        ap.state = 'muster';
        ap.huntId = null;
        ap.raidId = null;
        const gcS = greyCity();
        if (gcS) {
          const home = homeSpot(ap, gcS);
          if (Math.hypot(home.x - ap.x, home.z - ap.z) > 1) moveEnemyToward(ap, home.x, home.z, ap.speed * 0.7, dt);
        }
        syncEnemyVisual(ap);
        animateEnemy(ap, dt);
        continue;
      }
      ap.state = 'march';
      let foe = ap.huntId ? enemyParties.find((e) => e.id === ap.huntId && e.alive && wantsFight(ap, warbandStrength(e))) : null;
      if (!foe) foe = nearestEnemyTo(ap);
      if (foe) {
        ap.huntId = foe.id;
        ap.raidId = null;
        const d = Math.hypot(foe.x - ap.x, foe.z - ap.z);
        if (d > RIVAL_CLASH) moveEnemyToward(ap, foe.x, foe.z, ap.speed, dt);
        animateEnemy(ap, dt);
        continue;
      }
      ap.huntId = null;
      let v = ap.raidId ? byId.get(ap.raidId) : null;
      if (!v || v.owner === PLAYER_FACTION || !atWarWithGrey(v.owner) || !canReachPoint(ap, v.x, v.z)) {
        v = null;
        let bd = Infinity;
        for (const q of places) {
          if (q.kind !== 'village' || q.owner === PLAYER_FACTION || !atWarWithGrey(q.owner)) continue;
          if (!canReachPoint(ap, q.x, q.z)) continue;
          const d = Math.hypot(q.x - ap.x, q.z - ap.z);
          if (d < bd) {
            bd = d;
            v = q;
          }
        }
        ap.raidId = v ? v.id : null;
      }
      if (v) {
        const d = Math.hypot(v.x - ap.x, v.z - ap.z);
        if (d <= v.radius + 2.4) {
          if (!isRaided(v)) {
            allyRaid(ap, v);
          } else {
            ap.raidId = null;
          }
        } else {
          moveEnemyToward(ap, v.x, v.z, ap.speed, dt);
        }
      } else {
        // Nothing to fight: ride home to Grey City.
        const gc = greyCity();
        if (gc) {
          const home = homeSpot(ap, gc);
          if (Math.hypot(home.x - ap.x, home.z - ap.z) > 1) moveEnemyToward(ap, home.x, home.z, ap.speed * 0.7, dt);
        }
      }
      animateEnemy(ap, dt);
    }
  }
  function startBattleFromParty(ep) {
    if (!ep || !ep.alive || !opts.onBattle) return false;
    const fight = {
      type: 'field',
      partyId: ep.id,
      partyName: ep.name,
      foeFaction: ep.faction,
      foeTroops: { ...ep.troops },
    };
    sfxc('horn');
    exit();
    opts.onBattle(fight);
    return true;
  }
  function chaseParty(epOrId) {
    const ep = typeof epOrId === 'string' ? enemyParties.find((e) => e.id === epOrId) : epOrId;
    if (!active || !ep || !ep.alive || mapBlocked()) return false;
    if (!atWarWithGrey(ep.faction)) {
      const F = FACTIONS[ep.faction] || fallbackFaction;
      showToast(dipStatus(ep.faction) === 'alliance'
        ? `${ep.name} is an ally of the Grey.`
        : `You are at peace with ${F.short}. Declare war in the Diplomacy panel to fight them.`);
      return false;
    }
    if (Math.hypot(ep.x - party.x, ep.z - party.z) <= ENCOUNTER_RANGE) {
      return startBattleFromParty(ep);
    }
    atTown = null;
    dest = { x: ep.x, z: ep.z, town: null, party: ep };
    party.moving = true;
    destRing.scale.setScalar(2.0);
    destRing.position.set(dest.x, 0.09, dest.z);
    destRing.visible = true;
    updateHud();
    updateLabelStates();
    return true;
  }
  // Test helper: hold every warband in its camp for a number of days.
  function delayEnemies(days) {
    for (const ep of enemyParties) ep.readyDay = Math.max(ep.readyDay, day + days);
    updateHud();
  }
  // ---- Troop looks for battle: each soldier gets a kingdom and a rank (0..3) ----
  function shuffleInPlace(arr) {
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function weightedRank(weights) {
    let r = Math.random();
    for (let i = 0; i < weights.length; i += 1) {
      if (r < weights[i]) return i;
      r -= weights[i];
    }
    return 0;
  }
  // Your own soldiers keep their real ranks; allied lords and garrisons fill the rest.
  function buildAllyLooks(counts) {
    const looks = {};
    for (const k of ['foot', 'archer', 'rider']) {
      const arr = [];
      const tr = army.troopRanks[k] || [0, 0, 0, 0];
      for (let r = 0; r < 4; r += 1) {
        for (let i = 0; i < Math.max(0, Math.floor(tr[r] || 0)); i += 1) {
          arr.push({ rank: r, faction: PLAYER_FACTION, variant: (Math.random() * 4) | 0 });
        }
      }
      while (arr.length < counts[k]) arr.push({ rank: 0, faction: PLAYER_FACTION, variant: (Math.random() * 4) | 0 });
      looks[k] = shuffleInPlace(arr.slice(0, counts[k]));
    }
    return looks;
  }
  function buildEnemyLooks(counts, weights, faction) {
    const looks = {};
    for (const k of ['foot', 'archer', 'rider']) {
      const arr = [];
      for (let i = 0; i < counts[k]; i += 1) {
        arr.push({ rank: weightedRank(weights), faction, variant: (Math.random() * 4) | 0 });
      }
      looks[k] = shuffleInPlace(arr);
    }
    return looks;
  }
  // How many veterans and elites a foe fields. Lords and castle garrisons have more.
  function enemyRankWeights(fight) {
    if (fight.type === 'raid') return [0.68, 0.22, 0.08, 0.02];
    if (fight.type === 'siege') return fight.side === 'defend' ? [0.55, 0.28, 0.12, 0.05] : [0.3, 0.3, 0.24, 0.16];
    const ep = fight.partyId ? enemyParties.find((e) => e.id === fight.partyId) : null;
    if (ep) {
      if (ep.role === 'lord') return [0.32, 0.3, 0.23, 0.15];
      if (ep.role === 'captain') return [0.44, 0.3, 0.18, 0.08];
      return [0.65, 0.24, 0.09, 0.02];
    }
    return [0.5, 0.28, 0.15, 0.07];
  }
  function getBattleSetup(fight) {
    const foeFaction = fight.foeFaction || 'atland';
    const party = { foot: army.troops.foot, archer: army.troops.archer, rider: army.troops.rider };
    const aid = fightAid(fight);
    const myAid = (fight.allyAidIds || []).map((id) => warbands().find((w) => w.id === id)).filter((w) => w && w.alive);
    let allies = addTroops(party, zeroGarrison());
    let enemies;
    const wallArchers = { blue: 0, red: 0 };
    let allyTrait = FACTION_TRAITS[PLAYER_FACTION] || null;
    let enemyTrait = FACTION_TRAITS[foeFaction] || null;
    let captain = 'Captain';
    let captainHp = 170;
    if (fight.type === 'tournament') {
      // Tournament in the fighting pit: warm-up melees, then a free-for-all. The second
      // round of a normal tournament is fought on horseback. A grand tournament has five
      // rounds: two foot melees, a mounted round, another melee and the free-for-all.
      const rounds = Math.max(1, Math.floor(fight.rounds || TOURNAMENT_ROUNDS));
      const round = clamp(Math.floor(fight.round || 1), 1, rounds);
      const grand = rounds > TOURNAMENT_ROUNDS;
      if (grand) {
        if (round === 1) { allies = { foot: 1, archer: 0, rider: 0 }; enemies = { foot: 2, archer: 0, rider: 0 }; }
        else if (round === 2) { allies = { foot: 1, archer: 0, rider: 0 }; enemies = { foot: 3, archer: 0, rider: 0 }; }
        else if (round === 3) { allies = { foot: 0, archer: 0, rider: 1 }; enemies = { foot: 0, archer: 0, rider: 2 }; }
        else if (round === 4) { allies = { foot: 1, archer: 0, rider: 0 }; enemies = { foot: 3, archer: 0, rider: 0 }; }
        else {
          // Final: a free-for-all. Every fighter in the pit is out for himself.
          allies = { foot: 0, archer: 0, rider: 0 };
          enemies = { foot: 4, archer: 0, rider: 2 };
        }
      } else if (round === 1) {
        allies = { foot: 1, archer: 0, rider: 0 };
        enemies = { foot: 2, archer: 0, rider: 0 };
      } else if (round === 2) {
        allies = { foot: 0, archer: 0, rider: 1 };
        enemies = { foot: 0, archer: 0, rider: 2 };
      } else {
        allies = { foot: 0, archer: 0, rider: 0 };
        enemies = { foot: 4, archer: 0, rider: 2 };
      }
      allyTrait = null;
      enemyTrait = null;
      captain = 'Tournament Champion';
      captainHp = 120;
    } else if (fight.type === 'field' && fight.foeTroops) {
      enemies = { ...fight.foeTroops };
    } else if (fight.type === 'raid') {
      enemies = { ...(VILLAGE_MILITIA[foeFaction] || VILLAGE_MILITIA.atland) };
    } else if (fight.type === 'siege' && fight.side === 'defend') {
      // You, the castle garrison and any war parties that rode to aid you hold the walls.
      const p = byId.get(fight.placeId);
      const gt = p ? garrisonTroops(p) : zeroGarrison();
      allies = addTroops(party, gt);
      for (const w of aid) allies = addTroops(allies, w.troops);
      enemies = { ...(fight.foeTroops || capitalGarrisonFor(foeFaction)) };
    } else if (fight.type === 'siege') {
      // You storm the castle: its garrison and any war parties that rode to aid it hold the
      // walls. Your own lords who joined the siege camp fight beside you.
      const p = byId.get(fight.placeId);
      enemies = p ? { ...garrisonTroops(p) } : capitalGarrisonFor(foeFaction);
      for (const w of aid) enemies = addTroops(enemies, w.troops);
      for (const w of myAid) allies = addTroops(allies, w.troops);
    } else {
      enemies = capitalGarrisonFor(foeFaction);
    }
    for (const k of ['foot', 'archer', 'rider']) {
      allies[k] = Math.max(0, Math.floor(allies[k] || 0));
      enemies[k] = Math.max(0, Math.floor(enemies[k] || 0));
    }
    if (enemies.foot + enemies.archer + enemies.rider < 1) enemies.foot = 1;
    // Some of the castle's archers stand on the walls and shoot over the battlements at the
    // attackers below. In a defense battle they come from your party and the garrison; when
    // you storm a castle they are the garrison's archers.
    if (fight.type === 'siege' && fight.side === 'defend') wallArchers.blue = Math.min(allies.archer, WALL_ARCHER_MAX);
    else if (fight.type === 'siege') wallArchers.red = Math.min(enemies.archer, WALL_ARCHER_MAX);
    // The enemy captain of this fight: the warband's captain, or the captain of the castle.
    if (fight.type !== 'tournament') {
      const ep = fight.partyId ? enemyParties.find((e) => e.id === fight.partyId) : null;
      captain = (ep && ep.captain)
        || (fight.type === 'siege' && fight.side === 'attack' ? CAPITAL_CAPTAIN[foeFaction] : null)
        || 'Captain';
      captainHp = (ep && ep.captainHp) || 170;
    }
    // Battle looks: player troops keep their ranks. Tournament rivals are fighters from
    // every kingdom; other foes get a rank mix that suits who they are.
    let allyLooks;
    let enemyLooks;
    if (fight.type === 'tournament') {
      const guestFactions = [...DIP_FACTIONS, 'grey'];
      const guestRanks = [3, 3, 2, 2, 1, 1];
      const tr = Math.max(1, Math.floor(fight.round || 1));
      allyLooks = {};
      enemyLooks = {};
      for (const k of ['foot', 'archer', 'rider']) {
        allyLooks[k] = Array.from({ length: allies[k] }, () => ({ rank: 3, faction: PLAYER_FACTION, variant: (Math.random() * 4) | 0 }));
        enemyLooks[k] = Array.from({ length: enemies[k] }, (_, i) => ({
          rank: guestRanks[i % guestRanks.length],
          faction: guestFactions[(i + tr - 1) % guestFactions.length],
          variant: (Math.random() * 4) | 0,
        }));
      }
    } else {
      allyLooks = buildAllyLooks(allies);
      enemyLooks = buildEnemyLooks(enemies, enemyRankWeights(fight), foeFaction);
    }
    return {
      allies,
      enemies,
      allyFaction: PLAYER_FACTION,
      allyLooks,
      enemyLooks,
      wallArchers,
      captain,
      captainHp,
      allyTrait,
      enemyTrait,
      allySkillMul: (1 + 0.05 * skillRank('tactics')) * rankBattleMul(),
      foeFaction,
      aid: aid.map((w) => ({ id: w.id, name: w.name, total: enemyTotal(w) })),
      myAid: myAid.map((w) => ({ id: w.id, name: w.name, total: enemyTotal(w) })),
      siegeMethod: fight.siegeMethod || null,
      placeFaction: fight.placeFaction || null,
      tournamentRound: fight.type === 'tournament' ? fight.round : 0,
      // The last round of a tournament is a free-for-all: every fighter fights every other.
      freeForAll: fight.type === 'tournament'
        && clamp(Math.floor(fight.round || 1), 1, Math.max(1, Math.floor(fight.rounds || TOURNAMENT_ROUNDS)))
          >= Math.max(1, Math.floor(fight.rounds || TOURNAMENT_ROUNDS)),
      // The light and the weather of the field where the fight is fought.
      conditions: { weather: weather.kind, phase: phaseName(dayTime) },
    };
  }

  function setText(el, key, text) {
    if (hudText[key] === text) return;
    hudText[key] = text;
    el.textContent = text;
  }

  // Speed buttons: ×1, ×2 and ×4 make the day, travel and every war party go faster.
  function setCampSpeed(v) {
    const n = Number(v);
    campSpeed = CAMPAIGN_SPEEDS.includes(n) ? n : 1;
    paintSpeedButtons();
    return campSpeed;
  }
  function paintSpeedButtons() {
    for (const b of speedBtns) {
      const on = Number(b.dataset.speed) === campSpeed;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  }

  function updateHud() {
    setText($day, 'day', `Day ${day}`);
    setText($phase, 'phase', `${phaseName(dayTime)} · ${weatherRule().name}`);
    setText($res, 'res', `${army.gold} gold · ${foodTotal()} food · ${totalTroops()} troops`);
    if ($courierBtn) {
      const unread = unreadLetters();
      setText($courierBtn, 'courier', unread ? `Courier (${unread})` : 'Courier');
    }
    if ($summaryLabel) {
      setText($summaryLabel, 'summary', summaryUnread ? `Summary (${summaryUnread})` : 'Summary');
      if ($summaryBtn) $summaryBtn.classList.toggle('unread', summaryUnread > 0);
    }
    let status = 'On the open road';
    if (pausedOpen) status = 'Paused';
    else if (openPanelFor) status = `At ${openPanelFor.name}`;
    else if (party.moving && dest && dest.party) status = `Chasing ${dest.party.name}`;
    else if (party.moving && dest && dest.town) status = `Riding to ${dest.town.name}`;
    else if (party.moving) status = 'Riding across the land';
    else if (atTown) status = `At ${atTown.name}`;
    setText($status, 'status', status);
    // Siege and raid warnings under the clock, or the goal of the Last Chapter.
    const sieges = enemyParties.filter((ep) => ep.alive && ep.state === 'siege');
    const raids = enemyParties.filter((ep) => {
      if (!ep.alive || ep.state !== 'raid') return false;
      const v = byId.get(ep.raidId || ep.targetId);
      return !!(v && v.kind === 'village' && v.owner === PLAYER_FACTION);
    });
    const showFinale = !sieges.length && !raids.length && !defeatOpen && allCapitalsOwned() && finale.started && !finale.done;
    $alert.classList.toggle('finale', showFinale);
    if ((sieges.length || raids.length) && !defeatOpen) {
      const parts = [];
      for (const ep of sieges) {
        const t = ep.targetId ? byId.get(ep.targetId) : null;
        parts.push(`${ep.name} besieges ${t ? t.name : 'a town'}`);
      }
      for (const ep of raids) {
        const v = byId.get(ep.raidId || ep.targetId);
        parts.push(`${ep.name} is raiding ${v.name}`);
      }
      let text = parts.join(' · ');
      if (sieges.length) {
        const minDays = Math.min(...sieges.map((ep) => ep.siegeDaysLeft));
        text += ` — ${minDays} ${minDays === 1 ? 'day' : 'days'} left`;
      }
      if (raids.length) text += `${sieges.length ? ' · ' : ' — '}ride to the village and drive the raiders off`;
      $alert.textContent = text;
      $alert.classList.remove('hidden');
    } else if (showFinale) {
      $alert.textContent = finaleReady()
        ? 'The Last Chapter · the peace is kept · hold the coronation games at Grey City'
        : `The Last Chapter · ${finale.peaceDays}/${FINALE_RULES.peaceDays} days of peace · a raid on a Grey village starts the count again`;
      $alert.classList.remove('hidden');
    } else {
      $alert.classList.add('hidden');
    }
    const zin = $('camp-zoom-in');
    const zout = $('camp-zoom-out');
    if (zin) zin.disabled = camZoom >= CAM_ZOOM_MAX - 0.001;
    if (zout) zout.disabled = camZoom <= 1.001;
    paintSpeedButtons();
  }

  function updateLabelStates() {
    for (const l of labels) {
      l.el.classList.toggle('dest', !!(dest && dest.town === l.place));
      l.el.classList.toggle('raided', isRaided(l.place));
    }
  }

  // Put each label above its settlement. A label that finds no clear spot is hidden, so
  // two names never sit on top of each other. HUD boxes count as blocked space too.
  const labelVec = new THREE.Vector3();
  // How far a label may move from its place, in label heights: 0, one row up, one row down…
  const LABEL_ROWS = [0, -1, 1, -2, 2];
  // On a phone the whole map fits in a small window. Zoomed out, the map shows city names
  // in small, flat tags; villages, war parties and caravans get their names once the
  // player zooms in. The place you stand at or ride to always keeps its name.
  const LABEL_MINOR_ZOOM = 1.6; // zoom at which villages, war parties and caravans get labels
  const LABEL_COMPACT_ZOOM = 1.5; // below this zoom the labels use the small, flat style
  function minorLabelsOn() {
    return camZoom >= LABEL_MINOR_ZOOM;
  }
  function setCompactLabels(compact) {
    for (const l of labels) l.el.classList.toggle('compact', compact);
    for (const ep of warbands()) ep.labelEl.classList.toggle('compact', compact);
    for (const c of caravans) c.labelEl.classList.toggle('compact', compact);
  }
  function hudBoxes() {
    const placed = [];
    for (const id of ['camp-where', 'camp-clock', 'camp-topright', 'camp-legend', 'camp-hint', 'camp-alert']) {
      const el = $(id);
      if (!el || el.classList.contains('hidden')) continue;
      const r = logicalRect(el);
      if (r.r - r.l < 1 || r.b - r.t < 1) continue;
      placed.push({ x: (r.l + r.r) / 2, y: (r.t + r.b) / 2, w: r.r - r.l, h: r.b - r.t });
    }
    return placed;
  }
  // Returns true when the label found a clear spot on the map.
  function placeOneLabel(el, worldPos, placed) {
    labelVec.copy(worldPos).project(camera);
    const x = (labelVec.x * 0.5 + 0.5) * lw;
    const y = (-labelVec.y * 0.5 + 0.5) * lh;
    const inside = labelVec.z < 1 && x > -30 && x < lw + 30 && y > -20 && y < lh + 20;
    if (!inside) {
      el.style.display = 'none';
      return false;
    }
    // Show the label before measuring it: a hidden label has no size.
    el.style.display = '';
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const cx = Math.max(4 + w / 2, Math.min(lw - 4 - w / 2, x));
    const gap = h + 5;
    for (const row of LABEL_ROWS) {
      const dy = row * gap;
      const cy = y + dy - 10 - h / 2;
      if (cy < 4 || cy > lh - 4) continue;
      let clear = true;
      for (const r of placed) {
        const ox = Math.min(cx + w / 2, r.x + r.w / 2) - Math.max(cx - w / 2, r.x - r.w / 2);
        const oy = Math.min(cy + h / 2, r.y + r.h / 2) - Math.max(cy - h / 2, r.y - r.h / 2);
        if (ox > 0 && oy > 0) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      placed.push({ x: cx, y: cy, w, h });
      el.style.display = '';
      el.style.left = `${cx.toFixed(1)}px`;
      el.style.top = `${(y + dy).toFixed(1)}px`;
      return true;
    }
    // No clear spot: keep this name off the map.
    el.style.display = 'none';
    return false;
  }
  // A siege or a raid matters most, then the war parties closest to your own.
  function partyRank(ep) {
    return ep.state === 'siege' || ep.state === 'raid' ? -1 : Math.hypot(ep.x - party.x, ep.z - party.z);
  }
  // War parties and caravans move, so this also runs each frame.
  function placePartyLabels(placed) {
    if (!lw || !lh) return;
    camera.updateMatrixWorld();
    let boxes = placed;
    if (!boxes) {
      // Collect the boxes of the labels already on the map.
      boxes = hudBoxes();
      for (const l of labels) {
        if (l.el.style.display === 'none') continue;
        const x = parseFloat(l.el.style.left);
        const y = parseFloat(l.el.style.top);
        const w = l.el.offsetWidth;
        const h = l.el.offsetHeight;
        if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
        boxes.push({ x, y: y - 10 - h / 2, w, h });
      }
    }
    const minorOn = minorLabelsOn();
    const shown = warbands().filter((ep) => ep.alive && (ep.ally || ep.seen !== false));
    shown.sort((a, b) => partyRank(a) - partyRank(b));
    for (const ep of shown) {
      if (!minorOn && ep.state !== 'siege' && ep.state !== 'raid') {
        ep.labelEl.style.display = 'none';
        continue;
      }
      labelVec.set(ep.x, 4.2, ep.z);
      placeOneLabel(ep.labelEl, labelVec, boxes);
    }
    for (const c of caravans) {
      if (!c.alive || !minorOn) {
        c.labelEl.style.display = 'none';
        continue;
      }
      labelVec.set(c.x, 3.6, c.z);
      placeOneLabel(c.labelEl, labelVec, boxes);
    }
  }
  function placeLabels() {
    if (!lw || !lh) return;
    camera.updateMatrixWorld();
    setCompactLabels(camZoom < LABEL_COMPACT_ZOOM);
    const placed = hudBoxes();
    const minorOn = minorLabelsOn();
    // The place you stand at or ride to comes first, then capitals, then other towns,
    // then war parties and caravans, then villages. Two names never overlap.
    const hereOrDest = (l) => l.place === atTown || (dest && dest.town === l.place);
    const majors = labels.filter((l) => hereOrDest(l) || l.place.kind === 'town');
    majors.sort((a, b) => (hereOrDest(b) ? 1 : 0) - (hereOrDest(a) ? 1 : 0) || (b.place.capital ? 1 : 0) - (a.place.capital ? 1 : 0));
    for (const l of majors) placeOneLabel(l.el, l.place.anchor, placed);
    placePartyLabels(placed);
    for (const l of labels) {
      if (l.place.kind === 'town' || hereOrDest(l)) continue;
      if (!minorOn) {
        l.el.style.display = 'none';
        continue;
      }
      placeOneLabel(l.el, l.place.anchor, placed);
    }
  }

  // Rebuild the town panel from the current place, army and day.
  function renderTownPanel() {
    const p = openPanelFor;
    if (!p) return;
    const f = p.factionDef;
    const mine = p.owner === PLAYER_FACTION;
    const total = totalTroops();
    $townKind.textContent = `${p.capital ? 'Capital' : p.kind === 'town' ? 'City' : 'Village'} · ${f.name}`;
    $townName.textContent = p.name;
    $townDesc.textContent = p.desc || '';
    $townDot.style.backgroundColor = f.color;
    $townDot.style.backgroundImage = `url(${flagUrl(f)})`;
    $townOwner.textContent = f.short || f.name;
    $townLeader.textContent = `Leader: ${f.leader || 'Unknown'}${mine ? ' (you)' : ''}`;
    const trait = FACTION_TRAITS[p.owner];
    $townTrait.textContent = `Trait: ${f.trait || 'None'}${trait && trait.desc ? ` — ${trait.desc}` : ''}`;

    let html = '';
    if (mine) {
      // A rival lord at the gates: you can take command of the castle walls.
      const atGates = p.kind === 'town' ? enemyParties.find((e) => e.alive && e.state === 'siege' && e.targetId === p.id) : null;
      if (atGates) {
        html += `<div class="town-row"><button class="act-btn war" type="button" data-act="defend"${healthyTroops() < 1 ? ' disabled' : ''}>Defend the castle <em>Battle</em></button></div>`;
        const rideToAid = allyParties.filter((a) => a.alive && a.aidId === p.id);
        html += `<div class="town-note">${atGates.name} is at the gates with ${enemyTotal(atGates)} men. You, your party of ${healthyTroops()} and the garrison of ${garrisonTotal(p)} hold ${p.name}'s castle.${rideToAid.length ? ` Riding to aid: ${rideToAid.map((a) => `${a.name} (${enemyTotal(a)} men)`).join(', ')}.` : ''}</div>`;
      }
      // Raiders at a village: your men can drive them off in battle.
      const villageRaiders = p.kind === 'village'
        ? enemyParties.filter((e) => e.alive && e.state === 'raid' && (e.raidId === p.id || e.targetId === p.id))
        : [];
      if (villageRaiders.length) {
        const raider = villageRaiders[0];
        html += `<div class="town-row"><button class="act-btn war" type="button" data-act="drive"${healthyTroops() < 1 ? ' disabled' : ''}>Drive off the raiders <em>Battle</em></button></div>`;
        html += `<div class="town-note">${raider.name} is raiding ${p.name} with ${enemyTotal(raider)} men. While your party holds the village, the raiders hold off. Drive them off before the raid is done; if you fall, they go on with the raid.</div>`;
      }
      // The Last Chapter: after all capitals are won, keep the peace, then hold the
      // coronation games at Grey City.
      if (p.id === 'grey-city' && finale.started && !finale.done && allCapitalsOwned()) {
        if (finaleReady()) {
          html += `<div class="town-note"><b>The Last Chapter.</b> The Grey has kept the peace for ${FINALE_RULES.peaceDays} days. Hold the coronation games at ${p.name}: five rounds in the fighting pit, then a feast in the great hall. The kings of the realm will come to pay you respect, and the champion is crowned before them all.</div>`;
        } else {
          html += `<div class="town-note"><b>The Last Chapter.</b> The Grey rules in peace: ${finale.peaceDays} of ${FINALE_RULES.peaceDays} days. If any Grey village is raided, the count starts again. When the peace is kept, the coronation games can be held here.</div>`;
        }
      }
      // Recruit raw recruits. Train them at a training field to pick a branch.
      let row = '<div class="town-row"><span class="town-row-label">Recruit</span>';
      const recruitOff = army.gold < RECRUIT.cost || total >= maxTroops();
      row += `<button class="act-btn" type="button" data-act="recruit" data-troop="recruit"${recruitOff ? ' disabled' : ''}>Recruit <em>${RECRUIT.cost} gold</em></button>`;
      row += '</div>';
      html += row;
      html += `<div class="town-note">Recruits are raw soldiers. Train them at a training field to branch into infantry, archers or cavalry, then promote them through the ranks. You have ${army.recruits || 0} ${army.recruits === 1 ? 'recruit' : 'recruits'}.</div>`;
      // Training field: turn recruits into a branch, and promote branch soldiers up the ranks.
      if (p.kind === 'town') {
        row = '<div class="town-row"><span class="town-row-label">Training field</span>';
        for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
          const off = army.recruits <= 0 || army.gold < B.trainCost;
          row += `<button class="act-btn" type="button" data-act="train" data-branch="${kind}"${off ? ' disabled' : ''}>Train ${B.ranks[0].name} <em>${B.trainCost} gold · 1 recruit</em></button>`;
        }
        row += '</div>';
        html += row;
        let prow = '<div class="town-row"><span class="town-row-label">Promote</span>';
        let anyPromote = false;
        for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
          for (let r = 1; r < B.ranks.length; r += 1) {
            if (branchRankCount(kind, r - 1) <= 0) continue;
            anyPromote = true;
            const cost = TRAINING_RULES.promoteCosts[r - 1] || 25;
            prow += `<button class="act-btn" type="button" data-act="promote" data-branch="${kind}" data-rank="${r}"${army.gold < cost ? ' disabled' : ''}>${B.ranks[r].name} <em>${cost} gold</em></button>`;
          }
        }
        if (anyPromote) {
          prow += '</div>';
          html += prow;
        }
        let rankLine = '<div class="town-note">Ranks: ';
        const bits = [];
        for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
          const nums = B.ranks.map((R, i) => `${branchRankCount(kind, i)} ${R.plural}`).join(' / ');
          bits.push(`${B.name}: ${nums}`);
        }
        rankLine += bits.join(' · ') + '. Each promotion raises a soldier one rank and adds +7% damage in battle.</div>';
        html += rankLine;
      }
      // Your wife lives with you in your capital. You can still raise courtship after marriage.
      if (p.capital) {
        for (const f of DIP_FACTIONS) {
          const C = COURTS[f];
          const cs = court[f];
          if (!C || !cs || cs.status !== 'married') continue;
          const K = COURTSHIP_RULES;
          html += `<div class="town-note">Your wife, ${C.lady}, lives with you in ${p.name}. Courtship ${cs.value}/100.${cs.value < K.warStayNeed ? ` Raise it to ${K.warStayNeed} so she stays loyal if war comes with ${FACTIONS[f].short}.` : ' She will stay loyal if war comes with her homeland.'}</div>`;
          html += '<div class="town-row"><span class="town-row-label">Your wife</span>' +
            `<button class="act-btn" type="button" data-act="talk" data-char="${C.ladyId}" data-ctx="court">Speak with ${C.lady} <em>in person</em></button>` +
            '</div>';
        }
      }
      // Market: food by kind (cheap food spoils fast) and the gear sold here.
      row = '<div class="town-row"><span class="town-row-label">Food</span>';
      for (const [kind, F] of Object.entries(FOODS)) {
        const cost = F.value * FOOD_RULES.buyAmount;
        row += `<button class="act-btn" type="button" data-act="food" data-food="${kind}"${army.gold < cost ? ' disabled' : ''}>${F.name} ×${FOOD_RULES.buyAmount} <em>${cost} gold · keeps ${F.keeps} days</em></button>`;
      }
      row += '</div>';
      html += row;
      html += `<div class="town-note">Your troops eat the food that spoils soonest first. Cheap food goes stale quickly; salted meat and grain keep for a long ride. Buying a kind again starts its clock fresh.${foodStockNote()}</div>`;
      row = '<div class="town-row"><span class="town-row-label">Gear</span>';
      for (const id of p.market || []) {
        const it = ITEMS[id];
        if (!it) continue;
        const owned = itemQty(id) > 0 || army.weapon === id || army.armor === id;
        if (owned) row += `<button class="act-btn" type="button" disabled>${it.name} <em>owned</em></button>`;
        else row += `<button class="act-btn" type="button" data-act="buy" data-item="${id}"${army.gold < gearPrice(id) ? ' disabled' : ''}>${it.name} <em>${gearPrice(id)} gold</em></button>`;
      }
      row += '</div>';
      html += row;
      // Sell goods from raids and sieges.
      const goods = army.inv.filter((it) => it.qty > 0 && ITEMS[it.id] && ITEMS[it.id].type === 'good');
      if (goods.length) {
        row = '<div class="town-row"><span class="town-row-label">Sell</span>';
        for (const g of goods) {
          const it = ITEMS[g.id];
          row += `<button class="act-btn" type="button" data-act="sell" data-item="${g.id}">${it.name} ×${g.qty} <em>${goodSellPriceAt(p, g.id)} gold</em></button>`;
        }
        row += '</div>';
        html += row;
      }
      // Trade goods: buy cheap where they are made, sell them where they are dear.
      html += tradeGoodsHtml(p, false);
      // Companions: hire them in your towns to lend you their talents.
      if (p.kind === 'town') {
        const free = Object.keys(COMPANIONS).filter((id) => !companions[id]);
        html += '<div class="town-row"><span class="town-row-label">Companions</span>';
        if (free.length) {
          for (const id of free) {
            const C = COMPANIONS[id];
            html += `<button class="act-btn" type="button" data-act="hire-companion" data-comp="${id}"${army.gold < C.cost ? ' disabled' : ''}>Hire ${C.name} <em>${C.cost} gold · ${C.talentName}</em></button>`;
          }
        } else {
          html += '<span class="contract-text">Every companion already rides with you.</span>';
        }
        html += '</div>';
        let cnote = free.length ? free.map((id) => `${COMPANIONS[id].name}: ${COMPANIONS[id].desc}`).join(' ') : '';
        const hiredNow = hiredCompanions();
        if (hiredNow.length) {
          const bits = hiredNow.map((id) => `${COMPANIONS[id].name} (${COMPANIONS[id].talentName}, level ${companions[id].level}${companionPresent(id) ? '' : ', away'})`);
          cnote += `${cnote ? ' ' : ''}Riding with you: ${bits.join(', ')}.`;
        }
        if (cnote.trim()) html += `<div class="town-note">${cnote.trim()}</div>`;
      }
      // Prisoners: sell captured soldiers, ransom captured lords and captains, or lock
      // them in the dungeon of your capital (towns only).
      const jail = dungeonOf(p);
      const canJail = canImprisonAt(p);
      if (p.kind === 'town' && (army.prisoners > 0 || army.captiveLords.length)) {
        row = '<div class="town-row"><span class="town-row-label">Prisoners</span>';
        if (army.prisoners > 0) {
          row += `<button class="act-btn" type="button" data-act="sell-prisoners">Sell ${army.prisoners} ${army.prisoners === 1 ? 'prisoner' : 'prisoners'} <em>${army.prisoners * PRISONER_GOLD} gold</em></button>`;
        }
        const canTurn = (ep) => ep.role === 'captain' && !ep.turned;
        for (const id of army.captiveLords) {
          const ep = enemyParties.find((e) => e.id === id);
          if (!ep) continue;
          if (canJail) row += `<button class="act-btn" type="button" data-act="imprison" data-lord="${id}">Imprison ${captiveName(ep)} <em>in the dungeon</em></button>`;
          row += `<button class="act-btn" type="button" data-act="ransom-lord" data-lord="${id}">Ransom ${captiveName(ep)} <em>${ransomFor(id)} gold</em></button>`;
          if (canTurn(ep)) row += `<button class="act-btn war" type="button" data-act="turn-lord" data-lord="${id}"${army.gold < LORD_LOYALTY_RULES.turnCost ? ' disabled' : ''}>Offer ${captiveName(ep)} a place in the Grey <em>${LORD_LOYALTY_RULES.turnCost} gold</em></button>`;
          row += `<button class="act-btn war" type="button" data-act="execute-lord" data-lord="${id}">Execute ${captiveName(ep)} <em>public · loyalty −${EXECUTION_RULES.loyaltyLoss}</em></button>`;
        }
        row += '</div>';
        html += row;
        if (army.captiveLords.some((id) => { const e = enemyParties.find((q) => q.id === id); return e && canTurn(e); })) {
          html += `<div class="town-note">A captured captain can be offered a place in the Grey. He then rides as your lord, with his own loyalty to earn. His old kingdom will not forgive it.</div>`;
        }
        if (army.captiveLords.some((id) => enemyParties.some((q) => q.id === id))) {
          html += `<div class="town-note">You may also execute a captive leader in public instead of ransoming or imprisoning him. He is gone for good, your lords lose ${EXECUTION_RULES.loyaltyLoss} loyalty, and his kingdom and its allies lose much favour with you. If you execute a king, a captain under him is crowned in his place and rules that land as the new king.</div>`;
        }
      }
      if (canJail && jail.length) {
        let drow = '<div class="town-row"><span class="town-row-label">Dungeon</span>';
        for (const id of jail) {
          const ep = enemyParties.find((e) => e.id === id);
          if (!ep) continue;
          drow += `<span class="contract-item"><span class="contract-text">${captiveName(ep)} <em>${ep.role === 'lord' ? 'lord' : 'captain'} of ${ep.factionDef.short}</em></span>` +
            (ep.role === 'captain' && !ep.turned ? `<button class="act-btn" type="button" data-act="turn-lord" data-lord="${id}"${army.gold < LORD_LOYALTY_RULES.turnCost ? ' disabled' : ''}>Turn <em>${LORD_LOYALTY_RULES.turnCost} gold</em></button>` : '') +
            `<button class="act-btn" type="button" data-act="ransom-lord" data-lord="${id}">Ransom <em>${ransomFor(id)} gold</em></button>` +
            `<button class="act-btn war" type="button" data-act="execute-lord" data-lord="${id}">Execute <em>public</em></button></span>`;
        }
        drow += '</div>';
        html += drow;
        html += `<div class="town-note">Locked in ${p.name}'s dungeon. They do not escape, and their war parties stay away while you hold ${p.name}. You may still ransom them for gold, offer a captain a place in the Grey, or execute them in public.</div>`;
      }
      // Town contracts: work posted on this town's board, and goods to hand in here.
      if (p.kind === 'town') {
        const offers = p.offers || [];
        const full = contracts.active.length >= CONTRACT_RULES.maxActive;
        html += `<div class="town-note">Contracts: ${contracts.active.length}/${CONTRACT_RULES.maxActive} active. Finish contracts for gold.</div>`;
        row = '<div class="town-row"><span class="town-row-label">Board</span>';
        for (const c of offers) {
          row += `<span class="contract-item"><span class="contract-text">${c.title} <em>${c.reward} gold</em><small>${contractLine(c)}</small></span>` +
            `<button class="act-btn" type="button" data-act="accept" data-contract="${c.id}"${full ? ' disabled' : ''}>Accept</button></span>`;
        }
        if (!offers.length) row += '<span class="contract-text">No contracts posted here today.</span>';
        row += '</div>';
        html += row;
        for (const c of contracts.active.filter((x) => x.issuerId === p.id && x.type === 'deliver')) {
          const can = itemQty(c.targetId) >= c.need;
          html += `<div class="town-row"><button class="act-btn" type="button" data-act="deliver" data-contract="${c.id}"${can ? '' : ' disabled'}>Hand over ${c.need} ${ITEMS[c.targetId].name} <em>${c.reward} gold</em></button>` +
            `<span class="contract-text">${contractLine(c)}</span></div>`;
        }
        // Tournament: three rounds of duels for a prize. At Grey City you can also plan a
        // grand tournament with guests from every kingdom and a feast afterwards.
        if (tournament && tournament.placeId === p.id) {
          const rounds = tournament.rounds || TOURNAMENT_ROUNDS;
          const prize = tournament.prize || TOURNAMENT_PRIZE;
          html += `<div class="town-row"><button class="act-btn war" type="button" data-act="tournament-fight">Fight round ${tournament.round} of ${rounds} <em>prize ${prize} gold</em></button></div>`;
          html += `<div class="town-note">${tournament.grand ? 'Grand tournament' : 'Tournament'} at ${p.name}: round ${tournament.round} of ${rounds}. Fights are held in the fighting pit. The last round is a free-for-all: the last fighter standing is champion and wins ${prize} gold. Your own soldiers do not fight or fall in the tournament.${tournament.grand ? ' Guests from the kingdoms watch from the stands.' : ''}</div>`;
        } else if (tournament) {
          const other = byId.get(tournament.placeId);
          html += `<div class="town-note">A ${tournament.grand ? 'grand tournament' : 'tournament'} is under way at ${other ? other.name : 'another town'} (round ${tournament.round} of ${tournament.rounds || TOURNAMENT_ROUNDS}).</div>`;
        } else {
          html += `<div class="town-row"><button class="act-btn" type="button" data-act="tournament"${army.gold < TOURNAMENT_ENTRY ? ' disabled' : ''}>Hold a tournament <em>${TOURNAMENT_ENTRY} gold entry · ${TOURNAMENT_PRIZE} gold prize</em></button></div>`;
          if (p.capital) {
            const crownHere = p.id === 'grey-city' && allCapitalsOwned() && finaleReady();
            if (crownHere) {
              html += `<div class="town-row"><button class="act-btn" type="button" data-act="coronation"${feast ? ' disabled' : ''}>Hold the coronation games <em>${FINALE_RULES.rounds} rounds · ${FINALE_RULES.prize} gold prize · feast</em></button></div>`;
              html += `<div class="town-note">The coronation games at ${p.name}: your lords and the kings, ladies and castle captains of every kingdom are invited to the stands and to the feast in the great hall. Five rounds in the fighting pit, no entry fee. The champion wins ${FINALE_RULES.prize} gold and is crowned before every king at the feast.${feast ? ' A feast is already under way.' : ''}</div>`;
            } else {
              html += `<div class="town-row"><button class="act-btn" type="button" data-act="grand"${army.gold < GRAND_TOURNAMENT.cost || feast ? ' disabled' : ''}>Plan a grand tournament <em>${GRAND_TOURNAMENT.cost} gold · ${GRAND_TOURNAMENT.rounds} rounds · ${GRAND_TOURNAMENT.prize} gold prize · feast</em></button></div>`;
              html += `<div class="town-note">A grand tournament at ${p.name}: messengers invite every kingdom. The kings, ladies and castle captains of kingdoms at peace with the Grey come to watch and to fight, and your own lords attend. Five rounds in the fighting pit, then a feast in the great hall where you can speak with every guest.${feast ? ' A feast is already under way.' : ''}</div>`;
            }
          }
        }
        // The feast after a grand tournament: speak with every guest, then end the feast.
        if (feast && feast.placeId === p.id) {
          html += feast.coronation
            ? `<div class="town-note">The coronation games are over and the coronation feast is under way in the great hall of ${p.name}. Greet each guest, then end the feast to crown Owen Grayson before the kings of the realm.</div>`
            : `<div class="town-note">The grand tournament is over and the feast is under way in the great hall of ${p.name}. Greet each guest to raise your favour with their homeland; a lady can be courted here too. End the feast when you are ready.</div>`;
          let frow = '<div class="town-row"><span class="town-row-label">Guests</span>';
          for (const gid of feast.guests) {
            if (deposedKing(gid)) continue;
            const G = letterChar(gid);
            if (!G) continue;
            const tag = G.role === 'lady' ? ' <em>courtship</em>' : G.faction !== PLAYER_FACTION ? ` <em>${(FACTIONS[G.faction] || fallbackFaction).short}${feast.greeted[gid] ? ' · greeted' : ''}</em>` : '';
            frow += `<button class="act-btn" type="button" data-act="talk" data-char="${gid}" data-ctx="feast">Speak with ${G.name}${tag}</button>`;
          }
          frow += '</div>';
          html += frow;
          html += `<div class="town-row"><button class="act-btn" type="button" data-act="feast-end">${feast.coronation ? 'End the feast and crown the king' : 'End the feast'}</button></div>`;
        }
      }
      // Any settlement you own, village or city, can be granted to one of your lords as a fief.
      {
        const holder = lordOf(p);
        const what = p.kind === 'town' ? (p.capital ? 'capital' : 'city') : 'village';
        if (holder) {
          html += `<div class="town-note">Held by ${holder.name}. The ${what}'s tax of ${SETTLEMENT_RULES[p.kind].tax} gold a day goes to him, and his war party grows while he holds it.</div>`;
          html += `<div class="town-row"><span class="town-row-label">Fief</span><button class="act-btn" type="button" data-act="revoke-village">Take back ${p.name}</button></div>`;
        } else {
          let grow = '<div class="town-row"><span class="town-row-label">Grant to</span>';
          for (const ap of allyParties) {
            grow += `<button class="act-btn" type="button" data-act="grant-village" data-lord="${ap.id}">${ap.name} <em>his to rule · loyalty ${loyaltyOf(ap.id)}</em></button>`;
          }
          grow += '</div>';
          html += grow;
          html += `<div class="town-note">Grant this ${what} to a lord and it becomes his to tax and care for. In return his war party grows a little each day, and a new fief pleases him: his loyalty rises.</div>`;
        }
      }
      // Upgrades: a village, city or capital builds its own (see PROJECT_RULES). Each one
      // has levels; the next level costs more and does more. One upgrade is built at a time.
      {
        const order = PROJECT_ORDER.filter((id) => projectScopeOk(p, id));
        const openIds = order.filter((id) => projectLevel(p, id) < projectMaxLevel(id));
        if (openIds.length) {
          row = '<div class="town-row"><span class="town-row-label">Upgrades</span>';
          for (const id of openIds) {
            const P = PROJECT_RULES[id];
            const lvl = projectLevel(p, id);
            const next = P.levels[lvl];
            const busy = !!p.build;
            const label = lvl ? `Upgrade ${P.name} to level ${lvl + 1}` : `Build ${P.name}`;
            row += `<button class="act-btn" type="button" data-act="build-project" data-project="${id}"${army.gold < next.cost || busy ? ' disabled' : ''}>${label} <em>${next.cost} gold · ${next.days} ${next.days === 1 ? 'day' : 'days'}</em></button>`;
          }
          row += '</div>';
          html += row;
        }
        const notes = [];
        if (p.build) {
          const B = PROJECT_RULES[p.build.id];
          const bl = p.build.level || projectLevel(p, p.build.id) + 1;
          notes.push(`Building ${B.name}${bl > 1 ? ` level ${bl}` : ''} in ${p.name}: ${p.build.daysLeft} ${p.build.daysLeft === 1 ? 'day' : 'days'} left.`);
        }
        const builtHere = order.filter((id) => projectLevel(p, id) > 0)
          .map((id) => `${PROJECT_RULES[id].name} level ${projectLevel(p, id)}/${projectMaxLevel(id)}`);
        notes.push(builtHere.length ? `Upgrades here: ${builtHere.join(', ')}.` : 'No upgrades here yet.');
        for (const id of openIds) {
          const P = PROJECT_RULES[id];
          const lvl = projectLevel(p, id);
          notes.push(`${P.name} level ${lvl + 1}: ${P.levels[lvl].desc}`);
        }
        if (!openIds.length) notes.push('Every upgrade here is at its top level.');
        html += `<div class="town-note">${notes.join(' ')}</div>`;
      }
      // Tax and garrison. Pick which troops stay to hold the walls.
      const raided = isRaided(p);
      const daysLeft = recoveryDaysLeft(p);
      const gRanks = garrisonRanks(p);
      const gTotal = garrisonTotal(p);
      const gCap = garrisonCap(p);
      const gFull = gTotal >= gCap;
      const taxText = p.lord ? `to ${(lordOf(p) || {}).name || 'your lord'}` : `${taxOf(p)} gold/day`;
      const gList = [];
      for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
        for (let r = 0; r < B.ranks.length; r += 1) {
          const n = gRanks[kind][r];
          if (n > 0) gList.push(`${n} ${n === 1 ? B.ranks[r].name : B.ranks[r].plural}`);
        }
      }
      const gRanksText = gList.length ? gList.join(', ') : 'empty';
      html += `<div class="town-note">Tax: ${taxText} · Garrison: ${gTotal}/${gCap} — ${gRanksText}${raided ? ` · Raided, recovers in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}` : ''}</div>`;
      // Station: pick the exact branch and rank of each soldier who stays to hold the walls.
      let stationRow = '<div class="town-row"><span class="town-row-label">Station</span>';
      let anyStation = false;
      for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
        for (let r = 0; r < B.ranks.length; r += 1) {
          const have = branchRankCount(kind, r);
          if (have <= 0) continue;
          anyStation = true;
          stationRow += `<button class="act-btn" type="button" data-act="station" data-troop="${kind}" data-rank="${r}"${gFull ? ' disabled' : ''}>${B.ranks[r].name} <em>${have} in party</em></button>`;
        }
      }
      if (anyStation) html += stationRow + '</div>';
      else html += '<div class="town-note">You have no soldiers in your party to station. Recruit and train soldiers in your towns first.</div>';
      // Withdraw: pick the exact branch and rank of each soldier who rides out again.
      let withdrawRow = '<div class="town-row"><span class="town-row-label">Withdraw</span>';
      let anyWithdraw = false;
      for (const [kind, B] of Object.entries(TROOP_BRANCHES)) {
        for (let r = 0; r < B.ranks.length; r += 1) {
          const n = gRanks[kind][r];
          if (n <= 0) continue;
          anyWithdraw = true;
          withdrawRow += `<button class="act-btn" type="button" data-act="withdraw" data-troop="${kind}" data-rank="${r}"${total >= maxTroops() ? ' disabled' : ''}>${B.ranks[r].name} <em>${n} in garrison</em></button>`;
        }
      }
      if (anyWithdraw) html += withdrawRow + '</div>';
      else html += '<div class="town-note">The garrison is empty. Station soldiers here to hold the walls against raids and sieges.</div>';
      if (total >= maxTroops()) html += `<div class="town-note">Your party is full (${maxTroops()} troops).</div>`;
    } else if (!atWarWithGrey(p.owner)) {
      if (dipStatus(p.owner) === 'alliance') {
        html += `<div class="town-note">Allied with the Grey. ${f.short}'s war parties fight beside yours, and you cannot raid or storm their lands. Break the alliance in the Diplomacy panel to attack them.</div>`;
      } else {
        html += `<div class="town-note">At peace with ${f.short}. Their war parties keep to their own lands, and you cannot raid this ${p.kind} while the peace holds. Declare war in the Diplomacy panel to attack.</div>`;
      }
      // In a rival town at peace you may buy and sell trade goods at its market.
      if (p.kind === 'town') html += tradeGoodsHtml(p, true);
      // A guest at a rival capital: the king, the lady and the captain of the castle hold
      // court here. While a rival feast is under way the guests fill the great hall
      // instead; while a rival tournament runs you may enter and fight in the pit.
      if (p.kind === 'town' && p.capital) {
        const ev = rivalEventAt(p);
        const R = RIVAL_EVENT_RULES;
        const left = ev ? ev.endDay - day + 1 : 0;
        if (ev && ev.kind === 'feast') {
          const names = ev.guests.map((id) => (letterChar(id) || {}).name).filter(Boolean);
          html += `<div class="town-note">${f.leader} holds a feast in the great hall of ${p.name} for ${left} more ${left === 1 ? 'day' : 'days'}. Guests: ${names.join(', ')}. Greet a guest to raise favour with their homeland (once a day each).</div>`;
          let frow = '<div class="town-row"><span class="town-row-label">Feast guests</span>';
          for (const gid of ev.guests) {
            if (deposedKing(gid)) continue;
            const G = letterChar(gid);
            if (!G) continue;
            const done = talkGreetDays[gid] === day;
            const home = (FACTIONS[G.faction] || fallbackFaction).short;
            const tag = G.role === 'lady' ? ' <em>courtship</em>' : G.faction !== PLAYER_FACTION ? ` <em>${home}${done ? ' · greeted' : ` · +${R.feastFavour}`}</em>` : '';
            frow += `<button class="act-btn" type="button" data-act="talk" data-char="${gid}" data-ctx="feast">Speak with ${G.name}${tag}</button>`;
          }
          frow += '</div>';
          html += frow;
        } else {
          const ladyC = COURTS[p.owner];
          let crow = '<div class="town-row"><span class="town-row-label">Court</span>';
          let hereCount = 0;
          for (const [id, C] of Object.entries(LETTER_CHARACTERS)) {
            if (C.faction !== p.owner) continue;
            const isKing = id === kingIdFor(p.owner);
            const isKeep = C.role === 'keep' && C.capitalId === p.id;
            const isLady = C.role === 'lady' && C.court === p.owner && court[C.court] && court[C.court].status !== 'married';
            if (!isKing && !isKeep && !isLady) continue;
            hereCount += 1;
            const CC = isKing ? letterChar(id) : C;
            crow += `<button class="act-btn" type="button" data-act="talk" data-char="${id}" data-ctx="court">Speak with ${CC.name}${isLady ? ' <em>courtship</em>' : ''}</button>`;
          }
          crow += '</div>';
          if (hereCount) {
            html += crow;
            html += `<div class="town-note">You are a guest at the court of ${f.leader}. Speak with the king, the lady or the captain of the castle.${ladyC && court[p.owner].status !== 'married' ? ` ${ladyC.lady} is here; kind words and gifts win her heart (courtship ${court[p.owner].value}/100).` : ''}</div>`;
          }
          if (ev && ev.kind === 'tournament') {
            if (tournament && tournament.placeId === p.id) {
              const rounds = tournament.rounds || TOURNAMENT_ROUNDS;
              html += `<div class="town-row"><button class="act-btn war" type="button" data-act="tournament-fight">Fight round ${tournament.round} of ${rounds} <em>prize ${tournament.prize} gold</em></button></div>`;
              html += `<div class="town-note">${f.leader}'s tournament at ${p.name}: round ${tournament.round} of ${rounds}. Fights are held in the fighting pit; the last round is a free-for-all. The champion wins ${tournament.prize} gold and favour with ${f.short}. Your own soldiers do not fight or fall here.</div>`;
            } else if (tournament) {
              const other = byId.get(tournament.placeId);
              html += `<div class="town-note">A tournament is under way at ${other ? other.name : 'another town'}. Finish it before you enter another.</div>`;
            } else {
              html += `<div class="town-row"><button class="act-btn war" type="button" data-act="rival-tournament"${army.gold < R.tournamentEntry ? ' disabled' : ''}>Enter the tournament <em>${R.tournamentEntry} gold entry · ${R.tournamentPrize} gold prize</em></button></div>`;
              html += `<div class="town-note">${f.leader} holds a tournament at ${p.name} for ${left} more ${left === 1 ? 'day' : 'days'}. Pay ${R.tournamentEntry} gold to enter: win ${R.tournamentRounds} rounds in the fighting pit and take ${R.tournamentPrize} gold and +${R.tournamentFavour} favour with ${f.short}.</div>`;
            }
          }
        }
      }
    } else if (p.kind === 'town') {
      const comes = capitalAid(p).filter((w) => !w.ally);
      const myAid = allyParties.filter((a) => a.alive && a.siegeAidId === p.id);
      const op = siegeOp && siegeOp.placeId === p.id ? siegeOp : null;
      const townRaided = isRaided(p) ? ` The town was raided and its garrison is weak; it recovers in ${recoveryDaysLeft(p)} ${recoveryDaysLeft(p) === 1 ? 'day' : 'days'}.` : '';
      html += `<div class="town-note">${p.name} is a walled town. Your host of ${total} faces the ${f.short} garrison of ${garrisonTotal(p)} behind the walls, and archers on the battlements above the gate.${townRaided}</div>`;
      if (op) {
        const M = SIEGE_METHODS[op.method];
        if (op.daysLeft > 0) {
          html += `<div class="town-note">Siege camp: your men are building a ${M.name}. Ready in ${op.daysLeft} ${op.daysLeft === 1 ? 'day' : 'days'}.${myAid.length ? ` With you: ${myAid.map((a) => `${a.name} (${enemyTotal(a)} men)`).join(', ')}.` : ''}${comes.length ? ` Defending: ${comes.map((w) => `${w.name} (${enemyTotal(w)} men)`).join(', ')}.` : ''}</div>`;
          html += '<div class="town-row"><button class="act-btn" type="button" data-act="siege-cancel">Call off the siege</button></div>';
        } else {
          const stormLabel = op.method === 'ram' ? 'Storm the gate with the ram' : op.method === 'catapult' ? 'Storm the breach' : 'Storm the walls with the ramp';
          html += `<div class="town-row"><button class="act-btn war" type="button" data-act="siege">${stormLabel} <em>Battle</em></button><button class="act-btn" type="button" data-act="siege-cancel">Call off the siege</button></div>`;
          html += `<div class="town-note">The ${M.name} is ready!${myAid.length ? ` Your lords ride with you: ${myAid.map((a) => `${a.name} (${enemyTotal(a)} men)`).join(', ')}.` : ''}${comes.length ? ` War parties ride to defend the castle: ${comes.map((w) => `${w.name} (${enemyTotal(w)} men)`).join(', ')}.` : ''}</div>`;
        }
      } else if (siegeOp) {
        const other = byId.get(siegeOp.placeId);
        html += `<div class="town-note">Your siege camp is at ${other ? other.name : 'another town'}. Call it off there before you start a new siege.</div>`;
      } else {
        let srow = '<div class="town-row"><span class="town-row-label">Build a siege engine</span>';
        for (const [id, M] of Object.entries(SIEGE_METHODS)) {
          srow += `<button class="act-btn war" type="button" data-act="siege-start" data-method="${id}">${M.name} <em>${M.days} ${M.days === 1 ? 'day' : 'days'}</em></button>`;
        }
        srow += '</div>';
        html += srow;
        for (const M of Object.values(SIEGE_METHODS)) html += `<div class="town-note">${M.name}: ${M.desc}</div>`;
        html += `<div class="town-note">${comes.length ? `War parties close by will ride to defend the castle: ${comes.map((w) => `${w.name} (${enemyTotal(w)} men)`).join(', ')}.` : 'No war party is close enough to defend the castle.'} Your own lords close by will ride to join your siege.</div>`;
      }
    } else {
      const raided = isRaided(p);
      const daysLeft = recoveryDaysLeft(p);
      const label = raided ? `Raided — recovers in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}` : 'Raid the village';
      html += `<div class="town-row"><button class="act-btn war" type="button" data-act="raid"${raided ? ' disabled' : ''}>${label}${raided ? '' : ' <em>Battle</em>'}</button></div>`;
      html += `<div class="town-note">${raided ? `The village has nothing left for now. It recovers in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}.` : `Drive off their herds and take their goods. Fight the ${f.short} militia of ${garrisonTotal(p)}.`}</div>`;
    }
    // Shipyard: a port town builds you a boat, whether you own the town or visit in peace.
    if (p.port && canTradeAt(p)) {
      const B = BOAT_RULES;
      if (boat.owned) {
        html += '<div class="town-note">Shipyard: you own a boat. Sail across the eastern sea to the forest kingdom of Sylvanor: click a town on the forest isle or any point on the water to set sail.</div>';
      } else if (boat.order) {
        const bp = byId.get(boat.order.portId);
        html += `<div class="town-note">Shipyard: your boat is being built at ${bp ? bp.name : 'a port'}. It will be ready on day ${boat.order.readyDay}.</div>`;
      } else {
        html += '<div class="town-row"><span class="town-row-label">Shipyard</span>' +
          `<button class="act-btn" type="button" data-act="build-boat"${army.gold < B.cost ? ' disabled' : ''}>Build a boat <em>${B.cost} gold · ${B.days} ${B.days === 1 ? 'day' : 'days'}</em></button></div>`;
        html += `<div class="town-note">${B.desc}</div>`;
      }
    }
    $townActions.innerHTML = html;
    $townStatus.textContent = townMsg;
  }

  function openTown(p) {
    openPanelFor = p;
    atTown = p;
    townMsg = '';
    sfxc('page');
    $panel.classList.remove('hidden');
    renderTownPanel();
    updateHud();
    updateLabelStates();
  }

  // Close the town panel only. Returns true when a panel was open.
  function closeTown() {
    if (!openPanelFor) return false;
    openPanelFor = null;
    townMsg = '';
    sfxc('click');
    $panel.classList.add('hidden');
    updateHud();
    updateLabelStates();
    return true;
  }

  function townSay(text) {
    townMsg = text;
    if (openPanelFor) renderTownPanel();
    updateHud();
  }

  function doRecruit(kind = 'recruit') {
    if (!openPanelFor || openPanelFor.owner !== PLAYER_FACTION) return false;
    if (kind !== 'recruit' && !TROOPS[kind]) return false;
    if (kind !== 'recruit') {
      townSay('New soldiers join as recruits. Train them at a training field to pick a branch.');
      return false;
    }
    if (totalTroops() >= maxTroops()) { townSay('Your party is full.'); return false; }
    if (army.gold < RECRUIT.cost) { townSay('Not enough gold.'); return false; }
    army.gold -= RECRUIT.cost;
    army.recruits = (army.recruits || 0) + 1;
    townSay(`Recruited 1 ${RECRUIT.name} for ${RECRUIT.cost} gold. Train him at a training field.`);
    sfxc('recruit');
    save();
    return true;
  }

  // Training field: turn one raw recruit into a rank 1 soldier of the chosen branch.
  function doTrain(kind) {
    const p = openPanelFor;
    const B = TROOP_BRANCHES[kind];
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !B) return false;
    if ((army.recruits || 0) < 1) { townSay('You have no recruits to train. Recruit some first.'); return false; }
    if (army.gold < B.trainCost) { townSay(`Training costs ${B.trainCost} gold. You have ${army.gold}.`); return false; }
    army.gold -= B.trainCost;
    army.recruits -= 1;
    addToRank(kind, 0);
    townSay(`Trained 1 ${B.ranks[0].name} for ${B.trainCost} gold.`);
    sfxc('recruit');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }

  // Training field: promote one soldier of a branch to the next rank.
  function doPromote(kind, targetRank) {
    const p = openPanelFor;
    const B = TROOP_BRANCHES[kind];
    const r = Math.floor(targetRank);
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !B || !(r >= 1 && r < B.ranks.length)) return false;
    if (branchRankCount(kind, r - 1) <= 0) { townSay(`You have no ${B.ranks[r - 1].plural} to promote.`); return false; }
    const cost = TRAINING_RULES.promoteCosts[r - 1] || 25;
    if (army.gold < cost) { townSay(`That promotion costs ${cost} gold. You have ${army.gold}.`); return false; }
    army.gold -= cost;
    army.troopRanks[kind][r - 1] -= 1;
    army.troopRanks[kind][r] += 1;
    townSay(`Promoted 1 ${B.ranks[r - 1].name} to ${B.ranks[r].name} for ${cost} gold.`);
    sfxc('good');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }

  function doBuyFood(kind) {
    const F = FOODS[kind];
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || !F) return false;
    const n = FOOD_RULES.buyAmount;
    const cost = F.value * n;
    if (army.gold < cost) { townSay(`Not enough gold. ${n} ${F.name} costs ${cost} gold.`); return false; }
    army.gold -= cost;
    addFood(kind, n);
    townSay(`Bought ${n} ${F.name} for ${cost} gold. It keeps ${F.keeps} days.`);
    sfxc('coin');
    save();
    return true;
  }

  function doBuyItem(id) {
    const p = openPanelFor;
    const it = ITEMS[id];
    if (!p || p.owner !== PLAYER_FACTION || !it) return false;
    if (!(p.market || []).includes(id)) return false;
    if (itemQty(id) > 0 || army.weapon === id || army.armor === id) { townSay('You already own that.'); return false; }
    const price = gearPrice(id);
    if (army.gold < price) { townSay('Not enough gold.'); return false; }
    army.gold -= price;
    // Buy and equip at once; the old piece goes into the inventory.
    const old = it.type === 'weapon' ? army.weapon : army.armor;
    if (it.type === 'weapon') army.weapon = id;
    else if (it.type === 'armor') army.armor = id;
    if (old) addItem(old, 1);
    townSay(`Bought and equipped ${it.name} for ${price} gold.`);
    sfxc('coin');
    save();
    return true;
  }

  function doSellGood(id) {
    const p = openPanelFor;
    const it = ITEMS[id];
    if (!p || !(p.owner === PLAYER_FACTION || canTradeAt(p)) || !it || it.type !== 'good') return false;
    if (itemQty(id) <= 0) return false;
    removeItem(id, 1);
    const price = goodSellPriceAt(p, id);
    army.gold += price;
    townSay(`Sold 1 ${it.name} in ${p.name} for ${price} gold.`);
    sfxc('coin');
    save();
    return true;
  }

  // True when you can trade goods in this town: one you own, or a rival town at peace.
  function canTradeAt(p) {
    return !!(p && p.kind === 'town' && (p.owner === PLAYER_FACTION || !atWarWithGrey(p.owner)));
  }
  // The trade goods rows of a town panel: buy at the town's price, and sell when asked.
  function tradeGoodsHtml(p, withSell) {
    if (!p || p.kind !== 'town') return '';
    const R = TRADE_RULES;
    let out = '<div class="town-row"><span class="town-row-label">Buy goods</span>';
    for (const gid of R.goods) {
      const it = ITEMS[gid];
      if (!it) continue;
      const bp = goodBuyPriceAt(p, gid);
      out += `<button class="act-btn" type="button" data-act="buy-good" data-item="${gid}"${army.gold < bp ? ' disabled' : ''}>${it.name} <em>${bp} gold · you have ${itemQty(gid)}</em></button>`;
    }
    out += '</div>';
    if (withSell) {
      const owned = R.goods.filter((gid) => itemQty(gid) > 0);
      if (owned.length) {
        out += '<div class="town-row"><span class="town-row-label">Sell goods</span>';
        for (const gid of owned) {
          out += `<button class="act-btn" type="button" data-act="sell" data-item="${gid}">${ITEMS[gid].name} ×${itemQty(gid)} <em>${goodSellPriceAt(p, gid)} gold</em></button>`;
        }
        out += '</div>';
      }
    }
    const priceLine = R.goods.map((gid) => `${ITEMS[gid].name}: buy ${goodBuyPriceAt(p, gid)}, sell ${goodSellPriceAt(p, gid)}`).join(' · ');
    const mktLvl = p.owner === PLAYER_FACTION ? projectLevel(p, 'market') : 0;
    const market = mktLvl ? ` Your market (level ${mktLvl}) adds ${Math.round(projectEffect(p, 'market', 'sellBonus') * 100)}% to goods sold here.` : '';
    out += `<div class="town-note">Trade goods in ${p.name}: ${priceLine}. Each good is cheap in the kingdom that makes it and dear far away, and every town's prices change a little each day.${market}</div>`;
    return out;
  }

  // Buy one trade good in a town at that town's price.
  function doBuyGood(id) {
    const p = openPanelFor;
    const it = ITEMS[id];
    if (!canTradeAt(p) || !it || !TRADE_RULES.goods.includes(id)) return false;
    const price = goodBuyPriceAt(p, id);
    if (army.gold < price) { townSay(`Not enough gold. ${it.name} costs ${price} gold here.`); return false; }
    army.gold -= price;
    addItem(id, 1);
    townSay(`Bought 1 ${it.name} in ${p.name} for ${price} gold. Sell it where the price is higher.`);
    sfxc('coin');
    save();
    return true;
  }

  // Order a boat from the shipwright in a port town.
  function doBuildBoat() {
    const p = openPanelFor;
    if (!p || !p.port || !canTradeAt(p)) return false;
    const R = BOAT_RULES;
    if (boat.owned) { townSay('You already own a boat and can cross the eastern sea.'); return false; }
    if (boat.order) {
      const bp = byId.get(boat.order.portId);
      townSay(`Your boat is being built at ${bp ? bp.name : 'the shipyard'}. It will be ready on day ${boat.order.readyDay}.`);
      return false;
    }
    if (army.gold < R.cost) { townSay(`A boat costs ${R.cost} gold. You have ${army.gold}.`); return false; }
    army.gold -= R.cost;
    boat.order = { portId: p.id, readyDay: day + R.days };
    townSay(`The shipwright at ${p.name} takes ${R.cost} gold for a boat. It will be ready on day ${boat.order.readyDay}. Then you can sail across the eastern sea to Sylvanor.`);
    sfxc('coin');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }

  // Start building the next level of an upgrade in a settlement you own (see PROJECT_RULES).
  function doBuildProject(id) {
    const p = openPanelFor;
    const P = PROJECT_RULES[id];
    if (!p || p.owner !== PLAYER_FACTION || !P || !projectScopeOk(p, id)) return false;
    const lvl = projectLevel(p, id);
    const max = projectMaxLevel(id);
    if (lvl >= max) { townSay(`${P.name} is already at its top level in ${p.name}.`); return false; }
    if (p.build) {
      const B = PROJECT_RULES[p.build.id];
      const bl = p.build.level || projectLevel(p, p.build.id) + 1;
      townSay(`${p.name} is already building ${B.name}${bl > 1 ? ` level ${bl}` : ''}. Finish it first.`);
      return false;
    }
    const next = P.levels[lvl];
    const nextLvl = lvl + 1;
    if (army.gold < next.cost) { townSay(`${P.name} level ${nextLvl} costs ${next.cost} gold. You have ${army.gold}.`); return false; }
    army.gold -= next.cost;
    p.build = { id, level: nextLvl, daysLeft: next.days };
    townSay(`Building ${P.name}${nextLvl > 1 ? ` level ${nextLvl}` : ''} in ${p.name} for ${next.cost} gold. Ready in ${next.days} ${next.days === 1 ? 'day' : 'days'}. ${next.desc}`);
    sfxc('coin');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }

  // Sell captured enemy soldiers in a town of yours.
  function doSellPrisoners() {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || army.prisoners <= 0) return false;
    const n = army.prisoners;
    const gold = n * PRISONER_GOLD;
    army.prisoners = 0;
    army.gold += gold;
    townSay(`Sold ${n} ${n === 1 ? 'prisoner' : 'prisoners'} for ${gold} gold.`);
    sfxc('coin');
    save();
    return true;
  }

  // Ransom a captured lord or captain: he returns to his kingdom with a new host after 2 days.
  function doRansomLord(id) {
    const p = openPanelFor;
    const ep = enemyParties.find((e) => e.id === id);
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !ep) return false;
    const inParty = army.captiveLords.includes(id);
    const inDungeon = dungeonOf(p).includes(id);
    if (!inParty && !inDungeon) return false;
    const gold = ransomFor(id);
    army.captiveLords = army.captiveLords.filter((x) => x !== id);
    p.dungeon = dungeonOf(p).filter((x) => x !== id);
    army.gold += gold;
    ep.respawnDay = day + 2;
    const note = bumpRelation(ep.faction, DIPLOMACY_RULES.ransomGain);
    townSay(`${captiveName(ep)} is ransomed for ${gold} gold. He returns with a new host in 2 days.${note}`);
    sfxc('coin');
    save();
    return true;
  }

  // Lock a captive lord or captain in the dungeon of your capital. He cannot escape,
  // and his war party does not ride out again while he is held.
  function doImprison(id) {
    const p = openPanelFor;
    const ep = enemyParties.find((e) => e.id === id);
    if (!canImprisonAt(p) || !ep || !army.captiveLords.includes(id)) return false;
    army.captiveLords = army.captiveLords.filter((x) => x !== id);
    p.dungeon = dungeonOf(p);
    if (!p.dungeon.includes(id)) p.dungeon.push(id);
    const note = bumpRelation(ep.faction, -DIPLOMACY_RULES.imprisonLoss);
    townSay(`${captiveName(ep)} is locked in the dungeon of ${p.name}. He will not escape.${note}`);
    sfxc('click');
    save();
    return true;
  }

  // A rival leader is put to death for good: his war band never rides again. Contracts
  // and lord orders to hunt him lapse. If he was the king, a captain under him is crowned
  // in his place and rules that land in his stead. Returns a note about the new ruler.
  function eliminateLeader(ep) {
    if (!ep) return '';
    const F = FACTIONS[ep.faction] || fallbackFaction;
    ep.executed = true;
    ep.alive = false;
    ep.state = 'gone';
    ep.siegeDaysLeft = 0;
    ep.raidDaysLeft = 0;
    ep.raidId = null;
    ep.targetId = null;
    ep.aidId = null;
    ep.rivalId = null;
    ep.order = null;
    ep.troops = { ...ep.defTroops };
    syncEnemyVisual(ep);
    // Contracts and lord orders to hunt him lapse: he will not ride again.
    contracts.active = contracts.active.filter((c) => !(c.type === 'bounty' && c.targetId === ep.id));
    for (const q of places) {
      if (q.offers && q.offers.length) q.offers = q.offers.filter((c) => !(c.type === 'bounty' && c.targetId === ep.id));
    }
    for (const ap of allyParties) {
      if (ap.order && ap.order.type === 'attack' && ap.order.partyId === ep.id) ap.order = null;
    }
    // A king's death leaves a throne open: a captain of his realm is crowned in his place.
    if (DIP_FACTIONS.includes(ep.faction) && crowns[ep.faction] && ep.charId === kingIdFor(ep.faction)) {
      const oldTitle = crowns[ep.faction].title;
      const rank = String(oldTitle).split(' ')[0] || 'King';
      const rankOrder = { captain: 0, raider: 1 };
      const pool = enemyParties.filter((e) => e.faction === ep.faction && e !== ep && !e.executed && !e.turned && rankOrder[e.role] != null);
      pool.sort((a, b) => (rankOrder[a.role] - rankOrder[b.role]) || (warbandStrength(b) - warbandStrength(a)));
      const heir = pool[0] || null;
      if (heir) {
        const bareName = String(heir.captain || heir.name).replace(/^(Captain|Lord|Lady|King|Queen|Sultan|Sultanah|Prince|Princess)\s+/i, '');
        const newName = `${rank} ${bareName}`;
        setCrown(ep.faction, { charId: heir.charId, name: newName, title: oldTitle });
        heir.name = newName;
        heir.captain = newName;
        heir.role = 'lord';
        heir.readyDay = Math.min(heir.readyDay || 0, day + 1);
        syncEnemyVisual(heir);
        return ` ${newName} is crowned ${oldTitle} and takes the throne.`;
      }
      return ` No lord of ${F.short} is left to take the crown.`;
    }
    return '';
  }

  // Execute a captive rival leader in public before the crowd. He is gone for good: his
  // war band never rides again. Your lords are shaken (loyalty loss), and his kingdom and
  // its allies lose much favour with you.
  function doExecuteLord(id) {
    const p = openPanelFor;
    const ep = enemyParties.find((e) => e.id === id);
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || !ep || ep.executed || ep.turned) return false;
    const inParty = army.captiveLords.includes(id);
    const inDungeon = dungeonOf(p).includes(id);
    if (!inParty && !inDungeon) return false;
    const R = EXECUTION_RULES;
    const F = FACTIONS[ep.faction] || fallbackFaction;
    const name = captiveName(ep);
    army.captiveLords = army.captiveLords.filter((x) => x !== id);
    for (const q of places) if (dungeonOf(q).includes(id)) q.dungeon = dungeonOf(q).filter((x) => x !== id);
    const heirNote = eliminateLeader(ep);
    const lordBits = [];
    for (const ap of [...allyParties]) {
      const L = lordLoyalty[ap.id];
      if (!L) continue;
      const before = L.value;
      const after = adjustLoyalty(ap.id, -R.loyaltyLoss);
      lordBits.push(`${ap.name} ${before} → ${after}`);
    }
    let msg = `${name} is executed in public before the crowd in ${p.name}. `;
    if (ep.faction !== PLAYER_FACTION && dip[ep.faction] && dip[ep.faction].status !== 'conquered') {
      bumpRelation(ep.faction, -R.relationLoss);
      msg += `Favour with ${F.short} falls to ${dip[ep.faction].relation}.`;
    }
    const allyBits = [];
    for (const o of DIP_FACTIONS) {
      if (o === ep.faction) continue;
      const pair = rivalPair(ep.faction, o);
      if (!pair || pair.status !== 'alliance') continue;
      if (!dip[o] || dip[o].status === 'conquered') continue;
      bumpRelation(o, -R.allyRelationLoss);
      allyBits.push(`${FACTIONS[o].short} ${dip[o].relation}`);
    }
    if (allyBits.length) msg += ` The allies of ${F.short} condemn you: ${allyBits.join(', ')}.`;
    if (lordBits.length) msg += ` Your lords are shaken: ${lordBits.join(', ')}.`;
    if (heirNote) msg += heirNote;
    msg = msg.trim();
    townSay(msg);
    showToast(msg);
    sfxc('warn');
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }

  // Chance that a rival leader dies from your own strike in battle (the rules, or a test
  // helper override).
  let slayChanceOverride = null;
  function slayChance() {
    return slayChanceOverride != null ? slayChanceOverride : SLAY_RULES.chance;
  }

  // Your own strike fells a rival lord, king or captain in a battle you win. There is a
  // small chance he dies of the blow. It is the opposite of a public execution: the
  // kingdom makes peace and pays you tribute while it recovers, your lords take heart,
  // and the other kingdoms praise the deed. Returns null when he only yields.
  function trySlayLeader(ep, info) {
    if (!ep || ep.executed || ep.turned) return null;
    if (!info || !info.leaderByPlayer) return null;
    if (!DIP_FACTIONS.includes(ep.faction)) return null;
    const d = dip[ep.faction];
    if (!d || d.status === 'conquered') return null;
    if (Math.random() >= slayChance()) return null;
    const R = SLAY_RULES;
    const F = FACTIONS[ep.faction] || fallbackFaction;
    const name = captiveName(ep);
    const heirNote = eliminateLeader(ep);
    // He is dead, so he is not taken prisoner.
    army.captiveLords = army.captiveLords.filter((x) => x !== ep.id);
    for (const q of places) if (dungeonOf(q).includes(ep.id)) q.dungeon = dungeonOf(q).filter((x) => x !== ep.id);
    // The war ends at once. Captives of that kingdom go home.
    const wasWar = d.status === 'war';
    let freed = [];
    if (wasWar) {
      d.status = 'peace';
      d.sinceDay = day;
      calmFactionParties(ep.faction);
      clearHostileWork(ep.faction);
      freed = releaseCaptivesOf(ep.faction);
    }
    // Tribute while the kingdom recovers; it keeps the peace during that time.
    d.tributeDaysLeft = R.tributeDays;
    d.tributePerDay = R.tributePerDay;
    army.gold += R.tributeGold;
    bumpRelation(ep.faction, R.favourGain);
    const otherBits = [];
    for (const o of DIP_FACTIONS) {
      if (o === ep.faction) continue;
      const od = dip[o];
      if (!od || od.status === 'conquered') continue;
      bumpRelation(o, R.otherFavourGain);
      otherBits.push(`${FACTIONS[o].short} ${od.relation}`);
    }
    const lordBits = [];
    for (const ap of [...allyParties]) {
      const L = lordLoyalty[ap.id];
      if (!L) continue;
      const before = L.value;
      const after = adjustLoyalty(ap.id, R.loyaltyGain);
      lordBits.push(`${ap.name} ${before} → ${after}`);
    }
    const quest = wasWar ? noteProgress(null, null, 'peace') : [];
    let text = `${name} dies of your blow!${heirNote}`;
    if (wasWar) {
      text += ` ${F.short} sues for peace and pays you ${R.tributeGold} gold in tribute.` +
        (freed.length ? ` Released: ${freed.join(', ')}.` : '');
    } else {
      text += ` ${F.short} pays you ${R.tributeGold} gold in tribute.`;
    }
    text += ` ${F.short} will pay ${R.tributePerDay} gold a day for ${R.tributeDays} days while it recovers, and it will keep the peace while it recovers.`;
    text += ` Favour with ${F.short} rises.`;
    if (otherBits.length) text += ` The other kingdoms praise the deed: ${otherBits.join(', ')}.`;
    if (lordBits.length) text += ` Your lords take heart: ${lordBits.join(', ')}.`;
    if (quest.length) text += ` ${quest.join(' ')}`;
    return {
      name, text, faction: ep.faction, heirNote,
      tribute: R.tributeGold, tributePerDay: R.tributePerDay, tributeDays: R.tributeDays,
      lordBits, otherBits, freed,
    };
  }

  // Move one chosen soldier from the party into the town garrison. You pick the branch
  // and the rank, so raw footmen can hold the walls while veterans ride with you.
  function doStation(kind, rank) {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION) return false;
    const cap = garrisonCap(p);
    if (!kind || !TROOP_BRANCHES[kind]) {
      const first = Object.keys(TROOP_BRANCHES).find((k) => army.troops[k] > 0);
      if (!first) { townSay('You have no fit troops to station.'); return false; }
      kind = first;
    }
    const R = TROOP_BRANCHES[kind];
    if (army.troops[kind] <= 0) { townSay(`You have no ${TROOPS[kind].plural.toLowerCase()} to station.`); return false; }
    let r;
    if (Number.isInteger(rank) && rank >= 0 && rank < R.ranks.length) {
      r = rank;
      if (branchRankCount(kind, r) <= 0) { townSay(`You have no ${R.ranks[r].plural} to station.`); return false; }
    } else {
      r = R.ranks.findIndex((_, i) => branchRankCount(kind, i) > 0);
      if (r < 0) { townSay(`You have no ${TROOPS[kind].plural.toLowerCase()} to station.`); return false; }
    }
    if (garrisonTotal(p) >= cap) { townSay(`The garrison of ${p.name} is full (${cap}).`); return false; }
    addGarrisonRank(p, kind, r, 1);
    removeFromRank(kind, r);
    townSay(`Stationed 1 ${R.ranks[r].name} in ${p.name}.`);
    sfxc('click');
    save();
    return true;
  }

  // Move one chosen soldier from the garrison back into the party.
  function doWithdraw(kind, rank) {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION) return false;
    const g = garrisonTroops(p);
    const ranks = garrisonRanks(p);
    if (!kind || !TROOP_BRANCHES[kind]) {
      kind = ['foot', 'archer', 'rider'].find((k) => g[k] > 0);
      if (!kind) { townSay('The garrison is empty.'); return false; }
    }
    const R = TROOP_BRANCHES[kind];
    if (g[kind] <= 0) { townSay(`No ${TROOPS[kind].plural.toLowerCase()} in the garrison.`); return false; }
    let r;
    if (Number.isInteger(rank) && rank >= 0 && rank < R.ranks.length) {
      r = rank;
      if (ranks[kind][r] <= 0) { townSay(`No ${R.ranks[r].plural.toLowerCase()} in the garrison.`); return false; }
    } else {
      r = ranks[kind].findIndex((n) => n > 0);
      if (r < 0) { townSay(`No ${TROOPS[kind].plural.toLowerCase()} in the garrison.`); return false; }
    }
    if (totalTroops() >= maxTroops()) { townSay('Your party is full.'); return false; }
    g[kind] -= 1;
    ranks[kind][r] -= 1;
    setGarrison(p, g, ranks);
    addToRank(kind, r);
    townSay(`Withdrew 1 ${R.ranks[r].name} from ${p.name}.`);
    sfxc('click');
    save();
    return true;
  }

  function equipItem(id) {
    const it = ITEMS[id];
    if (!it || itemQty(id) <= 0) return false;
    if (it.type === 'weapon') {
      const old = army.weapon;
      army.weapon = id;
      removeItem(id, 1);
      if (old) addItem(old, 1);
    } else if (it.type === 'armor') {
      const old = army.armor;
      army.armor = id;
      removeItem(id, 1);
      if (old) addItem(old, 1);
    } else return false;
    sfxc('click');
    refreshPanels();
    save();
    return true;
  }

  function renderPartyPanel() {
    const total = totalTroops();
    const w = ITEMS[army.weapon];
    const a = ITEMS[army.armor];
    $('party-stats').innerHTML =
      `<div class="party-stat">Gold<b>${army.gold}</b></div>` +
      `<div class="party-stat">Food<b>${foodTotal()}</b></div>` +
      `<div class="party-stat">Troops<b>${total}/${maxTroops()}</b></div>` +
      `<div class="party-stat">Eat a day<b>${foodPerDay()} food</b></div>`;
    let roster = `<div class="party-line"><span>${RECRUIT.plural}</span><b>${army.recruits || 0}</b></div>`;
    for (const [k, B] of Object.entries(TROOP_BRANCHES)) {
      const rankParts = B.ranks.map((R, i) => branchRankCount(k, i) > 0 ? `${branchRankCount(k, i)} ${R.name}` : null).filter(Boolean);
      const wounded = army.wounded[k] ? ` <em>+${army.wounded[k]} wounded</em>` : '';
      roster += `<div class="party-line"><span>${B.name}</span><b>${rankParts.length ? rankParts.join(' · ') : '0'}${wounded}</b></div>`;
    }
    for (const ap of allyParties) {
      const left = Math.max(0, ap.respawnDay - day);
      const lv = loyaltyOf(ap.id);
      const lcls = lv < LORD_LOYALTY_RULES.lowLoyalty ? 'sullen' : lv < LORD_LOYALTY_RULES.start ? 'cool' : 'loyal';
      const note = ap.alive ? `${warbandTotal(ap)} men` : `raising a new host, back in ${left} ${left === 1 ? 'day' : 'days'}`;
      roster += `<div class="party-line"><span>Lord</span><b>${ap.name} · ${note} · <span class="loyal-tag ${lcls}">loyalty ${lv}/100 · ${loyaltyLabel(lv)}</span></b></div>`;
    }
    const foodBits = Object.keys(FOODS).filter((k) => (army.foodStock[k] || 0) > 0)
      .map((k) => `${FOODS[k].name} ×${army.foodStock[k]} (${foodDaysLeft(k)} ${foodDaysLeft(k) === 1 ? 'day' : 'days'})`);
    roster += `<div class="party-line"><span>Food keeps</span><b>${foodBits.length ? foodBits.join(' · ') : 'no food'}</b></div>`;
    if (army.prisoners > 0) roster += `<div class="party-line"><span>Prisoners</span><b>${army.prisoners}</b></div>`;
    for (const id of army.captiveLords) {
      const ep = enemyParties.find((e) => e.id === id);
      if (ep) roster += `<div class="party-line"><span>${ep.role === 'lord' ? 'Captive lord' : 'Captive captain'}</span><b>${captiveName(ep)}</b></div>`;
    }
    for (const p of places) {
      for (const id of dungeonOf(p)) {
        const ep = enemyParties.find((e) => e.id === id);
        if (ep) roster += `<div class="party-line"><span>Imprisoned</span><b>${captiveName(ep)} · ${p.name}</b></div>`;
      }
    }
    $('party-roster').innerHTML = roster;
    const gearLine = (label, it) =>
      `<div class="party-line"><span>${label}</span><b>${it ? it.name : 'None'}</b></div>` +
      `<div class="gear-desc">${it ? it.desc : ''}</div>`;
    $('party-gear').innerHTML = gearLine('Weapon', w) + gearLine('Armor', a);
    // Skills: level, experience and points to spend.
    const $skills = $('party-skills');
    if ($skills) {
      const need = xpForNext();
      let shtml = `<div class="party-line"><span>Level ${skills.level}</span><b>${skills.xp} / ${need} XP · ${skills.points} ${skills.points === 1 ? 'point' : 'points'}</b></div>`;
      const curWeaponSkill = weaponSkillFor(army.weapon);
      for (const [id, sk] of Object.entries(SKILLS)) {
        const rank = skillRank(id);
        const can = skills.points > 0 && rank < SKILL_MAX_RANK;
        const now = id === curWeaponSkill ? ' · Your weapon now.' : '';
        shtml += `<div class="party-item"><span><span class="nm">${sk.name}</span><span class="qty">${rank}/${SKILL_MAX_RANK}</span><span class="item-desc">${sk.desc}${now}</span></span>` +
          `<button class="act-btn" type="button" data-act="skill" data-skill="${id}"${can ? '' : ' disabled'}>+</button></div>`;
      }
      $skills.innerHTML = shtml;
    }
    // Companions who ride with you: their talent, level and a word or two.
    const $comps = $('party-companions');
    if ($comps) {
      let chtml = '';
      const hired = hiredCompanions();
      if (!hired.length) chtml += '<div class="party-inv-empty">No companions ride with you yet. Hire one in a town you own.</div>';
      for (const id of hired) {
        const C = COMPANIONS[id];
        const c = companions[id];
        const present = companionPresent(id);
        const xpText = c.level < COMPANION_RULES.maxLevel ? ` · ${c.xp}/${companionXpNext(c.level)} XP` : ' · top level';
        const note = present ? companionEffectText(id) : `Away carrying your letter${c.awayTo ? ` to ${c.awayTo}` : ''}. Back tomorrow; the talent rests until then.`;
        chtml += `<div class="party-item"><span><span class="nm">${C.name}</span><span class="qty">Level ${c.level} · ${C.talentName}${xpText}</span>` +
          `<span class="item-desc">${note}</span></span>` +
          `<button class="act-btn" type="button" data-act="comp-talk" data-comp="${id}">Talk</button></div>`;
        if (compTalk.id === id && compTalk.text) chtml += `<div class="gear-desc">${escHtml(compTalk.text)}</div>`;
      }
      $comps.innerHTML = chtml;
    }
    if (!army.inv.length) {
      $('party-inv').innerHTML = '<div class="party-inv-empty">Empty. Raid villages and siege capitals for loot.</div>';
    } else {
      $('party-inv').innerHTML = army.inv.map((slot) => {
        const it = ITEMS[slot.id];
        if (!it) return '';
        const canEquip = it.type === 'weapon' || it.type === 'armor';
        const sellNote = it.type === 'good' ? ' Sell it in your towns; each town pays a different price.' : '';
        return `<div class="party-item"><span><span class="nm">${it.name}</span><span class="qty">×${slot.qty}</span>` +
          `<span class="item-desc">${it.desc}${sellNote}</span></span>` +
          (canEquip ? `<button class="act-btn" type="button" data-act="equip" data-item="${slot.id}">Equip</button>` : '') +
          '</div>';
      }).join('');
    }
    // Contracts you carry, and the royal quests of King Owen Grayson.
    let qhtml = '';
    if (!contracts.active.length) {
      qhtml += '<div class="party-inv-empty">No contracts. The towns you own post work on their boards.</div>';
    } else {
      for (const c of contracts.active) {
        qhtml += `<div class="party-item"><span><span class="nm">${c.title}</span><span class="qty">+${c.reward} gold</span>` +
          `<span class="item-desc">${contractLine(c)}</span></span></div>`;
      }
    }
    qhtml += '<div class="party-quest-sep"></div>';
    for (const q of ROYAL_QUESTS) {
      const done = questsDone.includes(q.id);
      qhtml += `<div class="party-line"><span>${done ? '✓ ' : '○ '}${q.title}${done ? ' — done' : ''}</span><b>${q.reward} gold</b></div>` +
        `<div class="gear-desc">${q.desc}</div>`;
    }
    $('party-quests').innerHTML = qhtml;
    $('party-report').textContent = lastReport || '';
    $('party-report').style.display = lastReport ? '' : 'none';
  }

  function refreshPanels() {
    updateHud();
    if (openPanelFor) renderTownPanel();
    if (partyOpen) renderPartyPanel();
    if (ordersFor) renderOrdersPanel();
    if (diplomacyOpen) renderDiplomacyPanel();
    if (lettersOpen) renderCourierPanel();
    if (summaryOpen) renderSummaryPanel();
    if (realmOpen) renderRealmPanel();
    if (talk.open) renderTalkPanel();
  }

  // ---------------------------------------------------------- Summary
  // Every new day writes its news here, so the player can read it later. The toast at
  // the start of a new day only gives the count; the Summary keeps the full record.
  function addChronicleDay(dayNo, items) {
    if (!items.length) return;
    chronicle.push({ day: dayNo, items: items.slice(0, 60) });
    if (chronicle.length > CHRONICLE_MAX_DAYS) chronicle.splice(0, chronicle.length - CHRONICLE_MAX_DAYS);
    if (!summaryOpen) summaryUnread += 1;
  }
  // Add one line to today's record, or start one for today.
  function addChronicleNote(text) {
    if (!text) return;
    const last = chronicle[chronicle.length - 1];
    if (last && last.day === day) { last.items.push(text); return; }
    addChronicleDay(day, [text]);
  }
  function renderSummaryPanel() {
    if (!chronicle.length) {
      $summaryList.innerHTML = '<div class="party-inv-empty">Nothing recorded yet. Each new day writes its news here.</div>';
      return;
    }
    let html = '';
    for (let i = chronicle.length - 1; i >= 0; i -= 1) {
      const d = chronicle[i];
      html += `<div class="summary-day"><div class="summary-day-title">Day ${d.day}</div><ul class="summary-items">` +
        d.items.map((t) => `<li>${escHtml(t)}</li>`).join('') + '</ul></div>';
    }
    $summaryList.innerHTML = html;
  }
  function openSummary() {
    if (!active || pausedOpen || openPanelFor || ordersFor || partyOpen || winOpen || defeatOpen || diplomacyOpen || lettersOpen || realmOpen) return false;
    summaryOpen = true;
    summaryUnread = 0;
    sfxc('page');
    $summaryPanel.classList.remove('hidden');
    renderSummaryPanel();
    updateHud();
    return true;
  }
  function closeSummary() {
    if (!summaryOpen) return false;
    summaryOpen = false;
    sfxc('click');
    $summaryPanel.classList.add('hidden');
    return true;
  }

  // Pause on the map: time and war parties stop until you resume.
  function openPause() {
    if (!active || openPanelFor || ordersFor || partyOpen || diplomacyOpen || lettersOpen || summaryOpen || realmOpen || winOpen || defeatOpen || pausedOpen) return false;
    pausedOpen = true;
    sfxc('page');
    const el = $('camp-pause');
    if (el) el.classList.remove('hidden');
    updateHud();
    return true;
  }
  function closePause() {
    if (!pausedOpen) return false;
    pausedOpen = false;
    sfxc('click');
    const el = $('camp-pause');
    if (el) el.classList.add('hidden');
    updateHud();
    return true;
  }
  function togglePause() {
    return pausedOpen ? closePause() : openPause();
  }

  function openParty() {
    if (!active || pausedOpen || openPanelFor || ordersFor || diplomacyOpen || lettersOpen || summaryOpen || realmOpen) return;
    partyOpen = true;
    sfxc('page');
    $partyPanel.classList.remove('hidden');
    renderPartyPanel();
  }

  function closeParty() {
    if (!partyOpen) return false;
    partyOpen = false;
    sfxc('click');
    $partyPanel.classList.add('hidden');
    return true;
  }

  // Orders panel: click one of your captains on the map to give him an order.
  function renderOrdersPanel() {
    const ap = ordersFor;
    if (!ap) return;
    $ordersTitle.textContent = ap.name;
    const target = ap.order && ap.order.type === 'raid' && ap.order.placeId ? byId.get(ap.order.placeId) : null;
    const targetParty = ap.order && ap.order.type === 'attack' ? enemyParties.find((e) => e.id === ap.order.partyId) : null;
    const men = enemyTotal(ap);
    const orderText = target ? `raid ${target.name}` : targetParty ? `attack ${targetParty.name}` : '';
    const loyal = loyaltyOf(ap.id);
    const loyalBit = `Loyalty ${loyal}/100 · ${loyaltyLabel(loyal)}`;
    if (!ap.alive) {
      const left = Math.max(0, ap.respawnDay - day);
      $ordersInfo.textContent = `Raising a new host, back in ${left} ${left === 1 ? 'day' : 'days'}. ${loyalBit}.` +
        (orderText ? ` Order: ${orderText}.` : '');
    } else if (orderText) {
      $ordersInfo.textContent = `${men} men · ${loyalBit} · Order: ${orderText}.`;
    } else if (loyal < LORD_LOYALTY_RULES.lowLoyalty) {
      $ordersInfo.textContent = `${men} men · ${loyalBit}. He stays home and takes no risks unless you give him an order.`;
    } else {
      $ordersInfo.textContent = `${men} men · ${loyalBit} · No special order. He hunts enemy war parties and raids villages on his own.`;
    }
    const enemies = places.filter((p) => p.owner !== PLAYER_FACTION && atWarWithGrey(p.owner));
    const attackFoes = enemyParties.filter((e) => e.alive && atWarWithGrey(e.faction) && !isImprisoned(e.id));
    const raidRow = (label, list) => {
      if (!list.length) return '';
      let row = `<div class="town-row"><span class="town-row-label">${label}</span>`;
      for (const p of list) {
        const raided = isRaided(p);
        const current = !!(ap.order && ap.order.placeId === p.id);
        const off = raided || current || !ap.alive;
        const daysLeft = recoveryDaysLeft(p);
        const note = current ? 'ordered' : raided ? `recovers in ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'}` : `${garrisonTotal(p)} defenders`;
        row += `<button class="act-btn" type="button" data-place="${p.id}"${off ? ' disabled' : ''}>Raid ${p.name} <em>${note}</em></button>`;
      }
      row += '</div>';
      return row;
    };
    const L = lordLoyalty[ap.id];
    const gifted = !!(L && L.giftDay === day);
    const canGift = !!L && !gifted && army.gold >= LORD_LOYALTY_RULES.giftCost;
    let html = '<div class="town-row"><span class="town-row-label">Lord</span>' +
      `<button class="act-btn" type="button" data-gift="${ap.id}"${canGift ? '' : ' disabled'}>Give a gift <em>${gifted ? 'gifted today' : `${LORD_LOYALTY_RULES.giftCost} gold · +${LORD_LOYALTY_RULES.giftGain} loyalty`}</em></button></div>`;
    html += '<div class="town-row"><span class="town-row-label">Order</span>' +
      `<button class="act-btn" type="button" data-order="hunt"${ap.order ? '' : ' disabled'}>Hunt on his own <em>${ap.order ? 'call off the order' : 'current'}</em></button></div>`;
    if (attackFoes.length) {
      let arow = '<div class="town-row"><span class="town-row-label">Attack a war party</span>';
      for (const e of attackFoes) {
        const current = !!(ap.order && ap.order.type === 'attack' && ap.order.partyId === e.id);
        const note = current ? 'ordered' : e.seen ? `${enemyTotal(e)} men` : 'unscouted';
        const off = current || !ap.alive;
        arow += `<button class="act-btn war" type="button" data-party="${e.id}"${off ? ' disabled' : ''}>Attack ${e.name} <em>${note}</em></button>`;
      }
      arow += '</div>';
      html += arow;
    }
    html += raidRow('Raid a village', enemies.filter((p) => p.kind === 'village'));
    html += raidRow('Raid a town', enemies.filter((p) => p.kind === 'town'));
    html += `<div class="town-note">Tell your captain to attack a chosen enemy war party, or to raid a village or town. A village raid burns the fields and stops its tax until it recovers. A town raid cuts the castle garrison and gives you gold. A raided settlement recovers in ${RAID_RECOVERY_DAYS} days. Enemy parties far from your riders are unscouted: their strength is unknown. Loyalty rises with gifts, a new fief and a fair share of loot, and falls when you take a fief back. A sullen lord (under ${LORD_LOYALTY_RULES.lowLoyalty}) takes no risks on his own. A lord at ${LORD_LOYALTY_RULES.leaveAt} loyalty leaves for a rival king, and a lord who fights beside you in a storm takes his share of the plunder.</div>`;
    $ordersActions.innerHTML = html;
    $ordersStatus.textContent = ordersMsg;
  }

  function openOrders(ap) {
    if (!active || openPanelFor || partyOpen || diplomacyOpen || lettersOpen || summaryOpen || realmOpen || !ap) return false;
    ordersFor = ap;
    ordersMsg = '';
    sfxc('page');
    $ordersPanel.classList.remove('hidden');
    renderOrdersPanel();
    return true;
  }

  function closeOrders() {
    if (!ordersFor) return false;
    ordersFor = null;
    ordersMsg = '';
    sfxc('click');
    $ordersPanel.classList.add('hidden');
    return true;
  }

  // Give one of your captains an order: attack a chosen enemy war party, raid a chosen
  // enemy settlement, or hunt on his own. partyId is set for an attack order.
  function setAllyOrder(allyId, placeId, partyId = null) {
    const ap = allyParties.find((a) => a.id === allyId);
    if (!ap) return false;
    if (!placeId && !partyId) {
      if (!ap.order) return false;
      ap.order = null;
      ap.huntId = null;
      ap.raidId = null;
      ordersMsg = `${ap.name} rides to hunt the enemy.`;
      syncEnemyVisual(ap);
      sfxc('click');
      allyReport(ordersMsg);
      renderOrdersPanel();
      updateLabelStates();
      return true;
    }
    if (partyId) {
      const foe = enemyParties.find((e) => e.id === partyId);
      if (!ap.alive) { ordersMsg = `${ap.name} is raising a new host.`; renderOrdersPanel(); return false; }
      if (!foe || !foe.alive || !atWarWithGrey(foe.faction)) {
        ordersMsg = 'That war party cannot be attacked now.';
        renderOrdersPanel();
        return false;
      }
      ap.order = { type: 'attack', partyId: foe.id };
      ap.huntId = foe.id;
      ap.raidId = null;
      ordersMsg = `${ap.name} rides to attack ${foe.name}.`;
      syncEnemyVisual(ap);
      sfxc('click');
      allyReport(ordersMsg);
      renderOrdersPanel();
      updateLabelStates();
      return true;
    }
    const p = byId.get(placeId);
    if (!p || p.owner === PLAYER_FACTION || !ap.alive) return false;
    if (!atWarWithGrey(p.owner)) {
      ordersMsg = `You are not at war with ${(FACTIONS[p.owner] || fallbackFaction).short}.`;
      renderOrdersPanel();
      return false;
    }
    if (isRaided(p)) {
      ordersMsg = `${p.name} was raided and has nothing left for now.`;
      renderOrdersPanel();
      return false;
    }
    ap.order = { type: 'raid', placeId: p.id };
    ap.huntId = null;
    ap.raidId = null;
    ordersMsg = `${ap.name} rides to raid ${p.name}.`;
    syncEnemyVisual(ap);
    allyReport(ordersMsg);
    renderOrdersPanel();
    updateLabelStates();
    return true;
  }

  // The win overlay has two faces: the end of the war ("The Grey Rule"), and the true
  // ending after the coronation feast.
  function showWin(mode) {
    winMode = mode === 'crowned' ? 'crowned' : 'won';
    if (!$winPanel) return;
    if ($winEyebrow) $winEyebrow.textContent = winMode === 'crowned' ? 'The Last Chapter Is Won' : 'The War Is Won';
    if ($winTitle) $winTitle.textContent = 'The Grey Rule';
    if ($winText) {
      $winText.textContent = winMode === 'crowned'
        ? 'The kings of Atland, Azarath, Sahra, Sylvanor and Normark have come to Grey City and bowed before the raven banner. The games are over, the hall is warm, and every land from the eastern sea to the snowy south is at peace. Owen Grayson, King of the Grey.'
        : `All five capitals fly the raven banner. The land is yours, Owen Grayson. But a crown is not kept by war alone. The Last Chapter: keep the peace in your lands for ${FINALE_RULES.peaceDays} days, with no Grey village raided. Then hold the coronation games at Grey City, and the kings of the realm will come to pay you respect.`;
    }
    if ($winBtn) $winBtn.textContent = winMode === 'crowned' ? 'Keep Riding' : 'Begin the Last Chapter';
    winOpen = true;
    $winPanel.classList.remove('hidden');
    if (audio) audio.stopCampaignMusic();
    sfxc('victory');
  }
  function closeWin() {
    if (!winOpen) return false;
    winOpen = false;
    $winPanel.classList.add('hidden');
    sfxc('click');
    if (active && audio) audio.startCampaignMusic();
    if (winMode === 'won' && allCapitalsOwned() && !finale.started) {
      finale.started = true;
      finale.peaceDays = 0;
      finale.peaceBrokenDay = 0;
      const msg = `The Last Chapter begins: keep the peace in the Grey's lands for ${FINALE_RULES.peaceDays} days, then hold the coronation games at Grey City.`;
      showToast(msg);
      pendingReport = msg;
      lastReport = pendingReport;
      addChronicleNote(msg);
      save();
    }
    refreshPanels();
    updateHud();
    return true;
  }

  let toastTimer = 0;
  function showToast(text) {
    $toast.textContent = text;
    $toast.classList.add('show');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => $toast.classList.remove('show'), 5500);
  }

  // ---------------------------------------------------------- Diplomacy
  // A kingdom's status toward the Grey: 'war', 'peace', 'alliance' or 'conquered'.
  function dipStatus(faction) {
    if (faction === PLAYER_FACTION) return 'own';
    const d = dip[faction];
    return d ? d.status : 'war';
  }
  function atWarWithGrey(faction) {
    return faction !== PLAYER_FACTION && dipStatus(faction) === 'war';
  }
  function isFriendlyWarband(w) {
    return !!w && (w.faction === PLAYER_FACTION || dipStatus(w.faction) === 'alliance');
  }
  // The relation record between two rival kingdoms, or null when one side is the Grey.
  function rivalPair(a, b) {
    if (!a || !b || a === b) return null;
    if (a === PLAYER_FACTION || b === PLAYER_FACTION) return null;
    return rivalDip[rivalKey(a, b)] || null;
  }
  // The kingdoms (not the Grey) that this kingdom is at war with.
  function rivalWarFoes(faction) {
    return DIP_FACTIONS.filter((f) => f !== faction && factionsAtWar(faction, f));
  }
  // True while this rival kingdom is at war with another rival kingdom.
  function rivalInAnyWar(faction) {
    return DIP_FACTIONS.some((f) => f !== faction && (rivalPair(faction, f) || {}).status === 'war');
  }
  // Two kingdoms are at war:
  // - the Grey against a rival at war with the Grey;
  // - a rival allied with the Grey against a kingdom at war with the Grey;
  // - two rivals whose own relation is war (and their allies);
  // - a rival ally of a kingdom at war with the other.
  function factionsAtWar(a, b) {
    if (!a || !b || a === b) return false;
    if (a === PLAYER_FACTION) return atWarWithGrey(b);
    if (b === PLAYER_FACTION) return atWarWithGrey(a);
    const sa = dipStatus(a);
    const sb = dipStatus(b);
    if ((sa === 'alliance' && sb === 'war') || (sb === 'alliance' && sa === 'war')) return true;
    const pair = rivalPair(a, b);
    if (pair && pair.status === 'war') return true;
    if (pair && pair.status === 'alliance') return false;
    // An ally of a kingdom at war with the other side joins that war.
    for (const f of DIP_FACTIONS) {
      if (f === a || f === b) continue;
      const pa = rivalPair(a, f);
      const pb = rivalPair(b, f);
      if (pa && pa.status === 'war' && pb && pb.status === 'alliance') return true;
      if (pb && pb.status === 'war' && pa && pa.status === 'alliance') return true;
    }
    return false;
  }
  // A rival alliance with an enemy of the Grey is broken when war comes between them.
  function breakRivalAlliancesWith(faction) {
    const RD = RIVAL_DIPLOMACY_RULES;
    for (const o of DIP_FACTIONS) {
      if (o === faction) continue;
      const pair = rivalPair(faction, o);
      if (!pair || pair.status !== 'alliance') continue;
      if (dipStatus(o) !== 'alliance' && dipStatus(faction) !== 'alliance') continue;
      pair.status = 'peace';
      pair.sinceDay = day;
      pair.relation = clamp(Math.min(pair.relation, RD.allyBreakFavour - 5), RD.minRelation, RD.maxRelation);
    }
  }
  // Change the favour between two rival kingdoms.
  function bumpRival(a, b, delta) {
    const pair = rivalPair(a, b);
    if (!pair) return '';
    const RD = RIVAL_DIPLOMACY_RULES;
    const FA = FACTIONS[a];
    const FB = FACTIONS[b];
    const before = pair.relation;
    pair.relation = clamp(pair.relation + delta, RD.minRelation, RD.maxRelation);
    if (pair.status === 'peace' && delta < 0 && before > RD.warNeed && pair.relation <= RD.warNeed) {
      return ` ${FA.short} and ${FB.short} are close to war.`;
    }
    return '';
  }
  // A rival king declares war on another rival kingdom. Their war parties ride out at once.
  function rivalDeclareWar(a, b, msgs = []) {
    const pair = rivalPair(a, b);
    const FA = FACTIONS[a];
    const FB = FACTIONS[b];
    const RD = RIVAL_DIPLOMACY_RULES;
    if (!pair || !FA || !FB || pair.status === 'war') return false;
    pair.status = 'war';
    pair.sinceDay = day;
    pair.warDay = day;
    pair.relation = clamp(Math.min(pair.relation, RD.warNeed), RD.minRelation, RD.maxRelation);
    rouseFaction(a);
    rouseFaction(b);
    const fleetNotes = updateFleets();
    const msg = `${FA.leader} of ${FA.short} and ${FB.leader} of ${FB.short} are at war! Their war parties ride against each other.${fleetNotes.length ? ` ${fleetNotes.join(' ')}` : ''}`;
    msgs.push(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    return true;
  }
  // Two rival kingdoms at war make peace.
  function rivalMakePeace(a, b, msgs = []) {
    const pair = rivalPair(a, b);
    const FA = FACTIONS[a];
    const FB = FACTIONS[b];
    const RD = RIVAL_DIPLOMACY_RULES;
    if (!pair || !FA || !FB || pair.status !== 'war') return false;
    pair.status = 'peace';
    pair.sinceDay = day;
    pair.relation = Math.max(pair.relation, RD.warNeed + 14);
    // Both kings need a few days of peace to gather their hosts before a new war.
    for (const f of [a, b]) {
      for (const o of DIP_FACTIONS) {
        if (o === f) continue;
        const other = rivalPair(f, o);
        if (other && other.status === 'peace') other.sinceDay = day;
      }
    }
    calmFactionParties(a);
    calmFactionParties(b);
    const msg = `${FA.short} and ${FB.short} have made peace. Their war parties stop fighting each other.`;
    msgs.push(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    return true;
  }
  // Each day the rival kingdoms deal with each other: favour drifts, border incidents and
  // trade move it, kings declare war, make peace or swear alliances.
  function updateRivalDiplomacy() {
    const RD = RIVAL_DIPLOMACY_RULES;
    const msgs = [];
    const ids = DIP_FACTIONS.filter((f) => dipStatus(f) !== 'conquered');
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = ids[i];
        const b = ids[j];
        const pair = rivalPair(a, b);
        if (!pair) continue;
        const FA = FACTIONS[a];
        const FB = FACTIONS[b];
        // Old claims build up over the campaign, so border incidents grow more likely.
        const incident = Math.min(RD.incidentChanceMax, RD.incidentChance + RD.tensionPerDay * (day - 1));
        if (pair.status === 'peace') {
          if (Math.random() < incident) pair.relation -= RD.incidentLoss;
          else if (Math.random() < RD.tradeChance) pair.relation += RD.tradeGain;
          pair.relation = clamp(pair.relation, RD.minRelation, RD.maxRelation);
          const busy = RD.oneWarAtATime && (rivalInAnyWar(a) || rivalInAnyWar(b));
          if (pair.relation >= RD.allianceNeed && day >= pair.sinceDay + RD.allianceMinDays && Math.random() < RD.allianceChance) {
            pair.status = 'alliance';
            pair.sinceDay = day;
            const msg = `${FA.short} and ${FB.short} swear an alliance! Their war parties will not fight each other.`;
            msgs.push(msg);
            showToast(msg);
          } else if (!busy && pair.relation <= RD.warNeed && day >= pair.sinceDay + RD.warMinDays && Math.random() < RD.warChance) {
            rivalDeclareWar(a, b, msgs);
          }
        } else if (pair.status === 'war') {
          pair.relation = clamp(pair.relation + RD.warDrift, RD.minRelation, RD.maxRelation);
          const days = day - (pair.warDay || pair.sinceDay || day);
          if (days >= RD.peaceWarDays) {
            const chance = RD.peaceChance + RD.peaceChanceStep * (days - RD.peaceWarDays);
            if (Math.random() < chance) rivalMakePeace(a, b, msgs);
          }
        } else if (pair.status === 'alliance') {
          pair.relation = clamp(pair.relation + (Math.random() < RD.tradeChance ? RD.tradeGain : 0) - (Math.random() < incident ? RD.incidentLoss : 0), RD.minRelation, RD.maxRelation);
          if (pair.relation < RD.allyBreakFavour && Math.random() < RD.allyBreakChance) {
            pair.status = 'peace';
            pair.sinceDay = day;
            const msg = `${FA.short} and ${FB.short} end their alliance.`;
            msgs.push(msg);
            showToast(msg);
          }
        }
      }
    }
    return msgs;
  }
  function dipLabel(status) {
    if (status === 'peace') return 'At peace';
    if (status === 'alliance') return 'Allied';
    if (status === 'conquered') return 'Conquered';
    return 'At war';
  }
  // War parties and lords that ride to the aid of one of your towns under siege.
  function aidersFor(placeId) {
    return warbands().filter((w) => w.alive && w.aidId === placeId);
  }
  // Change a kingdom's favour. Returns a note when a peace or alliance offer opens up.
  function bumpRelation(faction, delta) {
    const d = dip[faction];
    if (!d || d.status === 'conquered') return '';
    const R = DIPLOMACY_RULES;
    const F = FACTIONS[faction] || fallbackFaction;
    const before = d.relation;
    d.relation = clamp(d.relation + delta, R.minRelation, R.maxRelation);
    const pNeed = peaceNeedFor(faction);
    const aNeed = allianceNeedFor(faction);
    if (d.status === 'war' && delta > 0 && before < pNeed && d.relation >= pNeed) {
      return ` ${F.short} has lost heart and would now hear a peace offer.`;
    }
    if (d.status === 'peace' && delta > 0 && before < aNeed && d.relation >= aNeed) {
      return ` ${F.short} would now consider an alliance.`;
    }
    return '';
  }
  // A kingdom's war parties stop what they are doing: no siege, hunt, flee or aid duty.
  function calmFactionParties(faction) {
    for (const ep of enemyParties) {
      if (ep.faction !== faction) continue;
      ep.siegeDaysLeft = 0;
      ep.raidDaysLeft = 0;
      ep.raidId = null;
      ep.targetId = null;
      ep.rivalId = null;
      ep.aidId = null;
      if (ep.state === 'siege' || ep.state === 'raid' || ep.state === 'aid' || ep.state === 'hunt' || ep.state === 'flee' || ep.state === 'engage') ep.state = 'march';
      ep.readyDay = Math.max(ep.readyDay, day + 1);
      syncEnemyVisual(ep);
    }
  }
  // War is declared on a kingdom: its war parties take up their orders and ride out on the
  // next day.
  function rouseFaction(faction) {
    for (const ep of enemyParties) {
      if (ep.faction !== faction || !ep.alive) continue;
      ep.targetId = null;
      ep.aidId = null;
      ep.rivalId = null;
      ep.siegeDaysLeft = 0;
      ep.raidDaysLeft = 0;
      ep.raidId = null;
      ep.state = 'march';
      ep.readyDay = day + 1;
      syncEnemyVisual(ep);
    }
  }
  // The capital has fallen: the kingdom is part of the Grey and its war parties disband.
  function breakKingdom(faction) {
    const d = dip[faction];
    if (d) {
      d.status = 'conquered';
      d.sinceDay = day;
      d.tributeDaysLeft = 0;
    }
    const goneIds = new Set();
    for (const ep of enemyParties) {
      if (ep.faction !== faction) continue;
      goneIds.add(ep.id);
      ep.alive = false;
      ep.state = 'dead';
      ep.targetId = null;
      ep.siegeDaysLeft = 0;
      ep.raidDaysLeft = 0;
      ep.raidId = null;
      ep.aidId = null;
      ep.rivalId = null;
      ep.respawnDay = day + 99999;
      syncEnemyVisual(ep);
    }
    // Its wars with the other rival kingdoms end: the kingdom is part of the Grey now.
    for (const o of DIP_FACTIONS) {
      if (o === faction) continue;
      const pair = rivalPair(faction, o);
      if (pair && pair.status !== 'peace') {
        pair.status = 'peace';
        pair.sinceDay = day;
      }
    }
    // Contracts against the fallen kingdom's war parties lapse.
    contracts.active = contracts.active.filter((c) => !(c.type === 'bounty' && goneIds.has(c.targetId)));
    for (const q of places) {
      if (q.offers && q.offers.length) q.offers = q.offers.filter((c) => !(c.type === 'bounty' && goneIds.has(c.targetId)));
    }
  }
  // Lapse contracts and offers that ask you to raid or break a kingdom you are now at peace with.
  function clearHostileWork(faction) {
    const calmIds = new Set(places.filter((q) => q.owner === faction).map((q) => q.id));
    const calmParties = new Set(enemyParties.filter((e) => e.faction === faction).map((e) => e.id));
    const dead = (c) => (c.type === 'raid' && calmIds.has(c.targetId)) || (c.type === 'bounty' && calmParties.has(c.targetId));
    contracts.active = contracts.active.filter((c) => !dead(c));
    for (const q of places) {
      if (q.offers && q.offers.length) q.offers = q.offers.filter((c) => !dead(c));
    }
  }
  // A rival king tries to break the peace: he declares war and sends his lord to raid one
  // of the Grey's villages. Returns true when the raid is launched.
  function kingBreaksPeace(faction, villageId = null) {
    const d = dip[faction];
    const F = FACTIONS[faction];
    const R = DIPLOMACY_RULES;
    if (!d || !F || d.status !== 'peace') return false;
    const vs = greyVillages();
    let v = villageId ? byId.get(villageId) : null;
    if (v && (v.owner !== PLAYER_FACTION || v.kind !== 'village')) v = null;
    if (!v) {
      const pool = vs.filter((p) => !isRaided(p));
      const list = pool.length ? pool : vs;
      if (!list.length) return false;
      v = list[Math.floor(Math.random() * list.length)];
    }
    const cs = court[faction];
    const wasMarried = !!(cs && cs.status === 'married');
    const wifeStays = wasMarried && cs.value >= COURTSHIP_RULES.warStayNeed;
    if (wasMarried && !wifeStays) {
      cs.status = 'none';
      cs.value = 0;
    }
    d.status = 'war';
    d.sinceDay = day;
    resetFinalePeace();
    d.relation = clamp(d.relation - R.kingRaidLoss, R.minRelation, R.maxRelation);
    breakRivalAlliancesWith(faction);
    rouseFaction(faction);
    const fleetNotes = updateFleets();
    const lord = enemyParties.find((e) => e.faction === faction && e.role === 'lord' && e.alive)
      || enemyParties.find((e) => e.faction === faction && e.alive);
    const canReach = !!(lord && (sameLand(lord.x, lord.z, v.x, v.z) || fleetReady(faction)));
    if (lord && canReach) {
      lord.targetId = v.id;
      lord.state = 'march';
      lord.readyDay = day + 1;
      syncEnemyVisual(lord);
    }
    const wifeNote = !wasMarried ? '' : (wifeStays
      ? ` ${COURTS[faction].lady} stays at your side, loyal to her husband.`
      : ` Your marriage to ${COURTS[faction].lady} is broken.`);
    const msg = `${F.leader} of ${F.short} breaks the peace and declares war on the Grey!${canReach ? ` His riders are marching to raid ${v.name}.` : ' Their war parties gather at the shore while the shipwrights build boats.'}${wifeNote}${fleetNotes.length ? ` ${fleetNotes.join(' ')}` : ''}`;
    sfxc('warn');
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }
  // Each day a rival king at low favour may try a raid to break the peace.
  function kingRaidAttempts() {
    const R = DIPLOMACY_RULES;
    const msgs = [];
    for (const f of DIP_FACTIONS) {
      const d = dip[f];
      if (!d || d.status !== 'peace') continue;
      if (d.tributeDaysLeft > 0) continue; // a beaten kingdom keeps the peace while it recovers
      if (day < (d.sinceDay || 1) + R.kingRaidMinDays) continue;
      if (d.relation > R.kingRaidMaxFavour) continue;
      let chance = R.kingRaidChance;
      if (court[f] && court[f].status === 'married') chance *= 0.35;
      if (Math.random() >= chance) continue;
      if (kingBreaksPeace(f)) {
        msgs.push(`${FACTIONS[f].leader} of ${FACTIONS[f].short} broke the peace and declared war on the Grey.`);
      }
    }
    return msgs;
  }
  function renderDiplomacyPanel() {
    if (!$diplomacyActions) return;
    const R = DIPLOMACY_RULES;
    let html = '';
    for (const f of DIP_FACTIONS) {
      const F = FACTIONS[f];
      const d = dip[f];
      if (!F || !d) continue;
      const badge = d.status === 'war' ? 'war' : d.status === 'peace' ? 'peace' : d.status === 'alliance' ? 'alliance' : 'conquered';
      html += '<div class="dip-card">';
      html += `<div class="dip-head"><i class="dip-flag" style="background-color:${F.color};background-image:url(${flagUrl(F)})"></i>` +
        `<span class="dip-name">${F.name}</span><span class="dip-badge ${badge}">${dipLabel(d.status)}</span></div>`;
      const pNeed = peaceNeedFor(f);
      const aNeed = allianceNeedFor(f);
      html += `<div class="dip-rel">Leader: ${F.leader} · Favour: <b>${d.relation}</b> / ${R.maxRelation}` +
        (d.status === 'peace' || d.status === 'alliance' ? ` · since day ${d.sinceDay}` : '') + '</div>';
      if (d.tributeDaysLeft > 0 && d.status !== 'conquered') {
        html += `<div class="dip-rel">Pays tribute: <b>${d.tributePerDay} gold</b> a day · ${d.tributeDaysLeft} ${d.tributeDaysLeft === 1 ? 'day' : 'days'} left · keeps the peace while it recovers</div>`;
      }
      const cs = court[f];
      const C = COURTS[f];
      if (C && cs) {
        html += `<div class="dip-rel">Court: ${C.lady} (${C.kin}) · courtship <b>${cs.value}</b>/100 · ${courtStatusLabel(cs.status)}</div>`;
      }
      let row = '<div class="town-row">';
      if (d.status === 'war') {
        html += `<div class="town-note">Their war parties raid your villages and besiege your towns. Win battles or send gifts to make them lose heart, then offer peace. Peace costs a tribute of ${R.peaceTribute} gold and needs favour ${pNeed}.</div>`;
        const giftOff = army.gold < R.giftCost || d.giftDay === day;
        row += `<button class="act-btn" type="button" data-dip="gift" data-faction="${f}"${giftOff ? ' disabled' : ''}>Send a gift <em>${R.giftCost} gold · +${R.giftGain} favour${d.giftDay === day ? ' · sent today' : ''}</em></button>`;
        const peaceOff = army.gold < R.peaceTribute || d.relation < pNeed;
        row += `<button class="act-btn" type="button" data-dip="peace" data-faction="${f}"${peaceOff ? ' disabled' : ''}>Offer peace <em>${R.peaceTribute} gold${d.relation < pNeed ? ` · needs favour ${pNeed}` : ''}</em></button>`;
      } else if (d.status === 'peace') {
        const drift = R.peaceDrift + (cs && cs.status === 'married' ? COURTSHIP_RULES.marriedDriftBonus : 0);
        html += `<div class="town-note">At peace. Their war parties keep to their own lands, and you cannot raid or storm them. Favour grows by ${drift} each day of peace. An alliance costs ${R.allianceTribute} gold and needs favour ${aNeed}; their war parties then fight beside yours. Declare war below when you are ready to fight them. A king whose favour falls low may try to break the peace by raiding your villages.</div>`;
        const giftOff = army.gold < R.giftCost || d.giftDay === day;
        row += `<button class="act-btn" type="button" data-dip="gift" data-faction="${f}"${giftOff ? ' disabled' : ''}>Send a gift <em>${R.giftCost} gold · +${R.giftGain} favour${d.giftDay === day ? ' · sent today' : ''}</em></button>`;
        const allyOff = army.gold < R.allianceTribute || d.relation < aNeed;
        row += `<button class="act-btn" type="button" data-dip="alliance" data-faction="${f}"${allyOff ? ' disabled' : ''}>Offer alliance <em>${R.allianceTribute} gold${d.relation < aNeed ? ` · needs favour ${aNeed}` : ''}</em></button>`;
        row += `<button class="act-btn war" type="button" data-dip="war" data-faction="${f}">Declare war</button>`;
      } else if (d.status === 'alliance') {
        html += '<div class="town-note">Allied! Their war parties hunt the Grey\'s enemies, raid their villages and ride to aid your towns under siege. The other rival kingdoms will not forgive an alliance with an old enemy: they lose favour and will not stay allied with you.</div>';
        row += `<button class="act-btn war" type="button" data-dip="war" data-faction="${f}">Break the alliance and declare war</button>`;
      } else {
        html += '<div class="town-note">Conquered. This kingdom is part of the Grey, and its war parties have disbanded.</div>';
      }
      row += '</div>';
      html += row;
      // Courtship of the kingdom's noble daughter. Courtship is won in person: ride to her
      // father's capital, speak with her, and choose your words. Gifts can still be sent.
      if (C && cs && d.status !== 'conquered') {
        const K = COURTSHIP_RULES;
        const cap = byId.get(C.capital);
        const capName = cap ? cap.name : 'her father’s capital';
        if (cs.status === 'married') {
          const stayLine = cs.value >= K.warStayNeed
            ? `Your courtship is ${cs.value}, high enough that she will stay loyal if war comes again.`
            : `If war comes with ${F.short}, she stays loyal at courtship ${K.warStayNeed} or more; your courtship is ${cs.value} now, below that mark.`;
          if (d.status === 'war') {
            html += `<div class="town-note">Married to ${C.lady}. She lives with you in Grey City and has stayed loyal through the war. Her voice still softens her father's court: peace needs favour ${pNeed}. ${stayLine}</div>`;
          } else {
            html += `<div class="town-note">Married to ${C.lady}. She lives with you in Grey City. Her father's court hears you sooner: peace needs favour ${pNeed}, an alliance needs favour ${aNeed}, and favour grows faster in peace. ${stayLine} You can still raise courtship by speaking with her in person in Grey City.</div>`;
          }
          const cgOff = army.gold < K.giftCost || cs.giftDay === day;
          html += `<div class="town-row">` +
            `<button class="act-btn" type="button" data-dip="cgift" data-faction="${f}"${cgOff ? ' disabled' : ''}>Gift to ${C.lady.split(' ')[1] || C.lady} <em>${K.giftCost} gold · +${K.giftGain} courtship${cs.giftDay === day ? ' · sent today' : ''}</em></button>` +
            '</div>';
        } else {
          const talkLine = d.status === 'war'
            ? `You are at war with ${F.short}. Make peace before you ride to ${capName} to see ${C.lady}.`
            : `Win the hand of ${C.lady} in person. She holds court in ${capName}: ride there and ask to speak with her. Greet her, pay her a compliment or tell her of your court for +${K.greetGain} to +${K.complimentGain} courtship a day (once each), or bring a gift (${K.giftCost} gold, +${K.giftGain} courtship, +${K.giftFavour} favour). She will hear a proposal at courtship ${K.marryNeed}; the dowry is ${K.marryTribute} gold. If war later comes with her homeland, she stays loyal while courtship is ${K.warStayNeed} or more.`;
          html += `<div class="town-note">${talkLine}</div>`;
          const cgOff = army.gold < K.giftCost || cs.giftDay === day;
          html += `<div class="town-row">` +
            `<button class="act-btn" type="button" data-dip="cgift" data-faction="${f}"${cgOff ? ' disabled' : ''}>Court gift to ${C.lady.split(' ')[1] || C.lady} <em>${K.giftCost} gold · +${K.giftGain} courtship${cs.giftDay === day ? ' · sent today' : ''}</em></button>` +
            `<button class="act-btn" type="button" data-dip="marry" data-faction="${f}"${army.gold < K.marryTribute || cs.value < K.marryNeed || d.status === 'war' ? ' disabled' : ''}>Propose marriage <em>${K.marryTribute} gold${cs.value < K.marryNeed ? ` · needs courtship ${K.marryNeed}` : d.status === 'war' ? ' · make peace first' : ''}</em></button>` +
            '</div>';
        }
      }
      html += '</div>';
    }
    // Relations between the rival kingdoms themselves.
    html += '<div class="dip-card"><div class="dip-head"><span class="dip-name">Between the rival kingdoms</span></div>';
    html += '<div class="dip-rel">The rival kingdoms also deal with each other. They start on good terms and spend the first days trading and making alliances, while old claims slowly build up. Favour between a pair rises with trade and falls with border incidents and raids. A pair at low favour may go to war, but a king already at war will not open a second war. A pair at war fights on the map: their war parties hunt each other and raid each other’s villages. Peace comes after a few days of fighting. High favour may bring an alliance.</div>';
    for (let i = 0; i < DIP_FACTIONS.length; i += 1) {
      for (let j = i + 1; j < DIP_FACTIONS.length; j += 1) {
        const a = DIP_FACTIONS[i];
        const b = DIP_FACTIONS[j];
        const pair = rivalPair(a, b);
        if (!pair) continue;
        const FA = FACTIONS[a];
        const FB = FACTIONS[b];
        if (!FA || !FB) continue;
        const badge = pair.status === 'war' ? 'war' : pair.status === 'alliance' ? 'alliance' : 'peace';
        html += `<div class="dip-rel">${FA.short} and ${FB.short}: <span class="dip-badge ${badge}">${dipLabel(pair.status)}</span> · favour <b>${pair.relation}</b>` +
          (pair.status === 'war' && pair.warDay ? ` · war since day ${pair.warDay}` : '') + '</div>';
      }
    }
    html += '</div>';
    $diplomacyActions.innerHTML = html;
    if ($diplomacyStatus) $diplomacyStatus.textContent = diplomacyMsg;
  }
  function openDiplomacy() {
    if (!active || openPanelFor || ordersFor || partyOpen || lettersOpen || summaryOpen || realmOpen || winOpen || defeatOpen) return false;
    diplomacyOpen = true;
    diplomacyMsg = '';
    sfxc('page');
    $diplomacyPanel.classList.remove('hidden');
    renderDiplomacyPanel();
    updateHud();
    return true;
  }
  function closeDiplomacy() {
    if (!diplomacyOpen) return false;
    diplomacyOpen = false;
    diplomacyMsg = '';
    sfxc('click');
    $diplomacyPanel.classList.add('hidden');
    return true;
  }
  function diplomacySay(text) {
    diplomacyMsg = text;
    renderDiplomacyPanel();
    updateHud();
  }
  function doGift(faction) {
    const d = dip[faction];
    const F = FACTIONS[faction];
    const R = DIPLOMACY_RULES;
    if (!d || !F || d.status === 'conquered') return false;
    if (d.giftDay === day) { diplomacySay(`You already sent a gift to ${F.short} today.`); return false; }
    if (army.gold < R.giftCost) { diplomacySay(`A gift costs ${R.giftCost} gold. You have ${army.gold}.`); return false; }
    army.gold -= R.giftCost;
    d.giftDay = day;
    const note = bumpRelation(faction, R.giftGain);
    const msg = `You sent a gift of ${R.giftCost} gold to ${F.short}. Their favour is now ${d.relation}.${note}`;
    sfxc('coin');
    diplomacySay(msg);
    showToast(msg);
    save();
    updateLabelStates();
    return true;
  }
  // Captive lords and captains of a kingdom go home from your camp and dungeons.
  function releaseCaptivesOf(faction) {
    const freed = [];
    for (const ep of enemyParties) {
      if (ep.faction !== faction) continue;
      let out = false;
      if (army.captiveLords.includes(ep.id)) {
        army.captiveLords = army.captiveLords.filter((id) => id !== ep.id);
        out = true;
      }
      for (const q of places) {
        if (Array.isArray(q.dungeon) && q.dungeon.includes(ep.id)) {
          q.dungeon = q.dungeon.filter((id) => id !== ep.id);
          out = true;
        }
      }
      if (out) {
        freed.push(captiveName(ep));
        ep.respawnDay = day + 1;
      }
    }
    return freed;
  }
  function doOfferPeace(faction) {
    const d = dip[faction];
    const F = FACTIONS[faction];
    const R = DIPLOMACY_RULES;
    if (!d || !F) return false;
    if (d.status !== 'war') { diplomacySay(`You are not at war with ${F.short}.`); return false; }
    const pNeed = peaceNeedFor(faction);
    if (d.relation < pNeed) { diplomacySay(`${F.short} will not hear of peace yet. Raise their favour to ${pNeed}; it is ${d.relation} now.`); return false; }
    if (army.gold < R.peaceTribute) { diplomacySay(`The tribute for peace is ${R.peaceTribute} gold. You have ${army.gold}.`); return false; }
    army.gold -= R.peaceTribute;
    d.status = 'peace';
    d.sinceDay = day;
    calmFactionParties(faction);
    clearHostileWork(faction);
    // Captive lords, captains and men of that kingdom go home.
    const freed = releaseCaptivesOf(faction);
    const quest = noteProgress(null, null, 'peace');
    const msg = `Peace with ${F.short}! The tribute of ${R.peaceTribute} gold is paid. Their war parties ride home and any siege is lifted.` +
      (freed.length ? ` Released: ${freed.join(', ')}.` : '') + (quest.length ? ` ${quest.join(' ')}` : '');
    sfxc('good');
    diplomacySay(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }
  function doOfferAlliance(faction) {
    const d = dip[faction];
    const F = FACTIONS[faction];
    const R = DIPLOMACY_RULES;
    if (!d || !F) return false;
    if (d.status === 'alliance') { diplomacySay(`${F.short} is already your ally.`); return false; }
    if (d.status !== 'peace') { diplomacySay(`Make peace with ${F.short} first.`); return false; }
    const aNeed = allianceNeedFor(faction);
    if (d.relation < aNeed) { diplomacySay(`${F.short} will not swear an alliance yet. Raise their favour to ${aNeed}; it is ${d.relation} now.`); return false; }
    if (army.gold < R.allianceTribute) { diplomacySay(`The tribute for an alliance is ${R.allianceTribute} gold. You have ${army.gold}.`); return false; }
    army.gold -= R.allianceTribute;
    d.status = 'alliance';
    d.sinceDay = day;
    calmFactionParties(faction);
    // An alliance with the Grey replaces any rival alliance of this kingdom.
    for (const other of DIP_FACTIONS) {
      if (other === faction) continue;
      const pair = rivalPair(faction, other);
      if (pair && pair.status === 'alliance') {
        pair.status = 'peace';
        pair.sinceDay = day;
        pair.relation = clamp(Math.min(pair.relation, RIVAL_DIPLOMACY_RULES.allyBreakFavour - 5), RIVAL_DIPLOMACY_RULES.minRelation, RIVAL_DIPLOMACY_RULES.maxRelation);
      }
    }
    let msg = `Alliance with ${F.short}! Their war parties now hunt the Grey's enemies and ride to aid your towns under siege.`;
    for (const other of DIP_FACTIONS) {
      if (other === faction) continue;
      const od = dip[other];
      const OF = FACTIONS[other];
      if (!od || !OF || od.status === 'conquered') continue;
      od.relation = clamp(od.relation - R.allyAnger, R.minRelation, R.maxRelation);
      if (od.status === 'alliance') {
        od.status = 'peace';
        od.sinceDay = day;
        calmFactionParties(other);
        msg += ` ${OF.short} breaks its alliance with you, for you have allied with its old enemy.`;
      } else if (od.status === 'war' || od.status === 'peace') {
        msg += ` ${OF.short} will not forget this, for you have allied with its old enemy.`;
      }
    }
    sfxc('good');
    diplomacySay(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }
  function doDeclareWar(faction) {
    const d = dip[faction];
    const F = FACTIONS[faction];
    const R = DIPLOMACY_RULES;
    if (!d || !F || d.status === 'war' || d.status === 'conquered') return false;
    const brokeAlliance = d.status === 'alliance';
    const cs = court[faction];
    const married = !!(cs && cs.status === 'married');
    // A wife with high enough courtship stays loyal to her husband even in war.
    const wifeStays = married && cs.value >= COURTSHIP_RULES.warStayNeed;
    if (married && !wifeStays) {
      cs.status = 'none';
      cs.value = 0;
    }
    d.status = 'war';
    d.sinceDay = day;
    d.tributeDaysLeft = 0; // a new war ends any tribute
    resetFinalePeace();
    d.relation = clamp(d.relation - (brokeAlliance ? 35 : 20) - (married && !wifeStays ? COURTSHIP_RULES.warBreakLoss : 0), R.minRelation, R.maxRelation);
    breakRivalAlliancesWith(faction);
    rouseFaction(faction);
    const fleetNotes = updateFleets();
    const wifeNote = !married ? '' : (wifeStays
      ? ` ${COURTS[faction].lady} stays at your side, loyal to her husband.`
      : ` Your marriage to ${COURTS[faction].lady} is broken.`);
    const msg = (brokeAlliance
      ? `You broke the alliance with ${F.short} and declared war! Their war parties ride against you again.`
      : `You declared war on ${F.short}! Their war parties ride out again, and their villages and castle are open to raid and storm.`) +
      (fleetNotes.length ? ` ${fleetNotes.join(' ')}` : '') +
      wifeNote;
    sfxc('warn');
    diplomacySay(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }

  // Say a courtship message in whichever panel is open.
  function courtSay(msg) {
    if (talk.open) talkMsg = msg;
    if (openPanelFor) townSay(msg);
    else if (diplomacyOpen) diplomacySay(msg);
    if (openPanelFor) { /* townSay already refreshed the town panel */ }
    else if (talk.open) { renderTalkPanel(); updateHud(); }
    else { updateHud(); if (diplomacyOpen) renderDiplomacyPanel(); }
  }
  function doCourtGift(faction) {
    const C = COURTS[faction];
    const cs = court[faction];
    const F = FACTIONS[faction];
    const K = COURTSHIP_RULES;
    const pOk = openPanelFor && openPanelFor.owner === PLAYER_FACTION && openPanelFor.capital;
    const tOk = talk.open && talk.charId === C.ladyId;
    if (!C || !cs || !F || dip[faction].status === 'conquered' || !(diplomacyOpen || pOk || tOk)) return false;
    if (cs.giftDay === day) { courtSay(`You already sent a gift to ${C.lady} today.`); return false; }
    if (army.gold < K.giftCost) { courtSay(`A courtship gift costs ${K.giftCost} gold. You have ${army.gold}.`); return false; }
    army.gold -= K.giftCost;
    cs.giftDay = day;
    cs.value = Math.min(100, cs.value + K.giftGain);
    if (cs.status === 'none') cs.status = 'courting';
    const note = bumpRelation(faction, K.giftFavour);
    const msg = cs.status === 'married'
      ? `You gave a gift of ${K.giftCost} gold to your wife, ${C.lady}. Courtship is now ${cs.value}.${note}`
      : `You give ${C.lady} a gift of ${K.giftCost} gold. Courtship is now ${cs.value}.${note}`;
    sfxc('coin');
    courtSay(msg);
    showToast(msg);
    save();
    refreshPanels();
    return true;
  }
  // ---------------------------------------------------------- Talk and meetings
  // Face-to-face talk. You can speak with a lady at her court (or at a feast), with a
  // king, with a guest at the feast, or with the leader of a war party you meet on the
  // map. Words can raise courtship or favour once a day; gifts and proposals work here too.
  let talkMsg = '';
  let talkPreview = null;
  // Show or hide the small turning model beside the talk text.
  function showTalkModel(charId) {
    const wrap = $('talk-model-wrap');
    const cv = $('talk-model');
    if (!wrap || !cv || !charId) {
      if (wrap) wrap.classList.add('hidden');
      if (talkPreview) talkPreview.hide();
      return;
    }
    if (!talkPreview) talkPreview = new CharacterPreview(cv);
    wrap.classList.remove('hidden');
    talkPreview.show(charId);
  }
  function talkSay(msg) {
    talkMsg = msg;
    renderTalkPanel();
    updateHud();
  }
  function teamNation(faction) {
    return (FACTIONS[faction] || fallbackFaction).short || '';
  }
  // The character who leads a war party (the warband's id or its captain's name).
  function partyCharId(ep) {
    if (!ep) return null;
    if (ep.charId) return ep.charId;
    if (LETTER_CHARACTERS[ep.id] && LETTER_CHARACTERS[ep.id].faction !== PLAYER_FACTION) return ep.id;
    if (ep.captain) {
      for (const id of Object.keys(LETTER_CHARACTERS)) {
        if (LETTER_CHARACTERS[id].name === ep.captain) return id;
      }
    }
    return null;
  }
  function talkIntroText(charId) {
    const C = letterChar(charId);
    if (!C) return '';
    if (C.role === 'lady' && C.court) {
      const cs = court[C.court];
      const F = FACTIONS[C.faction];
      if (cs && cs.status === 'married') return `Your wife, ${C.name}, smiles as you come in. Courtship ${cs.value}/100.`;
      if (cs && cs.value > 0) return `${C.name} rises to greet you. Courtship ${cs.value}/100.`;
      return `${C.name} turns from her ladies and looks at you. She is ${COURTS[C.court] ? COURTS[C.court].kin : 'of the court'}.`;
    }
    if (C.faction === PLAYER_FACTION) {
      return talk.context === 'feast' ? `${C.name} raises a cup to you. ‘A fine day in the pit, my king.’` : `${C.name} nods to you.`;
    }
    const d = dip[C.faction];
    const F = FACTIONS[C.faction];
    if (C.role === 'king') {
      if (d && d.status === 'war') return `${C.name}, ${C.title}, looks at you coldly across the hall. ${F.short} and the Grey are at war. Favour ${d.relation}.`;
      if (d && d.status === 'alliance') return `${C.name}, ${C.title}, greets you warmly. ${F.short} and the Grey are allies. Favour ${d.relation}.`;
      return `${C.name}, ${C.title}, greets you from his high seat. ${F.short} and the Grey are at peace. Favour ${d ? d.relation : 0}.`;
    }
    const stance = d && d.status === 'war' ? `You are at war with ${F.short}.` : d && d.status === 'alliance' ? `${F.short} is an ally of the Grey.` : `You are at peace with ${F.short}.`;
    return `${C.name} watches you come closer. ${stance}`;
  }
  // Favour you can win by greeting this character: once a day, or once per guest at a feast.
  function talkGreetInfo(C) {
    if (!C || C.faction === PLAYER_FACTION) return { rival: false, gain: 0, done: false };
    const d = dip[C.faction];
    const atFeast = talk.context === 'feast' && !!feast;
    const done = atFeast ? !!feast.greeted[talk.charId] : talkGreetDays[talk.charId] === day;
    if (!d || d.status === 'conquered') return { rival: false, gain: 0, done };
    return { rival: true, gain: d.status === 'war' ? 1 : 2, done };
  }
  function talkNewsText(C) {
    const d = C.faction === PLAYER_FACTION ? null : dip[C.faction];
    if (!d) return '‘The realm is quiet, my king. The roads are safe and the markets busy.’';
    if (d.status === 'conquered') return '‘Your roads are safe, King Owen. The realm is yours.’';
    if (d.status === 'war') return '‘My captains ride by night. You will hear from us soon enough.’';
    if (d.status === 'alliance') return `‘The Grey and ${teamNation(C.faction)} ride together. Long may it last.’`;
    return '‘Trade grows between our lands. That is worth more than a war.’';
  }
  function talkCourtText(C) {
    const d = dip[C.faction];
    const F = FACTIONS[C.faction];
    if (!d) return '';
    if (d.status === 'conquered') return '‘There is nothing left to treat with.’';
    if (d.status === 'war') {
      const need = peaceNeedFor(C.faction);
      return d.relation >= need
        ? '‘You speak of peace, and I will listen. Put your terms in writing through your Diplomacy panel.’'
        : `‘First mend the harm between us. Favour is ${d.relation}; I will hear of peace at ${need}.’`;
    }
    if (d.status === 'peace') {
      const need = allianceNeedFor(C.faction);
      return d.relation >= need
        ? `‘An alliance with the Grey? You honour ${F.short}. Send the offer through your Diplomacy panel and I will sign it.’`
        : `‘An alliance is a grave step. Favour is ${d.relation}; I would swear it at ${need}.’`;
    }
    return '‘Our alliance holds, Owen Grayson. I do not break my oaths.’';
  }
  function openTalk(charId, context = 'court', optsIn = {}) {
    const C = letterChar(charId);
    if (!active || !C) return false;
    talk.open = true;
    talk.mode = 'char';
    talk.charId = charId;
    talk.context = context;
    talk.partyId = (optsIn && optsIn.partyId) || null;
    talk.caravanId = null;
    talkMsg = '';
    talk.text = '';
    sfxc('page');
    renderTalkPanel();
    updateHud();
    return true;
  }
  function closeTalk() {
    if (!talk.open) return false;
    talk.open = false;
    talk.caravanId = null;
    talkMsg = '';
    sfxc('click');
    const el = $('talk-panel');
    if (el) el.classList.add('hidden');
    showTalkModel(null);
    updateHud();
    return true;
  }
  // Meet a war party on the map: choose to talk or to attack.
  function openMeetParty(epOrId) {
    const ep = typeof epOrId === 'string' ? warbands().find((e) => e.id === epOrId) : epOrId;
    if (!active || !ep || !ep.alive || mapBlocked()) return false;
    if (ep.ally) { openOrders(ep); return false; }
    talk.open = true;
    talk.mode = 'meet';
    talk.partyId = ep.id;
    talk.charId = null;
    talk.caravanId = null;
    talk.context = 'map';
    talkMsg = '';
    talk.text = '';
    sfxc('page');
    renderTalkPanel();
    updateHud();
    return true;
  }
  // Meet a merchant caravan on the road: trade, escort or rob.
  function openCaravan(cOrId) {
    const c = typeof cOrId === 'string' ? caravans.find((x) => x.id === cOrId) : cOrId;
    if (!active || !c || !c.alive || mapBlocked()) return false;
    talk.open = true;
    talk.mode = 'caravan';
    talk.caravanId = c.id;
    talk.partyId = null;
    talk.charId = null;
    talk.context = 'map';
    talkMsg = '';
    talk.text = '';
    sfxc('page');
    renderTalkPanel();
    updateHud();
    return true;
  }
  function doCaravanTrade(c, good, buying) {
    const it = ITEMS[good];
    if (!c || !c.alive || !it || it.type !== 'good' || !TRADE_RULES.goods.includes(good)) return false;
    if (buying) {
      const price = caravanSellPrice(good);
      if ((c.goods[good] || 0) <= 0) { talkSay('The caravan has none of that left.'); return false; }
      if (army.gold < price) { talkSay(`Not enough gold. ${it.name} costs ${price} gold.`); return false; }
      army.gold -= price;
      c.goods[good] -= 1;
      c.gold += price;
      addItem(good, 1);
      talkSay(`Bought 1 ${it.name} from the ${c.factionDef.short} caravan for ${price} gold.`);
    } else {
      if (itemQty(good) <= 0) return false;
      const price = caravanBuyPrice(good);
      if (c.gold < price) { talkSay(`The caravan does not have enough gold. It has ${c.gold} gold.`); return false; }
      removeItem(good, 1);
      army.gold += price;
      c.gold -= price;
      c.goods[good] = (c.goods[good] || 0) + 1;
      talkSay(`Sold 1 ${it.name} to the ${c.factionDef.short} caravan for ${price} gold.`);
    }
    sfxc('coin');
    save();
    renderTalkPanel();
    updateHud();
    return true;
  }
  function doCaravanEscort(c) {
    if (!c || !c.alive) return false;
    const dest = c.destId ? byId.get(c.destId) : null;
    if (!dest) { talkSay('The caravan has no road ahead.'); return false; }
    if (atWarWithGrey(c.faction)) { talkSay(`You are at war with ${c.factionDef.short}. They will not ride under your guard.`); return false; }
    if (c.escort) { talkSay('You already escort this caravan.'); return false; }
    if (!c.escortReward) c.escortReward = randInt(CARAVAN_RULES.escortPayMin, CARAVAN_RULES.escortPayMax);
    c.escort = true;
    syncCaravanVisual(c);
    talkSay(`You will escort the ${c.factionDef.short} caravan to ${dest.name}. Stay within ${CARAVAN_RULES.escortRange} of it when it arrives to earn ${c.escortReward} gold.`);
    sfxc('good');
    save();
    renderTalkPanel();
    updateHud();
    return true;
  }
  function doRobCaravan(c) {
    if (!c || !c.alive) return false;
    const F = c.factionDef;
    const gold = c.gold || 0;
    c.gold = 0;
    const taken = [];
    for (const g of TRADE_RULES.goods) {
      const n = c.goods[g] || 0;
      if (n > 0) {
        addItem(g, n);
        taken.push(`${n} ${ITEMS[g].name}`);
        c.goods[g] = 0;
      }
    }
    army.gold += gold;
    c.escort = false;
    c.escortReward = 0;
    syncCaravanVisual(c);
    const note = bumpRelation(c.faction, -CARAVAN_RULES.robFavourLoss);
    const msg = `You robbed the ${F.short} caravan: ${gold} gold${taken.length ? ` and ${taken.join(', ')}` : ''}. Favour with ${F.short} is now ${dip[c.faction].relation} (-${CARAVAN_RULES.robFavourLoss}).${note}`;
    sfxc('warn');
    closeTalk();
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    updateHud();
    return true;
  }
  // Run a caravan button: 'buy', 'sell', 'escort' or 'rob'.
  function caravanAction(action, good) {
    const c = caravans.find((x) => x.id === talk.caravanId);
    if (!c || !c.alive) return false;
    if (action === 'buy') return doCaravanTrade(c, good, true);
    if (action === 'sell') return doCaravanTrade(c, good, false);
    if (action === 'escort') return doCaravanEscort(c);
    if (action === 'rob') return doRobCaravan(c);
    return false;
  }
  function renderTalkPanel() {
    const el = $('talk-panel');
    if (!el) return;
    if (!talk.open) { el.classList.add('hidden'); showTalkModel(null); return; }
    el.classList.remove('hidden');
    const $eb = $('talk-eyebrow');
    const $nm = $('talk-name');
    const $tx = $('talk-text');
    const $ac = $('talk-actions');
    const $st = $('talk-status');
    if (talk.mode === 'caravan') {
      const c = caravans.find((x) => x.id === talk.caravanId);
      if (!c || !c.alive) { talk.open = false; el.classList.add('hidden'); showTalkModel(null); return; }
      showTalkModel(null);
      const F = c.factionDef;
      const dest = c.destId ? byId.get(c.destId) : null;
      const R = CARAVAN_RULES;
      $eb.textContent = `${F.name} · merchant caravan`;
      $nm.textContent = c.name;
      $tx.textContent = `${c.name} rolls along the road with goods to sell and gold to buy more. You may trade, escort the caravan to ${dest ? dest.name : 'its next town'} for a fee, or rob it. Robbing a caravan costs ${R.robFavourLoss} favour with ${F.short}.`;
      let html = '<div class="town-row"><span class="town-row-label">Buy from caravan</span>';
      for (const g of TRADE_RULES.goods) {
        const it = ITEMS[g];
        if (!it) continue;
        const price = caravanSellPrice(g);
        const qty = c.goods[g] || 0;
        html += `<button class="act-btn" type="button" data-talk="buy" data-good="${g}"${army.gold < price || qty <= 0 ? ' disabled' : ''}>${it.name} <em>${price} gold · ${qty} left${itemQty(g) > 0 ? ` · you have ${itemQty(g)}` : ''}</em></button>`;
      }
      html += '</div>';
      html += '<div class="town-row"><span class="town-row-label">Sell to caravan</span>';
      let anySell = false;
      for (const g of TRADE_RULES.goods) {
        const have = itemQty(g);
        if (have <= 0) continue;
        anySell = true;
        const price = caravanBuyPrice(g);
        html += `<button class="act-btn" type="button" data-talk="sell" data-good="${g}"${c.gold < price ? ' disabled' : ''}>${ITEMS[g].name} ×${have} <em>${price} gold each · caravan gold ${c.gold}</em></button>`;
      }
      if (!anySell) html += '<span class="contract-text">You carry no trade goods to sell.</span>';
      html += '</div><div class="town-row">';
      if (c.escort) {
        html += `<button class="act-btn" type="button" disabled>Escorting to ${dest ? dest.name : 'town'} <em>${c.escortReward} gold on arrival</em></button>`;
      } else if (dest && !atWarWithGrey(c.faction)) {
        html += `<button class="act-btn" type="button" data-talk="escort">Escort to ${dest.name} <em>${c.escortReward} gold · stay close on arrival</em></button>`;
      }
      html += `<button class="act-btn war" type="button" data-talk="rob">Rob the caravan <em>${c.gold} gold and goods · -${R.robFavourLoss} favour with ${F.short}</em></button>`;
      html += '</div>';
      $ac.innerHTML = html;
      $st.textContent = talkMsg;
      return;
    }
    if (talk.mode === 'meet') {
      const ep = enemyParties.find((e) => e.id === talk.partyId);
      if (!ep || !ep.alive) { talk.open = false; el.classList.add('hidden'); showTalkModel(null); return; }
      if (ep.role === 'outlaw') {
        showTalkModel(ep.charId || partyCharId(ep));
        const plunder = Math.min(OUTLAW_RULES.plunderMax, Math.max(0, ep.plunder || 0));
        $eb.textContent = `Outlaw band · ${enemyTotal(ep)} men`;
        $nm.textContent = ep.name;
        $tx.textContent = `${ep.name} rides under no king's banner. They rob caravans and raid villages in every kingdom.` +
          (plunder > 0 ? ` They carry about ${plunder} gold in stolen plunder.` : '') +
          ' They are enemies of every kingdom, so you can draw steel without starting a war. Beat them for their loot and their bounty, or leave them be.';
        $ac.innerHTML = '<div class="town-row">' +
          `<button class="act-btn war" type="button" data-talk="attack">Attack <em>Battle · ${enemyTotal(ep)} men</em></button>` +
          '<button class="act-btn" type="button" data-talk="bye">Leave them be</button>' +
          '</div>';
        $st.textContent = talkMsg;
        return;
      }
      showTalkModel(ep.charId || partyCharId(ep));
      const F = ep.factionDef || fallbackFaction;
      const atWar = atWarWithGrey(ep.faction);
      const stance = atWar ? `You are at war with ${F.short}.`
        : dipStatus(ep.faction) === 'alliance' ? `${F.short} is an ally of the Grey.` : `You are at peace with ${F.short}.`;
      const crown = crownCharForParty(ep);
      $eb.textContent = `${crown ? crown.title : `${ep.role === 'lord' ? 'Lord' : 'Captain'} of ${F.name}`} · ${enemyTotal(ep)} men`;
      $nm.textContent = ep.name;
      const steel = atWar ? 'You can talk, or draw steel.'
        : dipStatus(ep.faction) === 'alliance' ? 'You can talk. Draw steel to break the alliance and start a war.'
          : 'You can talk, or draw steel to break the peace and start a war.';
      $tx.textContent = `${ep.name} reins in and looks you over. ${stance} ${steel}`;
      $ac.innerHTML = '<div class="town-row">' +
        `<button class="act-btn" type="button" data-talk="open">Talk with ${ep.captain || ep.name}</button>` +
        `<button class="act-btn war" type="button" data-talk="attack">Attack <em>Battle</em></button>` +
        '</div>';
      $st.textContent = talkMsg;
      return;
    }
    const C = letterChar(talk.charId);
    if (!C) { talk.open = false; el.classList.add('hidden'); showTalkModel(null); return; }
    showTalkModel(talk.charId);
    $eb.textContent = talk.context === 'feast' ? `At the feast · ${C.title}` : talk.context === 'map' ? `On the road · ${C.title}` : `At court · ${C.title}`;
    $nm.textContent = C.name;
    $tx.textContent = talk.text || talkIntroText(talk.charId);
    let html = '';
    if (C.role === 'lady' && C.court) {
      const cs = court[C.court];
      const K = COURTSHIP_RULES;
      const f = C.court;
      const d = dip[f];
      const greetDone = cs.greetDay === day;
      const compDone = cs.complimentDay === day;
      const storyDone = cs.storyDay === day;
      const giftDone = cs.giftDay === day;
      html += '<div class="town-row">' +
        `<button class="act-btn" type="button" data-talk="greet"${greetDone ? ' disabled' : ''}>Greet her warmly <em>+${K.greetGain} courtship${greetDone ? ' · done today' : ''}</em></button>` +
        `<button class="act-btn" type="button" data-talk="compliment"${compDone ? ' disabled' : ''}>Pay her a compliment <em>+${K.complimentGain} courtship${compDone ? ' · done today' : ''}</em></button>` +
        `<button class="act-btn" type="button" data-talk="story"${storyDone ? ' disabled' : ''}>Tell her of your court <em>+${K.storyGain} courtship${storyDone ? ' · done today' : ''}</em></button>` +
        '</div><div class="town-row">' +
        `<button class="act-btn" type="button" data-talk="gift"${army.gold < K.giftCost || giftDone ? ' disabled' : ''}>Give her a gift <em>${K.giftCost} gold · +${K.giftGain} courtship${giftDone ? ' · given today' : ''}</em></button>` +
        '<button class="act-btn" type="button" data-talk="home">Ask about her homeland</button>' +
        `<button class="act-btn" type="button" data-talk="ask"${army.gold < K.marryTribute || cs.value < K.marryNeed || (d && d.status === 'war') || cs.status === 'married' ? ' disabled' : ''}>Ask for her hand <em>${cs.status === 'married' ? 'already married' : `${K.marryTribute} gold${cs.value < K.marryNeed ? ` · needs courtship ${K.marryNeed}` : d && d.status === 'war' ? ' · make peace first' : ''}`}</em></button>` +
        '</div>';
    } else {
      const gi = talkGreetInfo(C);
      const d = C.faction === PLAYER_FACTION ? null : dip[C.faction];
      const note = gi.rival ? ` <em>+${gi.gain} favour${gi.done ? ' · done' : ''}</em>` : '';
      html += '<div class="town-row">' +
        `<button class="act-btn" type="button" data-talk="greet"${gi.done ? ' disabled' : ''}>Greet him warmly${note}</button>` +
        '<button class="act-btn" type="button" data-talk="news">Ask the news</button>' +
        (C.role === 'king' && d && d.status !== 'conquered'
          ? `<button class="act-btn" type="button" data-talk="court">Speak of ${d.status === 'war' ? 'peace' : d.status === 'peace' ? 'an alliance' : 'the alliance'}</button>` : '') +
        '</div>';
    }
    $ac.innerHTML = html;
    $st.textContent = talkMsg;
  }
  // Run a talk-panel button: 'open', 'attack', 'bye', a caravan choice, or a talk choice.
  function doTalk(action, data = {}) {
    if (!talk.open) return false;
    if (talk.mode === 'caravan') {
      if (action === 'bye') return closeTalk();
      return caravanAction(action, data && data.good);
    }
    if (action === 'open') {
      const ep = enemyParties.find((e) => e.id === talk.partyId);
      if (!ep) return false;
      const cid = partyCharId(ep);
      if (!cid) { talkSay('He has no mind for talk.'); return false; }
      return openTalk(cid, 'map', { partyId: ep.id });
    }
    if (action === 'attack') {
      const ep = enemyParties.find((e) => e.id === talk.partyId);
      if (!ep || !ep.alive) return false;
      if (!atWarWithGrey(ep.faction)) {
        // Strike a party of a kingdom at peace or allied with the Grey: that kingdom
        // declares war at once, then the battle starts.
        const F = FACTIONS[ep.faction] || fallbackFaction;
        const wasAlliance = dipStatus(ep.faction) === 'alliance';
        if (!doDeclareWar(ep.faction)) return false;
        const msg = wasAlliance
          ? `You broke the alliance with ${F.short} by attacking ${ep.name}! ${F.leader} declares war on the Grey.`
          : `You attacked ${ep.name} of ${F.short}! ${F.leader} declares war on the Grey.`;
        diplomacySay(msg);
        showToast(msg);
        pendingReport = msg;
        lastReport = pendingReport;
        save();
      }
      talk.open = false;
      const el = $('talk-panel');
      if (el) el.classList.add('hidden');
      showTalkModel(null);
      updateHud();
      return chaseParty(ep);
    }
    if (action === 'bye') return closeTalk();
    const C = letterChar(talk.charId);
    if (!C) return false;
    if (C.role === 'lady' && C.court) {
      const f = C.court;
      const cs = court[f];
      const K = COURTSHIP_RULES;
      const L = LADY_TALK[f] || {};
      const name = C.name;
      if (action === 'greet' || action === 'compliment' || action === 'story') {
        const field = action === 'greet' ? 'greetDay' : action === 'compliment' ? 'complimentDay' : 'storyDay';
        const gain = action === 'greet' ? K.greetGain : action === 'compliment' ? K.complimentGain : K.storyGain;
        if (cs[field] === day) { talkSay('You have already won all you can from that today. Speak of something else, or come again tomorrow.'); return false; }
        cs[field] = day;
        cs.value = Math.min(100, cs.value + gain);
        const first = cs.status === 'none';
        if (cs.status === 'none') cs.status = 'courting';
        let willWrite = false;
        if (cs.status !== 'married' && cs.letterDay !== day) {
          willWrite = queueLadyLetter(f);
          if (willWrite) cs.letterDay = day;
        }
        talk.text = L[action] || '';
        sfxc('good');
        talkSay(`Courtship with ${name} is now ${cs.value}/100 (+${gain}).${first ? ' She has agreed to let you court her.' : ''}${willWrite ? ' She will send a letter by courier.' : ''}`);
        save();
        refreshPanels();
        return true;
      }
      if (action === 'gift') {
        if (doCourtGift(f)) talk.text = L.gift || '';
        else if (!talkMsg) talkSay('You cannot give a gift now.');
        renderTalkPanel();
        return true;
      }
      if (action === 'home') {
        talk.text = L.home || 'She tells you of her homeland.';
        talkMsg = '';
        renderTalkPanel();
        return true;
      }
      if (action === 'ask') {
        if (doProposeMarriage(f)) { talk.text = `‘Yes,’ ${name} says. ‘I will come with you to Grey City.’`; }
        renderTalkPanel();
        return true;
      }
      return false;
    }
    if (action === 'greet') {
      const gi = talkGreetInfo(C);
      if (gi.done) { talkSay(`You have already won favour with ${C.name} today.`); return false; }
      if (C.faction === PLAYER_FACTION) {
        talk.text = talk.context === 'feast' ? '‘A fine day in the pit, my king. The men will talk of these games for a year.’' : '‘My king.’';
        talkMsg = '';
        renderTalkPanel();
        return true;
      }
      const d = dip[C.faction];
      const F = FACTIONS[C.faction];
      if (talk.context === 'feast' && feast) feast.greeted[talk.charId] = true;
      else talkGreetDays[talk.charId] = day;
      if (d.status === 'conquered') {
        talk.text = talk.context === 'feast' && feast && feast.coronation
          ? '‘You beat us fair and square, King Owen. I came to Grey City to kneel and to pay my respects. My crown is yours.’'
          : '‘The Grey took my lands, and I am your guest. What would you ask of me?’';
        talkMsg = '';
        sfxc('good');
        renderTalkPanel();
        return true;
      }
      const note = bumpRelation(C.faction, gi.gain);
      const line = C.role === 'king'
        ? (d.status === 'war' ? '‘Words are cheap, Owen Grayson. Show me deeds.’' : d.status === 'alliance' ? `‘The Grey and ${F.short} stand together. Let us drink to it.’` : '‘You are welcome at my table, King Owen. May the peace last.’')
        : (d.status === 'war' ? '‘We can speak, but my sword stays loose in its scabbard.’' : '‘Well met, King Owen. The road is long from Grey City.’');
      talk.text = line;
      sfxc('good');
      talkSay(`Favour with ${F.short} is now ${d.relation} (+${gi.gain}).${note}`);
      save();
      refreshPanels();
      return true;
    }
    if (action === 'news') { talk.text = talkNewsText(C); talkMsg = ''; renderTalkPanel(); return true; }
    if (action === 'court') { talk.text = talkCourtText(C); talkMsg = ''; renderTalkPanel(); return true; }
    return false;
  }
  function doProposeMarriage(faction) {
    const C = COURTS[faction];
    const cs = court[faction];
    const F = FACTIONS[faction];
    const K = COURTSHIP_RULES;
    const say = (m) => { if (talk.open) talkMsg = m; else diplomacySay(m); };
    if (!C || !cs || !F || dip[faction].status === 'conquered') return false;
    if (cs.status === 'married') { say(`You are already married to ${C.lady}.`); return false; }
    if (cs.value < K.marryNeed) { say(`${C.lady} will not hear a proposal yet. Raise your courtship to ${K.marryNeed}; it is ${cs.value} now.`); return false; }
    if (dip[faction].status === 'war') { say(`Make peace with ${F.short} before you ask for ${C.lady}'s hand.`); return false; }
    if (army.gold < K.marryTribute) { say(`The dowry is ${K.marryTribute} gold. You have ${army.gold}.`); return false; }
    army.gold -= K.marryTribute;
    cs.status = 'married';
    const note = bumpRelation(faction, K.marryRelation);
    const msg = `You married ${C.lady} of ${F.short}! She now lives with you in Grey City. The dowry of ${K.marryTribute} gold is paid. Favour with ${F.short} is now ${dip[faction].relation}; peace needs favour ${peaceNeedFor(faction)} and an alliance needs favour ${allianceNeedFor(faction)}.${note}`;
    sfxc('good');
    say(msg);
    showToast(msg);
    pendingReport = msg;
    lastReport = pendingReport;
    save();
    refreshPanels();
    updateLabelStates();
    return true;
  }

  // ---------------------------------------------------------- Courier and letters
  // The courier carries letters between the player and every named lord, lady, king,
  // captain and castle captain. A letter rides for a day and a reply takes a day to come
  // back. A rival king writes to ask for peace talks or an alliance when he is ready.
  const PLAYER_SIGN = 'Owen Grayson, King of the Grey';
  // A named character. A lord crowned king in a rival realm takes the king's name, title
  // and role, so letters, talk, courts and feasts treat him as the ruler.
  function letterChar(id) {
    const base = LETTER_CHARACTERS[id] || null;
    if (!base) return null;
    for (const f of DIP_FACTIONS) {
      const cr = crowns[f];
      if (cr && cr.charId === id) return { ...base, name: cr.name, title: cr.title, role: 'king' };
    }
    return base;
  }
  function charReachable(C, id = null) {
    if (!C) return false;
    if (C.faction === PLAYER_FACTION) return true;
    const d = dip[C.faction];
    if (!d || d.status === 'conquered') return false;
    const cid = id || (C.role === 'king' ? baseKingId(C.faction) : null);
    if (cid && deposedKing(cid)) return false;
    return true;
  }
  function unreadLetters() {
    return letters.items.filter((l) => l.to === 'player' && l.delivered && !l.read).length;
  }
  function lettersFromPlayerToday(charId) {
    return letters.items.some((l) => l.from === 'player' && l.kind === 'outgoing' && l.to === charId && l.sentDay === day);
  }
  function ladyCharFor(faction) {
    for (const id of Object.keys(LETTER_CHARACTERS)) {
      const C = LETTER_CHARACTERS[id];
      if (C.role === 'lady' && C.court === faction) return id;
    }
    return null;
  }
  function kingIdFor(faction) {
    const cr = crowns[faction];
    return cr ? cr.charId : null;
  }
  function escHtml(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }
  function newLetter(seed) {
    letters.seq += 1;
    return {
      id: letters.seq,
      from: 'player',
      to: 'player',
      sentDay: day,
      arriveDay: day,
      kind: 'note',
      topic: '',
      subject: '',
      body: '',
      faction: null,
      offer: null,
      expiresDay: 0,
      arrived: true,
      delivered: true,
      read: true,
      done: false,
      result: '',
      ...seed,
    };
  }
  function addLetter(seed) {
    const l = newLetter(seed);
    letters.items.push(l);
    trimLetters();
    return l;
  }
  // Keep the courier bag from growing forever: drop old letters that need no answer.
  function trimLetters() {
    while (letters.items.length > LETTER_RULES.maxLetters) {
      let idx = letters.items.findIndex((l) => l.done || (!l.offer && l.from === 'player' && l.arrived) || (!l.offer && l.to === 'player' && l.delivered));
      if (idx < 0) idx = 0;
      letters.items.splice(idx, 1);
    }
  }

  // What the player can write about, for each character.
  function topicsFor(charId) {
    const C = letterChar(charId);
    if (!C || !charReachable(C, charId)) return [];
    const d = dip[C.faction];
    const rival = C.faction !== PLAYER_FACTION;
    const R = LETTER_RULES;
    const topics = [];
    if (C.role === 'lady') {
      const cs = C.court ? court[C.court] : null;
      if (cs && cs.status === 'married') {
        topics.push({ id: 'courtesy', label: 'Write to your wife', desc: 'A warm letter to your wife.' });
      } else {
        topics.push({ id: 'courtesy', label: 'Send a courting letter', desc: `A gentle letter to ${C.name}. Adds +${R.greetingCourt} courtship once a day.` });
      }
    } else {
      const favourNote = rival ? ` Adds +${R.greetingFavour} favour with ${(FACTIONS[C.faction] || fallbackFaction).short} once a day.` : '';
      topics.push({ id: 'courtesy', label: 'Send greetings', desc: `A courteous letter.${favourNote}` });
    }
    if (C.role === 'king' && rival && d) {
      if (d.status === 'war') {
        const need = peaceNeedFor(C.faction);
        topics.push({ id: 'request-peace', label: 'Ask to meet for peace talks', desc: `Ask ${C.name} for peace talks. He agrees if favour is ${need} or more; it is ${d.relation} now.` });
      } else if (d.status === 'peace') {
        const need = allianceNeedFor(C.faction);
        topics.push({ id: 'request-alliance', label: 'Ask for an alliance', desc: `Ask ${C.name} for an alliance. He agrees if favour is ${need} or more; it is ${d.relation} now.` });
      }
    }
    if (C.role === 'lord' || C.role === 'captain' || C.role === 'keep') {
      topics.push({ id: 'news', label: 'Ask for news', desc: C.role === 'keep' ? 'Ask about the castle walls and the men who hold them.' : 'Ask about his host, his orders and where he rides.' });
    }
    return topics;
  }

  // What the player's own letter says.
  function outgoingBody(charId, topic) {
    const C = letterChar(charId);
    const F = FACTIONS[C.faction] || fallbackFaction;
    const d = dip[C.faction];
    const head = `To ${C.name}, ${C.title}.\n\n`;
    const sign = `\n\n${PLAYER_SIGN}`;
    if (C.role === 'lady') {
      const cs = C.court ? court[C.court] : null;
      if (cs && cs.status === 'married') {
        return `${head}My dear wife.\n\nYou are in my thoughts each day. I hope this letter finds you well, and that the quiet of the court treats you kindly. I will come to you as soon as I can.${sign}`;
      }
      const lines = [
        'I hope this letter finds you well. Since my last visit I have thought often of your voice and your kindness. The road here is long, but the memory of you makes it shorter.',
        'The days are busy and the roads are long, yet my thoughts keep turning to you. I send this letter so that you know you are not forgotten.',
        'I write to wish you good health and good cheer. The court at Grey City is quieter without you, and I count the days until I can visit again.',
      ];
      return `${head}${lines[letters.seq % lines.length]}${sign}`;
    }
    if (topic === 'courtesy') {
      if (C.faction !== PLAYER_FACTION && d && d.status === 'war') {
        return `${head}Greetings from Grey City, though our kingdoms are at war. I hope this letter finds you well, and that when the fighting ends there will be words to speak between us.${sign}`;
      }
      if (C.faction !== PLAYER_FACTION && d && d.status === 'peace') {
        return `${head}Greetings from Grey City. Since our kingdoms made peace I have thought often of your court. I hope this letter finds you well, and that our peoples profit from quiet days.${sign}`;
      }
      if (C.faction !== PLAYER_FACTION && d && d.status === 'alliance') {
        return `${head}Greetings to our allies in ${F.short}. I write to thank you for your friendship and to wish you victory over our common foes.${sign}`;
      }
      return `${head}Greetings from Grey City. I write to ask how you fare and to thank you for your service to the Grey.${sign}`;
    }
    if (topic === 'news') {
      if (C.role === 'keep') return `${head}I would hear how the castle stands. Send word of your walls and your men.${sign}`;
      return `${head}I would hear how you fare. Send word of your host and of where you ride.${sign}`;
    }
    if (topic === 'request-peace') {
      return `${head}This war has cost both our realms dear. I ask you to meet me for peace talks, so that our peoples can lay down their arms and go back to their fields. Name the place and I will come.${sign}`;
    }
    if (topic === 'request-alliance') {
      return `${head}Our kingdoms are at peace, and I would make that peace a friendship. I ask you to consider an alliance, so that our hosts may stand together against our foes.${sign}`;
    }
    return `${head}Greetings.${sign}`;
  }

  function courtesyReply(C) {
    const F = FACTIONS[C.faction] || fallbackFaction;
    const d = dip[C.faction];
    const subject = `A letter from ${C.name}`;
    const head = `Owen Grayson,\n\n`;
    const fallen = C.faction !== PLAYER_FACTION && d && d.status === 'conquered';
    if (fallen) {
      return { subject, body: `${head}Our capital has fallen and our banners are down. I serve the Grey now, as my people do. There is little more for me to say, but I thank you for your words.\n\n${C.name}` };
    }
    if (C.role === 'king') {
      if (d && d.status === 'war') {
        return { subject, body: `${head}Your letter reached ${F.short} while our hosts stand in the field against each other. I do not take your words for weakness, and I will not forget them. My court watches your banners. Favour with ${F.short} is ${d.relation} now.\n\n${C.name}, ${C.title}` };
      }
      if (d && d.status === 'alliance') {
        return { subject, body: `${head}Your letter warms the court of ${F.short}. Our hosts stand together, and our friendship grows. I am glad to call you friend. Favour with ${F.short} is ${d.relation} now.\n\n${C.name}, ${C.title}` };
      }
      return { subject, body: `${head}Your letter found me in good health. Peace between our realms has been good for my people. Favour with ${F.short} is ${d.relation} now, and I hope it keeps growing.\n\n${C.name}, ${C.title}` };
    }
    if (C.role === 'lady') {
      const cs = C.court ? court[C.court] : null;
      if (cs && cs.status === 'married') {
        return { subject, body: `My dear husband,\n\nYour letter was a light on a grey morning. I keep your words folded with your first token, and I pray for your safe return each night. Write again when the road allows.\n\nYour loving wife,\n${C.name}` };
      }
      const lines = [
        'Your letter arrived with the morning light, and I read it three times. You write more kindly than a soldier ought to, and I confess I do not mind it. I look forward to your next visit.',
        'I was glad to see your seal. Your words are bold, but they are also gentle, and they stayed with me through the day. Come and see me when you can.',
        'Your letter made me smile, and the ladies of the court asked why. I told them nothing, but I kept your letter close to me.',
      ];
      return { subject, body: `${lines[cs ? cs.value % lines.length : 0]}\n\n${C.name}` };
    }
    if (C.role === 'lord') {
      const ap = allyParties.find((a) => a.name === C.name);
      if (ap && !ap.alive) {
        const left = Math.max(0, ap.respawnDay - day);
        return { subject, body: `My king,\n\nYour letter found me in camp, raising a new host for the Grey. I will ride again in ${left} ${left === 1 ? 'day' : 'days'}, and then the enemy will answer for what they did to my men.\n\nYours in service,\n${C.name}` };
      }
      const men = ap ? enemyTotal(ap) : 0;
      return { subject, body: `My king,\n\nYour letter found me on the road. My host numbers ${men} men, and we do not rest while the Grey has enemies. I thank you for your words and your trust.\n\nYours in service,\n${C.name}` };
    }
    if (C.role === 'keep') {
      const p = C.capitalId ? byId.get(C.capitalId) : null;
      const men = p ? garrisonTotal(p) : 0;
      return { subject, body: `Owen Grayson,\n\nThe walls of ${p ? p.name : 'our castle'} stand strong. I have ${men} ${men === 1 ? 'man' : 'men'} on the walls and enough arrows to make any foe think twice. Your letter is welcome here.\n\n${C.name}, ${C.title}` };
    }
    const w = enemyParties.find((e) => e.captain === C.name || e.name === C.name);
    const men = w ? enemyTotal(w) : 0;
    if (d && d.status === 'war') {
      return { subject, body: `${head}So the Grey king can write. My men number ${men} and they are hungry for glory. Stay behind your walls, or come out and meet us on the field.\n\n${C.name}` };
    }
    if (d && d.status === 'alliance') {
      return { subject, body: `${head}I did not think I would ever take orders from a Grey king, yet here I am. My ${men} men ride where the alliance sends us. Do not make me regret it.\n\n${C.name}` };
    }
    return { subject, body: `${head}Your letter found me at peace, which suits my men well enough. We keep to our own lands, and we will keep our blades sharp all the same.\n\n${C.name}` };
  }

  function newsReply(C) {
    const subject = `News from ${C.name}`;
    const d = dip[C.faction];
    const fallen = C.faction !== PLAYER_FACTION && d && d.status === 'conquered';
    if (fallen) {
      return { subject, body: `Owen Grayson,\n\nOur capital has fallen and our banners are down. I serve the Grey now, as my people do. There is little news worth a seal.\n\n${C.name}` };
    }
    if (C.role === 'lord' || C.role === 'captain') {
      const isGrey = C.faction === PLAYER_FACTION;
      const w = (isGrey ? allyParties : enemyParties).find((e) => e.captain === C.name || e.name === C.name);
      if (!w) return { subject, body: `Owen Grayson,\n\nNo news worth a seal today. The roads are quiet and my men are restless.\n\n${C.name}` };
      const total = enemyTotal(w);
      if (!w.alive) {
        const left = Math.max(0, w.respawnDay - day);
        return {
          subject,
          body: isGrey
            ? `My king,\n\nMy host was broken and I am raising a new one. We ride out again in ${left} ${left === 1 ? 'day' : 'days'}. Until then the watch fires of the Grey will burn without me.\n\n${C.name}`
            : `Owen Grayson,\n\nMy host is broken, but I will raise another in ${left} ${left === 1 ? 'day' : 'days'}. Enjoy your quiet while it lasts.\n\n${C.name}`,
        };
      }
      let doing = isGrey ? 'We hunt the enemies of the Grey and raid their villages.' : 'We keep to our own lands for now.';
      const atWar = isGrey || (d && d.status === 'war');
      if (atWar) {
        if (w.state === 'aid') {
          const t = w.aidId ? byId.get(w.aidId) : null;
          doing = isGrey ? (t ? `We ride to help your siege at ${t.name}.` : 'We ride to help a siege.') : (t ? `We ride to defend ${t.name}.` : 'We ride to defend a castle.');
        } else if (w.state === 'siege') {
          const t = w.targetId ? byId.get(w.targetId) : null;
          doing = t ? `We are camped before ${t.name} and will storm it in ${w.siegeDaysLeft} ${w.siegeDaysLeft === 1 ? 'day' : 'days'}.` : 'We are camped before an enemy town.';
        } else if (w.state === 'hunt' || w.state === 'flee' || w.state === 'engage') {
          doing = isGrey ? 'We are close on the heels of an enemy war party.' : 'We are hunting a warband.';
        } else if (w.order) {
          const t = byId.get(w.order.placeId);
          doing = t ? `We ride to raid ${t.name}.` : 'We ride to raid.';
        }
      }
      if (isGrey) {
        const fiefs = fiefsOf(w.id);
        return { subject, body: `My king,\n\nMy host numbers ${total} men. ${doing}${fiefs.length ? ` I hold ${fiefs.map((f) => f.name).join(', ')} for the Grey.` : ''} Give the word and we ride.\n\nYours in service,\n${C.name}` };
      }
      return { subject, body: `Owen Grayson,\n\nMy host numbers ${total} men. ${doing} I do not write my orders to the enemy of my king, but you may guess them.\n\n${C.name}` };
    }
    // Captain of a castle.
    const p = C.capitalId ? byId.get(C.capitalId) : null;
    const men = p ? garrisonTotal(p) : 0;
    let hold = 'I hold the castle as best I can.';
    if (p) {
      const ownerF = FACTIONS[p.owner] || fallbackFaction;
      hold = p.owner === C.faction ? `We answer to ${ownerF.short}, and the castle is ours.` : `The castle of ${p.name} has changed hands. I hold it now for ${ownerF.short}.`;
    }
    return { subject, body: `Owen Grayson,\n\nI have ${men} ${men === 1 ? 'man' : 'men'} on the walls of ${p ? p.name : 'the castle'}. ${hold}\n\n${C.name}, ${C.title}` };
  }

  // A letter from the player reaches its reader. Apply its effect and build the reply.
  function resolveOutgoingLetter(l, C) {
    const R = LETTER_RULES;
    const F = FACTIONS[C.faction] || fallbackFaction;
    const d = dip[C.faction];
    const rival = C.faction !== PLAYER_FACTION;
    const reply = {
      from: l.to,
      to: 'player',
      sentDay: day,
      arriveDay: day + R.replyDays,
      faction: C.faction,
      delivered: false,
      read: false,
      done: false,
      offer: null,
    };
    if (l.topic === 'courtesy') {
      if (C.role === 'lady' && C.court) {
        const cs = court[C.court];
        if (cs && cs.status !== 'married' && (!d || d.status !== 'conquered') && cs.letterDay !== day) {
          cs.letterDay = day;
          cs.value = Math.min(100, cs.value + R.greetingCourt);
          if (cs.status === 'none') cs.status = 'courting';
        }
      } else if (rival && d && d.status !== 'conquered' && d.letterDay !== day) {
        d.letterDay = day;
        bumpRelation(C.faction, R.greetingFavour);
      }
      const r = courtesyReply(C);
      return { ...reply, kind: 'courtesy-reply', subject: r.subject, body: r.body };
    }
    if (l.topic === 'news') {
      const r = newsReply(C);
      return { ...reply, kind: 'news-reply', subject: r.subject, body: r.body };
    }
    if (l.topic === 'request-peace') {
      if (!d || d.status !== 'war') {
        return { ...reply, kind: 'note', subject: `Re: peace talks with ${F.short}`, body: `${C.name} reads your letter and sends word that ${F.short} is not at war with the Grey, so there is nothing to settle.` };
      }
      const need = peaceNeedFor(C.faction);
      if (d.relation < need) {
        return { ...reply, kind: 'note', subject: `Re: peace talks with ${F.short}`, body: `Owen Grayson,\n\nYour letter reached me, but I will not sit at a table with you while our realms are at war and my people still bleed. Raise your favour with ${F.short} to ${need} (it is ${d.relation} now) and write again.\n\n${C.name}, ${C.title}` };
      }
      // If his own letter about peace talks is already on its way or waiting, do not send a second offer.
      const openOffer = letters.items.find((x) => x.id !== l.id && x.from === l.to && x.offer === 'peace' && !x.done && (!x.delivered || day <= (x.expiresDay || 0)));
      if (openOffer) {
        return { ...reply, kind: 'note', subject: `Re: peace talks with ${F.short}`, body: `Owen Grayson,\n\nI have already sent you word of peace talks. My offer stands until day ${openOffer.expiresDay}. I will meet you at the border.\n\n${C.name}, ${C.title}` };
      }
      return {
        ...reply,
        kind: 'peace-reply',
        subject: `Peace talks with ${F.short}`,
        offer: 'peace',
        expiresDay: day + R.replyDays + R.offerDays,
        body: `${C.name} reads your letter and calls his council. Word comes back that he will meet you at the border for peace talks. Bring the tribute of ${DIPLOMACY_RULES.peaceTribute} gold and the war can end.`,
      };
    }
    if (l.topic === 'request-alliance') {
      if (!d || d.status === 'alliance') {
        return { ...reply, kind: 'note', subject: `Re: an alliance with ${F.short}`, body: `${C.name} sends word that ${F.short} is already your ally. There is nothing more to swear.` };
      }
      if (d.status !== 'peace') {
        return { ...reply, kind: 'note', subject: `Re: an alliance with ${F.short}`, body: `${C.name} sends word that he will not swear an alliance while ${F.short} is at war with the Grey. Make peace first, then write again.` };
      }
      const need = allianceNeedFor(C.faction);
      if (d.relation < need) {
        return { ...reply, kind: 'note', subject: `Re: an alliance with ${F.short}`, body: `Owen Grayson,\n\nYour letter reached me, but I will not bind my crown to the Grey yet. Raise your favour with ${F.short} to ${need} (it is ${d.relation} now) and write again.\n\n${C.name}, ${C.title}` };
      }
      const openOffer = letters.items.find((x) => x.id !== l.id && x.from === l.to && x.offer === 'alliance' && !x.done && (!x.delivered || day <= (x.expiresDay || 0)));
      if (openOffer) {
        return { ...reply, kind: 'note', subject: `Re: an alliance with ${F.short}`, body: `Owen Grayson,\n\nI have already sent you word of an alliance. My offer stands until day ${openOffer.expiresDay}. Swear it at the border and our hosts will stand together.\n\n${C.name}, ${C.title}` };
      }
      return {
        ...reply,
        kind: 'alliance-reply',
        subject: `An alliance with ${F.short}`,
        offer: 'alliance',
        expiresDay: day + R.replyDays + R.offerDays,
        body: `${C.name} reads your letter and is pleased. He will swear an alliance with the Grey. Bring the tribute of ${DIPLOMACY_RULES.allianceTribute} gold and our hosts will stand together.`,
      };
    }
    if (l.topic === 'fief') {
      // The lord has read your grant. He answers from the road, and his reply rides back.
      const p = l.placeId ? byId.get(l.placeId) : null;
      const ap = allyParties.find((a) => a.id === l.to) || null;
      const name = ap ? ap.name : C.name;
      const loyal = ap ? loyaltyOf(ap.id) : 0;
      const men = ap ? enemyTotal(ap) : 0;
      const subject = p ? `Your grant of ${p.name}` : 'Your grant';
      let body;
      if (p && p.lord === l.to && p.owner === PLAYER_FACTION) {
        const fiefs = ap ? fiefsOf(ap.id) : [];
        const more = fiefs.length > 1 ? ` With it I now hold ${fiefs.map((f) => f.name).join(', ')} for the Grey.` : '';
        body = `My king,\n\nYour letter reached me on the road. I have taken ${p.name} into my keeping: its rents and its watch are mine now, and I will answer for them.${more} My host numbers ${men} men and my loyalty is ${loyal} in 100.\n\nYours in service,\n${name}`;
      } else if (p && p.owner === PLAYER_FACTION) {
        body = `My king,\n\nYour letter reached me on the road. ${p.name} has passed back into your own hands, so there is no land for me to take into my keeping. I will ride with my host until you call on me again.\n\nYours in service,\n${name}`;
      } else if (p) {
        body = `My king,\n\nYour letter reached me on the road. ${p.name} has passed out of the Grey's hands, so there is no land for me to hold. I will ride with my host until you win it back.\n\nYours in service,\n${name}`;
      } else {
        body = `My king,\n\nYour letter reached me. I will hold the land well and answer for its rents and its watch. My loyalty is ${loyal} in 100, and my host numbers ${men} men.\n\nYours in service,\n${name}`;
      }
      return { ...reply, kind: 'fief-reply', subject, body };
    }
    return null;
  }

  function rulerTitle(faction) {
    const cr = crowns[faction];
    if (cr && cr.title) return cr.title;
    const K = letterChar(kingIdFor(faction));
    return K ? K.title : `Ruler of ${(FACTIONS[faction] || fallbackFaction).short}`;
  }
  function peaceOfferBody(faction) {
    const F = FACTIONS[faction];
    const D = DIPLOMACY_RULES;
    return `Owen Grayson,\n\nToo many good men of ${F.short} and the Grey sleep in the mud. I will meet you to speak of peace. Bring the tribute of ${D.peaceTribute} gold to seal the accord, and the war can end.\n\n${F.leader}, ${rulerTitle(faction)}`;
  }
  function allianceOfferBody(faction) {
    const F = FACTIONS[faction];
    const D = DIPLOMACY_RULES;
    return `Owen Grayson,\n\nOur realms are at peace, and I would bind them closer. Swear an alliance with the Grey and our hosts will stand together. I ask a tribute of ${D.allianceTribute} gold for the accord.\n\n${F.leader}, ${rulerTitle(faction)}`;
  }

  // After a visit, the lady writes to you. Her letter arrives the next day.
  function queueLadyLetter(faction) {
    const C = COURTS[faction];
    const cs = court[faction];
    const id = ladyCharFor(faction);
    const d = dip[faction];
    if (!C || !cs || !id || cs.status === 'married' || (d && d.status === 'conquered')) return false;
    const lines = [
      `My lord,\n\nI can still hear the horses in the yard from your visit. Your company made the day brighter than it has been in a long while. I hope you will come again soon.\n\n${C.lady}`,
      `My lord,\n\nThe halls feel quiet since you rode away. I have told no one how often I think of your visit, but I will tell you. Ride safe, and come back to me.\n\n${C.lady}`,
      `My lord,\n\nI write before the candle burns low. Your visit stays with me, and the token you gave me is kept where I can see it. Do not stay away too long.\n\n${C.lady}`,
    ];
    addLetter({
      from: id,
      to: 'player',
      sentDay: day,
      arriveDay: day + LETTER_RULES.travelDays,
      kind: 'lady-letter',
      subject: `A letter from ${C.lady}`,
      body: lines[Math.floor(cs.value / 10) % lines.length],
      faction,
      delivered: false,
      read: false,
    });
    return true;
  }

  // A rival king writes to ask for peace talks or an alliance when he is ready. He waits a
  // few days before writing again, and only one offer of each kind stays open at a time.
  function queueRivalLetters() {
    const R = LETTER_RULES;
    for (const f of DIP_FACTIONS) {
      const d = dip[f];
      const F = FACTIONS[f];
      if (!d || !F || d.status === 'conquered') continue;
      const offer = d.status === 'war' ? 'peace' : d.status === 'peace' ? 'alliance' : null;
      if (!offer) continue;
      const need = offer === 'peace' ? peaceNeedFor(f) : allianceNeedFor(f);
      if (d.relation < need) continue;
      if (d.offerDay > 0 && day < d.offerDay + R.offerEvery) continue;
      const from = kingIdFor(f);
      if (!from) continue;
      const open = letters.items.some((l) => l.from === from && l.offer === offer && !l.done && (!l.delivered || day <= (l.expiresDay || 0)));
      if (open) continue;
      d.offerDay = day;
      const arrive = day + R.travelDays;
      addLetter({
        from,
        to: 'player',
        sentDay: day,
        arriveDay: arrive,
        kind: offer === 'peace' ? 'peace-offer' : 'alliance-offer',
        subject: offer === 'peace' ? `Peace talks with ${F.short}` : `An alliance with ${F.short}`,
        body: offer === 'peace' ? peaceOfferBody(f) : allianceOfferBody(f),
        faction: f,
        offer,
        expiresDay: arrive + R.offerDays,
        delivered: false,
        read: false,
      });
    }
  }

  // Each new day: your letters reach their reader and bring replies, new letters arrive at
  // your door, and rival kings write when they are ready to talk. Returns lines for the day.
  function processCourierDay() {
    for (const l of [...letters.items]) {
      if (l.from === 'player' && l.kind === 'outgoing' && !l.arrived && l.arriveDay <= day) {
        l.arrived = true;
        const C = letterChar(l.to);
        if (!C) continue;
        const reply = resolveOutgoingLetter(l, C);
        if (reply) addLetter(reply);
      }
    }
    const arrived = [];
    for (const l of letters.items) {
      if (l.to === 'player' && !l.delivered && l.arriveDay <= day) {
        l.delivered = true;
        l.read = false;
        arrived.push(l);
      }
    }
    queueRivalLetters();
    return arrived.map((l) => {
      const C = letterChar(l.from);
      const who = C ? C.name : 'a stranger';
      return l.offer ? `A courier brings an offer from ${who}.` : `A courier brings a letter from ${who}.`;
    });
  }

  // Can an offer of peace talks or an alliance be accepted now?
  function offerState(l) {
    const D = DIPLOMACY_RULES;
    const F = FACTIONS[l.faction];
    const d = dip[l.faction];
    const out = { ok: false, why: '', cost: 0 };
    if (!F || !d) { out.why = 'This matter is closed.'; return out; }
    const peace = l.offer === 'peace';
    out.cost = peace ? D.peaceTribute : D.allianceTribute;
    if (l.done) return out;
    if (d.status === 'conquered') { out.why = `${F.short} has fallen. This matter is closed.`; return out; }
    if (day > (l.expiresDay || 0)) { out.why = 'This offer has lapsed.'; return out; }
    if (peace) {
      if (d.status !== 'war') { out.why = `You are no longer at war with ${F.short}.`; return out; }
    } else {
      if (d.status === 'alliance') { out.why = `You are already allied with ${F.short}.`; return out; }
      if (d.status !== 'peace') { out.why = `You are not at peace with ${F.short}.`; return out; }
    }
    const need = peace ? peaceNeedFor(l.faction) : allianceNeedFor(l.faction);
    if (d.relation < need) { out.why = `${F.short} will not agree yet: favour needs to be ${need} (it is ${d.relation} now).`; return out; }
    if (army.gold < out.cost) { out.why = `You need ${out.cost} gold for the tribute. You have ${army.gold}.`; return out; }
    out.ok = true;
    return out;
  }

  function letterParagraphs(text) {
    return String(text).split('\n').map((p) => `<p class="letter-p">${escHtml(p)}</p>`).join('');
  }

  function renderCourierPanel() {
    if (!$courierActions) return;
    const R = LETTER_RULES;
    const unread = unreadLetters();
    let html = '<div class="town-row letter-tabs">' +
      `<button class="act-btn${lettersTab === 'inbox' ? ' sel' : ''}" type="button" data-letter="tab" data-tab="inbox">Inbox${unread ? ` (${unread})` : ''}</button>` +
      `<button class="act-btn${lettersTab === 'write' ? ' sel' : ''}" type="button" data-letter="tab" data-tab="write">Write a letter</button>` +
      `<button class="act-btn${lettersTab === 'sent' ? ' sel' : ''}" type="button" data-letter="tab" data-tab="sent">Sent</button>` +
      '</div>';
    if (lettersTab === 'inbox') {
      const incoming = letters.items.filter((l) => l.to === 'player' && l.delivered).sort((a, b) => b.id - a.id);
      if (!incoming.length) {
        html += '<div class="town-note">No letters yet. Write to a lord, a lady, a captain or a rival king, and a reply will come by courier.</div>';
      }
      for (const l of incoming) {
        const C = letterChar(l.from);
        const fromName = C ? C.name : 'Unknown';
        html += '<div class="dip-card letter-card">';
        html += `<div class="letter-head"><span class="dip-name">${escHtml(l.subject || 'A letter')}</span>` +
          (l.offer && !l.done ? '<span class="dip-badge alliance">Offer</span>' : l.done ? '<span class="dip-badge">Answered</span>' : '') + '</div>';
        html += `<div class="letter-meta">From ${escHtml(fromName)}${C && C.title ? ` · ${escHtml(C.title)}` : ''} · sent day ${l.sentDay}</div>`;
        html += `<div class="letter-body">${letterParagraphs(l.body)}</div>`;
        if (l.done && l.result) {
          html += `<div class="town-note">${escHtml(l.result)}</div>`;
        } else if (l.offer) {
          const st = offerState(l);
          const label = l.offer === 'peace' ? 'Meet for peace talks' : 'Swear the alliance';
          html += '<div class="town-row">' +
            `<button class="act-btn" type="button" data-letter="accept" data-id="${l.id}"${st.ok ? '' : ' disabled'}>${label}${st.ok ? ` <em>${st.cost} gold tribute</em>` : ''}</button>` +
            `<button class="act-btn" type="button" data-letter="decline" data-id="${l.id}">Decline</button>` +
            '</div>';
          if (!st.ok && st.why) html += `<div class="town-note">${escHtml(st.why)}</div>`;
          else if (l.expiresDay) html += `<div class="town-note">Offer open until day ${l.expiresDay}.</div>`;
        } else if (l.kind === 'lady-letter' && !l.done) {
          const d = l.faction ? dip[l.faction] : null;
          const cs = l.faction ? court[l.faction] : null;
          const closed = !!l.faction && (!d || d.status === 'conquered');
          const gain = !closed && cs && cs.status !== 'married' ? R.ladyLetterGain : 0;
          html += '<div class="town-row">' +
            `<button class="act-btn" type="button" data-letter="reply-lady" data-id="${l.id}"${closed ? ' disabled' : ''}>Write back${gain > 0 ? ` <em>+${gain} courtship</em>` : ''}</button>` +
            `<button class="act-btn" type="button" data-letter="dismiss" data-id="${l.id}"${closed ? ' disabled' : ''}>Dismiss</button>` +
            '</div>';
          if (closed) html += '<div class="town-note">Her kingdom has fallen. This letter needs no answer.</div>';
        }
        html += '</div>';
      }
    } else if (lettersTab === 'write') {
      const C = lettersTo ? letterChar(lettersTo) : null;
      if (C) {
        const topics = topicsFor(lettersTo);
        const already = lettersFromPlayerToday(lettersTo);
        const F = FACTIONS[C.faction] || fallbackFaction;
        html += '<div class="dip-card letter-card">';
        html += `<div class="letter-head"><i class="dip-flag" style="background-color:${F.color};background-image:url(${flagUrl(F)})"></i><span class="dip-name">${escHtml(C.name)}</span><span class="dip-badge">${escHtml(C.title)}</span></div>`;
        if (!topics.length) {
          html += '<div class="town-note">The courier cannot reach this court now.</div>';
        } else if (already) {
          html += `<div class="town-note">You already sent ${escHtml(C.name)} a letter today. The courier rides again tomorrow.</div>`;
        } else {
          const freeId = companionFree();
          const freeComp = freeId ? COMPANIONS[freeId] : null;
          html += `<div class="town-note">Choose what the letter says. The courier asks ${R.postage} gold and takes ${R.travelDays} ${R.travelDays === 1 ? 'day' : 'days'} each way. You have ${army.gold} gold.` +
            (freeComp ? ` Or ${freeComp.name} can carry it by hand: no postage, the reader gets it today and the reply comes a day sooner. ${freeComp.name} is then away until tomorrow and lends no talent until back.` : '') + '</div>';
          for (const t of topics) {
            const can = army.gold >= R.postage;
            html += '<div class="letter-topic">' +
              `<div class="town-note"><b>${escHtml(t.label)}</b> — ${escHtml(t.desc)}</div>` +
              `<div class="town-row"><button class="act-btn" type="button" data-letter="send" data-to="${lettersTo}" data-topic="${t.id}"${can ? '' : ' disabled'}>Send letter <em>${R.postage} gold</em></button>` +
              (freeComp ? `<button class="act-btn" type="button" data-letter="send-comp" data-to="${lettersTo}" data-topic="${t.id}" data-comp="${freeId}">Send with ${escHtml(freeComp.name)} by hand <em>free · reply sooner</em></button>` : '') +
              '</div></div>';
          }
          if (army.gold < R.postage && !freeComp) html += `<div class="town-note">You need ${R.postage} gold for the courier.</div>`;
        }
        html += '<div class="town-row"><button class="act-btn" type="button" data-letter="back">Choose another person</button></div></div>';
      } else {
        html += `<div class="town-note">Pick who the courier should visit. One letter a day to each person. Postage is ${R.postage} gold, and a letter takes ${R.travelDays} ${R.travelDays === 1 ? 'day' : 'days'} to arrive.</div>`;
        html += '<div class="letter-people">';
        for (const id of Object.keys(LETTER_CHARACTERS)) {
          if (deposedKing(id)) continue;
          const PC = letterChar(id);
          const F = FACTIONS[PC.faction] || fallbackFaction;
          const reach = charReachable(PC, id);
          const wrote = lettersFromPlayerToday(id);
          html += '<div class="letter-person">' +
            `<div class="letter-head"><i class="dip-flag" style="background-color:${F.color};background-image:url(${flagUrl(F)})"></i><span class="dip-name">${escHtml(PC.name)}</span><span class="dip-badge">${escHtml(PC.title)}</span></div>` +
            `<div class="town-row"><button class="act-btn" type="button" data-letter="to" data-to="${id}"${reach ? '' : ' disabled'}>${reach ? (wrote ? 'Write again tomorrow' : 'Write a letter') : 'Court has fallen'}</button></div>` +
            '</div>';
        }
        html += '</div>';
      }
    } else {
      const sent = letters.items.filter((l) => l.from === 'player' && l.kind === 'outgoing').sort((a, b) => b.id - a.id);
      if (!sent.length) html += '<div class="town-note">You have not sent any letters yet.</div>';
      for (const l of sent) {
        const C = letterChar(l.to);
        html += '<div class="dip-card letter-card">';
        html += `<div class="letter-head"><span class="dip-name">To ${escHtml(C ? C.name : 'Unknown')}</span><span class="dip-badge ${l.arrived ? 'peace' : ''}">${l.arrived ? 'Delivered' : 'On the way'}</span></div>`;
        html += `<div class="letter-meta">Sent day ${l.sentDay} · reaches ${escHtml(C ? C.name : 'the reader')} on day ${l.arriveDay}</div>`;
        html += `<div class="letter-body">${letterParagraphs(l.body)}</div></div>`;
      }
    }
    $courierActions.innerHTML = html;
    if ($courierStatus) $courierStatus.textContent = lettersMsg;
  }

  function markIncomingRead() {
    let changed = false;
    for (const l of letters.items) {
      if (l.to === 'player' && l.delivered && !l.read) {
        l.read = true;
        changed = true;
      }
    }
    return changed;
  }
  function openCourier() {
    if (!active || openPanelFor || ordersFor || partyOpen || winOpen || defeatOpen || diplomacyOpen || summaryOpen || realmOpen) return false;
    lettersOpen = true;
    lettersTab = 'inbox';
    lettersTo = null;
    lettersMsg = '';
    sfxc('page');
    markIncomingRead();
    $courierPanel.classList.remove('hidden');
    renderCourierPanel();
    updateHud();
    save();
    return true;
  }
  function closeCourier() {
    if (!lettersOpen) return false;
    lettersOpen = false;
    lettersTo = null;
    lettersMsg = '';
    sfxc('click');
    $courierPanel.classList.add('hidden');
    updateHud();
    return true;
  }

  // Send a letter. With companionId set, that companion carries it by hand: no postage,
  // the reader gets it today and the reply comes a day sooner, but the companion is then
  // away until the next day and lends no talent until back.
  function doSendLetter(charId, topic, companionId = null) {
    const C = letterChar(charId);
    const R = LETTER_RULES;
    if (!C || !charReachable(C, charId)) { lettersMsg = 'The courier cannot reach that person now.'; renderCourierPanel(); return false; }
    if (!topicsFor(charId).some((t) => t.id === topic)) { lettersMsg = 'That letter cannot be sent now.'; renderCourierPanel(); return false; }
    if (lettersFromPlayerToday(charId)) { lettersMsg = `You already sent ${C.name} a letter today.`; renderCourierPanel(); return false; }
    let carrier = null;
    if (companionId) {
      if (!COMPANIONS[companionId] || !companions[companionId] || !companionPresent(companionId)) {
        lettersMsg = 'That companion cannot carry a letter today.';
        renderCourierPanel();
        return false;
      }
      carrier = COMPANIONS[companionId];
    } else if (army.gold < R.postage) {
      lettersMsg = `The courier asks ${R.postage} gold. You have ${army.gold}.`;
      renderCourierPanel();
      return false;
    }
    if (!carrier) army.gold -= R.postage;
    const subject = topic === 'courtesy' ? (C.role === 'lady' ? `A letter for ${C.name}` : 'Greetings from Grey City')
      : topic === 'news' ? 'News from the Grey'
        : topic === 'request-peace' ? 'Let us speak of peace'
          : topic === 'request-alliance' ? 'Let us stand together' : 'A letter';
    const l = addLetter({
      from: 'player',
      to: charId,
      sentDay: day,
      arriveDay: carrier ? day : day + R.travelDays,
      kind: 'outgoing',
      topic,
      subject,
      body: outgoingBody(charId, topic),
      faction: C.faction,
      arrived: false,
      delivered: true,
      read: true,
      carriedBy: carrier ? companionId : null,
    });
    if (carrier) {
      // Hand delivery: the reader has the letter now and sends a reply by courier.
      l.arrived = true;
      const reply = resolveOutgoingLetter(l, C);
      if (reply) addLetter(reply);
      const cc = companions[companionId];
      cc.awayUntilDay = day + 1;
      cc.awayTo = C.name;
      const lv = companionXpFor(companionId, COMPANION_RULES.xpLetter);
      lettersMsg = `${carrier.name} rides for ${C.name} with your letter today and will be back tomorrow. The reply is on its way.` +
        (lv ? ` ${carrier.name} reached level ${cc.level}.` : ` ${carrier.name} gains ${COMPANION_RULES.xpLetter} XP.`);
      sfxc('page');
      showToast(`${carrier.name} rides for ${C.name} with your letter.`);
    } else {
      lettersMsg = `Your letter to ${C.name} is on its way. The courier will deliver it on day ${l.arriveDay}.`;
      sfxc('page');
      showToast(`A courier rides for ${C.name}.`);
    }
    save();
    refreshPanels();
    renderCourierPanel();
    return true;
  }

  function doAnswerLetter(id, action) {
    const l = letters.items.find((x) => x.id === id);
    if (!l || l.to !== 'player' || !l.delivered) return false;
    const R = LETTER_RULES;
    if (action === 'decline' || action === 'dismiss') {
      if (l.done) return false;
      l.done = true;
      if (action === 'decline') l.result = l.offer && day > (l.expiresDay || 0) ? 'The offer had lapsed. You let it go.' : 'You declined the offer.';
      else l.result = 'You put the letter away.';
      lettersMsg = l.result;
      sfxc('click');
      save();
      renderCourierPanel();
      return true;
    }
    if (action === 'reply-lady') {
      if (l.done || l.kind !== 'lady-letter') return false;
      const C = letterChar(l.from);
      const cs = l.faction ? court[l.faction] : null;
      const d = l.faction ? dip[l.faction] : null;
      let gain = 0;
      if (cs && (!d || d.status !== 'conquered') && cs.status !== 'married') {
        cs.value = Math.min(100, cs.value + R.ladyLetterGain);
        if (cs.status === 'none') cs.status = 'courting';
        gain = R.ladyLetterGain;
      }
      l.done = true;
      l.result = gain
        ? `You wrote back to ${C ? C.name : 'her'}. Courtship +${gain} (now ${cs.value}).`
        : `You wrote back to ${C ? C.name : 'her'}.`;
      lettersMsg = l.result;
      sfxc('page');
      showToast(l.result);
      save();
      refreshPanels();
      return true;
    }
    if (action === 'accept' && l.offer) {
      if (l.done) return false;
      const st = offerState(l);
      if (!st.ok) { lettersMsg = st.why; renderCourierPanel(); return false; }
      const F = FACTIONS[l.faction];
      const ok = l.offer === 'peace' ? doOfferPeace(l.faction) : doOfferAlliance(l.faction);
      if (!ok) {
        lettersMsg = diplomacyMsg || `The talks with ${F.short} failed.`;
        renderCourierPanel();
        return false;
      }
      l.done = true;
      l.result = diplomacyMsg || (l.offer === 'peace'
        ? `You met ${F.leader} and made peace with ${F.short}. The tribute of ${st.cost} gold is paid.`
        : `You met ${F.leader} and swore an alliance with ${F.short}. The tribute of ${st.cost} gold is paid.`);
      lettersMsg = l.result;
      showToast(l.result);
      save();
      refreshPanels();
      return true;
    }
    return false;
  }

  function setOwner(p, factionId) {
    p.owner = factionId;
    p.factionDef = FACTIONS[factionId] || fallbackFaction;
    applyPlaceLook(p);
  }

  // A kingdom's capital has fallen, so the whole kingdom goes with it: every village
  // founded by that kingdom changes to the new owner, with its flag, label color and
  // fresh garrison. Returns the ids of the villages whose owner changed.
  function claimKingdom(factionId, newOwner) {
    const nf = FACTIONS[newOwner] || fallbackFaction;
    const changed = [];
    for (const p of places) {
      if (p.faction !== factionId || p.capital) continue;
      if (p.owner === newOwner) continue;
      setOwner(p, newOwner);
      clearTownWork(p);
      p.lord = null;
      p.captured = newOwner === PLAYER_FACTION;
      p.raidedDay = 0;
      p.garrison = defaultGarrison(p);
      const def = SETTLEMENTS.find((s) => s.id === p.id);
      if (def) p.desc = newOwner === PLAYER_FACTION ? `${def.desc} It now answers to ${nf.name}.` : def.desc;
      changed.push(p.id);
    }
    if (changed.length) {
      const ids = new Set(changed);
      // Raid contracts on villages that now belong to you lapse.
      contracts.active = contracts.active.filter((c) => !(c.type === 'raid' && ids.has(c.targetId)));
      for (const q of places) {
        if (q.offers && q.offers.length) q.offers = q.offers.filter((c) => !(c.type === 'raid' && ids.has(c.targetId)));
      }
      // A captain ordered to raid one of those villages stops his raid.
      for (const ap of allyParties) {
        if (ap.order && ids.has(ap.order.placeId)) {
          ap.order = null;
          syncEnemyVisual(ap);
        }
      }
    }
    return changed;
  }

  function allCapitalsOwned() {
    return places.filter((p) => p.capital).every((p) => p.owner === PLAYER_FACTION);
  }
  // The Last Chapter. After "The Grey Rule" the player keeps the peace in the Grey's
  // lands for FINALE_RULES.peaceDays days, then holds the coronation games at Grey City.
  function resetFinale() {
    finale.started = false;
    finale.peaceDays = 0;
    finale.peaceBrokenDay = 0;
    finale.endedDay = 0;
    finale.done = false;
    winMode = 'won';
  }
  function finaleReady() {
    return allCapitalsOwned() && finale.started && !finale.done && finale.peaceDays >= FINALE_RULES.peaceDays;
  }
  // War came, or a Grey village or town was raided: the count of peaceful days starts again.
  function resetFinalePeace() {
    if (!finale.started || finale.done) return;
    finale.peaceDays = 0;
    finale.peaceBrokenDay = day;
  }
  // One new day: if the Grey rules in peace, the count goes up toward the coronation.
  function updateFinaleDay() {
    if (!finale.started || finale.done || !allCapitalsOwned()) return '';
    if (finale.peaceDays >= FINALE_RULES.peaceDays) return '';
    if (finale.peaceBrokenDay === day) return 'The peace was broken today. The days of peace start again.';
    const war = DIP_FACTIONS.some((f) => dip[f] && dip[f].status === 'war');
    if (war) { finale.peaceDays = 0; return ''; }
    finale.peaceDays += 1;
    if (finale.peaceDays >= FINALE_RULES.peaceDays) {
      sfxc('horn');
      return `The Grey has kept the peace for ${FINALE_RULES.peaceDays} days! Ride to Grey City and hold the coronation games.`;
    }
    return `The Last Chapter: ${finale.peaceDays} of ${FINALE_RULES.peaceDays} days of peace in the Grey's lands.`;
  }

  // Called by main.js when a raid, siege or field battle ends. Applies the outcome to the
  // campaign and returns the result card for the end screen: your losses, enemy losses,
  // loot and prisoners. battleInfo carries what happened in the battle itself.
  function resolveBattle(result, fight, battleInfo) {
    if (!fight) return null;
    atTown = null;
    dest = null;
    destRing.visible = false;
    party.moving = false;
    party.speed = 0;
    const info = battleInfo || {};
    const hasInfo = typeof info.alliesSent === 'number';
    const sent = hasInfo ? info.alliesSent : 0;
    const left = hasInfo && typeof info.alliesLeft === 'number' ? info.alliesLeft : sent;
    const lostKinds = info.lost && typeof info.lost === 'object' ? info.lost : null;
    const eTotal = typeof info.enemiesTotal === 'number' ? info.enemiesTotal : 0;
    const eLeft = typeof info.enemiesLeft === 'number' ? info.enemiesLeft : 0;
    const eRouted = typeof info.enemiesRouted === 'number' ? info.enemiesRouted : 0;
    const enemySlain = Math.max(0, eTotal - eLeft - eRouted);
    const retreat = result === 'retreat';

    // Apply your fallen. Some are only wounded: they heal in camp and do not fight for now.
    // extraShare: share of the party that scatters in a retreat or a defeat.
    const applyCasualties = (extraShare) => {
      const totalLost = hasInfo ? Math.max(0, sent - left) : Math.ceil(healthyTroops() * 0.25);
      let w;
      if (lostKinds) {
        for (const k of Object.keys(army.troops)) army.troops[k] = Math.max(0, army.troops[k] - Math.max(0, lostKinds[k] || 0));
        w = splitWounded(lostKinds, totalLost);
      } else {
        if (totalLost > 0) loseTroops(totalLost);
        w = splitWounded({ foot: totalLost, archer: 0, rider: 0 }, totalLost);
      }
      syncTroopRanks();
      let wounded = 0;
      for (const k of Object.keys(w)) {
        army.wounded[k] += w[k];
        wounded += w[k];
      }
      const dead = Math.max(0, totalLost - wounded);
      let scattered = 0;
      if (extraShare > 0 && sent > 0) {
        const want = Math.max(0, Math.ceil(sent * extraShare) - totalLost);
        if (want > 0) {
          const before = healthyTroops();
          loseTroops(want);
          scattered = before - healthyTroops();
        }
      }
      return { dead, wounded, scattered };
    };

    // Beaten enemies: part of the slain are knocked out and taken prisoner.
    const takePrisoners = () => {
      if (enemySlain <= 0) return 0;
      const n = Math.min(enemySlain, Math.max(1, Math.round(enemySlain * 0.5)));
      army.prisoners += n;
      return n;
    };

    const casText = (c) => {
      const bits = [];
      if (c.dead > 0) bits.push(`${c.dead} dead`);
      if (c.wounded > 0) bits.push(`${c.wounded} wounded`);
      if (c.scattered > 0) bits.push(`${c.scattered} scattered`);
      return bits.join(', ');
    };
    // " You lost 2 dead, 1 wounded and 15 gold." Built from the parts that apply.
    const lostSentence = (c, goldLost, extra = '') => {
      const bits = [];
      const cs = casText(c);
      if (cs) bits.push(cs);
      if (goldLost > 0) bits.push(`${goldLost} gold`);
      if (extra) bits.push(extra);
      if (!bits.length) return '';
      return ` You lost ${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} and ${bits[bits.length - 1]}` : bits[0]}.`;
    };
    const menRow = (c) => ({
      label: 'Your men',
      value: `${hasInfo ? sent : c.dead + c.wounded + c.scattered + healthyTroops()} sent · ${c.dead} dead · ${c.wounded} wounded · ${healthyTroops()} ready` +
        (c.scattered ? ` · ${c.scattered} scattered` : ''),
    });
    const foeRow = (prisoners) => {
      if (!eTotal) return { label: 'The enemy', value: 'Broken and scattered' };
      const killed = Math.max(0, enemySlain - prisoners);
      const bits = [`${eTotal} faced`];
      if (killed > 0) bits.push(`${killed} killed`);
      if (eRouted > 0) bits.push(`${eRouted} fled`);
      if (prisoners > 0) bits.push(`${prisoners} captured`);
      if (bits.length === 1) bits.push('no losses');
      return { label: 'The enemy', value: bits.join(' · ') };
    };
    // Result-card rows for a rival leader slain by your own strike in battle.
    const slayRows = (s) => {
      const out = [{
        label: 'Slain in battle',
        value: `${s.name} dies of your strike · ${FACTIONS[s.faction].short} makes peace and pays ${s.tribute} gold`,
      }, {
        label: 'Tribute',
        value: `${s.tributePerDay} gold a day for ${s.tributeDays} days while ${FACTIONS[s.faction].short} recovers`,
      }];
      if (s.lordBits.length) out.push({ label: 'Loyalty', value: s.lordBits.join(' · ') });
      if (s.otherBits.length) out.push({ label: 'Favour', value: `Other kingdoms: ${s.otherBits.join(' · ')}` });
      return out;
    };

    const rows = [];
    let report = '';

    // ----- Field battle against a warband on the map.
    if (fight.type === 'field') {
      const ep = enemyParties.find((e) => e.id === fight.partyId);
      const foe = fight.partyName || (ep ? ep.name : 'the enemy');
      if (result === 'victory') {
        const c = applyCasualties(0);
        const isOutlaw = !!(ep && ep.role === 'outlaw');
        const good = isOutlaw
          ? TRADE_RULES.goods[Math.floor(Math.random() * TRADE_RULES.goods.length)]
          : factionGood(ep ? ep.faction : fight.foeFaction);
        const lord = ep && ep.role === 'lord' ? ep : null;
        const leader = ep && ep.captain && !isOutlaw ? ep : null;
        const plunder = isOutlaw ? Math.min(OUTLAW_RULES.plunderMax, Math.max(0, ep.plunder || 0)) : 0;
        const gold = lootGold(30 + Math.floor(Math.random() * 26) + plunder + (lord ? 70 + Math.floor(Math.random() * 31) : 0));
        const food = 4 + Math.floor(Math.random() * 5);
        const goods = lord || isOutlaw ? 2 : 1;
        army.gold += gold;
        addFood(FOOD_RULES.lootKind, food);
        addItem(good, goods);
        const prisoners = takePrisoners();
        const savedVillage = ep && ep.state === 'raid' ? byId.get(ep.raidId || ep.targetId) : null;
        let lordNote = '';
        let slay = null;
        if (ep) {
          ep.alive = false;
          ep.state = 'dead';
          ep.targetId = null;
          ep.raidId = null;
          ep.raidDaysLeft = 0;
          ep.siegeDaysLeft = 0;
          ep.troops = { ...ep.defTroops };
          ep.plunder = 0;
          ep.lastRobDay = 0;
          ep.respawnDay = day + respawnWait(ep);
          syncEnemyVisual(ep);
          slay = leader ? trySlayLeader(ep, info) : null;
          if (slay) {
            lordNote = ` ${slay.text}`;
          } else if (leader && !army.captiveLords.includes(ep.id)) {
            army.captiveLords.push(ep.id);
            lordNote = ` ${captiveName(ep)} is your prisoner. Ransom him in one of your towns, imprison him in your capital, or he escapes in ${respawnWait(ep)} days.`;
          }
        }
        const done = ep ? noteProgress('bounty', ep.id, 'warband') : noteProgress(null, null, 'warband');
        const dipNote = ep && dip[ep.faction] ? bumpRelation(ep.faction, DIPLOMACY_RULES.warVictoryGain) : '';
        const raiderAid = ep && (ep.role === 'raider' || isOutlaw) ? noteRaiderAid() : null;
        const xp = xpRow(20 + enemySlain * 6);
        const plunderNote = plunder > 0 ? ` (${plunder} gold of it was stolen plunder)` : '';
        report = `You defeated ${foe}. Loot: ${gold} gold${plunderNote}, ${food} food, ${goods} ${ITEMS[good].name}.` +
          (prisoners ? ` ${prisoners} ${prisoners === 1 ? 'prisoner' : 'prisoners'} taken.` : '') +
          (c.dead + c.wounded > 0 ? ` You lost ${casText(c)}.` : ' You lost no one.') +
          (savedVillage ? ` The raid on ${savedVillage.name} is broken.` : '') + lordNote +
          (done.length ? ` ${done.join(' ')}` : '') + dipNote + (raiderAid ? ` ${raiderAid.text}` : '');
        rows.push(menRow(c));
        rows.push(foeRow(prisoners));
        rows.push({ label: 'Loot', value: `${gold} gold · ${food} food · ${goods} ${ITEMS[good].name}` });
        if (done.length) rows.push({ label: 'Rewards', value: done.join(' ') });
        if (raiderAid) rows.push({ label: 'A lord’s thanks', value: `+${raiderAid.gold} gold` });
        rows.push(xp);
        const compXp = companionBattleXp(enemySlain);
        if (compXp.length) { rows.push({ label: 'Companions', value: compXp.join(' · ') }); report += ` Companions: ${compXp.join('; ')}.`; }
        if (ep && dip[ep.faction]) rows.push({ label: 'Diplomacy', value: `${FACTIONS[ep.faction].short}: ${dipLabel(dipStatus(ep.faction))} · favour ${dip[ep.faction].relation}` });
        if (slay) {
          rows.push(...slayRows(slay));
        } else if (leader) {
          rows.push({ label: 'Prisoner', value: `${captiveName(leader)} · ransom ${ransomFor(leader.id)} gold, or imprison him in your capital; he escapes in ${respawnWait(leader)} days` });
        }
      } else {
        const c = applyCasualties(retreat ? 0.1 : 0.2);
        const goldLost = Math.min(army.gold, retreat ? 15 : 35);
        army.gold -= goldLost;
        let freed = 0;
        if (!retreat) {
          // Overrun: your prisoners break free.
          freed = army.prisoners;
          army.prisoners = 0;
        }
        if (ep) {
          // The warband is hurt but survives, and the party is pushed away.
          const hurt = Math.max(1, Math.ceil(enemyTotal(ep) * (retreat ? 0.15 : 0.1)));
          ep.troops = loseFromTroops(ep.troops, Math.min(Math.max(0, enemyTotal(ep) - 1), hurt));
          pushAwayFrom(ep, retreat ? 16 : 15);
          syncEnemyVisual(ep);
        }
        const dipNote = ep && dip[ep.faction] ? bumpRelation(ep.faction, -DIPLOMACY_RULES.warDefeatLoss) : '';
        report = retreat
          ? `You fell, and your men carried you from the field. ${foe} still holds it.${lostSentence(c, goldLost)}${dipNote}`
          : `You were beaten by ${foe}.${lostSentence(c, goldLost, freed ? `${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} broke free` : '')}${dipNote}`;
        rows.push(menRow(c));
        rows.push(foeRow(0));
        rows.push({ label: 'Lost', value: `${goldLost} gold` + (freed ? ` · ${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} freed` : '') });
      }
      lastReport = report;
      pendingReport = report;
      save();
      return { result, rows, report };
    }

    // ----- Raid on a village.
    if (fight.type === 'raid') {
      const p = byId.get(fight.placeId);
      if (!p) return null;
      if (result === 'victory') {
        const c = applyCasualties(0);
        const prisoners = takePrisoners();
        const gold = lootGold(45 + Math.floor(Math.random() * 25));
        const food = 5 + Math.floor(Math.random() * 4);
        const good = p.lootGood || 'fish';
        army.gold += gold;
        addFood(FOOD_RULES.lootKind, food);
        addItem(good, 1);
        p.raidedDay = day;
        p.garrison = zeroGarrison();
        const loot = `${gold} gold · ${food} food · 1 ${ITEMS[good].name}`;
        const done = noteProgress('raid', p.id, 'raid');
        const dipNote = bumpRelation(p.owner, -DIPLOMACY_RULES.raidLoss);
        const xp = xpRow(15 + enemySlain * 4);
        report = `You raided ${p.name}. Loot: ${gold} gold, ${food} food, 1 ${ITEMS[good].name}.` +
          (prisoners ? ` ${prisoners} ${prisoners === 1 ? 'prisoner' : 'prisoners'} taken.` : '') +
          (c.dead + c.wounded > 0 ? ` You lost ${casText(c)}.` : ' You lost no one.') +
          (done.length ? ` ${done.join(' ')}` : '') + dipNote;
        rows.push(menRow(c));
        rows.push(foeRow(prisoners));
        rows.push({ label: 'Loot', value: loot });
        if (prisoners) rows.push({ label: 'Prisoners', value: `${prisoners} ${prisoners === 1 ? 'man' : 'men'} · sell them in one of your towns` });
        if (done.length) rows.push({ label: 'Rewards', value: done.join(' ') });
        rows.push(xp);
        const compXp = companionBattleXp(enemySlain);
        if (compXp.length) { rows.push({ label: 'Companions', value: compXp.join(' · ') }); report += ` Companions: ${compXp.join('; ')}.`; }
        if (dip[p.owner]) rows.push({ label: 'Diplomacy', value: `${FACTIONS[p.owner].short}: ${dipLabel(dipStatus(p.owner))} · favour ${dip[p.owner].relation}` });
      } else {
        const c = applyCasualties(retreat ? 0.1 : 0.2);
        const goldLost = Math.min(army.gold, retreat ? 15 : 35);
        army.gold -= goldLost;
        let freed = 0;
        if (!retreat) {
          freed = army.prisoners;
          army.prisoners = 0;
        }
        const dipNote = bumpRelation(p.owner, -DIPLOMACY_RULES.raidFailLoss);
        report = retreat
          ? `You fell, and your men carried you from ${p.name}.${lostSentence(c, goldLost)}${dipNote}`
          : `You were driven back from ${p.name}.${lostSentence(c, goldLost, freed ? `${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} broke free` : '')}${dipNote}`;
        rows.push(menRow(c));
        rows.push(foeRow(0));
        rows.push({ label: 'Lost', value: `${goldLost} gold` + (freed ? ` · ${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} freed` : '') });
      }
      lastReport = report;
      pendingReport = report;
      save();
      return { result, rows, report };
    }

    // ----- Siege of a castle: you storm the walls, or you hold them against a rival lord.
    if (fight.type === 'siege') {
      const p = byId.get(fight.placeId);
      if (!p) return null;
      const defend = fight.side === 'defend';
      const ep = enemyParties.find((e) => e.id === fight.partyId);
      // The assault ends the siege camp, win or lose.
      if (!defend) {
        if (siegeOp && siegeOp.placeId === p.id) siegeOp = null;
        for (const ap of allyParties) if (ap.siegeAidId === p.id) ap.siegeAidId = null;
      }

      if (defend) {
        // Your party, the castle garrison and any war parties that rode to aid you hold the walls together.
        const foe = fight.partyName || (ep ? ep.factionDef.short : 'the enemy');
        const gt = garrisonTroops(p);
        const partyBefore = { ...army.troops };
        const aid = fightAid(fight);
        const aidBefore = aid.map((w) => ({ w, total: enemyTotal(w) }));
        const combined = { foot: partyBefore.foot + gt.foot, archer: partyBefore.archer + gt.archer, rider: partyBefore.rider + gt.rider };
        for (const a of aidBefore) for (const k of ['foot', 'archer', 'rider']) combined[k] += a.w.troops[k] || 0;
        const sentAll = hasInfo ? sent : combined.foot + combined.archer + combined.rider;
        const leftAll = hasInfo ? left : 0;
        const aidLost = aidBefore.map(() => 0);
        // Losses come out of the garrison first, then any aiding war parties, then your own men.
        const lossOf = (extraShare) => {
          const wantTotal = hasInfo ? Math.max(0, sentAll - leftAll) : Math.ceil((combined.foot + combined.archer + combined.rider) * 0.25);
          const lost = {};
          let total = 0;
          for (const k of Object.keys(combined)) {
            const raw = lostKinds ? Math.max(0, lostKinds[k] || 0) : 0;
            lost[k] = Math.min(combined[k], raw);
            total += lost[k];
          }
          if (!lostKinds) {
            let need = wantTotal - total;
            while (need > 0) {
              const k = Object.keys(combined).filter((q) => lost[q] < combined[q]).sort((a, b) => (combined[b] - lost[b]) - (combined[a] - lost[a]))[0];
              if (!k) break;
              lost[k] += 1;
              need -= 1;
              total += 1;
            }
          }
          const gLost = { foot: 0, archer: 0, rider: 0 };
          const pLost = { foot: 0, archer: 0, rider: 0 };
          for (const k of Object.keys(combined)) {
            let need = lost[k];
            gLost[k] = Math.min(gt[k], need);
            gt[k] -= gLost[k];
            need -= gLost[k];
            for (let i = 0; i < aidBefore.length && need > 0; i += 1) {
              const w = aidBefore[i].w;
              const take = Math.min(w.troops[k] || 0, need);
              if (take <= 0) continue;
              w.troops[k] = (w.troops[k] || 0) - take;
              aidLost[i] += take;
              need -= take;
            }
            pLost[k] = need;
          }
          const garrisonLost = gLost.foot + gLost.archer + gLost.rider;
          const partyLost = pLost.foot + pLost.archer + pLost.rider;
          const w = splitWounded(pLost, partyLost);
          let wounded = 0;
          for (const k of Object.keys(pLost)) {
            army.troops[k] = Math.max(0, army.troops[k] - pLost[k]);
            army.wounded[k] += w[k];
            wounded += w[k];
          }
          syncTroopRanks();
          const dead = Math.max(0, partyLost - wounded);
          const gRanksAfter = loseGarrisonRanks(p, gLost);
          p.garrison = p.owner === PLAYER_FACTION ? { ...gt, ranks: gRanksAfter } : gt;
          // An aiding war party with no men left is scattered; the others ride on.
          for (const a of aidBefore) {
            if (enemyTotal(a.w) <= 0) scatterWarband(a.w);
            else syncEnemyVisual(a.w);
          }
          let aidFell = 0;
          for (const n of aidLost) aidFell += n;
          let scattered = 0;
          if (extraShare > 0 && sentAll > 0) {
            const want = Math.max(0, Math.ceil(sentAll * extraShare) - partyLost - garrisonLost - aidFell);
            if (want > 0) {
              const before = healthyTroops();
              loseTroops(want);
              scattered = before - healthyTroops();
            }
          }
          return { dead, wounded, scattered, garrisonLost, deadAll: dead + garrisonLost };
        };
        if (result === 'victory') {
          const c = lossOf(0);
          const prisoners = takePrisoners();
          const lord = ep && ep.role === 'lord' ? ep : null;
          const leader = ep && ep.captain ? ep : null;
          const good = factionGood(ep ? ep.faction : fight.foeFaction);
          const gold = lootGold(40 + Math.floor(Math.random() * 26) + (lord ? 70 + Math.floor(Math.random() * 31) : 0));
          const food = 4 + Math.floor(Math.random() * 5);
          const goods = lord ? 2 : 1;
          army.gold += gold;
          addFood(FOOD_RULES.lootKind, food);
          addItem(good, goods);
          let lordNote = '';
          let slay = null;
          if (ep) {
            ep.alive = false;
            ep.state = 'dead';
            ep.targetId = null;
            ep.siegeDaysLeft = 0;
            ep.troops = { ...ep.defTroops };
            ep.respawnDay = day + respawnWait(ep);
            syncEnemyVisual(ep);
            slay = leader ? trySlayLeader(ep, info) : null;
            if (slay) {
              lordNote = ` ${slay.text}`;
            } else if (leader && !army.captiveLords.includes(ep.id)) {
              army.captiveLords.push(ep.id);
              lordNote = ` ${captiveName(ep)} is your prisoner. Ransom him in one of your towns, imprison him in your capital, or he escapes in ${respawnWait(ep)} days.`;
            }
          }
          const gn = c.garrisonLost > 0 ? ` ${c.garrisonLost} of the garrison fell.` : '';
          const aidNames = aidBefore.map((a) => a.w.name);
          const done = noteProgress('bounty', ep ? ep.id : null, 'warband');
          const dipNote = bumpRelation(ep ? ep.faction : fight.foeFaction, DIPLOMACY_RULES.warVictoryGain);
          const xp = xpRow(30 + enemySlain * 5);
          report = `You held ${p.name}! ${foe}'s host is broken beneath the walls.` +
            (aidNames.length ? ` ${aidNames.join(' and ')} held the walls beside you.` : '') +
            (prisoners ? ` ${prisoners} ${prisoners === 1 ? 'prisoner' : 'prisoners'} taken.` : '') +
            (c.dead + c.wounded > 0 ? ` You lost ${casText({ dead: c.dead, wounded: c.wounded, scattered: 0 })}.` : ' You lost no one.') +
            gn +
            ` Loot: ${gold} gold, ${food} food, ${goods} ${ITEMS[good].name}.` + lordNote +
            (done.length ? ` ${done.join(' ')}` : '') + dipNote;
          rows.push({ label: 'Your men', value: `${sentAll} sent · ${c.deadAll} dead · ${c.wounded} wounded · ${Math.max(0, leftAll - c.scattered)} ready` + (c.scattered ? ` · ${c.scattered} scattered` : '') });
          rows.push(foeRow(prisoners));
          if (aidBefore.length) {
            rows.push({ label: 'Aid', value: aidBefore.map((a, i) => `${a.w.name} · ${a.total} men · ${aidLost[i]} lost`).join(' · ') });
          }
          rows.push({ label: 'Loot', value: `${gold} gold · ${food} food · ${goods} ${ITEMS[good].name}` });
          if (done.length) rows.push({ label: 'Rewards', value: done.join(' ') });
          rows.push(xp);
          const compXp = companionBattleXp(enemySlain);
          if (compXp.length) { rows.push({ label: 'Companions', value: compXp.join(' · ') }); report += ` Companions: ${compXp.join('; ')}.`; }
          if (slay) rows.push(...slayRows(slay));
          else if (leader) rows.push({ label: 'Prisoner', value: `${captiveName(leader)} · ransom ${ransomFor(leader.id)} gold, or imprison him in your capital; he escapes in ${respawnWait(leader)} days` });
          // The walls held: you are still in the town, ready for the next attack.
          atTown = p;
        } else {
          const c = lossOf(retreat ? 0.1 : 0.2);
          // The castle falls: any war parties that rode to aid it are freed from the siege.
          for (const a of aidBefore) a.w.aidId = null;
          const goldLost = Math.min(army.gold, retreat ? 15 : 35);
          army.gold -= goldLost;
          let freed = 0;
          if (!retreat) {
            freed = army.prisoners;
            army.prisoners = 0;
          }
          // The attacking host is hurt, but the castle falls to it.
          if (ep && enemySlain > 0) {
            ep.troops = loseFromTroops(ep.troops, Math.min(Math.max(0, enemyTotal(ep) - 1), enemySlain));
          }
          const newFaction = ep ? ep.faction : (fight.foeFaction || p.faction);
          const winShort = (FACTIONS[newFaction] && FACTIONS[newFaction].short) || foe;
          let fallNote;
          if (p.id === 'grey-city') {
            triggerDefeat(ep || { faction: newFaction, name: foe });
            fallNote = ' Grey City has fallen.';
          } else {
            const def = SETTLEMENTS.find((s) => s.id === p.id);
            setOwner(p, newFaction);
            clearTownWork(p);
            const freedDungeon = freeDungeon(p);
            p.captured = false;
            p.raidedDay = 0;
            p.garrison = capitalGarrisonFor(newFaction);
            if (def) p.desc = def.desc;
            winShown = false;
            resetFinale();
            if (ep) {
              ep.siegeDaysLeft = 0;
              ep.targetId = null;
              ep.state = 'march';
              ep.readyDay = day + 1;
              ep.x = p.x - p.radius - 2.7;
              ep.z = p.z;
              syncEnemyVisual(ep);
            }
            fallNote = ` The ${winShort} banner flies over ${p.name} again.${dungeonSentence(freedDungeon)}`;
          }
          pushAwayFrom(p, 16);
          const gn = c.garrisonLost > 0 ? ` ${c.garrisonLost} of the garrison fell.` : '';
          const dipNote = bumpRelation(newFaction, -DIPLOMACY_RULES.warDefeatLoss);
          report = retreat
            ? `You fell. Your men pulled you from ${p.name}.${fallNote}${gn}${lostSentence(c, goldLost)}${dipNote}`
            : `${foe} stormed ${p.name}.${fallNote}${gn}${lostSentence(c, goldLost, freed ? `${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} broke free` : '')}${dipNote}`;
          rows.push({ label: 'Your men', value: `${sentAll} sent · ${c.deadAll} dead · ${c.wounded} wounded · ${Math.max(0, leftAll - c.scattered)} ready` + (c.scattered ? ` · ${c.scattered} scattered` : '') });
          rows.push(foeRow(0));
          rows.push({ label: 'Lost', value: `${goldLost} gold` + (freed ? ` · ${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} freed` : '') });
        }
      } else if (result === 'victory') {
        // The gate is down and the courtyard is taken: the capital is yours.
        const c = applyCasualties(0);
        const prisoners = takePrisoners();
        const relief = fightAid(fight);
        // Your lords who joined the siege share the cost of the storm.
        const myAid = (fight.allyAidIds || []).map((id) => warbands().find((w) => w.id === id)).filter((w) => w && w.alive);
        const myAidRows = [];
        for (const w of myAid) {
          const before = enemyTotal(w);
          const loss = Math.min(before, Math.max(1, Math.ceil(before * 0.15)));
          w.troops = loseFromTroops(w.troops, loss);
          if (enemyTotal(w) <= 0) scatterWarband(w);
          else syncEnemyVisual(w);
          myAidRows.push(`${w.name} · ${before} men · ${loss} lost`);
        }
        const oldName = p.factionDef.name;
        const oldShort = p.factionDef.short || oldName;
        const oldFaction = p.owner;
        const gold = lootGold(140 + Math.floor(Math.random() * 40));
        const food = 14;
        army.gold += gold;
        // Your lords who stormed the walls with you take a fair share of the plunder, and
        // they remember it.
        const shareLords = myAid.filter((w) => allyParties.includes(w) && w.alive);
        const shareEach = Math.round(gold * LORD_LOYALTY_RULES.shareLootShare);
        let shareTotal = 0;
        const shareParts = [];
        for (const w of shareLords) {
          shareTotal += shareEach;
          const lv = adjustLoyalty(w.id, LORD_LOYALTY_RULES.shareLootGain);
          shareParts.push(`${w.name}${lv != null ? ` (loyalty ${lv}/100)` : ''}`);
        }
        if (shareTotal > 0) army.gold = Math.max(0, army.gold - shareTotal);
        addFood(FOOD_RULES.lootKind, food);
        addItem('relic', 1);
        if (p.lootGood) addItem(p.lootGood, 2);
        // A capital takes its whole kingdom with it: every city and village changes to the
        // Grey and the kingdom's war parties disband. A city changes hands alone.
        const isCap = !!p.capital;
        const takenIds = isCap ? claimKingdom(oldFaction, PLAYER_FACTION) : [];
        if (isCap) breakKingdom(oldFaction);
        setOwner(p, PLAYER_FACTION);
        clearTownWork(p);
        p.captured = true;
        p.raidedDay = 0;
        p.lord = null;
        p.garrison = { foot: SETTLEMENT_RULES.town.garrison, archer: 0, rider: 0 };
        p.desc = `${p.name} has fallen to the Grey. The raven banner flies over its castle walls.`;
        rollOffers(p); // the town now posts contracts for you
        // War parties that came to aid the garrison are broken beneath the walls too.
        const reliefNotes = [];
        const reliefRows = [];
        const bountyNotes = [];
        for (const w of relief) {
          const before = enemyTotal(w);
          const loss = Math.min(before, Math.max(1, Math.ceil(before * 0.5)));
          w.troops = loseFromTroops(w.troops, loss);
          w.targetId = null;
          w.rivalId = null;
          w.aidId = null;
          if (enemyTotal(w) <= 0) {
            scatterWarband(w);
            reliefRows.push(`${w.name} · ${before} men · scattered`);
            reliefNotes.push(`${w.name}'s host is scattered`);
          } else {
            w.state = 'march';
            w.readyDay = day + 2;
            const dx = w.x - p.x;
            const dz = w.z - p.z;
            const d = Math.hypot(dx, dz) || 1;
            w.x = clamp(p.x + (dx / d) * 12, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
            w.z = clamp(p.z + (dz / d) * 12, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
            syncEnemyVisual(w);
            reliefRows.push(`${w.name} · ${before} men · ${loss} lost, driven off`);
            reliefNotes.push(`${w.name} lost ${loss} men and fell back`);
          }
          bountyNotes.push(...noteProgress('bounty', w.id, null));
        }
        const loot = `${gold} gold · ${food} food · 1 Golden Icon` + (p.lootGood ? ` · 2 ${ITEMS[p.lootGood].name}` : '');
        report = `You stormed ${p.name}! The walls are broken and the ${oldName} banner is down. Loot: ${gold} gold, ${food} food, 1 Golden Icon` +
          (p.lootGood ? `, 2 ${ITEMS[p.lootGood].name}` : '') + '.' +
          (shareTotal > 0 ? ` You shared ${shareTotal} gold of the plunder with ${shareParts.join(' and ')}.` : '') +
          (prisoners ? ` ${prisoners} ${prisoners === 1 ? 'prisoner' : 'prisoners'} taken.` : '') +
          (c.dead + c.wounded > 0 ? ` You lost ${casText(c)}.` : ' You lost no one.') +
          (reliefNotes.length ? ` ${reliefNotes.join('; ')}.` : '');
        const done = [...bountyNotes, ...noteProgress(null, null, 'capital')];
        const xp = xpRow(40 + enemySlain * 5);
        if (done.length) report += ` ${done.join(' ')}`;
        const takenNames = takenIds.map((id) => byId.get(id).name);
        if (!isCap) report += ` ${p.name} is yours, but ${oldShort} still holds its other lands.`;
        if (isCap) {
          if (takenNames.length) report += ` All of ${oldShort}'s other towns and villages are yours too: ${takenNames.join(', ')}.`;
          report += ` The ${oldShort} kingdom is broken: its war parties disband.`;
          if (allCapitalsOwned()) report += ` All ${places.filter((p) => p.capital).length} capitals are yours. The war is won!`;
        }
        rows.push(menRow(c));
        rows.push(foeRow(prisoners));
        if (isCap) rows.push({ label: 'Diplomacy', value: `${oldShort}: conquered · its war parties disband` });
        else rows.push({ label: 'Town', value: `${p.name} taken for the Grey` });
        if (reliefRows.length) rows.push({ label: 'Relief', value: reliefRows.join(' · ') });
        if (myAidRows.length) rows.push({ label: 'Your allies', value: myAidRows.join(' · ') });
        if (shareTotal > 0) rows.push({ label: 'Loyalty', value: `${shareTotal} gold shared · ${shareParts.join(' · ')}` });
        rows.push({ label: 'Loot', value: loot });
        if (prisoners) rows.push({ label: 'Prisoners', value: `${prisoners} ${prisoners === 1 ? 'man' : 'men'} · sell them in one of your towns` });
        if (done.length) rows.push({ label: 'Rewards', value: done.join(' ') });
        rows.push(xp);
        const compXp = companionBattleXp(enemySlain);
        if (compXp.length) { rows.push({ label: 'Companions', value: compXp.join(' · ') }); report += ` Companions: ${compXp.join('; ')}.`; }
      } else {
        // Driven back from the walls: the garrison keeps the castle.
        const c = applyCasualties(retreat ? 0.1 : 0.2);
        for (const w of (fight.allyAidIds || []).map((id) => warbands().find((q) => q.id === id)).filter((w) => w && w.alive)) {
          const before = enemyTotal(w);
          const loss = Math.min(before, Math.max(1, Math.ceil(before * 0.15)));
          w.troops = loseFromTroops(w.troops, loss);
          if (enemyTotal(w) <= 0) scatterWarband(w);
          else syncEnemyVisual(w);
        }
        for (const w of fightAid(fight)) w.aidId = null;
        const goldLost = Math.min(army.gold, retreat ? 15 : 35);
        army.gold -= goldLost;
        let freed = 0;
        if (!retreat) {
          freed = army.prisoners;
          army.prisoners = 0;
        }
        // The dead are taken from the garrison first, then from any war parties that aided it.
        let slainLeft = enemySlain;
        if (slainLeft > 0) {
          const loss = Math.max(0, Math.min(slainLeft, garrisonTotal(p) - 1));
          loseFromGarrison(p, loss);
          slainLeft -= loss;
        }
        for (const w of fightAid(fight)) {
          if (slainLeft <= 0) break;
          const loss = Math.min(enemyTotal(w), slainLeft);
          w.troops = loseFromTroops(w.troops, loss);
          slainLeft -= loss;
          if (enemyTotal(w) <= 0) scatterWarband(w);
          else syncEnemyVisual(w);
        }
        pushAwayFrom(p, 16);
        const dipNote = bumpRelation(p.owner, -DIPLOMACY_RULES.warDefeatLoss);
        report = retreat
          ? `You fell, and your men pulled you back from the walls of ${p.name}.${lostSentence(c, goldLost)}${dipNote}`
          : `You were driven back from the walls of ${p.name}.${lostSentence(c, goldLost, freed ? `${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} broke free` : '')}${dipNote}`;
        rows.push(menRow(c));
        rows.push(foeRow(0));
        rows.push({ label: 'Lost', value: `${goldLost} gold` + (freed ? ` · ${freed} ${freed === 1 ? 'prisoner' : 'prisoners'} freed` : '') });
      }
      lastReport = report;
      pendingReport = report;
      save();
      return { result, rows, report };
    }

    // ----- Tournament: rounds of duels in one of your towns.
    if (fight.type === 'tournament') {
      const p = byId.get(fight.placeId);
      const rounds = Math.max(1, Math.floor(fight.rounds || TOURNAMENT_ROUNDS));
      const round = clamp(Math.floor(fight.round || 1), 1, rounds);
      const place = p ? p.name : 'the town';
      const grand = !!fight.grand;
      const coronation = !!fight.coronation;
      const foreign = !!(p && p.owner !== PLAYER_FACTION);
      const prize = fight.prize || (grand ? GRAND_TOURNAMENT.prize : TOURNAMENT_PRIZE);
      // The feast follows the last round of a grand tournament, win or lose. A coronation
      // feast only follows a win: the games are called off if the king is knocked out.
      const startFeast = () => {
        const guests = (fight.guests && fight.guests.length ? fight.guests : grandGuests().accepted).slice();
        feast = { placeId: fight.placeId, guests, greeted: {}, coronation };
      };
      const feastNote = () => {
        if (!grand || !feast) return '';
        const names = feast.guests.map((id) => (letterChar(id) || {}).name).filter(Boolean);
        return feast.coronation
          ? ` The coronation feast is under way in the great hall: ${names.join(', ')}. Stay in ${place}, greet the kings, and end the feast to crown Owen Grayson.`
          : ` The feast is under way in the great hall: ${names.join(', ')}. Stay in ${place} to speak with every guest.`;
      };
      if (result === 'victory') {
        if (round < rounds) {
          if (tournament && tournament.placeId === fight.placeId) tournament.round = round + 1;
          const xp = xpRow(15 + round * 10);
          report = `You won round ${round} of ${rounds} of the ${coronation ? 'coronation games' : grand ? 'grand tournament' : 'tournament'} at ${place}! Next: round ${round + 1}.`;
          rows.push({ label: 'Tournament', value: `Round ${round} of ${rounds} won` });
          rows.push(xp);
        } else {
          army.gold += prize;
          tournament = null;
          if (grand) startFeast();
          const xp = xpRow(grand ? 100 : 60);
          if (foreign) {
            const note = bumpRelation(p.owner, RIVAL_EVENT_RULES.tournamentFavour);
            report = `You won the tournament at ${place}! You were the last fighter standing in the free-for-all and take the prize of ${prize} gold. ${p.factionDef.leader} honours you before the crowd; favour with ${p.factionDef.short} is now ${dip[p.owner].relation} (+${RIVAL_EVENT_RULES.tournamentFavour}).${note}`;
            rows.push({ label: 'Tournament', value: `Champion of ${place}` });
            rows.push({ label: 'Prize', value: `${prize} gold` });
            rows.push({ label: 'Favour', value: `${p.factionDef.short}: +${RIVAL_EVENT_RULES.tournamentFavour}` });
          } else {
            report = coronation
              ? `You won the coronation games at ${place}! You were the last fighter standing in the free-for-all and take the prize of ${prize} gold.${feastNote()}`
              : `You won the ${grand ? 'grand ' : ''}tournament at ${place}! You were the last fighter standing in the free-for-all and take the prize of ${prize} gold.${feastNote()}`;
            rows.push({ label: 'Tournament', value: `Champion of ${place}` });
            rows.push({ label: 'Prize', value: `${prize} gold` });
            if (feast) rows.push({ label: 'Feast', value: `${feast.guests.length} guests in the great hall` });
          }
          rows.push(xp);
          sfxc('coin');
        }
        const compXp = companionBattleXp(round >= rounds ? enemySlain + 4 : Math.max(2, enemySlain));
        if (compXp.length) rows.push({ label: 'Companions', value: compXp.join(' · ') });
        if (p) atTown = p;
      } else {
        tournament = null;
        if (grand && !coronation) startFeast();
        if (coronation) {
          report = `You were knocked out in round ${round} of the coronation games at ${place}. The games are called off, but the peace holds. Ride back to ${place} and hold them again when you are ready.`;
          rows.push({ label: 'Coronation games', value: `Called off in round ${round} of ${rounds}` });
        } else {
          report = foreign
            ? `You were knocked out in round ${round} of the tournament at ${place}. The entry fee is lost.`
            : `You were knocked out in round ${round} of the ${grand ? 'grand ' : ''}tournament at ${place}. The entry fee is lost.${feastNote()}`;
          rows.push({ label: 'Tournament', value: `Out in round ${round} of ${rounds}` });
          if (feast) rows.push({ label: 'Feast', value: `${feast.guests.length} guests in the great hall` });
        }
        if (p) atTown = p;
      }
      lastReport = report;
      pendingReport = report;
      save();
      return { result, rows, report };
    }

    lastReport = report;
    pendingReport = report;
    save();
    return { result, rows, report };
  }

  // Experience row for a battle result card. A royal academy raises the experience earned.
  function xpRow(xp) {
    const gain = Math.max(1, Math.round(xp * (1 + bestOwnedEffect('academy', 'xpBonus'))));
    const lv = addXp(gain);
    return {
      label: 'Experience',
      value: `+${gain} XP` + (lv ? ` · level ${skills.level}! +${lv} skill point${lv === 1 ? '' : 's'}` : ''),
    };
  }

  // ---------------------------------------------------------- Siege camp, tournaments and fiefs
  // A town you are besieging keeps its camp state in siegeOp. Each new day the camp moves
  // closer to ready; then you storm the castle with the engine you built.
  function doStartSiege(method) {
    const p = openPanelFor;
    const M = SIEGE_METHODS[method];
    if (!p || !M || p.owner === PLAYER_FACTION || p.kind !== 'town') return false;
    if (!atWarWithGrey(p.owner)) { townSay('You are not at war with that kingdom.'); return false; }
    if (healthyTroops() < 1) { townSay('You need at least 1 fit troop to fight.'); return false; }
    if (siegeOp && siegeOp.placeId !== p.id) {
      const other = byId.get(siegeOp.placeId);
      townSay(`Your siege camp is already at ${other ? other.name : 'another town'}. Call it off first or storm that town.`);
      return false;
    }
    if (siegeOp && siegeOp.placeId === p.id) return false;
    const cut = companionSiegeCut(M.days);
    const days = Math.max(COMPANION_RULES.engineerMinDays, M.days - cut);
    siegeOp = { placeId: p.id, method, daysLeft: days, totalDays: days };
    // War parties of the castle's kingdom ride to defend it.
    for (const ep of enemyParties) {
      if (!ep.alive || ep.faction !== p.owner || ep.state === 'siege') continue;
      if (ep.aidId && ep.aidId !== p.id) continue;
      if (Math.hypot(ep.x - p.x, ep.z - p.z) <= CAPITAL_AID_RANGE) ep.aidId = p.id;
    }
    // Your own lords close by ride to join your siege. A sullen lord stays home.
    const joining = [];
    const staying = [];
    for (const ap of allyParties) {
      if (!ap.alive || ap.aidId) continue;
      if (Math.hypot(ap.x - p.x, ap.z - p.z) <= CAPITAL_AID_RANGE) {
        if (loyaltyOf(ap.id) < LORD_LOYALTY_RULES.lowLoyalty) { staying.push(ap.name); continue; }
        ap.siegeAidId = p.id;
        ap.order = null;
        joining.push(ap.name);
      }
    }
    const eng = companionTalentId('engineer');
    const msg = `Your men begin building a ${M.name} at ${p.name}. It will be ready in ${days} ${days === 1 ? 'day' : 'days'}.` +
      (cut > 0 && eng ? ` ${COMPANIONS[eng].name} saves ${cut} ${cut === 1 ? 'day' : 'days'} on the work.` : '') +
      (joining.length ? ` ${joining.join(' and ')} ride${joining.length === 1 ? 's' : ''} to join your siege.` : '') +
      (staying.length ? ` ${staying.join(' and ')} ${staying.length === 1 ? 'stays' : 'stay'} home: loyalty is too low.` : '') +
      (p.owner ? ` ${(FACTIONS[p.owner] || fallbackFaction).short} war parties ride to defend the castle.` : '');
    sfxc('bell');
    townSay(msg);
    showToast(msg);
    save();
    updateLabelStates();
    renderTownPanel();
    return true;
  }
  function doCancelSiege() {
    const p = openPanelFor;
    if (!siegeOp || !p || siegeOp.placeId !== p.id) return false;
    for (const ap of allyParties) ap.siegeAidId = null;
    for (const ep of enemyParties) if (ep.aidId === p.id) ep.aidId = null;
    siegeOp = null;
    townSay(`You called off the siege of ${p.name}.`);
    sfxc('click');
    save();
    renderTownPanel();
    updateLabelStates();
    return true;
  }
  // Hold a tournament in one of your towns: three rounds of duels for a prize.
  function doStartTournament() {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town') return false;
    if (tournament) {
      const other = byId.get(tournament.placeId);
      townSay(`A tournament is already under way at ${other ? other.name : 'another town'}.`);
      return false;
    }
    if (army.gold < TOURNAMENT_ENTRY) { townSay(`The entry fee is ${TOURNAMENT_ENTRY} gold. You have ${army.gold}.`); return false; }
    army.gold -= TOURNAMENT_ENTRY;
    tournament = { placeId: p.id, round: 1, grand: false, rounds: TOURNAMENT_ROUNDS, prize: TOURNAMENT_PRIZE, guests: [] };
    townSay(`A tournament is called at ${p.name}! The entry fee of ${TOURNAMENT_ENTRY} gold is paid. Fight in the fighting pit: two melee rounds, then a free-for-all. The last fighter standing is champion and wins ${TOURNAMENT_PRIZE} gold.`);
    sfxc('horn');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }
  // Who comes to a grand tournament at Grey City: your own lords and captain, and for every
  // kingdom at peace (or allied) its king, its lady (if not yet married) and the captain of
  // its castle. A kingdom at war with the Grey sends no one.
  function grandGuests() {
    const accepted = ['noah', 'amin', 'aldric'];
    const declined = [];
    for (const f of DIP_FACTIONS) {
      const d = dip[f];
      const F = FACTIONS[f];
      if (!d || !F || d.status === 'conquered') continue;
      if (d.status === 'war') { declined.push({ faction: f, name: rulerName(f) }); continue; }
      const C = COURTS[f] || {};
      const kid = kingIdFor(f);
      if (kid && LETTER_CHARACTERS[kid]) accepted.push(kid);
      if (C.ladyId && LETTER_CHARACTERS[C.ladyId] && court[f] && court[f].status !== 'married') accepted.push(C.ladyId);
      for (const id of Object.keys(LETTER_CHARACTERS)) {
        const G = LETTER_CHARACTERS[id];
        if (G.role === 'keep' && G.faction === f) accepted.push(id);
      }
    }
    return { accepted, declined };
  }
  // Plan a grand tournament at Grey City: five rounds, guests from every kingdom at peace,
  // a bigger prize and a feast in the great hall afterwards.
  function doStartGrandTournament() {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || p.id !== 'grey-city') return false;
    if (tournament) {
      const other = byId.get(tournament.placeId);
      townSay(`A tournament is already under way at ${other ? other.name : 'another town'}.`);
      return false;
    }
    if (feast) { townSay('A feast is already under way. End it before you plan another grand tournament.'); return false; }
    if (army.gold < GRAND_TOURNAMENT.cost) { townSay(`Planning a grand tournament costs ${GRAND_TOURNAMENT.cost} gold. You have ${army.gold}.`); return false; }
    army.gold -= GRAND_TOURNAMENT.cost;
    const g = grandGuests();
    tournament = { placeId: p.id, round: 1, grand: true, rounds: GRAND_TOURNAMENT.rounds, prize: GRAND_TOURNAMENT.prize, guests: g.accepted };
    const names = g.accepted.map((id) => (letterChar(id) || {}).name).filter(Boolean);
    const no = g.declined.map((x) => `${x.name} of ${FACTIONS[x.faction].short}`);
    townSay(`A grand tournament is called at ${p.name}! Messengers ride to every kingdom. Guests: ${names.join(', ')}.${no.length ? ` No answer from ${no.join(', ')}: they are at war with the Grey.` : ''} Five rounds in the fighting pit, then a feast in the great hall. The champion wins ${GRAND_TOURNAMENT.prize} gold.`);
    sfxc('horn');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }
  // Who comes to the coronation games at Grey City: your own lords and captain, and the
  // kings, ladies and castle captains of every kingdom, conquered or not.
  function coronationGuests() {
    const accepted = ['noah', 'amin', 'aldric'];
    for (const f of DIP_FACTIONS) {
      const C = COURTS[f] || {};
      const kid = kingIdFor(f);
      if (kid && LETTER_CHARACTERS[kid] && !accepted.includes(kid)) accepted.push(kid);
      if (C.ladyId && LETTER_CHARACTERS[C.ladyId] && court[f] && court[f].status !== 'married' && !accepted.includes(C.ladyId)) accepted.push(C.ladyId);
      for (const id of Object.keys(LETTER_CHARACTERS)) {
        const G = LETTER_CHARACTERS[id];
        if (G.role === 'keep' && G.faction === f && !accepted.includes(id)) accepted.push(id);
      }
    }
    return { accepted, declined: [] };
  }
  // Hold the coronation games at Grey City: the last chapter of the campaign.
  function doStartCoronation() {
    const p = openPanelFor;
    if (!p || p.owner !== PLAYER_FACTION || p.kind !== 'town' || p.id !== 'grey-city') return false;
    if (!allCapitalsOwned() || !finale.started || finale.done) return false;
    if (!finaleReady()) {
      townSay(`The Grey must keep the peace for ${FINALE_RULES.peaceDays} days first. ${finale.peaceDays} of ${FINALE_RULES.peaceDays} days so far.`);
      return false;
    }
    if (tournament) {
      const other = byId.get(tournament.placeId);
      townSay(`A tournament is already under way at ${other ? other.name : 'another town'}.`);
      return false;
    }
    if (feast) { townSay('A feast is already under way. End it before you plan another tournament.'); return false; }
    const g = coronationGuests();
    tournament = { placeId: p.id, round: 1, grand: true, coronation: true, rounds: FINALE_RULES.rounds, prize: FINALE_RULES.prize, guests: g.accepted };
    const names = g.accepted.map((id) => (letterChar(id) || {}).name).filter(Boolean);
    townSay(`The coronation games are called at ${p.name}! Messengers ride to every kingdom. Guests: ${names.join(', ')}. Five rounds in the fighting pit, then the coronation feast in the great hall. The champion wins ${FINALE_RULES.prize} gold and is crowned before every king.`);
    sfxc('horn');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }
  // The true ending: the coronation feast is over and the kings of the realm have paid respect.
  function triggerFinaleEnding() {
    if (!allCapitalsOwned() || finale.done) return false;
    finale.done = true;
    finale.endedDay = day;
    winShown = true;
    addChronicleNote('The coronation feast ends. The kings of the realm bow to Owen Grayson, King of the Grey. The realm is at peace.');
    updateHud();
    showWin('crowned');
    save();
    return true;
  }
  // End the feast after a grand tournament. The guests ride home. After a coronation feast
  // the true ending plays.
  function doEndFeast() {
    const p = openPanelFor;
    if (!feast || !p || feast.placeId !== p.id) return false;
    const wasCoronation = !!feast.coronation;
    feast = null;
    if (talk.open) closeTalk();
    townSay('The feast ends and the guests ride home.');
    sfxc('click');
    save();
    renderTownPanel();
    updateHud();
    if (wasCoronation) triggerFinaleEnding();
    return true;
  }
  function doTournamentFight() {
    const p = openPanelFor;
    if (!p || !tournament || tournament.placeId !== p.id || !opts.onBattle) return false;
    const grand = !!tournament.grand;
    const fight = {
      type: 'tournament', placeId: p.id, placeName: p.name, round: tournament.round,
      rounds: tournament.rounds || TOURNAMENT_ROUNDS, foeFaction: tournament.foreign || 'atland',
      prize: tournament.prize || TOURNAMENT_PRIZE, grand,
      coronation: !!tournament.coronation,
      guests: grand && tournament.guests ? [...tournament.guests] : [],
    };
    sfxc('horn');
    exit();
    opts.onBattle(fight);
    return true;
  }
  // Enter a tournament held at a rival capital while at peace. Three rounds in the
  // fighting pit; the champion takes the prize and favour with the host kingdom.
  function doEnterRivalTournament() {
    const p = openPanelFor;
    if (!p || p.owner === PLAYER_FACTION) return false;
    const ev = rivalEventAt(p);
    const R = RIVAL_EVENT_RULES;
    if (!ev || ev.kind !== 'tournament') { townSay('No tournament is being held here.'); return false; }
    if (atWarWithGrey(p.owner)) { townSay(`You are at war with ${p.factionDef.short}.`); return false; }
    if (tournament) {
      const other = byId.get(tournament.placeId);
      townSay(`A tournament is already under way at ${other ? other.name : 'another town'}.`);
      return false;
    }
    if (army.gold < R.tournamentEntry) { townSay(`The entry fee is ${R.tournamentEntry} gold. You have ${army.gold}.`); return false; }
    army.gold -= R.tournamentEntry;
    tournament = { placeId: p.id, round: 1, grand: false, rounds: R.tournamentRounds, prize: R.tournamentPrize, guests: [], foreign: p.owner };
    townSay(`You enter the tournament at ${p.name}! Entry ${R.tournamentEntry} gold is paid. ${R.tournamentRounds} rounds in the fighting pit; the champion wins ${R.tournamentPrize} gold and +${R.tournamentFavour} favour with ${p.factionDef.short}.`);
    sfxc('horn');
    save();
    renderTownPanel();
    updateHud();
    return true;
  }
  // A letter to a lord to tell him that a land is his. It rides by courier like any
  // other letter, and the lord's reply comes back the next day.
  function queueFiefLetter(p, ap, old = null) {
    if (!letterChar(ap.id)) return null;
    const what = p.kind === 'town' ? (p.capital ? 'capital' : 'city') : 'village';
    const head = `To ${ap.name},\n\n`;
    const from = old
      ? `Know that ${p.name} passes from ${old.name} into your keeping. `
      : `Know that I have granted you ${p.name}. `;
    const body = `${head}${from}The ${what} is yours to rule, to tax and to defend. Its people look to you now, and I look to you to keep them safe and their fields worked.\n\nHold it well. See that its rents reach your hall and its watch fires stay lit. I will ride by when I can.\n\n${PLAYER_SIGN}`;
    return addLetter({
      from: 'player', to: ap.id, sentDay: day, arriveDay: day + LETTER_RULES.travelDays,
      kind: 'outgoing', topic: 'fief', placeId: p.id,
      subject: `The grant of ${p.name}`, body,
      faction: PLAYER_FACTION, arrived: false, delivered: true, read: true,
    });
  }
  // Give a land you own to one of your lords. If another lord held it, he loses it and
  // his loyalty falls. The new holder gains loyalty, and a letter tells him of the grant.
  function awardPlace(p, ap) {
    const L = LORD_LOYALTY_RULES;
    const old = lordOf(p);
    if (old && old.id === ap.id) return { ok: false, msg: `${ap.name} already holds ${p.name}.` };
    let oldLv = null;
    if (old) oldLv = adjustLoyalty(old.id, -L.revokeLoss);
    p.lord = ap.id;
    const lv = adjustLoyalty(ap.id, L.grantGain);
    const letter = queueFiefLetter(p, ap, old);
    let msg = old
      ? `${p.name} passes from ${old.name} to ${ap.name}, his to tax and care for.`
      : `${p.name} is granted to ${ap.name}. It is his to tax and care for.`;
    if (oldLv != null) msg += ` ${old.name}'s loyalty falls to ${oldLv}/100.`;
    if (lv != null) msg += ` ${ap.name}'s loyalty rises to ${lv}/100.`;
    if (letter) msg += ` A letter rides to ${ap.name} to tell him of it.`;
    return { ok: true, msg, old, lv };
  }
  // Take a granted land back into your own hands. Returns the message for the player.
  function revokePlace(p) {
    const L = LORD_LOYALTY_RULES;
    const old = lordOf(p);
    p.lord = null;
    const lv = old ? adjustLoyalty(old.id, -L.revokeLoss) : null;
    let msg = `${p.name} is taken back into your own hands${old ? ` from ${old.name}` : ''}.`;
    if (lv != null) {
      msg += ` His loyalty falls to ${lv}/100`;
      msg += lv <= L.leaveAt ? ' — he will leave your service unless you win him back.'
        : lv < L.lowLoyalty ? ' — he is sullen and will take no risks on his own.'
          : lv < L.start ? ' — he is cool toward you.' : '.';
    }
    return msg;
  }
  // Grant any settlement you own, village or city, to a lord, or take it back. A granted
  // fief is his to tax and care for; in return his war party grows a little each day.
  function doGrantVillage(placeId, lordId) {
    const p = byId.get(placeId);
    const ap = allyParties.find((a) => a.id === lordId);
    if (!p || p.owner !== PLAYER_FACTION || !ap) return false;
    const res = awardPlace(p, ap);
    if (!res.ok) {
      if (openPanelFor === p) townSay(res.msg);
      else showToast(res.msg);
      return false;
    }
    sfxc('good');
    if (openPanelFor === p) townSay(res.msg);
    else showToast(res.msg);
    save();
    renderTownPanel();
    updateHud();
    if (realmOpen) renderRealmPanel();
    return true;
  }
  function doRevokeVillage(placeId) {
    const p = byId.get(placeId);
    if (!p || !p.lord || p.owner !== PLAYER_FACTION) return false;
    const msg = revokePlace(p);
    sfxc('click');
    if (openPanelFor === p) townSay(msg);
    else showToast(msg);
    save();
    renderTownPanel();
    updateHud();
    if (realmOpen) renderRealmPanel();
    return true;
  }

  // ---------------------------------------------------------- Realm panel
  // One list of every land the Grey holds: village, city or capital. You can award a
  // land to one of your lords from here, or take it back. Each award sends him a letter.
  function renderRealmPanel() {
    if (!$realmList) return;
    const L = LORD_LOYALTY_RULES;
    const lands = places.filter((p) => p.owner === PLAYER_FACTION);
    const mine = lands.filter((p) => !p.lord).length;
    const granted = lands.length - mine;
    if ($realmInfo) {
      $realmInfo.textContent = `The Grey holds ${lands.length} ${lands.length === 1 ? 'land' : 'lands'}: ${mine} in your own hands and ${granted} granted to your lords. Award a land to a lord and a letter goes to him by courier; his loyalty rises by ${L.grantGain}.`;
    }
    let html = '<div class="realm-lords">';
    for (const ap of allyParties) {
      const fiefs = fiefsOf(ap.id).length;
      html += `<span class="realm-lord"><b>${escHtml(ap.name)}</b> · loyalty ${loyaltyOf(ap.id)}/100 · ${fiefs} ${fiefs === 1 ? 'fief' : 'fiefs'}</span>`;
    }
    html += '</div>';
    if (!lands.length) {
      html += '<div class="town-note">You hold no lands.</div>';
    } else {
      const rank = (p) => (p.kind === 'village' ? 0 : p.capital ? 2 : 1);
      const sorted = lands.slice().sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
      for (const p of sorted) {
        const holder = lordOf(p);
        const what = p.kind === 'town' ? (p.capital ? 'Capital' : 'City') : 'Village';
        const tax = SETTLEMENT_RULES[p.kind].tax;
        html += '<div class="dip-card realm-card">';
        html += `<div class="letter-head"><span class="dip-name">${escHtml(p.name)}</span><span class="dip-badge ${holder ? 'alliance' : 'peace'}">${holder ? escHtml(holder.name) : 'Your land'}</span></div>`;
        html += `<div class="letter-meta">${what} · tax ${tax} gold a day · ${holder ? `goes to ${escHtml(holder.name)}` : 'goes to you'}</div>`;
        html += '<div class="town-row">';
        if (holder) {
          html += `<button class="act-btn" type="button" data-realm="revoke" data-place="${p.id}">Take back ${escHtml(p.name)} <em>loyalty −${L.revokeLoss}</em></button>`;
        }
        for (const ap of allyParties) {
          const holds = !!holder && holder.id === ap.id;
          const loyal = loyaltyOf(ap.id);
          const next = Math.min(L.max, loyal + L.grantGain);
          html += `<button class="act-btn" type="button" data-realm="award" data-place="${p.id}" data-lord="${ap.id}"${holds ? ' disabled' : ''}>Award to ${escHtml(ap.name)} <em>${holds ? 'holds it' : `loyalty ${loyal} → ${next}`}</em></button>`;
        }
        html += '</div></div>';
      }
    }
    $realmList.innerHTML = html;
    if ($realmStatus) $realmStatus.textContent = realmMsg;
  }
  function openRealm() {
    if (!active || pausedOpen || openPanelFor || ordersFor || partyOpen || winOpen || defeatOpen || diplomacyOpen || lettersOpen || summaryOpen || talk.open) return false;
    realmOpen = true;
    realmMsg = '';
    sfxc('page');
    $realmPanel.classList.remove('hidden');
    renderRealmPanel();
    updateHud();
    return true;
  }
  function closeRealm() {
    if (!realmOpen) return false;
    realmOpen = false;
    realmMsg = '';
    sfxc('click');
    $realmPanel.classList.add('hidden');
    updateHud();
    return true;
  }
  function doRealmAward(placeId, lordId) {
    const p = byId.get(placeId);
    const ap = allyParties.find((a) => a.id === lordId);
    if (!p || p.owner !== PLAYER_FACTION || !ap) return false;
    const res = awardPlace(p, ap);
    realmMsg = res.msg;
    if (res.ok) {
      sfxc('good');
      showToast(res.msg);
      save();
    }
    renderRealmPanel();
    if (openPanelFor) renderTownPanel();
    updateHud();
    return res.ok;
  }
  function doRealmRevoke(placeId) {
    const p = byId.get(placeId);
    if (!p || !p.lord || p.owner !== PLAYER_FACTION) return false;
    const msg = revokePlace(p);
    realmMsg = msg;
    sfxc('click');
    showToast(msg);
    save();
    renderRealmPanel();
    if (openPanelFor) renderTownPanel();
    updateHud();
    return true;
  }

  function startBattleFromTown(type) {
    const p = openPanelFor;
    if (!p || !opts.onBattle) return;
    if (type !== 'defend' && p.owner === PLAYER_FACTION) return;
    if (type !== 'defend' && !atWarWithGrey(p.owner)) {
      townSay(`You are ${dipStatus(p.owner) === 'alliance' ? 'allied with' : 'at peace with'} ${p.factionDef.short}. Declare war in the Diplomacy panel first.`);
      return;
    }
    if (type === 'raid' && isRaided(p)) return;
    if (healthyTroops() < 1) { townSay('You need at least 1 fit troop to fight.'); return; }
    let fight;
    if (type === 'defend') {
      // Hold the castle against the lord camped outside the walls.
      const ep = enemyParties.find((e) => e.alive && e.state === 'siege' && e.targetId === p.id);
      if (!ep) { townSay('No enemy is at the gates.'); return; }
      const defenceAid = aidersFor(p.id);
      fight = {
        type: 'siege', side: 'defend', placeId: p.id, placeName: p.name, placeFaction: p.faction,
        foeFaction: ep.faction, foeTroops: { ...ep.troops }, partyId: ep.id, partyName: ep.name,
        aidIds: defenceAid.map((a) => a.id),
      };
    } else if (type === 'siege') {
      // Storm the enemy town's castle with the engine your camp has built.
      if (!siegeOp || siegeOp.placeId !== p.id) { townSay('Build a siege engine here first.'); return; }
      if (siegeOp.daysLeft > 0) {
        townSay(`Your ${SIEGE_METHODS[siegeOp.method].name} is not ready yet. It needs ${siegeOp.daysLeft} more ${siegeOp.daysLeft === 1 ? 'day' : 'days'}.`);
        return;
      }
      const relief = capitalAid(p).filter((w) => !w.ally);
      const myAid = allyParties.filter((a) => a.alive && a.siegeAidId === p.id);
      fight = {
        placeId: p.id, placeName: p.name, type: 'siege', side: 'attack', foeFaction: p.owner, placeFaction: p.faction,
        aidIds: relief.map((w) => w.id), allyAidIds: myAid.map((a) => a.id), siegeMethod: siegeOp.method,
      };
    } else {
      fight = { placeId: p.id, placeName: p.name, type: 'raid', foeFaction: p.owner };
    }
    // Leave the map fully before the battle starts, so map taps and labels do not
    // keep working behind the battle screen.
    sfxc('horn');
    exit();
    opts.onBattle(fight);
  }

  // Drive off a warband that is raiding a village you stand in: a field battle on the spot.
  function driveOffRaiders() {
    const p = openPanelFor;
    if (!p || !opts.onBattle) return;
    const ep = enemyParties.find((e) => e.alive && e.state === 'raid' && (e.raidId === p.id || e.targetId === p.id));
    if (!ep) { townSay('No raiders are at this village.'); return; }
    if (healthyTroops() < 1) { townSay('You need at least 1 fit troop to fight.'); return; }
    startBattleFromParty(ep);
  }

  function setDestination(x, z, town = null) {
    dest = { x: clamp(x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX), z: clamp(z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ), town, party: null };
    atTown = null;
    party.moving = true;
    const scale = town ? town.radius + 0.35 : 2.0;
    destRing.scale.setScalar(scale);
    destRing.position.set(dest.x, 0.09, dest.z);
    destRing.visible = true;
    updateHud();
    updateLabelStates();
  }

  function travelTo(place) {
    const p = typeof place === 'string' ? byId.get(place) : place;
    if (!active || !p || mapBlocked()) return;
    if (!party.moving && atTown === p) {
      openTown(p);
      return;
    }
    setDestination(p.x, p.z, p);
    sfxc('click');
  }

  function travelToPoint(x, z) {
    if (!active || mapBlocked()) return;
    setDestination(x, z, null);
    sfxc('click');
  }

  function advanceTime(dt) {
    dayTime += dt / DAY_LENGTH;
    if (dayTime >= 1) {
      dayTime -= 1;
      day += 1;
      onNewDay();
    }
  }

  // ---------- Small events on the map
  // A little happens between the big wars. Now and then one small event happens: a village
  // fire, a good harvest, a letter from a lady, a lord asking for help against raiders, or
  // a captured merchant who pays for his freedom.
  function rollSmallEvent(forceKind = null) {
    const R = SMALL_EVENT_RULES;
    if (!forceKind) {
      if (day < R.firstDay) return null;
      if (lastSmallEventDay > 0 && day < lastSmallEventDay + R.cooldownDays) return null;
      if (Math.random() >= R.chance) return null;
    }
    const ownVillages = greyVillages();
    const unraided = places.filter((p) => p.kind === 'village' && !isRaided(p));
    const ladyOptions = DIP_FACTIONS.filter((f) => {
      const L = ladyCharFor(f);
      const d = dip[f];
      return L && LETTER_CHARACTERS[L] && court[f] && court[f].status !== 'married' && d && d.status !== 'conquered';
    });
    const raiderFoes = enemyParties.filter((e) => (e.role === 'raider' || e.role === 'outlaw') && e.faction && atWarWithGrey(e.faction));
    const aidLords = allyParties.filter((ap) => lordLoyalty[ap.id] && loyaltyOf(ap.id) >= LORD_LOYALTY_RULES.lowLoyalty);
    const canAid = aidLords.length > 0 && ownVillages.length > 0 && raiderFoes.length > 0;
    const kinds = [];
    if (unraided.length) kinds.push('fire');
    if (ownVillages.some((p) => !isRaided(p))) kinds.push('harvest');
    if (ladyOptions.length) kinds.push('lady');
    if (canAid) kinds.push('aid');
    kinds.push('merchant');
    const kind = forceKind && kinds.includes(forceKind) ? forceKind : kinds[Math.floor(Math.random() * kinds.length)];
    lastSmallEventDay = day;
    if (kind === 'fire') {
      const pool = places.filter((p) => p.kind === 'village' && !isRaided(p));
      const v = pool[Math.floor(Math.random() * pool.length)];
      v.raidedDay = day;
      const own = v.owner === PLAYER_FACTION;
      return {
        kind,
        text: `Fire broke out in ${v.name}. ${own ? 'Stores were lost and its tax stops until it recovers' : 'Its stores were lost and the village will recover'} in ${RAID_RECOVERY_DAYS} days.`,
      };
    }
    if (kind === 'harvest') {
      const pool = ownVillages.filter((p) => !isRaided(p));
      const v = pool[Math.floor(Math.random() * pool.length)];
      addFood('grain', R.harvestGrain);
      return { kind, text: `Good harvest at ${v.name}! The village sends ${R.harvestGrain} Grain to your stores.` };
    }
    if (kind === 'lady') {
      const f = ladyOptions[Math.floor(Math.random() * ladyOptions.length)];
      const id = ladyCharFor(f);
      const C = LETTER_CHARACTERS[id];
      const F = FACTIONS[f] || fallbackFaction;
      const lines = [
        `My lord,\n\nThe days are long and the court is quiet. I found myself thinking of the Grey, and of the rider who came to our gate. I hope this letter finds you in good health.\n\n${C.name}`,
        `My lord,\n\nI send a few lines to wish you well. The road between our lands is long, but a letter can shorten it. Come and visit us when the wars allow.\n\n${C.name}`,
        `My lord,\n\nA minstrel sang of the Grey last night, and every soul in the hall turned to listen. I thought of you. Write to me when you can.\n\n${C.name}`,
      ];
      addLetter({
        from: id,
        to: 'player',
        sentDay: day,
        arriveDay: day + LETTER_RULES.travelDays,
        kind: 'lady-letter',
        subject: `A letter from ${C.name}`,
        body: lines[Math.floor(Math.random() * lines.length)],
        faction: f,
        delivered: false,
        read: false,
      });
      return { kind, text: `A letter from ${C.name} of ${F.short} is on its way. It will reach you tomorrow.` };
    }
    if (kind === 'aid') {
      const ap = aidLords[Math.floor(Math.random() * aidLords.length)];
      const pool = ownVillages.filter((p) => !isRaided(p));
      const v = pool.length ? pool[Math.floor(Math.random() * pool.length)] : ownVillages[0];
      aidCall = { lordId: ap.id, lordName: ap.name, placeId: v.id, untilDay: day + R.aidDays, reward: R.aidReward };
      return {
        kind,
        text: `${ap.name} asks for help: raiders are burning ${v.name}! Break a raider war band by day ${aidCall.untilDay} and he will pay ${R.aidReward} gold.`,
      };
    }
    const gold = randInt(R.merchantGoldMin, R.merchantGoldMax);
    army.gold += gold;
    return { kind: 'merchant', text: `Your riders caught a merchant on the road. He paid ${gold} gold for his release.` };
  }

  // A lord's call for help against raiders runs out: the raiders burn the village and the
  // lord loses heart in you.
  function updateAidCall() {
    if (!aidCall || day <= aidCall.untilDay) return '';
    const call = aidCall;
    aidCall = null;
    const v = byId.get(call.placeId);
    let text;
    if (v && v.owner === PLAYER_FACTION && v.kind === 'village' && !isRaided(v)) {
      v.raidedDay = day;
      text = `Raiders burned ${v.name}.`;
    } else {
      text = 'The raiders got away before you could stop them.';
    }
    const ap = allyParties.find((a) => a.id === call.lordId);
    if (ap && lordLoyalty[ap.id]) {
      const lv = adjustLoyalty(ap.id, -SMALL_EVENT_RULES.aidFailLoyaltyLoss);
      text += ` ${ap.name} is disappointed: loyalty now ${lv}/100.`;
    }
    return text;
  }

  // A won field battle against a raider band answers a lord's call for help.
  function noteRaiderAid() {
    if (!aidCall || day > aidCall.untilDay) return null;
    const R = SMALL_EVENT_RULES;
    const call = aidCall;
    aidCall = null;
    army.gold += call.reward;
    let loyal = '';
    const ap = allyParties.find((a) => a.id === call.lordId);
    if (ap && lordLoyalty[ap.id]) {
      const lv = adjustLoyalty(ap.id, R.aidLoyaltyGain);
      loyal = ` ${ap.name} gains ${R.aidLoyaltyGain} loyalty (now ${lv}).`;
    }
    return { gold: call.reward, text: `You answered ${call.lordName}'s call for help. He pays ${call.reward} gold.${loyal}` };
  }

  // Every new day: villages recover, owned towns pay tax and grow their garrison,
  // the troops eat, and any siege of Grey City moves one day closer to the end.
  function onNewDay() {
    const parts = [`Day ${day}.`];
    // 1. Raided villages recover after two days.
    const recovered = [];
    for (const p of places) {
      if (p.raidedDay > 0 && day - p.raidedDay >= RAID_RECOVERY_DAYS) {
        p.raidedDay = 0;
        p.garrison = defaultGarrison(p);
        if (p.owner === PLAYER_FACTION) recovered.push(p.name);
      }
    }
    // 2. Taxes from owned settlements that are not raided.
    let taxes = 0;
    for (const p of places) taxes += taxOf(p);
    if (taxes > 0) {
      army.gold += taxes;
      parts.push(`Taxes +${taxes} gold.`);
    }
    // Royal treasuries pay extra gold each day.
    let royalGold = 0;
    for (const p of places) if (p.owner === PLAYER_FACTION) royalGold += projectEffect(p, 'treasury', 'goldPerDay');
    if (royalGold > 0) {
      army.gold += royalGold;
      parts.push(`Royal treasury +${royalGold} gold.`);
    }
    // Beaten kingdoms pay tribute each day while they recover.
    for (const f of DIP_FACTIONS) {
      const d = dip[f];
      if (!d || d.tributeDaysLeft <= 0) continue;
      if (d.status === 'conquered') { d.tributeDaysLeft = 0; continue; }
      const pay = Math.max(0, Math.floor(d.tributePerDay || 0));
      army.gold += pay;
      d.tributeDaysLeft -= 1;
      if (pay > 0) {
        parts.push(`${FACTIONS[f].short} pays tribute: +${pay} gold` +
          (d.tributeDaysLeft > 0 ? ` (${d.tributeDaysLeft} ${d.tributeDaysLeft === 1 ? 'day' : 'days'} left).` : ' (last day).'));
      }
    }
    // 3. Garrisons grow slowly in owned settlements.
    for (const p of places) {
      if (p.owner !== PLAYER_FACTION || isRaided(p)) continue;
      const rule = SETTLEMENT_RULES[p.kind];
      if (garrisonTotal(p) < garrisonGrowMax(p) && day % rule.growDays === 0) {
        addGarrisonRank(p, 'foot', 0, 1);
      }
    }
    // 3b. A siege camp builds toward its engine; a lord's villages grow his war party.
    if (siegeOp) {
      const sp = byId.get(siegeOp.placeId);
      if (!sp || sp.owner === PLAYER_FACTION || !atWarWithGrey(sp.owner)) {
        for (const ap of allyParties) if (ap.siegeAidId === siegeOp.placeId) ap.siegeAidId = null;
        for (const ep of enemyParties) if (ep.aidId === siegeOp.placeId) ep.aidId = null;
        siegeOp = null;
      } else {
        const M = SIEGE_METHODS[siegeOp.method];
        siegeOp.daysLeft = Math.max(0, siegeOp.daysLeft - 1);
        if (siegeOp.daysLeft > 0) {
          parts.push(`Siege camp at ${sp.name}: ${M.name} ready in ${siegeOp.daysLeft} ${siegeOp.daysLeft === 1 ? 'day' : 'days'}.`);
        } else {
          parts.push(`${M.name} is ready at ${sp.name}! Storm the walls.`);
          sfxc('horn');
        }
      }
    }
    // 3c. Enemy lords at war with the Grey call their banners: their hosts grow toward the
    // size of your party each day, up to HOST_BONUS_CAP, so a long war brings big battles.
    for (const ep of enemyParties) {
      if (!ep.alive || ep.role !== 'lord' || dipStatus(ep.faction) !== 'war') continue;
      const want = hostTroops(ep);
      const wantTotal = want.foot + want.archer + want.rider;
      const now = enemyTotal(ep);
      if (now >= wantTotal) continue;
      const add = Math.min(wantTotal - now, 12);
      const mix = ep.faction === 'atland' ? ['archer', 'rider', 'archer', 'foot']
        : ep.faction === 'sahra' ? ['rider', 'foot', 'rider', 'archer']
        : ['foot', 'rider', 'foot', 'archer'];
      for (let i = 0; i < add; i += 1) ep.troops[mix[i % mix.length]] += 1;
      syncEnemyVisual(ep);
    }
    // 3d. Outlaw bands gather new deserters each day, up to their starting size, so they
    // stay a threat to every kingdom.
    for (const ep of enemyParties) {
      if (!ep.alive || ep.role !== 'outlaw') continue;
      const start = ep.defTroops || {};
      const startTotal = (start.foot || 0) + (start.archer || 0) + (start.rider || 0);
      const add = Math.min(OUTLAW_RULES.growPerDay, Math.max(0, startTotal - enemyTotal(ep)));
      if (add <= 0) continue;
      for (let i = 0; i < add; i += 1) {
        let best = null;
        let bestNeed = 0;
        for (const k of ['foot', 'archer', 'rider']) {
          const need = (start[k] || 0) - (ep.troops[k] || 0);
          if (need > bestNeed) {
            bestNeed = need;
            best = k;
          }
        }
        if (!best) break;
        ep.troops[best] = (ep.troops[best] || 0) + 1;
      }
      syncEnemyVisual(ep);
    }
    // 3f. A boat ordered from a shipwright is finished.
    if (boat.order && day >= boat.order.readyDay) {
      const bp = byId.get(boat.order.portId);
      boat.order = null;
      boat.owned = true;
      boatWarned = false;
      parts.push(`Your new boat is ready${bp ? ` at ${bp.name}` : ''}! You can now sail across the eastern sea to the forest kingdom of Sylvanor.`);
    }
    for (const ap of allyParties) {
      const fiefs = fiefsOf(ap.id);
      if (!fiefs.length) continue;
      for (const f of fiefs) {
        const vRule = SETTLEMENT_RULES.village;
        if (f.owner === PLAYER_FACTION && !isRaided(f) && garrisonTotal(f) < Math.min(vRule.growMax + projectEffect(f, 'palisade', 'growBonus'), garrisonCap(f))) {
          addGarrisonRank(f, 'foot', 0, 1);
        }
      }
      if (ap.alive) {
        const base = ap.defTroops.foot + ap.defTroops.archer + ap.defTroops.rider;
        const cap = base + FIEF_RULES.troopsCap * fiefs.length;
        const now = warbandTotal(ap);
        if (now < cap) {
          const add = Math.min(cap - now, FIEF_RULES.troopsPerDay * fiefs.length);
          const mix = ap.id === 'noah' ? ['foot', 'archer', 'rider'] : ['foot', 'foot', 'rider'];
          for (let i = 0; i < add; i += 1) ap.troops[mix[i % mix.length]] += 1;
          syncEnemyVisual(ap);
        }
      }
    }
    // 3d. Settlement upgrades: work moves on, and finished mills send grain to your party
    // each day. A higher mill level sends more grain.
    for (const p of places) {
      if (!p.build) continue;
      p.build.daysLeft -= 1;
      if (p.build.daysLeft <= 0) {
        const id = p.build.id;
        const P = PROJECT_RULES[id];
        if (P) {
          if (!p.projects) p.projects = {};
          const prev = projectLevel(p, id);
          const want = Math.floor(Number(p.build.level) || 0) || prev + 1;
          const lvl = clamp(Math.max(prev + 1, want), 1, projectMaxLevel(id));
          p.projects[id] = lvl;
          if (p.owner === PLAYER_FACTION) parts.push(`${P.name}${lvl > 1 ? ` level ${lvl}` : ''} finished in ${p.name}.`);
        }
        p.build = null;
      }
    }
    const mills = places.filter((p) => p.owner === PLAYER_FACTION && projectEffect(p, 'mill', 'grainPerDay') > 0);
    if (mills.length) {
      let millGrain = 0;
      for (const p of mills) {
        const g = projectEffect(p, 'mill', 'grainPerDay');
        millGrain += g;
        const have = army.foodStock.grain || 0;
        if (have === 0) army.foodAge.grain = 0;
        army.foodStock.grain = have + g;
      }
      parts.push(`Your ${mills.length === 1 ? 'mill' : 'mills'} at ${mills.map((p) => p.name).join(', ')} ${mills.length === 1 ? 'sends' : 'send'} ${millGrain} grain to your party.`);
    }
    // 3e. Companions come back from carrying letters by hand; lords weigh their loyalty.
    const compDayNotes = updateCompanionsDay();
    if (compDayNotes.length) parts.push(compDayNotes.join(' '));
    const lordDayNotes = updateLordLoyalty();
    if (lordDayNotes.length) parts.push(lordDayNotes.join(' '));
    driftGoodPrices();
    // 4. Food: each kind you carry ages and may spoil; then the troops eat the kind that
    // spoils soonest first.
    const spoiled = spoilFood();
    if (spoiled.length) parts.push(`${spoiled.join(', ')}.`);
    const need = foodPerDay();
    const meal = eatFood(need);
    if (meal.enough) {
      parts.push(`Your troops eat ${need} food.`);
    } else {
      const before = totalTroops();
      loseTroops(Math.max(1, Math.ceil(before * 0.15)));
      const lost = before - totalTroops();
      parts.push(lost > 0 ? `No food! ${lost} ${lost === 1 ? 'troop' : 'troops'} left your party.` : 'No food!');
    }
    if (recovered.length) parts.push(`${recovered.join(', ')} recovered.`);
    // 5. Wounded troops heal a little each day.
    const healed = healWounded();
    if (healed > 0) parts.push(`${healed} wounded ${healed === 1 ? 'troop is' : 'troops are'} back on duty.`);
    // A captured lord who was not ransomed escapes when his days run out.
    for (const id of [...army.captiveLords]) {
      const ep = enemyParties.find((e) => e.id === id);
      if (!ep || day >= ep.respawnDay) {
        army.captiveLords = army.captiveLords.filter((x) => x !== id);
        if (ep) parts.push(`${ep.name} has escaped from your camp.`);
      }
    }
    // 6. Contract deadlines: run-out work comes off the board, and your towns post new offers.
    const expired = [];
    contracts.active = contracts.active.filter((c) => {
      if (day <= c.expiresDay) return true;
      expired.push(c.title);
      return false;
    });
    if (expired.length) parts.push(`Contract expired: ${expired.join(', ')}.`);
    for (const p of places) {
      if (p.offers) p.offers = p.offers.filter((c) => day <= c.expiresDay);
      if (p.kind === 'town' && p.owner === PLAYER_FACTION) {
        if (!p.offers) p.offers = [];
        if (p.offers.length < CONTRACT_RULES.offersPerTown) rollOffers(p);
      }
    }
    // 7. Sieges of your towns.
    // Diplomacy: favour with a kingdom at peace grows a little each day.
    for (const f of DIP_FACTIONS) {
      const d = dip[f];
      if (d && d.status === 'peace' && d.relation < DIPLOMACY_RULES.maxRelation) {
        let drift = DIPLOMACY_RULES.peaceDrift + skillRank('politics');
        if (court[f] && court[f].status === 'married') drift += COURTSHIP_RULES.marriedDriftBonus;
        d.relation = Math.min(DIPLOMACY_RULES.maxRelation, d.relation + drift);
      }
    }
    // 7a0. The rival kingdoms deal with each other: favour, wars and alliances.
    const rivalNotes = updateRivalDiplomacy();
    if (rivalNotes.length) parts.push(rivalNotes.join(' '));
    // 7a0b. Rival kingdoms at peace hold tournaments and feasts in their capitals.
    const eventNotes = updateRivalEvents();
    if (eventNotes.length) parts.push(eventNotes.join(' '));
    // 7a. A rival king at low favour may try to break the peace by raiding a village.
    const kingNotes = kingRaidAttempts();
    if (kingNotes.length) parts.push(kingNotes.join(' '));
    // 7a1. Kingdoms at war across the sea build boats at a port town; finished boats let
    // their war parties and your lords cross to the far shore.
    const fleetNotes = updateFleets();
    if (fleetNotes.length) parts.push(fleetNotes.join(' '));
    // 7b. The courier delivers letters and replies; a rival king may write to ask for talks.
    const courierNotes = processCourierDay();
    if (courierNotes.length) {
      parts.push(courierNotes.join(' '));
      sfxc('page');
    }
    // 7b2. Small events on the map: a fire, a harvest, a lady's letter, a call for help,
    // or a captured merchant. A call for help against raiders runs out after a few days.
    const aidExpired = updateAidCall();
    if (aidExpired) parts.push(aidExpired);
    const smallEvent = rollSmallEvent();
    if (smallEvent) parts.push(smallEvent.text);
    const siegeMsg = resolveSieges();
    if (siegeMsg) parts.push(siegeMsg);
    // 8. The Last Chapter: a day of peace in the Grey's lands counts toward the coronation.
    const finNote = updateFinaleDay();
    if (finNote) parts.push(finNote);
    // Weather: the sky may turn for the land where the party rides.
    const weatherNote = updateWeatherDay();
    if (weatherNote) parts.push(weatherNote);
    sfxc('bell');
    const updates = parts.slice(1).filter(Boolean);
    addChronicleDay(day, updates);
    if (updates.length) {
      showToast(`Day ${day}: ${updates.length} ${updates.length === 1 ? 'update' : 'updates'}. Click Summary at the top to read them.`);
    }
    updateLabelStates();
    refreshPanels();
    save();
  }

  function animateParty(dt, speed) {
    const m = partyModel;
    const sf = clamp(speed / PARTY.speed, 0, 1);
    partyPhase += dt * (3 + speed * 1.15);
    const onWater = !!party.onWater;
    partyModel.root.visible = !onWater;
    partyRing.visible = !onWater;
    boatModel.visible = onWater;
    if (onWater) {
      boatModel.position.set(party.x, 0.1 + Math.sin(partyPhase * 0.6) * 0.08, party.z);
      boatModel.rotation.y = party.yaw;
      boatModel.rotation.z = Math.sin(partyPhase * 0.5) * 0.03;
    }
    const amp = 0.06 + 0.6 * sf;
    const offs = [0, Math.PI, Math.PI, 0];
    for (let i = 0; i < 4; i += 1) m.legs[i].rotation.x = Math.sin(partyPhase + offs[i]) * amp;
    m.body.position.y = m.bodyY + Math.abs(Math.sin(partyPhase)) * 0.075 * sf;
    m.torso.rotation.x += (0.05 + 0.25 * sf - m.torso.rotation.x) * (1 - Math.exp(-8 * dt));
    m.root.position.set(party.x, 0, party.z);
    m.root.rotation.y = party.yaw;
    partyRing.position.set(party.x, 0.08, party.z);
  }

  // Weather and light on the map. Time of day and weather tint the sky, the fog and the
  // lights; rain, snow or sand drift over the land in view.
  function applyMapWeather(dt, time) {
    const phase = phaseName(dayTime);
    const ph = MAP_LIGHT[phase] || MAP_LIGHT.Midday;
    const wx = MAP_WEATHER[weather.kind] || MAP_WEATHER.clear;
    const look = `${phase}|${weather.kind}`;
    if (look !== lastWeatherLook) {
      lastWeatherLook = look;
      hemi.intensity = ph.hemi * wx.hemi;
      sun.intensity = ph.sun * wx.sun;
      sun.color.setHex(ph.sunColor);
      skyMat.color.setHex(ph.sky).multiply(weatherColor.setHex(wx.sky));
      if (scene.fog) scene.fog.color.setHex(ph.fog).multiply(weatherColor.setHex(wx.fog));
      if (weather.kind === 'rain') { weatherFxMat.color.setHex(0xbcd2e8); weatherFxMat.opacity = 0.5; weatherFx.visible = true; }
      else if (weather.kind === 'snow') { weatherFxMat.color.setHex(0xffffff); weatherFxMat.opacity = 0.85; weatherFx.visible = true; }
      else if (weather.kind === 'sandstorm') { weatherFxMat.color.setHex(0xe0b877); weatherFxMat.opacity = 0.42; weatherFx.visible = true; }
      else weatherFx.visible = false;
    }
    if (scene.fog) {
      scene.fog.near = fogBaseNear * ph.fogMul[0] * wx.fogMul[0];
      scene.fog.far = fogBaseFar * ph.fogMul[1] * wx.fogMul[1];
    }
    if (!weatherFx.visible) return;
    const halfX = Math.max(120, (viewHalfX || 900) * 1.12);
    const halfZ = Math.max(120, (viewHalfZ || 700) * 1.12);
    const TOP = 280;
    const cx = camFocus.x;
    const cz = camFocus.z;
    const kind = weather.kind;
    for (let i = 0; i < WEATHER_FX_MAX; i += 1) {
      const s = weatherSeeds[i];
      if (kind === 'rain') {
        s.y -= (0.8 + s.s * 0.35) * dt;
        if (s.y < 0) s.y += 1;
        s.x += (18 / halfX) * dt;
        if (s.x > 1) s.x -= 2;
        weatherDummy.position.set(cx + s.x * halfX, s.y * TOP, cz + s.z * halfZ);
        weatherDummy.rotation.set(0, 0, 0.14);
        weatherDummy.scale.set(2.4, 34 + s.s * 20, 2.4);
      } else if (kind === 'snow') {
        s.y -= (0.12 + s.s * 0.08) * dt;
        if (s.y < 0) s.y += 1;
        s.x += Math.sin(time * 0.7 + s.p) * (5 / halfX) * dt;
        weatherDummy.position.set(cx + s.x * halfX, s.y * TOP, cz + s.z * halfZ);
        weatherDummy.rotation.set(s.p, s.p * 2, time * 0.3 + s.p);
        weatherDummy.scale.setScalar(8 + s.s * 6);
      } else {
        // Sandstorm: long streaks of dust blown low across the land.
        s.x += (0.28 + s.s * 0.2) * dt;
        if (s.x > 1) s.x -= 2;
        const y = 4 + s.y * 34 + Math.sin(time * 1.6 + s.p) * 2;
        weatherDummy.position.set(cx + s.x * halfX, y, cz + s.z * halfZ);
        weatherDummy.rotation.set(0, s.p, 0);
        weatherDummy.scale.set(26 + s.s * 26, 2.2, 4 + s.s * 3);
      }
      weatherDummy.updateMatrix();
      weatherFx.setMatrixAt(i, weatherDummy.matrix);
    }
    weatherFx.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------- Update
  function update(dt, time) {
    for (const f of flags) f.pivot.rotation.y = Math.sin(time * 2.2 + f.phase) * 0.42;
    if (destRing.visible) {
      const base = dest && dest.town ? dest.town.radius + 0.35 : 2.0;
      destRing.scale.setScalar(base * (1 + Math.sin(time * 5) * 0.06));
      destRingMat.opacity = 0.7 + Math.sin(time * 5) * 0.2;
    }
    applyMapWeather(dt, time);
    if (mapBlocked()) {
      animateParty(dt, 0);
      return;
    }
    if (ensureWeatherRegion()) showToast(weatherRule().line);
    if (encounterCooldown > 0) encounterCooldown = Math.max(0, encounterCooldown - dt);

    // The speed buttons speed up the campaign clock and everything that moves on the map.
    const simDt = dt * campSpeed;

    // Warbands ride the map and time passes even while the player stands still.
    updateEnemyParties(simDt);
    updateAllyParties(simDt);
    updateCaravans(simDt);
    resolveRivalClashes();
    updateWarbandVisibility();

    // A chased warband keeps moving; follow it.
    if (dest && dest.party) {
      if (dest.party.alive) {
        dest.x = dest.party.x;
        dest.z = dest.party.z;
        destRing.position.set(dest.x, 0.09, dest.z);
      } else {
        dest = null;
        destRing.visible = false;
        party.moving = false;
      }
    }

    if (party.moving && dest) {
      const target = dest;
      const dx = target.x - party.x;
      const dz = target.z - party.z;
      const dist = Math.hypot(dx, dz);
      const step = travelSpeed() * simDt;
      const stopDist = target.town ? target.town.radius + 1.35 : (target.party ? ENCOUNTER_RANGE - 0.2 : 0);
      const remaining = dist - stopDist;
      const ux0 = dist > 0.001 ? dx / dist : 0;
      const uz0 = dist > 0.001 ? dz / dist : 1;
      const moveLen = Math.min(step, Math.max(0, remaining));
      const tryX = party.x + ux0 * moveLen;
      const tryZ = party.z + uz0 * moveLen;
      // Without a boat the open sea stops the party at the shore.
      if (!boat.owned && inSeaWater(tryX, tryZ)) {
        party.moving = false;
        party.speed = 0;
        dest = null;
        destRing.visible = false;
        atTown = null;
        if (!boatWarned) {
          boatWarned = true;
          const msg = 'Deep water blocks the way. Build a boat at a shipyard in Port Blackwater, Aquari or Oakhaven to cross the sea to Sylvanor.';
          showToast(msg);
          pendingReport = msg;
          lastReport = pendingReport;
        }
        updateLabelStates();
      } else if (remaining <= step) {
        const ux = ux0;
        const uz = uz0;
        if (target.town) {
          party.x = target.x - ux * stopDist;
          party.z = target.z - uz * stopDist;
          party.yaw = Math.atan2(ux, uz);
        } else if (target.party) {
          party.x = target.x - ux * stopDist;
          party.z = target.z - uz * stopDist;
        } else {
          party.x = target.x;
          party.z = target.z;
        }
        party.moving = false;
        party.speed = 0;
        const town = target.town;
        const partyTarget = target.party;
        dest = null;
        destRing.visible = false;
        if (town) openTown(town);
        else if (!partyTarget) {
          atTown = null;
          updateLabelStates();
        }
      } else {
        party.x += ux0 * step;
        party.z += uz0 * step;
        const wantYaw = Math.atan2(ux0, uz0);
        party.yaw += clamp(wrapAngle(wantYaw - party.yaw), -5.5 * simDt, 5.5 * simDt);
        party.speed = travelSpeed();
      }
      party.onWater = boat.owned && inSeaWater(party.x, party.z);
    } else {
      party.speed = 0;
      party.onWater = boat.owned && inSeaWater(party.x, party.z);
    }
    // Soft hoof steps while the party rides across the map.
    if (party.moving && party.speed > 0 && !document.hidden) {
      travelStepT -= dt;
      if (travelStepT <= 0) {
        travelStepT = 0.31;
        sfxc('step', 0.7);
      }
    } else {
      travelStepT = 0;
    }

    advanceTime(simDt);

    // Clash on the map: a warband that hunts you, or one you chase down, starts a field battle.
    if (encounterCooldown <= 0 && !mapBlocked() && !party.onWater) {
      for (const ep of enemyParties) {
        if (!ep.alive || ep.state === 'siege' || !atWarWithGrey(ep.faction)) continue;
        if (Math.hypot(ep.x - party.x, ep.z - party.z) > ENCOUNTER_RANGE) continue;
        const chasing = !!(dest && dest.party === ep);
        if (chasing || ep.state === 'hunt' || ep.state === 'flee') {
          startBattleFromParty(ep);
          return;
        }
      }
    }

    updateHud();
    animateParty(dt, party.speed);
    placePartyLabels();
    saveTimer += dt;
    if (saveTimer >= 2) {
      saveTimer = 0;
      save();
    }
  }

  // ---------------------------------------------------------- Pointer input
  const raycaster = new THREE.Raycaster();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const ndc = new THREE.Vector2();
  const hitPoint = new THREE.Vector3();
  let pointerDown = null;
  const mapPointers = new Map(); // fingers or mouse held on the map
  let mapPan = null; // drag to look around: ground point under the pointer
  let mapPinch = null; // pinch zoom: start distance and zoom level

  function clearMapPointers() {
    mapPointers.clear();
    mapPan = null;
    mapPinch = null;
    pointerDown = null;
  }

  // Ground point under a screen position: used for clicks, zooms and drags.
  function groundAt(clientX, clientY) {
    if (!lw || !lh) return null;
    const forced = document.body.classList.contains('force-landscape');
    let u;
    let v;
    if (forced) {
      u = clientY;
      v = window.innerWidth - clientX;
    } else {
      u = clientX;
      v = clientY;
    }
    ndc.set((u / lw) * 2 - 1, 1 - (v / lh) * 2);
    raycaster.setFromCamera(ndc, camera);
    if (!raycaster.ray.intersectPlane(groundPlane, hitPoint)) return null;
    return { x: hitPoint.x, z: hitPoint.z };
  }

  function pickAt(clientX, clientY) {
    const hit = groundAt(clientX, clientY);
    if (!hit) return;
    // A war party or lord close to the tap comes first: meet them and choose to talk or fight.
    let near = null;
    let nearD = Infinity;
    for (const w of warbands()) {
      if (!w.alive || (!w.ally && w.seen === false)) continue;
      const d = Math.hypot(hit.x - w.x, hit.z - w.z);
      if (d <= 3.4 && d < nearD) {
        near = w;
        nearD = d;
      }
    }
    for (const c of caravans) {
      if (!c.alive) continue;
      const d = Math.hypot(hit.x - c.x, hit.z - c.z);
      if (d <= 3.4 && d < nearD) {
        near = c;
        nearD = d;
      }
    }
    if (near) {
      if (near.caravan) openCaravan(near);
      else if (near.ally) openOrders(near);
      else openMeetParty(near);
      return;
    }
    let best = null;
    let bestD = Infinity;
    for (const p of places) {
      const d = Math.hypot(hit.x - p.x, hit.z - p.z);
      const reach = p.radius + (p.kind === 'town' ? 3.6 : 2.7);
      if (d <= reach && d < bestD) {
        best = p;
        bestD = d;
      }
    }
    if (best) travelTo(best);
    else travelToPoint(hit.x, hit.z);
  }

  // Zoom to a level. When a screen point is given, the ground under it stays in place.
  function setZoomLevel(z, clientX, clientY) {
    const target = clamp(z, 1, CAM_ZOOM_MAX);
    if (Math.abs(target - camZoom) < 0.0005) return false;
    const anchor = clientX != null && clientY != null ? groundAt(clientX, clientY) : null;
    camZoom = target;
    applyCamera();
    if (anchor) {
      const after = groundAt(clientX, clientY);
      if (after) {
        camFocus.x += anchor.x - after.x;
        camFocus.z += anchor.z - after.z;
        applyCamera();
      }
    }
    placeLabels();
    return true;
  }
  function zoomStep(factor) {
    return setZoomLevel(camZoom * factor);
  }

  function mapPinchInfo() {
    const pts = [...mapPointers.values()];
    return {
      dist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y),
      midX: (pts[0].x + pts[1].x) / 2,
      midY: (pts[0].y + pts[1].y) / 2,
    };
  }

  canvas.addEventListener('wheel', (e) => {
    if (!active || mapBlocked()) return;
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * 0.0015);
    setZoomLevel(camZoom * factor, e.clientX, e.clientY);
  }, { passive: false });

  canvas.addEventListener('pointerdown', (e) => {
    if (!active || mapBlocked()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ } }
    if (mapPointers.size === 1) {
      pointerDown = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false };
      mapPan = { id: e.pointerId, ground: groundAt(e.clientX, e.clientY) };
      mapPinch = null;
    } else if (mapPointers.size === 2) {
      const info = mapPinchInfo();
      mapPinch = { dist: info.dist, zoom: camZoom };
      pointerDown = null;
      mapPan = null;
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!active || mapBlocked() || !mapPointers.has(e.pointerId)) return;
    mapPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mapPinch && mapPointers.size >= 2) {
      const info = mapPinchInfo();
      if (mapPinch.dist > 1 && info.dist > 0) {
        setZoomLevel(mapPinch.zoom * (info.dist / mapPinch.dist), info.midX, info.midY);
      }
      return;
    }
    if (pointerDown && mapPan && mapPan.id === e.pointerId) {
      if (!pointerDown.moved && Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 14) pointerDown.moved = true;
      if (pointerDown.moved && mapPan.ground) {
        const g = groundAt(e.clientX, e.clientY);
        if (g) {
          camFocus.x += mapPan.ground.x - g.x;
          camFocus.z += mapPan.ground.z - g.z;
          applyCamera();
          placeLabels();
          mapPan.ground = groundAt(e.clientX, e.clientY);
        }
      }
    }
  });
  function endMapPointer(e) {
    if (!mapPointers.has(e.pointerId)) return;
    mapPointers.delete(e.pointerId);
    if (mapPinch) {
      if (mapPointers.size < 2) {
        mapPinch = null;
        if (mapPointers.size === 1) {
          // One finger is still down after a pinch: it pans, but it does not travel on lift.
          const rest = [...mapPointers.entries()][0];
          pointerDown = { id: rest[0], x: rest[1].x, y: rest[1].y, moved: true };
          mapPan = { id: rest[0], ground: groundAt(rest[1].x, rest[1].y) };
        }
      }
      return;
    }
    if (pointerDown && e.pointerId === pointerDown.id) {
      const moved = pointerDown.moved || Math.hypot(e.clientX - pointerDown.x, e.clientY - pointerDown.y) > 14;
      const id = pointerDown.id;
      pointerDown = null;
      if (mapPan && mapPan.id === id) mapPan = null;
      if (e.type === 'pointerup' && !moved && !mapBlocked()) pickAt(e.clientX, e.clientY);
    }
    if (mapPan && mapPan.id === e.pointerId) mapPan = null;
  }
  canvas.addEventListener('pointerup', endMapPointer);
  canvas.addEventListener('pointercancel', endMapPointer);

  $('camp-menu-btn').addEventListener('click', () => {
    sfxc('click');
    if (opts.onExit) opts.onExit();
  });
  const pauseBtn = $('camp-pause-btn');
  if (pauseBtn) pauseBtn.addEventListener('click', () => openPause());
  for (const b of speedBtns) {
    b.addEventListener('click', () => {
      setCampSpeed(Number(b.dataset.speed));
      sfxc('click');
    });
  }
  const campResumeBtn = $('camp-resume-btn');
  if (campResumeBtn) campResumeBtn.addEventListener('click', () => closePause());
  const campQuitBtn = $('camp-quit-btn');
  if (campQuitBtn) campQuitBtn.addEventListener('click', () => {
    closePause();
    if (opts.onExit) opts.onExit();
  });
  $('camp-party-btn').addEventListener('click', () => openParty());
  $('camp-diplomacy-btn').addEventListener('click', () => openDiplomacy());
  $('diplomacy-close-btn').addEventListener('click', () => closeDiplomacy());
  if ($courierBtn) $courierBtn.addEventListener('click', () => openCourier());
  $('courier-close-btn').addEventListener('click', () => closeCourier());
  $('camp-realm-btn').addEventListener('click', () => openRealm());
  $('realm-close-btn').addEventListener('click', () => closeRealm());
  if ($realmList) {
    $realmList.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-realm]');
      if (!btn || btn.disabled) return;
      if (btn.dataset.realm === 'award') doRealmAward(btn.dataset.place, btn.dataset.lord);
      else if (btn.dataset.realm === 'revoke') doRealmRevoke(btn.dataset.place);
    });
  }
  if ($summaryBtn) $summaryBtn.addEventListener('click', () => openSummary());
  $('summary-close-btn').addEventListener('click', () => closeSummary());
  $courierActions.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-letter]');
    if (!btn || btn.disabled || !lettersOpen) return;
    const act = btn.dataset.letter;
    if (act === 'tab') {
      lettersTab = btn.dataset.tab || 'inbox';
      lettersTo = null;
      lettersMsg = '';
      sfxc('click');
      renderCourierPanel();
      updateHud();
    } else if (act === 'to') {
      lettersTo = btn.dataset.to;
      lettersMsg = '';
      sfxc('click');
      renderCourierPanel();
    } else if (act === 'back') {
      lettersTo = null;
      lettersMsg = '';
      sfxc('click');
      renderCourierPanel();
    } else if (act === 'send') {
      doSendLetter(btn.dataset.to, btn.dataset.topic);
    } else if (act === 'send-comp') {
      doSendLetter(btn.dataset.to, btn.dataset.topic, btn.dataset.comp);
    } else if (act === 'accept' || act === 'decline' || act === 'reply-lady' || act === 'dismiss') {
      doAnswerLetter(Number(btn.dataset.id), act);
    }
  });
  const $talkActions = $('talk-actions');
  if ($talkActions) {
    $talkActions.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-talk]');
      if (!btn || btn.disabled || !talk.open) return;
      doTalk(btn.dataset.talk, btn.dataset);
    });
  }
  const talkCloseBtn = $('talk-close-btn');
  if (talkCloseBtn) talkCloseBtn.addEventListener('click', () => closeTalk());
  $diplomacyActions.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-dip]');
    if (!btn || btn.disabled) return;
    const f = btn.dataset.faction;
    if (btn.dataset.dip === 'gift') doGift(f);
    else if (btn.dataset.dip === 'peace') doOfferPeace(f);
    else if (btn.dataset.dip === 'alliance') doOfferAlliance(f);
    else if (btn.dataset.dip === 'war') doDeclareWar(f);
    else if (btn.dataset.dip === 'cgift') doCourtGift(f);
    else if (btn.dataset.dip === 'marry') doProposeMarriage(f);
  });
  $('camp-zoom-in').addEventListener('click', () => { zoomStep(1.35); sfxc('click'); });
  $('camp-zoom-out').addEventListener('click', () => { zoomStep(1 / 1.35); sfxc('click'); });
  $('party-close-btn').addEventListener('click', () => closeParty());
  $('camp-win-btn').addEventListener('click', () => closeWin());
  $('town-leave-btn').addEventListener('click', () => closeTown());
  $townActions.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || btn.disabled || !openPanelFor) return;
    const act = btn.dataset.act;
    if (act === 'recruit') doRecruit(btn.dataset.troop || 'recruit');
    else if (act === 'train') doTrain(btn.dataset.branch);
    else if (act === 'promote') doPromote(btn.dataset.branch, Number(btn.dataset.rank));
    else if (act === 'food') doBuyFood(btn.dataset.food);
    else if (act === 'buy') doBuyItem(btn.dataset.item);
    else if (act === 'sell') doSellGood(btn.dataset.item);
    else if (act === 'buy-good') doBuyGood(btn.dataset.item);
    else if (act === 'build-project') doBuildProject(btn.dataset.project);
    else if (act === 'build-boat') doBuildBoat();
    else if (act === 'sell-prisoners') doSellPrisoners();
    else if (act === 'ransom-lord') doRansomLord(btn.dataset.lord);
    else if (act === 'imprison') doImprison(btn.dataset.lord);
    else if (act === 'execute-lord') doExecuteLord(btn.dataset.lord);
    else if (act === 'raid' || act === 'siege' || act === 'defend') startBattleFromTown(act);
    else if (act === 'drive') driveOffRaiders();
    else if (act === 'siege-start') doStartSiege(btn.dataset.method);
    else if (act === 'siege-cancel') doCancelSiege();
    else if (act === 'tournament') doStartTournament();
    else if (act === 'tournament-fight') doTournamentFight();
    else if (act === 'rival-tournament') doEnterRivalTournament();
    else if (act === 'grand') doStartGrandTournament();
    else if (act === 'coronation') doStartCoronation();
    else if (act === 'feast-end') doEndFeast();
    else if (act === 'talk') openTalk(btn.dataset.char, btn.dataset.ctx || 'court');
    else if (act === 'grant-village') doGrantVillage(openPanelFor.id, btn.dataset.lord);
    else if (act === 'revoke-village') doRevokeVillage(openPanelFor.id);
    else if (act === 'hire-companion') doHireCompanion(btn.dataset.comp);
    else if (act === 'turn-lord') doTurnLord(btn.dataset.lord);
    else if (act === 'station') doStation(btn.dataset.troop, btn.dataset.rank != null ? Number(btn.dataset.rank) : undefined);
    else if (act === 'withdraw') doWithdraw(btn.dataset.troop, btn.dataset.rank != null ? Number(btn.dataset.rank) : undefined);
    else if (act === 'accept') doAcceptContract(btn.dataset.contract);
    else if (act === 'deliver') doDeliverContract(btn.dataset.contract);
  });
  $ordersActions.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-order], button[data-place], button[data-party], button[data-gift]');
    if (!btn || btn.disabled || !ordersFor) return;
    if (btn.dataset.gift) doLordGift(ordersFor.id);
    else if (btn.dataset.order === 'hunt') setAllyOrder(ordersFor.id, null);
    else if (btn.dataset.party) setAllyOrder(ordersFor.id, null, btn.dataset.party);
    else if (btn.dataset.place) setAllyOrder(ordersFor.id, btn.dataset.place);
  });
  $('orders-close-btn').addEventListener('click', () => closeOrders());
  $partyPanel.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn || btn.disabled) return;
    if (btn.dataset.act === 'equip') equipItem(btn.dataset.item);
    else if (btn.dataset.act === 'skill') spendSkill(btn.dataset.skill);
    else if (btn.dataset.act === 'comp-talk') talkCompanion(btn.dataset.comp);
  });
  $defeatBtn.addEventListener('click', () => {
    if (opts.onNewCampaign) opts.onNewCampaign();
    else resetCampaign();
  });
  window.addEventListener('beforeunload', () => { if (active) save(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) save(); });

  // ---------------------------------------------------------- Enter, exit, resize
  function enter() {
    active = true;
    if (audio) audio.startCampaignMusic();
    $hud.classList.remove('hidden');
    $panel.classList.add('hidden');
    $partyPanel.classList.add('hidden');
    $ordersPanel.classList.add('hidden');
    $diplomacyPanel.classList.add('hidden');
    $courierPanel.classList.add('hidden');
    $summaryPanel.classList.add('hidden');
    $realmPanel.classList.add('hidden');
    realmOpen = false;
    realmMsg = '';
    const talkElIn = $('talk-panel');
    if (talkElIn) talkElIn.classList.add('hidden');
    showTalkModel(null);
    talk.open = false;
    talkMsg = '';
    openPanelFor = null;
    partyOpen = false;
    ordersFor = null;
    ordersMsg = '';
    diplomacyOpen = false;
    diplomacyMsg = '';
    lettersOpen = false;
    lettersTab = 'inbox';
    lettersTo = null;
    lettersMsg = '';
    summaryOpen = false;
    pausedOpen = false;
    const campPauseEl = $('camp-pause');
    if (campPauseEl) campPauseEl.classList.add('hidden');
    clearMapPointers();
    $defeatPanel.classList.add('hidden');
    $winPanel.classList.add('hidden');
    winOpen = false;
    if (pendingReport) {
      showToast(pendingReport);
      pendingReport = '';
    }
    $labels.style.display = defeatOpen ? 'none' : '';
    if (defeatOpen) {
      $defeatPanel.classList.remove('hidden');
    } else if (allCapitalsOwned() && (!finale.started || (finale.done && !winShown))) {
      if (!finale.started) {
        winShown = false;
        showWin('won');
      } else {
        winShown = true;
        showWin('crowned');
      }
    }
    updateWarbandVisibility();
    updateHud();
    updateLabelStates();
    placeLabels();
    animateParty(0, 0);
  }

  function exit() {
    if (active) save();
    active = false;
    travelStepT = 0;
    if (audio) audio.stopCampaignMusic();
    $hud.classList.add('hidden');
    $panel.classList.add('hidden');
    $partyPanel.classList.add('hidden');
    $ordersPanel.classList.add('hidden');
    $diplomacyPanel.classList.add('hidden');
    $courierPanel.classList.add('hidden');
    $summaryPanel.classList.add('hidden');
    $realmPanel.classList.add('hidden');
    realmOpen = false;
    realmMsg = '';
    const talkElOut = $('talk-panel');
    if (talkElOut) talkElOut.classList.add('hidden');
    showTalkModel(null);
    talk.open = false;
    talkMsg = '';
    $winPanel.classList.add('hidden');
    $defeatPanel.classList.add('hidden');
    $labels.style.display = '';
    openPanelFor = null;
    partyOpen = false;
    ordersFor = null;
    ordersMsg = '';
    diplomacyOpen = false;
    diplomacyMsg = '';
    lettersOpen = false;
    lettersTab = 'inbox';
    lettersTo = null;
    lettersMsg = '';
    summaryOpen = false;
    pausedOpen = false;
    const campPauseEl = $('camp-pause');
    if (campPauseEl) campPauseEl.classList.add('hidden');
    winOpen = false;
    clearMapPointers();
  }

  // Esc or Back: close a panel first, otherwise leave the map.
  function back() {
    if (defeatOpen) return true;
    if (closeTalk()) return true;
    if (closePause()) return true;
    if (closeWin()) return true;
    if (closeParty()) return true;
    if (closeOrders()) return true;
    if (closeSummary()) return true;
    if (closeRealm()) return true;
    if (closeCourier()) return true;
    if (closeDiplomacy()) return true;
    if (closeTown()) return true;
    if (opts.onExit) opts.onExit();
    return false;
  }

  // Point the camera at the map focus. Zoom 1 fits the whole map; zoomed in, the view
  // moves to the focus point and stays inside the map.
  function applyCamera() {
    const halfTan = Math.tan(THREE.MathUtils.degToRad(CAM_FOV / 2));
    const dz = (CAM_HALF_Z * Math.sin(CAM_PITCH)) / halfTan;
    const dx = CAM_HALF_X / (halfTan * camera.aspect);
    const baseD = Math.max(dz, dx);
    viewHalfX = baseD * halfTan * camera.aspect;
    viewHalfZ = (baseD * halfTan) / Math.sin(CAM_PITCH);
    camZoom = clamp(camZoom, 1, CAM_ZOOM_MAX);
    const mx = Math.max(0, viewHalfX * (1 - 1 / camZoom));
    const mz = Math.max(0, viewHalfZ * (1 - 1 / camZoom));
    camFocus.x = clamp(camFocus.x, MAP_CENTER.x - mx, MAP_CENTER.x + mx);
    camFocus.z = clamp(camFocus.z, MAP_CENTER.z - mz, MAP_CENTER.z + mz);
    const D = baseD / camZoom;
    camera.position.set(camFocus.x, Math.sin(CAM_PITCH) * D, camFocus.z + Math.cos(CAM_PITCH) * D);
    camera.lookAt(camFocus.x, 0, camFocus.z);
    camera.updateMatrixWorld();
    // Keep the map clear to read: the fog starts beyond the visible land and softens the
    // far edge, whatever the size of the screen or the zoom.
    if (scene.fog) {
      fogBaseNear = baseD * 0.78;
      fogBaseFar = baseD * 1.75;
      scene.fog.near = fogBaseNear;
      scene.fog.far = fogBaseFar;
    }
  }

  function resize(w, h) {
    lw = w;
    lh = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyCamera();
    placeLabels();
  }

  function getState() {
    return {
      active,
      paused: pausedOpen,
      lw,
      lh,
      day,
      mapSpread: S,
      phase: phaseName(dayTime),
      party: { x: +party.x.toFixed(2), z: +party.z.toFixed(2), yaw: +party.yaw.toFixed(2), moving: party.moving },
      dest: dest ? { x: +dest.x.toFixed(2), z: +dest.z.toFixed(2), town: dest.town ? dest.town.id : null } : null,
      atTown: atTown ? atTown.id : null,
      panel: openPanelFor ? openPanelFor.id : null,
      ordersPanel: ordersFor ? ordersFor.id : null,
      zoom: +camZoom.toFixed(3),
      focus: { x: +camFocus.x.toFixed(1), z: +camFocus.z.toFixed(1) },
      viewSpan: { halfX: +viewHalfX.toFixed(1), halfZ: +viewHalfZ.toFixed(1) },
      partyName: PARTY.name,
      resources: {
        gold: army.gold,
        food: foodTotal(),
        foodStock: { ...army.foodStock },
        foodAge: { ...army.foodAge },
        troops: { ...army.troops },
        recruits: army.recruits || 0,
        troopRanks: Object.fromEntries(['foot', 'archer', 'rider'].map((k) => [k, [...(army.troopRanks[k] || [0, 0, 0, 0])]])),
        rankBonus: +(rankBattleMul() - 1).toFixed(3),
        wivesAtCapital: DIP_FACTIONS.filter((f) => court[f] && court[f].status === 'married').map((f) => ({ faction: f, lady: COURTS[f].lady, capital: 'grey-city' })),
        wounded: { ...army.wounded },
        woundedTotal: woundedTotal(),
        healthyTroops: healthyTroops(),
        prisoners: army.prisoners,
        captiveLords: [...army.captiveLords],
        dungeon: places.filter((p) => dungeonOf(p).length).map((p) => ({ placeId: p.id, ids: [...p.dungeon] })),
        totalTroops: totalTroops(),
        maxTroops: maxTroops(),
        foodPerDay: foodPerDay(),
        weapon: army.weapon,
        armor: army.armor,
        inventory: army.inv.map((it) => ({ id: it.id, qty: it.qty })),
        loadout: getBattleLoadout(),
        skills: { level: skills.level, xp: skills.xp, next: xpForNext(), points: skills.points, ranks: { ...skills.ranks } },
      },
      companions: hiredCompanions().map((id) => ({
        id, name: COMPANIONS[id].name, talent: COMPANIONS[id].talent, talentName: COMPANIONS[id].talentName,
        level: companions[id].level, xp: companions[id].xp, next: companionXpNext(companions[id].level),
        present: companionPresent(id), awayTo: companions[id].awayTo || null, awayUntilDay: companions[id].awayUntilDay || 0,
      })),
      companionPool: Object.keys(COMPANIONS).map((id) => ({
        id, name: COMPANIONS[id].name, talent: COMPANIONS[id].talent, talentName: COMPANIONS[id].talentName,
        cost: COMPANIONS[id].cost, hired: !!companions[id],
      })),
      partyOpen,
      summaryOpen,
      summaryUnread,
      summary: chronicle.map((d) => ({ day: d.day, items: [...d.items] })),
      winOpen,
      winMode,
      defeatOpen,
      defeatBy,
      warWon: allCapitalsOwned(),
      finale: { ...finale, goal: FINALE_RULES.peaceDays, ready: finaleReady() },
      weather: weatherInfo(),
      lastReport,
      alert: $alert.classList.contains('hidden') ? '' : $alert.textContent,
      hasSave: hasSave(),
      taxesPerDay: taxesPerDay(),
      savedAt: savedAt,
      places: places.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.kind,
        capital: !!p.capital,
        x: +p.x.toFixed(2),
        z: +p.z.toFixed(2),
        faction: p.factionDef.name,
        short: p.factionDef.short,
        leader: p.factionDef.leader,
        trait: p.factionDef.trait,
        color: p.factionDef.color,
        owner: p.owner,
        ownerShort: p.factionDef.short,
        raidedToday: p.raidedDay === day && p.owner !== PLAYER_FACTION,
        raided: isRaided(p),
        raidedDay: p.raidedDay,
        recoveryDays: recoveryDaysLeft(p),
        garrison: garrisonTotal(p),
        garrisonMix: garrisonTroops(p),
        garrisonRanks: garrisonRanks(p),
        tax: taxOf(p),
        garrisonMax: garrisonCap(p),
        captured: p.captured,
        lord: p.lord || null,
        offers: (p.offers || []).map((c) => ({ ...c })),
        dungeon: [...dungeonOf(p)],
        projects: Object.fromEntries(Object.keys(p.projects || {}).filter((k) => p.projects[k]).map((k) => [k, projectLevel(p, k)])),
        build: p.build ? { ...p.build } : null,
        prices: { ...(p.prices || {}) },
        goodPrices: Object.fromEntries(TRADE_RULES.goods.map((g) => [g, { buy: goodBuyPriceAt(p, g), sell: goodSellPriceAt(p, g) }])),
      })),
      partyStrength: +playerStrength().toFixed(1),
      contracts: {
        active: contracts.active.map((c) => ({ ...c })),
        maxActive: CONTRACT_RULES.maxActive,
      },
      questsDone: [...questsDone],
      diplomacy: Object.fromEntries(DIP_FACTIONS.map((f) => [f, { ...dip[f], label: dipLabel(dip[f].status) }])),
      crowns: Object.fromEntries(DIP_FACTIONS.map((f) => [f, crowns[f] ? { ...crowns[f] } : null])),
      rivalDiplomacy: Object.fromEntries(Object.entries(rivalDip).map(([k, v]) => [k, { ...v, label: dipLabel(v.status) }])),
      courtship: Object.fromEntries(DIP_FACTIONS.map((f) => [f, { ...court[f], label: courtStatusLabel(court[f].status) }])),
      letters: {
        open: lettersOpen,
        tab: lettersTab,
        to: lettersTo,
        msg: lettersMsg,
        unread: unreadLetters(),
        seq: letters.seq,
        characters: Object.fromEntries(Object.keys(LETTER_CHARACTERS).map((id) => {
          const C = letterChar(id);
          return [id, { ...C, reachable: charReachable(C, id), topics: topicsFor(id) }];
        })),
        items: letters.items.map((l) => ({ ...l })),
      },
      tournament: tournament
        ? { ...tournament, rounds: tournament.rounds || TOURNAMENT_ROUNDS, prize: tournament.prize || TOURNAMENT_PRIZE, guests: tournament.guests ? [...tournament.guests] : [] }
        : null,
      feast: feast ? { placeId: feast.placeId, guests: [...feast.guests], greeted: { ...feast.greeted }, coronation: !!feast.coronation } : null,
      rivalEvents: Object.fromEntries(DIP_FACTIONS.map((f) => [f, rivalEvents[f] ? { ...rivalEvents[f], guests: [...rivalEvents[f].guests] } : null])),
      caravans: caravans.map((c) => ({
        id: c.id, name: c.name, faction: c.faction, x: +c.x.toFixed(2), z: +c.z.toFixed(2), alive: c.alive,
        destId: c.destId, destName: (byId.get(c.destId) || {}).name || null,
        escort: c.escort, escortReward: c.escortReward, gold: c.gold, goods: { ...c.goods },
        speed: c.speed, talkOpen: talk.open && talk.mode === 'caravan' && talk.caravanId === c.id,
      })),
      talk: talk.open ? { mode: talk.mode, partyId: talk.partyId, charId: talk.charId, caravanId: talk.caravanId || null, context: talk.context, text: talkMsg, reply: talk.text || '' } : null,
      talkModel: (talkPreview && talkPreview.id) || null,
      siege: siegeOp ? { ...siegeOp, name: SIEGE_METHODS[siegeOp.method].name } : null,
      smallEvents: { lastDay: lastSmallEventDay, aidCall: aidCall ? { ...aidCall } : null },
      diplomacyOpen,
      realmOpen,
      enemies: enemyParties.map((ep) => ({
        id: ep.id,
        name: ep.name,
        role: ep.role,
        faction: ep.faction,
        x: +ep.x.toFixed(2),
        z: +ep.z.toFixed(2),
        alive: ep.alive,
        seen: ep.ally || !!ep.seen,
        state: ep.state,
        total: enemyTotal(ep),
        strength: +warbandStrength(ep).toFixed(1),
        troops: { ...ep.troops },
        speed: ep.speed,
        readyDay: ep.readyDay,
        respawnDay: ep.respawnDay,
        siegeDaysLeft: ep.siegeDaysLeft,
        raidDaysLeft: ep.raidDaysLeft || 0,
        targetId: ep.targetId,
        aidId: ep.aidId || null,
        lastRaidId: ep.lastRaidId,
        raidId: ep.raidId || null,
        plunder: ep.plunder || 0,
        rivalId: ep.rivalId || null,
        captive: army.captiveLords.includes(ep.id),
        imprisoned: isImprisoned(ep.id),
        turned: !!ep.turned,
        executed: !!ep.executed,
        traitor: !!ep.traitor,
      })),
      allies: allyParties.map((ap) => ({
        id: ap.id,
        name: ap.name,
        role: ap.role,
        faction: ap.faction,
        loyalty: loyaltyOf(ap.id),
        loyaltyLabel: loyaltyLabel(loyaltyOf(ap.id)),
        turned: !!ap.turned,
        x: +ap.x.toFixed(2),
        z: +ap.z.toFixed(2),
        alive: ap.alive,
        state: ap.state,
        total: warbandTotal(ap),
        strength: +warbandStrength(ap).toFixed(1),
        troops: { ...ap.troops },
        respawnDay: ap.respawnDay,
        huntId: ap.huntId,
        raidId: ap.raidId,
        aidId: ap.aidId || null,
        siegeAidId: ap.siegeAidId || null,
        fiefs: fiefsOf(ap.id).map((p) => p.id),
        order: ap.order ? { ...ap.order } : null,
        orderTarget: ap.order
          ? (ap.order.type === 'attack'
            ? ((enemyParties.find((e) => e.id === ap.order.partyId) || {}).name || null)
            : ((byId.get(ap.order.placeId) || {}).name || null))
          : null,
      })),
      enemyLabels: warbands().map((ep) => ({
        id: ep.id,
        ally: !!ep.ally,
        x: parseFloat(ep.labelEl.style.left),
        y: parseFloat(ep.labelEl.style.top),
        w: ep.labelEl.offsetWidth,
        h: ep.labelEl.offsetHeight,
        shown: ep.labelEl.style.display !== 'none',
        text: ep.labelEl.textContent,
        siege: ep.labelEl.classList.contains('siege'),
      })),
      labels: labels.map((l) => ({
        id: l.place.id,
        x: parseFloat(l.el.style.left),
        y: parseFloat(l.el.style.top),
        w: l.el.offsetWidth,
        h: l.el.offsetHeight,
        shown: l.el.style.display !== 'none',
        dest: l.el.classList.contains('dest'),
        raided: l.el.classList.contains('raided'),
      })),
    };
  }

  // Load any saved campaign at start so the map reopens where the player left off.
  if (!load()) {
    for (const p of places) if (p.kind === 'town' && p.owner === PLAYER_FACTION) rollOffers(p);
  }

  return {
    scene,
    camera,
    enter,
    exit,
    update,
    resize,
    back,
    closeTown,
    notify: showToast,
    travelTo,
    travelToPoint,
    getState,
    getBattleSetup,
    getBattleLoadout,
    resolveBattle,
    openParty,
    closeParty,
    equipItem,
    recruit: doRecruit,
    buyFood: doBuyFood,
    buyItem: doBuyItem,
    sellGood: doSellGood,
    buyGood: doBuyGood,
    buildProject: doBuildProject,
    // Test helper: set an upgrade's level in a place at once.
    setProject: (placeId, id, level = 1) => {
      const p = byId.get(placeId);
      if (!p || !PROJECT_RULES[id]) return null;
      const lvl = Math.max(0, Math.min(projectMaxLevel(id), Math.floor(Number(level) || 0)));
      if (!p.projects) p.projects = {};
      if (lvl > 0) p.projects[id] = lvl; else delete p.projects[id];
      refreshPanels();
      save();
      return { place: p.id, project: id, level: lvl };
    },
    buildBoat: doBuildBoat,
    // Test helper: give the player a boat at once.
    grantBoat: () => {
      boat.owned = true;
      boat.order = null;
      boatWarned = false;
      refreshPanels();
      save();
      return boat.owned;
    },
    boatState: () => ({ owned: boat.owned, order: boat.order ? { ...boat.order } : null, onWater: !!party.onWater }),
    enterRivalTournament: doEnterRivalTournament,
    openCaravan: (idOrObj) => openCaravan(idOrObj),
    caravanAction,
    station: doStation,
    withdraw: doWithdraw,
    sellPrisoners: doSellPrisoners,
    ransomLord: doRansomLord,
    imprison: doImprison,
    executeLord: doExecuteLord,
    orderAlly: setAllyOrder,
    closeOrders,
    acceptContract: doAcceptContract,
    deliverContract: doDeliverContract,
    openDiplomacy,
    closeDiplomacy,
    openPause,
    closePause,
    togglePause,
    setSpeed: setCampSpeed,
    getSpeed: () => campSpeed,
    gift: doGift,
    offerPeace: doOfferPeace,
    offerAlliance: doOfferAlliance,
    declareWar: doDeclareWar,
    courtGift: doCourtGift,
    proposeMarriage: doProposeMarriage,
    openCourier,
    closeCourier,
    openRealm,
    closeRealm,
    awardLand: doRealmAward,
    revokeLand: doRealmRevoke,
    sendLetter: doSendLetter,
    answerLetter: doAnswerLetter,
    letterTopics: topicsFor,
    spendSkill,
    addXp: (n) => {
      const lv = addXp(n);
      refreshPanels();
      save();
      return { level: skills.level, xp: skills.xp, points: skills.points, levels: lv };
    },
    // Test helper: set a kingdom's courtship value or status.
    setCourt: (faction, patch) => {
      const cs = court[faction];
      if (!cs || !patch) return null;
      if (typeof patch.value === 'number') cs.value = clamp(Math.floor(patch.value), 0, 100);
      if (patch.status && ['none', 'courting', 'married'].includes(patch.status)) cs.status = patch.status;
      if (patch.resetDays) { cs.giftDay = 0; cs.visitDay = 0; }
      refreshPanels();
      save();
      return { ...cs };
    },
    grantVillage: doGrantVillage,
    revokeVillage: doRevokeVillage,
    hireCompanion: doHireCompanion,
    talkCompanion,
    lordGift: doLordGift,
    turnLord: doTurnLord,
    // Test helper: force one small event on the map (fire, harvest, lady, aid or merchant).
    smallEvent: (kind = null) => rollSmallEvent(kind),
    // Test helper: change a hired companion's level, XP or away state.
    setCompanion: (id, patch) => {
      const c = companions[id];
      if (!c || !patch) return null;
      if (typeof patch.level === 'number') c.level = clamp(Math.floor(patch.level), 1, COMPANION_RULES.maxLevel);
      if (typeof patch.xp === 'number') c.xp = Math.max(0, Math.floor(patch.xp));
      if (typeof patch.awayUntilDay === 'number') c.awayUntilDay = Math.max(0, Math.floor(patch.awayUntilDay));
      if (typeof patch.awayTo === 'string') c.awayTo = patch.awayTo;
      refreshPanels();
      save();
      return { ...c };
    },
    // Test helper: set a lord's loyalty.
    setLoyalty: (id, value) => {
      const L = lordLoyalty[id];
      if (!L) return null;
      L.value = clamp(Math.floor(value), LORD_LOYALTY_RULES.min, LORD_LOYALTY_RULES.max);
      refreshPanels();
      save();
      return L.value;
    },
    // Test helper: set the chance that a rival leader dies from your strike (null = rules chance).
    setSlayChance: (v) => {
      slayChanceOverride = typeof v === 'number' && isFinite(v) ? clamp(v, 0, 1) : null;
      return slayChance();
    },
    train: doTrain,
    promote: doPromote,
    kingRaid: (faction, villageId = null) => kingBreaksPeace(faction, villageId),
    startSiege: doStartSiege,
    cancelSiege: doCancelSiege,
    startTournament: doStartTournament,
    tournamentFight: doTournamentFight,
    startGrandTournament: doStartGrandTournament,
    startCoronation: doStartCoronation,
    endFeast: doEndFeast,
    grandGuests,
    openTalk,
    closeTalk,
    talk: doTalk,
    openMeetParty,
    // Test helper: set the stock and age of one kind of food.
    setFood: (kind, qty, age = 0) => {
      if (!FOODS[kind]) return null;
      army.foodStock[kind] = Math.max(0, Math.floor(qty));
      army.foodAge[kind] = Math.max(0, Math.floor(age));
      refreshPanels();
      save();
      return { qty: army.foodStock[kind], age: army.foodAge[kind], days: foodDaysLeft(kind), total: foodTotal() };
    },
    openTown: (id) => {
      const p = byId.get(id);
      if (!p) return false;
      openTown(p);
      return true;
    },
    // Test helper: finish the siege camp at once.
    readySiege: () => {
      if (!siegeOp) return false;
      siegeOp.daysLeft = 0;
      refreshPanels();
      save();
      return true;
    },
    // Test helper: set a kingdom's status or favour, or the party's gold.
    setDiplomacy: (faction, patch) => {
      const d = dip[faction];
      if (!d || !patch) return null;
      if (patch.status && ['war', 'peace', 'alliance', 'conquered'].includes(patch.status)) {
        d.status = patch.status;
        d.sinceDay = day;
        if (patch.status === 'peace' || patch.status === 'alliance') calmFactionParties(faction);
        if (patch.status === 'war') { rouseFaction(faction); resetFinalePeace(); updateFleets(); }
      }
      if (typeof patch.relation === 'number') d.relation = clamp(patch.relation, DIPLOMACY_RULES.minRelation, DIPLOMACY_RULES.maxRelation);
      if (typeof patch.gold === 'number') army.gold = Math.max(0, Math.floor(patch.gold));
      if (patch.resetGift) d.giftDay = 0;
      refreshPanels();
      updateLabelStates();
      save();
      return { ...d };
    },
    addGold: (n) => {
      army.gold = Math.max(0, army.gold + Math.floor(n || 0));
      refreshPanels();
      return army.gold;
    },
    // Test helper: set the relation between two rival kingdoms (a, b: faction ids).
    setRivalDiplomacy: (a, b, patch) => {
      const pair = rivalPair(a, b);
      if (!pair || !patch) return null;
      if (patch.status && ['war', 'peace', 'alliance'].includes(patch.status)) {
        pair.status = patch.status;
        pair.sinceDay = day;
        pair.warDay = patch.status === 'war' ? day : 0;
        if (patch.status === 'war') {
          rouseFaction(a);
          rouseFaction(b);
          updateFleets();
        } else {
          calmFactionParties(a);
          calmFactionParties(b);
        }
      }
      if (typeof patch.relation === 'number') pair.relation = clamp(patch.relation, RIVAL_DIPLOMACY_RULES.minRelation, RIVAL_DIPLOMACY_RULES.maxRelation);
      refreshPanels();
      save();
      return { ...pair };
    },
    // Test helper: run one day of rival-to-rival diplomacy at once.
    stepRivalDiplomacy: () => updateRivalDiplomacy(),
    // Test helpers: read the war fleets, or check for new boats at once.
    fleets: () => Object.fromEntries(Object.entries(fleets).map(([f, v]) => [f, { ...v, ready: fleetReady(f), building: fleetBuilding(f) }])),
    stepFleets: () => updateFleets(),
    // Test helper: schedule (or clear) a rival tournament or feast at once.
    setRivalEvent: (f, patch) => {
      if (!DIP_FACTIONS.includes(f)) return null;
      if (patch === null) {
        rivalEvents[f] = null;
        if (tournament && tournament.foreign === f) tournament = null;
        refreshPanels();
        save();
        return null;
      }
      const p = patch || {};
      const kind = p.kind === 'feast' ? 'feast' : 'tournament';
      const ev = scheduleRivalEvent(f, kind, typeof p.startDay === 'number' ? Math.floor(p.startDay) : day);
      if (ev && typeof p.endDay === 'number') ev.endDay = Math.floor(p.endDay);
      refreshPanels();
      save();
      return rivalEvents[f] ? { ...rivalEvents[f], guests: [...rivalEvents[f].guests] } : null;
    },
    // Test helper: move a caravan, or set its stock, gold, destination or escort.
    warpCaravan: (id, x, z) => {
      const c = caravans.find((q) => q.id === id);
      if (!c) return false;
      c.x = clamp(x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      c.z = clamp(z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      syncCaravanVisual(c);
      return true;
    },
    setCaravan: (id, patch) => {
      const c = caravans.find((q) => q.id === id);
      if (!c || !patch) return null;
      if (patch.goods && typeof patch.goods === 'object') {
        for (const g of TRADE_RULES.goods) if (typeof patch.goods[g] === 'number') c.goods[g] = Math.max(0, Math.floor(patch.goods[g]));
      }
      if (typeof patch.gold === 'number') c.gold = Math.max(0, Math.floor(patch.gold));
      if (patch.destId && byId.get(patch.destId)) c.destId = patch.destId;
      if (typeof patch.escort === 'boolean') c.escort = patch.escort;
      if (typeof patch.escortReward === 'number') c.escortReward = Math.max(0, Math.floor(patch.escortReward));
      syncCaravanVisual(c);
      return { id: c.id, x: +c.x.toFixed(2), z: +c.z.toFixed(2), destId: c.destId, escort: c.escort, escortReward: c.escortReward, gold: c.gold, goods: { ...c.goods }, alive: c.alive };
    },
    // Test helper: pass whole days at once, with all daily events.
    advanceDays: (n = 1) => {
      const count = Math.max(1, Math.min(60, Math.floor(n)));
      for (let i = 0; i < count; i += 1) {
        day += 1;
        onNewDay();
      }
      return day;
    },
    // Test helpers: move the party, move a warband, or set the party's troops.
    warpParty: (x, z) => {
      party.x = clamp(x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      party.z = clamp(z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      dest = null;
      destRing.visible = false;
      party.moving = false;
      atTown = null;
      encounterCooldown = 0;
      updateWarbandVisibility();
      updateHud();
      updateLabelStates();
      return getState().party;
    },
    moveWarband: (id, x, z) => {
      const w = warbands().find((e) => e.id === id);
      if (!w) return false;
      w.x = clamp(x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      w.z = clamp(z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      updateWarbandVisibility();
      syncEnemyVisual(w);
      return true;
    },
    // Test helper: set a few fields of a warband (position, plunder, ready day).
    setEnemy: (id, patch) => {
      const w = enemyParties.find((e) => e.id === id);
      if (!w || !patch) return null;
      if (typeof patch.x === 'number') w.x = clamp(patch.x, PLAY_BOUNDS.minX, PLAY_BOUNDS.maxX);
      if (typeof patch.z === 'number') w.z = clamp(patch.z, PLAY_BOUNDS.minZ, PLAY_BOUNDS.maxZ);
      if (typeof patch.plunder === 'number') w.plunder = clamp(Math.floor(patch.plunder), 0, OUTLAW_RULES.plunderMax);
      if (typeof patch.readyDay === 'number') w.readyDay = Math.max(1, Math.floor(patch.readyDay));
      if (typeof patch.lastRobDay === 'number') w.lastRobDay = Math.max(0, Math.floor(patch.lastRobDay));
      if (patch.raidId !== undefined) w.raidId = patch.raidId || null;
      if (typeof patch.raidDaysLeft === 'number') w.raidDaysLeft = Math.max(0, Math.min(ENEMY_RAID_DAYS, patch.raidDaysLeft));
      updateWarbandVisibility();
      syncEnemyVisual(w);
      return { id: w.id, x: +w.x.toFixed(2), z: +w.z.toFixed(2), plunder: w.plunder || 0, readyDay: w.readyDay };
    },
    setTroops: (t) => {
      for (const k of ['foot', 'archer', 'rider']) army.troops[k] = Math.max(0, Math.floor((t && t[k]) || 0));
      if (t && typeof t.recruit === 'number') army.recruits = Math.max(0, Math.floor(t.recruit));
      syncTroopRanks();
      updateHud();
      refreshPanels();
      return { ...army.troops, recruit: army.recruits || 0 };
    },
    giveItem: (id, qty = 1) => {
      addItem(id, qty);
      refreshPanels();
      return itemQty(id);
    },
    hostTroopsOf: (id) => {
      const ep = enemyParties.find((e) => e.id === id);
      return ep ? hostTroops(ep) : null;
    },
    chaseParty,
    delayEnemies,
    // Test helper: start a siege on a town at once.
    forceSiege: (partyId, placeId) => {
      const ep = enemyParties.find((e) => e.id === partyId);
      const t = byId.get(placeId);
      if (!ep || !t || t.kind !== 'town') return false;
      ep.alive = true;
      ep.state = 'siege';
      ep.targetId = t.id;
      ep.siegeDaysLeft = ENEMY_SIEGE_DAYS;
      ep.x = t.x - t.radius - 2.7;
      ep.z = t.z - 0.6;
      syncEnemyVisual(ep);
      return true;
    },
    // Test helper: start a raid on a village at once.
    forceRaid: (partyId, placeId) => {
      const ep = enemyParties.find((e) => e.id === partyId);
      const v = byId.get(placeId);
      if (!ep || !v || v.kind !== 'village') return false;
      ep.alive = true;
      ep.seen = true;
      startRaidOnVillage(ep, v);
      save();
      return { state: ep.state, raidDaysLeft: +ep.raidDaysLeft.toFixed(4) };
    },
    // Test helpers: read or set the Last Chapter, and take every capital at once.
    finale: () => ({ ...finale, goal: FINALE_RULES.peaceDays, ready: finaleReady() }),
    setFinale: (patch) => {
      if (!patch) return null;
      if (typeof patch.started === 'boolean') finale.started = patch.started;
      if (typeof patch.done === 'boolean') finale.done = patch.done;
      if (typeof patch.peaceDays === 'number') finale.peaceDays = Math.max(0, Math.floor(patch.peaceDays));
      if (patch.peaceBrokenDay === null) finale.peaceBrokenDay = 0;
      if (patch.winShown === false) winShown = false;
      refreshPanels();
      updateHud();
      save();
      return { ...finale, goal: FINALE_RULES.peaceDays, ready: finaleReady() };
    },
    conquerAll: () => {
      for (const p of places) {
        if (!p.capital || p.owner === PLAYER_FACTION) continue;
        const f = p.faction;
        claimKingdom(f, PLAYER_FACTION);
        breakKingdom(f);
        setOwner(p, PLAYER_FACTION);
        clearTownWork(p);
        p.captured = true;
        p.raidedDay = 0;
        p.lord = null;
        p.garrison = defaultGarrison(p);
        rollOffers(p);
      }
      winShown = false;
      resetFinale();
      refreshPanels();
      updateLabelStates();
      save();
      return { warWon: allCapitalsOwned(), finale: { ...finale } };
    },
    // Test helpers: read or set the weather and the time of day on the map.
    weather: () => weatherInfo(),
    setWeather: (kind) => {
      if (!WEATHER_RULES[kind]) return null;
      weather.kind = kind;
      weather.region = landOf(party.x, party.z);
      lastWeatherLook = '';
      applyMapWeather(0, 0);
      updateWarbandVisibility();
      updateHud();
      save();
      return weatherInfo();
    },
    setTimeOfDay: (t) => {
      if (typeof t !== 'number' || !isFinite(t)) return null;
      dayTime = clamp(t, 0, 0.999);
      lastWeatherLook = '';
      applyMapWeather(0, 0);
      updateWarbandVisibility();
      updateHud();
      save();
      return { dayTime: +dayTime.toFixed(3), phase: phaseName(dayTime), weather: weatherInfo() };
    },
    save,
    hasSave,
    reset: resetCampaign,
    loseCity: triggerDefeat,
  };
}

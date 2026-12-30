// Ironfield Arena: game loop, player controls, camera, HUD, particles and battle flow.
import * as THREE from 'three';
import { createWorld } from './world.js';
import { Sfx } from './audio.js';
import { makeMounted, makeFoot, disposeModel, HORSE_PALETTES } from './models.js';
import { Unit, STATS, ARENA_RADIUS, clamp } from './unit.js';
import { createCampaign } from './campaign.js';
import { buildCastle, buildTerrain, CASTLE_GATE_HP, CASTLE_LAYOUT } from './castle.js';
import { FACTIONS, PLAYER_FACTION, WEATHER_RULES } from './campaignData.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const $ = (id) => document.getElementById(id);

// Arena sides. The player rides for the player faction; the arena foe is Atland.
// Campaign raids and sieges set their own foe name before the battle starts.
const ARENA_FOE = 'atland';
const OWN_NAME = (FACTIONS[PLAYER_FACTION] || FACTIONS.grey).short;
const foeShort = (id) => {
  const f = FACTIONS[id] || FACTIONS.atland;
  return f.short || f.name;
};
let foeName = foeShort(ARENA_FOE);

// ------------------------------------------------------------ Renderer
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1500);
const world = createWorld(scene);
const sfx = new Sfx();

// Ground marker that shows where the troops will line up.
const markerMat = new THREE.MeshBasicMaterial({ color: 0xd0d6dc, transparent: true, opacity: 0.7, depthWrite: false, side: THREE.DoubleSide });
const markerGroup = new THREE.Group();
{
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.5, 28), markerMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.08;
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(22, 0.35), markerMat);
  bar.rotation.x = -Math.PI / 2;
  bar.position.y = 0.08;
  markerGroup.add(ring, bar);
}
markerGroup.visible = false;
scene.add(markerGroup);

// ------------------------------------------------------------ State
let state = 'menu'; // 'menu' | 'campaign' | 'playing' | 'paused' | 'over'
let campaign = null;
let battleMode = 'arena'; // 'arena' | 'campaign'
let campaignFight = null;
// Weather and time of day for the coming battle, taken from the campaign map.
let battleConditions = { weather: 'clear', phase: 'Midday' };
let gameTime = 0;
let globalTime = 0;
let units = [];
let horseCorpses = []; // dead horses left lying on the field
let player = null;
let blueTotal = 30;
let redTotal = 30;
// Most soldiers each side can have on the field at once. In a campaign battle, extra troops
// wait as reserves and come in as men fall, as in Mount & Blade. Big battles can field 200 a
// side. (Arena sides are 30 each.)
const FIELD_MAX = 200;
// Castle courtyards are small: a siege fight fields at most this many per side. The rest
// wait as reserves and come in as men fall.
const SIEGE_FIELD_MAX = 100;
function fieldCap() {
  return battleMode === 'campaign' && campaignFight && campaignFight.type === 'siege' ? SIEGE_FIELD_MAX : FIELD_MAX;
}
let blueReserve = { foot: 0, archer: 0, rider: 0 };
let redReserve = { foot: 0, archer: 0, rider: 0 };
let spawnUnitAt = null; // builds one soldier for the current battle (set in buildUnits)
const reinforceFeedAt = { blue: -99, red: -99 };
let kills = 0;

// Cinder Host captain and morale. While the captain lives the host holds together.
// When he falls the host breaks: soldiers start to run, and more run as their numbers drop.
let redCaptain = null;
let leaderByPlayer = false; // your own strike felled the enemy leader in this battle
let redBroken = false;
let redRouted = 0;
let blueBroken = false;
let blueRouted = 0;
let blueRoutTold = false;
let blueAllFleeTold = false;
let moraleTimer = 0;
let routTold = false;
let allFleeTold = false;
let announceTimer = 0;
const MORALE_TICK = 1.8;
// Morale: each side holds together while it has men. A side that has lost too many men
// loses heart, breaks, and its soldiers start to run instead of fighting to the last one.
const MORALE_RULES = {
  breakAt: 40, // a side below this morale breaks and runs
  power: 0.8, // how fast morale falls as a side loses men (higher = later break)
  captainFall: 30, // morale the foe loses when its captain falls
  playerDown: 12, // morale your side loses when you fall in a campaign battle
  minBroken: 20, // morale shown while a side is broken
};

let camPos = new THREE.Vector3(0, 16, 62);
let camYawOffset = 0;
let camPitch = 0.08;
let shake = 0;
let damageFlash = 0;
let hitmarkerT = 0;
let timeSinceHurt = 99;
let hoofTimer = 0;
let playerIframes = 0;

// Downed in a campaign battle: the hero falls, and his men fight on without him.
const DOWNED_RETREAT_MIN = 3; // soldiers still standing when you fall, needed to carry you off
const DOWNED_SPEED = 3; // the rest of the fight runs this many times faster
const DOWNED_MAX_TIME = 40; // longest we wait for the fight to settle (battle seconds)
let playerDown = false;
let downTimer = 0;
let alliesAtFall = 0;

// Siege battles: a castle rises on the field, and one side storms it while the other holds it.
let castle = null;
let terrain = null; // Atland moat and bridge, or the steep Azarath climb
let rampObj = null; // the wheeled siege ramp in a ramp-method siege
let ramObj = null; // the wheeled battering ram in a ram-method siege
let ramSwing = 0;
let siegeInfo = null; // { side, placeName, gateHp, gateMax, method, breached, rampHp, rampMax, rampZ, rampDocked }
let pitGroup = null; // the walled fighting pit used for tournaments
const PIT_RADIUS = 20.5;
const GATE_BATTER = { foot: 1.4, rider: 0.9, archer: 0.6 }; // gate damage each attacker does per second
const GATE_REACH = 4.6; // how close an attacker must stand to hit the gate
const GATE_PLAYER_HIT = 16; // gate damage from one sword swing
// The siege ramp starts south of the wall and is wheeled up to it, east of the gate.
const RAMP_X = 14;
const RAMP_START_Z = 8;
const RAMP_END_Z = -17.0; // docked: south foot at z -7, top at the wall, north foot inside at z -26
const RAMP_HEIGHT = 5.5;
const RAMP_UP_LEN = 10;
const RAMP_DOWN_LEN = 9;

function isTournamentBattle() {
  return battleMode === 'campaign' && !!campaignFight && campaignFight.type === 'tournament';
}
// The last round of a tournament is a free-for-all: every fighter is out for himself, so
// the rivals strike the nearest fighter, friend or foe, and not only the player.
function isFreeForAll() {
  return isTournamentBattle() && (campaignFight.round || 1) >= (campaignFight.rounds || 3);
}

// Height of the docked siege ramp bridge at a world point (0 when not on it).
function rampHeightAt(x, z) {
  if (!siegeInfo || !rampObj || siegeInfo.method !== 'ramp' || !siegeInfo.rampDocked) return 0;
  if (Math.abs(x - RAMP_X) > 3.7) return 0;
  const lz = z - rampObj.position.z;
  if (lz > RAMP_UP_LEN || lz < -RAMP_DOWN_LEN) return 0;
  if (lz >= 0) return RAMP_HEIGHT * (1 - lz / RAMP_UP_LEN);
  return RAMP_HEIGHT * (1 + lz / RAMP_DOWN_LEN);
}

let endPending = false;
let endResult = 'victory';
let endTimer = 0;
let hudCache = {};
let forceLandscape = false;

// Troop orders for the player's side. Each squad gets its own order, so the riders can
// charge while the infantry holds a line.
const SQUADS = ['riders', 'foot', 'archers'];
const SQUAD_NAMES = { riders: 'Riders', foot: 'Infantry', archers: 'Archers' };
// How far behind the shared front line each squad stands in the full battle line.
const SQUAD_BACK = { riders: 6.6, foot: 0, archers: 3.6 };
const TEN_PACES = 10; // metres a squad moves with Advance or Back
const SQUAD_OF_KIND = { rider: 'riders', foot: 'foot', archer: 'archers' };
const orders = {
  riders: { mode: 'line', anchor: new THREE.Vector3(), yaw: 0 },
  foot: { mode: 'line', anchor: new THREE.Vector3(), yaw: 0 },
  archers: { mode: 'line', anchor: new THREE.Vector3(), yaw: 0, fire: true },
};
let selectedSquad = 'all'; // 'all' | 'riders' | 'foot' | 'archers'

const input = {
  forward: false,
  back: false,
  left: false,
  right: false,
  blockMouse: false,
  blockKey: false,
  jumpPressed: false,
};

// Touch input (on-screen stick and buttons) is kept apart from keyboard and mouse input.
const touch = {
  forward: false,
  back: false,
  left: false,
  right: false,
  block: false,
};

function clearInput() {
  input.forward = false;
  input.back = false;
  input.left = false;
  input.right = false;
  input.blockMouse = false;
  input.blockKey = false;
  input.jumpPressed = false;
  touch.forward = false;
  touch.back = false;
  touch.left = false;
  touch.right = false;
  touch.block = false;
  resetTouchUI();
}

// ------------------------------------------------------------ Particles
const particles = [];
const particleGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
const bloodMat = new THREE.MeshBasicMaterial({ color: 0x9c241c });
const dustMat = new THREE.MeshBasicMaterial({ color: 0xd8c79a, transparent: true, opacity: 0.55, depthWrite: false });

// Blood pools: flat dark-red splats left on the ground where soldiers fall.
const BLOOD_POOL_MAX = 320;
const bloodPoolGeo = new THREE.CircleGeometry(1, 9);
const bloodPoolMats = [
  new THREE.MeshBasicMaterial({ color: 0x7a120f, transparent: true, opacity: 0.9, depthWrite: false }),
  new THREE.MeshBasicMaterial({ color: 0x9c1f18, transparent: true, opacity: 0.84, depthWrite: false }),
];
const bloodPools = [];
let bloodPoolNext = 0;
let bloodPoolCount = 0; // pools left on the field this battle

function initParticles() {
  for (let i = 0; i < 140; i += 1) {
    const mesh = new THREE.Mesh(particleGeo, bloodMat);
    mesh.visible = false;
    scene.add(mesh);
    particles.push({ mesh, active: false, vel: new THREE.Vector3(), life: 0, maxLife: 1, grav: 0, size: 1 });
  }
  for (let i = 0; i < BLOOD_POOL_MAX; i += 1) {
    const mesh = new THREE.Mesh(bloodPoolGeo, bloodPoolMats[i % 2]);
    mesh.visible = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    bloodPools.push(mesh);
  }
}

function spawnParticle(mat, x, y, z, vx, vy, vz, life, grav, size) {
  let p = null;
  for (const q of particles) {
    if (!q.active) {
      p = q;
      break;
    }
  }
  if (!p) return;
  p.active = true;
  p.mesh.material = mat;
  p.mesh.visible = true;
  p.mesh.position.set(x, y, z);
  p.mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
  p.vel.set(vx, vy, vz);
  p.life = life;
  p.maxLife = life;
  p.grav = grav;
  p.size = size;
  p.mesh.scale.setScalar(size);
}

function spawnBlood(x, y, z, dx, dz, n = 6) {
  for (let i = 0; i < n; i += 1) {
    const a = Math.random() * 6.283;
    const s = 1.2 + Math.random() * 3.8;
    spawnParticle(
      bloodMat,
      x + (Math.random() - 0.5) * 0.3,
      y + (Math.random() - 0.5) * 0.4,
      z + (Math.random() - 0.5) * 0.3,
      dx * 2.4 + Math.cos(a) * s,
      1.6 + Math.random() * 3.8,
      dz * 2.4 + Math.sin(a) * s,
      0.45 + Math.random() * 0.35,
      16,
      0.75 + Math.random() * 1.05
    );
  }
}

// A splat on the ground: one large pool and a few droplets thrown around it.
// On the Azarath slope each splat tilts with the hill so it lies flat on the grass.
function spawnBloodPool(x, z, size = 1) {
  if (!bloodPools.length) return;
  const n = 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i += 1) {
    let bx = x;
    let bz = z;
    let r;
    if (i === 0) {
      r = (0.5 + Math.random() * 0.35) * size;
    } else {
      const a = Math.random() * 6.283;
      const d = (0.5 + Math.random() * 0.95) * size;
      bx += Math.cos(a) * d;
      bz += Math.sin(a) * d;
      r = (0.1 + Math.random() * 0.2) * size;
    }
    const rise = terrain ? terrain.groundY(bx, bz + 0.5) - terrain.groundY(bx, bz - 0.5) : 0;
    const gy = terrain ? terrain.groundY(bx, bz) : 0;
    const decal = bloodPools[bloodPoolNext];
    bloodPoolNext = (bloodPoolNext + 1) % bloodPools.length;
    decal.position.set(bx, gy + 0.035 + (i === 0 ? 0 : 0.004), bz);
    decal.rotation.set(-Math.PI / 2 + Math.atan(-rise), 0, Math.random() * 6.283);
    decal.scale.set(r, r * (0.75 + Math.random() * 0.4), 1);
    decal.visible = true;
  }
  bloodPoolCount += 1;
}

function spawnDust(x, z, n = 3) {
  for (let i = 0; i < n; i += 1) {
    spawnParticle(
      dustMat,
      x + (Math.random() - 0.5) * 0.7,
      0.15 + Math.random() * 0.2,
      z + (Math.random() - 0.5) * 0.7,
      (Math.random() - 0.5) * 1.6,
      0.6 + Math.random() * 0.9,
      (Math.random() - 0.5) * 1.6,
      0.5 + Math.random() * 0.35,
      -0.25,
      1.1 + Math.random() * 0.9
    );
  }
}

function updateParticles(dt) {
  for (const p of particles) {
    if (!p.active) continue;
    p.life -= dt;
    if (p.life <= 0) {
      p.active = false;
      p.mesh.visible = false;
      continue;
    }
    p.vel.y -= p.grav * dt;
    p.mesh.position.x += p.vel.x * dt;
    p.mesh.position.y += p.vel.y * dt;
    p.mesh.position.z += p.vel.z * dt;
    const floor = (terrain ? terrain.groundY(p.mesh.position.x, p.mesh.position.z) : 0) + 0.06;
    if (p.mesh.position.y < floor) {
      p.mesh.position.y = floor;
      p.vel.y = 0;
      p.vel.x *= 0.8;
      p.vel.z *= 0.8;
    }
    const k = clamp(p.life / p.maxLife, 0, 1);
    p.mesh.scale.setScalar(p.size * (0.35 + 0.65 * k));
  }
}

function clearParticles() {
  for (const p of particles) {
    p.active = false;
    p.mesh.visible = false;
  }
  for (const d of bloodPools) d.visible = false;
  bloodPoolNext = 0;
  bloodPoolCount = 0;
}

// ------------------------------------------------------------ Battle context
const ctx = {
  get player() {
    return player;
  },
  get units() {
    return units;
  },
  findTarget(unit) {
    let best = null;
    let bestScore = Infinity;
    const ffa = isFreeForAll();
    for (const u of units) {
      if (!u.alive) continue;
      // In a free-for-all every other fighter is a target. Otherwise, only the other team.
      if (ffa ? u === unit : u.team === unit.team) continue;
      // Soldiers on the wall are out of reach of ground troops; only archers can shoot up at them.
      if (u.onWall && !unit.isArcher) continue;
      const dx = u.pos.x - unit.pos.x;
      const dz = u.pos.z - unit.pos.z;
      const d = Math.hypot(dx, dz);
      const score = d;
      if (score < bestScore) {
        bestScore = score;
        best = u;
      }
    }
    return best;
  },
  // Where an allied unit should stand for its squad's order. Null means charge freely.
  getOrder(unit) {
    if (unit.team !== 'blue' || !unit.slot || !player || !player.alive) return null;
    const order = orders[SQUAD_OF_KIND[unit.originKind || unit.kind]];
    if (!order || order.mode === 'charge') return null;
    const inLine = order.mode === 'line' || order.mode === 'hold';
    const yaw = inLine ? order.yaw : player.yaw;
    const ax = inLine ? order.anchor.x : player.pos.x;
    const az = inLine ? order.anchor.z : player.pos.z;
    const lz = unit.slot.z + (inLine ? 0 : 4.5);
    const rx = -Math.cos(yaw);
    const rz = Math.sin(yaw);
    const bx = -Math.sin(yaw);
    const bz = -Math.cos(yaw);
    return {
      x: ax + rx * unit.slot.x + bx * lz,
      z: az + rz * unit.slot.x + bz * lz,
      yaw,
      hold: order.mode === 'hold',
      fire: order.fire !== false,
    };
  },
  onSwing(unit) {
    if (!player || (unit.isArcher && unit.attackKind === 'ranged')) return;
    const d = Math.hypot(unit.pos.x - player.pos.x, unit.pos.z - player.pos.z);
    const v = clamp(1 - d / 36, 0, 1) * 0.55;
    if (v > 0.04) sfx.swing(v);
  },
  isBlocked(target, attacker) {
    if (!target.blocking || !attacker) return false;
    const dx = attacker.pos.x - target.pos.x;
    const dz = attacker.pos.z - target.pos.z;
    const d = Math.hypot(dx, dz) || 1;
    return (dx * Math.sin(target.yaw) + dz * Math.cos(target.yaw)) / d > 0.12;
  },
  playerInvulnerable() {
    return playerIframes > 0;
  },
  onPlayerDamaged(dmg, blocked) {
    timeSinceHurt = 0;
    if (blocked) {
      sfx.clang();
      damageFlash = Math.max(damageFlash, 0.24);
      shake = Math.max(shake, 0.16);
    } else {
      playerIframes = 0.6;
      sfx.hurt();
      damageFlash = Math.min(1, damageFlash + 0.85);
      shake = Math.max(shake, 0.5);
      if (player) spawnBlood(player.pos.x, player.isMounted ? 1.7 : 1.2, player.pos.z, 0, 0, 6);
    }
  },
  resolveAIHit(unit) {
    resolveAIHit(unit);
  },
  onUnitDied(unit, killer, byPlayer) {
    handleUnitDied(unit, killer, byPlayer);
  },
  onUnitRouted() {
    if (state !== 'playing') return;
    refillField();
    if (!units.some((u) => u.alive && u.team === 'red') && reserveTotal(redReserve) === 0) endBattle('victory');
  },
  blood(x, y, z, dx, dz, n) {
    spawnBlood(x, y, z, dx, dz, n);
  },
  fleeTarget(unit) {
    if (pitGroup) return false; // nobody runs from the fighting pit
    return castle ? castle.fleeTarget(unit.pos.x, unit.pos.z) : null;
  },
  // Archers cannot shoot through castle walls, but they can shoot down at foes by the walls.
  shootBlocked(unit, target) {
    if (!castle) return false;
    // Archers on the wall shoot over the battlements, and archers below can shoot up at them.
    if (unit.onWall || target.onWall) return false;
    if (!castle.blockedLine(unit.pos.x, unit.pos.z, target.pos.x, target.pos.z)) return false;
    const insideU = castle.inside(unit.pos.x, unit.pos.z);
    const insideT = castle.inside(target.pos.x, target.pos.z);
    if (insideU !== insideT) {
      const out = insideU ? target : unit;
      if (Math.abs(out.pos.x) < 18 && Math.abs(out.pos.z - CASTLE_LAYOUT.frontZ) <= 9) return false;
    }
    return true;
  },
};

// ------------------------------------------------------------ Units
// Both armies start in ranks on opposite sides of the field, facing each other.
// A siege swaps this layout: the attackers rank outside the gate and the defenders wait inside the walls.
// The field is wide, so both armies start far apart and there is time to set the line.
const FIELD_LAYOUT = {
  blue: { x: 0, z: 16, yaw: Math.PI },
  red: { x: 0, z: -34, yaw: 0 },
  player: { x: 0, z: 50, yaw: Math.PI },
};
let layout = FIELD_LAYOUT;

function buildFormation() {
  // Local formation offsets: x is to the rider's right, z is toward the back.
  const foot = [];
  for (let i = 0; i < 7; i += 1) foot.push({ x: (i - 3) * 1.6, z: 0 });
  for (let i = 0; i < 6; i += 1) foot.push({ x: (i - 2.5) * 1.6, z: 1.7 });
  const archer = [];
  for (let i = 0; i < 8; i += 1) archer.push({ x: (i - 3.5) * 1.6, z: 3.6 });
  const rider = [];
  for (let i = 0; i < 8; i += 1) rider.push({ x: (i - 3.5) * 2.6, z: 6.6 });
  return { foot, archer, rider };
}

// World position of a formation slot around an anchor that faces anchor.yaw.
function slotPosition(anchor, slot) {
  const rx = -Math.cos(anchor.yaw);
  const rz = Math.sin(anchor.yaw);
  const bx = -Math.sin(anchor.yaw);
  const bz = -Math.cos(anchor.yaw);
  return {
    x: anchor.x + rx * slot.x + bx * slot.z,
    z: anchor.z + rz * slot.x + bz * slot.z,
  };
}

function addLineSpawns(spawns, formation, anchor, team, counts) {
  // Each kind of soldier stands in its own part of the line. Big hosts widen the line and
  // stack extra ranks behind it; the kinds behind move back to make room for those ranks.
  let extraBack = 0;
  for (const kind of ['foot', 'archer', 'rider']) {
    const slots = formation[kind];
    const frontZ = Math.min(...slots.map((q) => q.z)) + extraBack;
    const count = Math.max(0, Math.floor(counts[kind] || 0));
    if (count <= 0) continue;
    if (count <= slots.length) {
      for (let i = 0; i < count; i += 1) {
        const slot = { x: slots[i].x, z: slots[i].z + extraBack };
        const p = slotPosition(anchor, slot);
        spawns.push({ x: p.x, z: p.z, kind, team, yaw: anchor.yaw, slot });
      }
      continue;
    }
    const spacing = kind === 'rider' ? 2.6 : 1.6;
    const rowGap = kind === 'rider' ? 2.5 : 1.35;
    const maxCols = kind === 'rider' ? 26 : 34;
    const cols = Math.min(maxCols, Math.max(slots.length, Math.ceil(Math.sqrt(count * 2.6))));
    const rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i += 1) {
      const rank = Math.floor(i / cols);
      const rowStart = rank * cols;
      const rowCount = Math.min(cols, count - rowStart);
      const col = i - rowStart;
      const frac = rowCount > 1 ? col / (rowCount - 1) - 0.5 : 0;
      const slot = { x: frac * (rowCount - 1) * spacing, z: frontZ + rank * rowGap };
      const p = slotPosition(anchor, slot);
      spawns.push({ x: p.x, z: p.z, kind, team, yaw: anchor.yaw, slot });
    }
    extraBack += (rows - 1) * rowGap + 1.2;
  }
}

// Wall archers stand on the battlements: over the gatehouse gate and along the front wall.
const WALL_SLOTS = [
  { x: -2.6, y: 5.8, z: -18.5 }, { x: 0, y: 5.8, z: -18.5 }, { x: 2.6, y: 5.8, z: -18.5 },
  { x: -4.4, y: 5.48, z: -17.5 }, { x: 4.4, y: 5.48, z: -17.5 },
  { x: -6.4, y: 5.48, z: -17.5 }, { x: 6.4, y: 5.48, z: -17.5 },
  { x: -8.45, y: 5.48, z: -17.5 }, { x: 8.45, y: 5.48, z: -17.5 },
  { x: -10.5, y: 5.48, z: -17.5 }, { x: 10.5, y: 5.48, z: -17.5 },
  { x: -12.5, y: 5.48, z: -17.5 }, { x: 12.5, y: 5.48, z: -17.5 },
  { x: -14.5, y: 5.48, z: -17.5 }, { x: 14.5, y: 5.48, z: -17.5 },
  { x: -16.35, y: 5.48, z: -17.5 }, { x: 16.35, y: 5.48, z: -17.5 },
  { x: -18.2, y: 5.48, z: -17.5 }, { x: 18.2, y: 5.48, z: -17.5 },
];
const EMPTY_LOADOUT = { damageMul: 1, hpBonus: 0, reachBonus: 0, swingMul: 1, knockMul: 1, moveMul: 1 };
let capName = 'Captain'; // the enemy captain's name for this battle
let playerKnock = 1; // knockback share of the player's weapon
let playerWeaponLook = 'sword'; // 'sword' | 'axe' | 'hammer' | 'bow'
let playerBow = false;

function reserveTotal(res) {
  return res.foot + res.archer + res.rider;
}

// Split one side's troops into the part that starts on the field and the part that waits in
// reserve. The men on the field keep the same mix of foot, archers and riders as the whole force.
function splitWave(counts, cap) {
  const total = counts.foot + counts.archer + counts.rider;
  if (total <= cap) return { wave: { ...counts }, rest: { foot: 0, archer: 0, rider: 0 } };
  const wave = { foot: 0, archer: 0, rider: 0 };
  let used = 0;
  const frac = [];
  for (const k of ['foot', 'archer', 'rider']) {
    const exact = (counts[k] / total) * cap;
    wave[k] = Math.floor(exact);
    used += wave[k];
    frac.push({ k, f: exact - wave[k] });
  }
  frac.sort((a, b) => b.f - a.f);
  for (let i = 0; used < Math.floor(cap); i += 1) {
    wave[frac[i % 3].k] += 1;
    used += 1;
  }
  return { wave, rest: { foot: counts.foot - wave.foot, archer: counts.archer - wave.archer, rider: counts.rider - wave.rider } };
}

function fieldAlive(team) {
  let n = 0;
  for (const u of units) if (u.alive && u.team === team) n += 1;
  return n;
}
// Soldiers still with an army: on the field plus those waiting in reserve. The player is not counted.
function blueStanding() {
  let n = reserveTotal(blueReserve);
  for (const u of units) if (u.alive && u.team === 'blue' && !u.isPlayer) n += 1;
  return n;
}
function redStanding() {
  let n = reserveTotal(redReserve);
  for (const u of units) if (u.alive && u.team === 'red') n += 1;
  return n;
}
// Where fresh soldiers step onto the field: behind their own line, or inside the castle for defenders.
function reserveSpawnSpot(team) {
  if (siegeInfo) {
    const inside = (siegeInfo.side === 'attack' && team === 'red') || (siegeInfo.side === 'defend' && team === 'blue');
    if (inside) {
      const z = -34 + Math.random() * 10;
      return { x: -14 + Math.random() * 28, z, yaw: 0, y: terrain ? terrain.groundY(0, z) : 0 };
    }
    return { x: -10 + Math.random() * 20, z: 24 + Math.random() * 8, yaw: Math.PI };
  }
  if (team === 'blue') return { x: -9 + Math.random() * 18, z: 46 + Math.random() * 8, yaw: Math.PI };
  return { x: -9 + Math.random() * 18, z: -64 - Math.random() * 8, yaw: 0 };
}
// Bring soldiers from the reserves onto the field, up to the cap for this battle.
function refillField() {
  if (state !== 'playing') return;
  const cap = fieldCap();
  for (const team of ['blue', 'red']) {
    const res = team === 'blue' ? blueReserve : redReserve;
    while (reserveTotal(res) > 0 && fieldAlive(team) < cap) {
      if (!spawnReserveUnit(team)) break;
    }
  }
}
// The next soldier from the reserve steps onto the field.
function spawnReserveUnit(team) {
  const res = team === 'blue' ? blueReserve : redReserve;
  const total = reserveTotal(res);
  if (total <= 0 || !spawnUnitAt) return false;
  let roll = Math.random() * total;
  let kind = 'foot';
  for (const k of ['foot', 'archer', 'rider']) {
    if (roll < res[k]) {
      kind = k;
      break;
    }
    roll -= res[k];
  }
  res[kind] -= 1;
  const spot = reserveSpawnSpot(team);
  spawnUnitAt({ x: spot.x, z: spot.z, y: spot.y || 0, kind, team, yaw: spot.yaw });
  if (gameTime - reinforceFeedAt[team] > 6) {
    reinforceFeedAt[team] = gameTime;
    if (team === 'blue') pushFeed('Reinforcements have arrived!', 'good');
    else pushFeed(`${foeName}: reinforcements have arrived!`, 'warn');
  }
  return true;
}

// Build a queue of kingdom/rank looks for one team in a battle. A campaign setup supplies
// exact lists; arena fights and spare soldiers get a mixed fallback list.
function weightedLookRank(weights) {
  let r = Math.random();
  for (let i = 0; i < weights.length; i += 1) {
    if (r < weights[i]) return i;
    r -= weights[i];
  }
  return 0;
}
function makeLookQueue(looks, counts, faction, elite) {
  const q = {};
  const weights = elite ? [0.2, 0.3, 0.3, 0.2] : [0.5, 0.3, 0.15, 0.05];
  for (const k of ['foot', 'archer', 'rider']) {
    const src = looks && Array.isArray(looks[k]) ? looks[k] : null;
    const arr = src ? src.map((l) => ({ ...l })) : [];
    while (arr.length < Math.max(0, counts[k] || 0)) {
      arr.push({ rank: weightedLookRank(weights), faction, variant: (Math.random() * 4) | 0 });
    }
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    q[k] = arr;
  }
  return q;
}

// Campaign battles use the real party and foe counts, plus the faction traits.
function buildUnits() {
  units = [];
  player = null;
  redCaptain = null;
  blueReserve = { foot: 0, archer: 0, rider: 0 };
  redReserve = { foot: 0, archer: 0, rider: 0 };
  reinforceFeedAt.blue = -99;
  reinforceFeedAt.red = -99;
  const formation = buildFormation();
  const spawns = [{ x: layout.player.x, z: layout.player.z, kind: 'player', team: 'blue', yaw: layout.player.yaw }];
  const setup = battleMode === 'campaign' && campaignFight && campaign ? campaign.getBattleSetup(campaignFight) : null;
  const allyTrait = setup ? setup.allyTrait : null;
  const enemyTrait = setup ? setup.enemyTrait : null;
  // Vanguard (player side) holds the south line; the Cinder Host holds the north line.
  const blueCounts = setup ? { ...setup.allies } : { foot: 13, archer: 8, rider: 8 };
  const redCounts = setup ? { ...setup.enemies } : { foot: 13, archer: 8, rider: 9 };
  // Who fights and how high their rank is. Each spawn takes one look from its team's queue.
  const foeLookFaction = (setup && setup.foeFaction) || ARENA_FOE;
  const lookQueue = {
    blue: makeLookQueue(setup && setup.allyLooks, blueCounts, (setup && setup.allyFaction) || PLAYER_FACTION, false),
    red: makeLookQueue(setup && setup.enemyLooks, redCounts, foeLookFaction, true),
  };
  // Castle archers leave the line and take their place on the walls. They stand on the field
  // from the start, so they count toward the first wave.
  const wall = setup && setup.wallArchers ? setup.wallArchers : { blue: 0, red: 0 };
  const cap = fieldCap();
  const blueCap = cap - 1; // the player takes one place on the blue side
  const wallBlue = Math.min(blueCounts.archer, wall.blue || 0, blueCap);
  const wallRed = Math.min(redCounts.archer, wall.red || 0, cap);
  blueCounts.archer -= wallBlue;
  redCounts.archer -= wallRed;
  // Each side keeps at most `cap` soldiers on the field. In a campaign battle the rest
  // wait as reserves and come in as men fall. (Arena sides are 30 each, so none wait.)
  const blueSplit = splitWave(blueCounts, blueCap - wallBlue);
  blueReserve = blueSplit.rest;
  const redSplit = splitWave(redCounts, cap - wallRed);
  redReserve = redSplit.rest;
  addLineSpawns(spawns, formation, layout.blue, 'blue', blueSplit.wave);
  addLineSpawns(spawns, formation, layout.red, 'red', redSplit.wave);
  for (const [team, n] of [['blue', wallBlue], ['red', wallRed]]) {
    for (let i = 0; i < n; i += 1) {
      const sl = WALL_SLOTS[i];
      if (!sl) break;
      spawns.push({ x: sl.x, y: sl.y + (terrain ? terrain.baseY : 0), z: sl.z, kind: 'archer', team, yaw: 0, onWall: true });
    }
  }
  // One rider in the middle of the Cinder Host's rank is their captain. Tournaments have
  // no captain: every rival fights on to the end, so nobody breaks and runs from the pit.
  const redRiders = spawns.filter((s) => s.team === 'red' && s.kind === 'rider' && !s.onWall);
  const redSpawns = spawns.filter((s) => s.team === 'red' && !s.onWall);
  if (!isTournamentBattle()) {
    if (redRiders.length) redRiders[Math.floor(redRiders.length / 2)].captain = true;
    else if (redSpawns.length) redSpawns[Math.floor(redSpawns.length / 2)].captain = true;
  }
  capName = (setup && setup.captain) || 'Captain';
  playerKnock = 1;
  playerWeaponLook = 'sword';
  playerBow = false;
  // Builds one soldier from a spawn point and puts them on the field.
  spawnUnitAt = (sp) => {
    let model;
    let stats;
    const isPlayer = sp.kind === 'player';
    const isCaptain = !!sp.captain;
    // The kingdom and rank look for this soldier.
    let look;
    if (isPlayer) {
      look = { rank: 3, faction: PLAYER_FACTION, variant: 0 };
    } else if (isCaptain) {
      look = { rank: 3, faction: foeLookFaction, variant: (Math.random() * 4) | 0 };
    } else {
      const q = lookQueue[sp.team] && lookQueue[sp.team][sp.kind];
      look = q && q.length ? q.pop() : { rank: 0, faction: sp.team === 'blue' ? PLAYER_FACTION : foeLookFaction, variant: 0 };
    }
    if (isPlayer) {
      // In a campaign fight, equipped weapon and armor change the player's damage, health,
      // reach, swing speed, knockback and horse speed.
      const loadout = battleMode === 'campaign' && campaign ? campaign.getBattleLoadout() : EMPTY_LOADOUT;
      const swing = loadout.swingMul || 1;
      playerWeaponLook = loadout.look || 'sword';
      playerBow = !!loadout.bow;
      model = makeMounted('blue', { isPlayer: true, palette: HORSE_PALETTES[0], weapon: playerWeaponLook, faction: 'grey', rank: 3, variant: 0 });
      stats = {
        ...STATS.player,
        damage: STATS.player.damage * loadout.damageMul,
        hp: STATS.player.hp + loadout.hpBonus,
        reach: STATS.player.reach + (loadout.reachBonus || 0),
        attackDur: STATS.player.attackDur / swing,
        hitAt: STATS.player.hitAt / swing,
        cooldown: STATS.player.cooldown / swing,
        maxSpeed: STATS.player.maxSpeed * (loadout.moveMul || 1),
      };
      if (playerBow) {
        // Bow: arrows fly at the clicked foe. Draw speed, damage and range follow the weapon.
        stats.rangedDamage = 30 * loadout.damageMul;
        stats.rangedDur = 0.95 / swing;
        stats.rangedHitAt = 0.72 / swing;
        stats.rangedCooldown = 1.05 / swing;
        stats.range = loadout.range || 36;
      }
      playerKnock = loadout.knockMul || 1;
    } else if (isCaptain) {
      model = makeMounted('red', { captain: true, faction: look.faction, rank: 3, variant: look.variant });
      stats = { ...STATS.enemyCaptain, hp: (setup && setup.captainHp) || STATS.enemyCaptain.hp };
    } else if (sp.kind === 'rider') {
      model = makeMounted(sp.team, { faction: look.faction, rank: look.rank, variant: look.variant });
      stats = sp.team === 'blue' ? STATS.allyRider : STATS.enemyRider;
    } else if (sp.kind === 'archer') {
      model = makeFoot(sp.team, { archer: true, faction: look.faction, rank: look.rank, variant: look.variant });
      stats = sp.team === 'blue' ? STATS.allyArcher : STATS.enemyArcher;
    } else {
      model = makeFoot(sp.team, { faction: look.faction, rank: look.rank, variant: look.variant });
      stats = sp.team === 'blue' ? STATS.allyFoot : STATS.enemyFoot;
    }
    // Skills and faction traits: copy the shared stats object before changing it.
    if (setup) {
      if (setup.allySkillMul && setup.allySkillMul !== 1 && sp.team === 'blue' && !isPlayer) {
        stats = { ...stats };
        if (stats.damage) stats.damage *= setup.allySkillMul;
        if (stats.rangedDamage) stats.rangedDamage *= setup.allySkillMul;
      }
      const tr = sp.team === 'blue' ? allyTrait : enemyTrait;
      if (tr) {
        stats = { ...stats };
        if (tr.meleeMul) stats.damage = (stats.damage || 0) * tr.meleeMul;
        // Rider bonus: Grey riders and the mounted player hit harder on top of meleeMul.
        if (tr.riderMul && (sp.kind === 'rider' || isPlayer)) {
          stats.damage = (stats.damage || 0) * tr.riderMul;
          if (stats.rangedDamage) stats.rangedDamage *= tr.riderMul;
        }
        if (tr.rangedMul && stats.rangedDamage) stats.rangedDamage *= tr.rangedMul;
        if (tr.rangeMul && stats.range) stats.range *= tr.rangeMul;
      }
    }
    const unit = new Unit({ team: sp.team, kind: sp.kind, isPlayer, isCaptain, onWall: !!sp.onWall, stats, x: sp.x, y: sp.y || 0, z: sp.z, yaw: sp.yaw, weaponLook: isPlayer ? playerWeaponLook : null, isBow: isPlayer && playerBow }, model);
    unit.look = look;
    unit.troopRank = look.rank;
    unit.troopFaction = look.faction;
    if (isCaptain) redCaptain = unit;
    if (sp.team === 'blue' && !isPlayer && sp.slot && !sp.onWall) unit.slot = sp.slot;
    scene.add(model.root);
    units.push(unit);
    if (isPlayer) player = unit;
  };
  for (const sp of spawns) spawnUnitAt(sp);
  blueTotal = units.filter((u) => u.team === 'blue').length + reserveTotal(blueReserve);
  redTotal = units.filter((u) => u.team === 'red').length + reserveTotal(redReserve);
}

function clearUnits() {
  for (const u of units) {
    scene.remove(u.root);
    disposeModel(u.model);
  }
  for (const m of horseCorpses) {
    scene.remove(m.root);
    disposeModel(m);
  }
  horseCorpses = [];
  units = [];
  player = null;
}

// ------------------------------------------------------------ Combat resolution
function resolveAIHit(unit) {
  if (unit.attackKind === 'ranged') {
    fireArrow(unit, unit.target);
    return;
  }
  const t = unit.target;
  if (!t || !t.alive) return;
  // A soldier on the wall is out of reach of a sword.
  if (t.onWall) return;
  // Castle walls and the shut gate come between a fighter and his foe.
  if (castle && castle.blockedLine(unit.pos.x, unit.pos.z, t.pos.x, t.pos.z)) return;
  const dx = t.pos.x - unit.pos.x;
  const dz = t.pos.z - unit.pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist > unit.stats.reach + t.radius + 0.45) return;
  const fx = Math.sin(unit.yaw);
  const fz = Math.cos(unit.yaw);
  if (dist > 0.4 && (dx * fx + dz * fz) / dist < 0.15) return;
  const nx = dx / (dist || 1);
  const nz = dz / (dist || 1);
  const dmg = unit.stats.damage * (0.85 + Math.random() * 0.3);
  const byPlayer = !!(unit && unit.isPlayer);
  const blocked = t.isPlayer ? ctx.isBlocked(t, unit) : false;
  // A hit in the player's short mercy window is ignored, for horse and rider alike.
  if (t.isPlayer && !blocked && ctx.playerInvulnerable()) return;
  const topSpeed = unit.stats.maxSpeed || unit.stats.speed || 0;
  const charge = unit.isMounted && topSpeed > 0 && unit.speed >= 0.78 * topSpeed;
  if (!blocked && charge && t.isMounted) {
    // A rider at full gallop who strikes another rider's chest knocks him off his horse.
    const killed = t.takeDamage(dmg, unit, ctx, { kb: 2.8 });
    if (!killed && t.alive && t.isMounted) dismountUnit(t, { killedHorse: false, killer: unit, byPlayer });
    if (!t.isPlayer) {
      spawnBlood(t.pos.x - nx * t.radius * 0.6, 2.2, t.pos.z - nz * t.radius * 0.6, nx, nz, 7);
      const d = Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
      const v = clamp(1 - d / 34, 0, 1);
      if (v > 0.05) sfx.hit(v * 0.55);
    }
    return;
  }
  if (!blocked && t.isMounted && Math.random() < 0.3) {
    // Some blows on a rider land on his horse instead.
    const dead = damageHorse(t, dmg, unit, byPlayer);
    spawnBlood(t.pos.x - nx * 0.7, 1.35, t.pos.z - nz * 0.7, nx, nz, dead ? 10 : 5);
    if (!t.isPlayer) {
      const d = Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
      const v = clamp(1 - d / 34, 0, 1);
      if (v > 0.05) sfx.hit(v * 0.55);
    }
    return;
  }
  t.takeDamage(dmg, unit, ctx, { kb: 1.8 });
  if (!t.isPlayer) {
    spawnBlood(t.pos.x - nx * t.radius * 0.6, t.isMounted ? 2.2 : 1.25, t.pos.z - nz * t.radius * 0.6, nx, nz, 6);
    const d = Math.hypot(t.pos.x - player.pos.x, t.pos.z - player.pos.z);
    const v = clamp(1 - d / 34, 0, 1);
    if (v > 0.05) sfx.hit(v * 0.55);
  }
}

// ------------------------------------------------------------ Horses and dismounting
// A rider whose horse dies, or who is knocked off at full gallop, fights on foot from then on.
function dismountUnit(u, opts = {}) {
  if (!u || !u.alive || !u.isMounted || u.onWall) return;
  const wasPlayer = u.isPlayer;
  const px = u.pos.x;
  const pz = u.pos.z;
  const py = u.pos.y || 0;
  const yaw = u.yaw;
  const oldModel = u.model;
  const oldRoot = u.root;

  u.isMounted = false;
  u.horseHp = 0;
  u.kind = 'foot';
  u.speed = 0;
  u.moveSpeed = 0;
  u.attackT = -1;
  u.hitDone = false;
  u.pendingStrike = null;
  u.attackCooldown = Math.max(u.attackCooldown, 0.45);
  u.blocking = false;
  if (wasPlayer) {
    u.stats = { ...u.stats, maxSpeed: 5.6, reach: 2.4, radius: 0.42 };
  } else {
    const base = u.team === 'blue' ? STATS.allyFoot : STATS.enemyFoot;
    u.stats = {
      ...u.stats,
      speed: base.speed,
      reach: base.reach,
      attackDur: base.attackDur,
      hitAt: base.hitAt,
      cooldown: base.cooldown,
      radius: base.radius,
      maxSpeed: 0,
    };
  }
  u.radius = 0.42;

  // The old horse model leaves the rider. A dead horse stays on the field; a rider who is
  // only knocked off loses his horse as it bolts away.
  scene.remove(oldRoot);
  if (opts.killedHorse) {
    if (oldModel.seatRoot) oldModel.seatRoot.visible = false;
    oldModel.tilt.rotation.set(0, 0, (Math.random() < 0.5 ? 1 : -1) * 1.42);
    oldModel.tilt.position.y = 0.4;
    oldRoot.rotation.set(0, yaw, 0);
    oldRoot.position.set(px, 0, pz);
    oldModel.shadow.visible = true;
    oldRoot.visible = true;
    scene.add(oldRoot);
    horseCorpses.push(oldModel);
  } else {
    disposeModel(oldModel);
  }

  const lk = u.look || {};
  const fresh = makeFoot(u.team, {
    isPlayer: wasPlayer, captain: u.isCaptain, weapon: wasPlayer ? (u.weaponLook || 'sword') : undefined,
    faction: lk.faction, rank: lk.rank != null ? lk.rank : 0, variant: lk.variant || 0,
  });
  fresh.root.position.set(px, py, pz);
  fresh.root.rotation.y = yaw;
  scene.add(fresh.root);
  u.model = fresh;
  u.root = fresh.root;
  u.tilt = fresh.tilt;
  u.shadow = fresh.shadow;
  u.pos = fresh.root.position;
  u.blockT = 0;
  spawnDust(px, pz, 6);

  if (wasPlayer) {
    playerIframes = Math.max(playerIframes, 0.7);
    shake = Math.max(shake, 0.45);
    damageFlash = Math.min(1, damageFlash + 0.35);
    sfx.hurt();
    pushFeed(
      opts.killedHorse ? 'Your horse is killed! You are on foot — hold the shield and strike back.' : 'You are knocked off your horse! Fight on foot.',
      'warn'
    );
  } else {
    const ffa = isFreeForAll();
    const who = u.isCaptain ? capName : (u.team === 'blue' ? 'One of your riders' : (ffa ? 'A fighter' : 'An enemy rider'));
    pushFeed(
      opts.killedHorse ? `${who} is thrown down as the horse falls!` : `${who} is knocked off his horse!`,
      u.team === 'blue' ? 'warn' : (ffa ? '' : 'good')
    );
  }
}

// Damage the horse of a mounted rider. When the horse's health reaches zero the rider is thrown down.
function damageHorse(u, amount, attacker, byPlayer) {
  if (!u || !u.alive || !u.isMounted || u.horseHp <= 0) return false;
  u.horseHp = Math.max(0, u.horseHp - amount);
  if (u.isPlayer) {
    timeSinceHurt = 0;
    shake = Math.max(shake, 0.32);
    damageFlash = Math.min(1, damageFlash + 0.4);
    sfx.hit(0.9);
  }
  if (u.horseHp <= 0) {
    if (!u.onWall) spawnBloodPool(u.pos.x, u.pos.z, 1.15);
    dismountUnit(u, { killedHorse: true, killer: attacker, byPlayer: !!byPlayer });
    return true;
  }
  return false;
}

// ------------------------------------------------------------ Tap to attack
const raycaster = new THREE.Raycaster();
const tapNdc = new THREE.Vector2();
const tapSphere = new THREE.Sphere();
const tapRayHit = new THREE.Vector3();
const tapGroundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const tapGroundHit = new THREE.Vector3();
let tooFarAt = -99;

function notifyTooFar(text = 'Too far to strike — ride closer') {
  if (globalTime - tooFarAt < 1.2) return;
  tooFarAt = globalTime;
  pushFeed(text, 'warn');
}

// Nearest point where the tap ray meets a sphere, placed at world height y.
function raySphereHit(ray, x, y, z, r) {
  tapSphere.center.set(x, y, z);
  tapSphere.radius = r;
  return ray.intersectSphere(tapSphere, tapRayHit) ? tapRayHit : null;
}

// Which part of a unit did the tap ray hit: 'rider' (chest and body) or 'horse'? Null if none.
function pickUnitPart(ray, u) {
  let best = null;
  const consider = (part, hit) => {
    if (!hit) return;
    const d = hit.distanceTo(ray.origin);
    if (!best || d < best.dist) best = { dist: d, part, point: hit.clone() };
  };
  if (u.isMounted) {
    const fx = Math.sin(u.yaw);
    const fz = Math.cos(u.yaw);
    // The rider's chest, head and legs sit above the horse.
    consider('rider', raySphereHit(ray, u.pos.x, u.pos.y + 2.45, u.pos.z, 0.62));
    // The horse: barrel, then neck and head reaching forward.
    consider('horse', raySphereHit(ray, u.pos.x, u.pos.y + 1.22, u.pos.z, 1.05));
    consider('horse', raySphereHit(ray, u.pos.x + fx * 0.95, u.pos.y + 1.55, u.pos.z + fz * 0.95, 0.72));
  } else {
    consider('rider', raySphereHit(ray, u.pos.x, u.pos.y + 1.15, u.pos.z, 0.68));
    consider('rider', raySphereHit(ray, u.pos.x, u.pos.y + 0.5, u.pos.z, 0.55));
  }
  return best;
}

function playerTargetReach(u) {
  return player.stats.reach + u.radius + 0.55;
}

function startPlayerAttack(target, part, point, dirX, dirZ) {
  const p = player;
  const dl = Math.hypot(dirX, dirZ) || 1;
  dirX /= dl;
  dirZ /= dl;
  // A blow on the left side of the horse sweeps with the back swing; anything else sweeps ahead.
  const leftDot = dirX * Math.cos(p.yaw) - dirZ * Math.sin(p.yaw);
  p.pendingStrike = { target, part, point: point ? point.clone() : null, dirX, dirZ };
  p.startAttack('melee', leftDot > 0.25 ? -1 : 1);
  sfx.swing(0.8);
}

// ---- Player bow: tap a foe to shoot it, or the ground to aim a shot there.
function notifyTooFarShot() {
  notifyTooFar('Too far to shoot — ride closer');
}

function startPlayerShot(target, aim, dirX, dirZ) {
  const p = player;
  const dl = Math.hypot(dirX, dirZ) || 1;
  p.pendingStrike = {
    target,
    part: 'rider',
    point: aim ? new THREE.Vector3(aim.x, aim.y || 1.2, aim.z) : null,
    dirX: dirX / dl,
    dirZ: dirZ / dl,
    ranged: true,
  };
  p.startAttack('ranged');
}

function playerTapShoot(clientX, clientY) {
  const p = player;
  const rect = canvas.getBoundingClientRect();
  tapNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  tapNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(tapNdc, camera);
  const ray = raycaster.ray;
  // 1. A foe under the tap.
  let best = null;
  for (const u of units) {
    if (!u.alive || u.team === p.team) continue;
    if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
    const h = pickUnitPart(ray, u);
    if (h && (!best || h.dist < best.dist)) best = { u, part: h.part, point: h.point, dist: h.dist };
  }
  const range = p.stats.range || 36;
  if (best) {
    const dx = best.u.pos.x - p.pos.x;
    const dz = best.u.pos.z - p.pos.z;
    if (Math.hypot(dx, dz) > range) {
      notifyTooFarShot();
      return false;
    }
    const ty = best.u.pos.y + (best.u.onWall ? 1.3 : best.u.isMounted ? 1.7 : 1.15);
    startPlayerShot(best.u, { x: best.u.pos.x, y: ty, z: best.u.pos.z }, dx, dz);
    return true;
  }
  // 2. The ground (or empty air): aim an arrow at the tapped spot, kept inside bow range.
  let ax;
  let ay;
  let az;
  const gp = ray.intersectPlane(tapGroundPlane, tapGroundHit);
  if (gp && Math.hypot(gp.x - p.pos.x, gp.z - p.pos.z) < range + 6) {
    ax = gp.x;
    ay = Math.max(0.6, gp.y);
    az = gp.z;
  } else {
    ax = p.pos.x + ray.direction.x * 24;
    ay = p.pos.y + 1.3 + ray.direction.y * 24;
    az = p.pos.z + ray.direction.z * 24;
  }
  const ddx = ax - p.pos.x;
  const ddz = az - p.pos.z;
  const dd = Math.hypot(ddx, ddz) || 1;
  if (dd > range) {
    ax = p.pos.x + (ddx / dd) * range;
    az = p.pos.z + (ddz / dd) * range;
    ay = Math.max(0.8, p.pos.y + 1.2);
  }
  startPlayerShot(null, { x: ax, y: Math.max(0.8, ay), z: az }, ddx, ddz);
  return false;
}

// Keyboard shortcut for a bow (J): shoot the best foe in range, or loose an arrow ahead.
function playerAutoShoot() {
  const p = player;
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  const range = p.stats.range || 36;
  let best = null;
  let bestScore = Infinity;
  for (const u of units) {
    if (!u.alive || u.team === p.team) continue;
    if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
    const dx = u.pos.x - p.pos.x;
    const dz = u.pos.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > range) continue;
    const dot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
    const score = dist - dot * 14;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  if (best) {
    const dx = best.pos.x - p.pos.x;
    const dz = best.pos.z - p.pos.z;
    const ty = best.pos.y + (best.onWall ? 1.3 : best.isMounted ? 1.7 : 1.15);
    startPlayerShot(best, { x: best.pos.x, y: ty, z: best.pos.z }, dx, dz);
    return true;
  }
  startPlayerShot(null, { x: p.pos.x + fx * 26, y: 1.2, z: p.pos.z + fz * 26 }, fx, fz);
  return false;
}

// The player taps or clicks a point on the battle view: strike that foe or horse if it is in reach.
function playerTapAttack(clientX, clientY) {
  const p = player;
  if (!p || !p.alive || p.blocking || state !== 'playing' || playerDown) return false;
  if (p.attackT >= 0 || p.attackCooldown > 0) return false;
  if (p.isBow) return playerTapShoot(clientX, clientY);
  const rect = canvas.getBoundingClientRect();
  tapNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  tapNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(tapNdc, camera);
  const ray = raycaster.ray;

  // 1. A foe under the tap. The nearest part along the ray wins.
  let best = null;
  for (const u of units) {
    if (!u.alive || u.team === p.team || u.onWall) continue;
    if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
    const h = pickUnitPart(ray, u);
    if (h && (!best || h.dist < best.dist)) best = { u, part: h.part, point: h.point, dist: h.dist };
  }
  if (best) {
    const dx = best.u.pos.x - p.pos.x;
    const dz = best.u.pos.z - p.pos.z;
    if (Math.hypot(dx, dz) > playerTargetReach(best.u)) {
      notifyTooFar();
      return false;
    }
    startPlayerAttack(best.u, best.part, best.point, dx, dz);
    return true;
  }

  // 2. The shut gate of a castle you are storming.
  if (siegeInfo && siegeInfo.side === 'attack' && castle && !castle.gateOpen && siegeInfo.method !== 'ramp') {
    const gx = CASTLE_LAYOUT.gate.x - p.pos.x;
    const gz = CASTLE_LAYOUT.gate.z - p.pos.z;
    const gd = Math.hypot(gx, gz);
    if (gd <= p.stats.reach + 2.4 && raySphereHit(ray, CASTLE_LAYOUT.gate.x, 2.1 + (terrain ? terrain.baseY : 0), CASTLE_LAYOUT.gate.z, 2.9)) {
      startPlayerAttack('gate', 'gate', null, gx, gz);
      return true;
    }
  }

  // 3. The ground (or empty air): strike a foe standing close to the tapped spot, if any.
  let gx;
  let gz;
  const gp = ray.intersectPlane(tapGroundPlane, tapGroundHit);
  if (gp && Math.hypot(gp.x - p.pos.x, gp.z - p.pos.z) < 40) {
    gx = gp.x;
    gz = gp.z;
  } else {
    gx = p.pos.x + ray.direction.x * 8;
    gz = p.pos.z + ray.direction.z * 8;
  }
  let near = null;
  let bestGap = 2.6;
  for (const u of units) {
    if (!u.alive || u.team === p.team || u.onWall) continue;
    if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
    const dx = u.pos.x - p.pos.x;
    const dz = u.pos.z - p.pos.z;
    if (Math.hypot(dx, dz) > playerTargetReach(u)) continue;
    const gap = Math.hypot(u.pos.x - gx, u.pos.z - gz) - u.radius;
    if (gap < bestGap) {
      bestGap = gap;
      near = u;
    }
  }
  if (near) {
    startPlayerAttack(near, 'rider', null, near.pos.x - p.pos.x, near.pos.z - p.pos.z);
    return true;
  }
  if (Math.hypot(gx - p.pos.x, gz - p.pos.z) < 0.6) {
    gx = p.pos.x + Math.sin(p.yaw) * 3;
    gz = p.pos.z + Math.cos(p.yaw) * 3;
  }
  startPlayerAttack(null, 'rider', null, gx - p.pos.x, gz - p.pos.z);
  return false;
}

// Keyboard shortcut (J): strike the best foe in front, or the gate.
function playerAutoAttack() {
  const p = player;
  if (!p || !p.alive || p.blocking || state !== 'playing' || playerDown) return false;
  if (p.attackT >= 0 || p.attackCooldown > 0) return false;
  if (p.isBow) return playerAutoShoot();
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  let best = null;
  let bestScore = Infinity;
  for (const u of units) {
    if (!u.alive || u.team === p.team || u.onWall) continue;
    if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
    const dx = u.pos.x - p.pos.x;
    const dz = u.pos.z - p.pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > playerTargetReach(u)) continue;
    const dot = dist > 0.001 ? (dx * fx + dz * fz) / dist : 1;
    if (dot < 0.1 && dist > 1.8) continue;
    const score = dist - dot * 1.5;
    if (score < bestScore) {
      bestScore = score;
      best = u;
    }
  }
  if (best) {
    startPlayerAttack(best, 'rider', null, best.pos.x - p.pos.x, best.pos.z - p.pos.z);
    return true;
  }
  if (siegeInfo && siegeInfo.side === 'attack' && castle && !castle.gateOpen && siegeInfo.method !== 'ramp') {
    const gx = CASTLE_LAYOUT.gate.x - p.pos.x;
    const gz = CASTLE_LAYOUT.gate.z - p.pos.z;
    if (Math.hypot(gx, gz) <= p.stats.reach + 2.0) {
      startPlayerAttack('gate', 'gate', null, gx, gz);
      return true;
    }
  }
  startPlayerAttack(null, 'rider', null, fx, fz);
  return false;
}

// The blow lands. `part` is 'rider' (the man) or 'horse'.
function playerHitUnit(p, u, part, point, nx, nz) {
  const speedBonus = p.isMounted ? (Math.max(0, p.speed) / p.stats.maxSpeed) * 24 : 0;
  const dmg = p.stats.damage + speedBonus + (Math.random() * 8 - 4);
  const kb = (p.isMounted ? 2.5 + Math.abs(p.speed) * 0.28 : 2.2) * playerKnock;
  const charge = p.isMounted && p.speed >= 0.78 * p.stats.maxSpeed;
  if (part === 'horse' && u.isMounted) {
    const hx = point ? point.x : u.pos.x;
    const hy = point ? clamp(point.y, 0.6, 2.2) : 1.4;
    const hz = point ? point.z : u.pos.z;
    const dead = damageHorse(u, dmg, p, true);
    spawnBlood(hx, hy, hz, nx, nz, dead ? 13 : 9);
    spawnDust(u.pos.x, u.pos.z, dead ? 6 : 2);
    return { killed: dead, horse: true };
  }
  const killed = u.takeDamage(dmg, p, ctx, { kb, byPlayer: true });
  const hy = u.isMounted ? 2.3 : 1.25;
  spawnBlood(u.pos.x - nx * u.radius * 0.5, hy, u.pos.z - nz * u.radius * 0.5, nx, nz, killed ? 14 : 9);
  if (!killed && u.alive && u.isMounted && charge && part === 'rider') {
    // A chest hit at full gallop knocks the rider off his horse. He lands on his feet.
    dismountUnit(u, { killedHorse: false, killer: p, byPlayer: true });
  }
  return { killed, horse: false };
}

// The shut gate of a castle you are storming can be cut down with your sword.
function playerGateHit(p) {
  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  if (!(siegeInfo && siegeInfo.side === 'attack' && castle && !castle.gateOpen && siegeInfo.method !== 'ramp')) return false;
  const gx = CASTLE_LAYOUT.gate.x - p.pos.x;
  const gz = CASTLE_LAYOUT.gate.z - p.pos.z;
  const gd = Math.hypot(gx, gz);
  if (gd <= p.stats.reach + 2.0 && (gd < 2.5 || (gx * fx + gz * fz) / gd > 0.2)) {
    damageGate(GATE_PLAYER_HIT);
    spawnDust(p.pos.x + fx * 2.2, p.pos.z + fz * 2.2, 4);
    hitmarkerT = 0.2;
    shake = Math.max(shake, 0.22);
    sfx.hit(0.9);
    return true;
  }
  return false;
}

function playerStrike() {
  const p = player;
  if (!p || !p.alive) return;
  const strike = p.pendingStrike;
  p.pendingStrike = null;

  if (p.isBow) {
    // The bow string is released: send the arrow at the target, or at the aimed spot.
    const target = strike && strike.target && strike.target !== 'gate' && strike.target.alive ? strike.target : null;
    fireArrow(p, target, target ? null : (strike ? strike.point : null));
    return;
  }

  if (strike && strike.target === 'gate') {
    playerGateHit(p);
    return;
  }

  let hits = 0;
  if (strike && strike.target) {
    const u = strike.target;
    if (u.alive) {
      const dx = u.pos.x - p.pos.x;
      const dz = u.pos.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      const inReach = dist <= p.stats.reach + u.radius + 0.8;
      const blocked = castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z);
      if (inReach && !blocked) {
        const nx = dist > 0.001 ? dx / dist : Math.sin(p.yaw);
        const nz = dist > 0.001 ? dz / dist : Math.cos(p.yaw);
        playerHitUnit(p, u, strike.part, strike.point, nx, nz);
        hits += 1;
      }
    }
  } else {
    // An empty swing: it can still catch a foe in its path, and it cuts at the gate.
    const reach = p.stats.reach;
    const ax = strike ? strike.dirX : (p.swingSide < 0 ? Math.cos(p.yaw) : Math.sin(p.yaw));
    const az = strike ? strike.dirZ : (p.swingSide < 0 ? -Math.sin(p.yaw) : Math.cos(p.yaw));
    for (const u of units) {
      if (!u.alive || u.team === p.team || u.onWall) continue;
      if (castle && castle.blockedLine(p.pos.x, p.pos.z, u.pos.x, u.pos.z)) continue;
      const dx = u.pos.x - p.pos.x;
      const dz = u.pos.z - p.pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > reach + u.radius) continue;
      if (dist > 1.5) {
        const dot = (dx * ax + dz * az) / dist;
        if (dot < (strike ? 0.55 : 0.2)) continue;
      }
      const nx = dist > 0.001 ? dx / dist : Math.sin(p.yaw);
      const nz = dist > 0.001 ? dz / dist : Math.cos(p.yaw);
      playerHitUnit(p, u, 'rider', null, nx, nz);
      hits += 1;
    }
    if (hits === 0) playerGateHit(p);
  }

  if (hits > 0) {
    hitmarkerT = 0.22;
    shake = Math.max(shake, Math.min(0.4, 0.14 + hits * 0.06));
    sfx.hit(1);
  }
}

// ------------------------------------------------------------ Siege
// One sword blow or battering hit on the gate.
function damageGate(amount) {
  if (!siegeInfo || !castle || castle.gateOpen) return;
  siegeInfo.gateHp = Math.max(0, siegeInfo.gateHp - amount);
  if (siegeInfo.gateHp <= 0) breakGate();
}

// The gate gives way: it falls open and both sides pour through the gateway.
function breakGate() {
  if (!siegeInfo || !castle || castle.gateOpen) return;
  castle.openGate();
  // The defenders on the wall hurry down to hold the courtyard.
  for (const u of units) {
    if (!u.alive || !u.onWall) continue;
    u.onWall = false;
    u.pos.y = terrain ? terrain.baseY : 0;
    u.pos.z = -22.5;
  }
  const defend = siegeInfo.side === 'defend';
  announce(defend ? 'The Gate Has Fallen' : 'The Gate Is Broken');
  pushFeed(defend ? 'Your gate is broken! Hold the courtyard!' : 'The gate is broken! Storm the courtyard!', 'warn');
  sfx.rout();
  shake = Math.max(shake, 0.6);
}

// The wheeled siege ramp: attackers near it push it to the wall, defenders near it hack it apart.
function updateRamp(dt) {
  if (!siegeInfo || !rampObj || siegeInfo.method !== 'ramp' || siegeInfo.rampDocked) return;
  let push = 0;
  let hurt = 0;
  // Soldiers push from behind the south foot of the ramp.
  const anchorZ = siegeInfo.rampZ + 8;
  for (const u of units) {
    if (!u.alive || u.onWall) continue;
    const d = Math.hypot(u.pos.x - RAMP_X, u.pos.z - anchorZ);
    if (u.team === 'blue') {
      if (d <= 8) push += u.isPlayer ? 1.6 : 1;
    } else if (d <= 5.5 && !castle.blockedLine(u.pos.x, u.pos.z, RAMP_X, siegeInfo.rampZ)) {
      // Defenders behind the wall cannot hack the ramp through the stones.
      hurt += 1;
    }
  }
  if (hurt > 0) {
    siegeInfo.rampHp = Math.max(0, siegeInfo.rampHp - hurt * 2.4 * dt);
    if (Math.random() < dt * 4) spawnDust(RAMP_X + (Math.random() - 0.5) * 5, siegeInfo.rampZ, 1);
    if (siegeInfo.rampHp <= 0) {
      rampDestroyed();
      return;
    }
  }
  if (push > 0) {
    const speed = 0.65 * Math.min(2.2, push);
    siegeInfo.rampZ = Math.max(RAMP_END_Z, siegeInfo.rampZ - speed * dt);
    rampObj.position.z = siegeInfo.rampZ;
    if (terrain) rampObj.position.y = terrain.groundY(RAMP_X, siegeInfo.rampZ);
  }
  if (siegeInfo.rampZ <= RAMP_END_Z + 0.05) {
    // The ramp docks against the wall. The wall stays whole: troops climb the ramp and
    // go over the top into the courtyard.
    siegeInfo.rampZ = RAMP_END_Z;
    rampObj.position.z = RAMP_END_Z;
    siegeInfo.rampDocked = true;
    castle.openRamp();
    announce('The Ramp Reaches the Wall');
    pushFeed('The ramp is docked at the wall! Climb up and over into the courtyard!', 'good');
    sfx.rout();
    shake = Math.max(shake, 0.5);
  }
}

// The battering ram: a roofed frame on wheels with a heavy log swinging at the gate.
function buildRam() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a36 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x4c3520 });
  const hide = new THREE.MeshLambertMaterial({ color: 0x6d5941 });
  const iron = new THREE.MeshLambertMaterial({ color: 0x4b4f57 });
  // Wheeled base frame.
  const base = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.35, 6.2), wood);
  base.position.set(0, 0.75, -0.3);
  g.add(base);
  for (const x of [-1.7, 1.7]) {
    for (const z of [-2.2, 1.6]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.32, 12), dark);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(x, 0.62, z);
      g.add(wheel);
    }
    for (const z of [-3.0, 0, 2.8]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.28, 2.6, 0.28), dark);
      post.position.set(x * 0.88, 2.0, z);
      g.add(post);
    }
  }
  // Roof to shield the ram crew.
  const roof = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.28, 6.6), hide);
  roof.position.set(0, 3.35, -0.3);
  roof.rotation.x = 0.06;
  g.add(roof);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(3.5, 0.18, 0.4), wood);
  ridge.position.set(0, 3.55, -0.3);
  g.add(ridge);
  // Two side rails to hold the swinging log.
  for (const x of [-1.25, 1.25]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 4.8), wood);
    rail.position.set(x, 1.55, -0.6);
    g.add(rail);
  }
  // The log itself, with an iron head pointed at the gate (north, -z).
  const logGroup = new THREE.Group();
  logGroup.position.set(0, 1.55, -0.6);
  const log = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.4, 5.8, 12), dark);
  log.rotation.x = Math.PI / 2;
  log.position.z = -0.6;
  logGroup.add(log);
  const head = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.7, 12), iron);
  head.rotation.x = Math.PI / 2;
  head.position.z = -3.35;
  logGroup.add(head);
  for (const z of [1.0, 0.0, -1.0]) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.14, 12), iron);
    band.rotation.x = Math.PI / 2;
    band.position.z = z;
    logGroup.add(band);
  }
  g.add(logGroup);
  g.userData.log = logGroup;
  g.userData.baseLogZ = -0.6;
  const gy = terrain ? terrain.groundY(0, -12.6) : 0;
  g.position.set(0, gy, -12.6);
  scene.add(g);
  return g;
}

function updateRam(dt) {
  if (!ramObj || !siegeInfo) return;
  const logGroup = ramObj.userData.log;
  if (!logGroup) return;
  const working = !castle || !castle.gateOpen;
  ramSwing += dt * (working ? 3.8 : 0.7);
  // Swing the log back and drive it forward into the gate.
  logGroup.position.z = ramObj.userData.baseLogZ + Math.sin(ramSwing) * 1.15;
}

// The walled fighting pit used for tournaments. A ring of stone and timber closes the
// sand floor; nobody rides out and nobody runs.
function buildPit() {
  if (pitGroup) return pitGroup;
  const g = new THREE.Group();
  const sand = new THREE.MeshLambertMaterial({ color: 0xc2a878 });
  const sandDark = new THREE.MeshLambertMaterial({ color: 0x9d855c });
  const stone = new THREE.MeshLambertMaterial({ color: 0x8d8577, side: THREE.DoubleSide });
  const stoneDark = new THREE.MeshLambertMaterial({ color: 0x6c655a });
  const wood = new THREE.MeshLambertMaterial({ color: 0x5b4128 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(PIT_RADIUS + 1.2, 48), sand);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.05;
  g.add(floor);
  const inner = new THREE.Mesh(new THREE.RingGeometry(PIT_RADIUS - 1.4, PIT_RADIUS + 0.15, 48), sandDark);
  inner.rotation.x = -Math.PI / 2;
  inner.position.y = 0.075;
  g.add(inner);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(PIT_RADIUS + 1.3, PIT_RADIUS + 1.55, 3.5, 48, 1, true), stone);
  wall.position.y = 1.75;
  g.add(wall);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(PIT_RADIUS + 1.35, 0.42, 8, 48), stoneDark);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 3.5;
  g.add(rim);
  // Tall timber stakes around the rim.
  for (let i = 0; i < 24; i += 1) {
    const a = (i / 24) * Math.PI * 2;
    const r = PIT_RADIUS + 1.65;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.36, 4.8, 0.36), wood);
    post.position.set(Math.cos(a) * r, 2.4, Math.sin(a) * r);
    post.rotation.y = -a;
    g.add(post);
  }
  g.position.y = 0.02;
  scene.add(g);
  pitGroup = g;
  return g;
}

function clearPit() {
  if (!pitGroup) return;
  scene.remove(pitGroup);
  pitGroup.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) o.material.dispose();
  });
  pitGroup = null;
}

function rampDestroyed() {
  if (!siegeInfo || siegeInfo.method !== 'ramp') return;
  siegeInfo.method = 'gate';
  siegeInfo.rampHp = 0;
  if (rampObj) {
    scene.remove(rampObj);
    rampObj = null;
  }
  announce('The Ramp Is Destroyed');
  pushFeed('The ramp is smashed! Break the gate instead.', 'warn');
  sfx.rout();
}

// Soldiers pressed against the gate hack at it until it breaks.
function updateSiege(dt) {
  if (!siegeInfo || !castle) return;
  if (siegeInfo.method === 'ram') updateRam(dt);
  if (siegeInfo.method === 'ramp') {
    // A ramp siege is won by climbing over the wall. The gate is not attacked.
    updateRamp(dt);
    return;
  }
  if (castle.gateOpen) return;
  const attackerTeam = siegeInfo.side === 'attack' ? 'blue' : 'red';
  let rate = 0;
  for (const u of units) {
    if (!u.alive || u.isPlayer || u.team !== attackerTeam) continue;
    const dx = u.pos.x - CASTLE_LAYOUT.gate.x;
    const dz = u.pos.z - CASTLE_LAYOUT.gate.z;
    if (dx * dx + dz * dz <= GATE_REACH * GATE_REACH) rate += GATE_BATTER[u.kind] || 0.8;
  }
  if (rate <= 0) return;
  if (siegeInfo.method === 'ram') rate *= 1.8;
  siegeInfo.gateHp = Math.max(0, siegeInfo.gateHp - rate * dt);
  if (Math.random() < dt * 3.5) spawnDust((Math.random() - 0.5) * 5, CASTLE_LAYOUT.gate.z - 0.9, 1);
  if (siegeInfo.gateHp <= 0) breakGate();
}

// The hero is knocked out in a campaign battle: his men fight on under their own judgement.
function startDowned(standing) {
  playerDown = true;
  alliesAtFall = standing;
  downTimer = 0;
  clearInput();
  if (player) {
    player.blocking = false;
    player.speed = 0;
    player.moveSpeed = 0;
  }
  markerGroup.visible = false;
  $('downed-note').classList.remove('hidden');
  setText($('downed-text'), 'downtext', `You have fallen — your men fight on · ${standing} still standing`);
  announce('You Have Fallen');
  pushFeed('You have fallen! Your men fight on without you.', 'warn');
}

// The fight has gone on too long without you: settle it by the men still standing.
function finishDowned() {
  if (state !== 'playing') return;
  const blue = blueStanding();
  const red = redStanding();
  if (blue > red) endBattle('victory');
  else endBattle(alliesAtFall >= DOWNED_RETREAT_MIN ? 'retreat' : 'defeat');
}

function handleUnitDied(unit, killer, byPlayer) {
  // Blood: a burst where the soldier falls, and a dark pool on the ground beneath him.
  if (unit.onWall) {
    spawnBlood(unit.pos.x, unit.pos.y + 1.2, unit.pos.z, 0, 0, 9);
  } else {
    spawnBlood(unit.pos.x, unit.pos.y + (unit.isMounted ? 1.6 : 1.1), unit.pos.z, 0, 0, 12);
    spawnBloodPool(unit.pos.x, unit.pos.z, unit.isMounted ? 1.3 : 1.05);
  }
  // Your own strike fells the rival leader: the campaign may make that blow deadly.
  if (unit === redCaptain && (byPlayer || (killer && killer.isPlayer))) leaderByPlayer = true;
  if (unit.team === 'red' && (byPlayer || (killer && killer.isPlayer)) && state === 'playing') {
    kills += 1;
    sfx.kill();
    if (player && player.alive) player.hp = Math.min(player.maxHp, player.hp + 8);
  }
  if (state !== 'playing') return;
  // A fallen soldier makes room for the next man in the reserve.
  refillField();
  if (unit.isPlayer) {
    // In a campaign battle the men fight on, and may still win the field or carry you off.
    if (battleMode === 'campaign' && !playerDown) {
      const standing = blueStanding();
      if (standing > 0) {
        startDowned(standing);
        return;
      }
    }
    endBattle('defeat');
    return;
  }
  if (playerDown && unit.team === 'blue' && !units.some((u) => u.alive && u.team === 'blue')) {
    // The last of your men has fallen: retreat if enough of them were standing to carry you off.
    endBattle(alliesAtFall >= DOWNED_RETREAT_MIN ? 'retreat' : 'defeat');
    return;
  }
  if (unit.isCaptain) breakHost();
  if (!units.some((u) => u.alive && u.team === 'red') && reserveTotal(redReserve) === 0) endBattle('victory');
}

// Share of the Cinder Host still on the field (0..1).
function redShare() {
  let alive = 0;
  for (const u of units) if (u.alive && u.team === 'red') alive += 1;
  return (alive + reserveTotal(redReserve)) / redTotal;
}

function announce(text) {
  const el = $('banner');
  el.textContent = text;
  el.classList.add('show');
  window.clearTimeout(announceTimer);
  announceTimer = window.setTimeout(() => el.classList.remove('show'), 2800);
}

// The captain is down: the host breaks formation. Some panic at once, and the rest are
// shaken from now on: every few seconds each soldier may run, more so as numbers dwindle.
function breakHost() {
  if (redBroken) return;
  redBroken = true;
  moraleTimer = MORALE_TICK;
  document.querySelector('.team-red').classList.add('broken');
  $('red-name').textContent = `${foeName} Broken`;
  announce(`${capName} Has Fallen`);
  pushFeed(`${foeName}: formation broken!`, 'warn');
  sfx.rout();
  const share = redShare();
  const shock = 0.15 + 0.5 * (1 - share);
  for (const u of units) {
    if (!u.alive || u.team !== 'red' || u.isCaptain) continue;
    if (Math.random() < shock && u.startFlee(ctx)) redRouted += 1;
  }
  if (redRouted > 0) {
    routTold = true;
    pushFeed(`${foeName}: some are fleeing!`, 'warn');
  }
}

// How many soldiers of a side are still with the fight: on the field, in reserve, and for
// your side the player while still standing.
function teamStanding(team) {
  if (team === 'blue') return blueStanding() + (player && player.alive ? 1 : 0);
  return redStanding();
}

// Morale of a side, 0..100. It falls as the side loses men from its starting strength.
// The foe loses heart when its captain falls, and your side when you fall.
function teamMorale(team) {
  const total = team === 'blue' ? blueTotal : redTotal;
  if (!total) return 0;
  const share = clamp(teamStanding(team) / total, 0, 1);
  let m = 100 * Math.pow(share, MORALE_RULES.power);
  if (team === 'red' && (redBroken || (redCaptain && !redCaptain.alive))) m -= MORALE_RULES.captainFall;
  if (team === 'blue' && playerDown) m -= MORALE_RULES.playerDown;
  if (team === 'blue' ? blueBroken : redBroken) m = Math.min(m, MORALE_RULES.minBroken);
  return clamp(m, 0, 100);
}

// A side loses heart and breaks: its soldiers start to run on the next morale rolls.
function breakSide(team) {
  if (isTournamentBattle()) return false;
  if (team === 'blue') {
    if (blueBroken) return false;
    blueBroken = true;
    blueRouted = 0;
    document.querySelector('.team-blue').classList.add('broken');
    pushFeed(`${OWN_NAME}: the line breaks!`, 'warn');
    if (!playerDown) announce('The Line Breaks');
    sfx.rout();
    return true;
  }
  if (redBroken) return false;
  redBroken = true;
  redRouted = 0;
  moraleTimer = MORALE_TICK;
  document.querySelector('.team-red').classList.add('broken');
  $('red-name').textContent = `${foeName} Broken`;
  pushFeed(`${foeName}: formation broken!`, 'warn');
  announce(redCaptain && redCaptain.alive ? `${foeName} Breaks` : `${capName} Has Fallen`);
  sfx.rout();
  return true;
}

function moraleRoll() {
  moraleTimer = MORALE_TICK;
  if (isTournamentBattle()) return;
  // A side that has lost too many men loses heart even if its captain still lives.
  if (!blueBroken && teamMorale('blue') <= MORALE_RULES.breakAt) breakSide('blue');
  if (!redBroken && teamMorale('red') <= MORALE_RULES.breakAt) breakSide('red');
  for (const team of ['blue', 'red']) {
    const broken = team === 'blue' ? blueBroken : redBroken;
    if (!broken) continue;
    const total = team === 'blue' ? blueTotal : redTotal;
    if (!total) continue;
    const share = clamp(teamStanding(team) / total, 0, 1);
    const p = 0.025 + 0.6 * Math.pow(1 - share, 1.6);
    let broke = 0;
    let left = 0;
    for (const u of units) {
      if (!u.alive || u.team !== team || u.isPlayer) continue;
      left += 1;
      if (u.fleeing) continue;
      if (Math.random() < p && u.startFlee(ctx)) broke += 1;
    }
    if (broke > 0) {
      if (team === 'blue') {
        blueRouted += broke;
        if (!blueRoutTold) { blueRoutTold = true; pushFeed(`${OWN_NAME}: soldiers are fleeing!`, 'warn'); }
      } else {
        redRouted += broke;
        if (!routTold) { routTold = true; pushFeed(`${foeName}: soldiers are fleeing!`, 'warn'); }
      }
    }
    if (left > 0) {
      const holding = units.some((u) => u.alive && u.team === team && !u.fleeing && !u.isPlayer);
      if (!holding) {
        if (team === 'blue' && !blueAllFleeTold) { blueAllFleeTold = true; pushFeed(`${OWN_NAME} is routing!`, 'warn'); }
        if (team === 'red' && !allFleeTold) { allFleeTold = true; pushFeed(`${foeName} is routing!`, 'warn'); }
      }
    }
  }
}

function endBattle(result) {
  if (state !== 'playing') return;
  state = 'over';
  endPending = true;
  endResult = result;
  endTimer = 0.9;
  clearInput();
  markerGroup.visible = false;
  for (const u of units) {
    if (u.alive) {
      u.attackT = -1;
      u.speed = 0;
      u.moveSpeed = 0;
    }
  }
  if (player) {
    player.blocking = false;
    player.speed = 0;
    player.moveSpeed = 0;
  }
  if (result === 'victory') sfx.victory();
  else sfx.defeat();
}

// ------------------------------------------------------------ Arrows
const MAX_ARROWS = 64;
const arrows = [];
let arrowMesh = null;
const arrowDummy = new THREE.Object3D();

function setArrowMatrix(i, a) {
  if (!a) {
    arrowDummy.position.set(0, -100, 0);
    arrowDummy.rotation.set(0, 0, 0);
    arrowDummy.scale.setScalar(0.0001);
  } else {
    arrowDummy.position.copy(a.pos);
    arrowDummy.scale.setScalar(1);
    arrowDummy.lookAt(a.pos.x + a.vel.x, a.pos.y + a.vel.y, a.pos.z + a.vel.z);
  }
  arrowDummy.updateMatrix();
  arrowMesh.setMatrixAt(i, arrowDummy.matrix);
}

function initArrows() {
  const shaft = new THREE.BoxGeometry(0.045, 0.045, 0.95);
  const head = new THREE.BoxGeometry(0.1, 0.1, 0.18);
  head.translate(0, 0, 0.55);
  const fletch1 = new THREE.BoxGeometry(0.16, 0.02, 0.22);
  fletch1.translate(0, 0, -0.38);
  const fletch2 = new THREE.BoxGeometry(0.02, 0.16, 0.22);
  fletch2.translate(0, 0, -0.38);
  const geo = mergeGeometries([shaft, head, fletch1, fletch2], false);
  const mat = new THREE.MeshLambertMaterial({ color: 0xe6d6ad });
  arrowMesh = new THREE.InstancedMesh(geo, mat, MAX_ARROWS);
  arrowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  arrowMesh.frustumCulled = false;
  scene.add(arrowMesh);
  for (let i = 0; i < MAX_ARROWS; i += 1) {
    arrows.push({ active: false, pos: new THREE.Vector3(), vel: new THREE.Vector3(), team: 'blue', owner: null, damage: 0, life: 0 });
    setArrowMatrix(i, null);
  }
  arrowMesh.instanceMatrix.needsUpdate = true;
}

function clearArrows() {
  for (let i = 0; i < arrows.length; i += 1) {
    arrows[i].active = false;
    setArrowMatrix(i, null);
  }
  if (arrowMesh) arrowMesh.instanceMatrix.needsUpdate = true;
}

function fireArrow(unit, target, aim = null) {
  let slot = null;
  for (const a of arrows) {
    if (!a.active) {
      slot = a;
      break;
    }
  }
  if (!slot) return;
  const fx = Math.sin(unit.yaw);
  const fz = Math.cos(unit.yaw);
  const sx = unit.pos.x + fx * 0.55;
  const sy = unit.pos.y + (unit.isMounted ? 2.75 : 1.55); // mounted riders and wall archers shoot from higher up
  const sz = unit.pos.z + fz * 0.55;
  let tx;
  let ty;
  let tz;
  if (aim) {
    tx = aim.x;
    ty = aim.y;
    tz = aim.z;
  } else if (target && target.alive) {
    tx = target.pos.x;
    ty = target.pos.y + (target.isMounted ? 1.6 : 1.15);
    tz = target.pos.z;
    // Lead a moving target a little.
    const d0 = Math.hypot(tx - sx, tz - sz);
    const lead = (d0 / 38) * 0.8;
    tx += Math.sin(target.yaw) * (target.speed || 0) * lead;
    tz += Math.cos(target.yaw) * (target.speed || 0) * lead;
  } else {
    tx = sx + fx * 30;
    ty = 1.2;
    tz = sz + fz * 30;
  }
  const dx = tx - sx;
  const dy = ty - sy;
  const dz = tz - sz;
  const dist = Math.hypot(dx, dy, dz) || 1;
  const speed = 38;
  const t = dist / speed;
  const g = 9.8;
  const spread = 0.04;
  slot.active = true;
  slot.pos.set(sx, sy, sz);
  slot.vel.set(
    dx / t + (Math.random() - 0.5) * spread * dist,
    dy / t + 0.5 * g * t,
    dz / t + (Math.random() - 0.5) * spread * dist
  );
  slot.team = unit.team;
  slot.owner = unit;
  slot.damage = unit.stats.rangedDamage || 15;
  slot.life = 3.5;
  if (player) {
    const d = Math.hypot(sx - player.pos.x, sz - player.pos.z);
    const v = clamp(1 - d / 40, 0.15, 1);
    sfx.bow(v);
  }
}

function updateArrows(dt) {
  const g = 9.8;
  const ffa = isFreeForAll();
  let dirty = false;
  for (let i = 0; i < arrows.length; i += 1) {
    const a = arrows[i];
    if (!a.active) continue;
    dirty = true;
    a.life -= dt;
    a.vel.y -= g * dt;
    a.pos.x += a.vel.x * dt;
    a.pos.y += a.vel.y * dt;
    a.pos.z += a.vel.z * dt;
    let done = a.life <= 0 || a.pos.y <= (terrain ? terrain.groundY(a.pos.x, a.pos.z) : 0) + 0.06 || Math.hypot(a.pos.x, a.pos.z) > ARENA_RADIUS + 2;
    if (!done) {
      for (const u of units) {
        if (!u.alive) continue;
        // In a free-for-all an arrow can strike any fighter except the one who shot it.
        if (ffa ? u === a.owner : u.team === a.team) continue;
        const dx = u.pos.x - a.pos.x;
        const dz = u.pos.z - a.pos.z;
        const rr = u.radius + 0.28;
        if (dx * dx + dz * dz > rr * rr) continue;
        const top = u.isMounted ? 2.9 : 2.15;
        const rel = a.pos.y - u.pos.y;
        if (rel < 0.15 || rel > top) continue;
        const dmg = a.damage * (0.85 + Math.random() * 0.3);
        // An arrow that hits low on a mounted rider strikes the horse instead of the man.
        if (u.isMounted && rel < 1.9) {
          const dead = damageHorse(u, dmg, a.owner, !!(a.owner && a.owner.isPlayer));
          if (a.owner && a.owner.isPlayer) {
            hitmarkerT = 0.2;
            shake = Math.max(shake, 0.12);
          }
          if (!u.isPlayer) {
            const hl = Math.hypot(a.vel.x, a.vel.z) || 1;
            spawnBlood(a.pos.x, a.pos.y, a.pos.z, a.vel.x / hl, a.vel.z / hl, dead ? 6 : 4);
            if (player) {
              const d = Math.hypot(a.pos.x - player.pos.x, a.pos.z - player.pos.z);
              const v = clamp(1 - d / 34, 0, 1);
              if (v > 0.05) sfx.hit(v * 0.45);
            }
          }
          done = true;
          break;
        }
        const killed = u.takeDamage(dmg, a.owner, ctx, { kb: 1.5 });
        if (a.owner && a.owner.isPlayer) {
          hitmarkerT = 0.2;
          shake = Math.max(shake, 0.12);
        }
        if (!u.isPlayer) {
          const hl = Math.hypot(a.vel.x, a.vel.z) || 1;
          spawnBlood(a.pos.x, a.pos.y, a.pos.z, a.vel.x / hl, a.vel.z / hl, killed ? 6 : 4);
          if (player) {
            const d = Math.hypot(a.pos.x - player.pos.x, a.pos.z - player.pos.z);
            const v = clamp(1 - d / 34, 0, 1);
            if (v > 0.05) sfx.hit(v * 0.45);
          }
        }
        done = true;
        break;
      }
    }
    if (done) {
      a.active = false;
      setArrowMatrix(i, null);
    } else {
      setArrowMatrix(i, a);
    }
  }
  if (dirty) arrowMesh.instanceMatrix.needsUpdate = true;
}

// ------------------------------------------------------------ Player
function updatePlayer(dt) {
  const p = player;
  if (!p) return;
  if (!p.alive) {
    updateCamera(dt);
    return;
  }
  p.attackCooldown = Math.max(0, p.attackCooldown - dt);
  playerIframes = Math.max(0, playerIframes - dt);

  const blocking = input.blockMouse || input.blockKey || touch.block;
  p.blocking = blocking;

  // Throttle and brake. On foot the player runs and turns sharply; on a horse he gallops
  // and has to steer wide at speed.
  const mounted = p.isMounted;
  const throttle = ((input.forward || touch.forward) ? 1 : 0) - ((input.back || touch.back) ? 1 : 0);
  if (mounted) {
    const maxForward = blocking ? 8.5 : p.stats.maxSpeed;
    if (throttle > 0) {
      const accel = (blocking ? 5 : 9.5) * (p.speed < 0 ? 2.2 : 1);
      p.speed = Math.min(maxForward, p.speed + accel * dt);
    } else if (throttle < 0) {
      p.speed = Math.max(-3.6, p.speed - 15 * dt);
    } else if (p.speed > 0) {
      p.speed = Math.max(0, p.speed - 5.5 * dt);
    } else if (p.speed < 0) {
      p.speed = Math.min(0, p.speed + 11 * dt);
    }
    if (p.speed > maxForward) p.speed = Math.max(maxForward, p.speed - 12 * dt);
  } else {
    const run = p.stats.maxSpeed;
    if (throttle > 0) p.speed = Math.min(run, p.speed + 26 * dt);
    else if (throttle < 0) p.speed = Math.max(-run * 0.55, p.speed - 26 * dt);
    else if (p.speed > 0) p.speed = Math.max(0, p.speed - 30 * dt);
    else if (p.speed < 0) p.speed = Math.min(0, p.speed + 30 * dt);
  }

  // Steering (tighter at low speed).
  const steer = ((input.left || touch.left) ? 1 : 0) - ((input.right || touch.right) ? 1 : 0);
  if (mounted) {
    const speedFrac = Math.min(1, Math.abs(p.speed) / p.stats.maxSpeed);
    const turnRate = 2.5 - 1.35 * speedFrac;
    p.yaw += steer * turnRate * dt;
    if (p.speed < 0) p.yaw -= steer * turnRate * 0.6 * dt;
  } else {
    // On foot the player turns at a steady walking pace, a little slower at a full run.
    const speedFrac = Math.min(1, Math.abs(p.speed) / Math.max(0.1, p.stats.maxSpeed));
    const turnRate = 3.4 - 0.6 * speedFrac;
    p.yaw += steer * turnRate * dt;
    if (p.speed < -0.1) p.yaw -= steer * turnRate * 0.6 * dt;
  }

  const fx = Math.sin(p.yaw);
  const fz = Math.cos(p.yaw);
  const slow = rampHeightAt(p.pos.x, p.pos.z) > 0 ? 1 : (terrain ? terrain.speedMul(p.pos.x, p.pos.z) : 1);
  p.pos.x += fx * p.speed * slow * dt;
  p.pos.z += fz * p.speed * slow * dt;

  // Jump.
  if (input.jumpPressed) {
    input.jumpPressed = false;
    if (p.jumpY <= 0.001) {
      p.vy = mounted ? 6.4 : 5.6;
      p.jumpY = 0.001;
    }
  }
  if (p.jumpY > 0) {
    p.vy -= 19 * dt;
    p.jumpY += p.vy * dt;
    if (p.jumpY <= 0) {
      p.jumpY = 0;
      p.vy = 0;
      spawnDust(p.pos.x - fx * 0.8, p.pos.z - fz * 0.8, 3);
    }
  }
  p.root.position.y = p.jumpY + (terrain ? terrain.groundY(p.pos.x, p.pos.z) : 0) + rampHeightAt(p.pos.x, p.pos.z);
  p.moveSpeed = Math.abs(p.speed);

  // Blows are started by tapping a foe (playerTapAttack) or pressing J. The blow lands here.
  p.tickAttack(dt, playerStrike);

  // Trample enemies under a fast horse.
  if (mounted && Math.abs(p.speed) > 6.2 && p.jumpY < 1.2) {
    for (const u of units) {
      if (!u.alive || u.team === p.team || u.onWall || u.trampleCd > 0) continue;
      const dx = u.pos.x - p.pos.x;
      const dz = u.pos.z - p.pos.z;
      if (dx * dx + dz * dz > 1.55 * 1.55) continue;
      u.trampleCd = 1.3;
      u.takeDamage(9 + Math.abs(p.speed) * 0.9, p, ctx, { kb: 4 + Math.abs(p.speed) * 0.35, byPlayer: true });
      spawnDust(u.pos.x, u.pos.z, 4);
      shake = Math.max(shake, 0.28);
      sfx.hit(0.75);
    }
  }

  // Hoof beats while moving fast on a horse.
  hoofTimer -= dt;
  const grounded = p.jumpY <= 0.001;
  if (mounted && grounded && Math.abs(p.speed) > 2.2) {
    if (hoofTimer <= 0) {
      const v = clamp(Math.abs(p.speed) / p.stats.maxSpeed, 0.25, 1);
      sfx.hoof(0.35 + v * 0.55);
      hoofTimer = clamp(0.44 - Math.abs(p.speed) * 0.016, 0.17, 0.44);
      if (Math.abs(p.speed) > 9) {
        spawnDust(p.pos.x - fx * 0.8 + (Math.random() - 0.5) * 0.5, p.pos.z - fz * 0.8 + (Math.random() - 0.5) * 0.5, 2);
      }
    }
  } else if (hoofTimer < 0) {
    hoofTimer = 0.1;
  }

  // Slow recovery when out of the fight.
  timeSinceHurt += dt;
  if (timeSinceHurt > 6 && p.hp < p.maxHp) {
    p.hp = Math.min(p.maxHp, p.hp + 2.5 * dt);
  }
}

// ------------------------------------------------------------ Collisions
function resolveCollisions() {
  for (let i = 0; i < units.length; i += 1) {
    const a = units[i];
    if (!a.alive) continue;
    for (let j = i + 1; j < units.length; j += 1) {
      const b = units[j];
      if (!b.alive || a.onWall || b.onWall) continue;
      const dx = b.pos.x - a.pos.x;
      const dz = b.pos.z - a.pos.z;
      const minD = a.radius + b.radius + 0.12 + (a.isMounted && b.isMounted ? 0.35 : 0);
      const d2 = dx * dx + dz * dz;
      if (d2 >= minD * minD) continue;
      let d = Math.sqrt(d2);
      let nx;
      let nz;
      if (d < 0.0001) {
        const ang = Math.random() * 6.283;
        nx = Math.cos(ang);
        nz = Math.sin(ang);
        d = 0.0001;
      } else {
        nx = dx / d;
        nz = dz / d;
      }
      const push = (minD - d) * 0.5;
      if (a.isPlayer) {
        b.pos.x += nx * push * 2;
        b.pos.z += nz * push * 2;
      } else if (b.isPlayer) {
        a.pos.x -= nx * push * 2;
        a.pos.z -= nz * push * 2;
      } else {
        a.pos.x -= nx * push;
        a.pos.z -= nz * push;
        b.pos.x += nx * push;
        b.pos.z += nz * push;
      }
    }
  }
  // Arena bounds for everyone, or the wall of the fighting pit in a tournament.
  const boundR = pitGroup ? PIT_RADIUS : ARENA_RADIUS;
  for (const u of units) {
    if (!u.alive) continue;
    const rad = Math.hypot(u.pos.x, u.pos.z);
    if (rad > boundR) {
      u.pos.x *= boundR / rad;
      u.pos.z *= boundR / rad;
      if (u.isPlayer) u.speed *= 0.9;
      else if (u.isMounted) u.speed *= 0.85;
    }
  }
  // Castle walls, towers, keep and the shut gate block everyone.
  if (castle) {
    for (const u of units) {
      if (u.alive && !u.onWall) castle.collide(u.pos, u.radius);
    }
  }
  const rampReady = !!(siegeInfo && siegeInfo.method === 'ramp' && siegeInfo.rampDocked && rampObj && castle);
  const rampPushing = !!(siegeInfo && siegeInfo.method === 'ramp' && !siegeInfo.rampDocked && rampObj && castle);
  // Ramp on its way: attackers gather behind the ramp and push it to the wall.
  if (rampPushing && siegeInfo.side === 'attack') {
    const rz = rampObj.position.z;
    for (const u of units) {
      if (!u.alive || u.onWall || u.isPlayer || u.team !== 'blue') continue;
      if (castle.inside(u.pos.x, u.pos.z)) continue;
      if (u.pos.z > rz - 1) {
        const dx = RAMP_X - u.pos.x;
        if (Math.abs(dx) > 0.2) u.pos.x += clamp(dx, -0.5, 0.5);
        // Stay behind the south foot of the ramp (it is 10 long behind its centre).
        const minZ = rz + 10.9;
        if (u.pos.z < minZ) u.pos.z = minZ;
      }
    }
  }
  // Docked ramp: attackers on the south side line up with the ramp lane and climb over
  // the wall at the breach gap. The wall itself stays whole.
  if (rampReady) {
    for (const u of units) {
      if (!u.alive || u.onWall || u.isPlayer) continue;
      if (siegeInfo.side !== 'attack' || u.team !== 'blue') continue;
      if (castle.inside(u.pos.x, u.pos.z)) continue;
      if (u.pos.z > -19.5 && u.pos.z < 10) {
        const dx = RAMP_X - u.pos.x;
        if (Math.abs(dx) > 0.2) u.pos.x += clamp(dx, -0.42, 0.42);
      }
    }
    for (const u of units) {
      if (u.alive && !u.onWall) castle.collide(u.pos, u.radius);
    }
  }
  // Terrain: the Atland moat (cross by the bridge or on the docked ramp) and the Azarath climb.
  if (terrain) {
    for (const u of units) {
      if (!u.alive || u.onWall) continue;
      const onRampLane = rampReady && siegeInfo.side === 'attack'
        && Math.abs(u.pos.x - RAMP_X) < 4.2 && u.pos.z < -4.6 && u.pos.z > -19;
      if (!onRampLane) terrain.collide(u.pos, u.radius);
    }
  }
  // Height above the ground: terrain plus the docked ramp on its lane.
  for (const u of units) {
    if (!u.alive || u.onWall || u.isPlayer) continue;
    u.pos.y = (terrain ? terrain.groundY(u.pos.x, u.pos.z) : 0) + rampHeightAt(u.pos.x, u.pos.z);
  }
}

// ------------------------------------------------------------ Camera
// The eye point the camera looks from when it checks for walls in the way.
const CAMERA_EYE = 2.2;

// The fighting pit's ring wall, seen from inside the pit. Returns the fraction of the line
// before it meets the wall, or 1 when the wall is not in the way or the camera goes over it.
function pitCameraClip(ax, ay, az, bx, by, bz) {
  const R = PIT_RADIUS + 0.9;
  const dx = bx - ax;
  const dz = bz - az;
  const a = dx * dx + dz * dz;
  if (a < 1e-9) return 1;
  const b = 2 * (ax * dx + az * dz);
  const c = ax * ax + az * az - R * R;
  const disc = b * b - 4 * a * c;
  if (disc <= 0) return 1;
  const t = (-b + Math.sqrt(disc)) / (2 * a);
  if (t <= 0 || t >= 1) return 1;
  if (ay + (by - ay) * t >= 3.9) return 1;
  return t;
}

// Keep the camera on the player's side of every wall. If a castle wall, the keep, a tower or
// the pit wall crosses the line from the player's head to the camera, bring the camera in
// front of the wall and raise it over the player's head, so the player and the fight ahead
// stay in view.
function clearCameraLine(wx, wy, wz, gy) {
  const ax = player.pos.x;
  const ay = gy + CAMERA_EYE + player.jumpY * 0.55;
  const az = player.pos.z;
  const clearOfWalls = (bx, by, bz) => {
    let t = 1;
    if (castle) t = Math.min(t, castle.cameraClip(ax, ay, az, bx, by, bz));
    if (pitGroup) t = Math.min(t, pitCameraClip(ax, ay, az, bx, by, bz));
    return t;
  };
  const t = clearOfWalls(wx, wy, wz);
  if (t >= 1) return { x: wx, y: wy, z: wz, ahead: 0 };
  const dx = wx - ax;
  const dz = wz - az;
  const hlen = Math.hypot(dx, dz) || 1;
  const ux = dx / hlen; // the way behind the player, toward the wall
  const uz = dz / hlen;
  // How pressed against the wall the player is: 0 at the far side, 1 right against it.
  const k = Math.min(1, (1 - t) * 4);
  const back = Math.max(0.35, t * hlen - 0.45 * k);
  const height = Math.max(wy, ay + 2.4 * k);
  const cx = ax + ux * back;
  const cz = az + uz * back;
  // The camera rises over the player's head and looks further ahead, so the fight stays
  // in view with the player at the bottom of the screen.
  if (clearOfWalls(cx, height, cz) >= 1) return { x: cx, y: height, z: cz, ahead: 2.0 * k };
  // No clear spot: stay in front of the wall, above the player's head.
  let py = ay + (wy - ay) * t;
  const lift = ay + (1 - t) * 4.2;
  if (py < lift) py = lift;
  return { x: cx, y: py, z: cz, ahead: 0 };
}

function snapCamera() {
  if (!player) return;
  camYawOffset = 0;
  camPitch = 0.08;
  const yaw = player.yaw;
  const mounted = player.isMounted;
  const dist = mounted ? 7.8 : 5.6;
  const height = mounted ? 3.6 : 2.6;
  const gy = (terrain ? terrain.groundY(player.pos.x, player.pos.z) : 0) + rampHeightAt(player.pos.x, player.pos.z);
  const view = clearCameraLine(
    player.pos.x - Math.sin(yaw) * dist,
    height + camPitch * 6.5 + gy,
    player.pos.z - Math.cos(yaw) * dist,
    gy
  );
  camPos.set(view.x, view.y, view.z);
  camera.position.copy(camPos);
  camera.fov = 58;
  camera.updateProjectionMatrix();
  const ahead = (mounted ? 1.7 : 1.0) + view.ahead;
  camera.lookAt(player.pos.x + Math.sin(yaw) * ahead, (mounted ? 2.35 : 1.5) + gy, player.pos.z + Math.cos(yaw) * ahead);
}

function updateCamera(dt) {
  if (state === 'menu') {
    const a = globalTime * 0.055 + 0.55;
    const r = 58;
    camera.position.set(Math.sin(a) * r, 17, Math.cos(a) * r + 8);
    camera.lookAt(0, 4, -2);
    if (Math.abs(camera.fov - 55) > 0.01) {
      camera.fov = 55;
      camera.updateProjectionMatrix();
    }
    return;
  }
  if (!player) return;

  if (playerDown) {
    // Knocked out: rise above the field and watch your men carry on the fight.
    let cx = 0;
    let cz = 0;
    let n = 0;
    for (const u of units) {
      if (!u.alive) continue;
      cx += u.pos.x;
      cz += u.pos.z;
      n += 1;
    }
    if (n > 0) {
      cx /= n;
      cz /= n;
    } else {
      cx = player.pos.x;
      cz = player.pos.z;
    }
    const k = 1 - Math.exp(-2.2 * dt);
    camPos.x += (cx - camPos.x) * k;
    camPos.y += (30 - camPos.y) * k;
    camPos.z += (cz + 32 - camPos.z) * k;
    shake = Math.max(0, shake - dt * 2.2);
    const sh = shake * shake;
    camera.position.set(
      camPos.x + (Math.random() - 0.5) * sh * 1.5,
      camPos.y + (Math.random() - 0.5) * sh * 1.5,
      camPos.z + (Math.random() - 0.5) * sh * 1.5
    );
    camera.lookAt(cx, 1.4, cz);
    camera.fov += (50 - camera.fov) * (1 - Math.exp(-3 * dt));
    camera.updateProjectionMatrix();
    return;
  }

  camYawOffset *= Math.exp(-1.15 * dt);
  camPitch += (0.08 - camPitch) * (1 - Math.exp(-0.55 * dt));

  const speedFrac = Math.min(1, Math.abs(player.speed) / player.stats.maxSpeed);
  const yaw = player.yaw + camYawOffset;
  const mounted = player.isMounted;
  const dist = mounted ? 7.8 + speedFrac * 1.1 : 5.6 + speedFrac * 0.8;
  const height = mounted ? 3.6 + camPitch * 6.5 : 2.6 + camPitch * 4.5;
  const tx = player.pos.x - Math.sin(yaw) * dist;
  const tz = player.pos.z - Math.cos(yaw) * dist;
  const gy = (terrain ? terrain.groundY(player.pos.x, player.pos.z) : 0) + rampHeightAt(player.pos.x, player.pos.z);
  const ty = Math.max(1.4, height + player.jumpY * 0.45 + gy);
  const k = 1 - Math.exp(-7.5 * dt);
  camPos.x += (tx - camPos.x) * k;
  camPos.y += (ty - camPos.y) * k;
  camPos.z += (tz - camPos.z) * k;

  const view = clearCameraLine(camPos.x, camPos.y, camPos.z, gy);
  shake = Math.max(0, shake - dt * 2.2);
  const sh = shake * shake;
  camera.position.set(
    view.x + (Math.random() - 0.5) * sh * 1.5,
    view.y + (Math.random() - 0.5) * sh * 1.5,
    view.z + (Math.random() - 0.5) * sh * 1.5
  );
  const ahead = (mounted ? 1.7 : 1.0) + view.ahead;
  camera.lookAt(
    player.pos.x + Math.sin(player.yaw) * ahead,
    (mounted ? 2.35 : 1.5) + player.jumpY * 0.55 + gy,
    player.pos.z + Math.cos(player.yaw) * ahead
  );

  const targetFov = mounted ? 58 + speedFrac * 9 : 56 + speedFrac * 6;
  camera.fov += (targetFov - camera.fov) * (1 - Math.exp(-4 * dt));
  camera.updateProjectionMatrix();
}

// ------------------------------------------------------------ HUD
function formatTime(t) {
  const s = Math.max(0, Math.floor(t));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function setText(el, key, value) {
  if (hudCache[key] === value) return;
  hudCache[key] = value;
  el.textContent = value;
}

function setWidth(el, key, pct) {
  const s = Math.max(0, Math.min(100, pct)).toFixed(1);
  if (hudCache[key] === s) return;
  hudCache[key] = s;
  el.style.width = `${s}%`;
}

function updateHud() {
  if (!player) return;
  // Men still with each army: on the field plus those waiting in reserve.
  let blueAlive = reserveTotal(blueReserve);
  let redAlive = reserveTotal(redReserve);
  for (const u of units) {
    if (!u.alive) continue;
    if (u.team === 'blue') blueAlive += 1;
    else redAlive += 1;
  }
  setText($('blue-count'), 'bc', String(blueAlive));
  setText($('red-count'), 'rc', String(redAlive));
  setWidth($('blue-bar'), 'bb', (blueAlive / blueTotal) * 100);
  setWidth($('red-bar'), 'rb', (redAlive / redTotal) * 100);
  // Morale bar for each side: it falls as men are lost, and a broken side runs.
  if (!isTournamentBattle()) {
    setWidth($('blue-morale'), 'bm', teamMorale('blue'));
    setWidth($('red-morale'), 'rm', teamMorale('red'));
  }
  setText($('clock'), 'clk', formatTime(gameTime));
  setText($('kills'), 'kills', String(kills));
  setText($('hp-num'), 'hp', String(Math.max(0, Math.ceil(player.hp))));
  setWidth($('hp-fill'), 'hpf', Math.max(0, player.hp / player.maxHp) * 100);
  setWidth($('gallop-fill'), 'gallop', Math.min(1, Math.abs(player.speed) / player.stats.maxSpeed) * 100);
  if (player.isMounted) {
    setText($('speed-label'), 'spdlabel', 'Gallop');
    setText($('horse-label'), 'hl', 'Horse');
    setText($('horse-num'), 'hn', String(Math.max(0, Math.ceil(player.horseHp))));
    setWidth($('horse-fill'), 'hf', Math.max(0, player.horseHp / player.horseMaxHp) * 100);
  } else {
    setText($('speed-label'), 'spdlabel', 'Run');
    setText($('horse-label'), 'hl', 'On foot');
    setText($('horse-num'), 'hn', '');
    setWidth($('horse-fill'), 'hf', 0);
  }
  if (playerDown) {
    setText($('downed-text'), 'downtext', `You have fallen — your men fight on · ${blueStanding()} still standing`);
  }

  // Siege: the state of the gate, the breach or the wheeled ramp.
  if (siegeInfo) {
    const defend = siegeInfo.side === 'defend';
    const broken = !!(castle && castle.gateOpen);
    const breached = !!(castle && castle.breached);
    let pct;
    let label;
    if (siegeInfo.method === 'ramp' && !breached) {
      if (siegeInfo.rampDocked) {
        pct = 100;
        label = `Ramp at the wall — climb over into ${siegeInfo.placeName}`;
      } else {
        const prog = Math.round(((RAMP_START_Z - siegeInfo.rampZ) / (RAMP_START_Z - RAMP_END_Z)) * 100);
        pct = prog;
        label = `Wheel the ramp to the wall — ${prog}% · ramp ${Math.round(siegeInfo.rampHp)}%`;
      }
    } else if (broken) {
      pct = 0;
      label = defend ? `Your gate is broken — hold the courtyard of ${siegeInfo.placeName}` : `Gate broken — storm the courtyard of ${siegeInfo.placeName}`;
    } else if (breached) {
      pct = 0;
      label = `Breach open — storm the courtyard of ${siegeInfo.placeName}`;
    } else {
      pct = Math.round((Math.max(0, siegeInfo.gateHp) / siegeInfo.gateMax) * 100);
      label = defend ? `Defend ${siegeInfo.placeName} — gate ${pct}%` : `Storm ${siegeInfo.placeName} — ${siegeInfo.method === 'ram' ? 'ram at the gate' : 'gate'} ${pct}%`;
    }
    setText($('siege-text'), 'siegetext', label);
    setWidth($('gate-fill'), 'gatef', pct);
  }

  // Enemy captain status under the Cinder Host bar.
  const capAlive = !!(redCaptain && redCaptain.alive);
  setText($('cap-label'), 'capl', capAlive ? capName : `${capName} fallen`);
  const capDead = !capAlive;
  if (hudCache.capdead !== capDead) {
    hudCache.capdead = capDead;
    $('cap-row').classList.toggle('dead', capDead);
  }
  setWidth($('cap-fill'), 'capf', capAlive ? (redCaptain.hp / redCaptain.maxHp) * 100 : 0);

  const hm = Math.round(Math.min(1, hitmarkerT / 0.22) * 20) / 20;
  if (hudCache.hm !== hm) {
    hudCache.hm = hm;
    const el = $('hitmarker');
    el.style.opacity = String(hm);
    el.style.transform = `rotate(45deg) scale(${1.5 - hm * 0.4})`;
  }
  const vg = Math.round(Math.min(1, damageFlash) * 20) / 20;
  if (hudCache.vg !== vg) {
    hudCache.vg = vg;
    $('vignette').style.opacity = String(vg * 0.9);
  }
}

function pushFeed(text, kind = '') {
  const feed = $('feed');
  const line = document.createElement('div');
  line.className = `line${kind ? ` ${kind}` : ''}`;
  line.textContent = text;
  feed.appendChild(line);
  while (feed.children.length > 5) feed.removeChild(feed.firstChild);
  window.setTimeout(() => line.remove(), 2600);
}

// ------------------------------------------------------------ Troop orders
const cmdButtons = Array.from(document.querySelectorAll('.cmd-btn[data-cmd]'));
const moveButtons = Array.from(document.querySelectorAll('.cmd-btn[data-move]'));
const squadButtons = Array.from(document.querySelectorAll('.squad-btn'));

function updateCommandUI() {
  for (const btn of squadButtons) {
    btn.classList.toggle('sel', btn.dataset.squad === selectedSquad);
  }
  for (const btn of cmdButtons) {
    const cmd = btn.dataset.cmd;
    if (cmd === 'fire') {
      btn.classList.toggle('active', orders.archers.fire !== false);
      continue;
    }
    const active = selectedSquad === 'all'
      ? SQUADS.every((s) => orders[s].mode === cmd)
      : orders[selectedSquad].mode === cmd;
    btn.classList.toggle('active', active);
  }
}

function selectSquad(squad) {
  if (squad !== 'all' && !orders[squad]) return;
  selectedSquad = squad;
  updateCommandUI();
}

// Keep a line anchor on the field, or inside the courtyard when you hold the castle.
function clampLinePoint(x, z) {
  if (siegeInfo && siegeInfo.side === 'defend') {
    return { x: clamp(x, -16, 16), z: clamp(z, -36, -23) };
  }
  const r = Math.hypot(x, z);
  const maxR = ARENA_RADIUS - 14;
  if (r > maxR) return { x: x * (maxR / r), z: z * (maxR / r) };
  return { x, z };
}

// The line forms where the player stands, facing the way the player faces.
function lineHere() {
  return clampLinePoint(player.pos.x, player.pos.z);
}

function issueCommand(cmd, squad = selectedSquad) {
  if (state !== 'playing' || !player || !player.alive) return;
  if (cmd !== 'charge' && cmd !== 'follow' && cmd !== 'line' && cmd !== 'hold' && cmd !== 'fire') return;
  if (squad !== 'all' && !orders[squad]) return;
  // Fire at will is a switch for your archers: on, they shoot on their own; off, they hold
  // their arrows until you turn it back on and fight with the dagger if a foe gets close.
  if (cmd === 'fire') {
    orders.archers.fire = orders.archers.fire === false;
    updateCommandUI();
    pushFeed(orders.archers.fire ? 'Archers: fire at will!' : 'Archers: hold your arrows!', 'good');
    sfx.order();
    return;
  }
  const targets = squad === 'all' ? SQUADS : [squad];
  const point = cmd === 'line' || cmd === 'hold' ? lineHere() : null;
  for (const s of targets) {
    const o = orders[s];
    const prev = o.mode;
    o.mode = cmd;
    // Line up forms on the player. Hold keeps a squad that already stands in line or on
    // hold where it is; a squad that was charging or following forms up on the player first.
    if (cmd === 'line' || (cmd === 'hold' && prev !== 'line' && prev !== 'hold')) {
      o.yaw = player.yaw;
      // One squad lines its own front rank on the point. All squads share the battle line,
      // so the archers and riders stand behind the foot.
      const back = squad === 'all' ? 0 : SQUAD_BACK[s];
      o.anchor.set(point.x + Math.sin(player.yaw) * back, 0, point.z + Math.cos(player.yaw) * back);
    }
  }
  if (point) {
    markerGroup.position.set(point.x, 0, point.z);
    markerGroup.rotation.y = player.yaw;
    markerGroup.visible = true;
  } else {
    markerGroup.visible = false;
  }
  updateCommandUI();
  const who = squad === 'all' ? OWN_NAME : SQUAD_NAMES[squad];
  const label = cmd === 'charge' ? 'Charge!' : cmd === 'follow' ? 'Follow me!' : cmd === 'hold' ? 'Hold fast!' : 'Line up here!';
  pushFeed(`${who}: ${label}`, 'good');
  sfx.order();
}

// Advance or back the chosen squad (or all squads) ten paces along its line.
// A squad that is not in line first forms up on the player, then steps off.
function shiftLine(dir, squad = selectedSquad) {
  if (state !== 'playing' || !player || !player.alive) return false;
  if (squad !== 'all' && !orders[squad]) return false;
  const targets = squad === 'all' ? SQUADS : [squad];
  const base = lineHere();
  const pyaw = player.yaw;
  let mark = null;
  let markYaw = pyaw;
  for (const s of targets) {
    const o = orders[s];
    const back = squad === 'all' ? 0 : SQUAD_BACK[s];
    let ax;
    let az;
    let yaw;
    if (o.mode === 'line' || o.mode === 'hold') {
      ax = o.anchor.x;
      az = o.anchor.z;
      yaw = o.yaw;
    } else {
      ax = base.x + Math.sin(pyaw) * back;
      az = base.z + Math.cos(pyaw) * back;
      yaw = pyaw;
    }
    const step = dir * TEN_PACES;
    const p = clampLinePoint(ax + Math.sin(yaw) * step, az + Math.cos(yaw) * step);
    o.mode = 'line';
    o.yaw = yaw;
    o.anchor.set(p.x, 0, p.z);
    if (squad !== 'all' || s === 'foot') {
      mark = { x: p.x - Math.sin(yaw) * back, z: p.z - Math.cos(yaw) * back };
      markYaw = yaw;
    }
  }
  if (mark) {
    markerGroup.position.set(mark.x, 0, mark.z);
    markerGroup.rotation.y = markYaw;
    markerGroup.visible = true;
  }
  updateCommandUI();
  const who = squad === 'all' ? OWN_NAME : SQUAD_NAMES[squad];
  pushFeed(`${who}: ${dir > 0 ? 'Advance ten paces!' : 'Back ten paces!'}`, 'good');
  sfx.order();
  return true;
}

for (const btn of cmdButtons) {
  btn.addEventListener('click', () => issueCommand(btn.dataset.cmd));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
for (const btn of moveButtons) {
  btn.addEventListener('click', () => shiftLine(btn.dataset.move === 'forward' ? 1 : -1));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}
for (const btn of squadButtons) {
  btn.addEventListener('click', () => selectSquad(btn.dataset.squad));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
}

// What happened in this battle, for the campaign's result card.
function battleSummary() {
  const lost = { foot: 0, archer: 0, rider: 0 };
  let sent = 0;
  let left = 0;
  let enemiesLeft = 0;
  let routed = 0;
  for (const u of units) {
    if (u.team === 'blue') {
      if (u.isPlayer) continue;
      sent += 1;
      if (u.alive) left += 1;
      else lost[u.originKind || u.kind] += 1;
    } else if (u.alive) {
      enemiesLeft += 1;
    } else if (u.routed) {
      routed += 1;
    }
  }
  // Soldiers still waiting in reserve count as sent and still standing (or, for the foe, still left).
  sent += reserveTotal(blueReserve);
  left += reserveTotal(blueReserve);
  enemiesLeft += reserveTotal(redReserve);
  return { alliesSent: sent, alliesLeft: left, lost, enemiesTotal: redTotal, enemiesLeft, enemiesRouted: routed, playerDown, leaderByPlayer };
}

function fillReport(rows) {
  const box = $('end-report');
  box.innerHTML = '';
  for (const r of rows) {
    const row = document.createElement('div');
    row.className = 'report-row';
    const label = document.createElement('span');
    label.className = 'report-label';
    label.textContent = r.label;
    const value = document.createElement('span');
    value.className = 'report-value';
    value.textContent = r.value;
    row.append(label, value);
    box.appendChild(row);
  }
}

function showEnd() {
  endPending = false;
  const win = endResult === 'victory';
  const retreat = endResult === 'retreat';
  const inCampaign = battleMode === 'campaign';
  // Campaign battles settle here and show a Mount & Blade style result card:
  // your losses, enemy losses, loot and prisoners.
  let summary = null;
  if (inCampaign && campaign && campaignFight) {
    summary = campaign.resolveBattle(endResult, campaignFight, battleSummary());
  }
  const siege = inCampaign && campaignFight && campaignFight.type === 'siege';
  const defend = siege && campaignFight.side === 'defend';
  const place = siege ? (campaignFight.placeName || 'the castle') : '';
  let title;
  let eyebrow;
  let text;
  const tourney = inCampaign && campaignFight && campaignFight.type === 'tournament' ? campaignFight : null;
  if (win) {
    title = 'Victory';
    if (tourney) {
      const last = tourney.round >= (tourney.rounds || 3);
      eyebrow = last ? 'Tournament champion' : `Round ${tourney.round} won`;
      text = last
        ? (tourney.coronation
          ? `You were the last fighter standing in the free-for-all at ${tourney.placeName || 'the town'}. You are champion of the coronation games and take the prize of ${tourney.prize || 0} gold. The coronation feast follows in the great hall.`
          : `You were the last fighter standing in the free-for-all at ${tourney.placeName || 'the town'} and take the prize of ${tourney.prize || 0} gold.`)
        : `You won round ${tourney.round} in the pit at ${tourney.placeName || 'the town'}. Go back to town for the next round.`;
    } else if (siege) {
      eyebrow = defend ? 'The castle holds' : 'The castle is taken';
      text = defend
        ? playerDown
          ? `You fell, but your men held the walls of ${place}. ${foeName} is broken.`
          : `${foeName} is broken beneath the walls. ${place} holds for ${OWN_NAME}.`
        : playerDown
          ? `You fell, but your men took ${place}. ${foeName} is broken.`
          : campaignFight.siegeMethod === 'ramp'
            ? `Your men climbed the ramp over the wall and took the courtyard. ${place} is yours.`
            : `The walls are broken and the courtyard is taken. ${place} is yours.`;
    } else {
      eyebrow = 'The field is yours';
      text = inCampaign
        ? playerDown
          ? `You fell, but your men held the field. ${foeName} is broken.`
          : `${foeName} is broken. The field is yours.`
        : `${foeName} is broken. ${OWN_NAME} holds the arena.`;
    }
  } else if (retreat) {
    title = 'Retreat';
    if (tourney) {
      const last = tourney.round >= (tourney.rounds || 3);
      eyebrow = last ? 'Beaten in the free-for-all' : 'Knocked out';
      text = tourney.coronation
        ? `You were knocked out in round ${tourney.round} of the coronation games at ${tourney.placeName || 'the town'}. The games are called off, but the peace holds.`
        : last
          ? `You were beaten in the free-for-all at ${tourney.placeName || 'the town'}. Another fighter is champion. The entry fee is lost.`
          : `You were knocked out in round ${tourney.round} of the tournament at ${tourney.placeName || 'the town'}. The entry fee is lost.`;
    } else if (siege) {
      eyebrow = defend ? 'The castle is lost' : 'Your men carried you off';
      text = defend
        ? `You fell. Your men pulled you from ${place}, and the castle has fallen to ${foeName}.`
        : `You fell. Your men pulled you back from the walls. ${foeName} still holds ${place}.`;
    } else {
      eyebrow = 'Your men carried you off';
      text = `You fell. Your men pulled you onto a horse and broke away. ${foeName} holds the field.`;
    }
  } else {
    title = 'Defeat';
    if (tourney) {
      const last = tourney.round >= (tourney.rounds || 3);
      eyebrow = last ? 'Beaten in the free-for-all' : 'Knocked out';
      text = tourney.coronation
        ? `You were knocked out in round ${tourney.round} of the coronation games at ${tourney.placeName || 'the town'}. The games are called off, but the peace holds.`
        : last
          ? `You were beaten in the free-for-all at ${tourney.placeName || 'the town'}. Another fighter is champion. The entry fee is lost.`
          : `You were knocked out in round ${tourney.round} of the tournament at ${tourney.placeName || 'the town'}. The entry fee is lost.`;
    } else if (siege) {
      eyebrow = defend ? 'The castle is lost' : 'The walls hold';
      text = defend
        ? playerDown
          ? `You fell, and ${foeName} stormed ${place}. The castle is lost.`
          : `${foeName} has stormed ${place}. The castle is lost.`
        : playerDown
          ? `You fell beneath the walls of ${place}. ${foeName} still holds the castle.`
          : `You were driven back from the walls. ${foeName} still holds ${place}.`;
    } else {
      eyebrow = 'The field is lost';
      text = inCampaign
        ? playerDown
          ? `You fell, and your men were overrun. ${foeName} holds the field.`
          : `You have fallen. ${foeName} holds the field.`
        : `You have fallen. ${foeName} takes the field.`;
    }
  }
  $('end-title').textContent = title;
  $('end-title').className = win ? 'victory' : retreat ? 'retreat' : 'defeat';
  $('end-eyebrow').textContent = eyebrow;
  $('end-text').textContent = text;
  $('again-btn').textContent = inCampaign ? 'Continue' : 'Ride Again';
  // Arena: three big numbers. Campaign: the result card.
  $('end-stats').classList.toggle('hidden', inCampaign);
  $('end-report').classList.toggle('hidden', !inCampaign);
  $('end-kills').textContent = String(kills);
  $('end-time').textContent = formatTime(gameTime);
  $('end-allies').textContent = String(units.filter((u) => u.alive && u.team === 'blue').length);
  if (summary) {
    const rows = summary.rows ? [...summary.rows] : [];
    if (inCampaign && (battleConditions.weather !== 'clear' || battleConditions.phase !== 'Midday')) {
      rows.push({ label: 'Conditions', value: conditionsLabel(battleConditions) });
    }
    fillReport(rows);
  }
  $('end').classList.remove('hidden');
  $('hud').classList.add('hidden');
}

// ------------------------------------------------------------ Flow
function resetRoundState() {
  kills = 0;
  gameTime = 0;
  shake = 0;
  damageFlash = 0;
  hitmarkerT = 0;
  timeSinceHurt = 99;
  camYawOffset = 0;
  camPitch = 0.08;
  hoofTimer = 0;
  tooFarAt = -99;
  playerIframes = 0;
  endPending = false;
  endResult = 'victory';
  endTimer = 0;
  hudCache = {};
  playerDown = false;
  downTimer = 0;
  alliesAtFall = 0;
  $('downed-note').classList.add('hidden');
  $('siege-note').classList.toggle('hidden', !siegeInfo);
  leaderByPlayer = false;
  redBroken = false;
  redRouted = 0;
  blueBroken = false;
  blueRouted = 0;
  blueRoutTold = false;
  blueAllFleeTold = false;
  moraleTimer = 0;
  routTold = false;
  allFleeTold = false;
  window.clearTimeout(announceTimer);
  $('banner').classList.remove('show');
  document.querySelector('.team-red').classList.remove('broken');
  document.querySelector('.team-blue').classList.remove('broken');
  $('red-name').textContent = foeName;
  $('cap-row').classList.remove('dead');
  $('cap-row').style.display = isTournamentBattle() ? 'none' : '';
  $('cap-label').textContent = capName;
  // The Vanguard starts in a line: on the south side of the field, or inside the castle walls.
  selectedSquad = 'all';
  for (const s of SQUADS) {
    orders[s].mode = 'line';
    orders[s].anchor.set(layout.blue.x, 0, layout.blue.z);
    orders[s].yaw = layout.blue.yaw;
    if (s === 'archers') orders[s].fire = true;
  }
  markerGroup.visible = false;
  updateCommandUI();
  clearInput();
  clearParticles();
  clearArrows();
  $('feed').innerHTML = '';
  $('hitmarker').style.opacity = '0';
  $('vignette').style.opacity = '0';
}

// A tall wooden siege ramp on wheels: it rises from the south to the top of the wall,
// crosses the wall at the breach gap, and slopes back down into the courtyard.
function buildRamp() {
  const g = new THREE.Group();
  const wood = new THREE.MeshLambertMaterial({ color: 0x7a5a36 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x4c3520 });
  const plank = new THREE.MeshLambertMaterial({ color: 0x8a6a42 });
  const upLen = Math.hypot(RAMP_UP_LEN, RAMP_HEIGHT);
  const downLen = Math.hypot(RAMP_DOWN_LEN, RAMP_HEIGHT);
  const upAng = Math.atan2(RAMP_HEIGHT, RAMP_UP_LEN);
  const downAng = -Math.atan2(RAMP_HEIGHT, RAMP_DOWN_LEN);
  // South deck: rises from the ground at +z to wall height at z = 0.
  const up = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.38, upLen), plank);
  up.position.set(0, RAMP_HEIGHT / 2, RAMP_UP_LEN / 2);
  up.rotation.x = upAng;
  g.add(up);
  // North deck: slopes from wall height at z = 0 down into the courtyard.
  const down = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.38, downLen), plank);
  down.position.set(0, RAMP_HEIGHT / 2, -RAMP_DOWN_LEN / 2);
  down.rotation.x = downAng;
  g.add(down);
  // Side rails and beams on both decks.
  for (const x of [-3.55, 3.55]) {
    const railUp = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, upLen), dark);
    railUp.position.set(x, RAMP_HEIGHT / 2 + 0.55, RAMP_UP_LEN / 2);
    railUp.rotation.x = upAng;
    g.add(railUp);
    const railDown = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, downLen), dark);
    railDown.position.set(x, RAMP_HEIGHT / 2 + 0.55, -RAMP_DOWN_LEN / 2);
    railDown.rotation.x = downAng;
    g.add(railDown);
    const beamUp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.4, upLen * 0.96), wood);
    beamUp.position.set(x, RAMP_HEIGHT / 2 - 0.38, RAMP_UP_LEN / 2);
    beamUp.rotation.x = upAng;
    g.add(beamUp);
    const beamDown = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.4, downLen * 0.96), wood);
    beamDown.position.set(x, RAMP_HEIGHT / 2 - 0.38, -RAMP_DOWN_LEN / 2);
    beamDown.rotation.x = downAng;
    g.add(beamDown);
  }
  // Cross planks on the climbing deck so the slope reads clearly from below.
  for (let z = 1.2; z < RAMP_UP_LEN; z += 1.6) {
    const h = RAMP_HEIGHT * (1 - z / RAMP_UP_LEN);
    const step = new THREE.Mesh(new THREE.BoxGeometry(7.0, 0.16, 0.35), wood);
    step.position.set(0, h + 0.24, z);
    g.add(step);
  }
  // Tall scaffold posts at the wall end and along the slope.
  for (const x of [-3.3, 3.3]) {
    const topPost = new THREE.Mesh(new THREE.BoxGeometry(0.36, RAMP_HEIGHT + 1.3, 0.36), dark);
    topPost.position.set(x, (RAMP_HEIGHT + 1.3) / 2, -0.4);
    g.add(topPost);
    for (const z of [4.2, 8.4]) {
      const h = RAMP_HEIGHT * (1 - z / RAMP_UP_LEN);
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, h + 0.4, 0.32), dark);
      post.position.set(x, (h + 0.4) / 2, z);
      g.add(post);
    }
    const innerPost = new THREE.Mesh(new THREE.BoxGeometry(0.32, 2.6, 0.32), dark);
    innerPost.position.set(x, 1.3, -7.2);
    g.add(innerPost);
  }
  // Wheels at the south foot.
  for (const xw of [-3.4, 3.4]) {
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.32, 12), dark);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(xw, 0.62, 8.8);
    g.add(wheel);
  }
  // Top cross beam over the wall.
  const cap = new THREE.Mesh(new THREE.BoxGeometry(7.7, 0.35, 0.5), dark);
  cap.position.set(0, RAMP_HEIGHT + 0.55, -0.1);
  g.add(cap);
  g.position.set(RAMP_X, 0, RAMP_START_Z);
  if (terrain) g.position.y = terrain.groundY(RAMP_X, RAMP_START_Z);
  scene.add(g);
  return g;
}

// Put the field in order for this battle: a castle, its terrain and the siege layout, or the open field.
function prepareBattleSet() {
  clearCastle();
  const fight = battleMode === 'campaign' ? campaignFight : null;
  if (fight && fight.type === 'tournament') {
    // Tournaments are fought inside a walled fighting pit, not on an open battlefield.
    buildPit();
    layout = {
      blue: { x: 0, z: 8, yaw: Math.PI },
      red: { x: 0, z: -8, yaw: 0 },
      player: { x: 0, z: 11, yaw: Math.PI },
    };
    return;
  }
  if (!fight || fight.type !== 'siege') return;
  const f = FACTIONS[fight.foeFaction] || FACTIONS.atland;
  const placeFaction = fight.placeFaction || fight.foeFaction;
  terrain = buildTerrain(scene, placeFaction === 'atland' ? 'moat' : placeFaction === 'azarath' ? 'mountain' : 'none');
  const baseY = terrain ? terrain.baseY : 0;
  castle = buildCastle(scene, f, { baseY });
  const side = fight.side === 'defend' ? 'defend' : 'attack';
  const method = side === 'attack' ? (fight.siegeMethod || 'gate') : 'gate';
  const gateHp = method === 'ram' ? Math.round(CASTLE_GATE_HP * 0.5) : CASTLE_GATE_HP;
  siegeInfo = {
    side, placeName: fight.placeName || 'the castle', gateHp, gateMax: CASTLE_GATE_HP,
    method, breached: false, rampHp: 100, rampMax: 100, rampZ: RAMP_START_Z, rampDocked: false,
  };
  if (method === 'catapult') {
    castle.breach();
    siegeInfo.breached = true;
    siegeInfo.method = 'breach';
  } else if (method === 'ramp') {
    rampObj = buildRamp();
  } else if (method === 'ram') {
    ramObj = buildRam();
  }
  layout = side === 'attack'
    ? { blue: { x: 0, z: 12, yaw: Math.PI }, red: { x: 0, z: -27, yaw: 0 }, player: { x: 0, z: 44, yaw: Math.PI } }
    : { blue: { x: 0, z: -26, yaw: 0 }, red: { x: 0, z: 22, yaw: Math.PI }, player: { x: 0, z: -21, yaw: 0 } };
}

function clearCastle() {
  if (castle) {
    scene.remove(castle.group);
    castle.dispose();
    castle = null;
  }
  if (terrain) {
    terrain.dispose();
    terrain = null;
  }
  if (rampObj) {
    scene.remove(rampObj);
    rampObj = null;
  }
  if (ramObj) {
    scene.remove(ramObj);
    ramObj = null;
  }
  ramSwing = 0;
  clearPit();
  siegeInfo = null;
  layout = FIELD_LAYOUT;
  $('siege-note').classList.add('hidden');
}

function newBattle(autoStart) {
  if (units.length) clearUnits();
  prepareBattleSet();
  buildUnits();
  resetRoundState();
  $('pause').classList.add('hidden');
  $('end').classList.add('hidden');
  if (autoStart) {
    state = 'playing';
    $('menu').classList.add('hidden');
    $('hud').classList.remove('hidden');
    snapCamera();
  } else {
    state = 'menu';
    $('hud').classList.add('hidden');
    $('menu').classList.remove('hidden');
  }
  const weatherEl = $('battle-weather');
  if (weatherEl) weatherEl.textContent = battleMode === 'campaign' ? conditionsLabel(battleConditions) : '';
}

const CLEAR_NOON = { weather: 'clear', phase: 'Midday' };
// Short label for the battle HUD and the result card, such as "Dusk · Rain".
function conditionsLabel(c) {
  const w = WEATHER_RULES[c.weather] || WEATHER_RULES.clear;
  return `${c.phase} · ${w.name}`;
}
// Apply the weather and light of the campaign map to the battle scene.
function setBattleConditions(next) {
  battleConditions = {
    weather: next && WEATHER_RULES[next.weather] ? next.weather : 'clear',
    phase: next && next.phase ? next.phase : 'Midday',
  };
  world.setConditions(battleConditions);
}

function startBattle() {
  battleMode = 'arena';
  campaignFight = null;
  foeName = foeShort(ARENA_FOE);
  setBattleConditions(CLEAR_NOON);
  sfx.unlock();
  // On a touch screen held upright, turn the game sideways so the player can hold the phone sideways.
  if (touchMode && window.innerHeight > window.innerWidth) forceLandscape = true;
  tryLandscapeLock();
  newBattle(true);
  handleResize();
  pushFeed(`Break ${foeName}`, 'good');
  pushFeed(`${OWN_NAME} 30  ·  ${foeName} 30`);
}

// A raid, siege or field battle picked on the campaign map: fight it in the arena scene.
function startCampaignBattle(fight) {
  if (!fight) return;
  battleMode = 'campaign';
  campaignFight = { ...fight };
  foeName = fight.type === 'tournament' ? 'Challengers' : fight.type === 'field' ? (fight.partyName || foeShort(fight.foeFaction)) : foeShort(fight.foeFaction);
  sfx.unlock();
  if (touchMode && window.innerHeight > window.innerWidth) forceLandscape = true;
  tryLandscapeLock();
  document.body.classList.remove('campaign-mode');
  const setup = campaign ? campaign.getBattleSetup(fight) : null;
  setBattleConditions(setup && setup.conditions ? setup.conditions : CLEAR_NOON);
  newBattle(true);
  handleResize();
  const allyCount = setup ? setup.allies.foot + setup.allies.archer + setup.allies.rider : 30;
  const foeCount = setup ? setup.enemies.foot + setup.enemies.archer + setup.enemies.rider : 30;
  const tourneyLast = fight.type === 'tournament' && fight.round >= (fight.rounds || 3);
  const head = fight.type === 'raid' ? 'Raid' : fight.type === 'tournament' ? (tourneyLast ? 'Tournament final — free-for-all' : `Tournament round ${fight.round}`) : fight.type === 'siege' ? (fight.side === 'defend' ? 'Defend the castle' : 'Storm the castle') : 'Battle';
  pushFeed(`${head}: ${fight.placeName || fight.partyName || foeName}`, 'good');
  pushFeed(`${OWN_NAME} ${allyCount}  ·  ${foeName} ${foeCount}`);
  if (fight.type === 'tournament') {
    if (tourneyLast) pushFeed('Free-for-all: every fighter for himself — the last one standing is champion', 'warn');
    else pushFeed('Fight in the fighting pit', 'good');
  }
  if (fight.type === 'siege' && fight.side !== 'defend' && fight.siegeMethod === 'ram') {
    pushFeed('The battering ram is rolled up to the gate', 'good');
  }
  if (fight.type === 'siege' && fight.side !== 'defend' && fight.siegeMethod === 'ramp') {
    pushFeed('Wheel the siege ramp to the wall, then climb over', 'good');
  }
  if (setup && setup.aid && setup.aid.length) {
    const attacking = fight.type === 'siege' && fight.side !== 'defend';
    pushFeed(`${attacking ? 'Relief' : 'Aid'}: ${setup.aid.map((a) => `${a.name} (${a.total})`).join(', ')}`, attacking ? 'warn' : 'good');
  }
  if (setup && setup.myAid && setup.myAid.length) {
    pushFeed(`Your lords: ${setup.myAid.map((a) => `${a.name} (${a.total})`).join(', ')}`, 'good');
  }
  const waiting = reserveTotal(blueReserve) + reserveTotal(redReserve);
  if (waiting > 0) pushFeed(`Reserves: ${OWN_NAME} ${reserveTotal(blueReserve)} · ${foeName} ${reserveTotal(redReserve)}`, 'warn');
  if (battleConditions.weather !== 'clear' || battleConditions.phase !== 'Midday') {
    pushFeed(`${conditionsLabel(battleConditions)} over the field`, 'warn');
  }
}

// Back to the map after the result card. The battle was already settled in showEnd().
function returnToCampaignAfterBattle() {
  setBattleConditions(CLEAR_NOON);
  battleMode = 'arena';
  campaignFight = null;
  foeName = foeShort(ARENA_FOE);
  $('end').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('pause').classList.add('hidden');
  clearInput();
  clearCastle();
  state = 'campaign';
  document.body.classList.add('campaign-mode');
  if (campaign) {
    campaign.enter();
    // Back at a town after a tournament, a storm or a feast: open the town panel again
    // so the next round or the feast guests are right there.
    const cs = campaign.getState();
    if (cs && cs.atTown && (cs.feast || cs.tournament)) campaign.openTown(cs.atTown);
  }
  handleResize();
}

function enterCampaign() {
  if (!campaign) return;
  sfx.unlock();
  setBattleConditions(CLEAR_NOON);
  clearCastle();
  if (touchMode && window.innerHeight > window.innerWidth) forceLandscape = true;
  tryLandscapeLock();
  state = 'campaign';
  clearInput();
  markerGroup.visible = false;
  $('menu').classList.add('hidden');
  $('hud').classList.add('hidden');
  $('pause').classList.add('hidden');
  $('end').classList.add('hidden');
  document.body.classList.add('campaign-mode');
  campaign.enter();
  handleResize();
  campaign.resize(viewW || window.innerWidth, viewH || window.innerHeight);
}

function exitCampaign() {
  if (state !== 'campaign') return;
  if (campaign) campaign.exit();
  setBattleConditions(CLEAR_NOON);
  document.body.classList.remove('campaign-mode');
  state = 'menu';
  $('menu').classList.remove('hidden');
  $('hud').classList.add('hidden');
  handleResize();
}

function pauseGame() {
  if (state !== 'playing') return;
  state = 'paused';
  clearInput();
  if (player) player.blocking = false;
  updateTurnButton();
  $('pause').classList.remove('hidden');
}

function resumeGame() {
  if (state !== 'paused') return;
  state = 'playing';
  $('pause').classList.add('hidden');
  sfx.unlock();
}

// ------------------------------------------------------------ Loop steps
// One step of the fight itself: orders, movement, blows, arrows and morale.
function stepBattle(dt) {
  if (!isTournamentBattle()) {
    moraleTimer -= dt;
    if (moraleTimer <= 0) moraleRoll();
  }
  updatePlayer(dt);
  for (const u of units) {
    if (u === player) continue;
    if (u.alive) {
      u.updateAI(dt, ctx);
      u.tickAttack(dt, () => resolveAIHit(u));
    }
    u.updateVisual(dt);
  }
  resolveCollisions();
  updateArrows(dt);
  updateSiege(dt);
  if (castle) castle.update(dt, gameTime);
}

function updatePlaying(dt) {
  gameTime += dt;
  if (playerDown) {
    // You are down: your men fight on without you, faster than you could ride.
    for (let i = 0; i < DOWNED_SPEED && state === 'playing'; i += 1) {
      stepBattle(dt);
      downTimer += dt;
    }
    if (state === 'playing' && downTimer >= DOWNED_MAX_TIME) finishDowned();
  } else {
    stepBattle(dt);
  }
  if (markerGroup.visible) markerMat.opacity = 0.55 + Math.sin(globalTime * 5) * 0.2;
  if (player) player.updateVisual(dt);
  updateParticles(dt);
  damageFlash = Math.max(0, damageFlash - dt * 2.2);
  hitmarkerT = Math.max(0, hitmarkerT - dt);
  updateCamera(dt);
  updateHud();
}

function updateOver(dt) {
  for (const u of units) u.updateVisual(dt);
  updateParticles(dt);
  if (castle) castle.update(dt, gameTime);
  damageFlash = Math.max(0, damageFlash - dt * 2.2);
  hitmarkerT = Math.max(0, hitmarkerT - dt);
  updateCamera(dt);
  if (endPending) {
    endTimer -= dt;
    if (endTimer <= 0) showEnd();
  }
}

let lastTime = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  handleResize();
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.05) dt = 0.05;
  globalTime += dt;

  if (state === 'campaign' && campaign) {
    campaign.update(dt, globalTime);
    // A siege assault can pull the player straight from the map into a battle.
    if (state === 'campaign') {
      renderer.render(campaign.scene, campaign.camera);
      return;
    }
  }
  if (state === 'playing') {
    updatePlaying(dt);
  } else if (state === 'over') {
    updateOver(dt);
  } else if (state === 'menu') {
    for (const u of units) u.updateVisual(dt);
    updateCamera(dt);
  }
  world.update(state === 'paused' ? 0 : dt, globalTime, player ? player.pos : null);
  renderer.render(scene, camera);
}

// ------------------------------------------------------------ Touch controls
const stickZone = $('stick-zone');
const stickBase = $('stick-base');
const stickKnob = $('stick-knob');
const btnBlock = $('btn-block');
const btnJump = $('btn-jump');
const holdReleasers = [];

const STICK_RADIUS = 42;
let stickId = null;
let jumpId = null;
let lookId = null;
let lookX = 0;
let lookY = 0;
let lookMoved = 0;
let lookStartT = 0;

const coarsePointer = window.matchMedia('(pointer: coarse)');
let touchMode = coarsePointer.matches || (navigator.maxTouchPoints || 0) > 0;

// Landscape mode: when a battle starts on a touch screen, ask the browser for
// fullscreen and a sideways lock. Phones that do not allow it (such as iPhones)
// keep the screen shape they have, and the layout follows the phone when it turns.
function tryLandscapeLock() {
  if (!touchMode) return;
  const lock = () => {
    if (screen.orientation && screen.orientation.lock) {
      screen.orientation.lock('landscape').catch(() => {});
    }
  };
  const root = document.documentElement;
  if (!document.fullscreenElement && root.requestFullscreen) {
    root.requestFullscreen().then(lock).catch(() => {});
  } else {
    lock();
  }
}

function setTouchMode(on) {
  touchMode = Boolean(on);
  document.body.classList.toggle('touch', touchMode);
  // On a touch screen the game always uses the sideways view. In a portrait
  // window it turns itself 90 degrees; in a landscape window it stays as it is.
  // So it also follows the phone when the phone or the app panel will not turn
  // the screen by itself.
  forceLandscape = touchMode;
  updateTurnButton();
}
setTouchMode(touchMode);
if (coarsePointer.addEventListener) {
  coarsePointer.addEventListener('change', (e) => {
    setTouchMode(e.matches || (navigator.maxTouchPoints || 0) > 0);
  });
}
// Hybrid laptops: show touch controls as soon as the screen is touched.
window.addEventListener('touchstart', () => {
  if (!touchMode) setTouchMode(true);
}, { passive: true });

function updateStick(e) {
  const rect = stickBase.getBoundingClientRect();
  let dx = e.clientX - (rect.left + rect.width / 2);
  let dy = e.clientY - (rect.top + rect.height / 2);
  if (viewForced) {
    const t = dx;
    dx = dy;
    dy = -t;
  }
  const len = Math.hypot(dx, dy);
  if (len > STICK_RADIUS) {
    dx = (dx / len) * STICK_RADIUS;
    dy = (dy / len) * STICK_RADIUS;
  }
  stickKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
  const nx = dx / STICK_RADIUS;
  const ny = dy / STICK_RADIUS;
  // Hysteresis keeps the edges from flickering on a shaky thumb.
  touch.forward = ny < (touch.forward ? -0.22 : -0.34);
  touch.back = ny > (touch.back ? 0.3 : 0.42);
  touch.left = nx < (touch.left ? -0.2 : -0.32);
  touch.right = nx > (touch.right ? 0.2 : 0.32);
}

function releaseStick() {
  stickId = null;
  stickZone.classList.remove('active');
  stickKnob.style.transform = 'translate(0px, 0px)';
  touch.forward = false;
  touch.back = false;
  touch.left = false;
  touch.right = false;
}

function resetTouchUI() {
  releaseStick();
  lookId = null;
  jumpId = null;
  for (const release of holdReleasers) release();
  btnJump.classList.remove('down');
}

stickZone.addEventListener('pointerdown', (e) => {
  if (state !== 'playing' || stickId !== null) return;
  e.preventDefault();
  stickId = e.pointerId;
  stickZone.classList.add('active');
  try {
    stickZone.setPointerCapture(e.pointerId);
  } catch {
    // Pointer capture is a nice-to-have.
  }
  updateStick(e);
});
stickZone.addEventListener('pointermove', (e) => {
  if (e.pointerId !== stickId) return;
  e.preventDefault();
  updateStick(e);
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  stickZone.addEventListener(ev, (e) => {
    if (e.pointerId === stickId) releaseStick();
  });
}

function bindHoldButton(el, prop) {
  let activeId = null;
  const release = (e) => {
    if (activeId === null) return;
    if (e && e.pointerId !== undefined && e.pointerId !== activeId) return;
    activeId = null;
    el.classList.remove('down');
    touch[prop] = false;
  };
  holdReleasers.push(release);
  el.addEventListener('pointerdown', (e) => {
    if (state !== 'playing' || activeId !== null) return;
    e.preventDefault();
    activeId = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is a nice-to-have.
    }
    el.classList.add('down');
    touch[prop] = true;
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    el.addEventListener(ev, release);
  }
}
bindHoldButton(btnBlock, 'block');

btnJump.addEventListener('pointerdown', (e) => {
  if (state !== 'playing' || jumpId !== null) return;
  e.preventDefault();
  jumpId = e.pointerId;
  try {
    btnJump.setPointerCapture(e.pointerId);
  } catch {
    // Pointer capture is a nice-to-have.
  }
  btnJump.classList.add('down');
  input.jumpPressed = true;
});
for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  btnJump.addEventListener(ev, (e) => {
    if (e.pointerId !== jumpId) return;
    jumpId = null;
    btnJump.classList.remove('down');
  });
}

$('pause-btn').addEventListener('click', () => {
  if (state === 'playing') pauseGame();
});

for (const el of [stickZone, btnBlock, btnJump]) {
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}

// iPhone and iPad Safari ignore user-scalable=no and touch-action:none for two-finger
// pinch zoom. Two thumbs on the screen (stick plus Shield, for example) would zoom the
// whole page and crop the battle view down to one small patch of ground. Block Safari's
// gesture events and any touch move with more than one finger. Pointer events still
// fire, so the game controls keep working.
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}
document.addEventListener('touchmove', (e) => {
  if (e.touches.length > 1) e.preventDefault();
}, { passive: false });

// The same goes for the double-tap smart zoom. Cancel the second tap everywhere, including
// on buttons: the battle controls react on pointerdown and need no click, and the menu,
// town and party buttons must not zoom the page when tapped twice. Only the town action
// buttons keep their second click so fast recruiting still works; their CSS
// touch-action: manipulation stops the zoom.
let lastTouchEnd = -1e9;
let lastTapX = 0;
let lastTapY = 0;
document.addEventListener('touchend', (e) => {
  const t = e.changedTouches && e.changedTouches[0];
  const x = t ? t.clientX : 0;
  const y = t ? t.clientY : 0;
  const doubleTap = e.timeStamp - lastTouchEnd <= 350 && Math.hypot(x - lastTapX, y - lastTapY) <= 30;
  lastTouchEnd = e.timeStamp;
  lastTapX = x;
  lastTapY = y;
  const rapidClick = e.target instanceof Element && e.target.closest('.act-btn');
  if (doubleTap && e.cancelable && !rapidClick) e.preventDefault();
}, { passive: false });

// ------------------------------------------------------------ Input events
window.addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const k = e.code;
  if (k === 'KeyM') {
    const muted = sfx.toggleMute();
    if (state === 'playing') pushFeed(muted ? 'Sound muted' : 'Sound on');
    else if (state === 'campaign' && campaign) campaign.notify(muted ? 'Sound muted' : 'Sound on');
    return;
  }
  if (k === 'KeyP' && state === 'campaign' && campaign) {
    campaign.togglePause();
    return;
  }
  if (k === 'Escape') {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
    else if (state === 'campaign' && campaign) campaign.back();
    return;
  }
  if (k === 'KeyW' || k === 'ArrowUp') input.forward = true;
  if (k === 'KeyS' || k === 'ArrowDown') input.back = true;
  if (k === 'KeyA' || k === 'ArrowLeft') input.left = true;
  if (k === 'KeyD' || k === 'ArrowRight') input.right = true;
  if (k === 'KeyJ' && state === 'playing') playerAutoAttack();
  if (k === 'KeyK') input.blockKey = true;
  if (state === 'playing') {
    if (k === 'Digit1' || k === 'Numpad1') issueCommand('charge');
    else if (k === 'Digit2' || k === 'Numpad2') issueCommand('follow');
    else if (k === 'Digit3' || k === 'Numpad3') issueCommand('line');
    else if (k === 'KeyH') issueCommand('hold');
    else if (k === 'KeyF') issueCommand('fire');
    else if (k === 'Digit4' || k === 'Numpad4') selectSquad('all');
    else if (k === 'Digit5' || k === 'Numpad5') selectSquad('riders');
    else if (k === 'Digit6' || k === 'Numpad6') selectSquad('foot');
    else if (k === 'Digit7' || k === 'Numpad7') selectSquad('archers');
    else if (k === 'KeyQ') shiftLine(1);
    else if (k === 'KeyE') shiftLine(-1);
  }
  if (k === 'Space') {
    input.jumpPressed = true;
    if (state === 'playing') e.preventDefault();
  }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(k) && state === 'playing') {
    e.preventDefault();
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.code;
  if (k === 'KeyW' || k === 'ArrowUp') input.forward = false;
  if (k === 'KeyS' || k === 'ArrowDown') input.back = false;
  if (k === 'KeyA' || k === 'ArrowLeft') input.left = false;
  if (k === 'KeyD' || k === 'ArrowRight') input.right = false;
  if (k === 'KeyK') input.blockKey = false;
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

// Mouse and pen: left click (or tap) strikes the foe or horse under the pointer; right click raises the shield.
// A finger drag on the canvas turns the camera; a quick finger tap without a drag strikes.
canvas.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'touch') {
    if (state !== 'playing' || lookId !== null) return;
    lookId = e.pointerId;
    lookX = e.clientX;
    lookY = e.clientY;
    lookMoved = 0;
    lookStartT = performance.now();
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Pointer capture is a nice-to-have.
    }
    e.preventDefault();
    return;
  }
  if (state !== 'playing') return;
  if (e.button === 0) playerTapAttack(e.clientX, e.clientY);
  else if (e.button === 2) input.blockMouse = true;
  e.preventDefault();
});

canvas.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'touch' || e.pointerId !== lookId) return;
  if (state !== 'playing') return;
  const sdx = e.clientX - lookX;
  const sdy = e.clientY - lookY;
  lookMoved += Math.abs(sdx) + Math.abs(sdy);
  let dx = sdx;
  let dy = sdy;
  lookX = e.clientX;
  lookY = e.clientY;
  if (viewForced) {
    const t = dx;
    dx = dy;
    dy = -t;
  }
  camYawOffset = clamp(camYawOffset - dx * 0.0052, -1.25, 1.25);
  camPitch = clamp(camPitch + dy * 0.0034, -0.22, 0.45);
});

for (const ev of ['pointerup', 'pointercancel']) {
  canvas.addEventListener(ev, (e) => {
    if (e.pointerId !== lookId) return;
    lookId = null;
    if (ev === 'pointerup' && e.pointerType === 'touch' && lookMoved < 12 && performance.now() - lookStartT < 450) {
      playerTapAttack(e.clientX, e.clientY);
    }
  });
}
window.addEventListener('pointerup', (e) => {
  if (e.pointerType && e.pointerType !== 'mouse') return;
  if (e.button === 2) input.blockMouse = false;
});

window.addEventListener('pointermove', (e) => {
  if (state !== 'playing') return;
  if (e.pointerType && e.pointerType !== 'mouse') return;
  let mx = e.movementX || 0;
  let my = e.movementY || 0;
  if (viewForced) {
    const t = mx;
    mx = my;
    my = -t;
  }
  camYawOffset -= mx * 0.0024;
  camPitch += my * 0.0016;
  camYawOffset = clamp(camYawOffset, -1.25, 1.25);
  camPitch = clamp(camPitch, -0.22, 0.45);
});

window.addEventListener('blur', () => {
  clearInput();
  if (state === 'playing') pauseGame();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing') pauseGame();
});

// ------------------------------------------------------------ View and sideways mode
// On a touch screen held upright, the game can turn itself 90 degrees so the player
// can hold the phone sideways. This works even when the phone or the app panel
// will not rotate the screen.
let viewW = 0;
let viewH = 0;
let viewForced = false;

const insetProbe = document.createElement('div');
insetProbe.style.cssText =
  'position:fixed;top:0;left:0;visibility:hidden;pointer-events:none;' +
  'padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);';
document.body.appendChild(insetProbe);

function updateTurnButton() {
  const btn = $('turn-btn');
  const realPortrait = window.innerHeight > window.innerWidth;
  btn.classList.toggle('hidden', !touchMode || !realPortrait);
  btn.textContent = forceLandscape ? 'Turn upright' : 'Turn sideways';
}

// The view can change without a resize event on some phones, so the frame loop
// also checks the window size.
function handleResize() {
  const rw = window.innerWidth;
  const rh = window.innerHeight;
  const forced = forceLandscape && rh > rw;
  const w = forced ? rh : rw;
  const h = forced ? rw : rh;
  if (w === viewW && h === viewH && forced === viewForced) return;
  viewW = w;
  viewH = h;
  viewForced = forced;
  const root = document.documentElement;
  root.style.setProperty('--lw', `${w}px`);
  root.style.setProperty('--lh', `${h}px`);
  root.style.setProperty('--rw', `${rw}px`);
  const cs = getComputedStyle(insetProbe);
  const it = parseFloat(cs.paddingTop) || 0;
  const ir = parseFloat(cs.paddingRight) || 0;
  const ib = parseFloat(cs.paddingBottom) || 0;
  const il = parseFloat(cs.paddingLeft) || 0;
  root.style.setProperty('--sat', `${forced ? ir : it}px`);
  root.style.setProperty('--sar', `${forced ? ib : ir}px`);
  root.style.setProperty('--sab', `${forced ? il : ib}px`);
  root.style.setProperty('--sal', `${forced ? it : il}px`);
  document.body.classList.toggle('force-landscape', forced);
  document.body.classList.toggle('landscape', w > h && h <= 500);
  document.body.classList.toggle('short', h <= 380);
  document.body.classList.toggle('compact', h <= 480);
  document.body.classList.toggle('mid', w <= 900);
  document.body.classList.toggle('narrow', w <= 560);
  document.body.classList.toggle('tiny', w <= 380);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  if (campaign) campaign.resize(w, h);
  updateTurnButton();
}

window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', handleResize);
if (window.visualViewport) window.visualViewport.addEventListener('resize', handleResize);
if (screen.orientation && screen.orientation.addEventListener) {
  screen.orientation.addEventListener('change', handleResize);
}

$('start-btn').addEventListener('click', startBattle);
// Starting or restarting a campaign: pick a starting weapon first.
const weaponPick = $('weapon-pick');
function openWeaponPick() {
  if (weaponPick) weaponPick.classList.remove('hidden');
  sfx.click();
}
function closeWeaponPick() {
  if (weaponPick) weaponPick.classList.add('hidden');
}
function startNewCampaign(weaponId) {
  closeWeaponPick();
  if (campaign) campaign.reset(weaponId);
  enterCampaign();
}
$('campaign-btn').addEventListener('click', () => {
  // A saved campaign carries on with the weapon it was saved with; a new one asks first.
  if (campaign && campaign.hasSave()) enterCampaign();
  else openWeaponPick();
});
$('new-campaign-btn').addEventListener('click', openWeaponPick);
if (weaponPick) {
  for (const btn of weaponPick.querySelectorAll('button[data-weapon]')) {
    btn.addEventListener('click', () => {
      sfx.unlock();
      sfx.click();
      startNewCampaign(btn.dataset.weapon);
    });
  }
  const backBtn = $('weapon-back-btn');
  if (backBtn) backBtn.addEventListener('click', () => { sfx.click(); closeWeaponPick(); });
}
$('resume-btn').addEventListener('click', resumeGame);
$('again-btn').addEventListener('click', () => {
  if (battleMode === 'campaign') returnToCampaignAfterBattle();
  else startBattle();
});
$('turn-btn').addEventListener('click', () => {
  forceLandscape = !forceLandscape;
  handleResize();
  updateTurnButton();
  resumeGame();
});

// Small debug/test handle. Read state, or fast-forward the simulation.
window.__ironfield = {
  get state() {
    return state;
  },
  get player() {
    return player;
  },
  get units() {
    return units;
  },
  get kills() {
    return kills;
  },
  get info() {
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
  },
  advance(seconds) {
    let left = seconds;
    while (left > 0 && state === 'playing') {
      updatePlaying(0.05);
      left -= 0.05;
    }
    return state;
  },
  setTouch(on) {
    setTouchMode(on);
  },
  get touchState() {
    return { ...touch };
  },
  get look() {
    return { camYawOffset, camPitch };
  },
  get camera() {
    return { x: +camera.position.x.toFixed(2), y: +camera.position.y.toFixed(2), z: +camera.position.z.toFixed(2), fov: +camera.fov.toFixed(1) };
  },
  get captain() {
    if (!redCaptain) return null;
    return { name: capName, alive: redCaptain.alive, fleeing: redCaptain.fleeing, routed: redCaptain.routed, hp: redCaptain.hp, maxHp: redCaptain.maxHp, x: redCaptain.pos.x, y: redCaptain.pos.y, z: redCaptain.pos.z };
  },
  get wallArchers() {
    const count = (team) => units.filter((u) => u.alive && u.onWall && u.team === team).length;
    return { blue: count('blue'), red: count('red') };
  },
  get reserves() {
    return { blue: { ...blueReserve }, red: { ...redReserve } };
  },
  get fieldCount() {
    return { blue: fieldAlive('blue'), red: fieldAlive('red') };
  },
  get playerLoadout() {
    if (!player) return null;
    return { damage: player.stats.damage, hp: player.stats.hp, reach: player.stats.reach, attackDur: player.stats.attackDur, maxSpeed: player.stats.maxSpeed, knock: playerKnock };
  },
  get broken() {
    return redBroken;
  },
  get escaped() {
    return units.filter((u) => u.routed).length;
  },
  get brokenCount() {
    return redRouted;
  },
  get morale() {
    return {
      blue: Math.round(teamMorale('blue')), red: Math.round(teamMorale('red')),
      breakAt: MORALE_RULES.breakAt, blueBroken, redBroken, blueRouted, redRouted,
      fireAtWill: orders.archers.fire !== false,
    };
  },
  get fleeing() {
    return units.filter((u) => u.alive && u.fleeing).length;
  },
  slayCaptain(byPlayer = true) {
    if (redCaptain && redCaptain.alive && state === 'playing') {
      redCaptain.takeDamage(9999, byPlayer ? player : null, ctx, { byPlayer: !!byPlayer });
    }
  },
  // Test helper: knocks out up to `n` soldiers of one team.
  slayTeam(team, n = 1) {
    if (state !== 'playing') return 0;
    const list = units.filter((u) => u.alive && u.team === team && !u.isPlayer && !u.isCaptain).slice(0, Math.max(0, n));
    let killed = 0;
    for (const u of list) {
      u.takeDamage(9999, null, ctx, {});
      killed += 1;
    }
    return killed;
  },
  forceWinBattle() {
    if (state === 'playing') endBattle('victory');
  },
  forceLoseBattle() {
    if (state === 'playing') endBattle('defeat');
  },
  // Knocks the hero out the way a real blow would, to test the downed flow.
  collapsePlayer() {
    if (player && player.alive && state === 'playing') player.takeDamage(9999, null, ctx, {});
  },
  // Knocks out your allies except the last `keep`, to test what happens when few men are left.
  slayAllies(keep = 0) {
    if (state !== 'playing') return 0;
    const allies = units.filter((u) => u.alive && u.team === 'blue' && !u.isPlayer);
    let killed = 0;
    for (const u of allies.slice(0, Math.max(0, allies.length - keep))) {
      u.takeDamage(9999, null, ctx, {});
      killed += 1;
    }
    return killed;
  },
  get downed() {
    return { down: playerDown, alliesAtFall, timer: downTimer };
  },
  get battleMode() {
    return { mode: battleMode, fight: campaignFight, foe: foeName, result: endResult, pending: endPending, timer: endTimer };
  },
  get battleConditions() {
    return { ...battleConditions, label: conditionsLabel(battleConditions) };
  },
  get siege() {
    if (!siegeInfo || !castle) return null;
    return {
      side: siegeInfo.side,
      placeName: siegeInfo.placeName,
      gateHp: Math.round(siegeInfo.gateHp),
      gateMax: siegeInfo.gateMax,
      gateOpen: castle.gateOpen,
      method: siegeInfo.method,
      breached: !!castle.breached,
      rampOpen: !!castle.rampOpen,
      rampDocked: !!siegeInfo.rampDocked,
      hasRamp: !!rampObj,
      hasRam: !!ramObj,
      ramSwing: +ramSwing.toFixed(2),
      rampHp: Math.round(siegeInfo.rampHp),
      rampZ: +siegeInfo.rampZ.toFixed(2),
      rampProgress: Math.round(((RAMP_START_Z - siegeInfo.rampZ) / (RAMP_START_Z - RAMP_END_Z)) * 100),
      terrain: terrain ? terrain.type : null,
      baseY: terrain ? terrain.baseY : 0,
    };
  },
  get ramp() {
    return rampObj ? { x: rampObj.position.x, y: rampObj.position.y, z: rampObj.position.z } : null;
  },
  get ram() {
    return ramObj ? { x: ramObj.position.x, y: ramObj.position.y, z: ramObj.position.z, swing: +ramSwing.toFixed(2) } : null;
  },
  get pit() {
    const isTourney = battleMode === 'campaign' && !!campaignFight && campaignFight.type === 'tournament';
    return { active: !!pitGroup, radius: PIT_RADIUS, tournament: isTourney, round: isTourney ? campaignFight.round : 0 };
  },
  get battleUnits() {
    return units.filter((u) => u.alive).map((u) => ({
      team: u.team, kind: u.kind, isPlayer: u.isPlayer, isCaptain: u.isCaptain, isMounted: u.isMounted,
      riderOnHorse: !!(u.isMounted && u.model && u.model.seatRoot && u.model.seatRoot.visible), x: +u.pos.x.toFixed(2), y: +u.pos.y.toFixed(2), z: +u.pos.z.toFixed(2),
    }));
  },
  get blood() {
    return { particles: particles.filter((p) => p.active).length, pools: bloodPoolCount, blobs: bloodPools.filter((d) => d.visible).length };
  },
  // Test helper: smash the gate at once.
  breakGate() {
    if (state === 'playing') breakGate();
  },
  get campaign() {
    return campaign ? campaign.getState() : null;
  },
  audioState() {
    return {
      ctx: sfx.ctx ? sfx.ctx.state : null,
      muted: sfx.muted,
      musicOn: sfx.musicOn,
      musicBar: sfx.musicBar,
      musicBus: !!sfx.musicBus,
    };
  },
  enterCampaign() {
    enterCampaign();
  },
  exitCampaign() {
    exitCampaign();
  },
  campaignGoto(id) {
    if (state === 'campaign' && campaign) campaign.travelTo(id);
  },
  campaignGoToPoint(x, z) {
    if (state === 'campaign' && campaign) campaign.travelToPoint(x, z);
  },
  campaignAdvance(seconds) {
    let left = seconds;
    while (left > 0 && state === 'campaign' && campaign) {
      globalTime += 0.05;
      campaign.update(0.05, globalTime);
      left -= 0.05;
    }
    return campaign ? campaign.getState() : null;
  },
  campaignCloseTown() {
    return campaign ? campaign.closeTown() : false;
  },
  campaignReset(weaponId) {
    if (campaign) campaign.reset(weaponId);
  },
  campaignChase(id) {
    return campaign ? campaign.chaseParty(id) : false;
  },
  campaignHasSave() {
    return campaign ? campaign.hasSave() : false;
  },
  campaignSave() {
    if (campaign) campaign.save();
  },
  campaignDelayEnemies(days) {
    if (campaign) campaign.delayEnemies(days);
  },
  campaignStation(kind, rank) {
    return campaign ? campaign.station(kind, rank) : false;
  },
  campaignWithdraw(kind, rank) {
    return campaign ? campaign.withdraw(kind, rank) : false;
  },
  campaignAccept(id) {
    return campaign ? campaign.acceptContract(id) : false;
  },
  campaignDeliver(id) {
    return campaign ? campaign.deliverContract(id) : false;
  },
  campaignOpenDiplomacy() {
    return campaign ? campaign.openDiplomacy() : false;
  },
  campaignCloseDiplomacy() {
    return campaign ? campaign.closeDiplomacy() : false;
  },
  campaignPause() {
    return campaign ? campaign.openPause() : false;
  },
  campaignResume() {
    return campaign ? campaign.closePause() : false;
  },
  campaignTogglePause() {
    return campaign ? campaign.togglePause() : false;
  },
  campaignSetSpeed(v) {
    return campaign ? campaign.setSpeed(v) : 1;
  },
  campaignGetSpeed() {
    return campaign ? campaign.getSpeed() : 1;
  },
  campaignOrderAttack(allyId, partyId) {
    return campaign ? campaign.orderAlly(allyId, null, partyId) : false;
  },
  campaignGift(faction) {
    return campaign ? campaign.gift(faction) : false;
  },
  campaignOfferPeace(faction) {
    return campaign ? campaign.offerPeace(faction) : false;
  },
  campaignOfferAlliance(faction) {
    return campaign ? campaign.offerAlliance(faction) : false;
  },
  campaignDeclareWar(faction) {
    return campaign ? campaign.declareWar(faction) : false;
  },
  campaignSetDiplomacy(faction, patch) {
    return campaign ? campaign.setDiplomacy(faction, patch) : null;
  },
  campaignSetRivalDiplomacy(a, b, patch) {
    return campaign ? campaign.setRivalDiplomacy(a, b, patch) : null;
  },
  campaignStepRivalDiplomacy() {
    return campaign ? campaign.stepRivalDiplomacy() : null;
  },
  campaignFleets() {
    return campaign ? campaign.fleets() : null;
  },
  campaignStepFleets() {
    return campaign ? campaign.stepFleets() : null;
  },
  campaignAdvanceDays(days) {
    return campaign ? campaign.advanceDays(days) : null;
  },
  campaignCourtGift(faction) {
    return campaign ? campaign.courtGift(faction) : false;
  },
  campaignPropose(faction) {
    return campaign ? campaign.proposeMarriage(faction) : false;
  },
  campaignOpenCourier() {
    return campaign ? campaign.openCourier() : false;
  },
  campaignOpenRealm() {
    return campaign ? campaign.openRealm() : false;
  },
  campaignCloseRealm() {
    return campaign ? campaign.closeRealm() : false;
  },
  campaignAwardLand(placeId, lordId) {
    return campaign ? campaign.awardLand(placeId, lordId) : false;
  },
  campaignCloseCourier() {
    return campaign ? campaign.closeCourier() : false;
  },
  campaignSendLetter(to, topic) {
    return campaign ? campaign.sendLetter(to, topic) : false;
  },
  campaignAnswerLetter(id, action) {
    return campaign ? campaign.answerLetter(id, action) : false;
  },
  campaignSetCourt(faction, patch) {
    return campaign ? campaign.setCourt(faction, patch) : null;
  },
  campaignSpendSkill(id) {
    return campaign ? campaign.spendSkill(id) : false;
  },
  campaignTalk(action) {
    return campaign ? campaign.talk(action) : false;
  },
  campaignCloseTalk() {
    return campaign ? campaign.closeTalk() : false;
  },
  campaignOpenTalk(charId, ctx = 'court') {
    return campaign ? campaign.openTalk(charId, ctx) : false;
  },
  campaignMeetParty(id) {
    return campaign ? campaign.openMeetParty(id) : false;
  },
  campaignStartGrand() {
    return campaign ? campaign.startGrandTournament() : false;
  },
  campaignStartCoronation() {
    return campaign ? campaign.startCoronation() : false;
  },
  campaignConquerAll() {
    return campaign ? campaign.conquerAll() : null;
  },
  campaignSetFinale(patch) {
    return campaign ? campaign.setFinale(patch) : null;
  },
  get campaignFinale() {
    return campaign ? campaign.finale() : null;
  },
  campaignSetWeather(kind) {
    return campaign ? campaign.setWeather(kind) : null;
  },
  campaignSetTimeOfDay(t) {
    return campaign ? campaign.setTimeOfDay(t) : null;
  },
  campaignEndFeast() {
    return campaign ? campaign.endFeast() : false;
  },
  campaignBuyFood(kind) {
    return campaign ? campaign.buyFood(kind) : false;
  },
  campaignBuyGood(item) {
    return campaign ? campaign.buyGood(item) : false;
  },
  campaignBuildProject(project) {
    return campaign ? campaign.buildProject(project) : false;
  },
  campaignSetProject(placeId, id, level = 1) {
    return campaign ? campaign.setProject(placeId, id, level) : null;
  },
  campaignGrantBoat() {
    return campaign ? campaign.grantBoat() : false;
  },
  get campaignBoat() {
    return campaign ? campaign.boatState() : null;
  },
  campaignEnterRivalTournament() {
    return campaign ? campaign.enterRivalTournament() : false;
  },
  campaignSetRivalEvent(faction, patch) {
    return campaign ? campaign.setRivalEvent(faction, patch) : null;
  },
  campaignOpenCaravan(id) {
    return campaign ? campaign.openCaravan(id) : false;
  },
  campaignCaravanAction(action, good) {
    return campaign ? campaign.caravanAction(action, good) : false;
  },
  campaignWarpCaravan(id, x, z) {
    return campaign ? campaign.warpCaravan(id, x, z) : false;
  },
  campaignSetCaravan(id, patch) {
    return campaign ? campaign.setCaravan(id, patch) : null;
  },
  campaignSetFood(kind, qty, age = 0) {
    return campaign ? campaign.setFood(kind, qty, age) : null;
  },
  campaignAddXp(n) {
    return campaign ? campaign.addXp(n) : null;
  },
  campaignGrantVillage(placeId, lordId) {
    return campaign ? campaign.grantVillage(placeId, lordId) : false;
  },
  campaignRevokeVillage(placeId) {
    return campaign ? campaign.revokeVillage(placeId) : false;
  },
  campaignGrantFief(placeId, lordId) {
    return campaign ? campaign.grantVillage(placeId, lordId) : false;
  },
  campaignHireCompanion(id) {
    return campaign ? campaign.hireCompanion(id) : false;
  },
  campaignTalkCompanion(id) {
    return campaign ? campaign.talkCompanion(id) : false;
  },
  campaignSetCompanion(id, patch) {
    return campaign ? campaign.setCompanion(id, patch) : null;
  },
  campaignLordGift(id) {
    return campaign ? campaign.lordGift(id) : false;
  },
  campaignSetLoyalty(id, value) {
    return campaign ? campaign.setLoyalty(id, value) : null;
  },
  campaignSetSlayChance(v) {
    return campaign ? campaign.setSlayChance(v) : null;
  },
  campaignTurnLord(id) {
    return campaign ? campaign.turnLord(id) : false;
  },
  campaignExecuteLord(id) {
    return campaign ? campaign.executeLord(id) : false;
  },
  campaignSmallEvent(kind = null) {
    return campaign ? campaign.smallEvent(kind) : null;
  },
  campaignTrain(kind) {
    return campaign ? campaign.train(kind) : false;
  },
  campaignPromote(kind, rank) {
    return campaign ? campaign.promote(kind, rank) : false;
  },
  campaignKingRaid(faction, villageId) {
    return campaign ? campaign.kingRaid(faction, villageId) : false;
  },
  campaignStartSiege(method) {
    return campaign ? campaign.startSiege(method) : false;
  },
  campaignCancelSiege() {
    return campaign ? campaign.cancelSiege() : false;
  },
  campaignReadySiege() {
    return campaign ? campaign.readySiege() : false;
  },
  campaignStartTournament() {
    return campaign ? campaign.startTournament() : false;
  },
  campaignTournamentFight() {
    return campaign ? campaign.tournamentFight() : false;
  },
  campaignOpenTown(id) {
    return campaign ? campaign.openTown(id) : false;
  },
  campaignAddGold(n) {
    return campaign ? campaign.addGold(n) : 0;
  },
  campaignWarp(x, z) {
    return campaign ? campaign.warpParty(x, z) : null;
  },
  campaignMoveEnemy(id, x, z) {
    return campaign ? campaign.moveWarband(id, x, z) : false;
  },
  campaignSetEnemy(id, patch) {
    return campaign ? campaign.setEnemy(id, patch) : null;
  },
  campaignForceSiege(partyId, placeId) {
    return campaign ? campaign.forceSiege(partyId, placeId) : false;
  },
  campaignForceRaid(partyId, placeId) {
    return campaign ? campaign.forceRaid(partyId, placeId) : false;
  },
  campaignSetTroops(t) {
    return campaign ? campaign.setTroops(t) : null;
  },
  campaignGive(id, qty) {
    return campaign ? campaign.giveItem(id, qty) : 0;
  },
  campaignHost(id) {
    return campaign ? campaign.hostTroopsOf(id) : null;
  },
  get campaignSetup() {
    return campaign && campaignFight ? campaign.getBattleSetup(campaignFight) : null;
  },
  get orders() {
    const out = {};
    for (const s of SQUADS) {
      out[s] = { mode: orders[s].mode, anchor: { x: orders[s].anchor.x, z: orders[s].anchor.z }, yaw: orders[s].yaw };
    }
    return out;
  },
  get squad() {
    return selectedSquad;
  },
  issueCommand(cmd, squad = selectedSquad) {
    issueCommand(cmd, squad);
  },
  shiftLine(dir, squad = selectedSquad) {
    return shiftLine(dir, squad);
  },
  selectSquad(squad) {
    selectSquad(squad);
  },
  // Player and horse state, for tests.
  get horse() {
    if (!player) return null;
    return {
      mounted: player.isMounted,
      horseHp: player.horseHp,
      horseMaxHp: player.horseMaxHp,
      hp: player.hp,
      maxHp: player.maxHp,
      speed: player.speed,
      maxSpeed: player.stats.maxSpeed,
      reach: player.stats.reach,
      bow: player.isBow,
      weaponLook: player.weaponLook,
      rangedDamage: player.stats.rangedDamage || 0,
      range: player.stats.range || 0,
      x: player.pos.x,
      z: player.pos.z,
      yaw: player.yaw,
      attackT: player.attackT,
      attackCooldown: player.attackCooldown,
      pending: player.pendingStrike ? { part: player.pendingStrike.part, gate: player.pendingStrike.target === 'gate', hasTarget: !!player.pendingStrike.target } : null,
    };
  },
  get mountedUnits() {
    return units.filter((u) => u.alive && u.isMounted).map((u) => ({
      team: u.team, isPlayer: u.isPlayer, isCaptain: u.isCaptain, kind: u.kind, originKind: u.originKind,
      horseHp: u.horseHp, horseMaxHp: u.horseMaxHp, hp: u.hp, x: u.pos.x, z: u.pos.z, yaw: u.yaw, speed: u.speed,
      riderOnHorse: !!(u.model && u.model.seatRoot && u.model.seatRoot.visible),
    }));
  },
  // Screen position (client pixels) of a world point, for tap tests.
  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  },
  tapAttack(x, y) {
    return playerTapAttack(x, y);
  },
  autoAttack() {
    return playerAutoAttack();
  },
  // Test helper: throws a rider of the chosen team off his horse, or kills the horse.
  knockOff(team, killed = false) {
    const u = team === 'blue' ? player : units.find((q) => q.alive && q.team === team && q.isMounted);
    if (!u) return false;
    if (killed) damageHorse(u, 9999, player, false);
    else dismountUnit(u, { killedHorse: false, killer: player, byPlayer: true });
    return true;
  },
  hitHorse(team, amount) {
    const u = team === 'blue' ? player : units.find((q) => q.alive && q.team === team && q.isMounted);
    if (!u) return null;
    damageHorse(u, amount, player, false);
    return { hp: u.horseHp, maxHp: u.horseMaxHp, mounted: u.isMounted };
  },
  get arrows() {
    return arrows.filter((a) => a.active).length;
  },
  get orientation() {
    return { portrait: window.innerHeight > window.innerWidth, touch: touchMode };
  },
  get view() {
    return { w: viewW, h: viewH, forced: viewForced, forceLandscape };
  },
  setForceLandscape(on) {
    forceLandscape = Boolean(on);
    handleResize();
  },
};

// ------------------------------------------------------------ Boot
initParticles();
initArrows();
newBattle(false);
campaign = createCampaign({ onExit: exitCampaign, onBattle: startCampaignBattle, canvas, audio: sfx, onNewCampaign: openWeaponPick });
requestAnimationFrame(frame);

// Low-poly procedural models. Static parts of each rigid body are merged per material,
// so every unit costs only a small number of draw calls.
//
// Each kingdom has its own look (armour, cloth, helmets, shields, horses), and each of the
// four ranks in a troop branch adds gear: rank 2 gets pauldrons and a breastplate, rank 3
// gets polished plate and a bigger crest, rank 4 gets gilded plate, a cloak and a tall plume.
// Named characters (kings, ladies, lords, captains) use their own models from charModels.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const nonIndexed = (g) => (g.index ? g.toNonIndexed() : g);
const G = {
  box: nonIndexed(new THREE.BoxGeometry(1, 1, 1)),
  ico: nonIndexed(new THREE.IcosahedronGeometry(1, 1)),
  cone: nonIndexed(new THREE.ConeGeometry(1, 1, 6)),
  cyl: nonIndexed(new THREE.CylinderGeometry(1, 1, 1, 14)),
};

const shadowGeo = new THREE.CircleGeometry(1, 20);

const matCache = new Map();
const L = (color) => {
  let m = matCache.get(color);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color });
    matCache.set(color, m);
  }
  return m;
};

export const MAT = {
  steel: L(0xc4ced8),
  steelDark: L(0x69727e),
  skin: L(0xc08d63),
  dark: L(0x3a2e26),
  leather: L(0x5b3e2a),
  hoof: L(0x2a2220),
  mane: L(0x2c211a),
  gold: L(0xd7b25c),
  // The Grey's battle colors: steel gray (team id stays 'blue').
  blue: L(0x8a9199),
  blueDark: L(0x4e545c),
  blueCrest: L(0xc6ccd2),
  red: L(0xb8452f),
  redDark: L(0x77261c),
  redCrest: L(0xffb59e),
  playerCrest: L(0xf0c75e),
  shadow: new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.27, depthWrite: false }),
};

export const HORSE_PALETTES = [
  { coat: L(0x6b3c22), legs: L(0x2c1d15) }, // dark bay (player)
  { coat: L(0x4a4541), legs: L(0x232120) }, // black
  { coat: L(0x8d5c34), legs: L(0x46301f) }, // chestnut
  { coat: L(0x604233), legs: L(0x2f211b) }, // brown
  { coat: L(0xa07d55), legs: L(0x5b4530) }, // dun
];

// ------------------------------------------------------------ Kingdom looks
export const FACTION_IDS = ['grey', 'atland', 'azarath', 'sahra', 'sylvanor', 'normark'];

const STYLE_DEFS = {
  // Kingdom of the Grey: grey steel, dark red cloth and plumes, kite shields, dark horses.
  grey: {
    skins: [0xc4936b, 0xb07a54, 0xd3a887, 0x8f6243],
    metal: 0x9aa4af, metalDark: 0x5b636d, trim: 0xc6d0da, gold: 0xc9a44a,
    cloth: 0x8f2424, clothDark: 0x351c1e, cloth2: 0x5e1a1a, pants: 0x2c2a2d, leather: 0x4a3527,
    shield: 0x515862, shieldTrim: 0xa62626, emblem: 0xe2e6ea, crest: 0xb32626, crest2: 0xe9edf0,
    legArmor: 0x6b737d, horn: 0xd9d2c4, mane: 0x241c18, cloak: 0x8f2424, barding: 0x8f2424,
  },
  // Atland Kingdom: white and sea-blue tunics, bronze trim, round shields, crested helms.
  atland: {
    skins: [0xd0a07c, 0xbb8a65, 0xe0b592, 0xa57650],
    metal: 0xc2ccd3, metalDark: 0x5f6f7c, trim: 0xc9a25c, gold: 0xd7b25c,
    cloth: 0xe8eef2, clothDark: 0x1e4a79, cloth2: 0x3278b4, pants: 0x27384a, leather: 0x6a4a2c,
    shield: 0x2f6fa8, shieldTrim: 0xf0f4f6, emblem: 0xd7ecf8, crest: 0x2f7fbf, crest2: 0xf3f7fa,
    legArmor: 0xa9b6c0, horn: 0xe6e2d8, mane: 0xe6e2d8, cloak: 0x3278b4, barding: 0x3278b4,
  },
  // Kingdom of Azarath: black iron, orange-red cloth, horned helms, heavy dark horses.
  azarath: {
    skins: [0xb98763, 0xa67450, 0xc99a76, 0x8a5f40],
    metal: 0x3b3532, metalDark: 0x1f1b1a, trim: 0x8a6a55, gold: 0xd08a32,
    cloth: 0x9b3a1b, clothDark: 0x351614, cloth2: 0xd06a1f, pants: 0x231c1a, leather: 0x3a261b,
    shield: 0x2c2523, shieldTrim: 0xd06a1f, emblem: 0xff8a2a, crest: 0xe25a1e, crest2: 0xffb347,
    legArmor: 0x4a413c, horn: 0xd9c9a8, mane: 0x181514, cloak: 0x351614, barding: 0x9b3a1b,
  },
  // Sultanate of Sahra: sand robes, purple and gold, turbans and pointed helms, desert horses.
  sahra: {
    skins: [0xb58254, 0xa06f45, 0xc9986c, 0x8b5c39],
    metal: 0xc9b282, metalDark: 0x6a5332, trim: 0xe3c25a, gold: 0xe6c15c,
    cloth: 0xe8d7b0, clothDark: 0x4e2f73, cloth2: 0x8a5bb0, pants: 0x6b543b, leather: 0x7a5a35,
    shield: 0x5c3a86, shieldTrim: 0xe6c15c, emblem: 0xf2c14e, crest: 0x7a4ba8, crest2: 0xf2c14e,
    legArmor: 0xb6a079, horn: 0xe8d7b0, mane: 0x3a2a1c, cloak: 0x4e2f73, barding: 0x4e2f73,
  },
  // Kingdom of Sylvanor: forest greens, brown leather and gold leaf trim.
  sylvanor: {
    skins: [0xc4936b, 0xb07a54, 0xd3a887, 0x8f6243],
    metal: 0x8c9a86, metalDark: 0x46523f, trim: 0xb9c29a, gold: 0xd4b04a,
    cloth: 0x3f7d4a, clothDark: 0x1e3a26, cloth2: 0x86a85a, pants: 0x33402e, leather: 0x5a4028,
    shield: 0x3f6b45, shieldTrim: 0xd4b04a, emblem: 0xe0c76a, crest: 0x4f8f57, crest2: 0xe0c76a,
    legArmor: 0x7f8a72, horn: 0xd9d2c4, mane: 0x4a3524, cloak: 0x2f5c3a, barding: 0x3f7d4a,
  },
  // Kingdom of Normark: snow whites, cold steel and deep ice blue.
  normark: {
    skins: [0xd0a07c, 0xbb8a65, 0xe0b592, 0xa57650],
    metal: 0xb9c6cf, metalDark: 0x54626c, trim: 0xe6edf2, gold: 0xc9b282,
    cloth: 0xdfe8ee, clothDark: 0x1f3a4d, cloth2: 0x5b8eab, pants: 0x2d3b45, leather: 0x5c4a3a,
    shield: 0x3d6f8c, shieldTrim: 0xeef3f6, emblem: 0xf2f7fa, crest: 0x9fc3d6, crest2: 0xf2f7fa,
    legArmor: 0x8d9aa4, horn: 0xe6e2d8, mane: 0x4a4038, cloak: 0x2c546c, barding: 0x3d6f8c,
  },
  // Outlaws: rough leather, patched brown cloth and dull steel. No kingdom colors.
  outlaw: {
    skins: [0xc4936b, 0xb07a54, 0xd3a887, 0x8f6243],
    metal: 0x8b8f94, metalDark: 0x4a4744, trim: 0xb5aa96, gold: 0xb08d4a,
    cloth: 0x6d5b45, clothDark: 0x2e2620, cloth2: 0x8a7356, pants: 0x2b2622, leather: 0x4b3425,
    shield: 0x5a4a3a, shieldTrim: 0x9a8568, emblem: 0xcbb894, crest: 0x7a6248, crest2: 0xcbb894,
    legArmor: 0x66605a, horn: 0xcdc4b2, mane: 0x2a221c, cloak: 0x5b4a39, barding: 0x5b4a39,
  },
};

const styleCache = new Map();
export function styleFor(faction, variant = 0) {
  const f = STYLE_DEFS[faction] ? faction : 'grey';
  const v = ((variant % 4) + 4) % 4;
  const key = `${f}:${v}`;
  if (styleCache.has(key)) return styleCache.get(key);
  const d = STYLE_DEFS[f];
  const st = {
    faction: f,
    skin: L(d.skins[v]),
    metal: L(d.metal), metalDark: L(d.metalDark), trim: L(d.trim), gold: L(d.gold),
    cloth: L(d.cloth), clothDark: L(d.clothDark), cloth2: L(d.cloth2),
    pants: L(d.pants), leather: L(d.leather), shield: L(d.shield), shieldTrim: L(d.shieldTrim),
    emblem: L(d.emblem), crest: L(d.crest), crest2: L(d.crest2), legArmor: L(d.legArmor),
    horn: L(d.horn), mane: L(d.mane), cloak: L(d.cloak), barding: L(d.barding),
  };
  styleCache.set(key, st);
  return st;
}

const HORSE_DEFS = {
  grey: [
    { coat: 0x4d3a2f, legs: 0x221a16 },
    { coat: 0x5b4032, legs: 0x2a1d17 },
    { coat: 0x37312d, legs: 0x191615 },
  ],
  atland: [
    { coat: 0xd9d2c4, legs: 0x8d867b },
    { coat: 0xb0a493, legs: 0x6e6458 },
    { coat: 0x9a7a52, legs: 0x5b4530 },
  ],
  azarath: [
    { coat: 0x2e2825, legs: 0x141212 },
    { coat: 0x40312a, legs: 0x1b1512 },
    { coat: 0x3a2a24, legs: 0x181312 },
  ],
  sahra: [
    { coat: 0x8d5c34, legs: 0x46301f },
    { coat: 0xa07d55, legs: 0x5b4530 },
    { coat: 0x7d5e3f, legs: 0x443224 },
  ],
  sylvanor: [
    { coat: 0x6b4a2c, legs: 0x33231a },
    { coat: 0x7d5e3f, legs: 0x3a2a1c },
    { coat: 0x5a4028, legs: 0x2a1c14 },
  ],
  normark: [
    { coat: 0xa9b2b8, legs: 0x5b646a },
    { coat: 0x8d9aa4, legs: 0x4a545a },
    { coat: 0xc2cbd0, legs: 0x6b747a },
  ],
  outlaw: [
    { coat: 0x5a4636, legs: 0x2a1f18 },
    { coat: 0x6e5a45, legs: 0x33271f },
    { coat: 0x40382f, legs: 0x1e1a16 },
  ],
};
const horseCache = new Map();
export function horsePalette(faction, variant = 0) {
  const f = HORSE_DEFS[faction] ? faction : 'grey';
  const defs = HORSE_DEFS[f];
  const i = ((Math.floor(variant) % defs.length) + defs.length) % defs.length;
  const key = `${f}:${i}`;
  if (!horseCache.has(key)) horseCache.set(key, { coat: L(defs[i].coat), legs: L(defs[i].legs) });
  return horseCache.get(key);
}

function normFaction(faction, team) {
  if (STYLE_DEFS[faction]) return faction;
  return team === 'blue' ? 'grey' : 'atland';
}
const clampRank = (r) => Math.max(0, Math.min(3, Math.floor(Number(r) || 0)));

// A part spec: geometry, material, scale, position, rotation.
const S = (geo, mat, sx, sy, sz, x, y, z, rx = 0, ry = 0, rz = 0) => ({ geo, mat, sx, sy, sz, x, y, z, rx, ry, rz });

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function bake(parent, specs) {
  const buckets = new Map();
  for (const sp of specs) {
    const g = sp.geo.clone();
    _e.set(sp.rx, sp.ry, sp.rz);
    _q.setFromEuler(_e);
    _p.set(sp.x, sp.y, sp.z);
    _s.set(sp.sx, sp.sy, sp.sz);
    _m.compose(_p, _q, _s);
    g.applyMatrix4(_m);
    let arr = buckets.get(sp.mat);
    if (!arr) {
      arr = [];
      buckets.set(sp.mat, arr);
    }
    arr.push(g);
  }
  for (const [mat, arr] of buckets) {
    const merged = arr.length === 1 ? arr[0] : mergeGeometries(arr, false);
    if (!merged) continue;
    parent.add(new THREE.Mesh(merged, mat));
  }
  return parent;
}

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

function makeShadow(parent, sx, sz) {
  const m = new THREE.Mesh(shadowGeo, MAT.shadow);
  m.rotation.x = -Math.PI / 2;
  m.scale.set(sx, sz, 1);
  m.position.y = 0.05;
  m.renderOrder = 1;
  m.userData.shared = true;
  parent.add(m);
  return m;
}

function teamMats(team, isPlayer) {
  if (team === 'blue') {
    return { main: MAT.blue, dark: MAT.blueDark, crest: isPlayer ? MAT.playerCrest : MAT.blueCrest };
  }
  return { main: MAT.red, dark: MAT.redDark, crest: MAT.redCrest };
}

// ------------------------------------------------------------ Shared look parts
// Sleeve / arm material: mail for the Grey, bare arms for Atland and Azarath, robes for Sahra.
function sleeveMat(faction, rank, st) {
  if (faction === 'grey') return rank >= 1 ? st.metalDark : st.clothDark;
  if (faction === 'atland') return rank >= 2 ? st.cloth : st.skin;
  if (faction === 'azarath') return rank >= 2 ? st.leather : st.skin;
  if (faction === 'sylvanor') return rank >= 2 ? st.leather : st.cloth;
  if (faction === 'normark') return rank >= 2 ? st.metalDark : st.cloth;
  if (faction === 'outlaw') return rank >= 1 ? st.leather : st.cloth;
  return st.cloth;
}
function bracerMat(faction, rank, st) {
  if (rank >= 2) return st.trim;
  if (rank >= 1) return st.leather;
  return sleeveMat(faction, rank, st);
}

// Torso and chest gear for both foot soldiers and riders (in torso-local coordinates).
function torsoSpecs(faction, rank, st, opts = {}) {
  const player = !!opts.isPlayer;
  const spec = [];
  if (faction === 'grey') {
    spec.push(
      S(G.box, st.metalDark, 0.56, 0.6, 0.34, 0, 0.38, 0),
      S(G.box, st.cloth, 0.6, 0.3, 0.38, 0, 0.0, 0),
      S(G.box, st.clothDark, 0.61, 0.1, 0.39, 0, 0.1, 0),
      S(G.box, st.gold, 0.1, 0.1, 0.05, 0, 0.1, 0.2),
      S(G.box, st.cloth, 0.22, 0.5, 0.035, 0, 0.36, 0.175)
    );
  } else if (faction === 'atland') {
    spec.push(
      S(G.box, st.cloth, 0.56, 0.6, 0.34, 0, 0.38, 0),
      S(G.box, st.cloth2, 0.6, 0.3, 0.38, 0, 0.0, 0),
      S(G.box, st.clothDark, 0.61, 0.1, 0.39, 0, 0.1, 0),
      S(G.box, st.gold, 0.1, 0.1, 0.05, 0, 0.1, 0.2),
      S(G.box, st.cloth2, 0.58, 0.12, 0.36, 0, 0.55, 0)
    );
  } else if (faction === 'azarath') {
    spec.push(
      S(G.box, st.leather, 0.56, 0.6, 0.35, 0, 0.38, 0),
      S(G.box, st.clothDark, 0.6, 0.3, 0.39, 0, 0.0, 0),
      S(G.box, st.cloth2, 0.62, 0.12, 0.4, 0, 0.1, 0),
      S(G.box, st.metal, 0.14, 0.14, 0.05, 0, 0.1, 0.205),
      S(G.box, st.cloth, 0.2, 0.5, 0.035, 0, 0.36, 0.18),
      S(G.box, st.metalDark, 0.62, 0.1, 0.38, 0, 0.6, 0)
    );
  } else if (faction === 'sylvanor') {
    // Sylvanor: a green forest tunic with a leather jerkin and gold belt.
    spec.push(
      S(G.box, st.cloth, 0.56, 0.6, 0.34, 0, 0.38, 0),
      S(G.box, st.leather, 0.6, 0.3, 0.38, 0, 0.0, 0),
      S(G.box, st.gold, 0.61, 0.09, 0.39, 0, 0.1, 0),
      S(G.box, st.gold, 0.1, 0.1, 0.05, 0, 0.1, 0.2),
      S(G.box, st.cloth2, 0.18, 0.5, 0.035, -0.14, 0.38, 0.18, 0, 0, 0.35)
    );
  } else if (faction === 'normark') {
    // Normark: a pale wool tunic with a fur collar and iron rings.
    spec.push(
      S(G.box, st.cloth, 0.56, 0.6, 0.34, 0, 0.38, 0),
      S(G.box, st.metalDark, 0.6, 0.3, 0.38, 0, 0.0, 0),
      S(G.box, st.leather, 0.62, 0.12, 0.4, 0, 0.55, 0),
      S(G.box, st.gold, 0.1, 0.1, 0.05, 0, 0.1, 0.2),
      S(G.box, st.cloth2, 0.2, 0.5, 0.035, 0, 0.36, 0.18)
    );
  } else if (faction === 'outlaw') {
    // Outlaws: a leather jerkin over patched cloth, with a rough belt and shoulder strap.
    spec.push(
      S(G.box, st.leather, 0.56, 0.6, 0.35, 0, 0.38, 0),
      S(G.box, st.clothDark, 0.6, 0.3, 0.39, 0, 0.0, 0),
      S(G.box, st.cloth, 0.61, 0.1, 0.39, 0, 0.1, 0),
      S(G.box, st.metal, 0.1, 0.1, 0.05, 0, 0.1, 0.2),
      S(G.box, st.cloth2, 0.16, 0.56, 0.035, -0.14, 0.4, 0.18, 0, 0, 0.5)
    );
  } else {
    spec.push(
      S(G.box, st.cloth, 0.56, 0.62, 0.34, 0, 0.38, 0),
      S(G.box, st.cloth, 0.6, 0.34, 0.38, 0, -0.02, 0),
      S(G.box, st.clothDark, 0.61, 0.14, 0.39, 0, 0.12, 0),
      S(G.box, st.gold, 0.14, 0.14, 0.05, 0, 0.12, 0.2),
      S(G.box, st.cloth2, 0.15, 0.56, 0.045, -0.13, 0.4, 0.175, 0, 0, 0.45)
    );
  }

  // Rank 2: pauldrons, breastplate and a trim line.
  if (rank >= 1) {
    spec.push(
      S(G.box, st.metal, 0.24, 0.2, 0.42, -0.38, 0.62, 0),
      S(G.box, st.metal, 0.24, 0.2, 0.42, 0.38, 0.62, 0),
      S(G.box, st.metal, 0.36, 0.32, 0.055, 0, 0.43, 0.175),
      S(G.box, st.trim, 0.36, 0.07, 0.065, 0, 0.57, 0.175)
    );
  }
  // Rank 3: polished plate with trim, tassets and a gold belt line.
  if (rank >= 2) {
    spec.push(
      S(G.box, st.trim, 0.26, 0.09, 0.44, -0.38, 0.56, 0),
      S(G.box, st.trim, 0.26, 0.09, 0.44, 0.38, 0.56, 0),
      S(G.box, st.metal, 0.2, 0.34, 0.07, -0.33, 0.0, 0.08, 0, 0, 0.18),
      S(G.box, st.metal, 0.2, 0.34, 0.07, 0.33, 0.0, 0.08, 0, 0, -0.18),
      S(G.box, st.gold, 0.4, 0.07, 0.07, 0, 0.28, 0.175)
    );
  }
  // Rank 4: gilded plate, gorget, gold pauldron caps and a short mantle.
  if (rank >= 3) {
    spec.push(
      S(G.box, st.gold, 0.4, 0.13, 0.08, 0, 0.61, 0.185),
      S(G.box, st.gold, 0.27, 0.1, 0.45, -0.39, 0.67, 0),
      S(G.box, st.gold, 0.27, 0.1, 0.45, 0.39, 0.67, 0),
      S(G.box, st.gold, 0.36, 0.08, 0.07, 0, 0.36, 0.21),
      S(G.box, st.cloak, 0.52, 0.3, 0.06, 0, 0.55, -0.205, 0.12),
      S(G.box, st.gold, 0.54, 0.05, 0.065, 0, 0.7, -0.215, 0.12)
    );
  }
  // Rank 4 only: long cloak with gold hem.
  if (rank >= 3) {
    spec.push(
      S(G.box, st.cloak, 0.58, 0.86, 0.06, 0, 0.3, -0.24, 0.12),
      S(G.box, st.gold, 0.6, 0.08, 0.07, 0, 0.02, -0.31, 0.12)
    );
  }
  // Rank 3 (and rank 4) carry a longer mantle piece.
  if (rank === 2) {
    spec.push(
      S(G.box, st.cloak, 0.52, 0.26, 0.06, 0, 0.56, -0.205, 0.12),
      S(G.box, st.trim, 0.54, 0.05, 0.065, 0, 0.7, -0.215, 0.12)
    );
  }

  // Faction emblem on the chest, larger and gilded on the top ranks.
  const top = rank >= 3 || player;
  const es = 0.13 + rank * 0.02;
  if (faction === 'grey') {
    spec.push(S(G.box, top ? st.gold : st.crest, es, es, 0.05, 0, 0.43, 0.205, 0, 0, Math.PI / 4));
  } else if (faction === 'atland') {
    spec.push(
      S(G.ico, top ? st.gold : st.cloth2, es * 0.72, es * 0.72, 0.05, 0, 0.43, 0.205),
      S(G.box, top ? st.gold : st.cloth, es * 1.05, 0.045, 0.055, 0, 0.43, 0.205)
    );
  } else if (faction === 'azarath') {
    spec.push(S(G.box, top ? st.gold : st.emblem, es * 0.75, es * 1.15, 0.05, 0, 0.43, 0.205, 0, 0, Math.PI / 4));
  } else if (faction === 'sylvanor') {
    // A gold leaf over the heart.
    spec.push(
      S(G.box, top ? st.gold : st.emblem, es * 0.9, es * 0.9, 0.05, 0, 0.45, 0.205, 0, 0, Math.PI / 4),
      S(G.box, top ? st.gold : st.cloth2, es * 0.5, es * 0.5, 0.055, 0, 0.45, 0.21, 0, 0, Math.PI / 4)
    );
  } else if (faction === 'normark') {
    // A white snow star over the heart.
    spec.push(
      S(G.ico, top ? st.gold : st.emblem, es * 0.62, es * 0.62, 0.05, 0, 0.43, 0.205),
      S(G.box, top ? st.gold : st.emblem, 0.05, es * 1.3, 0.055, 0, 0.43, 0.205),
      S(G.box, top ? st.gold : st.emblem, es * 1.3, 0.05, 0.055, 0, 0.43, 0.205)
    );
  } else if (faction === 'outlaw') {
    // No kingdom crest: a plain leather patch over the heart.
    spec.push(S(G.box, st.clothDark, es * 1.2, es * 1.2, 0.05, 0, 0.43, 0.205, 0, 0, Math.PI / 4));
  } else {
    spec.push(
      S(G.ico, top ? st.gold : st.emblem, es * 0.62, es * 0.62, 0.05, 0, 0.43, 0.205),
      S(G.box, top ? st.gold : st.emblem, 0.045, es * 1.25, 0.055, 0, 0.43, 0.205),
      S(G.box, top ? st.gold : st.emblem, es * 1.25, 0.045, 0.055, 0, 0.43, 0.205)
    );
  }
  return spec;
}

// Head and helmet for each kingdom and rank. `outfit` is 'foot', 'archer' or 'rider'.
function headSpecs(faction, rank, st, outfit, opts = {}) {
  const player = !!opts.isPlayer;
  const crest = player ? MAT.playerCrest : st.crest;
  const crest2 = player ? st.gold : st.crest2;
  const specs = [
    S(G.box, st.skin, 0.12, 0.12, 0.12, 0, 0.74, 0.02),
    S(G.ico, st.skin, 0.19, 0.19, 0.19, 0, 0.86, 0.02),
  ];
  if (faction === 'grey') {
    if (rank === 0 && outfit === 'archer') {
      specs.push(
        S(G.box, st.cloth2, 0.43, 0.26, 0.45, 0, 0.97, 0.0),
        S(G.box, st.cloth2, 0.26, 0.16, 0.12, 0, 0.86, -0.25),
        S(G.box, st.cloth, 0.445, 0.07, 0.465, 0, 1.0, 0)
      );
    } else {
      specs.push(
        S(G.box, rank >= 3 ? st.trim : st.metal, 0.4 + rank * 0.018, 0.2 + rank * 0.03, 0.42 + rank * 0.018, 0, 0.99 + rank * 0.012, 0),
        S(G.box, MAT.steel, 0.06, 0.2, 0.07, 0, 0.86, 0.2)
      );
      if (rank >= 1) {
        specs.push(
          S(G.box, st.metal, 0.07, 0.22, 0.34, -0.2, 0.85, 0),
          S(G.box, st.metal, 0.07, 0.22, 0.34, 0.2, 0.85, 0),
          S(G.box, crest, 0.07, 0.11 + rank * 0.035, 0.4 + rank * 0.07, 0, 1.14 + rank * 0.045, -0.03)
        );
      }
      if (rank >= 2) specs.push(S(G.box, st.gold, 0.46, 0.07, 0.48, 0, 1.1, 0));
      if (rank >= 3) {
        specs.push(
          S(G.box, crest, 0.08, 0.26, 0.44, 0, 1.36, -0.1, 0.35),
          S(G.box, crest2, 0.075, 0.14, 0.32, 0, 1.28, 0.12, -0.35)
        );
      }
    }
  } else if (faction === 'atland') {
    if (rank === 0 && outfit === 'archer') {
      specs.push(
        S(G.box, st.cloth2, 0.43, 0.22, 0.44, 0, 0.99, 0),
        S(G.box, st.cloth, 0.3, 0.28, 0.16, 0, 0.83, -0.22),
        S(G.box, st.clothDark, 0.445, 0.07, 0.46, 0, 1.01, 0)
      );
    } else {
      specs.push(
        S(G.box, MAT.steel, 0.42, 0.2 + rank * 0.02, 0.44, 0, 0.99 + rank * 0.01, 0),
        S(G.box, st.cloth2, 0.445, 0.07, 0.46, 0, 1.03 + rank * 0.01, 0),
        S(G.box, MAT.steel, 0.07, 0.2, 0.36, -0.21, 0.85, 0),
        S(G.box, MAT.steel, 0.07, 0.2, 0.36, 0.21, 0.85, 0)
      );
      if (rank === 0) specs.push(S(G.box, st.trim, 0.425, 0.05, 0.445, 0, 1.095, 0));
      if (rank >= 1) specs.push(S(G.box, crest, 0.07, 0.12 + rank * 0.035, 0.44 + rank * 0.06, 0, 1.14 + rank * 0.04, -0.04));
      if (rank >= 2) {
        specs.push(
          S(G.box, crest2, 0.075, 0.1, 0.36, 0, 1.1, 0.12, -0.3),
          S(G.box, st.gold, 0.47, 0.08, 0.49, 0, 1.13, 0)
        );
      }
      if (rank >= 3) {
        specs.push(
          S(G.box, crest2, 0.08, 0.17, 0.46, 0, 1.36, -0.06),
          S(G.box, crest, 0.08, 0.16, 0.3, 0, 1.3, -0.28, 0.5)
        );
      }
    }
  } else if (faction === 'azarath') {
    if (rank === 0 && outfit === 'archer') {
      specs.push(
        S(G.box, st.leather, 0.43, 0.24, 0.46, 0, 0.98, -0.01),
        S(G.box, st.clothDark, 0.3, 0.26, 0.14, 0, 0.84, -0.22)
      );
    } else {
      specs.push(S(G.box, st.metalDark, 0.43 + rank * 0.015, 0.2 + rank * 0.025, 0.45 + rank * 0.015, 0, 0.99 + rank * 0.012, 0));
      if (rank >= 1) {
        const hx = 0.21 + rank * 0.02;
        const hornMat = rank >= 3 ? st.gold : st.horn;
        specs.push(
          S(G.box, hornMat, 0.09, 0.24 + rank * 0.06, 0.09, -hx, 1.14 + rank * 0.03, 0.0, 0, 0, 0.55),
          S(G.box, hornMat, 0.09, 0.24 + rank * 0.06, 0.09, hx, 1.14 + rank * 0.03, 0.0, 0, 0, -0.55),
          S(G.box, crest, 0.075, 0.1 + rank * 0.04, 0.4 + rank * 0.05, 0, 1.14 + rank * 0.045, -0.03)
        );
      }
      if (rank >= 2) {
        specs.push(
          S(G.box, st.metal, 0.08, 0.22, 0.34, -0.21, 0.84, 0),
          S(G.box, st.metal, 0.08, 0.22, 0.34, 0.21, 0.84, 0),
          S(G.box, crest2, 0.05, 0.1, 0.42, 0, 1.1, 0),
          S(G.box, st.gold, 0.46, 0.07, 0.48, 0, 1.11, 0)
        );
      }
      if (rank >= 3) {
        specs.push(
          S(G.box, crest2, 0.08, 0.24, 0.42, 0, 1.43, -0.09, 0.3),
          S(G.box, crest, 0.075, 0.14, 0.3, 0, 1.35, 0.12, -0.35)
        );
      }
    }
  } else if (faction === 'sylvanor') {
    // Sylvanor: green hoods at the lower ranks, gold leaf circlets at the higher ones.
    if (rank <= 1) {
      specs.push(
        S(G.box, st.cloth, 0.44 + rank * 0.015, 0.22 + rank * 0.02, 0.46 + rank * 0.015, 0, 0.99 + rank * 0.01, 0),
        S(G.box, st.clothDark, 0.445, 0.07, 0.465, 0, 1.01, 0),
        S(G.box, st.leather, 0.3, 0.15, 0.14, 0, 0.85, -0.24, 0.35)
      );
      if (rank >= 1) specs.push(S(G.box, st.gold, 0.46, 0.06, 0.48, 0, 1.1, 0));
    } else {
      specs.push(
        S(G.box, MAT.steel, 0.42, 0.2 + rank * 0.02, 0.44, 0, 0.99 + rank * 0.01, 0),
        S(G.box, st.gold, 0.46, 0.07, 0.48, 0, 1.09, 0),
        S(G.box, crest, 0.07, 0.12 + rank * 0.03, 0.42 + rank * 0.05, 0, 1.14 + rank * 0.04, -0.04),
        S(G.box, st.gold, 0.07, 0.1, 0.3, 0, 1.12, 0.1, -0.3)
      );
    }
  } else if (faction === 'normark') {
    // Normark: white fur caps at the lower ranks, steel helms with pale plumes above.
    if (rank <= 1) {
      specs.push(
        S(G.box, st.cloth, 0.46, 0.22, 0.47, 0, 0.99, 0),
        S(G.box, st.leather, 0.47, 0.08, 0.48, 0, 1.1, 0),
        S(G.box, st.cloth2, 0.26, 0.14, 0.12, 0, 0.88, -0.24, 0.3)
      );
      if (rank >= 1) {
        specs.push(
          S(G.box, MAT.steel, 0.07, 0.2, 0.34, -0.21, 0.85, 0),
          S(G.box, MAT.steel, 0.07, 0.2, 0.34, 0.21, 0.85, 0)
        );
      }
    } else {
      specs.push(
        S(G.box, MAT.steel, 0.42, 0.2 + rank * 0.02, 0.44, 0, 0.99 + rank * 0.01, 0),
        S(G.box, st.cloth, 0.445, 0.07, 0.46, 0, 1.03 + rank * 0.01, 0),
        S(G.box, MAT.steel, 0.07, 0.2, 0.36, -0.21, 0.85, 0),
        S(G.box, MAT.steel, 0.07, 0.2, 0.36, 0.21, 0.85, 0),
        S(G.box, crest, 0.07, 0.12 + rank * 0.035, 0.44 + rank * 0.06, 0, 1.14 + rank * 0.04, -0.04)
      );
      if (rank >= 2) specs.push(S(G.box, st.gold, 0.47, 0.08, 0.49, 0, 1.13, 0));
      if (rank >= 3) {
        specs.push(
          S(G.box, crest2, 0.08, 0.26, 0.42, 0, 1.36, -0.09, 0.3),
          S(G.box, crest, 0.075, 0.16, 0.3, 0, 1.3, -0.28, 0.5)
        );
      }
    }
  } else if (faction === 'outlaw') {
    // Outlaws: rough hoods and caps in patched cloth, with a frayed tail at the back.
    specs.push(
      S(G.box, st.clothDark, 0.44 + rank * 0.015, 0.2 + rank * 0.02, 0.46 + rank * 0.015, 0, 0.99 + rank * 0.01, 0),
      S(G.box, st.cloth2, 0.3, 0.14, 0.14, 0, 0.86, -0.24, 0.35),
      S(G.box, st.leather, 0.445, 0.07, 0.465, 0, 1.01, 0)
    );
    if (rank >= 1) {
      specs.push(
        S(G.box, st.leather, 0.07, 0.18, 0.34, -0.21, 0.85, 0),
        S(G.box, st.leather, 0.07, 0.18, 0.34, 0.21, 0.85, 0)
      );
    }
    if (rank >= 2) specs.push(S(G.box, st.metal, 0.46, 0.06, 0.48, 0, 1.09, 0));
  } else {
    // Sahra: turbans at the lower ranks, pointed helms with plumes at the higher ranks.
    if (rank <= 1) {
      specs.push(
        S(G.box, st.cloth, 0.46, 0.2, 0.47, 0, 1.01, 0),
        S(G.box, st.cloth, 0.34, 0.13, 0.36, 0, 1.16, -0.01)
      );
      if (rank >= 1) {
        specs.push(
          S(G.box, st.clothDark, 0.475, 0.09, 0.485, 0, 0.99, 0),
          S(G.box, st.gold, 0.09, 0.09, 0.07, 0, 1.01, 0.235),
          S(G.box, st.cloth2, 0.12, 0.36, 0.1, 0.21, 0.8, -0.06, 0.12, 0, -0.15)
        );
      }
    } else {
      const top = rank >= 3;
      specs.push(
        S(G.box, st.cloth, 0.45, 0.17, 0.46, 0, 0.98, 0),
        S(G.box, st.clothDark, 0.465, 0.08, 0.475, 0, 1.0, 0),
        S(G.cone, top ? st.gold : st.metal, 0.24, 0.42 + (rank - 2) * 0.08, 0.24, 0, 1.27 + (rank - 2) * 0.04, 0),
        S(G.ico, st.gold, 0.06, 0.06, 0.06, 0, 1.48 + (rank - 2) * 0.08, 0),
        S(G.box, crest, 0.075, 0.16 + (rank - 2) * 0.06, 0.32, 0, 1.4 + (rank - 2) * 0.05, -0.15, 0.4)
      );
      if (top) {
        specs.push(
          S(G.box, crest2, 0.075, 0.12, 0.22, 0, 1.32, -0.3, 0.8),
          S(G.box, st.gold, 0.46, 0.06, 0.48, 0, 1.11, 0)
        );
      }
    }
  }
  return specs;
}

// Round or kite shield for the shield arm (arm-local coordinates, armL origin at the shoulder).
function shieldSpecs(faction, rank, st) {
  const z = 0.36;
  const specs = [];
  if (faction === 'grey') {
    const w = 0.66 + rank * 0.02;
    const h = 0.68 + rank * 0.02;
    const rim = rank >= 2 ? st.gold : st.shieldTrim;
    specs.push(
      S(G.box, st.shield, w, h, 0.08, 0.14, -0.2, z, 0.04, 0.28, 0.03),
      S(G.cone, st.shield, w / 2, 0.36, 0.07, 0.14, -0.54 - (rank ? 0.01 : 0), z + 0.012, 0.04, 0.28, Math.PI + 0.03),
      S(G.box, st.crest, 0.13, h, 0.085, 0.14, -0.2, z + 0.014, 0.04, 0.28, 0.03),
      S(G.cone, st.crest, 0.065, 0.34, 0.075, 0.14, -0.54 - (rank ? 0.01 : 0), z + 0.026, 0.04, 0.28, Math.PI + 0.03),
      S(G.ico, rim, 0.12, 0.12, 0.07, 0.14, -0.14, z + 0.065, 0, 0.28, 0),
      S(G.box, rim, w + 0.02, 0.08, 0.095, 0.14, 0.13, z + 0.004, 0.04, 0.28, 0.03)
    );
    if (rank >= 2) specs.push(S(G.box, st.gold, 0.17, 0.17, 0.09, 0.14, -0.14, z + 0.05, 0, 0.28, 0));
  } else if (faction === 'atland') {
    const r = 0.4 + rank * 0.015;
    specs.push(
      S(G.cyl, st.shieldTrim, r, 0.05, r, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.82, 0.06, r * 0.82, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.box, st.shieldTrim, r * 1.25, 0.07, 0.05, 0.15, -0.3, z + 0.06, 0, 0, 0.55),
      S(G.ico, rank >= 2 ? st.gold : st.cloth, 0.12, 0.12, 0.07, 0.15, -0.3, z + 0.085, 0, 0, 0)
    );
  } else if (faction === 'azarath') {
    const r = 0.4 + rank * 0.015;
    specs.push(
      S(G.cyl, st.shieldTrim, r, 0.05, r * 0.94, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.82, 0.06, r * 0.78, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.box, st.emblem, 0.19 + rank * 0.02, 0.25 + rank * 0.02, 0.05, 0.15, -0.3, z + 0.07, 0, 0, 0.78),
      S(G.ico, rank >= 2 ? st.gold : st.shieldTrim, 0.1, 0.1, 0.07, 0.15, -0.3, z + 0.09, 0, 0, 0)
    );
  } else if (faction === 'sylvanor') {
    // A round wooden shield painted green with a gold boss.
    const r = 0.4 + rank * 0.015;
    specs.push(
      S(G.cyl, st.gold, r, 0.05, r, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.84, 0.06, r * 0.84, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.ico, rank >= 2 ? st.gold : st.emblem, 0.13, 0.13, 0.07, 0.15, -0.3, z + 0.075, 0, 0, 0),
      S(G.box, st.shieldTrim, 0.08, r * 1.5, 0.05, 0.15, -0.3, z + 0.06, 0, 0, 0.75)
    );
  } else if (faction === 'normark') {
    // A round ice-blue shield with a white rim and a snow boss.
    const r = 0.4 + rank * 0.015;
    specs.push(
      S(G.cyl, st.shieldTrim, r, 0.05, r, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.84, 0.06, r * 0.84, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.ico, rank >= 2 ? st.gold : st.emblem, 0.13, 0.13, 0.07, 0.15, -0.3, z + 0.075, 0, 0, 0),
      S(G.box, st.emblem, 0.05, r * 1.3, 0.05, 0.15, -0.3, z + 0.06, 0, 0, 0),
      S(G.box, st.emblem, r * 1.3, 0.05, 0.05, 0.15, -0.3, z + 0.06, 0, 0, 0)
    );
  } else if (faction === 'outlaw') {
    // A rough round shield of hide and wood with an iron cross brace.
    const r = 0.38 + rank * 0.015;
    specs.push(
      S(G.cyl, st.leather, r, 0.05, r, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.82, 0.06, r * 0.82, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.box, st.metal, 0.16, 0.06, 0.05, 0.15, -0.3, z + 0.065, 0, 0, 0.6),
      S(G.box, st.metal, 0.16, 0.06, 0.05, 0.15, -0.3, z + 0.065, 0, 0, -0.6)
    );
  } else {
    const r = 0.39 + rank * 0.015;
    specs.push(
      S(G.cyl, st.gold, r, 0.045, r, 0.15, -0.3, z + 0.01, Math.PI / 2, 0.2, 0),
      S(G.cyl, st.shield, r * 0.82, 0.06, r * 0.82, 0.15, -0.3, z + 0.03, Math.PI / 2, 0.2, 0),
      S(G.ico, (rank >= 2) ? st.gold : st.emblem, 0.12, 0.12, 0.06, 0.15, -0.3, z + 0.075, 0, 0, 0),
      S(G.box, st.emblem, 0.055, 0.24, 0.05, 0.15, -0.3, z + 0.065, 0, 0, 0),
      S(G.box, st.emblem, 0.24, 0.055, 0.05, 0.15, -0.3, z + 0.065, 0, 0, 0)
    );
  }
  return specs;
}

function defaultFootWeapon(faction, rank) {
  if (faction === 'grey') return 'sword';
  if (faction === 'atland') return 'spear';
  if (faction === 'azarath') return rank >= 2 ? 'hammer' : 'axe';
  if (faction === 'sylvanor') return rank >= 2 ? 'spear' : 'sword';
  if (faction === 'normark') return 'axe';
  if (faction === 'outlaw') return rank >= 2 ? 'axe' : 'sword';
  return rank >= 3 ? 'sword' : 'sword';
}
function defaultRiderWeapon(faction, rank) {
  if (faction === 'azarath') return rank >= 3 ? 'hammer' : 'axe';
  if (faction === 'normark') return 'axe';
  if (faction === 'outlaw') return rank >= 1 ? 'sword' : 'axe';
  return rank >= 2 ? 'spear' : 'sword';
}

// Banner carried by a war party's captain, in the kingdom's banner colours (torso-local).
function captainBannerSpecs(faction, st) {
  const banner = faction === 'grey' ? st.cloth : faction === 'atland' ? st.cloth2 : faction === 'azarath' ? st.cloth : faction === 'sylvanor' ? st.cloth2 : faction === 'normark' ? st.cloth : st.clothDark;
  const specs = [
    S(G.box, st.gold, 0.6, 0.32, 0.39, 0, 0.5, 0),
    S(G.box, st.gold, 0.24, 0.14, 0.44, -0.4, 0.64, 0),
    S(G.box, st.gold, 0.24, 0.14, 0.44, 0.4, 0.64, 0),
    S(G.box, st.gold, 0.45, 0.26, 0.47, 0, 0.99, 0),
    S(G.box, MAT.playerCrest, 0.08, 0.24, 0.62, 0, 1.22, -0.04),
    S(G.box, MAT.playerCrest, 0.08, 0.16, 0.34, 0.3, 1.17, -0.1, 0, 0.5, -0.3),
    S(G.box, MAT.leather, 0.055, 2.3, 0.055, 0.3, 0.88, -0.27),
    S(G.box, st.gold, 0.11, 0.11, 0.11, 0.3, 2.06, -0.27),
    S(G.box, banner, 0.72, 0.42, 0.045, 0.68, 1.68, -0.27),
    S(G.box, st.gold, 0.72, 0.09, 0.055, 0.68, 1.42, -0.27),
  ];
  if (faction === 'azarath') {
    specs.push(
      S(G.box, st.horn, 0.08, 0.28, 0.08, -0.25, 1.14, 0, 0, 0, 0.6),
      S(G.box, st.horn, 0.08, 0.28, 0.08, 0.25, 1.14, 0, 0, 0, -0.6)
    );
  }
  return specs;
}

// ------------------------------------------------------------ Mounted model
export function makeMounted(team, opts = {}) {
  const faction = normFaction(opts.faction, team);
  const rank = clampRank(opts.rank);
  const variant = ((opts.variant | 0) % 4 + 4) % 4;
  const st = styleFor(faction, variant);
  const isPlayer = !!opts.isPlayer;
  const captain = !!opts.captain;
  const noRider = !!opts.noRider;
  const riderRank = isPlayer ? Math.max(rank, 3) : rank;
  const weapon = opts.weapon || defaultRiderWeapon(faction, rank);
  const pal = opts.palette || horsePalette(faction, variant);
  const root = new THREE.Group();
  const tilt = group(root);
  const shadow = makeShadow(root, 0.95, 1.6);

  // ----- Horse body (bobs as one piece) -----
  const BODY_Y = 1.24;
  const body = group(tilt, 0, BODY_Y, 0);
  const barding = st.barding;

  const horseParts = [
    S(G.box, pal.coat, 0.82, 0.82, 1.78, 0, 0, 0), // barrel
    S(G.box, pal.coat, 0.74, 0.78, 0.52, 0, 0.03, 0.84), // chest
    S(G.box, pal.coat, 0.78, 0.8, 0.5, 0, 0.03, -0.82), // rump
    S(G.box, pal.coat, 0.44, 0.86, 0.48, 0, 0.5, 0.98, 0.55), // neck
    S(G.box, pal.coat, 0.33, 0.4, 0.72, 0, 0.9, 1.42, 0.95), // head
    S(G.box, pal.coat, 0.26, 0.28, 0.28, 0, 0.63, 1.68, 0.95), // muzzle
    S(G.box, pal.legs, 0.09, 0.24, 0.1, -0.11, 1.17, 1.17, 0.15), // ear L
    S(G.box, pal.legs, 0.09, 0.24, 0.1, 0.11, 1.17, 1.17, 0.15), // ear R
    S(G.box, st.mane, 0.15, 0.85, 0.2, 0, 0.6, 0.84, 0.55), // mane
    S(G.box, pal.legs, 0.13, 0.66, 0.16, 0, 0.26, -1.04, 0.55), // tail
    S(G.box, pal.legs, 0.35, 0.09, 0.32, 0, 0.63, 1.68, 0.95), // bridle
    S(G.box, barding, 0.94, 0.56, 0.92, 0, 0.16, -0.1), // caparison sides
    S(G.box, barding, 0.98, 0.1, 1.02, 0, 0.45, -0.08), // caparison top
  ];
  // Rank 2: trim on the caparison.
  if (riderRank >= 1) {
    horseParts.push(
      S(G.box, st.trim, 1.0, 0.06, 1.04, 0, 0.5, -0.08),
      S(G.box, st.gold, 0.96, 0.08, 0.94, 0, -0.14, -0.1)
    );
  }
  // Rank 3: steel peytral on the chest and a forehead plate.
  if (riderRank >= 2) {
    horseParts.push(
      S(G.box, st.metal, 0.72, 0.5, 0.18, 0, 0.12, 0.98),
      S(G.box, st.trim, 0.74, 0.1, 0.19, 0, 0.36, 0.985),
      S(G.box, st.gold, 0.74, 0.07, 0.19, 0, -0.1, 0.985),
      S(G.box, st.metal, 0.34, 0.14, 0.42, 0, 0.96, 1.48, 0.95)
    );
  }
  // Rank 4: gold-trimmed barding on the flanks and a tall plume on the horse's head.
  if (riderRank >= 3) {
    horseParts.push(
      S(G.box, st.gold, 0.08, 0.52, 0.82, -0.48, 0.12, -0.1),
      S(G.box, st.gold, 0.08, 0.52, 0.82, 0.48, 0.12, -0.1),
      S(G.box, st.gold, 0.5, 0.2, 0.14, 0, 0.98, 1.67, 0.95),
      S(G.box, st.crest, 0.08, 0.3, 0.36, 0, 1.28, 1.24, 0.5),
      S(G.box, st.crest2, 0.09, 0.14, 0.3, 0, 1.2, 1.46, 0.95)
    );
  }
  if (captain) horseParts.push(S(G.box, st.gold, 1.02, 0.06, 1.08, 0, 0.5, -0.08));
  bake(body, horseParts);

  // ----- Legs (each swings around its hip) -----
  const legs = [];
  const legPos = [
    [-0.3, -0.25, 0.62],
    [0.3, -0.25, 0.62],
    [-0.31, -0.23, -0.66],
    [0.31, -0.23, -0.66],
  ];
  for (const [lx, ly, lz] of legPos) {
    const leg = group(body, lx, ly, lz);
    bake(leg, [
      S(G.box, pal.legs, 0.16, 0.54, 0.18, 0, -0.25, 0),
      S(G.box, pal.legs, 0.11, 0.46, 0.13, 0, -0.71, 0.01),
      S(G.box, pal.legs, 0.16, 0.12, 0.2, 0, -0.93, 0.02),
    ]);
    legs.push(leg);
  }

  // ----- Rider -----
  const seatRoot = group(body, 0, 0.42, -0.1);
  const torso = group(seatRoot, 0, 0.06, 0);
  const armR = group(torso, -0.37, 0.6, 0.02);
  const armL = group(torso, 0.37, 0.6, 0.02);
  let bow = null;
  if (!noRider) {
    bake(seatRoot, [
      S(G.box, st.pants, 0.5, 0.26, 0.4, 0, 0, 0), // pelvis
      S(G.box, st.pants, 0.19, 0.66, 0.3, -0.45, -0.06, 0.16, 0.22), // leg L
      S(G.box, st.pants, 0.19, 0.66, 0.3, 0.45, -0.06, 0.16, 0.22), // leg R
      S(G.box, st.leather, 0.2, 0.16, 0.36, -0.45, -0.36, 0.3), // boot L
      S(G.box, st.leather, 0.2, 0.16, 0.36, 0.45, -0.36, 0.3), // boot R
      ...(riderRank >= 2 ? [
        S(G.box, st.metal, 0.21, 0.3, 0.36, -0.46, -0.02, 0.2, 0.22),
        S(G.box, st.metal, 0.21, 0.3, 0.36, 0.46, -0.02, 0.2, 0.22),
      ] : []),
    ]);
    const tSpecs = torsoSpecs(faction, riderRank, st, { isPlayer });
    bake(torso, [...tSpecs, ...headSpecs(faction, riderRank, st, 'rider', { isPlayer })]);
    if (captain) bake(torso, captainBannerSpecs(faction, st));
    if (isPlayer) {
      bake(torso, [
        S(G.box, MAT.playerCrest, 0.09, 0.26, 0.52, 0, 1.34, -0.06, 0.25),
        S(G.box, st.gold, 0.62, 0.1, 0.41, 0, 0.66, 0),
      ]);
    }
    const sl = sleeveMat(faction, riderRank, st);
    const br = bracerMat(faction, riderRank, st);
    const guardMat = riderRank >= 2 ? st.gold : st.clothDark;
    const headMat = riderRank >= 3 ? st.trim : MAT.steel;

    // Weapon arm
    const armParts = [
      S(G.box, sl, 0.15, 0.16, 0.5, 0, 0, 0.2),
      S(G.box, br, 0.16, 0.17, 0.16, 0, 0, 0.35),
      S(G.box, st.skin, 0.14, 0.15, 0.14, 0, 0, 0.46),
    ];
    if (weapon === 'axe') {
      const al = 0.44 + riderRank * 0.04;
      armParts.push(
        S(G.box, MAT.leather, 0.075, 0.075, 0.95, 0, 0, 1.05),
        S(G.box, headMat, 0.3, 0.065, al, 0, 0, 1.46),
        S(G.box, riderRank >= 2 ? st.gold : MAT.steelDark, 0.14, 0.08, 0.16, 0, 0, 1.42)
      );
    } else if (weapon === 'hammer') {
      const hs = 0.3 + riderRank * 0.025;
      armParts.push(
        S(G.box, MAT.leather, 0.08, 0.08, 0.92, 0, 0, 1.03),
        S(G.box, riderRank >= 3 ? st.metalDark : MAT.steelDark, hs, hs, hs + 0.06, 0, 0, 1.44),
        S(G.box, riderRank >= 2 ? st.gold : MAT.steel, hs + 0.04, 0.1, hs + 0.1, 0, 0, 1.44)
      );
    } else if (weapon === 'spear') {
      armParts.push(
        S(G.box, MAT.leather, 0.07, 0.07, 2.5, 0, 0, 1.55),
        S(G.box, riderRank >= 2 ? st.gold : MAT.steelDark, 0.1, 0.1, 0.12, 0, 0, 2.76),
        S(G.box, headMat, 0.14, 0.05, 0.42, 0, 0, 2.98)
      );
      if (riderRank >= 3) armParts.push(S(G.box, st.cloth, 0.035, 0.2, 0.18, 0.0, 0.12, 2.42));
    } else if (weapon !== 'bow') {
      const bl = 1.15 + riderRank * 0.06;
      armParts.push(
        S(G.box, guardMat, 0.36, 0.07, 0.07, 0, 0, 0.57),
        S(G.box, headMat, 0.095, 0.05, bl, 0, 0, 0.6 + bl / 2),
        S(G.box, guardMat, 0.11, 0.09, 0.08, 0, 0, 0.5)
      );
    }
    bake(armR, armParts);

    // Left arm: a shield, or a bow for a rider who carries one.
    if (weapon === 'bow') {
      bake(armL, [
        S(G.box, sl, 0.15, 0.16, 0.48, 0, 0, 0.19),
        S(G.box, br, 0.16, 0.17, 0.15, 0, 0, 0.33),
        S(G.box, st.skin, 0.14, 0.15, 0.12, 0, 0, 0.44),
      ]);
      bow = group(armL, 0, 0, 0.56);
      bake(bow, [
        S(G.box, MAT.leather, 0.075, 0.26, 0.09, 0, 0, 0),
        S(G.box, MAT.leather, 0.06, 0.52, 0.08, 0, 0.36, -0.045, -0.25),
        S(G.box, MAT.leather, 0.06, 0.52, 0.08, 0, -0.36, -0.045, 0.25),
        S(G.box, MAT.steel, 0.016, 1.2, 0.016, 0, 0, -0.105),
      ]);
    } else {
      const lParts = [
        S(G.box, sl, 0.15, 0.16, 0.48, 0, 0, 0.19),
        S(G.box, br, 0.16, 0.17, 0.15, 0, 0, 0.33),
        S(G.box, st.skin, 0.14, 0.15, 0.12, 0, 0, 0.44),
      ];
      if (faction === 'grey') {
        const sw = 0.78 + riderRank * 0.02;
        lParts.push(
          S(G.box, st.shield, sw, 0.98, 0.08, 0.1, -0.02, 0.52, 0.06, 0.28, 0.04),
          S(G.box, st.crest, 0.1, 0.98, 0.1, 0.1, -0.02, 0.535, 0.06, 0.28, 0.04),
          S(G.ico, riderRank >= 2 ? st.gold : st.trim, 0.14, 0.14, 0.07, 0.1, 0.0, 0.6, 0, 0.28, 0)
        );
      } else {
        const rMat = faction === 'atland' ? st.shieldTrim : faction === 'azarath' ? st.shieldTrim : st.gold;
        lParts.push(
          S(G.cyl, rMat, 0.4 + riderRank * 0.015, 0.05, 0.4 + riderRank * 0.015, 0.12, 0.0, 0.52, Math.PI / 2, 0.25, 0),
          S(G.cyl, st.shield, 0.32 + riderRank * 0.012, 0.06, 0.32 + riderRank * 0.012, 0.12, 0.0, 0.545, Math.PI / 2, 0.25, 0),
          S(G.ico, faction === 'azarath' ? st.emblem : st.cloth, 0.12, 0.12, 0.07, 0.12, 0.0, 0.6, 0, 0.25, 0)
        );
        if (faction === 'azarath') lParts.push(S(G.box, st.emblem, 0.16, 0.22, 0.05, 0.12, 0.0, 0.585, 0, 0.25, 0.78));
        if (faction === 'sahra') lParts.push(S(G.box, st.emblem, 0.05, 0.22, 0.05, 0.12, 0.0, 0.585, 0, 0.25, 0), S(G.box, st.emblem, 0.22, 0.05, 0.05, 0.12, 0.0, 0.585, 0, 0.25, 0));
      }
      bake(armL, lParts);
    }
  }

  // Resting poses (animation blends toward these).
  armR.rotation.set(-0.55, -0.3, 0);
  armL.rotation.set(0, 0, 0);

  return { root, tilt, shadow, kind: 'rider', body, bodyY: BODY_Y, legs, torso, armR, armL, bow, seatRoot };
}

// ------------------------------------------------------------ Foot model
export function makeFoot(team, opts = {}) {
  const faction = normFaction(opts.faction, team);
  const rank = clampRank(opts.rank);
  const variant = ((opts.variant | 0) % 4 + 4) % 4;
  const st = styleFor(faction, variant);
  const arc = !!opts.archer;
  const isPlayer = !!opts.isPlayer;
  const captain = !!opts.captain;
  const rRank = isPlayer ? Math.max(rank, 3) : rank;
  const weapon = opts.weapon || (arc ? 'bow' : defaultFootWeapon(faction, rank));
  const bowman = arc || weapon === 'bow';
  const root = new THREE.Group();
  const tilt = group(root);
  const shadow = makeShadow(root, 0.56, 0.56);
  // Higher ranks stand a little taller, so the four tiers read at a glance.
  tilt.scale.setScalar(([0.97, 1.0, 1.035, 1.075][rRank]) * (captain ? 1.04 : 1));

  // Legs
  const legL = group(tilt, -0.17, 0.9, 0);
  const legR = group(tilt, 0.17, 0.9, 0);
  for (const leg of [legL, legR]) {
    const legParts = [
      S(G.box, st.pants, 0.21, 0.61, 0.25, 0, -0.29, 0),
      S(G.box, st.leather, 0.23, 0.27, 0.3, 0, -0.75, 0.03),
    ];
    if (rRank >= 1) legParts.push(S(G.box, st.legArmor, 0.235, 0.22, 0.275, 0, -0.46, 0.025));
    if (rRank >= 2) legParts.push(S(G.box, st.trim, 0.245, 0.09, 0.285, 0, -0.56, 0.03));
    if (rRank >= 3) legParts.push(S(G.box, st.gold, 0.25, 0.08, 0.295, 0, -0.68, 0.03));
    bake(leg, legParts);
  }

  // Torso group (bobs while walking)
  const torso = group(tilt, 0, 0.9, 0);
  const tSpecs = torsoSpecs(faction, rRank, st, { isPlayer });
  tSpecs.push(...headSpecs(faction, rRank, st, arc ? 'archer' : 'foot', { isPlayer }));
  if (captain) {
    tSpecs.push(
      S(G.box, st.gold, 0.6, 0.34, 0.39, 0, 0.5, 0),
      S(G.box, st.gold, 0.45, 0.25, 0.47, 0, 0.99, 0),
      S(G.box, MAT.playerCrest, 0.08, 0.24, 0.62, 0, 1.22, -0.04),
      S(G.box, MAT.playerCrest, 0.08, 0.16, 0.34, 0.3, 1.17, -0.1, 0, 0.5, -0.3)
    );
    if (faction === 'azarath') {
      tSpecs.push(S(G.box, st.horn, 0.08, 0.28, 0.08, -0.25, 1.14, 0, 0, 0, 0.6), S(G.box, st.horn, 0.08, 0.28, 0.08, 0.25, 1.14, 0, 0, 0, -0.6));
    }
  }
  if (isPlayer) {
    tSpecs.push(S(G.box, MAT.playerCrest, 0.09, 0.26, 0.52, 0, 1.35, -0.06, 0.25), S(G.box, st.gold, 0.62, 0.1, 0.41, 0, 0.66, 0));
  }
  bake(torso, tSpecs);

  // Weapon arm. Archers draw the bow with it and carry a dagger for close fights.
  const armR = group(torso, -0.37, 0.62, 0.02);
  const sl = sleeveMat(faction, rRank, st);
  const br = bracerMat(faction, rRank, st);
  const guardMat = rRank >= 2 ? st.gold : st.clothDark;
  const headMat = rRank >= 3 ? st.trim : MAT.steel;
  const armParts = [
    S(G.box, sl, 0.15, 0.48, 0.16, 0, -0.22, 0),
    S(G.box, br, 0.16, 0.17, 0.17, 0, -0.42, 0),
    S(G.box, st.skin, 0.15, 0.12, 0.16, 0, -0.5, 0),
  ];
  if (arc) {
    armParts.push(
      S(G.box, MAT.dark, 0.09, 0.055, 0.08, 0, -0.56, 0.01),
      S(G.box, MAT.leather, 0.06, 0.14, 0.06, 0, -0.63, 0.01),
      S(G.box, MAT.steel, 0.055, 0.32, 0.04, 0, -0.85, 0.01)
    );
  } else if (weapon === 'axe') {
    const al = 0.34 + rRank * 0.04;
    armParts.push(
      S(G.box, MAT.leather, 0.075, 0.86, 0.075, 0, -0.94, 0),
      S(G.box, headMat, al, al * 0.95, 0.065, 0.16, -1.2, 0),
      S(G.box, rRank >= 2 ? st.gold : MAT.steelDark, 0.14, 0.16, 0.08, -0.08, -1.2, 0)
    );
    if (rRank >= 3) armParts.push(S(G.box, st.cloth, 0.06, 0.2, 0.1, 0.0, -0.86, 0));
  } else if (weapon === 'hammer') {
    const hs = 0.34 + rRank * 0.03;
    armParts.push(
      S(G.box, MAT.leather, 0.08, 0.86, 0.08, 0, -0.94, 0),
      S(G.box, rRank >= 3 ? st.metalDark : MAT.steelDark, hs, hs, hs, 0, -1.24, 0),
      S(G.box, rRank >= 2 ? st.gold : MAT.steel, hs + 0.05, 0.1, hs + 0.04, 0, -1.24, 0)
    );
    if (rRank >= 3) armParts.push(S(G.box, st.cloth, 0.06, 0.2, 0.1, 0.0, -0.86, 0));
  } else if (weapon === 'spear') {
    // Spear held upright, butt near the ground and the head above the shoulder.
    armParts.push(
      S(G.box, MAT.leather, 0.07, 2.2, 0.07, 0, 0.45, 0),
      S(G.box, rRank >= 2 ? st.gold : MAT.steelDark, 0.1, 0.14, 0.1, 0, 1.62, 0),
      S(G.box, headMat, 0.05, 0.42 + rRank * 0.04, 0.14 + rRank * 0.02, 0, 1.86 + rRank * 0.02, 0)
    );
    if (rRank >= 3) armParts.push(S(G.box, st.cloth, 0.22, 0.18, 0.035, 0.12, 1.34, 0.0));
  } else if (weapon !== 'bow') {
    const bl = 0.9 + rRank * 0.05;
    armParts.push(
      S(G.box, guardMat, 0.34 + rRank * 0.02, 0.065, 0.09, 0, -0.55, 0),
      S(G.box, guardMat, 0.11, 0.09, 0.08, 0, -0.49, 0),
      S(G.box, headMat, 0.095 + rRank * 0.006, bl, 0.045, 0, -0.58 - bl / 2, 0)
    );
  }
  bake(armR, armParts);

  // Left arm: a shield, or a bow for archers and a player who chose the bow.
  const armL = group(torso, 0.37, 0.62, 0.02);
  let bow = null;
  if (bowman) {
    bake(armL, [
      S(G.box, sl, 0.15, 0.48, 0.16, 0, -0.2, 0.06, -0.3),
      S(G.box, br, 0.16, 0.17, 0.17, 0, -0.36, 0.09, -0.3),
      S(G.box, st.skin, 0.15, 0.13, 0.15, 0, -0.45, 0.11, -0.3),
    ]);
    bow = group(armL, 0, -0.48, 0.12);
    const limbH = 0.5 + (rRank >= 2 ? 0.08 : 0);
    const limbY = 0.1 + limbH / 2;
    const bowParts = [
      S(G.box, MAT.leather, 0.07, 0.26, 0.09, 0, 0, 0),
      S(G.box, rRank >= 3 ? st.gold : st.leather, 0.055, limbH, 0.075, 0, limbY, -0.045, -0.25),
      S(G.box, rRank >= 3 ? st.gold : st.leather, 0.055, limbH, 0.075, 0, -limbY, -0.045, 0.25),
      S(G.box, MAT.steel, 0.015, 1.2 + (rRank >= 2 ? 0.18 : 0), 0.015, 0, 0, -0.105),
    ];
    if (rRank >= 2) {
      bowParts.push(
        S(G.box, st.trim, 0.065, 0.1, 0.08, 0, limbY + limbH / 2, -0.02, -0.25),
        S(G.box, st.trim, 0.065, 0.1, 0.08, 0, -limbY - limbH / 2, -0.02, 0.25)
      );
    }
    bake(bow, bowParts);
    // Quiver on the back, with fletching in the kingdom's colours.
    const qParts = [
      S(G.box, MAT.leather, 0.16, 0.5, 0.16, 0.12, 0.45, -0.24, 0.25, 0, 0.3),
      S(G.box, rRank >= 2 ? st.trim : MAT.steel, 0.1, 0.12, 0.1, 0.2, 0.72, -0.3, 0.25, 0, 0.3),
    ];
    if (rRank >= 1) qParts.push(S(G.box, st.crest, 0.11, 0.16, 0.03, 0.2, 0.83, -0.33, 0.25, 0.5, 0.3));
    if (rRank >= 3) qParts.push(S(G.box, st.gold, 0.17, 0.08, 0.17, 0.16, 0.24, -0.2, 0.25, 0, 0.3));
    bake(torso, qParts);
  } else {
    const hasShield = !(faction === 'azarath' && weapon === 'hammer');
    const lParts = [
      S(G.box, sl, 0.15, 0.48, 0.16, 0, -0.2, 0.06, -0.3),
      S(G.box, br, 0.16, 0.17, 0.17, 0, -0.36, 0.09, -0.3),
      S(G.box, st.skin, 0.15, 0.13, 0.15, 0, -0.45, 0.11, -0.3),
    ];
    if (hasShield) lParts.push(...shieldSpecs(faction, rRank, st));
    bake(armL, lParts);
  }

  armR.rotation.set(-0.5, 0, 0);
  armL.rotation.set(0, 0, 0);

  return { root, tilt, shadow, kind: 'foot', legs: [legL, legR], torso, torsoY: 0.9, armR, armL, bow };
}

// Free GPU buffers of one unit's merged meshes on battle reset.
export function disposeModel(model) {
  model.root.traverse((o) => {
    if (o.isMesh && o.geometry && !o.userData.shared) o.geometry.dispose();
  });
}

// Low-poly procedural models. Static parts of each rigid body are merged per material,
// so every unit costs only a small number of draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const nonIndexed = (g) => (g.index ? g.toNonIndexed() : g);
const G = {
  box: nonIndexed(new THREE.BoxGeometry(1, 1, 1)),
  ico: nonIndexed(new THREE.IcosahedronGeometry(1, 1)),
};

const shadowGeo = new THREE.CircleGeometry(1, 20);

const L = (color) => new THREE.MeshLambertMaterial({ color });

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

export function makeMounted(team, opts = {}) {
  const t = teamMats(team, opts.isPlayer);
  const weapon = opts.weapon || 'sword'; // 'sword' | 'axe' | 'hammer' | 'spear' | 'bow'
  const pal = opts.palette || HORSE_PALETTES[0];
  const root = new THREE.Group();
  const tilt = group(root);
  const shadow = makeShadow(root, 0.95, 1.6);

  // ----- Horse body (bobs as one piece) -----
  const BODY_Y = 1.24;
  const body = group(tilt, 0, BODY_Y, 0);

  if (opts.captain) {
    // Captain's horse: a gold band over the red caparison.
    bake(body, [S(G.box, MAT.gold, 1.02, 0.06, 1.08, 0, 0.5, -0.08)]);
  }

  bake(body, [
    S(G.box, pal.coat, 0.82, 0.82, 1.78, 0, 0, 0), // barrel
    S(G.box, pal.coat, 0.74, 0.78, 0.52, 0, 0.03, 0.84), // chest
    S(G.box, pal.coat, 0.78, 0.8, 0.5, 0, 0.03, -0.82), // rump
    S(G.box, pal.coat, 0.44, 0.86, 0.48, 0, 0.5, 0.98, 0.55), // neck
    S(G.box, pal.coat, 0.33, 0.4, 0.72, 0, 0.9, 1.42, 0.95), // head
    S(G.box, pal.coat, 0.26, 0.28, 0.28, 0, 0.63, 1.68, 0.95), // muzzle
    S(G.box, pal.legs, 0.09, 0.24, 0.1, -0.11, 1.17, 1.17, 0.15), // ear L
    S(G.box, pal.legs, 0.09, 0.24, 0.1, 0.11, 1.17, 1.17, 0.15), // ear R
    S(G.box, MAT.mane, 0.15, 0.85, 0.2, 0, 0.6, 0.84, 0.55), // mane
    S(G.box, pal.legs, 0.13, 0.66, 0.16, 0, 0.26, -1.04, 0.55), // tail
    S(G.box, pal.legs, 0.35, 0.09, 0.32, 0, 0.63, 1.68, 0.95), // bridle
    S(G.box, t.main, 0.94, 0.56, 0.92, 0, 0.16, -0.1), // caparison sides
    S(G.box, t.main, 0.98, 0.1, 1.02, 0, 0.45, -0.08), // caparison top
  ]);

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
  bake(seatRoot, [
    S(G.box, t.dark, 0.5, 0.26, 0.4, 0, 0, 0), // pelvis
    S(G.box, t.dark, 0.19, 0.66, 0.3, -0.45, -0.06, 0.16, 0.22), // leg L
    S(G.box, t.dark, 0.19, 0.66, 0.3, 0.45, -0.06, 0.16, 0.22), // leg R
    S(G.box, t.dark, 0.2, 0.16, 0.36, -0.45, -0.36, 0.3), // boot L
    S(G.box, t.dark, 0.2, 0.16, 0.36, 0.45, -0.36, 0.3), // boot R
  ]);

  const torso = group(seatRoot, 0, 0.06, 0);
  bake(torso, [
    S(G.box, t.main, 0.56, 0.66, 0.36, 0, 0.38, 0), // torso
    S(G.box, t.dark, 0.6, 0.1, 0.4, 0, 0.1, 0), // belt
    S(G.box, t.crest, 0.2, 0.22, 0.05, 0, 0.42, 0.185), // emblem
    S(G.ico, MAT.skin, 0.19, 0.19, 0.19, 0, 0.86, 0.02), // head
    S(G.box, MAT.steel, 0.4, 0.22, 0.42, 0, 0.99, -0.005), // helmet
    S(G.box, MAT.steel, 0.06, 0.2, 0.07, 0, 0.86, 0.2), // nasal guard
    S(G.box, t.crest, 0.075, 0.15, 0.44, 0, 1.14, -0.03), // crest
  ]);

  if (opts.captain) {
    // Enemy captain: gold armour, a tall plume and a banner on his back so he stands out.
    bake(torso, [
      S(G.box, MAT.gold, 0.6, 0.34, 0.39, 0, 0.5, 0), // breastplate
      S(G.box, t.crest, 0.2, 0.2, 0.05, 0, 0.42, 0.2), // emblem over the plate
      S(G.box, MAT.gold, 0.24, 0.14, 0.44, -0.4, 0.64, 0), // shoulder R
      S(G.box, MAT.gold, 0.24, 0.14, 0.44, 0.4, 0.64, 0), // shoulder L
      S(G.box, MAT.gold, 0.44, 0.24, 0.46, 0, 0.99, -0.005), // gold helmet
      S(G.box, MAT.gold, 0.06, 0.2, 0.07, 0, 0.86, 0.2), // nasal guard
      S(G.box, MAT.playerCrest, 0.08, 0.22, 0.6, 0, 1.2, -0.04), // tall plume
      S(G.box, MAT.playerCrest, 0.08, 0.16, 0.34, 0.3, 1.16, -0.1, 0, 0.5, -0.3), // plume side
      S(G.box, MAT.leather, 0.055, 2.3, 0.055, 0.3, 0.88, -0.27), // banner pole
      S(G.box, MAT.gold, 0.11, 0.11, 0.11, 0.3, 2.06, -0.27), // finial
      S(G.box, t.main, 0.72, 0.42, 0.045, 0.68, 1.68, -0.27), // banner
      S(G.box, MAT.gold, 0.72, 0.09, 0.055, 0.68, 1.42, -0.27), // banner band
    ]);
  }

  // Weapon arm (right side of a +Z facing model is -X)
  const armR = group(torso, -0.37, 0.6, 0.02);
  const armParts = [
    S(G.box, t.dark, 0.15, 0.16, 0.5, 0, 0, 0.2), // upper arm
    S(G.box, t.dark, 0.14, 0.15, 0.14, 0, 0, 0.46), // hand
  ];
  if (weapon === 'axe') {
    armParts.push(
      S(G.box, MAT.leather, 0.075, 0.075, 0.95, 0, 0, 1.05), // haft
      S(G.box, MAT.steel, 0.065, 0.44, 0.3, 0, 0.15, 1.46), // axe head
      S(G.box, MAT.steelDark, 0.08, 0.16, 0.14, 0, -0.02, 1.42) // poll
    );
  } else if (weapon === 'hammer') {
    armParts.push(
      S(G.box, MAT.leather, 0.08, 0.08, 0.92, 0, 0, 1.03), // haft
      S(G.box, MAT.steelDark, 0.3, 0.3, 0.36, 0, 0, 1.44), // hammer head
      S(G.box, MAT.steel, 0.34, 0.1, 0.4, 0, 0, 1.44) // steel band
    );
  } else if (weapon === 'spear') {
    armParts.push(
      S(G.box, MAT.leather, 0.07, 0.07, 2.5, 0, 0, 1.55), // long shaft
      S(G.box, MAT.steelDark, 0.1, 0.1, 0.12, 0, 0, 2.76), // socket
      S(G.box, MAT.steel, 0.14, 0.05, 0.42, 0, 0, 2.98) // spear head
    );
  } else if (weapon !== 'bow') {
    armParts.push(
      S(G.box, t.dark, 0.36, 0.06, 0.07, 0, 0, 0.57), // crossguard
      S(G.box, MAT.steel, 0.095, 0.045, 1.15, 0, 0, 1.18) // blade
    );
  }
  bake(armR, armParts);

  // Left arm: a shield, or a bow for a rider who chose the bow.
  const armL = group(torso, 0.37, 0.6, 0.02);
  let bow = null;
  if (weapon === 'bow') {
    bake(armL, [
      S(G.box, t.dark, 0.15, 0.16, 0.48, 0, 0, 0.19), // upper arm
      S(G.box, t.dark, 0.14, 0.15, 0.12, 0, 0, 0.44), // hand
    ]);
    bow = group(armL, 0, 0, 0.56);
    bake(bow, [
      S(G.box, MAT.leather, 0.075, 0.26, 0.09, 0, 0, 0), // grip
      S(G.box, MAT.leather, 0.06, 0.52, 0.08, 0, 0.36, -0.045, -0.25), // upper limb
      S(G.box, MAT.leather, 0.06, 0.52, 0.08, 0, -0.36, -0.045, 0.25), // lower limb
      S(G.box, MAT.steel, 0.016, 1.2, 0.016, 0, 0, -0.105), // string
    ]);
  } else {
    bake(armL, [
      S(G.box, t.dark, 0.15, 0.16, 0.48, 0, 0, 0.19), // upper arm
      S(G.box, t.dark, 0.14, 0.15, 0.12, 0, 0, 0.44), // hand
      S(G.box, t.main, 0.78, 0.98, 0.08, 0.1, -0.02, 0.52, 0.06, 0.28, 0.04), // shield
      S(G.box, t.crest, 0.1, 0.98, 0.1, 0.1, -0.02, 0.535, 0.06, 0.28, 0.04), // shield stripe
      S(G.ico, t.crest, 0.14, 0.14, 0.07, 0.1, 0.0, 0.6, 0, 0.28, 0), // boss
    ]);
  }

  // Resting poses (animation blends toward these).
  armR.rotation.set(-0.55, -0.3, 0);
  armL.rotation.set(0, 0, 0);

  return { root, tilt, shadow, kind: 'rider', body, bodyY: BODY_Y, legs, torso, armR, armL, bow, seatRoot };
}

export function makeFoot(team, opts = {}) {
  const archer = !!opts.archer;
  const weapon = opts.weapon || 'sword'; // 'sword' | 'axe' | 'hammer' | 'spear' | 'bow'
  const bowman = archer || weapon === 'bow';
  const t = teamMats(team, !!opts.isPlayer);
  const root = new THREE.Group();
  const tilt = group(root);
  const shadow = makeShadow(root, 0.55, 0.55);

  // Legs
  const legL = group(tilt, -0.17, 0.9, 0);
  const legR = group(tilt, 0.17, 0.9, 0);
  for (const leg of [legL, legR]) {
    bake(leg, [
      S(G.box, t.dark, 0.21, 0.62, 0.25, 0, -0.28, 0), // leg
      S(G.box, t.dark, 0.23, 0.3, 0.3, 0, -0.74, 0.03), // boot
    ]);
  }

  // Torso group (bobs while walking)
  const torso = group(tilt, 0, 0.9, 0);
  bake(torso, [
    S(G.box, t.main, 0.58, 0.64, 0.34, 0, 0.38, 0), // tabard
    S(G.box, t.dark, 0.62, 0.1, 0.38, 0, 0.1, 0), // belt
    S(G.box, t.dark, 0.6, 0.3, 0.38, 0, 0.02, 0), // skirt
    S(G.box, t.crest, 0.2, 0.22, 0.05, 0, 0.42, 0.18), // emblem
    S(G.ico, MAT.skin, 0.19, 0.19, 0.19, 0, 0.86, 0.02), // head
    S(G.box, MAT.steel, 0.4, 0.22, 0.42, 0, 0.99, 0), // helmet
    S(G.box, MAT.steel, 0.06, 0.2, 0.07, 0, 0.86, 0.2), // nasal guard
    S(G.box, t.crest, 0.075, 0.16, 0.44, 0, 1.15, -0.03), // crest
  ]);

  if (opts.captain) {
    // A captain on foot: gold breastplate and helmet, and a red plume so he stands out.
    bake(torso, [
      S(G.box, MAT.gold, 0.6, 0.34, 0.37, 0, 0.52, 0),
      S(G.box, MAT.gold, 0.4, 0.22, 0.42, 0, 0.99, 0),
      S(G.box, MAT.playerCrest, 0.08, 0.2, 0.44, 0, 1.17, -0.03),
    ]);
  }

  // Weapon arm. Archers draw the bow with it and carry a dagger for close fights.
  const armR = group(torso, -0.37, 0.62, 0.02);
  const armParts = [
    S(G.box, t.dark, 0.15, 0.5, 0.16, 0, -0.23, 0),
    S(G.box, t.dark, 0.15, 0.12, 0.16, 0, -0.48, 0),
  ];
  if (archer) {
    armParts.push(
      S(G.box, MAT.dark, 0.09, 0.055, 0.08, 0, -0.56, 0.01), // dagger guard
      S(G.box, MAT.leather, 0.06, 0.14, 0.06, 0, -0.63, 0.01), // dagger grip
      S(G.box, MAT.steel, 0.055, 0.32, 0.04, 0, -0.85, 0.01) // dagger blade
    );
  } else if (weapon === 'axe') {
    armParts.push(
      S(G.box, MAT.leather, 0.075, 0.86, 0.075, 0, -0.94, 0), // haft
      S(G.box, MAT.steel, 0.34, 0.32, 0.065, 0.16, -1.2, 0), // axe head
      S(G.box, MAT.steelDark, 0.14, 0.16, 0.08, -0.08, -1.2, 0) // poll
    );
  } else if (weapon === 'hammer') {
    armParts.push(
      S(G.box, MAT.leather, 0.08, 0.86, 0.08, 0, -0.94, 0), // haft
      S(G.box, MAT.steelDark, 0.36, 0.3, 0.3, 0, -1.24, 0), // hammer head
      S(G.box, MAT.steel, 0.4, 0.1, 0.34, 0, -1.24, 0) // steel band
    );
  } else if (weapon === 'spear') {
    armParts.push(
      S(G.box, MAT.leather, 0.07, 2.4, 0.07, 0, -1.55, 0), // long shaft
      S(G.box, MAT.steelDark, 0.1, 0.12, 0.1, 0, -2.74, 0), // socket
      S(G.box, MAT.steel, 0.05, 0.42, 0.14, 0, -2.96, 0) // spear head
    );
  } else if (weapon !== 'bow') {
    armParts.push(
      S(G.box, t.dark, 0.34, 0.06, 0.09, 0, -0.55, 0), // crossguard
      S(G.box, MAT.steel, 0.09, 0.92, 0.045, 0, -1.04, 0) // blade
    );
  }
  bake(armR, armParts);

  // Left arm: a shield, or a bow for archers and a player who chose the bow.
  const armL = group(torso, 0.37, 0.62, 0.02);
  let bow = null;
  if (bowman) {
    bake(armL, [S(G.box, t.dark, 0.15, 0.48, 0.16, 0, -0.2, 0.06, -0.3)]);
    bow = group(armL, 0, -0.48, 0.12);
    bake(bow, [
      S(G.box, MAT.leather, 0.07, 0.26, 0.09, 0, 0, 0), // grip
      S(G.box, MAT.leather, 0.055, 0.5, 0.075, 0, 0.36, -0.045, -0.25), // upper limb
      S(G.box, MAT.leather, 0.055, 0.5, 0.075, 0, -0.36, -0.045, 0.25), // lower limb
      S(G.box, MAT.steel, 0.015, 1.2, 0.015, 0, 0, -0.105), // string
    ]);
    // Quiver on the back
    bake(torso, [
      S(G.box, MAT.leather, 0.16, 0.5, 0.16, 0.12, 0.45, -0.24, 0.25, 0, 0.3),
      S(G.box, MAT.steel, 0.1, 0.12, 0.1, 0.2, 0.72, -0.3, 0.25, 0, 0.3),
    ]);
  } else {
    bake(armL, [
      S(G.box, MAT.steelDark, 0.15, 0.48, 0.16, 0, -0.2, 0.06, -0.3),
      S(G.box, t.main, 0.66, 0.88, 0.08, 0.14, -0.28, 0.36, 0.04, 0.3, 0.03), // shield
      S(G.box, MAT.steelDark, 0.11, 0.88, 0.09, 0.14, -0.28, 0.375, 0.04, 0.3, 0.03), // band
      S(G.ico, MAT.steelDark, 0.14, 0.14, 0.07, 0.14, -0.24, 0.42, 0, 0.3, 0), // boss
    ]);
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

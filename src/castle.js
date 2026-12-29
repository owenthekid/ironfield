// Castle for siege battles: curtain wall, gatehouse, corner towers, keep and a wooden gate.
// Walls block riders and blows. The gate stays shut until the attackers break it down.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CASTLE_GATE_HP = 100;
// Courtyard layout on the arena field: the gate faces south (+z), the keep sits at the back.
export const CASTLE_LAYOUT = {
  frontZ: -18,
  backZ: -52,
  halfW: 22,
  gateHalf: 4,
  gateHeight: 4.2,
  gate: { x: 0, z: -18 },
};

// Solid blocks for movement and melee: curtain walls, gatehouse towers and the keep.
// The gap a catapult or a siege ramp breaks in the front wall (east of the gatehouse).
const BREACH_BOX = { x1: 11, x2: 17, z1: -19.2, z2: -16.8 };
const WALLS = [
  { x1: -22, x2: -4, z1: -19.2, z2: -16.8 }, // front wall, west of the gate
  { x1: 4, x2: 11, z1: -19.2, z2: -16.8 }, // front wall, east of the gate up to the breach
  { x1: 17, x2: 22, z1: -19.2, z2: -16.8 }, // front wall, east corner
  { x1: -23.2, x2: -20.8, z1: -53.2, z2: -16.8 }, // west wall
  { x1: 20.8, x2: 23.2, z1: -53.2, z2: -16.8 }, // east wall
  { x1: -23.2, x2: 23.2, z1: -53.2, z2: -50.8 }, // back wall
  { x1: 3.9, x2: 9.1, z1: -20.8, z2: -15.2 }, // gatehouse tower, east
  { x1: -9.1, x2: -3.9, z1: -20.8, z2: -15.2 }, // gatehouse tower, west
  { x1: -6.6, x2: 6.6, z1: -47, z2: -38.4 }, // keep
];
const GATE_BOX = { x1: -4, x2: 4, z1: -19, z2: -17 };

// Solid blocks that can stand between the player and the camera, with their heights above
// the castle base: curtain walls, gatehouse towers, the keep, corner towers and the keep
// tower. The gate, the breach plug and the lintel over the gateway are handled separately.
const CAMERA_BLOCKS = WALLS.map((b, i) => ({
  ...b, y1: 0,
  y2: i === 8 ? 9.1 : (i === 6 || i === 7) ? 9.8 : 5.5,
})).concat([
  { x1: -25.4, x2: -18.6, z1: -21.4, z2: -14.6, y1: 0, y2: 10.4 }, // corner towers
  { x1: 18.6, x2: 25.4, z1: -21.4, z2: -14.6, y1: 0, y2: 10.4 },
  { x1: -25.4, x2: -18.6, z1: -55.4, z2: -48.6, y1: 0, y2: 10.4 },
  { x1: 18.6, x2: 25.4, z1: -55.4, z2: -48.6, y1: 0, y2: 10.4 },
  { x1: -2.4, x2: 2.4, z1: -47.0, z2: -42.2, y1: 0, y2: 20.4 }, // tall tower on the keep
  { x1: -4.3, x2: 4.3, z1: -19.4, z2: -16.6, y1: 4.2, y2: 6.6 }, // lintel over the gateway
]);
const GATE_CAMERA_BOX = { ...GATE_BOX, y1: 0, y2: 4.4 };
const BREACH_CAMERA_BOX = { ...BREACH_BOX, y1: 0, y2: 5.2 };

// Where a line first enters a solid box: the fraction (0..1) of the line, or 1 when it misses.
function rayBoxT(ox, oy, oz, dx, dy, dz, b) {
  let t0 = 0;
  let t1 = 1;
  const slabs = [
    [ox, dx, b.x1, b.x2],
    [oy, dy, b.y1, b.y2],
    [oz, dz, b.z1, b.z2],
  ];
  for (const [o, d, lo, hi] of slabs) {
    if (Math.abs(d) < 1e-9) {
      if (o < lo || o > hi) return 1;
      continue;
    }
    let near = (lo - o) / d;
    let far = (hi - o) / d;
    if (near > far) {
      const tmp = near;
      near = far;
      far = tmp;
    }
    if (near > t0) t0 = near;
    if (far < t1) t1 = far;
    if (t0 > t1) return 1;
  }
  return t0;
}

function flagTexture(f) {
  const c = document.createElement('canvas');
  c.width = 96;
  c.height = 60;
  const g = c.getContext('2d');
  const color = (f && f.color) || '#b62d2a';
  const deep = (f && f.deep) || '#1c1a1e';
  g.fillStyle = color;
  g.fillRect(0, 0, 96, 60);
  g.strokeStyle = deep;
  g.lineWidth = 5;
  g.strokeRect(4, 4, 88, 52);
  g.fillStyle = deep;
  const emblem = f && f.emblem;
  if (emblem === 'raven') {
    g.beginPath();
    g.moveTo(48, 30); g.lineTo(18, 14); g.lineTo(38, 31); g.lineTo(26, 40); g.closePath(); g.fill();
    g.beginPath();
    g.moveTo(48, 30); g.lineTo(78, 14); g.lineTo(58, 31); g.lineTo(70, 40); g.closePath(); g.fill();
    g.beginPath(); g.ellipse(48, 35, 10, 8, 0, 0, 6.283); g.fill();
  } else if (emblem === 'kraken') {
    g.beginPath(); g.ellipse(48, 26, 10, 13, 0, 0, 6.283); g.fill();
    g.strokeStyle = deep;
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath(); g.moveTo(42, 36); g.bezierCurveTo(28, 42, 30, 50, 16, 48); g.stroke();
    g.beginPath(); g.moveTo(54, 36); g.bezierCurveTo(68, 42, 66, 50, 80, 48); g.stroke();
  } else {
    g.beginPath(); g.moveTo(22, 48); g.lineTo(48, 16); g.lineTo(74, 48); g.closePath(); g.fill();
    g.fillStyle = color;
    g.beginPath(); g.moveTo(38, 48); g.lineTo(48, 32); g.lineTo(58, 48); g.closePath(); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function gateTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 80;
  const g = c.getContext('2d');
  for (let i = 0; i < 8; i += 1) {
    g.fillStyle = i % 2 ? '#634326' : '#76522f';
    g.fillRect(i * 16, 0, 16, 80);
    g.fillStyle = 'rgba(0, 0, 0, 0.28)';
    g.fillRect(i * 16, 0, 2, 80);
  }
  g.fillStyle = '#33343a';
  g.fillRect(0, 13, 128, 8);
  g.fillRect(0, 59, 128, 8);
  g.fillStyle = '#8b8d94';
  for (let i = 0; i < 8; i += 1) {
    g.beginPath(); g.arc(i * 16 + 8, 17, 2.2, 0, 6.283); g.fill();
    g.beginPath(); g.arc(i * 16 + 8, 63, 2.2, 0, 6.283); g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Push a circle out of one solid box. Returns the new centre, or null when it does not touch.
function pushOut(px, pz, r, b) {
  const cx = Math.max(b.x1, Math.min(px, b.x2));
  const cz = Math.max(b.z1, Math.min(pz, b.z2));
  const dx = px - cx;
  const dz = pz - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return null;
  if (d2 > 0.000001) {
    const d = Math.sqrt(d2);
    return { x: cx + (dx / d) * r, z: cz + (dz / d) * r };
  }
  // Centre is inside the box: leave by the nearest face.
  const left = px - b.x1;
  const right = b.x2 - px;
  const top = pz - b.z1;
  const bottom = b.z2 - pz;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { x: b.x1 - r, z: pz };
  if (m === right) return { x: b.x2 + r, z: pz };
  if (m === top) return { x: px, z: b.z1 - r };
  return { x: px, z: b.z2 + r };
}

export function buildCastle(scene, faction, opts = {}) {
  const baseY = opts.baseY || 0;
  const group = new THREE.Group();
  group.position.y = baseY;
  const geos = {
    box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
    cyl: new THREE.CylinderGeometry(1, 1, 1, 12).toNonIndexed(),
    cone: new THREE.ConeGeometry(1, 1, 12).toNonIndexed(),
  };
  const matList = [];
  const M = (color) => {
    const m = new THREE.MeshLambertMaterial({ color });
    matList.push(m);
    return m;
  };
  const stone = M(0xb3ac9a);
  const stoneDark = M(0x8a8373);
  const stoneLight = M(0xc6bfab);
  const woodDark = M(0x4c3520);
  const iron = M(0x35363a);
  const dirt = M(0x9f9278);
  const roofMat = new THREE.MeshLambertMaterial({ color: (faction && faction.deep) || 0x4a3d33 });
  matList.push(roofMat);

  const specs = [];
  const add = (geo, mat, sx, sy, sz, x, y, z, ry = 0) => specs.push({ geo, mat, sx, sy, sz, x, y, z, ry });

  // Courtyard floor.
  add(geos.box, dirt, 43.6, 0.1, 33.6, 0, 0.05, -35);

  // Curtain walls. The front east wall is split around the breach gap at x 11..17.
  add(geos.box, stone, 18, 5.2, 2.4, -13, 2.6, -18);
  add(geos.box, stone, 7, 5.2, 2.4, 7.5, 2.6, -18);
  add(geos.box, stone, 5, 5.2, 2.4, 19.5, 2.6, -18);
  add(geos.box, stone, 2.4, 5.2, 36.4, -22, 2.6, -35);
  add(geos.box, stone, 2.4, 5.2, 36.4, 22, 2.6, -35);
  add(geos.box, stone, 46.4, 5.2, 2.4, 0, 2.6, -52);
  // Lighter stone walkway caps on top of the walls.
  add(geos.box, stoneLight, 18.6, 0.3, 3.0, -13, 5.32, -18);
  add(geos.box, stoneLight, 7.2, 0.3, 3.0, 7.5, 5.32, -18);
  add(geos.box, stoneLight, 5.2, 0.3, 3.0, 19.5, 5.32, -18);
  add(geos.box, stoneLight, 3.0, 0.3, 35.8, -22, 5.32, -35);
  add(geos.box, stoneLight, 3.0, 0.3, 35.8, 22, 5.32, -35);
  add(geos.box, stoneLight, 46.0, 0.3, 3.0, 0, 5.32, -52);

  // Battlements along every wall.
  for (let x = -20.8; x <= 20.9; x += 2.0) {
    if (x > -4.2 && x < 4.2) continue;
    add(geos.box, stoneDark, 1.0, 0.9, 0.45, x, 5.9, -17.05);
    add(geos.box, stoneDark, 1.0, 0.9, 0.45, x, 5.9, -18.95);
    add(geos.box, stoneDark, 1.0, 0.9, 0.45, x, 5.9, -50.95);
    add(geos.box, stoneDark, 1.0, 0.9, 0.45, x, 5.9, -53.05);
  }
  for (let z = -51.2; z <= -19.1; z += 2.0) {
    add(geos.box, stoneDark, 0.45, 0.9, 1.0, -21.05, 5.9, z);
    add(geos.box, stoneDark, 0.45, 0.9, 1.0, -22.95, 5.9, z);
    add(geos.box, stoneDark, 0.45, 0.9, 1.0, 21.05, 5.9, z);
    add(geos.box, stoneDark, 0.45, 0.9, 1.0, 22.95, 5.9, z);
  }

  // Corner towers.
  for (const [tx, tz] of [[-22, -18], [22, -18], [-22, -52], [22, -52]]) {
    add(geos.cyl, stone, 3.0, 9.5, 3.0, tx, 4.75, tz);
    add(geos.cyl, stoneDark, 3.45, 0.9, 3.45, tx, 9.95, tz);
    add(geos.cone, roofMat, 3.9, 3.2, 3.9, tx, 12.0, tz);
  }

  // Gatehouse towers, one on each side of the gate.
  for (const gx of [-6.5, 6.5]) {
    add(geos.cyl, stone, 2.6, 9.0, 2.6, gx, 4.5, -18);
    add(geos.cyl, stoneDark, 3.0, 0.8, 3.0, gx, 9.4, -18);
    add(geos.cone, roofMat, 3.3, 3.0, 3.3, gx, 11.3, -18);
    add(geos.box, iron, 0.32, 1.3, 0.2, gx, 5.6, -15.46);
  }
  // Stone lintel over the gateway and its battlements.
  add(geos.box, stone, 8.6, 1.5, 2.8, 0, 5.05, -18);
  for (const gx of [-3.2, -1.6, 0, 1.6, 3.2]) add(geos.box, stoneDark, 0.9, 0.8, 0.5, gx, 6.2, -17.0);

  // The keep at the back of the courtyard.
  add(geos.box, stone, 13.2, 8.5, 8.6, 0, 4.25, -42.7);
  add(geos.box, stoneDark, 14.2, 0.6, 9.6, 0, 8.8, -42.7);
  for (let x = -6.6; x <= 6.8; x += 1.65) {
    add(geos.box, stoneDark, 0.9, 0.75, 0.45, x, 9.45, -38.05);
    add(geos.box, stoneDark, 0.9, 0.75, 0.45, x, 9.45, -47.35);
  }
  for (let z = -46.4; z <= -39.0; z += 1.85) {
    add(geos.box, stoneDark, 0.45, 0.75, 0.9, -6.75, 9.45, z);
    add(geos.box, stoneDark, 0.45, 0.75, 0.9, 6.75, 9.45, z);
  }
  // Tall tower on the keep.
  add(geos.cyl, stone, 2.2, 16.0, 2.2, 0, 8.0, -44.6);
  add(geos.cyl, stoneDark, 2.6, 0.8, 2.6, 0, 16.4, -44.6);
  add(geos.cone, roofMat, 3.0, 3.4, 3.0, 0, 18.7, -44.6);
  // Door and arrow slits on the keep's south face.
  add(geos.box, woodDark, 1.8, 2.8, 0.2, 0, 1.4, -38.3);
  add(geos.box, iron, 0.35, 1.3, 0.16, -3.6, 4.9, -38.3);
  add(geos.box, iron, 0.35, 1.3, 0.16, 3.6, 4.9, -38.3);
  add(geos.box, iron, 0.35, 1.2, 0.16, -4.4, 6.9, -38.3);
  add(geos.box, iron, 0.35, 1.2, 0.16, 4.4, 6.9, -38.3);

  // Banners on the gatehouse towers and the keep tower.
  const banners = [
    { x: -6.5, y: 12.8, z: -18, w: 2.0, h: 1.1, poleH: 2.4 },
    { x: 6.5, y: 12.8, z: -18, w: 2.0, h: 1.1, poleH: 2.4 },
    { x: 0, y: 20.4, z: -44.6, w: 3.0, h: 1.6, poleH: 3.0 },
  ];
  for (const b of banners) add(geos.box, woodDark, 0.12, b.poleH, 0.12, b.x, b.y + b.poleH / 2, b.z);

  // Merge every piece by material to keep the draw calls low.
  const buckets = new Map();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (const sp of specs) {
    const geo = sp.geo.clone();
    e.set(0, sp.ry, 0);
    q.setFromEuler(e);
    v.set(sp.x, sp.y, sp.z);
    s.set(sp.sx, sp.sy, sp.sz);
    m4.compose(v, q, s);
    geo.applyMatrix4(m4);
    let arr = buckets.get(sp.mat);
    if (!arr) {
      arr = [];
      buckets.set(sp.mat, arr);
    }
    arr.push(geo);
  }
  for (const [mat, arr] of buckets) {
    if (arr.length === 1) {
      group.add(new THREE.Mesh(arr[0], mat));
    } else {
      const merged = mergeGeometries(arr, false);
      if (merged) {
        group.add(new THREE.Mesh(merged, mat));
        for (const g of arr) g.dispose();
      } else {
        for (const g of arr) group.add(new THREE.Mesh(g, mat));
      }
    }
  }
  for (const g of Object.values(geos)) g.dispose();

  // Cloth banners that wave in the wind.
  const flagTex = flagTexture(faction);
  const flagMat = new THREE.MeshLambertMaterial({ map: flagTex, side: THREE.DoubleSide });
  matList.push(flagMat);
  const flagPivots = [];
  for (const b of banners) {
    const pivot = new THREE.Group();
    pivot.position.set(b.x, b.y + b.poleH - b.h / 2 - 0.1, b.z);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(b.w, b.h), flagMat);
    cloth.position.x = b.w / 2;
    pivot.add(cloth);
    group.add(pivot);
    flagPivots.push(pivot);
  }

  // The wooden gate, hung from a hinge at the top of the opening.
  const gateTex = gateTexture();
  const gateMat = new THREE.MeshLambertMaterial({ map: gateTex });
  matList.push(gateMat);
  const gatePivot = new THREE.Group();
  gatePivot.position.set(CASTLE_LAYOUT.gate.x, CASTLE_LAYOUT.gateHeight, CASTLE_LAYOUT.gate.z);
  const gateMesh = new THREE.Mesh(new THREE.BoxGeometry(7.9, CASTLE_LAYOUT.gateHeight, 0.45), gateMat);
  gateMesh.position.y = -CASTLE_LAYOUT.gateHeight / 2;
  gatePivot.add(gateMesh);
  group.add(gatePivot);

  // The wall plug that stands in the breach gap until a catapult or ramp breaks it.
  const breachMat = new THREE.MeshLambertMaterial({ color: 0xa9a28f });
  matList.push(breachMat);
  const breachMesh = new THREE.Mesh(new THREE.BoxGeometry(6, 5.2, 2.4), breachMat);
  breachMesh.position.set(14, 2.6, -18);
  group.add(breachMesh);
  const rubbleMat = new THREE.MeshLambertMaterial({ color: 0x8a8373, flatShading: true });
  matList.push(rubbleMat);
  const rubble = new THREE.Group();
  for (let i = 0; i < 7; i += 1) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (i % 3) * 0.22, 0), rubbleMat);
    r.position.set(11.5 + (i * 0.9) % 5, 0.35 + (i % 2) * 0.25, -17.4 + (i % 3) * 0.5);
    r.rotation.set(i, i * 0.7, i * 0.3);
    rubble.add(r);
  }
  rubble.visible = false;
  group.add(rubble);

  scene.add(group);
  const walls = WALLS.map((b) => ({ ...b }));

  const castle = {
    group,
    baseY,
    gateOpen: false,
    gateFall: 0,
    breached: false,
    // A docked siege ramp lets troops climb over the wall at the breach gap. The wall
    // and its plug stay standing.
    rampOpen: false,

    // Break a gap in the front wall (catapult).
    breach() {
      if (this.breached) return;
      this.breached = true;
      breachMesh.visible = false;
      rubble.visible = true;
    },

    // Open the climb lane over the wall for a docked siege ramp, without breaking the wall.
    openRamp() {
      this.rampOpen = true;
    },

    // Keep a rider or soldier out of the walls, towers, keep, the wall plug and the shut gate.
    collide(pos, r) {
      for (let pass = 0; pass < 2; pass += 1) {
        for (const b of walls) {
          const out = pushOut(pos.x, pos.z, r, b);
          if (out) {
            pos.x = out.x;
            pos.z = out.z;
          }
        }
        if (!this.breached && !this.rampOpen) {
          const out = pushOut(pos.x, pos.z, r, BREACH_BOX);
          if (out) {
            pos.x = out.x;
            pos.z = out.z;
          }
        }
        if (!this.gateOpen) {
          const out = pushOut(pos.x, pos.z, r, GATE_BOX);
          if (out) {
            pos.x = out.x;
            pos.z = out.z;
          }
        }
      }
    },

    // True when a straight line between two fighters crosses a wall or the shut gate.
    blockedLine(x1, z1, x2, z2) {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const len = Math.hypot(dx, dz);
      const steps = Math.max(1, Math.ceil(len / 0.4));
      for (let i = 1; i < steps; i += 1) {
        const t = i / steps;
        const x = x1 + dx * t;
        const z = z1 + dz * t;
        for (const b of walls) {
          if (x > b.x1 + 0.12 && x < b.x2 - 0.12 && z > b.z1 + 0.12 && z < b.z2 - 0.12) return true;
        }
        if (!this.breached && !this.rampOpen && x > BREACH_BOX.x1 + 0.12 && x < BREACH_BOX.x2 - 0.12 && z > BREACH_BOX.z1 + 0.12 && z < BREACH_BOX.z2 - 0.12) return true;
        if (!this.gateOpen && x > GATE_BOX.x1 && x < GATE_BOX.x2 && z > GATE_BOX.z1 && z < GATE_BOX.z2) return true;
      }
      return false;
    },

    // The part of the line from the player to the camera that stays clear of the castle:
    // the fraction (0..1) before the line first meets a wall, the keep or a tower.
    cameraClip(ax, ay, az, bx, by, bz) {
      const oy = ay - baseY;
      const dx = bx - ax;
      const dy = by - ay;
      const dz = bz - az;
      let best = 1;
      const test = (b) => {
        const t = rayBoxT(ax, oy, az, dx, dy, dz, b);
        if (t < best) best = t;
      };
      for (const b of CAMERA_BLOCKS) test(b);
      if (!this.breached && !this.rampOpen) test(BREACH_CAMERA_BOX);
      if (!this.gateOpen) test(GATE_CAMERA_BOX);
      return best;
    },

    // Inside the courtyard (walls included).
    inside(x, z) {
      return x > -20.8 && x < 20.8 && z > -50.8 && z < -19.2;
    },

    // A defender inside the castle cannot run away: he has nowhere to go.
    fleeTarget(x, z) {
      return this.inside(x, z) ? false : null;
    },

    openGate() {
      if (this.gateOpen) return;
      this.gateOpen = true;
      this.gateFall = 0;
    },

    update(dt, time) {
      for (let i = 0; i < flagPivots.length; i += 1) {
        flagPivots[i].rotation.y = Math.sin((time || 0) * 2.1 + i * 1.3) * 0.35;
      }
      if (this.gateOpen && this.gateFall < 1) {
        this.gateFall = Math.min(1, this.gateFall + dt * 2.4);
        const k = 1 - Math.pow(1 - this.gateFall, 2.2);
        gatePivot.rotation.x = -1.45 * k;
      }
    },

    dispose() {
      group.traverse((obj) => {
        if (obj.geometry) obj.geometry.dispose();
      });
      for (const m of matList) m.dispose();
      if (flagTex) flagTex.dispose();
      if (gateTex) gateTex.dispose();
    },
  };
  return castle;
}

// Battlefield terrain. Atland castles stand behind a moat with a bridge; Azarath castles
// stand on a steep hill with a long climb up to the gate. Grey castles sit on flat ground.
export function buildTerrain(scene, type) {
  if (type === 'moat') {
    const group = new THREE.Group();
    const waterMat = new THREE.MeshLambertMaterial({ color: 0x3f7fa3 });
    const water = new THREE.Mesh(new THREE.PlaneGeometry(68, 9), waterMat);
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.05, -10.5);
    group.add(water);
    const bankMat = new THREE.MeshLambertMaterial({ color: 0xb5a47e });
    for (const z of [-5.6, -15.4]) {
      const bank = new THREE.Mesh(new THREE.BoxGeometry(68, 0.18, 0.7), bankMat);
      bank.position.set(0, 0.09, z);
      group.add(bank);
    }
    const plankMat = new THREE.MeshLambertMaterial({ color: 0x7a5a36 });
    for (let i = 0; i < 9; i += 1) {
      const plank = new THREE.Mesh(new THREE.BoxGeometry(8, 0.14, 1.0), plankMat);
      plank.position.set(0, 0.15, -15.2 + i * 1.2);
      group.add(plank);
    }
    const railMat = new THREE.MeshLambertMaterial({ color: 0x5a4028 });
    for (const x of [-3.9, 3.9]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.9, 10), railMat);
      rail.position.set(x, 0.6, -10.5);
      group.add(rail);
    }
    scene.add(group);
    const boxes = [
      { x1: -34, x2: -4.2, z1: -15, z2: -6 },
      { x1: 4.2, x2: 34, z1: -15, z2: -6 },
    ];
    return {
      type, baseY: 0,
      groundY: () => 0,
      speedMul: () => 1,
      // Units at the water's edge slide along the bank to the bridge, then cross it.
      collide(pos, r) {
        if (pos.z > -16 && pos.z < -4.6 && Math.abs(pos.x) > 3.5 - r && Math.abs(pos.x) < 34) {
          const target = Math.max(0, 3.5 - r) * Math.sign(pos.x);
          const dx = target - pos.x;
          pos.x += Math.max(-0.25, Math.min(0.25, dx));
        }
        for (const b of boxes) {
          const out = pushOut(pos.x, pos.z, r, b);
          if (out) {
            pos.x = out.x;
            pos.z = out.z;
          }
        }
      },
      blockedLine(x1, z1, x2, z2) {
        const dx = x2 - x1;
        const dz = z2 - z1;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.5));
        for (let i = 1; i < steps; i += 1) {
          const t = i / steps;
          const x = x1 + dx * t;
          const z = z1 + dz * t;
          for (const b of boxes) if (x > b.x1 && x < b.x2 && z > b.z1 && z < b.z2) return true;
        }
        return false;
      },
      update() {},
      dispose() {
        scene.remove(group);
        group.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      },
    };
  }
  if (type === 'mountain') {
    const H = 3.2; // height of the plateau the castle stands on
    const TOP_Z = -8; // the plateau starts here
    const BASE_Z = 16; // the steep climb starts here
    const group = new THREE.Group();
    const rockMat = new THREE.MeshLambertMaterial({ color: 0x7d7466, flatShading: true });
    const grassMat = new THREE.MeshLambertMaterial({ color: 0x6f8a50 });
    const slopeLen = Math.hypot(BASE_Z - TOP_Z, H);
    const slope = new THREE.Mesh(new THREE.BoxGeometry(300, 0.5, slopeLen), grassMat);
    slope.position.set(0, H / 2 - 0.25, (BASE_Z + TOP_Z) / 2);
    slope.rotation.x = Math.atan2(H, BASE_Z - TOP_Z);
    group.add(slope);
    const plateau = new THREE.Mesh(new THREE.BoxGeometry(300, H, 140), rockMat);
    plateau.position.set(0, H / 2 - 0.1, -78);
    group.add(plateau);
    scene.add(group);
    return {
      type, baseY: H,
      groundY(x, z) {
        if (z >= BASE_Z) return 0;
        if (z <= TOP_Z) return H;
        return H * ((BASE_Z - z) / (BASE_Z - TOP_Z));
      },
      speedMul(x, z) {
        return z < BASE_Z && z > TOP_Z ? 0.62 : 1;
      },
      collide() {},
      blockedLine: () => false,
      update() {},
      dispose() {
        scene.remove(group);
        group.traverse((o) => {
          if (o.geometry) o.geometry.dispose();
          if (o.material) o.material.dispose();
        });
      },
    };
  }
  return {
    type: 'none', baseY: 0, groundY: () => 0, speedMul: () => 1,
    collide() {}, blockedLine: () => false, update() {}, dispose() {},
  };
}

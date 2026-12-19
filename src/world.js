// Arena scenery: sky, grass, worn fighting ground, palisade, banners, trees, rocks, hills, clouds.
import * as THREE from 'three';

export const FENCE_RADIUS = 152;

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

function grassTexture(rand) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#6f8d42';
  g.fillRect(0, 0, 256, 256);
  const colors = ['rgba(124,152,74,0.32)', 'rgba(86,112,50,0.32)', 'rgba(142,162,86,0.26)', 'rgba(102,130,58,0.3)'];
  for (let i = 0; i < 420; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 3 + rand() * 14;
    g.fillStyle = colors[(rand() * colors.length) | 0];
    for (const ox of [0, -256, 256]) {
      for (const oy of [0, -256, 256]) {
        g.beginPath();
        g.ellipse(x + ox, y + oy, r, r * (0.5 + rand() * 0.6), rand() * 3.14, 0, 6.283);
        g.fill();
      }
    }
  }
  // short grass strokes
  for (let i = 0; i < 900; i += 1) {
    const x = rand() * 256;
    const y = rand() * 256;
    g.strokeStyle = rand() > 0.5 ? 'rgba(150,175,95,0.35)' : 'rgba(72,98,44,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 4, y - 3 - rand() * 4);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function arenaTexture(rand) {
  // 1024 px covers the whole arena; the worn dirt fades out at the rim.
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const base = g.createRadialGradient(cx, cy, 40, cx, cy, 500);
  base.addColorStop(0, 'rgba(172,152,98,0.5)');
  base.addColorStop(0.5, 'rgba(152,144,92,0.4)');
  base.addColorStop(0.86, 'rgba(136,120,78,0.46)');
  base.addColorStop(1, 'rgba(110,94,62,0)');
  g.fillStyle = base;
  g.beginPath();
  g.arc(cx, cy, 512, 0, 6.283);
  g.fill();

  // Worn dirt blotches, denser near the middle and along the fighting line.
  for (let i = 0; i < 300; i += 1) {
    const a = rand() * 6.283;
    const rad = Math.sqrt(rand()) * 470;
    const x = cx + Math.cos(a) * rad;
    const y = cy + Math.sin(a) * rad;
    const r = 8 + rand() * 46;
    const roll = rand();
    g.fillStyle =
      roll < 0.45
        ? 'rgba(126,104,70,0.16)'
        : roll < 0.8
          ? 'rgba(164,152,100,0.15)'
          : 'rgba(92,96,54,0.15)';
    g.beginPath();
    g.ellipse(x, y, r, r * (0.4 + rand() * 0.5), rand() * 3.14, 0, 6.283);
    g.fill();
  }

  // Trampled centre.
  const centre = g.createRadialGradient(cx, cy, 0, cx, cy, 150);
  centre.addColorStop(0, 'rgba(138,112,76,0.35)');
  centre.addColorStop(1, 'rgba(138,112,76,0)');
  g.fillStyle = centre;
  g.beginPath();
  g.arc(cx, cy, 150, 0, 6.283);
  g.fill();

  // Soft fade at the rim so the overlay blends into the grass.
  g.globalCompositeOperation = 'destination-out';
  const fade = g.createRadialGradient(cx, cy, 440, cx, cy, 512);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = fade;
  g.beginPath();
  g.arc(cx, cy, 512, 0, 6.283);
  g.fill();
  g.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

export function createWorld(scene) {
  const rand = makeRng(1337);
  const horizon = new THREE.Color(0xd9cdb2);
  scene.fog = new THREE.Fog(horizon, 115, 470);

  // Sky dome
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(750, 24, 16),
    new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide, fog: false, depthWrite: false })
  );
  scene.add(sky);

  // Lights
  scene.add(new THREE.HemisphereLight(0xdce9ff, 0x7d6a45, 1.45));
  const sun = new THREE.DirectionalLight(0xfff0d2, 2.5);
  sun.position.set(-70, 95, 45);
  scene.add(sun);

  // Ground: tiled grass
  const grass = grassTexture(rand);
  grass.repeat.set(90, 90);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(620, 72),
    new THREE.MeshLambertMaterial({ map: grass })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  // Worn fighting ground overlay
  const arena = new THREE.Mesh(
    new THREE.CircleGeometry(FENCE_RADIUS + 5, 72),
    new THREE.MeshLambertMaterial({ map: arenaTexture(rand), transparent: true, depthWrite: false })
  );
  arena.rotation.x = -Math.PI / 2;
  arena.position.y = 0.03;
  scene.add(arena);

  // ----- Palisade around the arena -----
  const R = FENCE_RADIUS;
  const postCount = 96;
  const step = (Math.PI * 2) / postCount;
  const wood = new THREE.MeshLambertMaterial({ color: 0x5c4126 });
  const woodDark = new THREE.MeshLambertMaterial({ color: 0x46311d });

  const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.28, 2.3, 0.28), wood, postCount);
  const railLen = 2 * R * Math.sin(step / 2) + 0.15;
  const railGeo = new THREE.BoxGeometry(railLen, 0.13, 0.13);
  const railMid = new THREE.InstancedMesh(railGeo, woodDark, postCount);
  const railLow = new THREE.InstancedMesh(railGeo, woodDark, postCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < postCount; i += 1) {
    const a = i * step;
    dummy.position.set(Math.sin(a) * R, 1.15, Math.cos(a) * R);
    dummy.rotation.set(0, a, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postMesh.setMatrixAt(i, dummy.matrix);

    const mid = a + step / 2;
    const rr = R * Math.cos(step / 2);
    for (const [mesh, y] of [[railMid, 1.45], [railLow, 0.8]]) {
      dummy.position.set(Math.sin(mid) * rr, y, Math.cos(mid) * rr);
      dummy.rotation.set(0, mid, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
  }
  postMesh.instanceMatrix.needsUpdate = true;
  railMid.instanceMatrix.needsUpdate = true;
  railLow.instanceMatrix.needsUpdate = true;
  scene.add(postMesh, railMid, railLow);

  // ----- Banners (steel gray for The Grey on the +Z side, red on the -Z side) -----
  const cloths = [];
  const greyCloth = new THREE.MeshLambertMaterial({ color: 0x868d95, side: THREE.DoubleSide });
  const redCloth = new THREE.MeshLambertMaterial({ color: 0xb8452f, side: THREE.DoubleSide });
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
  const bannerCount = 16;
  for (let i = 0; i < bannerCount; i += 1) {
    const a = (i / bannerCount) * Math.PI * 2 + 0.26;
    const x = Math.sin(a) * (R + 1.2);
    const z = Math.cos(a) * (R + 1.2);
    const holder = new THREE.Group();
    holder.position.set(x, 0, z);
    holder.rotation.y = a;
    scene.add(holder);

    const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 6.6, 0.16), poleMat);
    pole.position.y = 3.3;
    holder.add(pole);

    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.95, 0.12, 0.12), poleMat);
    bar.position.set(0.85, 6.25, 0);
    holder.add(bar);

    const cloth = new THREE.Mesh(
      new THREE.PlaneGeometry(1.6, 2.4),
      z >= 0 ? greyCloth : redCloth
    );
    cloth.position.set(0.9, 5.0, 0);
    cloth.rotation.y = 0.5;
    cloth.userData.phase = i * 1.7;
    cloth.userData.baseX = 0.9;
    holder.add(cloth);
    cloths.push(cloth);
  }

  // ----- Trees (instanced) -----
  const treeRand = makeRng(4242);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x35592f });
  const leafMat = new THREE.MeshLambertMaterial({ color: 0x4d6d31 });
  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.28, 1, 6);
  const coneGeo = new THREE.ConeGeometry(1, 1, 7);
  const icoGeo = new THREE.IcosahedronGeometry(1, 0);
  const treeCount = 72;
  const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const pineLow = new THREE.InstancedMesh(coneGeo, pineMat, treeCount);
  const pineHigh = new THREE.InstancedMesh(coneGeo, pineMat, treeCount);
  const leafInst = new THREE.InstancedMesh(icoGeo, leafMat, treeCount);
  let pineN = 0;
  let leafN = 0;
  for (let i = 0; i < treeCount; i += 1) {
    const a = treeRand() * Math.PI * 2;
    const rad = 162 + treeRand() * 62;
    const x = Math.sin(a) * rad;
    const z = Math.cos(a) * rad;
    const isPine = treeRand() > 0.4;
    const h = isPine ? 6 + treeRand() * 4.5 : 5 + treeRand() * 3.5;

    dummy.position.set(x, h * 0.22, z);
    dummy.rotation.set(0, treeRand() * 6, 0);
    dummy.scale.set(1, h * 0.44, 1);
    dummy.updateMatrix();
    trunkInst.setMatrixAt(i, dummy.matrix);

    if (isPine) {
      dummy.position.set(x, h * 0.55, z);
      dummy.rotation.set(0, treeRand() * 6, 0);
      dummy.scale.set(h * 0.36, h * 0.62, h * 0.36);
      dummy.updateMatrix();
      pineLow.setMatrixAt(pineN, dummy.matrix);

      dummy.position.set(x, h * 0.88, z);
      dummy.scale.set(h * 0.25, h * 0.5, h * 0.25);
      dummy.updateMatrix();
      pineHigh.setMatrixAt(pineN, dummy.matrix);
      pineN += 1;
    } else {
      dummy.position.set(x, h * 0.78, z);
      dummy.rotation.set(treeRand(), treeRand() * 6, treeRand());
      dummy.scale.set(h * 0.36, h * 0.4, h * 0.36);
      dummy.updateMatrix();
      leafInst.setMatrixAt(leafN, dummy.matrix);
      leafN += 1;
    }
  }
  pineLow.count = pineN;
  pineHigh.count = pineN;
  leafInst.count = leafN;
  for (const mesh of [trunkInst, pineLow, pineHigh, leafInst]) {
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  }

  // ----- Rocks (instanced) -----
  const rockMat = new THREE.MeshLambertMaterial({ color: 0x8a877c, flatShading: true });
  const rockCount = 46;
  const rocks = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), rockMat, rockCount);
  for (let i = 0; i < rockCount; i += 1) {
    const a = rand() * Math.PI * 2;
    const rad = 160 + rand() * 46;
    const s = 0.5 + rand() * 1.8;
    dummy.position.set(Math.sin(a) * rad, s * 0.3, Math.cos(a) * rad);
    dummy.rotation.set(rand() * 3, rand() * 6, rand() * 3);
    dummy.scale.set(s * (0.8 + rand() * 0.7), s * 0.65, s * (0.8 + rand() * 0.7));
    dummy.updateMatrix();
    rocks.setMatrixAt(i, dummy.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;
  scene.add(rocks);

  // ----- Distant hills (instanced cones, softened by fog) -----
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x6f8a66, flatShading: true });
  const hillCount = 18;
  const hills = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 1, 7), hillMat, hillCount);
  for (let i = 0; i < hillCount; i += 1) {
    const a = (i / hillCount) * Math.PI * 2 + rand() * 0.2;
    const rad = 305 + rand() * 115;
    const w = 75 + rand() * 65;
    const h = 30 + rand() * 34;
    dummy.position.set(Math.sin(a) * rad, h / 2 - 2, Math.cos(a) * rad);
    dummy.rotation.set(0, rand() * 6, 0);
    dummy.scale.set(w, h, w * (0.75 + rand() * 0.5));
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);
  }
  hills.instanceMatrix.needsUpdate = true;
  scene.add(hills);

  // ----- Clouds (instanced, drift slowly) -----
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xfff6e6, transparent: true, opacity: 0.82, fog: false, depthWrite: false });
  const cloudCount = 12;
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudMat, cloudCount);
  const cloudSeeds = [];
  for (let i = 0; i < cloudCount; i += 1) {
    const a = (i / cloudCount) * Math.PI * 2 + rand() * 0.5;
    const rad = 190 + rand() * 380;
    cloudSeeds.push({ a, rad, y: 78 + rand() * 45, sx: 20 + rand() * 26, sy: 4 + rand() * 4, sz: 10 + rand() * 14 });
  }
  const placeClouds = (t) => {
    for (let i = 0; i < cloudCount; i += 1) {
      const cs = cloudSeeds[i];
      const a = cs.a + t * 0.006;
      dummy.position.set(Math.sin(a) * cs.rad, cs.y, Math.cos(a) * cs.rad);
      dummy.rotation.set(0, a, 0);
      dummy.scale.set(cs.sx, cs.sy, cs.sz);
      dummy.updateMatrix();
      clouds.setMatrixAt(i, dummy.matrix);
    }
    clouds.instanceMatrix.needsUpdate = true;
  };
  placeClouds(0);
  scene.add(clouds);

  return {
    update(dt, time) {
      for (const cloth of cloths) {
        cloth.rotation.y = 0.5 + Math.sin(time * 1.7 + cloth.userData.phase) * 0.22;
        cloth.position.x = cloth.userData.baseX + Math.sin(time * 2.3 + cloth.userData.phase) * 0.04;
      }
      placeClouds(time);
    },
  };
}

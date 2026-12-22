// Named character models. Each king, lady, lord and captain has a free CC0 character
// model from Mint (https://mint.gg). The files live in public/models/characters and are
// shrunk to a 512 px colour map by tools/optimize_char_glb.py.
//
// The models are shown in the talk panel (a small turning view) and ride on the war party
// horses on the campaign map. Battle soldiers use the fast built-in models in models.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = `${import.meta.env.BASE_URL}models/characters/`;

// id -> the Mint model it comes from. The name is the source page title on mint.gg.
export const CHAR_MODELS = {
  owen: { mint: 'king-in-royal-robes', title: 'King in Royal Robes' },
  noah: { mint: 'medieval-knight-character', title: 'Medieval Knight Character' },
  amin: { mint: 'medieval-turkish-warrior', title: 'Medieval Turkish Warrior' },
  aldric: { mint: 'fantasy-paladin-character', title: 'Fantasy Paladin Character' },
  poseidus: { mint: 'roman-emperor-character', title: 'Roman Emperor Character' },
  thalassa: { mint: 'fantasy-queen-character', title: 'Fantasy Queen Character' },
  nikos: { mint: 'spartan-hoplite-warrior', title: 'Spartan Hoplite Warrior' },
  thaleia: { mint: 'valkyrie-warrior', title: 'Valkyrie Warrior' },
  brannoc: { mint: 'medieval-archer-character', title: 'Medieval Archer Character' },
  nereus: { mint: 'low-poly-knight', title: 'Low Poly Knight' },
  trigosi: { mint: 'low-poly-medieval-king', title: 'Low-Poly Medieval King' },
  vespera: { mint: 'low-poly-queen', title: 'Low Poly Queen' },
  vasko: { mint: 'barbarian-warrior-character', title: 'Barbarian Warrior Character' },
  drago: { mint: 'stylized-warrior-character', title: 'Stylized Warrior Character' },
  ulric: { mint: 'viking-warrior-character', title: 'Viking Warrior Character' },
  kael: { mint: 'fantasy-warrior-character', title: 'Fantasy Warrior Character' },
  tariq: { mint: 'indian-maharaja-king', title: 'Indian Maharaja King' },
  amira: { mint: 'indian-maharani-queen', title: 'Indian Maharani Queen' },
  rashid: { mint: 'ottoman-janissary-soldier', title: 'Ottoman Janissary Soldier' },
  jamil: { mint: 'arabian-warrior-character', title: 'Arabian Warrior Character' },
  hakim: { mint: 'mongol-warrior', title: 'Mongol Warrior' },
  zahir: { mint: 'ancient-persian-warrior', title: 'Ancient Persian Warrior' },
  // Sylvanor and Normark reuse models from the shared set (the `file` key names the .glb
  // that already ships in public/models/characters).
  edric: { file: 'trigosi', mint: 'low-poly-medieval-king', title: 'Low-Poly Medieval King' },
  maerwyn: { file: 'vespera', mint: 'low-poly-queen', title: 'Low Poly Queen' },
  roderick: { file: 'brannoc', mint: 'medieval-archer-character', title: 'Medieval Archer Character' },
  elowen: { file: 'thaleia', mint: 'valkyrie-warrior', title: 'Valkyrie Warrior' },
  bracken: { file: 'jamil', mint: 'arabian-warrior-character', title: 'Arabian Warrior Character' },
  aldous: { file: 'nereus', mint: 'low-poly-knight', title: 'Low Poly Knight' },
  harald: { file: 'aldric', mint: 'fantasy-paladin-character', title: 'Fantasy Paladin Character' },
  sigrun: { file: 'thalassa', mint: 'fantasy-queen-character', title: 'Fantasy Queen Character' },
  soren: { file: 'rashid', mint: 'ottoman-janissary-soldier', title: 'Ottoman Janissary Soldier' },
  ingrid: { file: 'vespera', mint: 'low-poly-queen', title: 'Low Poly Queen' },
  vidar: { file: 'hakim', mint: 'mongol-warrior', title: 'Mongol Warrior' },
  haldor: { file: 'kael', mint: 'fantasy-warrior-character', title: 'Fantasy Warrior Character' },
};

const loader = new GLTFLoader();
const templates = new Map(); // charId -> Promise<THREE.Group> (shared geometry)
const failed = new Set();

export function charModelUrl(charId) {
  const m = CHAR_MODELS[charId];
  return `${BASE}${m && m.file ? m.file : charId}.glb`;
}

export function charModelSource(charId) {
  const m = CHAR_MODELS[charId];
  return m ? `https://mint.gg/free-3d-models/${m.mint}` : '';
}

// Load the shared template for one character. Models stay cached for the whole session.
function loadTemplate(charId) {
  if (!CHAR_MODELS[charId] || failed.has(charId)) return Promise.reject(new Error(`No model for ${charId}`));
  if (!templates.has(charId)) {
    const p = loader.loadAsync(charModelUrl(charId)).then((gltf) => {
      const tpl = gltf.scene;
      tpl.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) {
          // Keep the figures matte so they read well under the warm game lights.
          if (m.isMeshStandardMaterial) {
            m.metalness = Math.min(m.metalness ?? 0, 0.15);
            m.roughness = Math.max(m.roughness ?? 0.8, 0.72);
          }
        }
      });
      return tpl;
    }).catch((err) => {
      failed.add(charId);
      console.warn(`Character model ${charId} failed to load`, err);
      throw err;
    });
    templates.set(charId, p);
  }
  return templates.get(charId);
}

// A fresh copy of one character, standing on y = 0, centred on x/z, `height` units tall.
export function makeFigure(charId, height = 2) {
  return loadTemplate(charId).then((tpl) => {
    const inner = tpl.clone(true);
    const body = new THREE.Group();
    body.add(inner);
    inner.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(inner);
    const size = new THREE.Vector3();
    box.getSize(size);
    const s = height / Math.max(0.001, size.y);
    inner.position.set(-((box.min.x + box.max.x) / 2) * s, -box.min.y * s, -((box.min.z + box.max.z) / 2) * s);
    inner.scale.setScalar(s);
    inner.updateMatrixWorld(true);
    return body;
  });
}

// Put a character model on the saddle of a makeMounted() horse. The horse model must be
// built with { noRider: true }.
export function attachRiderFigure(horseModel, charId, opts = {}) {
  const seat = horseModel.seatRoot || horseModel.root;
  return makeFigure(charId, opts.height || 1.26).then((fig) => {
    fig.position.set(opts.x || 0, opts.y != null ? opts.y : 0.1, opts.z || 0);
    fig.rotation.y = opts.yaw || 0;
    seat.add(fig);
    horseModel.figure = fig;
    return fig;
  }).catch(() => null);
}

// Small turning 3D view used in the talk panel. It owns its own WebGL canvas so the main
// game renderer keeps drawing the map behind the overlay.
export class CharacterPreview {
  constructor(canvas) {
    this.canvas = canvas;
    this.id = null;
    this.seq = 0;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.figure = null;
    this.raf = 0;
    this.last = 0;
    this.clock = 0;
    this.spin = 0.55;
    this.loaded = null;
  }

  _init() {
    if (this.renderer) return;
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setClearColor(0x000000, 0);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(33, 190 / 230, 0.1, 40);
    this.camera.position.set(0, 1.12, 4.55);
    this.camera.lookAt(0, 1.0, 0);
    const hemi = new THREE.HemisphereLight(0xfff2d9, 0x4d3a29, 2.1);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff4e2, 2.5);
    key.position.set(2.4, 4.2, 3.6);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xb9d0ff, 0.85);
    fill.position.set(-3.2, 2.2, -2.4);
    this.scene.add(fill);
    const rim = new THREE.DirectionalLight(0xffd9a0, 0.8);
    rim.position.set(-1.2, 3.0, -3.6);
    this.scene.add(rim);
    // Soft oval shadow under the feet.
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.62, 28),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.scale.set(1, 0.62, 1);
    shadow.position.y = 0.012;
    this.shadow = shadow;
    this.scene.add(shadow);
  }

  resize() {
    if (!this.renderer) return;
    const w = Math.max(1, this.canvas.clientWidth || 190);
    const h = Math.max(1, this.canvas.clientHeight || 230);
    const size = new THREE.Vector2();
    this.renderer.getSize(size);
    if (size.x !== w || size.y !== h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
  }

  show(charId) {
    if (!charId) { this.hide(); return; }
    if (this.id === charId) return;
    this._init();
    this.id = charId;
    const seq = ++this.seq;
    this.clock = 0;
    if (this.figure) {
      this.scene.remove(this.figure);
      this.figure = null;
    }
    this.resize();
    this.loaded = makeFigure(charId, 2.0).then((fig) => {
      if (seq !== this.seq || this.id !== charId) return;
      this.figure = fig;
      this.scene.add(fig);
    }).catch(() => {});
    this._start();
  }

  hide() {
    this.id = null;
    this.seq += 1;
    this._stop();
  }

  _start() {
    if (this.raf) return;
    this.last = performance.now();
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      if (!this.id) { this._stop(); return; }
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.clock += dt;
      if (this.figure) {
        // Turn slowly, starting at a three-quarter view.
        this.figure.rotation.y = 0.45 + this.clock * this.spin;
        this.shadow.rotation.z = 0;
      }
      this.resize();
      this.renderer.render(this.scene, this.camera);
    };
    this.raf = requestAnimationFrame(tick);
  }

  _stop() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }
}

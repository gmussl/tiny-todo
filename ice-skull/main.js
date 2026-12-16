import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildSkullGeometry } from './skull.js';

const canvas = document.getElementById('c');
const loading = document.getElementById('loading');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
camera.position.set(-1.4, 1.0, 7.2);

// Soft pastel backdrop: it is what the ice refracts, so it carries the "holo" colour.
function makeBackdrop() {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const g = c.getContext('2d');
  const base = g.createLinearGradient(0, 0, 0, 1024);
  base.addColorStop(0, '#f4f1ff');
  base.addColorStop(1, '#e6f0ff');
  g.fillStyle = base;
  g.fillRect(0, 0, 1024, 1024);
  const blob = (x, y, r, col) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(0, 0, 1024, 1024);
  };
  blob(200, 260, 380, 'rgba(255,140,225,0.60)');
  blob(820, 220, 340, 'rgba(120,200,255,0.65)');
  blob(520, 760, 420, 'rgba(170,130,255,0.60)');
  blob(900, 820, 280, 'rgba(255,215,140,0.55)');
  blob(120, 880, 280, 'rgba(110,255,220,0.40)');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
scene.background = makeBackdrop();

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 1.1;

// Coloured rim lights for the prismatic edge glints.
[[0xff6fd8, -4, 2, 3], [0x6fd0ff, 4, 1, 2], [0xffe08a, 0, 4, -3]].forEach(([col, x, y, z]) => {
  const l = new THREE.PointLight(col, 40, 14, 2);
  l.position.set(x, y, z);
  scene.add(l);
});

// ---- Ice materials ----
const iceBase = {
  color: 0xffffff,
  transmission: 1,
  thickness: 1.1,
  ior: 1.31,
  roughness: 0.07,
  metalness: 0,
  dispersion: 0.8,
  attenuationColor: new THREE.Color(0xa8dcff),
  attenuationDistance: 1.8,
  clearcoat: 1,
  clearcoatRoughness: 0.04,
  iridescence: 0.5,
  iridescenceIOR: 1.35,
  iridescenceThicknessMinimum: 200,
  iridescenceThicknessMaximum: 600,
  specularIntensity: 1,
};
const iceMat = new THREE.MeshPhysicalMaterial(iceBase);
const frostMat = new THREE.MeshPhysicalMaterial({ ...iceBase, roughness: 0.28, thickness: 0.6 });

const sculpture = new THREE.Group();
scene.add(sculpture);

// Skull sits in its own group so we can pose it 3/4 like the reference.
const skull = new THREE.Group();
skull.rotation.set(0.05, -0.5, -0.04);
sculpture.add(skull);

function build() {
  const geo = buildSkullGeometry(0.02);
  skull.add(new THREE.Mesh(geo, iceMat));
  // Cloudy frozen core, like trapped air/frost inside real ice.
  const core = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
    color: 0xeaf6ff, roughness: 1, transparent: true, opacity: 0.2, depthWrite: false,
  }));
  core.scale.setScalar(0.82);
  core.position.set(0, 0.03, -0.02);
  skull.add(core);

  // Teeth: two rounded rows, each tooth faces outward along the arc.
  const toothGeo = new RoundedBoxGeometry(0.075, 0.1, 0.055, 3, 0.02);
  const row = (y, scale, from, to, n) => {
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / (n - 1);
      const w = 1 - 0.25 * Math.abs(a) / 1.3; // molars a touch smaller
      const t = new THREE.Mesh(toothGeo, frostMat);
      t.position.set(Math.sin(a) * 0.36, y, 0.5 + Math.cos(a) * 0.36);
      t.rotation.y = a;
      t.scale.set(w * scale, scale, scale);
      skull.add(t);
    }
  };
  row(-0.68, 1.0, -1.3, 1.3, 12);
  row(-0.81, 0.95, -1.25, 1.25, 12);
}

// ---- Ring around the skull ----
function makeRing(radius, tube, flat) {
  const g = new THREE.TorusGeometry(radius, tube, 28, 220);
  g.scale(1, 1, flat);
  return g;
}
const ring = new THREE.Mesh(makeRing(1.95, 0.075, 0.45), iceMat);
ring.rotation.set(1.12, 0.0, -0.26);
ring.position.set(0.05, -0.85, 0.15);
sculpture.add(ring);

// ---- Orbs ----
const floaters = [];
function orb(r, x, y, z, withRing = false) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), iceMat));
  if (withRing) {
    const rg = new THREE.Mesh(makeRing(r * 1.75, r * 0.07, 0.5), iceMat);
    rg.rotation.set(Math.PI / 2 - 0.35, 0, 0.18);
    g.add(rg);
  }
  sculpture.add(g);
  floaters.push({ g, y, phase: Math.random() * 6.28, speed: 0.5 + Math.random() * 0.5 });
}
orb(0.55, -2.0, 1.7, -0.6);
orb(0.14, 2.3, 1.45, -0.3);
orb(0.2, -2.35, -0.55, 0.1);
orb(0.4, 2.0, -1.55, 0.3, true);

// ---- Sparkles ----
function starTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.translate(64, 64);
  const glow = g.createRadialGradient(0, 0, 0, 0, 0, 64);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.08, 'rgba(255,255,255,0.7)');
  glow.addColorStop(0.3, 'rgba(255,255,255,0.08)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = glow;
  g.fillRect(-64, -64, 128, 128);
  g.fillStyle = '#fff';
  g.beginPath();
  g.moveTo(0, -62); g.quadraticCurveTo(3, -3, 62, 0);
  g.quadraticCurveTo(3, 3, 0, 62); g.quadraticCurveTo(-3, 3, -62, 0);
  g.quadraticCurveTo(-3, -3, 0, -62);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const starTex = starTexture();
const sparkles = [];
[
  [0.9, 1.7, 0.6, 0xffd9a0, 0.9], [-1.9, 0.5, 1.0, 0xffc98a, 0.7], [-1.3, -1.35, 1.0, 0xffd0a0, 0.8],
  [2.3, -0.15, 0.4, 0xffd9a0, 0.6], [1.2, -1.9, 0.6, 0x9cc8ff, 0.55], [0.35, 0.55, 1.5, 0xffffff, 0.45],
  [-2.6, 1.1, 0.8, 0xffffff, 0.35], [1.7, 1.0, 1.1, 0xffffff, 0.4],
].forEach(([x, y, z, col, s], i) => {
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({
    map: starTex, color: col, transparent: true, depthWrite: false, toneMapped: false,
  }));
  sp.position.set(x, y, z);
  sp.scale.setScalar(s * 0.8);
  sculpture.add(sp);
  sparkles.push({ sp, base: s * 0.8, phase: i * 1.7 });
});

// ---- Falling ice dust ----
const dustN = 260;
const dustPos = new Float32Array(dustN * 3);
for (let i = 0; i < dustN; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 9;
  dustPos[i * 3 + 1] = (Math.random() - 0.5) * 6;
  dustPos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  size: 0.03, map: starTex, color: 0xb9c8ff, transparent: true, opacity: 0.8,
  depthWrite: false, sizeAttenuation: true,
}));
scene.add(dust);

// ---- Post ----
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.25, 0.5, 0.9);
composer.addPass(bloom);
composer.addPass(new OutputPass());

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.6;
controls.minDistance = 3;
controls.maxDistance = 12;
controls.target.set(0, 0, 0);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloom.resolution.set(w, h);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 55 : 35; // wider on portrait phones
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

const timer = new THREE.Timer();
function tick() {
  timer.update();
  const t = timer.getElapsed();
  sculpture.position.y = Math.sin(t * 0.7) * 0.05;
  for (const f of floaters) f.g.position.y = f.y + Math.sin(t * f.speed + f.phase) * 0.08;
  for (const s of sparkles) {
    const k = 0.75 + 0.25 * Math.sin(t * 2 + s.phase);
    s.sp.scale.setScalar(s.base * k);
    s.sp.material.opacity = 0.6 + 0.4 * k;
  }
  dust.rotation.y = t * 0.02;
  controls.update();
  composer.render();
  requestAnimationFrame(tick);
}

// Let the "carving" label paint before the (synchronous) meshing starts.
requestAnimationFrame(() => setTimeout(() => {
  build();
  loading.remove();
  tick();
}, 30));

// Test hook: ?still freezes rotation for screenshots.
const q = new URLSearchParams(location.search);
if (q.has('still')) controls.autoRotate = false;
if (q.has('cam')) { camera.position.set(...q.get('cam').split(',').map(Number)); controls.update(); }

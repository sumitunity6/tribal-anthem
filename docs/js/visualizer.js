import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from './config.js';
import { Host } from './peer-link.js';
import { speedToEnergy, bandName, lerpRange, damp, collectiveEnergy } from './mapping.js';

const $ = id => document.getElementById(id);
const M = CONFIG.MAP;

// =====================================================================
//  Three.js scene
// =====================================================================
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: $('gl'), antialias: false, powerPreference: 'high-performance' });
} catch {
  $('noWebgl').style.display = 'grid';
  throw new Error('WebGL unavailable');
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x08070D);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 100);
camera.position.set(0, 0, 6.5);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.8, 0.65, 0.05);
composer.addPass(bloom);
composer.addPass(new OutputPass());

// One shader drives both the particles and the glowing lines.
// Rings swirl around the centre; each ring trails the previous one (light trails),
// and waves travel around every ring. Wave counts are whole numbers so rings close seamlessly.
const VERT = /* glsl */`
  uniform float uTime, uPhase, uEnergy, uAmp, uFreq, uLag, uBase, uSpread, uSize, uPR, uFade;
  uniform vec3 uColA, uColB;
  attribute float aRing, aAngle, aSeed;
  varying vec3 vCol; varying float vAlpha;
  void main() {
    float a = aAngle + uPhase * (0.7 + 0.6 * aRing) - aRing * uLag * 6.2831853;
    float f0 = floor(uFreq), ft = fract(uFreq);
    float ph = uTime + aRing * 5.0;
    float w  = mix(sin(a * f0 + ph), sin(a * (f0 + 1.0) + ph), ft);
    float w2 = sin(a * 2.0 - uTime * 0.6 + aSeed * 0.0 + aRing * 2.0);
    float r = uBase + aRing * uSpread + (w * 0.7 + w2 * 0.3) * uAmp;
    float z = sin(a * f0 + uTime * 0.7 + aRing * 3.0) * uAmp * 1.6;
    #ifdef POINTS
      float j = aSeed - 0.5;
      r += j * 0.25 * (0.4 + uEnergy * 1.6);
      z += sin(aSeed * 40.0 + uTime) * 0.15 * (0.3 + uEnergy);
    #endif
    vec4 mv = modelViewMatrix * vec4(cos(a) * r, sin(a) * r * 0.78, z, 1.0);
    gl_Position = projectionMatrix * mv;
    #ifdef POINTS
      gl_PointSize = uSize * uPR * (8.0 / -mv.z);
    #endif
    vCol = mix(uColA, uColB, clamp(aRing * 0.6 + uEnergy * 0.7 + w * 0.1, 0.0, 1.0));
    vAlpha = uFade * (0.3 + 0.7 * uEnergy) * (0.65 + 0.35 * w2);
  }`;
const FRAG = /* glsl */`
  varying vec3 vCol; varying float vAlpha;
  void main() {
    #ifdef POINTS
      float d = length(gl_PointCoord - 0.5);
      if (d > 0.5) discard;
      float s = smoothstep(0.5, 0.0, d);
      gl_FragColor = vec4(vCol * (0.6 + s), s * s * vAlpha);
    #else
      gl_FragColor = vec4(vCol, vAlpha * 0.75);
    #endif
  }`;

function makeMaterial(points, pal) {
  return new THREE.ShaderMaterial({
    defines: points ? { POINTS: '' } : {},
    uniforms: {
      uTime: { value: 0 }, uPhase: { value: 0 }, uEnergy: { value: 0 }, uAmp: { value: 0.1 }, uFreq: { value: 3 },
      uLag: { value: 0 }, uBase: { value: 1 }, uSpread: { value: 1.3 }, uSize: { value: 1 },
      uPR: { value: renderer.getPixelRatio() * 1.0 }, uFade: { value: 0 },
      uColA: { value: new THREE.Color(pal[0]) }, uColB: { value: new THREE.Color(pal[1]) },
    },
    vertexShader: VERT, fragmentShader: FRAG,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
}

function pointsGeometry(n) {
  const g = new THREE.BufferGeometry();
  const ring = new Float32Array(n), ang = new Float32Array(n), seed = new Float32Array(n);
  for (let i = 0; i < n; i++) { ring[i] = Math.pow(Math.random(), 0.85); ang[i] = Math.random() * Math.PI * 2; seed[i] = Math.random(); }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aRing', new THREE.BufferAttribute(ring, 1));
  g.setAttribute('aAngle', new THREE.BufferAttribute(ang, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  return g;
}

function linesGeometry(rings, seg) {
  const n = rings * seg * 2;
  const g = new THREE.BufferGeometry();
  const ring = new Float32Array(n), ang = new Float32Array(n), seed = new Float32Array(n);
  let k = 0;
  for (let i = 0; i < rings; i++) for (let j = 0; j < seg; j++) {
    for (const t of [j, j + 1]) { ring[k] = i / (rings - 1); ang[k] = (t / seg) * Math.PI * 2; seed[k] = 0.5; k++; }
  }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('aRing', new THREE.BufferAttribute(ring, 1));
  g.setAttribute('aAngle', new THREE.BufferAttribute(ang, 1));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  return g;
}

class Layer {
  constructor(k) {
    this.k = k;
    const pal = CONFIG.PALETTES[k % CONFIG.PALETTES.length];
    this.points = new THREE.Points(pointsGeometry(5500), makeMaterial(true, pal));
    this.lines = new THREE.LineSegments(linesGeometry(14, 200), makeMaterial(false, pal));
    [this.points, this.lines].forEach(o => { o.frustumCulled = false; });
    this.group = new THREE.Group();
    this.group.add(this.lines, this.points);
    this.group.rotation.set(-0.35 + k * 0.22, (k - 1.5) * 0.2, 0);
    this.base = 0.6 + k * 0.35;
    this.mats = [this.points.material, this.lines.material];
    this.reset();
    scene.add(this.group);
  }
  reset() {
    this.phase = Math.random() * 6; this.tw = Math.random() * 10;
    this.e = 0; this.dir = 0; this.fade = 0;
    this.tE = 0; this.tDir = 0; this.tFade = 0;
  }
  update(dt) {
    this.e = damp(this.e, this.tE, CONFIG.ATTACK, CONFIG.RELEASE, dt);
    this.dir += (this.tDir - this.dir) * (1 - Math.exp(-dt / 0.35));
    this.fade += (this.tFade - this.fade) * (1 - Math.exp(-dt / 0.9));
    const e = this.e;
    this.phase += (this.dir * lerpRange(M.phaseRate, e) + 0.05) * dt;   // direction sets swirl direction
    this.tw += dt * lerpRange(M.waveTime, e);
    for (const m of this.mats) {
      const u = m.uniforms;
      u.uTime.value = this.tw; u.uPhase.value = this.phase; u.uEnergy.value = e;
      u.uAmp.value = lerpRange(M.waveAmp, e); u.uFreq.value = lerpRange(M.waveFreq, e);
      u.uLag.value = lerpRange(M.trailLag, e); u.uBase.value = this.base;
      u.uSize.value = lerpRange(M.pointSize, e); u.uFade.value = this.fade;
    }
    this.group.visible = this.fade > 0.003;
  }
}
const layers = Array.from({ length: CONFIG.MAX_LAYERS }, (_, k) => new Layer(k));

// =====================================================================
//  Device data (one record per flute, each smoothed separately)
// =====================================================================
const devices = new Map();
let mode = 'individual';

function ensure(id) {
  let d = devices.get(id);
  if (!d) {
    const used = new Set([...devices.values()].map(x => x.slot));
    let slot = 0; while (used.has(slot) && slot < CONFIG.MAX_LAYERS) slot++;
    if (slot >= CONFIG.MAX_LAYERS) slot = devices.size % CONFIG.MAX_LAYERS;   // more phones than layers: share
    d = { id, slot, speed: 0, dir: 0, gx: 0, gy: 0, gz: 0, speedS: 0, energyS: 0, dirS: 0, lastSeen: performance.now(), stale: false, sim: false };
    devices.set(id, d);
  }
  return d;
}

function onPhoneMessage(id, m) {
  if (m.type !== 'motion' || ![m.gx, m.gy, m.gz, m.speed].every(Number.isFinite)) return;
  const d = ensure(id);
  Object.assign(d, { gx: m.gx, gy: m.gy, gz: m.gz, speed: Math.min(2000, Math.abs(m.speed)), dir: m.dir === 1 || m.dir === -1 ? m.dir : 0, lastSeen: performance.now() });
}

// =====================================================================
//  Pairing: this screen shows a 4-character code; phones connect to it directly
// =====================================================================
const setConn = (cls, text) => { $('dotConn').className = 'dot ' + cls; $('txtConn').textContent = text; };
const host = new Host({
  onJoin: id => ensure(id),
  onLeave: id => devices.delete(id),
  onMessage: onPhoneMessage,
  onStatus: (s, info) => {
    if (s === 'ready') { $('code').textContent = info; setConn('ok', 'Ready for phones'); }
    else if (s === 'reconnecting') setConn('warn', 'Reconnecting…');
    else setConn('bad', 'Pairing service unreachable. Check your internet.');
  },
});
const phoneUrl = () => new URL('controller.html?code=' + host.code, location.href).href;
$('copyLink').onclick = async () => {
  try { await navigator.clipboard.writeText(phoneUrl()); $('copyLink').textContent = 'Copied'; }
  catch { $('copyLink').textContent = phoneUrl(); }
  setTimeout(() => { $('copyLink').textContent = 'Copy phone link'; }, 2500);
};

// =====================================================================
//  Frame loop
// =====================================================================
let last = performance.now(), time = 0, camRoll = 0, camDir = 0, hudTick = 0;
let intensity = 0, shownSpeed = 0;

function tick(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;

  for (const d of [...devices.values()]) {
    d.stale = now - d.lastSeen > CONFIG.STALE_MS;
    if (d.sim && now - d.lastSeen > CONFIG.SIM_DROP_MS) { devices.delete(d.id); continue; }
    const target = d.stale ? 0 : d.speed;
    d.speedS = damp(d.speedS, target, 0.1, 0.9, dt);
    d.energyS = damp(d.energyS, speedToEnergy(target), CONFIG.ATTACK, CONFIG.RELEASE, dt);
    d.dirS += ((d.stale ? 0 : d.dir) - d.dirS) * (1 - Math.exp(-dt / 0.35));
  }

  const all = [...devices.values()];
  const live = all.filter(d => !d.stale);
  let G = 0, dirG = 0;

  if (mode === 'individual') {
    layers.forEach(l => {
      const here = all.filter(d => d.slot === l.k);
      const liveHere = here.filter(d => !d.stale);
      if (liveHere.length) {
        const best = liveHere.reduce((a, b) => (b.energyS > a.energyS ? b : a));
        l.tE = best.energyS; l.tDir = best.dirS; l.tFade = 1;
      } else {
        l.tE = 0; l.tDir = 0;
        l.tFade = here.length ? 0.35 : (l.k === 0 && !all.length ? 0.55 : 0.14);
      }
    });
    G = Math.max(0, ...layers.map(l => l.tE));
    dirG = layers.reduce((s, l) => s + l.tDir * l.tE, 0) / Math.max(0.001, layers.reduce((s, l) => s + l.tE, 0));
  } else {
    G = collectiveEnergy(live.map(d => d.energyS));
    const sum = live.reduce((s, d) => s + d.energyS, 0);
    dirG = sum > 0.001 ? live.reduce((s, d) => s + d.dirS * d.energyS, 0) / sum : 0;
    layers.forEach(l => { l.tE = G; l.tDir = dirG; l.tFade = live.length ? 1 : (all.length ? 0.5 : 0.45); });
  }
  layers.forEach(l => l.update(dt));
  intensity = damp(intensity, G, 0.1, 0.4, dt);

  // Glow and a subtle camera drift
  bloom.strength = lerpRange(M.glow, intensity);
  const cm = lerpRange(M.cameraMotion, intensity);
  camDir += (dirG - camDir) * (1 - Math.exp(-dt / 0.8));
  camera.position.set(Math.sin(time * 0.07) * 0.45 * cm, Math.cos(time * 0.05) * 0.3 * cm, 6.5 - 0.9 * intensity);
  camera.lookAt(0, 0, 0);
  camRoll = camDir * 0.06 * intensity + Math.sin(time * 0.11) * 0.015 * cm;
  camera.rotation.z += camRoll;

  composer.render();

  if (now - hudTick > 100) { hudTick = now; updateHud(live, all); }
  requestAnimationFrame(tick);
}

function updateHud(live, all) {
  shownSpeed = mode === 'individual'
    ? Math.max(0, ...live.map(d => d.speedS))
    : (live.length ? live.reduce((s, d) => s + d.speedS, 0) / live.length : 0);
  $('speed').textContent = Math.round(shownSpeed);
  $('band').textContent = bandName(shownSpeed);
  $('meter').style.width = (intensity * 100).toFixed(0) + '%';
  $('meterVal').textContent = (intensity * 100).toFixed(0) + '%';
  $('txtDev').textContent = all.length + (all.length === 1 ? ' device' : ' devices');
  $('hint').style.display = all.length ? 'none' : 'block';
  $('devs').innerHTML = all.map(d => {
    const arrow = d.dirS > 0.3 ? '↺' : d.dirS < -0.3 ? '↻' : '·';
    return `<div><span class="dot ${d.stale ? 'warn' : 'ok'}"></span><span>${d.id.replace(/[<>&]/g, '')}</span><span>${Math.round(d.speedS)} deg/s ${arrow}</span>${d.stale ? '<span>idle</span>' : ''}</div>`;
  }).join('');
}

// =====================================================================
//  Controls
// =====================================================================
$('mode').onclick = () => {
  mode = mode === 'individual' ? 'collective' : 'individual';
  $('mode').textContent = 'Mode: ' + (mode === 'individual' ? 'Individual' : 'Collective');
};
$('reset').onclick = () => {
  layers.forEach(l => l.reset());
  devices.forEach(d => { d.speedS = d.energyS = d.dirS = 0; });
  intensity = 0; camDir = 0; time = 0; camera.rotation.z = 0;
};
$('full').onclick = () => {
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.();
};
document.addEventListener('fullscreenchange', () => { $('full').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen'; });

// HUD fades away when the mouse is still (clean look on LED walls)
let idleTimer;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idleTimer); idleTimer = setTimeout(() => document.body.classList.add('idle'), 4000); };
['mousemove', 'keydown', 'click', 'touchstart'].forEach(e => addEventListener(e, wake));
wake();

// Keyboard test mode: hold Space to "rotate" a simulated flute
let simHeld = false, simDir = 1, simSpeed = 0;
addEventListener('keydown', e => {
  if (e.code === 'Space') { simHeld = true; e.preventDefault(); }
  if (e.code === 'ArrowLeft') simDir = 1;
  if (e.code === 'ArrowRight') simDir = -1;
  if (e.key === 'f' || e.key === 'F') $('full').click();
});
addEventListener('keyup', e => { if (e.code === 'Space') simHeld = false; });
setInterval(() => {
  simSpeed = simHeld ? Math.min(340, simSpeed + 9) : simSpeed * 0.9;
  if (simSpeed < 1 && !simHeld) { simSpeed = 0; return; }
  const d = ensure('sim_01'); d.sim = true;
  Object.assign(d, { speed: simSpeed, dir: simDir, gz: simSpeed * simDir, lastSeen: performance.now() });
}, 30);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

requestAnimationFrame(tick);

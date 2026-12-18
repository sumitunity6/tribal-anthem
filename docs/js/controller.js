import { CONFIG } from './config.js';
import { getSettings, saveSettings, cleanId } from './shared.js';
import { ScreenLink, normCode } from './peer-link.js';
import { speedToEnergy, bandName } from './mapping.js';

const $ = id => document.getElementById(id);
let settings = getSettings();
let relay = null;
let running = false;
let gotData = false;
let latest = { gx: 0, gy: 0, gz: 0 };
let sendTimer = null, noDataTimer = null, wakeLock = null;
let dialAngle = 0, lastMotionTs = 0, lastUi = 0, vizCount = 0;

const setStatus = (dot, txt, cls, text) => { $(dot).className = 'dot ' + cls; $(txt).textContent = text; };
const say = t => { $('msg').textContent = t; };

// ---------- link to the screen ----------
function connectRelay() {
  const code = normCode($('inCode').value);
  if (relay) { relay.close(); relay = null; }
  if (code.length < 4) { setStatus('dotRelay', 'txtRelay', 'warn', 'Enter the 4-character code'); return showViz(0, true); }
  relay = new ScreenLink({
    code, deviceId: settings.deviceId,
    onStatus: s => {
      const map = {
        connecting: ['warn', 'Connecting…'],
        reconnecting: ['warn', 'Reconnecting…'],
        connected: ['ok', 'Connected'],
        'no-screen': ['bad', 'No screen with this code. Check the code.'],
        error: ['bad', 'Could not connect. Check internet.'],
      };
      const [cls, text] = map[s] || ['', s];
      setStatus('dotRelay', 'txtRelay', cls, text);
      if (s !== 'connected') showViz(0, true);
    },
    onMessage: m => { if (m.type === 'welcome') showViz(1); },
  });
  relay.connect();
}

function showViz(count, unknown) {
  if (unknown) return setStatus('dotViz', 'txtViz', '', 'Waiting');
  setStatus('dotViz', 'txtViz', count ? 'ok' : 'warn', count ? 'Paired with the screen' : 'Waiting');
}

// ---------- sensor ----------
async function start() {
  if (running) return;
  if (!window.isSecureContext) {
    return say('Motion sensors only work on secure (https) pages. Open this page from your GitHub Pages address.');
  }
  if (typeof DeviceMotionEvent === 'undefined') {
    return say('This browser does not provide motion sensors. Try Chrome on Android.');
  }
  try {
    if (typeof DeviceMotionEvent.requestPermission === 'function') {   // iOS and some browsers
      const r = await DeviceMotionEvent.requestPermission();
      if (r !== 'granted') return say('Motion permission was refused. Reload the page and tap Allow when asked.');
    }
  } catch (e) {
    return say('Could not ask for motion permission: ' + e.message);
  }
  window.addEventListener('devicemotion', onMotion);
  running = true; gotData = false; lastMotionTs = 0;
  $('start').disabled = true; $('stop').disabled = false;
  setStatus('dotSensor', 'txtSensor', 'warn', 'Waiting for data…');
  say('');
  sendTimer = setInterval(sendLatest, 1000 / CONFIG.SEND_HZ);
  noDataTimer = setTimeout(() => {
    if (!gotData) {
      setStatus('dotSensor', 'txtSensor', 'bad', 'No rotation data');
      say('No rotation data arrived. In Chrome open Site settings and allow Motion sensors, and turn off Battery saver. If your phone has no gyroscope this will not work.');
    }
  }, 2500);
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* optional */ }
}

function stop() {
  window.removeEventListener('devicemotion', onMotion);
  clearInterval(sendTimer); clearTimeout(noDataTimer);
  if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
  if (running) relay?.send({ type: 'motion', gx: 0, gy: 0, gz: 0, speed: 0, dir: 0, deviceId: settings.deviceId, timestamp: Date.now() });
  running = false;
  latest = { gx: 0, gy: 0, gz: 0 };
  $('start').disabled = false; $('stop').disabled = true;
  setStatus('dotSensor', 'txtSensor', '', 'Stopped');
  render(true);
}

function onMotion(e) {
  const r = e.rotationRate;
  if (!r || (r.alpha == null && r.beta == null && r.gamma == null)) return;   // unavailable: ignore safely
  // Browsers report degrees per second: beta = X axis, gamma = Y axis, alpha = Z axis.
  latest = { gx: r.beta || 0, gy: r.gamma || 0, gz: r.alpha || 0 };
  if (!gotData) {
    gotData = true;
    setStatus('dotSensor', 'txtSensor', 'ok', 'Running');
  }
}

function pickRate() {
  const { gx, gy, gz } = latest;
  let v, name;
  if (settings.axis === 'x') { v = gx; name = 'X'; }
  else if (settings.axis === 'y') { v = gy; name = 'Y'; }
  else if (settings.axis === 'z') { v = gz; name = 'Z'; }
  else {
    const a = [Math.abs(gx), Math.abs(gy), Math.abs(gz)];
    const i = a.indexOf(Math.max(...a));
    [v, name] = [[gx, 'X'], [gy, 'Y'], [gz, 'Z']][i];
  }
  return { v: settings.flip ? -v : v, name };
}

function sendLatest() {
  if (!gotData) return;
  const { gx, gy, gz } = latest;
  const { v } = pickRate();
  const dir = Math.abs(v) < CONFIG.DIR_DEADZONE ? 0 : v > 0 ? 1 : -1;
  relay?.send({
    type: 'motion', deviceId: settings.deviceId,
    gx: +gx.toFixed(2), gy: +gy.toFixed(2), gz: +gz.toFixed(2),
    speed: +Math.hypot(gx, gy, gz).toFixed(2), dir, timestamp: Date.now(),
  });
}

// ---------- on-screen display ----------
const setBar = (id, v) => {
  const pct = Math.max(-1, Math.min(1, v / 300)) * 50;
  const el = $(id);
  el.style.width = Math.abs(pct) + '%';
  el.style.left = (pct >= 0 ? 50 : 50 + pct) + '%';
};

function render(force) {
  const now = performance.now();
  const dt = lastMotionTs ? Math.min(0.1, (now - lastMotionTs) / 1000) : 0;
  lastMotionTs = now;
  const { gx, gy, gz } = latest;
  const speed = Math.hypot(gx, gy, gz);
  const { v, name } = pickRate();
  dialAngle = (dialAngle - v * dt) % 360;
  $('marker').style.transform = `rotate(${dialAngle}deg)`;
  $('dial').style.setProperty('--e', speedToEnergy(speed).toFixed(3));
  if (force || now - lastUi > 60) {
    lastUi = now;
    $('speed').textContent = Math.round(speed);
    $('band').textContent = bandName(speed);
    $('vx').textContent = gx.toFixed(1); $('vy').textContent = gy.toFixed(1); $('vz').textContent = gz.toFixed(1);
    setBar('bx', gx); setBar('by', gy); setBar('bz', gz);
    $('dir').textContent = Math.abs(v) < CONFIG.DIR_DEADZONE ? '' : (v > 0 ? 'Anticlockwise' : 'Clockwise') + ' · axis ' + name;
  }
}
(function loop() { render(false); requestAnimationFrame(loop); })();

// ---------- settings ----------
function loadForm() {
  $('devId').textContent = settings.deviceId;
  $('inId').value = settings.deviceId;
  $('inAxis').value = settings.axis;
  $('inFlip').checked = settings.flip;
}
$('save').onclick = () => {
  settings = { ...settings, deviceId: cleanId($('inId').value) || 'flute_01', axis: $('inAxis').value, flip: $('inFlip').checked };
  saveSettings({ deviceId: settings.deviceId, axis: settings.axis, flip: settings.flip });
  loadForm();
  connectRelay();
  say('Settings saved.');
};
$('connect').onclick = connectRelay;
$('inCode').addEventListener('input', () => { $('inCode').value = normCode($('inCode').value); if ($('inCode').value.length === 4) connectRelay(); });
$('start').onclick = start;
$('stop').onclick = stop;
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && running && !wakeLock) navigator.wakeLock?.request('screen').then(l => wakeLock = l).catch(() => {}); });

loadForm();
saveSettings({ deviceId: settings.deviceId });
$('inCode').value = normCode(settings.code);
connectRelay();
if (!window.isSecureContext) say('Motion sensors need an https page. Open this controller from your GitHub Pages address.');

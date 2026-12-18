// Tribal Anthem relay: forwards motion messages from controllers (phones)
// to viewers (visualisation screens) that share the same "room".
// It holds no data and does no storage, so it is safe to restart at any time.

const http = require('http');
const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
// Optional: comma-separated list of allowed web origins, e.g. "https://you.github.io"
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
const MIN_MOTION_GAP_MS = 12;      // caps each controller at roughly 80 messages/s
const MAX_RATE = 2000;             // deg/s, values beyond this are clamped
const ID_RE = /^[\w-]{1,32}$/;

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Tribal Anthem relay is running.\n');
});

const wss = new WebSocketServer({
  server,
  maxPayload: 2048,
  verifyClient: info => !ALLOWED.length || ALLOWED.includes(info.origin),
});

const rooms = new Map(); // name -> { viewers:Set<ws>, controllers:Map<id, ws> }
const getRoom = name => {
  if (!rooms.has(name)) rooms.set(name, { viewers: new Set(), controllers: new Map() });
  return rooms.get(name);
};
const send = (ws, obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); };
const toViewers = (room, obj) => { const s = JSON.stringify(obj); room.viewers.forEach(v => v.readyState === 1 && v.send(s)); };
const announceViewers = room => {
  room.controllers.forEach(c => send(c, { type: 'viewers', count: room.viewers.size }));
};

function hello(ws, m) {
  const role = m.role === 'viewer' ? 'viewer' : m.role === 'controller' ? 'controller' : null;
  const roomName = typeof m.room === 'string' && ID_RE.test(m.room) ? m.room : 'main';
  if (!role) return ws.close(4001, 'bad role');
  const room = getRoom(roomName);

  if (role === 'controller') {
    if (typeof m.deviceId !== 'string' || !ID_RE.test(m.deviceId)) return ws.close(4002, 'bad deviceId');
    const old = room.controllers.get(m.deviceId);
    if (old && old !== ws) { old.ctx = null; old.close(4000, 'replaced by a new connection'); }
    room.controllers.set(m.deviceId, ws);
    ws.ctx = { role, room: roomName, deviceId: m.deviceId };
    ws.lastMotion = 0;
    send(ws, { type: 'welcome', role, room: roomName, deviceId: m.deviceId });
    send(ws, { type: 'viewers', count: room.viewers.size });
    toViewers(room, { type: 'device_joined', deviceId: m.deviceId });
  } else {
    room.viewers.add(ws);
    ws.ctx = { role, room: roomName };
    send(ws, { type: 'welcome', role, room: roomName });
    send(ws, { type: 'device_list', devices: [...room.controllers.keys()] });
    announceViewers(room);
  }
}

function motion(ws, m) {
  const now = Date.now();
  if (now - ws.lastMotion < MIN_MOTION_GAP_MS) return;
  const clamp = v => Math.max(-MAX_RATE, Math.min(MAX_RATE, v));
  const { gx, gy, gz } = m;
  if (![gx, gy, gz].every(Number.isFinite)) return;
  ws.lastMotion = now;
  const x = clamp(gx), y = clamp(gy), z = clamp(gz);
  const room = rooms.get(ws.ctx.room);
  if (!room) return;
  toViewers(room, {
    type: 'motion',
    deviceId: ws.ctx.deviceId,      // taken from the socket, never trusted from the message
    gx: x, gy: y, gz: z,
    speed: Math.hypot(x, y, z),
    dir: m.dir === 1 || m.dir === -1 ? m.dir : 0,
    timestamp: now,
  });
}

function leave(ws) {
  const ctx = ws.ctx;
  if (!ctx) return;
  const room = rooms.get(ctx.room);
  if (!room) return;
  if (ctx.role === 'controller') {
    if (room.controllers.get(ctx.deviceId) === ws) {
      room.controllers.delete(ctx.deviceId);
      toViewers(room, { type: 'device_left', deviceId: ctx.deviceId });
    }
  } else {
    room.viewers.delete(ws);
    announceViewers(room);
  }
  if (!room.viewers.size && !room.controllers.size) rooms.delete(ctx.room);
}

wss.on('connection', ws => {
  ws.isAlive = true;
  ws.ctx = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if (m.type === 'hello') { if (!ws.ctx) hello(ws, m); return; }
    if (ws.ctx && ws.ctx.role === 'controller' && m.type === 'motion') motion(ws, m);
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => {});
});

// Drop connections that stopped answering (phone locked, Wi-Fi lost, etc.)
setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 15000);

server.listen(PORT, () => console.log(`Tribal Anthem relay listening on port ${PORT}`));

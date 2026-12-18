// Direct phone <-> laptop link using WebRTC through the free PeerJS pairing service.
// The laptop (Host) shows a 4-character code; the phone (ScreenLink) connects with it.
// After pairing, motion data travels directly between the two devices.
const PREFIX = 'tafm-';
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';   // no 0/O or 1/I confusion
export const newCode = () => Array.from({ length: 4 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
export const normCode = s => (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
const cleanId = s => String(s || '').replace(/[^\w-]/g, '_').slice(0, 32);

// ---------------- laptop side ----------------
export class Host {
  constructor({ onStatus, onMessage, onJoin, onLeave }) {
    Object.assign(this, { onStatus, onMessage, onJoin, onLeave });
    this.conns = new Map();
    this.start();
  }
  start() {
    clearTimeout(this.retryTimer);
    this.code = newCode();
    const peer = this.peer = new Peer(PREFIX + this.code);
    peer.on('open', () => this.onStatus('ready', this.code));
    peer.on('connection', c => this._accept(c));
    peer.on('disconnected', () => { this.onStatus('reconnecting'); try { peer.reconnect(); } catch { /* ignore */ } });
    peer.on('error', e => {
      if (this.peer !== peer) return;
      if (e.type === 'unavailable-id') { peer.destroy(); this.start(); return; }   // code taken: pick another
      this.onStatus('error', e.type);
      peer.destroy();
      this.retryTimer = setTimeout(() => this.start(), 3000);
    });
  }
  _accept(c) {
    c.on('data', m => {
      if (!m || typeof m !== 'object') return;
      if (m.type === 'hello') {
        const id = cleanId(m.deviceId) || 'flute';
        const old = this.conns.get(id);
        c.deviceId = id;
        this.conns.set(id, c);
        if (old && old !== c) { try { old.close(); } catch { /* ignore */ } }   // reconnecting phone replaces old link
        this.onJoin(id);
        c.send({ type: 'welcome' });
      } else if (c.deviceId) {
        this.onMessage(c.deviceId, m);
      }
    });
    c.on('close', () => this._drop(c));
    c.on('error', () => this._drop(c));
  }
  _drop(c) {
    if (c.deviceId && this.conns.get(c.deviceId) === c) { this.conns.delete(c.deviceId); this.onLeave(c.deviceId); }
  }
}

// ---------------- phone side ----------------
export class ScreenLink {
  constructor({ code, deviceId, onStatus, onMessage }) {
    Object.assign(this, { code, deviceId, onStatus, onMessage });
    this.retry = 0; this.closed = false; this.conn = null; this.peer = null; this.timer = null;
  }
  connect() {
    this.closed = false;
    this._destroyPeer();
    this.onStatus(this.retry ? 'reconnecting' : 'connecting');
    const peer = this.peer = new Peer();
    peer.on('open', () => {
      if (this.peer !== peer) return;
      const c = this.conn = peer.connect(PREFIX + this.code, { serialization: 'json' });
      c.on('open', () => { if (this.peer !== peer) return; this.retry = 0; c.send({ type: 'hello', deviceId: this.deviceId }); this.onStatus('connected'); });
      c.on('data', m => { if (this.peer === peer) this.onMessage(m); });
      c.on('close', () => this._lost(peer));
      c.on('error', () => this._lost(peer));
    });
    peer.on('error', e => { this.onStatus(e.type === 'peer-unavailable' ? 'no-screen' : 'error'); this._lost(peer); });
  }
  _lost(peer) {
    if (this.closed || this.peer !== peer) return;
    if (this.timer) return;
    this.onStatus('reconnecting');
    this.timer = setTimeout(() => { this.timer = null; this.connect(); }, Math.min(8000, 700 * 2 ** this.retry++));
  }
  _destroyPeer() { const p = this.peer; this.peer = null; this.conn = null; try { p && p.destroy(); } catch { /* ignore */ } }
  send(o) { if (this.conn && this.conn.open) { this.conn.send(o); return true; } return false; }
  close() { this.closed = true; clearTimeout(this.timer); this.timer = null; this._destroyPeer(); }
}

const ls = {
  get(k) { try { return localStorage.getItem('tafm_' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('tafm_' + k, v); } catch { /* private mode */ } },
};

// Priority: web address (?id=...&code=...) > saved on this device > defaults
export function getSettings() {
  const p = new URLSearchParams(location.search);
  return {
    deviceId: p.get('id') || ls.get('id') || 'flute_' + String(Math.floor(Math.random() * 90) + 10),
    axis: ls.get('axis') || 'auto',
    flip: ls.get('flip') === '1',
    code: p.get('code') || '',
  };
}

export function saveSettings(s) {
  Object.entries(s).forEach(([k, v]) => ls.set(k, typeof v === 'boolean' ? (v ? '1' : '0') : v));
}

export const cleanId = v => (v || '').trim().replace(/[^\w-]/g, '_').slice(0, 32);

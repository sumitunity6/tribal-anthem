import { CONFIG } from './config.js';

export function speedToEnergy(speed) {
  const pts = CONFIG.SPEED_POINTS;
  if (!(speed > 0)) return 0;
  for (let i = 1; i < pts.length; i++) {
    if (speed <= pts[i][0]) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      return y0 + (y1 - y0) * ((speed - x0) / (x1 - x0));
    }
  }
  return pts[pts.length - 1][1];
}

export function bandName(speed) {
  return CONFIG.BANDS.find(b => speed <= b.upTo).name;
}

export const lerpRange = ([a, b], t) => a + (b - a) * t;

// Exponential smoothing with separate rise (attack) and fall (release) speeds.
export function damp(current, target, attack, release, dt) {
  const tau = target > current ? attack : release;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

export function collectiveEnergy(energies) {
  if (!energies.length) return 0;
  const mean = energies.reduce((a, b) => a + b, 0) / energies.length;
  const max = Math.max(...energies);
  return Math.min(1, CONFIG.COLLECTIVE.MEAN * mean + CONFIG.COLLECTIVE.MAX * max);
}

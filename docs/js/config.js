// ============================================================
//  Tribal Anthem: all the numbers you may want to tweak.
// ============================================================
export const CONFIG = {
  SEND_HZ: 40,                   // controller updates per second (30–60 recommended)
  STALE_MS: 3000,                // no data for this long = device is "stale" and settles to idle
  SIM_DROP_MS: 10000,            // simulated (keyboard) device is removed after this long idle
  MAX_LAYERS: 4,                 // visual layers (one per flute in Individual mode)
  DIR_DEADZONE: 15,              // deg/s below which direction counts as "none"

  // Rotation speed (deg/s) -> energy (0..1). Linear between points, flat above the last one.
  // 0–20 calm · 20–80 gentle · 80–180 medium · 180–300 high · 300+ maximum
  SPEED_POINTS: [[0, 0], [20, 0.12], [80, 0.38], [180, 0.68], [300, 1]],
  BANDS: [
    { upTo: 20, name: 'Calm' },
    { upTo: 80, name: 'Gentle flow' },
    { upTo: 180, name: 'Medium energy' },
    { upTo: 300, name: 'High energy' },
    { upTo: Infinity, name: 'Maximum' },
  ],

  // Damping time constants in seconds. Small = snappy, large = slow and smooth.
  ATTACK: 0.14,                  // how quickly visuals rise when rotation speeds up
  RELEASE: 1.6,                  // how slowly they settle when rotation stops

  // Each value is [value at energy 0, value at energy 1].
  MAP: {
    phaseRate: [0.12, 3.6],      // rotation of the swirl (radians/s)
    waveTime: [0.25, 2.8],       // how fast waves travel
    waveAmp: [0.08, 0.85],       // wave height
    waveFreq: [2, 7],            // number of waves around each ring
    trailLag: [0.05, 0.6],       // spiral trailing between rings
    glow: [0.45, 1.9],           // bloom strength
    cameraMotion: [0.15, 0.7],   // subtle camera drift
    pointSize: [0.7, 1.9],
  },

  // Collective mode: result = MEAN*mean + MAX*max. Stays within 0..1 however many phones join.
  COLLECTIVE: { MEAN: 0.7, MAX: 0.3 },

  PALETTES: [                    // [low-energy colour, high-energy colour] per layer
    [0xF08A3C, 0xFFD98A],
    [0x2FB5A0, 0xB4F5E0],
    [0xD4547A, 0xFFB8CC],
    [0x7080FF, 0xC4DAFF],
  ],
};

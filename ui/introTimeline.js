// Pure timing helpers for the start-up intro (ui/intro.js). No DOM here, so
// these are unit-tested in tests/intro.test.js.
//
// The intro was designed as an 8 second showcase (Tiaan's brief). The app plays
// a 3.2 second cut of the same choreography: INTRO_MAP squeezes the full
// timeline into app time, skipping the empty opening.

/** Length of the in-app intro in seconds (the overlay then fades out). */
export const INTRO_SECONDS = 3.2;

/** [appTime, showcaseTime] pairs. Between pairs, time is mapped linearly. */
export const INTRO_MAP = [
  [0, 0.45],    // logo pieces already flying in
  [1.0, 3.3],   // logo locks with a click
  [1.2, 3.8],   // track line ignites
  [2.05, 5.45], // Blaze has sprinted across, IN TRACK has streamed out of the trail
  [2.35, 6.0],  // light pulse starts round the ring
  [2.7, 7.2],   // pulse done
  [2.95, 7.6]   // everything still
];

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, k) => a + (b - a) * k;

/** 0..1 progress of time t between times a and b. */
export const prog = (t, a, b) => clamp((t - a) / (b - a));

/** Map app time (seconds since the intro started) to showcase time. */
export function showcaseTime(t, map = INTRO_MAP) {
  if (t <= map[0][0]) return map[0][1];
  for (let i = 1; i < map.length; i++) {
    const [s0, f0] = map[i - 1];
    const [s1, f1] = map[i];
    if (t <= s1) return lerp(f0, f1, (t - s0) / (s1 - s0));
  }
  return map[map.length - 1][1];
}

/** CSS-style cubic-bezier easing: returns a function of x in 0..1. */
export function bezier(p1x, p1y, p2x, p2y) {
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // find the curve parameter s whose x matches, by bisection
    let lo = 0, hi = 1, s = x;
    for (let i = 0; i < 24; i++) {
      s = (lo + hi) / 2;
      const bx = 3 * (1 - s) ** 2 * s * p1x + 3 * (1 - s) * s * s * p2x + s ** 3;
      if (bx < x) lo = s; else hi = s;
    }
    return 3 * (1 - s) ** 2 * s * p1y + 3 * (1 - s) * s * s * p2y + s ** 3;
  };
}

/**
 * Whether to play the intro on this app open.
 * Skipped when the phone asks for reduced motion, when it already played in
 * this browser session (so reloads don't replay it), or when turned off with
 * localStorage 'inTrack.intro' = 'off'.
 */
export function shouldPlayIntro({reducedMotion = false, playedThisSession = false, setting = null} = {}) {
  if (reducedMotion) return false;
  if (playedThisSession) return false;
  if (setting === 'off') return false;
  return true;
}

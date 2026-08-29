/**
 * CoolOps AI — Scoring & Policy Configuration
 * ------------------------------------------------------------------
 * Every threshold used by the engines lives here. Tuning heat-risk
 * policy must never require touching engine code.
 */

export const SCORING = {
  engineVersion: 'coolops-risk/1.2.0',

  /** Factor weights — must sum to 1.0 (validated by unit test). */
  weights: {
    temperature: 0.38,
    apiRisk: 0.24,
    hourExposure: 0.14,
    duration: 0.12,
    intensity: 0.12,
  },

  /** Temperature severity mapping (°C → 0..100), piecewise linear. */
  tempCurve: [
    { x: 24, y: 0 },
    { x: 30, y: 15 },
    { x: 34, y: 30 },
    { x: 38, y: 52 },
    { x: 42, y: 74 },
    { x: 46, y: 90 },
    { x: 50, y: 100 },
  ],

  /** FortyGuard risk_level → normalised severity. */
  apiRiskLevelScore: {
    low: 15,
    moderate: 45,
    high: 75,
    severe: 95,
  } as const,

  /**
   * Diurnal heat-exposure curve by local hour (0..100).
   * Mid-day peak ~14:00, cool early-morning trough.
   */
  hourCurve: [
    { x: 4, y: 4 },  { x: 5, y: 6 },  { x: 6, y: 12 }, { x: 7, y: 22 },
    { x: 8, y: 32 }, { x: 9, y: 42 }, { x: 10, y: 52 }, { x: 11, y: 64 },
    { x: 12, y: 76 }, { x: 13, y: 86 }, { x: 14, y: 92 }, { x: 15, y: 88 },
    { x: 16, y: 80 }, { x: 17, y: 68 }, { x: 18, y: 54 }, { x: 19, y: 40 },
    { x: 20, y: 28 }, { x: 21, y: 18 }, { x: 22, y: 12 }, { x: 23, y: 8 },
  ],

  /** Duration burden (minutes → 0..100), piecewise linear. */
  durationCurve: [
    { x: 0, y: 0 },
    { x: 30, y: 18 },
    { x: 60, y: 36 },
    { x: 120, y: 60 },
    { x: 180, y: 76 },
    { x: 240, y: 88 },
    { x: 300, y: 96 },
    { x: 360, y: 100 },
  ],

  /** Task intensity base burden. */
  intensityScore: {
    light: 22,
    moderate: 55,
    heavy: 85,
  } as const,

  /** Bounded additive modifiers (applied after weighting, for traceability). */
  modifiers: {
    /** Small teams absorb more risk per worker. */
    smallTeamPenalty: { threshold: 3, maxPts: 8 },
    /** Zone land-type sensitivity (urban heat island amplifiers). */
    zoneSensitivity: {
      industrial: 6,
      dense_urban: 4,
      transit_hub: 3,
      commercial: 2,
      residential: 0,
      coastal: -3,
      green_space: -5,
    } as const,
  },

  /** Score categories. */
  categories: [
    { max: 30, level: 'low' },
    { max: 55, level: 'moderate' },
    { max: 75, level: 'high' },
    { max: 100, level: 'severe' },
  ] as const,

  /** Hot-window policy used across engines and copilot language. */
  hotWindow: { start: 11, end: 17 },
  /** Minimum improvement (pts) for a window to count as meaningfully safer. */
  saferWindowMinGain: 8,
  /** Max split segment length when the engine splits long tasks (minutes). */
  splitSegmentMinutes: 60,
} as const;

/** Convert an explicit score to its categorical level (single source of truth). */
export function levelForScore(score: number): 'low' | 'moderate' | 'high' | 'severe' {
  for (const c of SCORING.categories) {
    if (score <= c.max) return c.level;
  }
  return 'severe';
}

/** Piecewise-linear interpolation over an ascending anchor list. */
export function interpolate(
  anchors: readonly { readonly x: number; readonly y: number }[],
  x: number,
): number {
  const first = anchors[0];
  const last = anchors[anchors.length - 1];
  if (x <= first.x) return first.y;
  if (x >= last.x) return last.y;
  for (let i = 1; i < anchors.length; i++) {
    const a = anchors[i - 1];
    const b = anchors[i];
    if (x <= b.x) {
      const t = (x - a.x) / (b.x - a.x);
      return a.y + t * (b.y - a.y);
    }
  }
  return last.y;
}

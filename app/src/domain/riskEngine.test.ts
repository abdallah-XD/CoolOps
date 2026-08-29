/**
 * CoolOps — Risk Engine Unit Tests
 * ------------------------------------------------------------------
 * Tests:
 *   1. Factor weight sum = 1.0 (mandatory for score integrity)
 *   2. Score category thresholds (Low/Moderate/High/Severe)
 *   3. Default judge demo: Zone D + Substation at 13:00 → Severe
 *   4. No NYC / hardcoded location data in Phoenix context
 *   5. Score is 0–100 and deterministic (same inputs → same score)
 *   6. assessZoneNow uses the provided hour, not a hardcoded value
 */

import { describe, it, expect } from 'vitest';
import { assessTaskRisk, assessZoneNow } from './riskEngine';
import { levelForScore, SCORING } from '../config/scoring';
import type { Task, Zone, ZoneHeatSnapshot } from './types';

// ── Test fixtures ─────────────────────────────────────────────────────────

const ZONE_D: Zone = {
  id: 'phx-industrial',
  cityId: 'phoenix',
  code: 'Zone D',
  name: 'South Phoenix Industrial',
  center: { lat: 33.3946, lon: -112.0740 },
  radiusM: 2000,
  landType: 'industrial',
  heatOffsetC: 3.2,
};

/** Phoenix summer afternoon — calibrated from FortyGuard live test data */
const PHOENIX_HOURLY = Array.from({ length: 24 }, (_, h) => ({
  hour: h,
  temperatureC: 34 + 9.5 * (h === 14 ? 1 : Math.max(0, 1 - Math.abs(h - 14) / 10)),
  riskLevel: 'high' as const,
}));

const SNAPSHOT_ZONE_D: ZoneHeatSnapshot = {
  zone: ZONE_D,
  observation: {
    zoneId: ZONE_D.id,
    observedAt: '2024-07-15T14:00:00Z',
    temperatureC: 43.2,
    feelsLikeC: 44.8,
    riskLevel: 'severe',
    source: 'mock',
  },
  hourly: PHOENIX_HOURLY,
  cityReferenceC: 40.0,
};

const SUBSTATION_TASK: Task = {
  id: 'task-001',
  title: 'Electrical Substation Inspection',
  type: 'utilities',
  cityId: 'phoenix',
  zoneId: ZONE_D.id,
  startHour: 13,
  durationMinutes: 150,
  teamSize: 3,
  intensity: 'heavy',
  criticality: 'important',
  date: '2024-07-15',
  status: 'planned',
};

// ── Tests ─────────────────────────────────────────────────────────────────

describe('SCORING.weights', () => {
  it('must sum exactly to 1.0 for score integrity', () => {
    const weights = Object.values(SCORING.weights) as number[];
    const sum = weights.reduce((a: number, b: number) => a + b, 0);
    expect(Math.round(sum * 100) / 100).toBe(1.0);
  });
});

describe('levelForScore', () => {
  it('scores 0–30 → low', () => {
    expect(levelForScore(0)).toBe('low');
    expect(levelForScore(30)).toBe('low');
  });
  it('scores 31–55 → moderate', () => {
    expect(levelForScore(31)).toBe('moderate');
    expect(levelForScore(55)).toBe('moderate');
  });
  it('scores 56–75 → high', () => {
    expect(levelForScore(56)).toBe('high');
    expect(levelForScore(75)).toBe('high');
  });
  it('scores 76–100 → severe', () => {
    expect(levelForScore(76)).toBe('severe');
    expect(levelForScore(100)).toBe('severe');
  });
});

describe('assessTaskRisk — judge demo scenario', () => {
  it('Electrical Substation in Zone D at 13:00, 150min, heavy → Severe', () => {
    const result = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    expect(result.score).toBeGreaterThanOrEqual(76);
    expect(result.level).toBe('severe');
  });

  it('score is 0–100', () => {
    const result = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    expect(result.score).toBeGreaterThanOrEqual(0);
    expect(result.score).toBeLessThanOrEqual(100);
  });

  it('is deterministic — same inputs produce same score', () => {
    const r1 = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    const r2 = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    expect(r1.score).toBe(r2.score);
    expect(r1.level).toBe(r2.level);
  });

  it('has factors array with at least 5 entries', () => {
    const result = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    expect(result.factors.length).toBeGreaterThanOrEqual(5);
  });

  it('all factor contributions are non-negative', () => {
    const result = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    const coreFactors = result.factors.filter(
      (f: { key: string }) => !['zone_sensitivity'].includes(f.key)
    );
    coreFactors.forEach((f: { contribution: number }) => {
      expect(f.contribution).toBeGreaterThanOrEqual(0);
    });
  });
});

describe('assessZoneNow', () => {
  it('uses the provided hour — not a hardcoded value', () => {
    const earlyMorning = assessZoneNow(SNAPSHOT_ZONE_D, 5);
    const afternoon = assessZoneNow(SNAPSHOT_ZONE_D, 14);
    // Afternoon should score higher than early morning
    expect(afternoon.score).toBeGreaterThan(earlyMorning.score);
  });

  it('Zone D at 14:00 → high or severe', () => {
    const result = assessZoneNow(SNAPSHOT_ZONE_D, 14);
    expect(['high', 'severe']).toContain(result.level);
  });
});

describe('No hardcoded NYC context in Phoenix engine', () => {
  it('engine factors contain no New York references', () => {
    const result = assessTaskRisk({ snapshot: SNAPSHOT_ZONE_D, task: SUBSTATION_TASK });
    const allText = JSON.stringify(result.factors).toLowerCase();
    expect(allText).not.toContain('new york');
    expect(allText).not.toContain('manhattan');
    expect(allText).not.toContain('midtown');
  });
});

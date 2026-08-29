/**
 * CoolOps — Scheduling & Scenario Engine Unit Tests (SOP §22)
 * ------------------------------------------------------------------
 * Covers: window ranking order, operating-day bounds, safer-window
 * gain threshold, and every scenario kind's delta behaviour.
 */

import { describe, it, expect } from 'vitest';
import { rankWindows, findSaferWindow, OPERATING_DAY } from './schedulingEngine';
import { simulate } from './scenarioEngine';
import { assessTaskRisk } from './riskEngine';
import { makeSnapshot, makeTask } from './testFixtures';

const SNAPSHOT = makeSnapshot();
const TASK = makeTask();

describe('schedulingEngine.rankWindows', () => {
  it('returns candidates sorted safest-first (ascending score)', () => {
    const ranked = rankWindows(SNAPSHOT, TASK);
    expect(ranked.length).toBeGreaterThan(0);
    for (let i = 1; i < ranked.length; i++) {
      expect(ranked[i].score).toBeGreaterThanOrEqual(ranked[i - 1].score);
    }
  });

  it('never suggests the current start hour', () => {
    const ranked = rankWindows(SNAPSHOT, TASK);
    expect(ranked.find((c) => c.startHour === TASK.startHour)).toBeUndefined();
  });

  it('respects the operating-day bounds', () => {
    const ranked = rankWindows(SNAPSHOT, TASK);
    const latestStart = OPERATING_DAY.end - Math.ceil(TASK.durationMinutes / 60);
    for (const c of ranked) {
      expect(c.startHour).toBeGreaterThanOrEqual(OPERATING_DAY.start);
      expect(c.startHour).toBeLessThanOrEqual(latestStart);
    }
  });

  it('early-morning windows beat the midday baseline in July heat', () => {
    const ranked = rankWindows(SNAPSHOT, TASK);
    const best = ranked[0];
    const baseline = assessTaskRisk({ snapshot: SNAPSHOT, task: TASK });
    expect(best.score).toBeLessThan(baseline.score);
    // In a Phoenix-style curve the safest feasible slot is early morning.
    expect(best.startHour).toBeLessThanOrEqual(8);
  });
});

describe('schedulingEngine.findSaferWindow', () => {
  it('applies SCORING.saferWindowMinGain threshold — null when gain is marginal', () => {
    const result = findSaferWindow(SNAPSHOT, TASK);
    if (result) {
      expect(result.improvementPts).toBeGreaterThanOrEqual(8);
    } else {
      expect(result).toBeNull();
    }
  });

  it('finds a meaningfully safer window for a midday Phoenix task', () => {
    const result = findSaferWindow(SNAPSHOT, TASK);
    expect(result).not.toBeNull();
    expect(result!.score).toBeLessThan(
      assessTaskRisk({ snapshot: SNAPSHOT, task: TASK }).score,
    );
  });
});

describe('scenarioEngine.simulate', () => {
  const BASELINE = assessTaskRisk({ snapshot: SNAPSHOT, task: TASK });

  it('shift_time: moving out of the peak improves the score', () => {
    const result = simulate(TASK, SNAPSHOT, BASELINE, {
      kind: 'shift_time',
      label: 'Delay +6h',
      params: { shiftHours: 6 },
    });
    expect(result.deltaScore).toBeLessThan(0);
    expect(result.verdict).toBe('improved');
    // 13:00 + 6h → 19:00 (wraps correctly via modulo)
    expect(result.modifiedWindowLabel.startsWith('19:00')).toBe(true);
  });

  it('shift_time wraps negative shifts below midnight', () => {
    const nightTask = makeTask({ startHour: 2 });
    const nightBaseline = assessTaskRisk({ snapshot: SNAPSHOT, task: nightTask });
    const result = simulate(nightTask, SNAPSHOT, nightBaseline, {
      kind: 'shift_time',
      label: 'Shift -3h',
      params: { shiftHours: -3 },
    });
    expect(result.modifiedWindowLabel.startsWith('23:00')).toBe(true);
  });

  it('reduce_duration: shorter exposure never increases risk', () => {
    const result = simulate(TASK, SNAPSHOT, BASELINE, {
      kind: 'reduce_duration',
      label: 'Halve duration',
      params: { durationMinutes: Math.round(TASK.durationMinutes / 2) },
    });
    expect(result.deltaScore).toBeLessThanOrEqual(0);
    // 150 min → 75 min: window label shrinks from a 3-hour to a 2-hour span
    expect(result.windowLabel).toBe('13:00–16:00');
    expect(result.modifiedWindowLabel).toBe('13:00–15:00');
  });

  it('split_windows: divides exposure into shorter segments', () => {
    const result = simulate(TASK, SNAPSHOT, BASELINE, {
      kind: 'split_windows',
      label: 'Split ×3',
      params: { segments: 3 },
    });
    // max(30, round(150/3)) = 50 min → single-hour exposure label
    expect(result.modifiedWindowLabel).toBe('13:00–14:00');
    expect(result.deltaScore).toBeLessThanOrEqual(0);
  });

  it('reassign_teams: adding crew removes small-team vulnerability points', () => {
    const tinyCrew = makeTask({ teamSize: 2, intensity: 'heavy' });
    const tinyBaseline = assessTaskRisk({ snapshot: SNAPSHOT, task: tinyCrew });
    const vulnerabilityBefore = tinyBaseline.factors.some(
      (f) => f.key === 'team_vulnerability',
    );
    expect(vulnerabilityBefore).toBe(true);

    const result = simulate(tinyCrew, SNAPSHOT, tinyBaseline, {
      kind: 'reassign_teams',
      label: '+2 crew',
      params: { extraTeamMembers: 2 },
    });

    // 2 + 2 = 4 crew ≥ threshold(3) → the vulnerability modifier vanishes
    const vulnerabilityAfter = result.modified.factors.some(
      (f) => f.key === 'team_vulnerability',
    );
    expect(vulnerabilityAfter).toBe(false);
    expect(result.deltaScore).toBeLessThan(0);
  });

  it('change_zone: re-scores against the target zone snapshot', () => {
    const coolZone = makeSnapshot({
      zone: { id: 'phx-peoria', code: 'Zone G', name: 'Peoria' },
      tempC: 36,
    });
    const result = simulate(TASK, SNAPSHOT, BASELINE, {
      kind: 'change_zone',
      label: 'Relocate to Peoria',
      params: { targetZoneId: 'phx-peoria' },
    }, coolZone);

    // The modified assessment is computed against the cool-zone curve.
    expect(result.modified.avgTempC).toBeLessThan(BASELINE.avgTempC);
    expect(result.deltaScore).toBeLessThan(0);
    expect(result.summary).toContain('Peoria');
  });

  it('quantified output is complete: deltaScore, verdict, both window labels', () => {
    const result = simulate(TASK, SNAPSHOT, BASELINE, {
      kind: 'shift_time',
      label: 'Delay +4h',
      params: { shiftHours: 4 },
    });
    expect(Number.isFinite(result.deltaScore)).toBe(true);
    expect(['improved', 'worsened', 'neutral']).toContain(result.verdict);
    expect(result.windowLabel.length).toBeGreaterThan(0);
    expect(result.modifiedWindowLabel.length).toBeGreaterThan(0);
    expect(result.summary).toMatch(/\d+ → \d+/);
  });
});

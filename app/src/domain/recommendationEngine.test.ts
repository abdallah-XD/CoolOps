/**
 * CoolOps — Recommendation Engine Unit Tests (SOP §22)
 * ------------------------------------------------------------------
 * Covers: rule firing conditions, priorities, structured output
 * shape, and the reroute delta threshold.
 */

import { describe, it, expect } from 'vitest';
import { recommend } from './recommendationEngine';
import { assessTaskRisk } from './riskEngine';
import { findSaferWindow } from './schedulingEngine';
import { makeSnapshot, makeTask } from './testFixtures';

function ctxFor(task = makeTask(), citySnapshots = [makeSnapshot()]) {
  const snapshot = citySnapshots[0];
  const assessment = assessTaskRisk({ snapshot, task });
  return {
    assessment,
    task,
    snapshot,
    saferWindow: findSaferWindow(snapshot, task),
    citySnapshots,
  };
}

describe('recommendation rules', () => {
  it('severe + midday + heavy work → reschedule rule with priority 1 and critical severity', () => {
    const recs = recommend(ctxFor());
    const top = recs.find((r) => r.id === 'reschedule-severe-midday');
    expect(top).toBeDefined();
    expect(top!.priority).toBe(1);
    expect(top!.severity).toBe('critical');
  });

  it('low-risk task in a cool zone → single "proceed standard" advisory', () => {
    const snap = makeSnapshot({ tempC: 28, riskLevel: 'low' });
    const task = makeTask({
      startHour: 6,
      durationMinutes: 45,
      intensity: 'light',
      teamSize: 4,
      criticality: 'routine',
    });
    const recs = recommend(ctxFor(task, [snap]));
    expect(recs).toHaveLength(1);
    expect(recs[0].id).toBe('proceed-standard');
    expect(recs[0].severity).toBe('info');
  });

  it('long exposure above the split threshold → split rule with segment math', () => {
    const snap = makeSnapshot();
    const task = makeTask({ durationMinutes: 180 });
    const assessment = assessTaskRisk({ snapshot: snap, task });
    if (assessment.level !== 'low') {
      const recs = recommend(ctxFor(task, [snap]));
      const split = recs.find((r) => r.id === 'split-long-exposure');
      expect(split).toBeDefined();
      // 180 min / 60 min segments → 3
      expect(split!.title).toContain('3');
    }
  });

  it('reroute rule only fires when an alternative zone is ≥3°C cooler', () => {
    const hot = makeSnapshot();
    const barelyCooler = makeSnapshot({
      zone: { id: 'phx-peoria', code: 'Zone G', name: 'Peoria', landType: 'residential' },
      tempC: hot.observation.temperatureC - 1.5,
    });
    const muchCooler = makeSnapshot({
      zone: { id: 'phx-peoria', code: 'Zone G', name: 'Peoria', landType: 'residential' },
      tempC: hot.observation.temperatureC - 6,
    });

    const task = makeTask();
    const baseline = assessTaskRisk({ snapshot: hot, task });

    const noReroute = recommend({
      assessment: { ...baseline, level: 'moderate' },
      task,
      snapshot: hot,
      saferWindow: null,
      citySnapshots: [hot, barelyCooler],
    });
    expect(noReroute.find((r) => r.id === 'reroute-cooler-zone')).toBeUndefined();

    const reroute = recommend({
      assessment: { ...baseline, level: 'moderate' },
      task,
      snapshot: hot,
      saferWindow: null,
      citySnapshots: [hot, muchCooler],
    });
    const rule = reroute.find((r) => r.id === 'reroute-cooler-zone');
    expect(rule).toBeDefined();
    expect(rule!.action).toContain('Peoria');
  });

  it('small crew on heavy work → reinforcement advisory', () => {
    const snap = makeSnapshot();
    const task = makeTask({ teamSize: 2, intensity: 'heavy' });
    const assessment = assessTaskRisk({ snapshot: snap, task });
    const recs = recommend(ctxFor(task, [snap]));
    const reinforce = recs.find((r) => r.id === 'reinforce-team');
    expect(reinforce).toBeDefined();
    expect(reinforce!.rationale).toContain('2-person');
  });

  it('every recommendation is fully structured (title/severity/rationale/action/priority)', () => {
    const recs = recommend(ctxFor());
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) {
      expect(r.title.length).toBeGreaterThan(3);
      expect(['info', 'caution', 'warning', 'critical']).toContain(r.severity);
      expect(r.rationale.length).toBeGreaterThan(10);
      expect(r.action.length).toBeGreaterThan(10);
      expect([1, 2, 3]).toContain(r.priority);
    }
  });

  it('results are sorted by priority ascending', () => {
    const recs = recommend(ctxFor());
    const priorities = recs.map((r) => r.priority);
    const sorted = [...priorities].sort((a, b) => a - b);
    expect(priorities).toEqual(sorted);
  });
});

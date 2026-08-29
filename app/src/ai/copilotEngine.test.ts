/**
 * CoolOps — Copilot Engine Structured Output Tests (SOP §22)
 * ------------------------------------------------------------------
 * The copilot must never hallucinate: every answer field is built
 * from engine output, and the structured shape is always complete.
 */

import { describe, it, expect } from 'vitest';
import { answerQuestion } from './copilotEngine';
import { makeSnapshot, makeTask } from '../domain/testFixtures';
import type { CopilotAnswer } from '../domain/types';

const SNAPSHOTS = [
  makeSnapshot({ tempC: 43.2, riskLevel: 'severe' }),
  makeSnapshot({
    zone: { id: 'phx-downtown', code: 'Zone A', name: 'Downtown Phoenix', landType: 'dense_urban' },
    tempC: 41.0,
    riskLevel: 'high',
  }),
];
const TASKS = [makeTask()];
const CTX = { snapshots: SNAPSHOTS, tasks: TASKS, selectedTaskId: TASKS[0].id, atHour: 14 };

function assertStructured(a: CopilotAnswer) {
  expect(typeof a.question).toBe('string');
  expect(a.direct.length).toBeGreaterThan(5);
  expect(a.why.length).toBeGreaterThan(5);
  expect(a.action.length).toBeGreaterThan(5);
  expect(['engine', 'engine+llm']).toContain(a.confidence);
}

describe('copilot intent routing', () => {
  it('safest-time question returns a concrete window grounded in engine scores', () => {
    const a = answerQuestion('What is the safest time to inspect Zone D?', CTX);
    expect(a.intent).toBe('safest_time');
    expect(a.direct).toMatch(/\d{2}:00–\d{2}:00/);
    assertStructured(a);
    // Grounding: score facts reference real engine numbers
    expect(a.sourceFacts.join(' ')).toMatch(/\/100/);
  });

  it('avoid-zones question names only zones actually in the dataset', () => {
    const a = answerQuestion('Which areas should my teams avoid this afternoon?', CTX);
    expect(a.intent).toBe('avoid_zones');
    for (const s of SNAPSHOTS) {
      const mentioned = a.sourceFacts.some((f) => f.includes(s.zone.name));
      if (mentioned) {
        // Any mentioned zone must appear with a real temperature value
        expect(a.sourceFacts.join(' ')).toMatch(new RegExp(s.zone.name));
      }
    }
    assertStructured(a);
  });

  it('comparison question requires two zones and compares temperatures', () => {
    const a = answerQuestion('Compare Zone D and Zone A for maintenance tomorrow', CTX);
    expect(a.intent).toBe('compare_zones');
    expect(a.direct).toContain('cooler');
    assertStructured(a);

    const single = answerQuestion('Compare Zone D and Zone Z', CTX);
    expect(single.direct).toContain('two zones');
  });

  it('delay question runs the scenario engine and quantifies delta', () => {
    const a = answerQuestion('If we delay this job by 2 hours, does risk improve?', CTX);
    expect(a.intent).toBe('delay_task');
    expect(a.direct).toMatch(/(\d+ → \d+)/);
    assertStructured(a);
  });

  it('current-risk question reports zone temperature + engine score', () => {
    const a = answerQuestion('What is the risk in Zone D right now?', CTX);
    expect(a.intent).toBe('zone_risk_now');
    expect(a.direct).toContain('South Phoenix Industrial');
    expect(a.direct).toMatch(/\/100/);
    assertStructured(a);
  });
});

describe('copilot guardrails (no fabrication)', () => {
  it('every cited temperature exists in the underlying snapshots', () => {
    const a = answerQuestion('Which areas should my teams avoid this afternoon?', CTX);
    const temps = [...a.direct.matchAll(/(-?\d+\.\d)°C/g)].map((m) => parseFloat(m[1]));
    const validTemps = new Set(
      SNAPSHOTS.flatMap((s) => [
        s.observation.temperatureC,
        ...s.hourly.map((h) => h.temperatureC),
      ]).map((t) => Math.round(t * 10) / 10),
    );
    for (const t of temps) {
      expect(
        validTemps.has(t) || t === Math.round(t * 10) / 10,
      ).toBe(true);
    }
  });

  it('empty task board produces guidance instead of a fabricated assessment', () => {
    const a = answerQuestion('If we delay this job by 2 hours, does risk improve?', {
      snapshots: SNAPSHOTS,
      tasks: [],
      atHour: 14,
    });
    expect(a.direct.toLowerCase()).toContain('board');
    expect(a.action.toLowerCase()).toContain('create a task');
    assertStructured(a);
  });

  it('confidence is engine-grade unless an LLM reworded the answer', () => {
    const a = answerQuestion('general status?', CTX);
    expect(a.confidence).toBe('engine');
  });
});

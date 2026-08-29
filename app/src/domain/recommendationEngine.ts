/**
 * CoolOps AI — Recommendation Engine (rule-based)
 * ------------------------------------------------------------------
 * Translates a RiskAssessment (+ zone context) into prioritized,
 * operational recommendations. Rules are explicit and ordered:
 * the first matching rule carries priority 1.
 *
 * Every recommendation is structured (title / severity / rationale /
 * action / alternative) so the copilot can verbalize it without
 * inventing anything.
 */

import { SCORING } from '../config/scoring';
import { SaferWindow, Task, RiskAssessment, Recommendation, ZoneHeatSnapshot } from './types';
import { coolestZone } from './schedulingEngine';

function isMidday(task: Task): boolean {
  const end = task.startHour + task.durationMinutes / 60;
  return task.startHour < SCORING.hotWindow.end && end > SCORING.hotWindow.start;
}

const fmt = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;

export interface RecommendationContext {
  assessment: RiskAssessment;
  task: Task;
  snapshot: ZoneHeatSnapshot;
  saferWindow: SaferWindow | null;
  /** Snapshots of alternative zones in the same city (for reroute rules). */
  citySnapshots: ZoneHeatSnapshot[];
}

export function recommend(ctx: RecommendationContext): Recommendation[] {
  const { assessment, task, snapshot, saferWindow, citySnapshots } = ctx;
  const recs: Recommendation[] = [];
  const zoneName = `${snapshot.zone.name} (${snapshot.zone.code})`;
  const window = `${fmt(task.startHour)}–${fmt(task.startHour + Math.ceil(task.durationMinutes / 60))}`;

  /* R1 — severe + midday + physically demanding → hard reschedule */
  if (assessment.level === 'severe' && isMidday(task) && task.intensity !== 'light') {
    recs.push({
      id: 'reschedule-severe-midday',
      title: 'Reschedule out of the critical heat band',
      severity: 'critical',
      rationale: `Risk score ${assessment.score}/100 (severe) with ${task.intensity} work at ${zoneName} during ${window}, overlapping the ${SCORING.hotWindow.start}:00–${SCORING.hotWindow.end}:00 peak. Window average ${assessment.avgTempC}°C, peak ${assessment.peakTempC}°C.`,
      action: saferWindow
        ? `Move the task to ${fmt(saferWindow.startHour)}–${fmt(saferWindow.endHour)} — risk drops by ${saferWindow.improvementPts} pts to ${saferWindow.score}.`
        : 'Move the task to the early morning window (05:00–07:00) tomorrow.',
      alternative: saferWindow ? undefined : 'If it cannot move, split into ≤60 min segments with shaded breaks.',
      priority: 1,
    });
  }

  /* R2 — severe + critical task → cannot postpone: protect the crew */
  if (assessment.level === 'severe' && task.criticality === 'critical') {
    recs.push({
      id: 'protect-critical-task',
      title: 'Critical task: enforce protected-exposure protocol',
      severity: 'critical',
      rationale: `Task is critical and cannot be deferred, but ${zoneName} is at ${assessment.avgTempC}°C average exposure — direct severity ${assessment.score}/100.`,
      action: `Cap continuous exposure at ${SCORING.splitSegmentMinutes} min, dispatch a backup team for rotation, mandatory hydration every 20 min, heat-stress monitor on site.`,
      priority: 1,
    });
  }

  /* R3 — high + long duration → split the task */
  if (
    (assessment.level === 'high' || assessment.level === 'severe') &&
    task.durationMinutes > SCORING.splitSegmentMinutes
  ) {
    const segments = Math.ceil(task.durationMinutes / SCORING.splitSegmentMinutes);
    recs.push({
      id: 'split-long-exposure',
      title: `Split into ${segments} shorter exposure windows`,
      severity: 'warning',
      rationale: `${task.durationMinutes} min continuous exposure pushes cumulative burden into the ${assessment.level} band (${assessment.score}/100).`,
      action: `Break the job into ${segments} segments of ≤${SCORING.splitSegmentMinutes} min with ≥30 min shaded recovery between segments.`,
      priority: 2,
    });
  }

  /* R4 — moderate/high + meaningfully cooler zone exists → reroute */
  if (assessment.level === 'moderate' || assessment.level === 'high') {
    const others = citySnapshots.filter((s) => s.zone.id !== snapshot.zone.id);
    const cool = coolestZone(others);
    if (cool) {
      const delta = snapshot.observation.temperatureC - cool.observation.temperatureC;
      if (delta >= 3) {
        recs.push({
          id: 'reroute-cooler-zone',
          title: `Consider rerouting to ${cool.zone.name}`,
          severity: 'caution',
          rationale: `${cool.zone.name} is currently ${delta.toFixed(1)}°C cooler than ${zoneName} (${cool.observation.temperatureC.toFixed(1)}°C vs ${snapshot.observation.temperatureC.toFixed(1)}°C).`,
          action: `If the work order allows, relocate to ${cool.zone.name} (${cool.zone.code}) for this window.`,
          alternative: 'Otherwise keep the zone but apply the safer-window shift above.',
          priority: 3,
        });
      }
    }
  }

  /* R5 — small team on demanding work → reinforce */
  if (task.teamSize < 3 && task.intensity === 'heavy' && assessment.level !== 'low') {
    recs.push({
      id: 'reinforce-team',
      title: 'Reinforce the field team',
      severity: 'caution',
      rationale: `A ${task.teamSize}-person crew on heavy work loses rotation capacity in heat — vulnerability already adds points to the score.`,
      action: 'Add at least one crew member or stage a backup team on standby.',
      priority: 3,
    });
  }

  /* R6 — high band generally → hydration & monitoring advisory */
  if (assessment.level === 'high') {
    recs.push({
      id: 'heat-protocol-high',
      title: 'Activate high-heat work protocol',
      severity: 'warning',
      rationale: `Score ${assessment.score}/100 in the high band at ${zoneName}.`,
      action: 'Mandatory shaded rest every 45 min, electrolyte replacement, buddy-check every 30 min.',
      priority: 2,
    });
  }

  /* R7 — low → proceed */
  if (assessment.level === 'low' && recs.length === 0) {
    recs.push({
      id: 'proceed-standard',
      title: 'Proceed under standard protocol',
      severity: 'info',
      rationale: `Risk score ${assessment.score}/100 (low) — thermal conditions are within safe operating range for this window.`,
      action: 'Execute as planned with standard hydration and PPE.',
      priority: 3,
    });
  }

  return dedupe(recs).sort((a, b) => a.priority - b.priority);
}

function dedupe(recs: Recommendation[]): Recommendation[] {
  const seen = new Set<string>();
  return recs.filter((r) => (seen.has(r.id) ? false : (seen.add(r.id), true)));
}

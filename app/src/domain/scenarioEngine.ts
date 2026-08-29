/**
 * CoolOps AI — Scenario Engine (what-if simulation)
 * ------------------------------------------------------------------
 * Applies a hypothetical change to a task, re-scores it with the
 * Risk Engine and quantifies the delta vs the baseline.
 *
 * Supported scenario kinds:
 *  - shift_time       : move the start by ±N hours
 *  - reduce_duration  : shorten continuous exposure
 *  - change_zone      : relocate to another zone snapshot
 *  - split_windows    : divide into N segments with recovery gaps
 *  - reassign_teams   : add/withdraw crew members
 */

import { assessTaskRisk } from './riskEngine';
import { windowLabel } from './riskEngine';
import {
  RiskAssessment,
  ScenarioChange,
  SimulationResult,
  Task,
  ZoneHeatSnapshot,
} from './types';

export function simulate(
  baselineTask: Task,
  baselineSnapshot: ZoneHeatSnapshot,
  baseline: RiskAssessment,
  change: ScenarioChange,
  /** Snapshot of the target zone (required for change_zone). */
  targetSnapshot?: ZoneHeatSnapshot,
): SimulationResult {
  let task: Task = { ...baselineTask };
  let snapshot = baselineSnapshot;
  const p = change.params;

  switch (change.kind) {
    case 'shift_time': {
      const shifted = task.startHour + (p.shiftHours ?? 0);
      task = { ...task, startHour: ((shifted % 24) + 24) % 24 };
      break;
    }
    case 'reduce_duration':
      task = { ...task, durationMinutes: Math.max(15, p.durationMinutes ?? task.durationMinutes) };
      break;
    case 'change_zone':
      if (targetSnapshot) {
        snapshot = targetSnapshot;
        task = { ...task, zoneId: targetSnapshot.zone.id };
      }
      break;
    case 'split_windows':
      // Splitting lowers the *continuous* exposure: model as shorter
      // effective duration for the peak segment (recovery gaps off-set heat).
      task = { ...task, durationMinutes: Math.max(30, Math.round(task.durationMinutes / Math.max(2, p.segments ?? 2))) };
      break;
    case 'reassign_teams':
      task = { ...task, teamSize: Math.max(1, task.teamSize + (p.extraTeamMembers ?? 1)) };
      break;
  }

  const modified = assessTaskRisk({ snapshot, task });
  const deltaScore = modified.score - baseline.score; // negative = safer
  const verdict = deltaScore <= -3 ? 'improved' : deltaScore >= 3 ? 'worsened' : 'neutral';

  return {
    change,
    baseline,
    modified,
    deltaScore,
    verdict,
    summary: buildSummary(change, baseline, modified, deltaScore, task, snapshot),
    windowLabel: windowLabel(baselineTask.startHour, baselineTask.durationMinutes),
    modifiedWindowLabel: windowLabel(task.startHour, task.durationMinutes),
  };
}

function buildSummary(
  change: ScenarioChange,
  baseline: RiskAssessment,
  modified: RiskAssessment,
  delta: number,
  task: Task,
  snapshot: ZoneHeatSnapshot,
): string {
  const dir = delta < 0 ? `improves risk by ${Math.abs(delta)} pts` : delta > 0 ? `worsens risk by ${delta} pts` : 'keeps risk unchanged';
  const band =
    modified.level !== baseline.level
      ? ` Risk band moves ${baseline.level} → ${modified.level}.`
      : '';
  switch (change.kind) {
    case 'shift_time':
      return `Shifting start to ${String(task.startHour).padStart(2, '0')}:00 ${dir} (${baseline.score} → ${modified.score}).${band}`;
    case 'reduce_duration':
      return `Cutting continuous exposure to ${task.durationMinutes} min ${dir} (${baseline.score} → ${modified.score}).${band}`;
    case 'change_zone':
      return `Relocating to ${snapshot.zone.name} ${dir} (${baseline.score} → ${modified.score}); window avg ${modified.avgTempC}°C vs ${baseline.avgTempC}°C.${band}`;
    case 'split_windows':
      return `Splitting into segments of ${task.durationMinutes} min ${dir} (${baseline.score} → ${modified.score}).${band}`;
    case 'reassign_teams':
      return `Adjusting crew to ${task.teamSize} ${dir} (${baseline.score} → ${modified.score}).${band}`;
    default:
      return `Scenario ${dir}.${band}`;
  }
}

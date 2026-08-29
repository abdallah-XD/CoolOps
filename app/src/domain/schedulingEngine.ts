/**
 * CoolOps AI — Scheduling Engine
 * ------------------------------------------------------------------
 * Finds the safest execution window for a task inside a zone by
 * sliding the task's duration across the operating day (05:00–23:00)
 * and scoring each candidate with the Risk Engine.
 *
 * Deterministic: given the same snapshot + task, the same window is
 * returned. The engine never suggests a window whose gain is below
 * SCORING.saferWindowMinGain — "safer" must be meaningful.
 */

import { SCORING } from '../config/scoring';
import { assessTaskRisk } from './riskEngine';
import { SaferWindow, Task, ZoneHeatSnapshot } from './types';

export const OPERATING_DAY = { start: 5, end: 23 };

export interface ScheduleCandidate extends SaferWindow {
  level: string;
}

/**
 * Score every feasible start hour for the task and rank them.
 * Returns candidates sorted safest-first (excluding the current window).
 */
export function rankWindows(
  snapshot: ZoneHeatSnapshot,
  task: Task,
): ScheduleCandidate[] {
  const candidates: ScheduleCandidate[] = [];
  const baseline = assessTaskRisk({ snapshot, task });

  const latestStart = OPERATING_DAY.end - Math.ceil(task.durationMinutes / 60);
  for (let h = OPERATING_DAY.start; h <= latestStart; h++) {
    if (h === task.startHour) continue;
    const candidateTask: Task = { ...task, startHour: h };
    const assessment = assessTaskRisk({ snapshot, task: candidateTask });
    const hours = Math.max(1, Math.round(task.durationMinutes / 60));
    candidates.push({
      startHour: h,
      endHour: h + hours,
      avgTempC: assessment.avgTempC,
      score: assessment.score,
      improvementPts: baseline.score - assessment.score,
      level: assessment.level,
    });
  }
  return candidates.sort((a, b) => a.score - b.score || a.startHour - b.startHour);
}

/**
 * Best meaningfully-safer alternative window, or null when the current
 * window is already the (near-)optimal choice.
 */
export function findSaferWindow(
  snapshot: ZoneHeatSnapshot,
  task: Task,
): SaferWindow | null {
  const ranked = rankWindows(snapshot, task);
  const best = ranked[0];
  if (!best || best.improvementPts < SCORING.saferWindowMinGain) return null;
  return best;
}

/** Coolest zone snapshot among candidates — used for reroute advice. */
export function coolestZone(snapshots: ZoneHeatSnapshot[]): ZoneHeatSnapshot | null {
  if (snapshots.length === 0) return null;
  return [...snapshots].sort(
    (a, b) => a.observation.temperatureC - b.observation.temperatureC,
  )[0];
}

/**
 * CoolOps AI — Alert Service
 * ------------------------------------------------------------------
 * Derives an operational alert feed from zone snapshots + task list.
 * Alerts are rule-generated, severity-graded and actionable — never
 * decorative.
 */

import { assessTaskRisk } from '../domain/riskEngine';
import { recommend } from '../domain/recommendationEngine';
import { findSaferWindow } from '../domain/schedulingEngine';
import { Alert, RiskAssessment, Task, ZoneHeatSnapshot } from '../domain/types';

let seq = 0;
const nextId = () => `alert-${Date.now().toString(36)}-${seq++}`;

export function buildAlerts(
  snapshots: ZoneHeatSnapshot[],
  tasks: Task[],
  atHour: number,
): Alert[] {
  const alerts: Alert[] = [];
  const byZone = new Map(snapshots.map((s) => [s.zone.id, s]));

  /* Zone-level heat alerts */
  const severeZones = snapshots.filter((s) => s.observation.riskLevel === 'severe');
  const highZones = snapshots.filter((s) => s.observation.riskLevel === 'high');

  if (severeZones.length > 0) {
    alerts.push({
      id: nextId(),
      severity: 'critical',
      title: `Extreme heat warning — ${severeZones.length} zone${severeZones.length > 1 ? 's' : ''}`,
      message: `${severeZones.map((s) => `${s.zone.name} (${s.observation.temperatureC.toFixed(1)}°C)`).join(', ')} currently in the severe band.`,
      actionHint: 'Suspend non-critical field work in these zones; enforce protected-exposure protocol for critical jobs.',
      zoneId: severeZones[0].zone.id,
      createdAt: new Date().toISOString(),
    });
  }
  if (highZones.length > 0) {
    alerts.push({
      id: nextId(),
      severity: 'warning',
      title: `High heat advisory — ${highZones.length} zone${highZones.length > 1 ? 's' : ''}`,
      message: `${highZones.map((s) => s.zone.name).join(', ')} in the high band through the afternoon peak.`,
      actionHint: 'Shift discretionary tasks out of 11:00–17:00; hydration cycle every 45 min.',
      zoneId: highZones[0].zone.id,
      createdAt: new Date().toISOString(),
    });
  }

  /* Task-level alerts from the risk engine */
  for (const task of tasks) {
    if (task.status === 'completed') continue;
    const snapshot = byZone.get(task.zoneId);
    if (!snapshot) continue;
    const assessment: RiskAssessment = assessTaskRisk({ snapshot, task });
    if (assessment.level === 'low') continue;

    const recs = recommend({
      assessment,
      task,
      snapshot,
      saferWindow: findSaferWindow(snapshot, task),
      citySnapshots: snapshots,
    });
    const top = recs[0];
    if (!top) continue;

    alerts.push({
      id: nextId(),
      severity: assessment.level === 'severe' ? 'critical' : assessment.level === 'high' ? 'warning' : 'caution',
      title: `${task.title} — ${assessment.level} risk (${assessment.score}/100)`,
      message: top.rationale,
      actionHint: top.action,
      zoneId: task.zoneId,
      createdAt: new Date().toISOString(),
    });
  }

  const rank = { critical: 0, warning: 1, caution: 2, info: 3 } as const;
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]).slice(0, 12);
}

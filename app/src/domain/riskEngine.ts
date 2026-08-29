/**
 * CoolOps AI — Heat Risk Engine (deterministic)
 * ------------------------------------------------------------------
 * Converts (Zone heat snapshot × Task parameters) into a transparent
 * 0–100 operational risk score with a full factor trace.
 *
 * Design guarantees:
 *  - Pure function of its inputs — same input, same score, always.
 *  - No LLM, no network, no clock reads (hour comes from the task).
 *  - Every point of the score is attributable via RiskFactor[].
 *
 * Score philosophy (see src/config/scoring.ts):
 *   temperature severity  38%   the dominant physical driver
 *   API risk_level        24%   FortyGuard's own classification
 *   hour-of-day exposure  14%   diurnal curve across the window
 *   duration burden       12%   cumulative exposure minutes
 *   task intensity        12%   metabolic load of the work
 *  + bounded modifiers: small-team vulnerability, zone sensitivity
 */

import {
  SCORING,
  interpolate,
  levelForScore,
} from '../config/scoring';
import {
  HourlyPoint,
  RiskAssessment,
  RiskFactor,
  RiskLevel,
  Task,
  Zone,
  ZoneHeatSnapshot,
} from './types';

/* ────────────────────────────── helpers ──────────────────────────────── */

function hourScore(hour: number): number {
  return interpolate(SCORING.hourCurve, hour);
}

/** Average hour-curve exposure across the task window (peak-weighted). */
function windowExposureScore(startHour: number, durationMinutes: number): number {
  const hours = Math.max(1, Math.round(durationMinutes / 60));
  let sum = 0;
  let peak = 0;
  for (let i = 0; i < hours; i++) {
    const h = (startHour + i) % 24;
    const s = hourScore(h);
    sum += s;
    peak = Math.max(peak, s);
  }
  const avg = sum / hours;
  // 70% average + 30% peak: sustained heat matters most, spikes still count.
  return 0.7 * avg + 0.3 * peak;
}

/** Peak & mean zone temperature across the task window. */
function windowTemps(
  hourly: HourlyPoint[],
  startHour: number,
  durationMinutes: number,
): { peak: number; avg: number } {
  const hours = Math.max(1, Math.round(durationMinutes / 60));
  const values: number[] = [];
  for (let i = 0; i < hours; i++) {
    const h = (startHour + i) % 24;
    values.push(hourly[h]?.temperatureC ?? hourly[hourly.length - 1].temperatureC);
  }
  return {
    peak: Math.max(...values),
    avg: values.reduce((a, b) => a + b, 0) / values.length,
  };
}

function isHotWindow(startHour: number, durationMinutes: number): boolean {
  const end = startHour + durationMinutes / 60;
  return startHour < SCORING.hotWindow.end && end > SCORING.hotWindow.start;
}

const fmtHour = (h: number) => `${String(h % 24).padStart(2, '0')}:00`;
export const windowLabel = (startHour: number, durationMinutes: number) =>
  `${fmtHour(startHour)}–${fmtHour(startHour + Math.ceil(durationMinutes / 60))}`;

/* ─────────────────────────── core assessment ─────────────────────────── */

export interface RiskEngineInput {
  snapshot: ZoneHeatSnapshot;
  task: Task;
}

/**
 * Assess the operational heat risk of a task planned inside a zone.
 * The snapshot supplies live/mock heat data; the task supplies the
 * human factors (timing, duration, intensity, team size).
 */
export function assessTaskRisk({ snapshot, task }: RiskEngineInput): RiskAssessment {
  const factors: RiskFactor[] = [];

  /* 1 — temperature severity across the exposure window */
  const { peak, avg } = windowTemps(snapshot.hourly, task.startHour, task.durationMinutes);
  const effectiveTemp = Math.max(avg, 0.6 * peak + 0.4 * snapshot.observation.feelsLikeC);
  const tempRaw = interpolate(SCORING.tempCurve, effectiveTemp);
  factors.push({
    key: 'temperature',
    label: 'Temperature severity',
    raw: round1(tempRaw),
    weight: SCORING.weights.temperature,
    contribution: round1(tempRaw * SCORING.weights.temperature),
    detail: `Window avg ${avg.toFixed(1)}°C / peak ${peak.toFixed(1)}°C (feels-like ${snapshot.observation.feelsLikeC.toFixed(1)}°C) → severity ${round1(tempRaw)}/100`,
  });

  /* 2 — FortyGuard API risk level */
  const apiRaw = SCORING.apiRiskLevelScore[snapshot.observation.riskLevel];
  factors.push({
    key: 'api_risk',
    label: 'FortyGuard risk level',
    raw: apiRaw,
    weight: SCORING.weights.apiRisk,
    contribution: round1(apiRaw * SCORING.weights.apiRisk),
    detail: `Zone classified "${snapshot.observation.riskLevel}" by FortyGuard intelligence`,
  });

  /* 3 — hour-of-day exposure */
  const hourRaw = windowExposureScore(task.startHour, task.durationMinutes);
  factors.push({
    key: 'hour_exposure',
    label: 'Time-of-day exposure',
    raw: round1(hourRaw),
    weight: SCORING.weights.hourExposure,
    contribution: round1(hourRaw * SCORING.weights.hourExposure),
    detail: isHotWindow(task.startHour, task.durationMinutes)
      ? `Window overlaps the ${SCORING.hotWindow.start}:00–${SCORING.hotWindow.end}:00 critical heat band`
      : `Window avoids the ${SCORING.hotWindow.start}:00–${SCORING.hotWindow.end}:00 critical heat band`,
  });

  /* 4 — duration burden */
  const durRaw = interpolate(SCORING.durationCurve, task.durationMinutes);
  factors.push({
    key: 'duration',
    label: 'Exposure duration',
    raw: round1(durRaw),
    weight: SCORING.weights.duration,
    contribution: round1(durRaw * SCORING.weights.duration),
    detail: `${task.durationMinutes} min of continuous field exposure`,
  });

  /* 5 — task intensity */
  const intRaw = SCORING.intensityScore[task.intensity];
  factors.push({
    key: 'intensity',
    label: 'Workload intensity',
    raw: intRaw,
    weight: SCORING.weights.intensity,
    contribution: round1(intRaw * SCORING.weights.intensity),
    detail: `${task.intensity} physical load · ${task.type.replace('_', ' ')}`,
  });

  let score = factors.reduce((acc, f) => acc + f.contribution, 0);

  /* 6 — bounded modifier: small-team vulnerability */
  const { threshold, maxPts } = SCORING.modifiers.smallTeamPenalty;
  if (task.teamSize < threshold && task.intensity !== 'light') {
    const pts = Math.min(maxPts, (threshold - task.teamSize) * 4);
    score += pts;
    factors.push({
      key: 'team_vulnerability',
      label: 'Team vulnerability',
      raw: pts,
      weight: 0,
      contribution: round1(pts),
      detail: `${task.teamSize}-person team on ${task.intensity} work — reduced rotation capacity`,
    });
  }

  /* 7 — bounded modifier: zone land-type sensitivity */
  const zonePts = SCORING.modifiers.zoneSensitivity[snapshot.zone.landType];
  if (zonePts !== 0) {
    score += zonePts;
    factors.push({
      key: 'zone_sensitivity',
      label: 'Zone sensitivity',
      raw: zonePts,
      weight: 0,
      contribution: round1(zonePts),
      detail: `${snapshot.zone.landType.replace('_', ' ')} environment ${zonePts > 0 ? 'amplifies' : 'mitigates'} heat stress`,
    });
  }

  score = Math.round(clamp(score, 0, 100));

  return {
    score,
    level: levelForScore(score),
    factors,
    startHour: task.startHour,
    endHour: task.startHour + Math.ceil(task.durationMinutes / 60),
    peakTempC: round1(peak),
    avgTempC: round1(avg),
    generatedAt: new Date().toISOString(),
    engineVersion: SCORING.engineVersion,
  };
}

/* ────────────────────── zone-level ambient scoring ────────────────────── */

/**
 * Ambient risk of a zone right now — task-independent. Used by the
 * map, the alerts feed and the copilot's "avoid zones" reasoning.
 */
export function assessZoneNow(snapshot: ZoneHeatSnapshot, atHour: number): RiskAssessment {
  const ghostTask: Task = {
    id: `ambient-${snapshot.zone.id}`,
    title: 'Ambient exposure',
    type: 'inspection',
    cityId: snapshot.zone.cityId,
    zoneId: snapshot.zone.id,
    startHour: atHour,
    durationMinutes: 60,
    teamSize: 4,
    intensity: 'moderate',
    criticality: 'routine',
    date: snapshot.observation.observedAt.slice(0, 10),
    status: 'planned',
  };
  return assessTaskRisk({ snapshot, task: ghostTask });
}

/** Ambient level for a zone at an hour — convenience for map coloring. */
export function zoneLevelAt(snapshot: ZoneHeatSnapshot, atHour: number): RiskLevel {
  return assessZoneNow(snapshot, atHour).level;
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}
function round1(v: number) {
  return Math.round(v * 10) / 10;
}

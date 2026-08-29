/**
 * CoolOps AI — Domain Model
 * ------------------------------------------------------------------
 * Pure TypeScript entities shared across engines, services and UI.
 * No framework imports here: the domain layer is deterministic and
 * unit-testable in isolation (see src/domain/*.test.ts).
 */

/* ────────────────────────────── Primitives ───────────────────────────── */

export type RiskLevel = 'low' | 'moderate' | 'high' | 'severe';

export const RISK_ORDER: Record<RiskLevel, number> = {
  low: 0,
  moderate: 1,
  high: 2,
  severe: 3,
};

export type TaskIntensity = 'light' | 'moderate' | 'heavy';
export type TaskCriticality = 'routine' | 'important' | 'critical';
export type TaskStatus = 'planned' | 'active' | 'completed' | 'blocked';

export type TaskType =
  | 'inspection'
  | 'maintenance'
  | 'construction'
  | 'delivery'
  | 'utilities'
  | 'cleaning'
  | 'event_support'
  | 'emergency';

export type LandType =
  | 'dense_urban'
  | 'industrial'
  | 'residential'
  | 'coastal'
  | 'green_space'
  | 'commercial'
  | 'transit_hub';

export interface GeoPoint {
  lat: number;
  lon: number;
}

/* ───────────────────────────── Heat entities ──────────────────────────── */

export interface City {
  id: string;
  name: string;
  country: string;
  center: GeoPoint;
  /** Leaflet zoom for the city extent */
  zoom: number;
}

/** A hyperlocal zone inside a city — the unit of heat intelligence. */
export interface Zone {
  id: string;
  cityId: string;
  /** Short operational code, e.g. "Zone B" — used in copilot language. */
  code: string;
  name: string;
  center: GeoPoint;
  /** Circle radius in meters for the map layer. */
  radiusM: number;
  landType: LandType;
  /** −10..+10 °C offset vs the city base curve (urban heat island signal). */
  heatOffsetC: number;
}

/** One normalized heat reading for a zone (live from FortyGuard or mock). */
export interface HeatObservation {
  zoneId: string;
  observedAt: string; // ISO timestamp
  temperatureC: number;
  feelsLikeC: number;
  riskLevel: RiskLevel;
  source: 'live' | 'mock';
}

/** Hourly temperature curve for a zone — drives scheduling & simulation. */
export interface HourlyPoint {
  /** 0..23 */
  hour: number;
  temperatureC: number;
  riskLevel: RiskLevel;
}

export interface ZoneHeatSnapshot {
  zone: Zone;
  observation: HeatObservation;
  hourly: HourlyPoint[];
  /** City-wide reference temperature at the same moment. */
  cityReferenceC: number;
}

/* ─────────────────────────────── Tasks ────────────────────────────────── */

export interface Task {
  id: string;
  title: string;
  type: TaskType;
  cityId: string;
  zoneId: string;
  /** Local start hour 0..23 */
  startHour: number;
  /** Minutes of field exposure */
  durationMinutes: number;
  teamSize: number;
  intensity: TaskIntensity;
  criticality: TaskCriticality;
  /** ISO date the task is planned for (yyyy-mm-dd). */
  date: string;
  status: TaskStatus;
}

/* ─────────────────────────── Risk assessment ──────────────────────────── */

export type RiskFactorKey =
  | 'temperature'
  | 'api_risk'
  | 'hour_exposure'
  | 'duration'
  | 'intensity'
  | 'team_vulnerability'
  | 'zone_sensitivity';

/** One transparent, auditable contribution to the final score. */
export interface RiskFactor {
  key: RiskFactorKey;
  label: string;
  /** Normalised sub-score 0..100 before weighting. */
  raw: number;
  /** Config weight 0..1 (see SCORING_CONFIG). */
  weight: number;
  /** weight × raw — points contributed to the final score. */
  contribution: number;
  detail: string;
}

export interface RiskAssessment {
  /** Deterministic 0..100 operational heat-risk score. */
  score: number;
  level: RiskLevel;
  factors: RiskFactor[];
  /** Exposure window in local hours, e.g. 12 → "12:00–14:00" */
  startHour: number;
  endHour: number;
  /** Peak & mean temperature felt across the window. */
  peakTempC: number;
  avgTempC: number;
  generatedAt: string;
  engineVersion: string;
}

/* ──────────────────────────── Guidance ────────────────────────────────── */

export type AlertSeverity = 'info' | 'caution' | 'warning' | 'critical';

export interface Recommendation {
  id: string;
  title: string;
  severity: AlertSeverity;
  rationale: string;
  action: string;
  alternative?: string;
  /** 1 = act first. */
  priority: 1 | 2 | 3;
}

export interface SaferWindow {
  startHour: number;
  endHour: number;
  avgTempC: number;
  score: number;
  /** Points of risk-score improvement vs the assessed window. */
  improvementPts: number;
}

/* ──────────────────────────── Simulation ──────────────────────────────── */

export type ScenarioKind =
  | 'shift_time'
  | 'reduce_duration'
  | 'change_zone'
  | 'split_windows'
  | 'reassign_teams';

export interface ScenarioChange {
  kind: ScenarioKind;
  label: string;
  /** Kind-specific payload, validated by the scenario engine. */
  params: {
    shiftHours?: number;
    targetZoneId?: string;
    durationMinutes?: number;
    segments?: number;
    extraTeamMembers?: number;
  };
}

export interface SimulationResult {
  change: ScenarioChange;
  baseline: RiskAssessment;
  modified: RiskAssessment;
  deltaScore: number; // negative = improvement
  verdict: 'improved' | 'worsened' | 'neutral';
  summary: string;
  windowLabel: string;
  modifiedWindowLabel: string;
}

/* ───────────────────────────── Alerts ─────────────────────────────────── */

export interface Alert {
  id: string;
  severity: AlertSeverity;
  title: string;
  message: string;
  actionHint: string;
  zoneId?: string;
  createdAt: string;
}

/* ───────────────────────────── Copilot ────────────────────────────────── */

export type CopilotIntent =
  | 'safest_time'
  | 'avoid_zones'
  | 'compare_zones'
  | 'delay_task'
  | 'zone_risk_now'
  | 'task_risk'
  | 'general_plan';

export interface CopilotAnswer {
  question: string;
  intent: CopilotIntent;
  direct: string;
  why: string;
  action: string;
  riskNote: string;
  /** Facts extracted from engine outputs — the answer's evidence base. */
  sourceFacts: string[];
  confidence: 'engine' | 'engine+llm';
}

/**
 * CoolOps — Heat Intelligence Report Service
 * ------------------------------------------------------------------
 * Official flow (docs-api.fortyguard.com/docs/heat-intelligence):
 *
 *   1. POST /v1/heat_intelligence
 *      { latitude, longitude, temperature, date, analysis }
 *      analysis ⊆ ["geographic","environmental","urban","events",
 *                  "anthropogenic"]
 *   2. Poll GET /v1/status/{activity_id}
 *   3. When Completed → data.result.download_link = temporary signed
 *      URL to a multi-dimensional PDF intelligence report.
 *
 * Docs call-outs honoured here:
 *   - "Report generation may take several minutes" → generous timeout.
 *   - "The download_link is temporary. Use it immediately... stop
 *     polling once Completed and download_link are returned."
 *   - The full signed URL must not be logged or shared.
 */

import { City } from '../../domain/types';
import {
  FG_ENDPOINTS,
  FortyGuardError,
  hasApiKey,
  submitJob,
  waitForTask,
} from './client';
import { assertValidApiDate, localDateString, resolveRequestDate } from './dateGuard';
import { CreditGuard } from './creditGuard';

export type ReportState = 'idle' | 'generating' | 'ready' | 'failed';

const VALID_ANALYSES = [
  'geographic',
  'environmental',
  'urban',
  'events',
  'anthropogenic',
] as const;

export type AnalysisCategory = (typeof VALID_ANALYSES)[number];

/** Report generation is explicitly documented as potentially minutes-long. */
const REPORT_POLL_TIMEOUT_MS = 5 * 60 * 1000;

/** Extract the signed download link from a completed status result. */
export function extractDownloadLink(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, any>;
  const link =
    r?.download_link ??
    r?.data?.download_link ??
    r?.result?.download_link;
  return typeof link === 'string' && link.startsWith('http') ? link : null;
}

/**
 * Generate an official FortyGuard Heat Intelligence PDF report for a
 * city center and resolve with its temporary download link.
 * Rejects with FortyGuardError on auth/failure/timeout.
 */
export async function generateHeatReport(
  city: City,
  currentTempC: number,
  options?: {
    /** yyyy-mm-dd; defaults to today (validated against API window). */
    date?: string;
    analysis?: AnalysisCategory[];
    timeoutMs?: number;
  },
): Promise<{ downloadLink: string; activityId: string }> {
  if (!hasApiKey()) {
    throw new FortyGuardError(
      'FortyGuard API key not configured — reports require live access.',
      'auth',
    );
  }
  // Reports are the most expensive call type — count them against the
  // env budget so the demo can never drain the cycle on one click.
  if (!CreditGuard.allowEnv()) {
    throw new FortyGuardError(
      'Credit budget exhausted — refill CreditGuard before generating reports.',
      'api',
    );
  }
  CreditGuard.recordEnv();

  // heat_intelligence accepts a DATE only (no time) — today is always
  // inside the API window. Time-matching applies to env_params/satellite,
  // which are handled in their own services via resolveRequestDate().
  const date = options?.date ?? localDateString();
  assertValidApiDate(date);

  const analysis = (options?.analysis ?? ['environmental', 'urban']).filter(
    (a): a is AnalysisCategory =>
      (VALID_ANALYSES as readonly string[]).includes(a),
  );

  // Submission returns { error:false, data:{ activity_id } }
  const activityId = await submitJob(FG_ENDPOINTS.heatIntelligence, {
    latitude: city.center.lat,
    longitude: city.center.lon,
    temperature: Math.round(currentTempC * 10) / 10,
    date,
    analysis,
  });

  // Bounded poll — stop as soon as Completed + download_link arrive.
  const result = await waitForTask(activityId, {
    intervalMs: 4000,
    timeoutMs: options?.timeoutMs ?? REPORT_POLL_TIMEOUT_MS,
  });
  const downloadLink = extractDownloadLink(result);
  if (!downloadLink) {
    throw new FortyGuardError(
      'Heat Intelligence completed but no download_link was returned.',
      'api',
    );
  }
  // Never log the signed URL — official docs prohibition.
  return { downloadLink, activityId };
}

/** Trigger a browser download of the temporary signed URL. */
export function openReport(downloadLink: string): void {
  window.open(downloadLink, '_blank', 'noopener,noreferrer');
}

/**
 * CoolOps — Environmental Parameters Service
 * ------------------------------------------------------------------
 * Fetches real environmental data per zone center from FortyGuard
 * /v1/env_params endpoint.
 *
 * Returns: heat_index, apparent_temperature, humidity, air_quality, solar
 * Used to enrich ZoneDetail panel and KpiStrip with live sensor data.
 */

import { Zone } from '../../domain/types';
import {
  FG_ENDPOINTS,
  FortyGuardError,
  hasApiKey,
  submitJob,
  waitForTask,
} from './client';
import { assertValidApiDate, localDateString, resolveRequestDate } from './dateGuard';
import { CreditGuard } from './creditGuard';

export interface EnvParams {
  zoneId: string;
  fetchedAt: number;
  heatIndexC: number | null;
  apparentTempC: number | null;
  humidityPct: number | null;
  aqiUs: number | null;
  co2Ppm: number | null;
  solarGhi: number | null;
  /**
   * The untouched API result payload. Callers that need the official
   * raw schema (e.g. adaptEnvParams for snapshot enrichment) must use
   * THIS, never re-parse the already-normalized fields above.
   */
  raw?: unknown;
}

/* Official docs (environmental-parameters): "API Basic and API Startup
 * are limited to 3 parameters per request". We request the 3 most
 * operationally valuable heat-stress metrics. solar_irradiance is NOT
 * an analysis parameter — it is returned automatically in the response. */
const ANALYSIS_PARAMS = [
  'heat_index_celsius',
  'apparent_temperature_celsius',
  'relative_humidity_percent',
] as const;

/** In-memory cache keyed by "zoneId:date:hour" */
const _envCache = new Map<string, EnvParams>();
/** In-flight dedup — identical requests share one promise. */
const _envInflight = new Map<string, Promise<EnvParams | null>>();
const ENV_CACHE_TTL = 20 * 60 * 1000; // 20 minutes

function envCacheKey(zoneId: string, date: string, hour: number): string {
  return `${zoneId}:${date}:${hour}`;
}

/**
 * Fetch environmental parameters for a zone.
 * Returns null if API key missing or call fails.
 */
export async function fetchEnvParams(
  zone: Zone,
  currentTempC: number,
  atHour: number,
): Promise<EnvParams | null> {
  if (!hasApiKey()) return null;

  // Same rule as heatmap: never submit an hour beyond now+12h (silently
  // empty result). Fall back to yesterday's observation for that hour.
  const date = resolveRequestDate(atHour);
  assertValidApiDate(date);
  const key = envCacheKey(zone.id, date, atHour);

  const cached = _envCache.get(key);
  if (cached && Date.now() - cached.fetchedAt < ENV_CACHE_TTL) {
    return cached;
  }

  // HARD BUDGET: env_params churn (dev restarts, hour scrubbing) is what
  // drained the cycle. Once the allowance is spent → demo fallback.
  if (!CreditGuard.allowEnv()) return null;

  // Dedup concurrent identical fetches (hour slider can fire fast).
  const inflight = _envInflight.get(key);
  if (inflight) return inflight;

  CreditGuard.recordEnv();
  const job = doFetchEnvParams(zone, currentTempC, atHour, date, key).finally(() =>
    _envInflight.delete(key),
  );
  _envInflight.set(key, job);
  return job;
}

async function doFetchEnvParams(
  zone: Zone,
  currentTempC: number,
  atHour: number,
  date: string,
  key: string,
): Promise<EnvParams | null> {
  const timeStr = `${String(atHour).padStart(2, '0')}:00`;

  try {
    const activityId = await submitJob(FG_ENDPOINTS.envParams, {
      latitude: zone.center.lat,
      longitude: zone.center.lon,
      temperature: currentTempC,
      date_time: {
        start_date: date,
        start_time: timeStr,
        filter_type: 1, // official: 1 = Single Hour
      },
      analysis: [...ANALYSIS_PARAMS],
    });

    const raw = await waitForTask(activityId, { intervalMs: 1500, timeoutMs: 45000 });
    const parsed = parseEnvParams(raw, zone.id);
    if (parsed) {
      parsed.raw = raw;
      _envCache.set(key, parsed);
    }
    return parsed;
  } catch (err) {
    const msg = err instanceof FortyGuardError ? err.message : String(err);
    console.warn(`[CoolOps] EnvParams for ${zone.id} failed:`, msg);
    return null;
  }
}

function parseEnvParams(raw: unknown, zoneId: string): EnvParams | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;

  // Navigate the result structure per FortyGuard schema
  // Official shape: data.result.locations[0] = { lat, lon, temperature, parameters, solar_irradiance }
  const d = r?.data?.result ?? r?.result ?? r?.data ?? r;
  const loc = d?.locations?.[0] ?? d; // location-level object
  const params = loc?.parameters ?? d?.parameters ?? d; // nested parameters

  const safeNum = (v: unknown): number | null => {
    if (Array.isArray(v) && v.length > 0) v = v[0];
    const n = parseFloat(String(v ?? ''));
    return isFinite(n) && n !== -999 ? n : null;
  };

  // Solar GHI lives at the LOCATION level (loc.solar_irradiance), not inside
  // parameters. The API docs confirm: "solar_irradiance is returned automatically
  // in the response" as a sibling of parameters, not nested inside it.
  // We check multiple possible shapes defensively.
  const solarRaw =
    loc?.solar_irradiance?.clear_sky?.ghi ??
    loc?.solar_irradiance?.ghi ??
    loc?.solar_irradiance?.global_horizontal_irradiance ??
    (typeof loc?.solar_irradiance === 'number' ? loc.solar_irradiance : null) ??
    params?.solar_irradiance?.clear_sky?.ghi ??
    params?.solar_irradiance?.ghi ??
    (typeof params?.solar_irradiance === 'number' ? params.solar_irradiance : null) ??
    params?.solarGhi ??
    null;

  return {
    zoneId,
    fetchedAt: Date.now(),
    heatIndexC: safeNum(params?.heat_index_celsius ?? params?.heatIndex),
    apparentTempC: safeNum(params?.apparent_temperature_celsius ?? params?.apparentTemperature),
    humidityPct: safeNum(params?.relative_humidity_percent ?? params?.humidity),
    aqiUs: safeNum(params?.['air_quality:idx'] ?? params?.aqi),
    co2Ppm: safeNum(params?.co2_ppm ?? params?.co2),
    solarGhi: safeNum(solarRaw),
  };
}


export function clearEnvCache(): void {
  _envCache.clear();
  _envInflight.clear();
}

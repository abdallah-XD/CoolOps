/**
 * CoolOps — Environmental Parameters → ZoneHeatSnapshot Adapter
 * ------------------------------------------------------------------
 * Converts a FortyGuard /v1/env_params result into an enriched
 * ZoneHeatSnapshot. The mock snapshot provides the diurnal curve
 * scaffold; this adapter replaces the observation fields with live
 * values when available.
 */

import { ZoneHeatSnapshot } from '../../domain/types';
import { mockLevelFor } from '../mock/mockProvider';

/**
 * Attempt to extract a number from various possible field names.
 * Returns null if missing or invalid.
 */
function safeNum(obj: Record<string, any>, ...keys: string[]): number | null {
  if (!obj) return null;
  for (const key of keys) {
    let val = obj[key];
    // FortyGuard schema: parameters[key] can be an array [42.5]
    if (Array.isArray(val) && val.length > 0) {
      val = val[0];
    }
    const v = parseFloat(String(val ?? ''));
    if (isFinite(v) && v !== -999) return v;
  }
  return null;
}

/**
 * Enrich a mock snapshot with live env_params data.
 * Returns null if the raw result doesn't contain usable temperature data.
 *
 * Official response shape (docs-api.fortyguard.com/docs/environmental-parameters):
 *   data.result.locations[0] = { lat, lon, temperature, parameters: {...}, solar_irradiance }
 *   parameters values are arrays, e.g. heat_index_celsius: [42.5]
 */
export function adaptEnvParams(
  raw: unknown,
  baseSnapshot: ZoneHeatSnapshot,
  atHour: number,
): ZoneHeatSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;

  const r = raw as Record<string, any>;
  // The API wraps result in data or result or locations array
  const d = r?.data?.result ?? r?.result ?? r?.data ?? r;
  const loc = d?.locations?.[0] ?? {};
  const params = loc.parameters ?? d?.parameters ?? d;

  const apparentTemp = safeNum(params,
    'apparent_temperature_celsius',
    'apparent_temperature',
    'apparentTemperature',
  );
  const heatIndex = safeNum(params,
    'heat_index_celsius',
    'heat_index',
    'heatIndex',
  );
  const wetBulb = safeNum(params,
    'wet_bulb_temperature_celsius',
    'wet_bulb_temperature',
    'wetBulbTemperature',
  );

  // We need at least one temperature measurement
  const feelsLike = apparentTemp ?? heatIndex ?? wetBulb;
  if (feelsLike === null) return null;


  // Derive observed temperature from feels-like (approximation if we don't have raw temp)
  // The API provides apparent_temperature which we use as our feelsLikeC
  const observedTemp =
    safeNum(loc, 'temperature') ??
    baseSnapshot.hourly[atHour]?.temperatureC ??
    baseSnapshot.observation.temperatureC;

  // Humidity lives inside parameters — NOT at the location level.
  // UI consumers read it via envParamsService.EnvParams instead.

  return {
    ...baseSnapshot,
    observation: {
      ...baseSnapshot.observation,
      temperatureC: Math.round(observedTemp * 10) / 10,
      feelsLikeC: Math.round(feelsLike * 10) / 10,
      riskLevel: mockLevelFor(feelsLike),
      source: 'live' as const,
    },
  };
}

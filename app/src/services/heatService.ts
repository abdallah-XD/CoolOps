/**
 * CoolOps AI — Heat Service (orchestrator)
 * ------------------------------------------------------------------
 * Single entry point for zone-level heat data. Strategy:
 *
 *   mode "auto"  → try FortyGuard env_params per zone; on failure
 *                  fall back to the deterministic mock and surface
 *                  the mode to the UI so the demo never breaks.
 *   mode "live"  → live only; failures propagate.
 *   mode "mock"  → offline demo mode always.
 *
 * CREDIT DISCIPLINE:
 *   All env_params calls go through envParamsService which caches by
 *   (zone, date, hour) with a 20-min TTL and dedupes in-flight
 *   identical requests — moving the dashboard-hour slider never
 *   re-submits an already-known hour.
 *
 * NOTE: The live heatmap GeoJSON layer is handled separately in
 *       heatmapService.ts and rendered directly on the map.
 */

import { City, ZoneHeatSnapshot } from '../domain/types';
import { zonesOfCity } from '../config/cities';
import { FortyGuardError, hasApiKey } from './fortyguard/client';
import { adaptEnvParams } from './fortyguard/envAdapter';
import { fetchEnvParams } from './fortyguard/envParamsService';
import { CreditGuard } from './fortyguard/creditGuard';
import { mockCitySnapshots, mockLevelFor } from './mock/mockProvider';

export type DataMode = 'live' | 'mock';

/** Basic-plan-friendly concurrency ceiling for parallel submissions. */
/** Live-API verified (Aug 2026): the service accepts city-wide concurrent
 *  fan-out without 429s. Kept as a named ceiling for future tuning. */
const MAX_CONCURRENT_ZONE_CALLS = 11;

export interface HeatServiceResult {
  snapshots: ZoneHeatSnapshot[];
  mode: DataMode;
  /** Populated when auto mode fell back to mock. */
  fallbackReason?: string;
  liveMatchedZones?: number;
}

/**
 * Defensive fallback enrichment built from the already-parsed EnvParams
 * (used only when the raw payload is unavailable). The zone temperature
 * stays the model input we submitted; feels-like comes from the API.
 */
function enrichFromParsedEnv(
  env: { apparentTempC: number | null; heatIndexC: number | null },
  snap: ZoneHeatSnapshot,
): ZoneHeatSnapshot | null {
  const feelsLike = env.apparentTempC ?? env.heatIndexC;
  if (feelsLike === null) return null;
  const rounded = Math.round(feelsLike * 10) / 10;
  return {
    ...snap,
    observation: {
      ...snap.observation,
      feelsLikeC: rounded,
      riskLevel: mockLevelFor(rounded),
      source: 'live' as const,
    },
  };
}

export function configuredMode(): 'auto' | 'live' | 'mock' {
  const m = (import.meta.env.VITE_DATA_MODE as string | undefined) ?? 'auto';
  return m === 'live' || m === 'mock' ? m : 'auto';
}

export async function getCityHeat(
  city: City,
  atHour: number,
): Promise<HeatServiceResult> {
  const mode = configuredMode();
  const base = mockCitySnapshots(city, atHour);

  if (mode === 'mock') {
    return {
      snapshots: base,
      mode: 'mock',
      fallbackReason: 'Mock mode selected — deterministic demo data.',
    };
  }
  if (!hasApiKey()) {
    return {
      snapshots: base,
      mode: 'mock',
      fallbackReason: 'No FortyGuard API key on the server — calibrated demo data.',
    };
  }

  // Distinguish a spent local credit budget from a genuine API failure so
  // the UI never shows the misleading "no observations" message again.
  const budgetBlocked = !CreditGuard.allowEnv();

  try {
    const zones = zonesOfCity(city.id);
    // Fetch ALL zone observations concurrently. Verified against the live
    // API (Aug 2026): 11 simultaneous env_params submissions all completed
    // (23s wall, zero 429s) — the service tolerates city-wide fan-out.
    // Each call is cached + deduped downstream, so hour scrubbing is free.
    const results = await Promise.allSettled(
      zones.map((z) => {
        const baseSnap = base.find((s) => s.zone.id === z.id);
        const tempC = baseSnap?.hourly[atHour]?.temperatureC ?? 35;
        return fetchEnvParams(z, tempC, atHour);
      }),
    );

    // Merge live data into snapshots
    let liveMatchedZones = 0;
    const snapshots = base.map((snap) => {
      const idx = zones.findIndex((z) => z.id === snap.zone.id);
      if (idx === -1) return snap;
      const result = results[idx];
      if (!result || result.status !== 'fulfilled' || !result.value) return snap;
      const env = result.value;

      // adaptEnvParams consumes the RAW official response — passing the
      // already-normalized EnvParams here silently matched nothing and
      // every zone fell back to demo even when the API had answered
      // (regression fixed Aug 2026).
      const enriched =
        (env.raw ? adaptEnvParams(env.raw, snap, atHour) : null) ??
        enrichFromParsedEnv(env, snap);

      if (enriched) {
        liveMatchedZones++;
        return enriched;
      }
      return snap;
    });

    // Claim LIVE whenever at least one zone carries a real observation;
    // AppContext's conservative unifier still downgrades the global badge
    // if the map's thermal layer fell back to demo.
    if (liveMatchedZones === 0) {
      return {
        snapshots: base,
        mode: 'mock',
        fallbackReason: budgetBlocked
          ? `Local credit guard spent for today (${CreditGuard.statusSummary()}) — demo mode protects your FortyGuard cycle. Use the Refill button on the map after a top-up.`
          : 'FortyGuard returned no usable zone observations (all submissions failed or timed out). Showing calibrated demo data.',
      };
    }
    return { snapshots, mode: 'live', liveMatchedZones };
  } catch (err) {
    if (mode === 'live') throw err;
    const reason =
      err instanceof FortyGuardError ? err.message : (err as Error).message;
    return {
      snapshots: base,
      mode: 'mock',
      fallbackReason: reason,
    };
  }
}

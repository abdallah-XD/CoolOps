/**
 * CoolOps — FortyGuard Live Heatmap Service
 * ------------------------------------------------------------------
 * Fetches real thermal GeoJSON tiles from FortyGuard /v1/heatmap.
 *
 * Security:
 *   The API key is NEVER accessed here. The Vite dev proxy injects it
 *   server-side (see vite.config.ts). In production, a backend proxy
 *   handles auth. This file only constructs request payloads.
 *
 * API Response Structure (confirmed from live test):
 *   result.map_data → GeoJSON FeatureCollection
 *   feature.properties: { tile_id, average_temperature, min_temperature, max_temperature }
 *   result.stats_data → temperature frequency distribution
 *
 * Performance:
 *   13,000+ polygon features. We use:
 *   - Iterative min/max (no Math.spread → no call stack overflow)
 *   - In-memory cache by city+date+hour (15 min TTL)
 *   - Rendering handled by HeatMap with canvas renderer + requestAnimationFrame
 */

import { City, Zone } from '../../domain/types';
import { findZone, zonesOfCity } from '../../config/cities';
import {
  FG_ENDPOINTS,
  FortyGuardError,
  submitJob,
  waitForTask,
} from './client';
import { assertValidApiDate, resolveRequestDate } from './dateGuard';
import { CreditGuard } from './creditGuard';

// ── Types ─────────────────────────────────────────────────────────────────

export interface HeatTile {
  id: string;
  avgTemp: number;
  minTemp: number;
  maxTemp: number;
  geometry: GeoJSON.Polygon;
}

export interface HeatmapStats {
  minTempC: number | null;
  maxTempC: number | null;
  meanTempC: number | null;
  stdDevC: number | null;
  /** Sorted per-tile temperatures from stats_data.Overall_temperature_distribution. */
  distribution: number[];
}

export interface LiveHeatmapResult {
  tiles: HeatTile[];
  /** Normalized GeoJSON ready for Leaflet */
  geojson: GeoJSON.FeatureCollection;
  cityId: string;
  fetchedAt: number;
  date: string;
  hour: number;
  tileCount: number;
  /** Iterative min — safe for 13k+ items (no Math.spread overflow) */
  minTempC: number;
  /** Iterative max — safe for 13k+ items */
  maxTempC: number;
  meanTempC: number;
  generatedAt: string | null;
  /** Official aggregated statistics returned by the API (stats_data). */
  stats: HeatmapStats | null;
}

export interface HeatmapNormalized {
  geojson: GeoJSON.FeatureCollection;
  tileCount: number;
  minTempC: number | null;
  maxTempC: number | null;
  meanTempC: number | null;
  generatedAt: string | null;
  stats: HeatmapStats | null;
}

// ── AOI sizing ────────────────────────────────────────────────────────────
// PLAN LIMIT (docs-api.fortyguard.com/docs/create-heatmap):
//   API Basic / Startup: heatmap up to 10 mi². Premium: 50 mi².
//   The live heatmap targets ONE selected zone at a time (see zoneAoi),
//   so every request stays well inside the Basic ceiling and generates
//   fast — the demo answers in seconds, not minutes.

const KM_PER_DEG_LAT = 111.32;
/** Documented plan ceiling for heatmap AOI (API Basic / Hackathon tier). */
export const MAX_AOI_MI2 = 10;

/**
 * Plan-limit guard — rejects any AOI larger than the documented ceiling
 * BEFORE submission. Oversized polygons waste a round-trip and can be
 * rejected server-side (docs: "Heatmap Generation max area 10 mi²").
 */
export function assertAoiWithinPlanLimit(
  bbox: [number, number, number, number],
  limitMi2: number = MAX_AOI_MI2,
): void {
  const [minLon, minLat, maxLon, maxLat] = bbox;
  const midLatRad = ((minLat + maxLat) / 2) * (Math.PI / 180);
  const heightKm = (maxLat - minLat) * KM_PER_DEG_LAT;
  const widthKm = (maxLon - minLon) * KM_PER_DEG_LAT * Math.cos(midLatRad);
  const areaMi2 = (heightKm * widthKm) / 2.58999;
  if (areaMi2 > limitMi2) {
    throw new FortyGuardError(
      `Heatmap AOI is ${areaMi2.toFixed(1)} mi² — exceeds the ${limitMi2} mi² plan limit. Shrink the polygon.`,
      'api',
    );
  }
}

function bboxToFeatureCollection(
  minLon: number, minLat: number,
  maxLon: number, maxLat: number,
): Record<string, unknown> {
  return {
    type: 'FeatureCollection',
    features: [{
      type: 'Feature',
      properties: {},
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [minLon, minLat], [maxLon, minLat],
          [maxLon, maxLat], [minLon, maxLat],
          [minLon, minLat],
        ]],
      },
    }],
  };
}

// ── Cache ───────────────────────────────────────────────────────────────────────

const _cache = new Map<string, LiveHeatmapResult>();
/** In-flight dedup — scrubbing the hour slider re-requests the same key. */
const _inflight = new Map<string, Promise<LiveHeatmapFetch>>();
const CACHE_TTL = 30 * 60 * 1000;

// Key includes zoneId so different zones never share a cached thermal result.
function cacheKey(zoneId: string, date: string, hour: number): string {
  return `zone:${zoneId}:${date}:${hour}`;
}

/**
 * Synchronous cache check — returns the cached result if it's fresh, or null.
 * HeatMap calls this BEFORE starting a new fetch so it can immediately show
 * a previously-fetched heatmap without any "loading" flash.
 */
export function getCachedHeatmap(
  zoneId: string,
  atHour: number,
): LiveHeatmapResult | null {
  const date = resolveRequestDate(atHour);
  const key = cacheKey(zoneId, date, atHour);
  const cached = _cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) return cached;

  // Also check yesterday's cache (the auto-retry path stores results there)
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const ydayKey = cacheKey(zoneId, yesterday, atHour);
  const ydayCached = _cache.get(ydayKey);
  if (ydayCached && Date.now() - ydayCached.fetchedAt < CACHE_TTL) return ydayCached;

  return null;
}

// ── Normalizer ────────────────────────────────────────────────────────────

/**
 * Convert raw FortyGuard API result into our normalized format.
 * Uses iterative loops — safe for 13k+ features (no call-stack overflow).
 */
export function normalizeHeatmapResult(
  raw: unknown,
  cityId: string,
  date: string,
  hour: number,
): LiveHeatmapResult | null {
  if (!raw || typeof raw !== 'object') return null;

  const r = raw as Record<string, any>;
  const mapData = r?.map_data ?? r;
  const features = mapData?.features;
  if (!Array.isArray(features) || features.length === 0) return null;

  // Extract generatedAt from stats_data if present
  const statsData = r?.stats_data ?? null;
  const generatedAt = statsData?.generated_at ?? r?.generated_at ?? null;

  // Official stats_data schema (docs-api.fortyguard.com/docs/create-heatmap):
  //   Temperature_stats { Minimum, Maximum, Mean, Standard_deviation }
  //   Overall_temperature_distribution: number[] (sorted tile values)
  // Field casing is handled defensively — the API has used both variants.
  const tStats = statsData?.Temperature_stats ?? statsData?.temperature_stats ?? null;
  const num = (v: unknown): number | null => {
    const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
    return isFinite(n) ? n : null;
  };
  const rawDist = statsData?.Overall_temperature_distribution
    ?? statsData?.overall_temperature_distribution;
  const distribution = Array.isArray(rawDist)
    ? rawDist.map(num).filter((n): n is number => n !== null)
    : [];

  // Build tiles — iterative, no spread
  const tiles: HeatTile[] = [];
  let minTempC = Infinity;
  let maxTempC = -Infinity;
  let sumTemp = 0;

  for (const f of features) {
    const props = f?.properties ?? {};
    const geom = f?.geometry;
    if (!geom || geom.type !== 'Polygon') continue;

    const avg = parseFloat(
      props.average_temperature ?? props.avg_temperature ?? props.temperature ?? ''
    );
    if (!isFinite(avg)) continue;

    // Iterative min/max — avoids Math.min(...bigArray) call-stack overflow
    if (avg < minTempC) minTempC = avg;
    if (avg > maxTempC) maxTempC = avg;
    sumTemp += avg;

    tiles.push({
      id: String(f.id ?? props.tile_id ?? tiles.length),
      avgTemp: avg,
      minTemp: parseFloat(props.min_temperature ?? avg),
      maxTemp: parseFloat(props.max_temperature ?? avg),
      geometry: geom as GeoJSON.Polygon,
    });
  }

  if (tiles.length === 0) return null;

  const meanTempC = sumTemp / tiles.length;

  // Build GeoJSON FeatureCollection for Leaflet
  const geojson: GeoJSON.FeatureCollection = {
    type: 'FeatureCollection',
    features: tiles.map((tile) => ({
      type: 'Feature',
      id: tile.id,
      properties: {
        avgTemp: tile.avgTemp,
        minTemp: tile.minTemp,
        maxTemp: tile.maxTemp,
      },
      geometry: tile.geometry,
    })),
  };

  return {
    tiles,
    geojson,
    cityId,
    fetchedAt: Date.now(),
    date,
    hour,
    tileCount: tiles.length,
    minTempC: isFinite(minTempC) ? minTempC : 20,
    maxTempC: isFinite(maxTempC) ? maxTempC : 50,
    meanTempC,
    generatedAt: generatedAt ? String(generatedAt) : null,
    stats: {
      minTempC: num(tStats?.Minimum ?? tStats?.minimum),
      maxTempC: num(tStats?.Maximum ?? tStats?.maximum),
      meanTempC: num(tStats?.Mean ?? tStats?.mean),
      stdDevC: num(
        tStats?.Standard_deviation ?? tStats?.standard_deviation ?? tStats?.StdDev,
      ),
      distribution,
    },
  };
}

// ── Main fetch function ───────────────────────────────────────────────────

/**
 * Build a compact AOI box around ONE selected zone.
 * Slightly enlarged vs before for better zone coverage while staying safely
 * under the Basic-plan 10 mi² ceiling (assertAoiWithinPlanLimit enforces).
 * At 60m granularity a 4.8×4.8 km box produces ~6,400 tiles — enough detail
 * to show per-block thermal variation without exceeding the API ceiling.
 */
export function zoneAoi(zone: Zone): [number, number, number, number] {
  // 0.022 deg lat ≈ 2.45 km half-span → 4.9×4.9 km box ≈ 9.3 mi².
  // Stays under the 10 mi² Basic ceiling with a 7% safety margin.
  // At 60m granularity this yields ~6,700 tiles — fine enough for
  // per-block thermal variation and fast enough to render smoothly.
  const latDelta = 0.022;
  const lonDelta =
    latDelta / Math.cos((zone.center.lat * Math.PI) / 180);
  return [
    zone.center.lon - lonDelta,
    zone.center.lat - latDelta,
    zone.center.lon + lonDelta,
    zone.center.lat + latDelta,
  ];
}

export interface LiveHeatmapFetch {
  result: LiveHeatmapResult | null;
  /** Root-cause message when result is null — surfaced in the UI. */
  error?: string;
}

/**
 * Fetch live heatmap GeoJSON from FortyGuard for the SELECTED ZONE.
 * Never throws — resolves { result, error } so the caller can show the
 * REAL failure cause (400 AOI / 403 plan / Failed job / timeout) instead
 * of a generic "unavailable".
 * API key is never read here — the Vite proxy injects it server-side.
 */
export async function fetchLiveHeatmap(
  city: City,
  atHour: number,
  zoneId?: string,
): Promise<LiveHeatmapFetch> {
  const zone = zoneId ? findZone(zoneId) : zonesOfCity(city.id)[0];
  if (!zone) return { result: null, error: 'Unknown zone.' };
  // HARD BUDGET: stop submitting once the cycle allowance is spent —
  // the UI falls back to demo mode instead of burning remaining credits.
  if (!CreditGuard.allowHeatmap()) {
    console.warn('[CoolOps] Heatmap budget exhausted — demo fallback.');
    return {
      result: null,
      error: `Local thermal-layer budget spent (${CreditGuard.statusSummary()}). Use the Refill daily-budget button on the map — failed jobs are never billed; only completed ones consume credits.`,
    };
  }
  const bbox = zoneAoi(zone);
  assertAoiWithinPlanLimit(bbox);

  // Resolve a requestable date for the desired hour (today if within the
  // now+12h window, else yesterday — same hour, guaranteed observation).
  const date = resolveRequestDate(atHour);
  assertValidApiDate(date);
  const key = cacheKey(zone.id, date, atHour);

  const cached = _cache.get(key);
  if (cached && Date.now() - cached.fetchedAt < CACHE_TTL) {
    return { result: cached };
  }

  // Share one submission across identical concurrent requests.
  const inflight = _inflight.get(key);
  if (inflight) return inflight;

  CreditGuard.recordHeatmap();
  const job = doFetchLiveHeatmap(city, zone.id, bbox, atHour, date, key).finally(() =>
    _inflight.delete(key),
  );
  _inflight.set(key, job);
  return job;
}

async function doFetchLiveHeatmap(
  city: City,
  zoneId: string,
  bbox: [number, number, number, number],
  atHour: number,
  date: string,
  key: string,
): Promise<LiveHeatmapFetch> {
  const timeStr = `${String(atHour).padStart(2, '0')}:00`;

  try {
    const activityId = await submitJob(FG_ENDPOINTS.heatmap, {
      polygon_aoi: bboxToFeatureCollection(bbox[0], bbox[1], bbox[2], bbox[3]),
      date_time: { start_date: date, start_time: timeStr, filter_type: 1 },
      // 60m = highest resolution tier (docs: 60m/80m/100m).
      // Produces ~2-3x more tiles than 100m for sharper per-block thermal detail.
      granularity: 60,
      // tcm = Temperature snapshot per tile (°C). Explicit default per API docs.
      analytic_type: 'tcm',
    });
    console.info(`[CoolOps] Heatmap job ${activityId} submitted (${date} ${timeStr}, zone ${zoneId}, 60m).`);

    // Poll every 1.5s (was 2s) for faster completion detection.
    // 3-minute hard cap — enough for the largest 60m AOI jobs.
    const raw = await waitForTask(activityId, { intervalMs: 1500, timeoutMs: 180_000 });
    const result = normalizeHeatmapResult(raw, city.id, date, atHour);

    if (result) {
      _cache.set(key, result);
      return { result };
    }

    // ── AUTO-RETRY with yesterday if today returned empty tiles ────────
    // FortyGuard returns n_cells=0 for hours that haven't fully elapsed in
    // the current local day — even though resolveRequestDate should handle
    // this, DST transitions and edge-of-hour races can still slip through.
    // One automatic retry with yesterday guarantees a filled thermal map.
    const isToday = date === new Date().toISOString().slice(0, 10);
    if (isToday && CreditGuard.allowHeatmap()) {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
      const retryKey = cacheKey(zoneId, yesterday, atHour);
      const cachedYday = _cache.get(retryKey);
      if (cachedYday) return { result: cachedYday };

      console.info(`[CoolOps] Today returned empty tiles — auto-retrying with ${yesterday} ${timeStr}.`);
      CreditGuard.recordHeatmap();
      const retryId = await submitJob(FG_ENDPOINTS.heatmap, {
        polygon_aoi: bboxToFeatureCollection(bbox[0], bbox[1], bbox[2], bbox[3]),
        date_time: { start_date: yesterday, start_time: timeStr, filter_type: 1 },
        granularity: 60,
        analytic_type: 'tcm',
      });
      const retryRaw = await waitForTask(retryId, { intervalMs: 1500, timeoutMs: 180_000 });
      const retryResult = normalizeHeatmapResult(retryRaw, city.id, yesterday, atHour);
      if (retryResult) {
        _cache.set(retryKey, retryResult);
        return { result: retryResult };
      }
    }

    return {
      result: null,
      error:
        'Thermal map returned no tiles for this zone and time window — zone intelligence stays live.',
    };
  } catch (err) {
    const msg = err instanceof FortyGuardError ? err.message : String(err);
    console.warn('[CoolOps] Live heatmap failed:', msg);
    return { result: null, error: msg };
  }
}

export function clearHeatmapCache(): void {
  _cache.clear();
  _inflight.clear();
}

// ── Color utilities (thermal gradient) ────────────────────────────────────

/**
 * Map a temperature to a thermal color.
 * Uses linear interpolation — no spread operations.
 */
export function tempToColor(temp: number, minT: number, maxT: number): string {
  const range = maxT - minT;
  const t = range === 0 ? 0.5 : Math.max(0, Math.min(1, (temp - minT) / range));

  // Thermal gradient stops
  const stops = [
    { t: 0.00, r: 0,   g: 0,   b: 180 }, // deep blue (very cool)
    { t: 0.20, r: 0,   g: 120, b: 220 }, // blue
    { t: 0.40, r: 0,   g: 200, b: 100 }, // green
    { t: 0.55, r: 240, g: 230, b: 0   }, // yellow
    { t: 0.70, r: 255, g: 140, b: 0   }, // orange
    { t: 0.85, r: 255, g: 40,  b: 0   }, // red
    { t: 1.00, r: 180, g: 0,   b: 80  }, // deep red/magenta
  ];

  // Find surrounding stops
  let lo = stops[0];
  let hi = stops[stops.length - 1];
  for (let i = 1; i < stops.length; i++) {
    if (t <= stops[i].t) { lo = stops[i - 1]; hi = stops[i]; break; }
  }

  const f = hi.t === lo.t ? 0 : (t - lo.t) / (hi.t - lo.t);
  const r = Math.round(lo.r + f * (hi.r - lo.r));
  const g = Math.round(lo.g + f * (hi.g - lo.g));
  const b = Math.round(lo.b + f * (hi.b - lo.b));
  return `rgb(${r},${g},${b})`;
}

/**
 * Dynamic temperature legend breaks based on actual data range.
 * Returns 5 labeled threshold steps.
 */
export function getLegendBreaks(
  minT: number,
  maxT: number,
): { label: string; color: string }[] {
  const range = maxT - minT;
  const step = range / 4;
  // Narrow live ranges (e.g. 44.1–46.9°C) make integer rounding collapse
  // adjacent breaks into duplicates like "42–42°C" — use decimals then.
  const fmt = (v: number): string => (Math.abs(step) < 1.5 ? v.toFixed(1) : v.toFixed(0));
  return [0, 1, 2, 3, 4].map((i) => {
    const t = minT + step * i;
    return {
      label: i === 0 ? `< ${fmt(minT + step / 2)}°C`
           : i === 4 ? `> ${fmt(maxT - step / 2)}°C`
           : `${fmt(t)}–${fmt(t + step)}°C`,
      color: tempToColor(t + step / 2, minT, maxT),
    };
  });
}

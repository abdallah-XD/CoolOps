/**
 * CoolOps — Heat Service Orchestrator Tests (SOP §22)
 * ------------------------------------------------------------------
 * Regression coverage for the Aug 2026 live-fallback bug: valid
 * env_params results were re-parsed through adaptEnvParams as if they
 * were raw API payloads, so liveMatchedZones stayed 0 and the app
 * always degraded to demo mode even when FortyGuard answered.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';

const fakeCity = {
  id: 'phoenix',
  name: 'Phoenix',
  country: 'USA',
  center: { lat: 33.43, lon: -112.074 },
  zoom: 12,
};

vi.mock('./fortyguard/client', () => ({
  hasApiKey: vi.fn(() => true),
  FortyGuardError: class extends Error {},
}));

vi.mock('./fortyguard/creditGuard', () => ({
  CreditGuard: { allowEnv: vi.fn(() => true) },
}));

/** Parsed EnvParams the way envParamsService returns them. */
function parsedEnv(over: Partial<Record<string, unknown>> = {}) {
  return {
    zoneId: over.zoneId ?? 'z',
    fetchedAt: Date.now(),
    heatIndexC: 44.9,
    apparentTempC: 45.3,
    humidityPct: 18.5,
    aqiUs: 93.2,
    co2Ppm: null,
    solarGhi: 890,
    ...over,
  };
}

const RAW_OFFICIAL = {
  error: false,
  status_code: 200,
  message: 'Completed',
  data: {
    activity_id: 'x',
    status: 'Completed',
    result: {
      locations: [
        {
          lat: 1,
          lon: 1,
          temperature: 43.2,
          parameters: {
            heat_index_celsius: [44.9],
            apparent_temperature_celsius: [45.3],
            relative_humidity_percent: [18.5],
          },
        },
      ],
    },
  },
};

describe('getCityHeat — live merge regression', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('claims LIVE when zones answer with raw + parsed env params', async () => {
    const fetchEnvParams = vi.fn(async (_zone: unknown, _t: number, hour: number) =>
      parsedEnv({
        zoneId:
          hour === 14
            ? undefined // placeholder; zone ids come from cities config
            : undefined,
        raw: structuredClone(RAW_OFFICIAL),
      }),
    );
    vi.doMock('./fortyguard/envParamsService', () => ({ fetchEnvParams }));

    const { getCityHeat } = await import('./heatService');
    const result = await getCityHeat(fakeCity, 14);

    expect(result.mode).toBe('live');
    expect(result.liveMatchedZones ?? 0).toBeGreaterThanOrEqual(1);
    expect(result.fallbackReason).toBeUndefined();
    const liveSnap = result.snapshots.find((s) => s.observation.source === 'live');
    expect(liveSnap).toBeDefined();
    expect(liveSnap!.observation.feelsLikeC).toBeCloseTo(45.3, 1);
  });

  it('still claims LIVE from parsed fields alone when raw is missing', async () => {
    const fetchEnvParams = vi.fn(async () => parsedEnv()); // no `raw`
    vi.doMock('./fortyguard/envParamsService', () => ({ fetchEnvParams }));

    const { getCityHeat } = await import('./heatService');
    const result = await getCityHeat(fakeCity, 14);

    expect(result.mode).toBe('live');
    expect(result.snapshots.some((s) => s.observation.source === 'live')).toBe(true);
  });

  it('falls back to demo with an honest reason when every call fails', async () => {
    const fetchEnvParams = vi.fn(async () => null);
    vi.doMock('./fortyguard/envParamsService', () => ({ fetchEnvParams }));

    const { getCityHeat } = await import('./heatService');
    const result = await getCityHeat(fakeCity, 14);

    expect(result.mode).toBe('mock');
    expect(result.liveMatchedZones ?? 0).toBe(0);
    expect(result.fallbackReason).toContain('calibrated demo data');
  });
});

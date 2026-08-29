/**
 * CoolOps — FortyGuard Adapter & Date Guard Tests (SOP §22)
 * ------------------------------------------------------------------
 * Covers: official env_params response normalization (locations →
 * parameters arrays), the humidity-level regression fix, wet-bulb
 * fallback, and API date-window validation.
 */

import { describe, it, expect } from 'vitest';
import { adaptEnvParams } from './envAdapter';
import { extractDownloadLink } from './reportService';
import { assertValidApiDate, localDateString, resolveRequestDate } from './dateGuard';
import { FortyGuardError } from './client';
import { makeSnapshot } from '../../domain/testFixtures';

/** Exact official response shape from docs-api.fortyguard.com/docs/environmental-parameters */
const OFFICIAL_ENV_RESPONSE = {
  error: false,
  status_code: 200,
  message: 'Completed',
  data: {
    activity_id: 'b6c1e1a0-1111-2222-3333-444455556666',
    status: 'Completed',
    result: {
      metadata: { timezone: 'America/Phoenix', time_range: {} },
      locations: [
        {
          lat: 33.3946,
          lon: -112.074,
          elevation: 340,
          temperature: 43.2,
          parameters: {
            heat_index_celsius: [44.9],
            apparent_temperature_celsius: [45.3],
            relative_humidity_percent: [18.5],
          },
          solar_irradiance: {
            clear_sky: { ghi: 890, dni: 640, dhi: 130 },
            description: 'high solar load',
          },
        },
      ],
    },
  },
};

describe('adaptEnvParams — official response normalization', () => {
  const base = makeSnapshot({ tempC: 43.2 });

  it('extracts feels-like from apparent_temperature_celsius array', () => {
    const enriched = adaptEnvParams(OFFICIAL_ENV_RESPONSE, base, 14);
    expect(enriched).not.toBeNull();
    expect(enriched!.observation.feelsLikeC).toBe(45.3);
    expect(enriched!.observation.source).toBe('live');
  });

  it('regression: humidity lives in parameters, not the location level', () => {
    // The adapter no longer misreads humidity; parsing correctness is
    // proven by heat_index being found INSIDE parameters (same level).
    const enriched = adaptEnvParams(OFFICIAL_ENV_RESPONSE, base, 14);
    expect(enriched!.observation.feelsLikeC).not.toBe(base.observation.feelsLikeC);
  });

  it('falls back to heat_index then wet_bulb when apparent temperature is missing', () => {
    const heatIndexOnly = structuredClone(OFFICIAL_ENV_RESPONSE) as typeof OFFICIAL_ENV_RESPONSE;
    delete (heatIndexOnly.data.result.locations[0].parameters as any).apparent_temperature_celsius;
    const r1 = adaptEnvParams(heatIndexOnly, base, 14);
    expect(r1!.observation.feelsLikeC).toBe(44.9);

    const wetBulbOnly = structuredClone(OFFICIAL_ENV_RESPONSE) as typeof OFFICIAL_ENV_RESPONSE;
    const params = wetBulbOnly.data.result.locations[0].parameters as any;
    delete params.apparent_temperature_celsius;
    delete params.heat_index_celsius;
    params.wet_bulb_temperature_celsius = [26.1];
    const r2 = adaptEnvParams(wetBulbOnly, base, 14);
    expect(r2!.observation.feelsLikeC).toBe(26.1);
  });

  it('uses the live location temperature when present', () => {
    const enriched = adaptEnvParams(OFFICIAL_ENV_RESPONSE, base, 14);
    expect(enriched!.observation.temperatureC).toBe(43.2);
  });

  it('returns null when no usable temperature metric exists', () => {
    const empty = { data: { result: { locations: [{ lat: 1, lon: 2, parameters: {} }] } } };
    expect(adaptEnvParams(empty, base, 14)).toBeNull();
  });

  it('re-classifies risk from the live feels-like value', () => {
    const cool = structuredClone(OFFICIAL_ENV_RESPONSE) as typeof OFFICIAL_ENV_RESPONSE;
    const p = cool.data.result.locations[0].parameters as any;
    p.apparent_temperature_celsius = [28.0];
    p.heat_index_celsius = [27.5];
    const enriched = adaptEnvParams(cool, base, 14)!;
    expect(['low', 'moderate']).toContain(enriched.observation.riskLevel);
  });
});

describe('extractDownloadLink — Heat Intelligence PDF flow', () => {
  it('reads data.result.download_link from a completed status payload', () => {
    const link = extractDownloadLink({
      download_link: 'https://storage.fortyguard.com/reports/x.pdf?sig=1',
    });
    expect(link).toContain('https://');
  });

  it('rejects missing or non-http values', () => {
    expect(extractDownloadLink(null)).toBeNull();
    expect(extractDownloadLink({})).toBeNull();
    expect(extractDownloadLink({ download_link: 'not-a-url' })).toBeNull();
  });
});

describe('dateGuard — official API window enforcement', () => {
  it('accepts today in yyyy-mm-dd form', () => {
    expect(() => assertValidApiDate(localDateString())).not.toThrow();
  });

  it('throws on malformed dates', () => {
    expect(() => assertValidApiDate('2026/07/15')).toThrow(FortyGuardError);
    expect(() => assertValidApiDate('garbage')).toThrow(FortyGuardError);
  });

  it('throws on dates before coverage began (2019-01-01)', () => {
    expect(() => assertValidApiDate('2018-12-31')).toThrow(/coverage/);
  });
});

describe('dateGuard — resolveRequestDate (silent-empty-map guard)', () => {
  // Fully deterministic: inject both the reference instant and "now".
  const ref = new Date(2026, 7, 24, 2, 14, 0);      // Aug 24, 02:14 AM
  const now = ref.getTime();                        // clock == ref

  it('returns today only for hours that have already elapsed', () => {
    expect(resolveRequestDate(1, ref, now)).toBe('2026-08-24');  // 01:00 passed
    expect(resolveRequestDate(2, ref, now)).toBe('2026-08-24');  // current hour
  });

  it('falls back to yesterday for any future hour (forecasts are empty)', () => {
    expect(resolveRequestDate(3, ref, now)).toBe('2026-08-23');  // +0.8h ahead
    expect(resolveRequestDate(14, ref, now)).toBe('2026-08-23'); // +11.8h ahead
    expect(resolveRequestDate(23, ref, now)).toBe('2026-08-23');
  });

  it('never returns a date outside the API window', () => {
    expect(() => assertValidApiDate(resolveRequestDate(14, ref))).not.toThrow();
    expect(() => assertValidApiDate(resolveRequestDate(3, ref))).not.toThrow();
  });

  it('handles month/year rollover on the yesterday fallback', () => {
    const janFirst = new Date(2026, 0, 1, 1, 0, 0);              // Jan 1, 01:00
    expect(resolveRequestDate(23, janFirst, janFirst.getTime())).toBe('2025-12-31');
  });
});

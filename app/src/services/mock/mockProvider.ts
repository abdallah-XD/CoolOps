/**
 * CoolOps — Mock Heat Provider (demo / offline mode)
 * ------------------------------------------------------------------
 * Generates physically-plausible, deterministic hyperlocal heat
 * snapshots from the U.S. city catalog:
 *   Phoenix AZ  — extreme dry heat, base ~41°C summer afternoon
 *   Houston TX  — humid subtropical, heat-index stress
 *   New York NY — dense urban heat island, cooler but intense
 *
 * The same inputs always produce the same data — the demo never
 * surprises you and works without any API key.
 */

import { City, HourlyPoint, RiskLevel, Zone, ZoneHeatSnapshot } from '../../domain/types';
import { zonesOfCity } from '../../config/cities';
import { SCORING } from '../../config/scoring';

interface CityClimate {
  /** Pre-dawn base temperature °C (3–4 AM low). */
  baseC: number;
  /** Peak-afternoon gain over base °C (amplitude). */
  amplitudeC: number;
  /**
   * Humidity-driven feels-like penalty °C.
   * Phoenix is dry so low; Houston is humid so high.
   */
  feelsLikePenaltyC: number;
}

const CITY_CLIMATE: Record<string, CityClimate> = {
  phoenix:  { baseC: 34.0, amplitudeC: 9.5,  feelsLikePenaltyC: 1.8 },
  houston:  { baseC: 28.0, amplitudeC: 7.0,  feelsLikePenaltyC: 5.2 },
  newyork:  { baseC: 22.0, amplitudeC: 8.0,  feelsLikePenaltyC: 3.1 },
};

/* Feels-like thresholds for mock risk classification — aligned with
   FortyGuard's broad risk bands for U.S. summer conditions.        */
const LEVEL_BREAKS = { low: 32, moderate: 38, high: 43 } as const;

export function mockLevelFor(tempC: number): RiskLevel {
  if (tempC <= LEVEL_BREAKS.low)      return 'low';
  if (tempC <= LEVEL_BREAKS.moderate) return 'moderate';
  if (tempC <= LEVEL_BREAKS.high)     return 'high';
  return 'severe';
}

/** Normalised diurnal factor 0..1 for an hour (peak ~14:00). */
function diurnal(hour: number): number {
  const anchor = SCORING.hourCurve.find((p) => p.x === hour);
  const s = anchor ? anchor.y : hourFactorFallback(hour);
  return s / 92; // 92 = curve peak
}

function hourFactorFallback(hour: number): number {
  return Math.max(4, 92 - Math.abs(hour - 14) * 12);
}

function zoneTempAt(climate: CityClimate, zone: Zone, hour: number): number {
  const raw = climate.baseC + climate.amplitudeC * diurnal(hour) + zone.heatOffsetC;
  return Math.round(raw * 10) / 10;
}

function hourlyCurve(climate: CityClimate, zone: Zone): HourlyPoint[] {
  return Array.from({ length: 24 }, (_, h) => {
    const t = zoneTempAt(climate, zone, h);
    return {
      hour: h,
      temperatureC: t,
      riskLevel: mockLevelFor(t + climate.feelsLikePenaltyC),
    };
  });
}

export function mockCitySnapshots(city: City, atHour: number): ZoneHeatSnapshot[] {
  const climate = CITY_CLIMATE[city.id] ?? { baseC: 30, amplitudeC: 8, feelsLikePenaltyC: 2 };
  const zones = zonesOfCity(city.id);
  const cityReferenceC = zoneTempAt(
    climate,
    { ...zones[0], heatOffsetC: 0 },
    atHour,
  );

  return zones.map((zone) => {
    const temperatureC = zoneTempAt(climate, zone, atHour);
    const isCoastal = zone.landType === 'coastal';
    const feelsLikeC = Math.round(
      (temperatureC + (isCoastal
        ? climate.feelsLikePenaltyC + 1.1
        : climate.feelsLikePenaltyC)) * 10,
    ) / 10;

    return {
      zone,
      observation: {
        zoneId: zone.id,
        observedAt: new Date().toISOString(),
        temperatureC,
        feelsLikeC,
        riskLevel: mockLevelFor(feelsLikeC),
        source: 'mock' as const,
      },
      hourly: hourlyCurve(climate, zone),
      cityReferenceC: Math.round(cityReferenceC * 10) / 10,
    };
  });
}

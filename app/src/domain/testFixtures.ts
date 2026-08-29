/**
 * CoolOps — Shared Test Fixtures
 * ------------------------------------------------------------------
 * Deterministic zone/task factories used across engine and adapter
 * tests. Mirrors the judge-demo Phoenix scenario.
 */

import type { Task, Zone, ZoneHeatSnapshot } from './types';

export function makeZone(overrides: Partial<Zone> = {}): Zone {
  return {
    id: 'phx-industrial',
    cityId: 'phoenix',
    code: 'Zone D',
    name: 'South Phoenix Industrial',
    center: { lat: 33.3946, lon: -112.074 },
    radiusM: 2000,
    landType: 'industrial',
    heatOffsetC: 3.2,
    ...overrides,
  };
}

/** Diurnal curve peaking at 14:00 — physically plausible July profile. */
export function makeHourly(peakC = 43.5): ZoneHeatSnapshot['hourly'] {
  return Array.from({ length: 24 }, (_, h) => {
    const t = Math.round((peakC - Math.abs(h - 14) * 1.1) * 10) / 10;
    return { hour: h, temperatureC: t, riskLevel: 'high' as const };
  });
}

export function makeSnapshot(overrides: {
  zone?: Partial<Zone>;
  tempC?: number;
  feelsLikeDelta?: number;
  riskLevel?: ZoneHeatSnapshot['observation']['riskLevel'];
} = {}): ZoneHeatSnapshot {
  const zone = makeZone(overrides.zone);
  const tempC = overrides.tempC ?? 43.2;
  return {
    zone,
    observation: {
      zoneId: zone.id,
      observedAt: '2026-07-15T14:00:00Z',
      temperatureC: tempC,
      feelsLikeC:
        tempC + (overrides.feelsLikeDelta ?? 1.6),
      riskLevel: overrides.riskLevel ?? 'severe',
      source: 'mock',
    },
    hourly: makeHourly(tempC),
    cityReferenceC: 40,
  };
}

export function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 'task-001',
    title: 'Electrical Substation Inspection',
    type: 'utilities',
    cityId: 'phoenix',
    zoneId: 'phx-industrial',
    startHour: 13,
    durationMinutes: 150,
    teamSize: 3,
    intensity: 'heavy',
    criticality: 'important',
    date: '2026-07-15',
    status: 'planned',
    ...overrides,
  };
}

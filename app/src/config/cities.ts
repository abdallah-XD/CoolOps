/**
 * CoolOps — City & Zone catalog
 * ------------------------------------------------------------------
 * FOCUSED DEMO CONFIG (v1.4):
 *   THREE cities (selector stays in the Header), each with SIX zones
 *   spanning contrasting urban fabrics — dense core, commercial,
 *   transit/industrial edge, residential, and a cooling green space —
 *   so the hyperlocal variance story is visible on one screen.
 *   The live thermal layer targets ONE selected zone at a time
 *   (see heatmapService.zoneAoi): one heatmap job per inspection =
 *   predictable credit spend and a fast, reliable live demo.
 *
 *   Why 3 zones? The competition does not require more — it requires
 *   real platform usage and a measurable outcome. Each city keeps an
 *   urban-fabric contrast: dense core / commercial corridor / park or
 *   industrial edge, all within a single ~5–6 mi² thermal tile set.
 */

import { City, Zone } from '../domain/types';

export const CITIES: City[] = [
  {
    id: 'phoenix',
    name: 'Phoenix',
    country: 'USA',
    center: { lat: 33.4300, lon: -112.0740 },
    zoom: 12,
  },
  {
    id: 'houston',
    name: 'Houston',
    country: 'USA',
    center: { lat: 29.7530, lon: -95.4000 },
    zoom: 13,
  },
  {
    id: 'newyork',
    name: 'New York City',
    country: 'USA',
    center: { lat: 40.7250, lon: -73.9850 },
    zoom: 13,
  },
];

export const ZONES: Zone[] = [
  /* ── Phoenix, AZ ── primary demo city (codes A–F) ─────────────── */
  {
    id: 'phx-downtown',
    cityId: 'phoenix',
    code: 'Zone A',
    name: 'Downtown Phoenix',
    center: { lat: 33.4484, lon: -112.0740 },
    radiusM: 1400,
    landType: 'dense_urban',
    heatOffsetC: 2.4,
  },
  {
    id: 'phx-midtown',
    cityId: 'phoenix',
    code: 'Zone B',
    name: 'Midtown Phoenix',
    center: { lat: 33.4734, lon: -112.0740 },
    radiusM: 1300,
    landType: 'commercial',
    heatOffsetC: 1.8,
  },
  {
    id: 'phx-skyharbor',
    cityId: 'phoenix',
    code: 'Zone C',
    name: 'Sky Harbor Airport',
    center: { lat: 33.4405, lon: -112.0120 },
    radiusM: 1600,
    landType: 'transit_hub',
    heatOffsetC: 2.9,
  },
  {
    id: 'phx-industrial',
    cityId: 'phoenix',
    code: 'Zone D',
    name: 'South Phoenix Industrial',
    center: { lat: 33.3946, lon: -112.0740 },
    radiusM: 2000,
    landType: 'industrial',
    heatOffsetC: 3.2,
  },
  {
    id: 'phx-maryvale',
    cityId: 'phoenix',
    code: 'Zone E',
    name: 'West Maryvale Residential',
    center: { lat: 33.4705, lon: -112.1580 },
    radiusM: 1500,
    landType: 'residential',
    heatOffsetC: 1.5,
  },
  {
    id: 'phx-papago',
    cityId: 'phoenix',
    code: 'Zone F',
    name: 'Papago Park Preserve',
    center: { lat: 33.4620, lon: -111.9580 },
    radiusM: 1700,
    landType: 'green_space',
    heatOffsetC: -3.4,
  },

  /* ── Houston, TX ── humid heat stress (codes K–P) ─────────────── */
  {
    id: 'hou-downtown',
    cityId: 'houston',
    code: 'Zone K',
    name: 'Downtown Houston',
    center: { lat: 29.7604, lon: -95.3698 },
    radiusM: 1400,
    landType: 'dense_urban',
    heatOffsetC: 2.1,
  },
  {
    id: 'hou-midtown',
    cityId: 'houston',
    code: 'Zone L',
    name: 'Midtown Houston',
    center: { lat: 29.7453, lon: -95.3757 },
    radiusM: 1200,
    landType: 'commercial',
    heatOffsetC: 1.4,
  },
  {
    id: 'hou-eado',
    cityId: 'houston',
    code: 'Zone N',
    name: 'EaDo Corridor',
    center: { lat: 29.7352, lon: -95.3580 },
    radiusM: 1300,
    landType: 'dense_urban',
    heatOffsetC: 2.3,
  },
  {
    id: 'hou-shipchannel',
    cityId: 'houston',
    code: 'Zone P',
    name: 'Port Houston Industrial',
    center: { lat: 29.7180, lon: -95.2600 },
    radiusM: 2100,
    landType: 'industrial',
    heatOffsetC: 3.0,
  },
  {
    id: 'hou-medical',
    cityId: 'houston',
    code: 'Zone O',
    name: 'Texas Medical Center',
    center: { lat: 29.7065, lon: -95.3980 },
    radiusM: 1300,
    landType: 'commercial',
    heatOffsetC: 1.9,
  },
  {
    id: 'hou-memorial',
    cityId: 'houston',
    code: 'Zone M',
    name: 'Memorial Park',
    center: { lat: 29.7656, lon: -95.4319 },
    radiusM: 1500,
    landType: 'green_space',
    heatOffsetC: -1.2,
  },

  /* ── New York City ── dense urban heat island (codes R–W) ─────── */
  {
    id: 'nyc-manhattan',
    cityId: 'newyork',
    code: 'Zone R',
    name: 'Midtown Manhattan',
    center: { lat: 40.7549, lon: -73.9840 },
    radiusM: 1300,
    landType: 'dense_urban',
    heatOffsetC: 3.1,
  },
  {
    id: 'nyc-harlem',
    cityId: 'newyork',
    code: 'Zone T',
    name: 'Harlem',
    center: { lat: 40.8090, lon: -73.9450 },
    radiusM: 1400,
    landType: 'dense_urban',
    heatOffsetC: 2.7,
  },
  {
    id: 'nyc-centralpark',
    cityId: 'newyork',
    code: 'Zone U',
    name: 'Central Park',
    center: { lat: 40.7820, lon: -73.9655 },
    radiusM: 1600,
    landType: 'green_space',
    heatOffsetC: -3.6,
  },
  {
    id: 'nyc-longislandcity',
    cityId: 'newyork',
    code: 'Zone V',
    name: 'Long Island City Industrial',
    center: { lat: 40.7440, lon: -73.9490 },
    radiusM: 1400,
    landType: 'industrial',
    heatOffsetC: 2.4,
  },
  {
    id: 'nyc-lowereast',
    cityId: 'newyork',
    code: 'Zone W',
    name: 'Lower East Side',
    center: { lat: 40.7157, lon: -73.9863 },
    radiusM: 1100,
    landType: 'dense_urban',
    heatOffsetC: 2.2,
  },
  {
    id: 'nyc-brooklyn',
    cityId: 'newyork',
    code: 'Zone S',
    name: 'Brooklyn Heights',
    center: { lat: 40.6962, lon: -73.9930 },
    radiusM: 1400,
    landType: 'residential',
    heatOffsetC: 1.8,
  },
];

export function zonesOfCity(cityId: string): Zone[] {
  return ZONES.filter((z) => z.cityId === cityId);
}

export function findZone(zoneId: string): Zone | undefined {
  return ZONES.find((z) => z.id === zoneId);
}

/* ── Seed tasks — realistic first-day board for the Phoenix demo ─ */
import { Task } from '../domain/types';

export const SEED_TASKS: Task[] = [
  {
    id: 'task-001',
    title: 'Electrical substation inspection — S. Phoenix',
    type: 'utilities',
    cityId: 'phoenix',
    zoneId: 'phx-industrial',
    startHour: 13,
    durationMinutes: 150,
    teamSize: 3,
    intensity: 'heavy',
    criticality: 'important',
    date: todayISO(),
    status: 'planned',
  },
  {
    id: 'task-002',
    title: 'Street light maintenance — Midtown',
    type: 'maintenance',
    cityId: 'phoenix',
    zoneId: 'phx-midtown',
    startHour: 11,
    durationMinutes: 120,
    teamSize: 2,
    intensity: 'moderate',
    criticality: 'routine',
    date: todayISO(),
    status: 'planned',
  },
  {
    id: 'task-003',
    title: 'Transit shelter audit — Downtown',
    type: 'inspection',
    cityId: 'phoenix',
    zoneId: 'phx-downtown',
    startHour: 8,
    durationMinutes: 60,
    teamSize: 2,
    intensity: 'light',
    criticality: 'routine',
    date: todayISO(),
    status: 'active',
  },
  {
    id: 'task-004',
    title: 'Ground-fleet inspection — Sky Harbor',
    type: 'delivery',
    cityId: 'phoenix',
    zoneId: 'phx-skyharbor',
    startHour: 15,
    durationMinutes: 90,
    teamSize: 4,
    intensity: 'moderate',
    criticality: 'important',
    date: todayISO(),
    status: 'planned',
  },
];

function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

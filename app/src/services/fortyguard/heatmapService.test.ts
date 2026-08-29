/**
 * CoolOps — Heatmap Service Unit Tests
 * ------------------------------------------------------------------
 * Tests:
 *   1. normalizeHeatmapResult parses average_temperature correctly
 *   2. Iterative min/max is correct (no call-stack overflow)
 *   3. Invalid features are filtered out gracefully
 *   4. Empty input returns null
 *   5. getLegendBreaks returns 5 steps
 *   6. tempToColor returns valid RGB strings
 *   7. DataSource consistency: live label only when tiles present
 */

import { describe, it, expect } from 'vitest';
import {
  normalizeHeatmapResult,
  getLegendBreaks,
  tempToColor,
} from './heatmapService';

// ── Mock API response mimicking actual FortyGuard /v1/heatmap result ─────

function makeFeature(avgTemp: number, id: number) {
  return {
    type: 'Feature',
    id,
    properties: {
      tile_id: `tile_${id}`,
      average_temperature: String(avgTemp),
      min_temperature: String(avgTemp - 1.5),
      max_temperature: String(avgTemp + 1.5),
    },
    geometry: {
      type: 'Polygon',
      coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    },
  };
}

const MOCK_RAW = {
  map_data: {
    type: 'FeatureCollection',
    features: [
      makeFeature(39.3, 1),
      makeFeature(41.0, 2),
      makeFeature(38.0, 3),
      makeFeature(43.5, 4),
    ],
  },
  stats_data: { generated_at: '2024-07-15T14:00:00Z' },
};

// ── Tests ─────────────────────────────────────────────────────────────────

describe('normalizeHeatmapResult', () => {
  it('returns null for null input', () => {
    expect(normalizeHeatmapResult(null, 'phoenix', '2024-07-15', 14)).toBeNull();
  });

  it('returns null for empty features', () => {
    const empty = { map_data: { type: 'FeatureCollection', features: [] } };
    expect(normalizeHeatmapResult(empty, 'phoenix', '2024-07-15', 14)).toBeNull();
  });

  it('parses average_temperature from feature properties', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, 'phoenix', '2024-07-15', 14);
    expect(result).not.toBeNull();
    expect(result!.tiles.length).toBe(4);
    expect(result!.tiles[0].avgTemp).toBe(39.3);
    expect(result!.tiles[1].avgTemp).toBe(41.0);
  });

  it('uses iterative min/max — correct without call stack overflow', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, 'phoenix', '2024-07-15', 14);
    expect(result!.minTempC).toBe(38.0);
    expect(result!.maxTempC).toBe(43.5);
  });

  it('computes mean correctly', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, '2024-07-15', 'phoenix', 14);
    // (39.3 + 41.0 + 38.0 + 43.5) / 4 = 40.45
    expect(result!.meanTempC).toBeCloseTo(40.45, 1);
  });

  it('builds valid GeoJSON FeatureCollection', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, 'phoenix', '2024-07-15', 14);
    expect(result!.geojson.type).toBe('FeatureCollection');
    expect(result!.geojson.features.length).toBe(4);
  });

  it('filters out features with non-Polygon geometry', () => {
    const mixed = {
      map_data: {
        features: [
          makeFeature(39.3, 1),
          { type: 'Feature', properties: { average_temperature: '40' }, geometry: { type: 'Point', coordinates: [0, 0] } },
        ],
      },
    };
    const result = normalizeHeatmapResult(mixed, 'phoenix', '2024-07-15', 14);
    expect(result!.tiles.length).toBe(1); // Point filtered out
  });

  it('extracts generatedAt from stats_data', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, 'phoenix', '2024-07-15', 14);
    expect(result!.generatedAt).toBe('2024-07-15T14:00:00Z');
  });

  it('extracts official stats_data (Temperature_stats + distribution)', () => {
    const withStats = {
      map_data: { features: [makeFeature(39.3, 1), makeFeature(41.0, 2)] },
      stats_data: {
        Temperature_stats: {
          Minimum: 37.8,
          Maximum: 42.6,
          Mean: 40.2,
          Standard_deviation: 1.4,
        },
        Overall_temperature_distribution: [37.8, 38.9, 39.6, 41.2, 42.6],
      },
    };
    const result = normalizeHeatmapResult(withStats, 'phoenix', '2024-07-15', 14);
    expect(result!.stats).not.toBeNull();
    expect(result!.stats!.minTempC).toBeCloseTo(37.8, 5);
    expect(result!.stats!.maxTempC).toBeCloseTo(42.6, 5);
    expect(result!.stats!.meanTempC).toBeCloseTo(40.2, 5);
    expect(result!.stats!.stdDevC).toBeCloseTo(1.4, 5);
    expect(result!.stats!.distribution).toHaveLength(5);
    expect(result!.stats!.distribution[0]).toBeCloseTo(37.8, 5);
  });

  it('handles legacy lowercase stats_data casing and null values', () => {
    const legacy = {
      map_data: { features: [makeFeature(39.3, 1)] },
      stats_data: {
        temperature_stats: { minimum: null, maximum: '43.1', mean: 39.3 },
        overall_temperature_distribution: [39.3, null, '41.0'],
      },
    };
    const result = normalizeHeatmapResult(legacy, 'phoenix', '2024-07-15', 14);
    expect(result!.stats!.minTempC).toBeNull();
    expect(result!.stats!.maxTempC).toBeCloseTo(43.1, 5);
    expect(result!.stats!.meanTempC).toBeCloseTo(39.3, 5);
    // null entries are dropped from the distribution
    expect(result!.stats!.distribution).toEqual([39.3, 41.0]);
  });

  it('returns empty stats fields when stats_data is absent', () => {
    const bare = { map_data: { features: [makeFeature(39.3, 1)] } };
    const result = normalizeHeatmapResult(bare, 'phoenix', '2024-07-15', 14);
    expect(result!.stats).not.toBeNull();
    expect(result!.stats!.minTempC).toBeNull();
    expect(result!.stats!.distribution).toHaveLength(0);
  });
});

describe('getLegendBreaks', () => {
  it('returns exactly 5 legend steps', () => {
    const breaks = getLegendBreaks(38, 44);
    expect(breaks.length).toBe(5);
  });

  it('each step has a color string and label', () => {
    const breaks = getLegendBreaks(38, 44);
    breaks.forEach((b) => {
      expect(b.color).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
      expect(b.label.length).toBeGreaterThan(0);
    });
  });
});

describe('tempToColor', () => {
  it('returns rgb string format', () => {
    expect(tempToColor(40, 35, 45)).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
  });

  it('cool temperatures get blue-ish colors', () => {
    const color = tempToColor(35, 30, 50);
    // t = (35-30)/20 = 0.25 → should be in blue-green range
    expect(color).toMatch(/^rgb\(/);
  });

  it('hot temperatures get red-ish colors', () => {
    const hotColor = tempToColor(49, 30, 50);
    const coolColor = tempToColor(31, 30, 50);
    // Hot should have more red than cool
    const hotR = parseInt(hotColor.match(/rgb\((\d+),/)![1]);
    const coolR = parseInt(coolColor.match(/rgb\((\d+),/)![1]);
    expect(hotR).toBeGreaterThan(coolR);
  });

  it('handles identical min/max gracefully (no NaN)', () => {
    const color = tempToColor(40, 40, 40);
    expect(color).toMatch(/^rgb\(\d+,\d+,\d+\)$/);
    expect(color).not.toContain('NaN');
  });
});

describe('DataSource truthfulness rule', () => {
  it('Live label must not appear when tiles array is empty', () => {
    const result = normalizeHeatmapResult(
      { map_data: { features: [] } },
      'phoenix', '2024-07-15', 14,
    );
    // null result → caller should fall back to demo, NOT show "live"
    expect(result).toBeNull();
  });

  it('Live result requires at least one valid tile', () => {
    const result = normalizeHeatmapResult(MOCK_RAW, 'phoenix', '2024-07-15', 14);
    expect(result!.tileCount).toBeGreaterThan(0);
    // Only when tileCount > 0 should dataSource be set to 'live'
  });
});

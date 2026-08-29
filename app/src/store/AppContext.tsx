/**
 * CoolOps AI — Application store
 * ------------------------------------------------------------------
 * Single source of truth for ALL data-source state.
 *
 * DataSource: 'live' | 'demo' | 'loading' | 'error'
 *   live    — FortyGuard API returned real data; map tiles rendered.
 *   demo    — Mock deterministic data in use (no API key or fallback).
 *   loading — Async fetch in progress.
 *   error   — Live requested but failed; explicit failure shown.
 *
 * Security:
 *   __VITE_HAS_API_KEY__ is a compile-time boolean injected by vite.config.ts
 *   from the server-side FORTYGUARD_API_KEY env var. The key itself NEVER
 *   reaches the browser. The proxy injects the header server-to-server.
 *
 * OperationalContext:
 *   Derived from state — single object passed to engines and Copilot so
 *   every panel speaks the same language.
 */

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
} from 'react';
import { CITIES, SEED_TASKS, zonesOfCity } from '../config/cities';
import { buildAlerts } from '../services/alertService';
import {
  getCityHeat,
  configuredMode as heatConfiguredMode,
} from '../services/heatService';
import { mockCitySnapshots } from '../services/mock/mockProvider';
import { Task, ZoneHeatSnapshot } from '../domain/types';
import type { LiveHeatmapResult } from '../services/fortyguard/heatmapService';

/** Re-export so existing consumers (Header, etc.) don't break. */
export { heatConfiguredMode as configuredMode };

// ── Types ─────────────────────────────────────────────────────────────────

export type DataSource = 'live' | 'demo' | 'loading' | 'error';

export interface OperationalContext {
  cityId: string;
  cityName: string;
  selectedZoneId: string;
  dashboardHour: number;
  selectedTask: Task | null;
  taskScheduledHour: number | null;
  dataSource: DataSource;
  /** Human-readable explanation of current data source */
  dataSourceLabel: string;
  lastUpdatedAt: string;
}

// ── State ─────────────────────────────────────────────────────────────────

interface AppState {
  cityId: string;
  zoneId: string;
  /** Dashboard scrubber hour — NOT task hour. */
  hour: number;
  tasks: Task[];
  selectedTaskId: string | null;
  snapshots: ZoneHeatSnapshot[];
  dataSource: DataSource;
  /** Set when live was requested but API call failed. */
  dataError?: string;
  /** Set in demo mode to explain why. */
  fallbackReason?: string;
  /** Selected zone's live heatmap (backward-compat derived from allZoneHeatmaps). */
  liveHeatmap: LiveHeatmapResult | null;
  /** ALL zones' live heatmaps — displayed simultaneously on the map. */
  allZoneHeatmaps: Record<string, LiveHeatmapResult>;
  /** How many zone snapshots were enriched with live API data. */
  liveMatchedZones: number;
  loadingHeat: boolean;
}

// ── Actions ───────────────────────────────────────────────────────────────

type Action =
  | { type: 'select-city'; cityId: string; preSeedSnapshots?: ZoneHeatSnapshot[]; mockMode?: boolean }
  | { type: 'select-zone'; zoneId: string }
  | { type: 'set-hour'; hour: number }
  | { type: 'heat/loading' }
  | {
      type: 'heat/loaded';
      snapshots: ZoneHeatSnapshot[];
      source: DataSource;
      matchedZones: number;
      reason?: string;
      error?: string;
    }
  | { type: 'heatmap/set'; result: LiveHeatmapResult | null }
  | { type: 'heatmap/set-zone'; zoneId: string; result: LiveHeatmapResult }
  | { type: 'heatmap/clear-all' }
  | { type: 'heatmap/source'; source: DataSource }
  | { type: 'task/add'; task: Task }
  | { type: 'task/update'; task: Task }
  | { type: 'task/remove'; id: string }
  | { type: 'task/select'; id: string | null };

// ── Server API key helper ─────────────────────────────────────────────────

/** True if the Vite proxy has an API key configured server-side. */
export function hasServerApiKey(): boolean {
  try {
    return typeof __VITE_HAS_API_KEY__ !== 'undefined' && Boolean(__VITE_HAS_API_KEY__);
  } catch {
    return false;
  }
}


// ── Default judge demo state ──────────────────────────────────────────────

/** Phoenix at 14:00 is the canonical judge demo scenario. */
const DEMO_HOUR = 14;
const DEMO_CITY = 'phoenix';

function initial(): AppState {
  const zones = zonesOfCity(DEMO_CITY);
  // South Phoenix Industrial — the most dramatic heat signal in the demo.
  const defaultZone =
    zones.find((z) => z.id === 'phx-industrial') ?? zones[zones.length - 1] ?? zones[0];
  // Seed task-001 is the Electrical Substation Inspection at 13:00 — max Severe demo.
  const defaultTask = SEED_TASKS[0];

  // Pre-seed snapshots synchronously from the mock provider so TaskBoard,
  // SimulationPanel, and Alerts are all populated immediately on first render
  // — zero flicker, zero wait, even before the async heat fetch resolves.
  const demoCity = CITIES.find((c) => c.id === DEMO_CITY) ?? CITIES[0];
  const initialSnapshots = mockCitySnapshots(demoCity, DEMO_HOUR);

  // In mock mode the initial state is already fully resolved (no loading phase).
  const isMockMode = heatConfiguredMode() === 'mock';

  return {
    cityId: DEMO_CITY,
    zoneId: defaultZone.id,
    hour: DEMO_HOUR,
    tasks: SEED_TASKS,
    selectedTaskId: defaultTask.id,
    snapshots: initialSnapshots,
    dataSource: isMockMode ? 'demo' : 'loading',
    liveHeatmap: null,
    allZoneHeatmaps: {},
    liveMatchedZones: 0,
    loadingHeat: !isMockMode,
  };
}

// ── Reducer ───────────────────────────────────────────────────────────────

function reducer(state: AppState, action: Action): AppState {
  switch (action.type) {
    case 'select-city': {
      const first = zonesOfCity(action.cityId)[0];
      return {
        ...state,
        cityId: action.cityId,
        zoneId: first.id,
        snapshots: action.preSeedSnapshots ?? mockCitySnapshots(
          CITIES.find((c) => c.id === action.cityId) ?? CITIES[0],
          state.hour,
        ),
        loadingHeat: !action.mockMode,
        dataSource: action.mockMode ? 'demo' : 'loading',
        liveHeatmap: null,
        allZoneHeatmaps: {},
        liveMatchedZones: 0,
      };
    }
    case 'select-zone':
      return { ...state, zoneId: action.zoneId };
    case 'set-hour':
      return { ...state, hour: action.hour };
    case 'heat/loading':
      return { ...state, loadingHeat: true, dataSource: 'loading' };
    case 'heat/loaded':
      return {
        ...state,
        snapshots: action.snapshots,
        dataSource: action.source,
        liveMatchedZones: action.matchedZones,
        fallbackReason: action.reason,
        dataError: action.error,
        loadingHeat: false,
      };
    case 'heatmap/set':
      return { ...state, liveHeatmap: action.result };
    case 'heatmap/set-zone': {
      // Store this zone's result in allZoneHeatmaps.
      // Also update liveHeatmap if this zone is the currently selected one.
      const updated = { ...state.allZoneHeatmaps, [action.zoneId]: action.result };
      return {
        ...state,
        allZoneHeatmaps: updated,
        liveHeatmap:
          action.zoneId === state.zoneId ? action.result : state.liveHeatmap,
      };
    }
    case 'heatmap/clear-all':
      // Called when hour changes — wipe all zone heatmaps so they refetch.
      return { ...state, allZoneHeatmaps: {}, liveHeatmap: null };
    case 'heatmap/source':
      // Map component reports its actual data source — unify with zone source.
      return {
        ...state,
        // Only upgrade to 'live' if zone data also returned live or vice-versa.
        // The more conservative (demo) wins — we never claim live if any part is demo.
        dataSource:
          state.dataSource === 'loading'
            ? action.source
            : action.source === 'live' && state.dataSource === 'live'
            ? 'live'
            : action.source === 'demo' || state.dataSource === 'demo'
            ? 'demo'
            : action.source,
      };
    case 'task/add':
      return {
        ...state,
        tasks: [...state.tasks, action.task],
        selectedTaskId: action.task.id,
      };
    case 'task/update':
      return {
        ...state,
        tasks: state.tasks.map((t) => (t.id === action.task.id ? action.task : t)),
      };
    case 'task/remove':
      return {
        ...state,
        tasks: state.tasks.filter((t) => t.id !== action.id),
        selectedTaskId:
          state.selectedTaskId === action.id ? null : state.selectedTaskId,
      };
    case 'task/select':
      return { ...state, selectedTaskId: action.id };
    default:
      return state;
  }
}

// ── Store interface ───────────────────────────────────────────────────────

interface AppStore extends AppState {
  selectCity: (id: string) => void;
  selectZone: (id: string) => void;
  setHour: (h: number) => void;
  addTask: (t: Task) => void;
  updateTask: (t: Task) => void;
  removeTask: (id: string) => void;
  selectTask: (id: string | null) => void;
  refreshHeat: () => void;
  setLiveHeatmap: (r: LiveHeatmapResult | null) => void;
  /** Set a single zone's heatmap without clearing others. */
  setZoneHeatmap: (zoneId: string, r: LiveHeatmapResult) => void;
  /** Clear all zone heatmaps (called on hour change). */
  clearAllZoneHeatmaps: () => void;
  reportHeatmapSource: (s: DataSource) => void;
  alerts: ReturnType<typeof buildAlerts>;
  operationalContext: OperationalContext;
}

const Ctx = createContext<AppStore | null>(null);

// ── Provider ─────────────────────────────────────────────────────────────

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initial);

  const city = useMemo(
    () => CITIES.find((c) => c.id === state.cityId) ?? CITIES[0],
    [state.cityId],
  );

  const refreshHeat = useCallback(() => {
    // In mock mode skip the loading state entirely — data is synchronous,
    // so we never need to blank the UI while waiting for an API call.
    if (heatConfiguredMode() === 'mock') {
      getCityHeat(city, state.hour)
        .then((r) =>
          dispatch({
            type: 'heat/loaded',
            snapshots: r.snapshots,
            source: 'demo',
            matchedZones: 0,
          }),
        )
        .catch(() => {/* mock never fails — silently ignore */});
      return;
    }
    dispatch({ type: 'heat/loading' });
    getCityHeat(city, state.hour)
      .then((r) =>
        dispatch({
          type: 'heat/loaded',
          snapshots: r.snapshots,
          source: r.mode === 'live' ? 'live' : 'demo',
          matchedZones: r.liveMatchedZones ?? 0,
          reason: r.fallbackReason,
        }),
      )
      .catch((e) => {
        const msg = (e as Error).message;
        const isLiveRequired = heatConfiguredMode() === 'live';
        dispatch({
          type: 'heat/loaded',
          snapshots: [],
          source: isLiveRequired ? 'error' : 'demo',
          matchedZones: 0,
          error: isLiveRequired ? msg : undefined,
          reason: isLiveRequired ? undefined : msg,
        });
      });
  }, [city, state.hour]);

  useEffect(() => {
    refreshHeat();
  }, [refreshHeat]);

  const alerts = useMemo(
    () => buildAlerts(state.snapshots, state.tasks, state.hour),
    [state.snapshots, state.tasks, state.hour],
  );

  const selectedTask = useMemo(
    () => state.tasks.find((t) => t.id === state.selectedTaskId) ?? null,
    [state.tasks, state.selectedTaskId],
  );

  /** Human-readable data-source label for badges across all panels. */
  const dataSourceLabel = useMemo((): string => {
    switch (state.dataSource) {
      case 'live':
        return state.liveHeatmap
          ? `FortyGuard Live · ${state.liveHeatmap.tiles.length.toLocaleString()} tiles`
          : 'FortyGuard Live';
      case 'loading':
        return 'Generating live heat intelligence…';
      case 'error':
        return 'Live data unavailable — check API configuration';
      default: // demo
        return `Demo Intelligence — ${city.name} calibrated scenario`;
    }
  }, [state.dataSource, state.liveHeatmap, city.name]);

  const operationalContext = useMemo(
    (): OperationalContext => ({
      cityId: state.cityId,
      cityName: city.name,
      selectedZoneId: state.zoneId,
      dashboardHour: state.hour,
      selectedTask,
      taskScheduledHour: selectedTask?.startHour ?? null,
      dataSource: state.dataSource,
      dataSourceLabel,
      lastUpdatedAt: new Date().toISOString(),
    }),
    [state.cityId, city.name, state.zoneId, state.hour, selectedTask, state.dataSource, dataSourceLabel],
  );

  const value: AppStore = {
    ...state,
  selectCity: (id) => {
    // Pre-seed the new city's snapshots synchronously (any mode) so the map
    // never shows the previous city's zones during a live fetch.
    const newCity = CITIES.find((c) => c.id === id) ?? CITIES[0];
    const isMock = heatConfiguredMode() === 'mock';
    dispatch({
      type: 'select-city',
      cityId: id,
      preSeedSnapshots: mockCitySnapshots(newCity, state.hour),
      mockMode: isMock,
    });
  },
    selectZone: (id) => dispatch({ type: 'select-zone', zoneId: id }),
    setHour: (h) => dispatch({ type: 'set-hour', hour: h }),
    addTask: (t) => dispatch({ type: 'task/add', task: t }),
    updateTask: (t) => dispatch({ type: 'task/update', task: t }),
    removeTask: (id) => dispatch({ type: 'task/remove', id }),
    selectTask: (id) => dispatch({ type: 'task/select', id }),
    refreshHeat,
    setLiveHeatmap: (r) => dispatch({ type: 'heatmap/set', result: r }),
    setZoneHeatmap: (zoneId, r) =>
      dispatch({ type: 'heatmap/set-zone', zoneId, result: r }),
    clearAllZoneHeatmaps: () => dispatch({ type: 'heatmap/clear-all' }),
    reportHeatmapSource: (s) => dispatch({ type: 'heatmap/source', source: s }),
    alerts,
    operationalContext,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

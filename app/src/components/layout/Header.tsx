/**
 * CoolOps — Application Header
 * ------------------------------------------------------------------
 * Reads dataSource and dataSourceLabel from AppContext — the single
 * source of truth. The badge here ALWAYS matches the map badge.
 *
 * Hour scrubber is debounced: every committed tick triggers cached
 * FortyGuard lookups, not new API submissions.
 */

import {
  Activity,
  Building2,
  FileDown,
  FileText,
  Loader2,
  RefreshCw,
  Shield,
  Thermometer,
  Wifi,
  WifiOff,
  AlertTriangle,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { CITIES } from '../../config/cities';
import { useApp } from '../../store/AppContext';
import type { DataSource } from '../../store/AppContext';
import {
  generateHeatReport,
  openReport,
} from '../../services/fortyguard/reportService';
import { hasApiKey } from '../../services/fortyguard/client';

function DataSourceBadge({ source, label }: { source: DataSource; label: string }) {
  const cfg: Record<DataSource, { icon: React.ReactNode; cls: string }> = {
    live: {
      icon: <Wifi className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.75} />,
      cls: 'text-emerald-400',
    },
    loading: {
      icon: <Loader2 className="h-3.5 w-3.5 text-sky-400 animate-spin" strokeWidth={1.75} />,
      cls: 'text-sky-400',
    },
    demo: {
      icon: <WifiOff className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.75} />,
      cls: 'text-amber-400',
    },
    error: {
      icon: <AlertTriangle className="h-3.5 w-3.5 text-red-400" strokeWidth={1.75} />,
      cls: 'text-red-400',
    },
  };
  const c = cfg[source];
  // Truncate long labels for header display
  const shortLabel = source === 'live' ? 'FortyGuard Live'
    : source === 'loading' ? 'Connecting…'
    : source === 'error' ? 'API Error'
    : 'Demo Intelligence';

  return (
    <div
      className="flex items-center gap-1.5 text-[11px]"
      title={label}
    >
      {c.icon}
      <span className={`font-semibold ${c.cls}`}>{shortLabel}</span>
    </div>
  );
}

// ── Debounced hour scrubber ───────────────────────────────────────────────

function HourScrubber({ hour, setHour }: { hour: number; setHour: (h: number) => void }) {
  // Local draft updates instantly for smooth dragging; global state is
  // committed after a short debounce so cached lookups stay cheap.
  const [draft, setDraft] = useState(hour);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => setDraft(hour), [hour]);

  const onChange = (h: number) => {
    setDraft(h);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setHour(h), 250);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return (
    <div className="flex min-w-[200px] flex-1 items-center gap-2.5">
      <Activity className="h-3.5 w-3.5 shrink-0 text-mist-500" strokeWidth={1.75} />
      <span className="whitespace-nowrap text-[11px] text-mist-500">Dashboard hour</span>
      <input
        type="range"
        min={0}
        max={23}
        value={draft}
        onChange={(e) => onChange(parseInt(e.target.value, 10))}
        className="flex-1"
        aria-label="Dashboard operational hour"
      />
      <span className="w-14 rounded-md border border-abyss-700 bg-abyss-800 px-2 py-0.5 text-center font-mono text-sm font-semibold text-accent">
        {String(draft).padStart(2, '0')}:00
      </span>
    </div>
  );
}

// ── Heat Intelligence report button (official PDF flow) ─────────────────

type ReportUiState = 'idle' | 'generating' | 'ready' | 'failed';

function ReportButton() {
  const { cityId, snapshots, hour } = useApp();
  const [state, setState] = useState<ReportUiState>('idle');
  const lastLink = useRef<string | null>(null);

  const city = CITIES.find((c) => c.id === cityId) ?? CITIES[0];
  const disabled = !hasApiKey();

  const run = async () => {
    // Re-open the most recent signed URL while it is still temporary-valid.
    if (state === 'ready' && lastLink.current) {
      openReport(lastLink.current);
      return;
    }
    setState('generating');
    const refTemp =
      snapshots.find((s) => s.zone.cityId === cityId)?.hourly[hour]?.temperatureC ?? 38;
    try {
      const { downloadLink } = await generateHeatReport(city, refTemp);
      lastLink.current = downloadLink;
      setState('ready');
      openReport(downloadLink);
    } catch (err) {
      console.warn('[CoolOps] Heat Intelligence report failed:', (err as Error).message);
      setState('failed');
    }
  };

  const label =
    state === 'generating' ? 'Generating…'
    : state === 'ready' ? 'Open report'
    : state === 'failed' ? 'Retry report'
    : 'City report';

  const title = disabled
    ? 'Requires FORTYGUARD_API_KEY — generates an official FortyGuard Heat Intelligence PDF'
    : state === 'generating'
    ? 'FortyGuard is compiling a multi-dimensional heat intelligence PDF (may take minutes)'
    : 'Generate an official FortyGuard Heat Intelligence PDF report for this city';

  return (
    <button
      onClick={run}
      disabled={disabled || state === 'generating'}
      title={title}
      aria-label="Generate heat intelligence report"
      className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${
        state === 'ready'
          ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300 hover:border-emerald-300'
          : state === 'failed'
          ? 'border-red-400/40 bg-red-400/10 text-red-300 hover:border-red-300'
          : 'border-abyss-700 bg-abyss-850 text-mist-400 hover:border-accent/50 hover:text-accent'
      }`}
    >
      {state === 'generating'
        ? <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2} />
        : state === 'ready'
        ? <FileDown className="h-3.5 w-3.5" strokeWidth={2} />
        : <FileText className="h-3.5 w-3.5" strokeWidth={2} />}
      {label}
    </button>
  );
}

// ── Header ────────────────────────────────────────────────────────────────

export function Header() {
  const {
    cityId,
    selectCity,
    dataSource,
    operationalContext,
    loadingHeat,
    refreshHeat,
    hour,
    setHour,
  } = useApp();

  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-abyss-700/60 bg-abyss-950/95 px-4 py-2.5 backdrop-blur-sm min-h-[52px]">

      {/* ── Brand identity ─────────────────────────────────────── */}
      <div className="flex items-center gap-3 mr-2">
        <div className="relative flex h-8 w-8 items-center justify-center rounded-lg bg-abyss-800 ring-1 ring-abyss-600">
          <Thermometer className="h-4 w-4 text-accent" strokeWidth={2} />
          <span
            className="absolute -bottom-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-accent"
            title="Operational intelligence active"
          >
            <Shield className="h-1.5 w-1.5 text-abyss-950" strokeWidth={3} />
          </span>
        </div>

        <div className="leading-tight">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[15px] font-bold tracking-tight text-mist-100">
              Cool<span className="text-accent">Ops</span>
            </span>
            {/* Single source of truth — reads from AppContext */}
            <DataSourceBadge source={dataSource} label={operationalContext.dataSourceLabel} />
          </div>
          <div className="text-[9px] font-medium uppercase tracking-[0.22em] text-mist-500">
            Heat-Safe Operations Intelligence
          </div>
        </div>
      </div>

      <div className="h-7 w-px bg-abyss-700/60" />

      {/* ── City selector ─────────────────────────────────────── */}
      <label className="flex items-center gap-2 text-xs text-mist-400">
        <Building2 className="h-3.5 w-3.5 shrink-0 text-mist-500" strokeWidth={1.75} />
        <select
          value={cityId}
          onChange={(e) => selectCity(e.target.value)}
          className="field-input !py-1 !px-2.5 text-xs font-medium"
          aria-label="Select city"
        >
          {CITIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}, {c.country}
            </option>
          ))}
        </select>
      </label>

      {/* ── Hour scrubber (debounced) ─────────────────────────── */}
      <HourScrubber hour={hour} setHour={setHour} />

      {/* ── Right controls ────────────────────────────────────── */}
      <div className="flex items-center gap-2.5 ml-auto">
        <ReportButton />
        <button
          onClick={refreshHeat}
          disabled={loadingHeat}
          className="flex items-center gap-1.5 rounded-lg border border-abyss-700 bg-abyss-850 px-3 py-1.5 text-[11px] font-medium text-mist-400 transition hover:border-accent/50 hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
          title="Refresh heat intelligence"
          aria-label="Refresh heat data"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loadingHeat ? 'animate-spin' : ''}`}
            strokeWidth={2}
          />
          {loadingHeat ? 'Loading…' : 'Refresh'}
        </button>
      </div>
    </header>
  );
}

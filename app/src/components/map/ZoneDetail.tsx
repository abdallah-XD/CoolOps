/**
 * CoolOps — Zone Detail Panel
 * ------------------------------------------------------------------
 * Selected zone: key metrics, comparison vs city, zone ranking,
 * live environmental parameters (heat_index, humidity, AQI, solar),
 * and embedded 24h thermal curve.
 *
 * PHASE 3 ENHANCEMENT: Fetches real env_params from FortyGuard API
 * for the selected zone. Data flows: select zone → trigger API call
 * → merge with deterministic engine output for richer context.
 */

import { Building2, Droplets, Flame, Leaf, MapPin, Sun, TrendingDown, TrendingUp, Wind } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../store/AppContext';
import { assessZoneNow } from '../../domain/riskEngine';
import { RISK_COLORS, RiskBadge, ScoreDial, Spinner } from '../ui/primitives';
import { HourlyChart } from '../dashboard/HourlyChart';
import { fetchEnvParams, EnvParams } from '../../services/fortyguard/envParamsService';

function landLabel(lt: string) {
  return lt.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Compact env metric card */
function EnvMetric({
  icon,
  label,
  value,
  unit,
  color,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | null;
  unit: string;
  color?: string;
}) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg border border-abyss-700/40 bg-abyss-850/70 px-2.5 py-2">
      <div className="flex items-center gap-1 text-[9px] uppercase tracking-widest text-mist-500">
        <span className="shrink-0">{icon}</span>
        <span>{label}</span>
      </div>
      <div
        className="font-mono text-[13px] font-bold"
        style={{ color: color ?? '#c8d6ea' }}
      >
        {value !== null ? `${value.toFixed(1)}${unit}` : '—'}
      </div>
    </div>
  );
}

export function ZoneDetail() {
  const { snapshots, zoneId, hour, selectZone, dataSource, operationalContext, liveHeatmap } = useApp();
  const snapshot = snapshots.find((s) => s.zone.id === zoneId);
  const assessment = useMemo(
    () => (snapshot ? assessZoneNow(snapshot, hour) : null),
    [snapshot, hour],
  );

  // Live environmental params state
  const [envParams, setEnvParams] = useState<EnvParams | null>(null);
  const [envLoading, setEnvLoading] = useState(false);

  // Fetch env_params when zone or hour changes
  useEffect(() => {
    if (!snapshot) return;
    let cancelled = false;
    setEnvLoading(true);

    fetchEnvParams(
      snapshot.zone,
      snapshot.hourly[hour]?.temperatureC ?? snapshot.observation.temperatureC,
      hour,
    ).then((result) => {
      if (!cancelled) {
        setEnvParams(result);
        setEnvLoading(false);
      }
    });

    return () => { cancelled = true; };
  }, [zoneId, hour]);

  if (!snapshot || !assessment) {
    return (
      <div className="flex items-center gap-2 px-4 py-3 text-xs text-mist-500 border-t border-abyss-700/60">
        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        Select a zone on the map to inspect its thermal profile.
      </div>
    );
  }

  const delta = snapshot.observation.temperatureC - snapshot.cityReferenceC;
  const isHotter = delta >= 0;

  const ranked = [...snapshots].sort(
    (a, b) =>
      (b.hourly[hour]?.temperatureC ?? b.observation.temperatureC) -
      (a.hourly[hour]?.temperatureC ?? a.observation.temperatureC),
  );
  const rank = ranked.findIndex((z) => z.zone.id === snapshot.zone.id) + 1;

  return (
    <div className="border-t border-abyss-700/60">
      {/* ── Main metrics row ─────────────────────────────────────── */}
      <div className="flex items-start gap-4 px-4 py-3">

        {/* Score dial */}
        <ScoreDial score={assessment.score} level={assessment.level} size={72} />

        {/* Zone identity */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[13px] font-bold text-mist-100">{snapshot.zone.name}</span>
            <span className="rounded bg-abyss-800 px-1.5 py-0.5 font-mono text-[9px] text-mist-500">
              {snapshot.zone.code}
            </span>
            <RiskBadge level={assessment.level} small />
            {dataSource === 'live' ? (
              <span className="flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[8px] font-bold text-emerald-300">
                <span className="h-1 w-1 rounded-full bg-emerald-400 animate-pulse" />
                FortyGuard Live
              </span>
            ) : dataSource === 'demo' ? (
              <span className="flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[8px] font-medium text-amber-400">
                Demo Intelligence
              </span>
            ) : null}
          </div>

          <div className="mt-1 flex items-center gap-3 flex-wrap text-[10px] text-mist-500">
            <span className="flex items-center gap-1">
              <Building2 className="h-3 w-3" strokeWidth={1.75} />
              {landLabel(snapshot.zone.landType)}
            </span>
            <span className="flex items-center gap-1">
              <Droplets className="h-3 w-3" strokeWidth={1.75} />
              Feels {snapshot.observation.feelsLikeC.toFixed(1)}°C
            </span>
            <span className="font-mono text-mist-400">
              #{rank}/{snapshots.length} hottest
            </span>
          </div>

          {/* Delta vs city average */}
          <div
            className="mt-2 flex items-center gap-1.5 text-[11px] font-medium"
            style={{ color: isHotter ? RISK_COLORS.high : RISK_COLORS.low }}
          >
            {isHotter
              ? <TrendingUp className="h-3.5 w-3.5" strokeWidth={2} />
              : <TrendingDown className="h-3.5 w-3.5" strokeWidth={2} />
            }
            {isHotter ? '+' : ''}{delta.toFixed(1)}°C vs city avg
            <span className="text-mist-500 font-normal">
              ({isHotter ? 'runs hotter — plan exposure carefully' : 'cooler than city reference'})
            </span>
          </div>
        </div>

        {/* Stat grid */}
        <div className="grid grid-cols-2 gap-2 shrink-0">
          {[
            { label: 'Temp now', value: `${snapshot.observation.temperatureC.toFixed(1)}°C`, color: RISK_COLORS[assessment.level] },
            { label: 'Risk score', value: `${assessment.score}/100`, color: RISK_COLORS[assessment.level] },
            { label: 'City ref', value: `${snapshot.cityReferenceC.toFixed(1)}°C`, color: '#8595b0' },
            { label: 'Peak hour', value: '14:00', color: '#8595b0' },
          ].map((m) => (
            <div key={m.label} className="rounded-lg border border-abyss-700/50 bg-abyss-850/80 px-3 py-2 min-w-[88px]">
              <div className="text-[9px] uppercase tracking-widest text-mist-600">{m.label}</div>
              <div className="font-mono text-[13px] font-bold" style={{ color: m.color }}>
                {m.value}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Live Environmental Parameters (FortyGuard API) ─────────── */}
      <div className="border-t border-abyss-700/40 px-4 py-2.5">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-[9px] font-semibold uppercase tracking-widest text-mist-500">
            Environmental Parameters
          </div>
          {envLoading && (
            <div className="flex items-center gap-1 text-[9px] text-mist-500">
              <Spinner size={10} />
              <span>Fetching live…</span>
            </div>
          )}
          {envParams && !envLoading && (
            <span className="flex items-center gap-1 text-[8px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              FortyGuard Live
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <EnvMetric
            icon={<Flame className="h-3 w-3" />}
            label="Heat Index"
            value={envParams?.heatIndexC ?? null}
            unit="°C"
            color={RISK_COLORS[assessment.level]}
          />
          <EnvMetric
            icon={<Droplets className="h-3 w-3" />}
            label="Humidity"
            value={envParams?.humidityPct ?? null}
            unit="%"
            color="#38bdf8"
          />
          <EnvMetric
            icon={<Wind className="h-3 w-3" />}
            label="Air Quality"
            value={envParams?.aqiUs ?? null}
            unit=" AQI"
            color={
              envParams?.aqiUs
                ? envParams.aqiUs < 50 ? '#34d399' : envParams.aqiUs < 100 ? '#fbbf24' : '#ef4444'
                : '#5e7090'
            }
          />
          <EnvMetric
            icon={<Sun className="h-3 w-3" />}
            label="Solar GHI"
            value={envParams?.solarGhi ?? null}
            unit=" W/m²"
            color="#fbbf24"
          />
        </div>
      </div>

      {/* ── Live tile temperature distribution (real API stats_data) ── */}
      {liveHeatmap?.stats && liveHeatmap.stats.distribution.length > 4 && (
        <div className="border-t border-abyss-700/40 px-2 py-2">
          <div className="flex items-center justify-between px-2 pb-1">
            <div className="text-[9px] font-semibold uppercase tracking-widest text-mist-500">
              Tile temperature distribution
            </div>
            <span className="flex items-center gap-1 text-[8px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              live stats_data · {liveHeatmap.tileCount.toLocaleString()} tiles
            </span>
          </div>
          <div style={{ width: '100%', height: 84 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={liveHeatmap.stats.distribution.map((t, i) => ({ i, t }))}
                margin={{ top: 2, right: 10, bottom: 0, left: 10 }}
              >
                <defs>
                  <linearGradient id="distFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#34d399" stopOpacity={0.45} />
                    <stop offset="100%" stopColor="#f97316" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="i" hide />
                <YAxis hide />
                <ChartTooltip
                  contentStyle={{
                    background: '#0e1628',
                    border: '1px solid #1c2a47',
                    borderRadius: 8,
                    fontSize: 11,
                  }}
                  labelFormatter={() => ''}
                  formatter={(v: number) => [`${v.toFixed(1)}°C`, 'tile']}
                />
                <Area
                  type="monotone"
                  dataKey="t"
                  stroke="#fb923c"
                  strokeWidth={1.6}
                  fill="url(#distFill)"
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ── Zone ranking mini-bars ────────────────────────────────── */}
      <div className="border-t border-abyss-700/40 px-4 py-2">
        <div className="mb-1.5 text-[9px] font-semibold uppercase tracking-widest text-mist-600">
          City zone ranking @ {String(hour).padStart(2, '0')}:00
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          {ranked.map((z) => {
            const t = z.hourly[hour]?.temperatureC ?? z.observation.temperatureC;
            const maxT = ranked[0].hourly[hour]?.temperatureC ?? 1;
            const minT = ranked[ranked.length - 1].hourly[hour]?.temperatureC ?? 0;
            const pct = maxT === minT ? 100 : 8 + ((t - minT) / (maxT - minT)) * 92;
            const isSelected = z.zone.id === zoneId;
            const barColor = t > 42 ? '#ef4444' : t > 38 ? '#f97316' : t > 33 ? '#fbbf24' : '#34d399';

            return (
              <button
                key={z.zone.id}
                onClick={() => selectZone(z.zone.id)}
                className="flex min-w-[120px] flex-1 flex-col gap-0.5 text-left"
                title={`${z.zone.name}: ${t.toFixed(1)}°C`}
              >
                <div className="flex items-center justify-between text-[10px]">
                  <span className={isSelected ? 'font-bold text-accent' : 'text-mist-400 hover:text-mist-200 transition'}>
                    {z.zone.code}
                  </span>
                  <span className="font-mono text-mist-500">{t.toFixed(1)}°</span>
                </div>
                <div className="h-1 rounded-full bg-abyss-800">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${pct}%`, background: barColor }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ── 24h hourly chart ──────────────────────────────────────── */}
      <div className="border-t border-abyss-700/40 px-2 pb-2">
        <HourlyChart />
      </div>
    </div>
  );
}

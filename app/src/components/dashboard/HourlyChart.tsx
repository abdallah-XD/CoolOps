import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as ChartTooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useMemo } from 'react';
import { useApp } from '../../store/AppContext';
import { SCORING } from '../../config/scoring';
import { RISK_COLORS } from '../ui/primitives';
import { assessZoneNow } from '../../domain/riskEngine';

/** Hourly temperature curve for the selected zone + task window overlay. */
export function HourlyChart() {
  const { snapshots, zoneId, hour } = useApp();
  const snapshot = snapshots.find((s) => s.zone.id === zoneId);

  const data = useMemo(() => {
    if (!snapshot) return [];
    return snapshot.hourly.map((h) => ({
      hour: `${String(h.hour).padStart(2, '0')}`,
      temp: h.temperatureC,
      risk: h.riskLevel,
    }));
  }, [snapshot]);

  if (!snapshot) return null;

  const nowLevel = assessZoneNow(snapshot, hour).level;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-3">
        <div className="text-xs font-semibold uppercase tracking-widest text-mist-500">
          {snapshot.zone.name} · 24h thermal curve
        </div>
        <div className="flex items-center gap-3 text-[11px] text-mist-400">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-accent" /> now {String(hour).padStart(2, '0')}:00
          </span>
          <span
            className="flex items-center gap-1"
            style={{ color: RISK_COLORS[nowLevel] }}
          >
            ● {nowLevel}
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 p-2">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: -14 }}>
            <defs>
              <linearGradient id="tempFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#fb923c" stopOpacity={0.5} />
                <stop offset="100%" stopColor="#fb923c" stopOpacity={0.04} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="#1c2a47" strokeDasharray="3 6" vertical={false} />
            <XAxis
              dataKey="hour"
              tick={{ fill: '#64748b', fontSize: 10 }}
              interval={2}
              axisLine={{ stroke: '#1c2a47' }}
              tickLine={false}
            />
            <YAxis
              domain={['dataMin - 2', 'dataMax + 1']}
              tick={{ fill: '#64748b', fontSize: 10 }}
              axisLine={false}
              tickLine={false}
              unit="°"
            />
            <ChartTooltip
              contentStyle={{
                background: '#0e1628',
                border: '1px solid #1c2a47',
                borderRadius: 8,
                fontSize: 12,
              }}
              labelStyle={{ color: '#8b9bb4' }}
              formatter={(v: number) => [`${v.toFixed(1)}°C`, 'temp']}
            />
            {/* Critical heat band 11:00–17:00 */}
            <ReferenceLine
              x="11"
              stroke="#f43f5e"
              strokeDasharray="4 4"
              strokeOpacity={0.6}
              label={{ value: 'critical band', fill: '#f43f5e', fontSize: 9, position: 'insideTopLeft' }}
            />
            <ReferenceLine x="17" stroke="#f43f5e" strokeDasharray="4 4" strokeOpacity={0.6} />
            <ReferenceLine
              x={String(hour).padStart(2, '0')}
              stroke="#38bdf8"
              strokeWidth={1.6}
              strokeOpacity={0.9}
            />
            <Area
              type="monotone"
              dataKey="temp"
              stroke="#fb923c"
              strokeWidth={2}
              fill="url(#tempFill)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="border-t border-abyss-700/60 px-4 py-1.5 text-[10px] text-mist-500">
        Critical heat band {SCORING.hotWindow.start}:00–{SCORING.hotWindow.end}:00 · blue line =
        operational hour · source: {snapshot.observation.source}
      </div>
    </div>
  );
}

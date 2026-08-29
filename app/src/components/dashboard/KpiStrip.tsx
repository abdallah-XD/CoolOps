import { AlarmClock, ClipboardList, Flame, Gauge, MapPinned, Siren } from 'lucide-react';
import { useMemo } from 'react';
import { useApp } from '../../store/AppContext';
import { assessZoneNow } from '../../domain/riskEngine';
import { findSaferWindow } from '../../domain/schedulingEngine';
import { RiskBadge, RISK_COLORS } from '../ui/primitives';

function Kpi({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: React.ReactNode;
  accent?: string;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-abyss-700/60 bg-abyss-900/80 px-3 py-2.5 shadow-panel">
      <div
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
        style={{ background: `${accent ?? '#2dd4bf'}1f`, color: accent ?? '#2dd4bf' }}
      >
        {icon}
      </div>
      <div className="min-w-0 leading-tight">
        <div className="truncate text-[10px] font-semibold uppercase tracking-widest text-mist-500">
          {label}
        </div>
        <div className="truncate text-lg font-bold text-mist-100">{value}</div>
        {sub && <div className="mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

export function KpiStrip() {
  const { snapshots, zoneId, tasks, hour, alerts } = useApp();

  const zone = useMemo(() => snapshots.find((s) => s.zone.id === zoneId), [snapshots, zoneId]);

  const zoneAssessment = useMemo(
    () => (zone ? assessZoneNow(zone, hour) : null),
    [zone, hour],
  );

  const activeTasks = tasks.filter((t) => t.status !== 'completed');
  const recommendedWindow = useMemo(() => {
    if (!zone) return '—';
    const ghostTask = {
      id: 'kpi',
      title: 'kpi',
      type: 'inspection' as const,
      cityId: zone.zone.cityId,
      zoneId: zone.zone.id,
      startHour: hour,
      durationMinutes: 120,
      teamSize: 3,
      intensity: 'moderate' as const,
      criticality: 'routine' as const,
      date: '',
      status: 'planned' as const,
    };
    const safer = findSaferWindow(zone, ghostTask);
    if (!safer) return `Now is safe (${String(hour).padStart(2, '0')}:00)`;
    return `${String(safer.startHour).padStart(2, '0')}:00–${String(safer.endHour).padStart(2, '0')}:00`;
  }, [zone, hour]);

  const criticalAlerts = alerts.filter((a) => a.severity === 'critical').length;

  if (!zone || !zoneAssessment) {
    return (
      <div className="px-5 py-3 text-sm text-mist-500">Loading heat intelligence…</div>
    );
  }

  const sorted = [...snapshots].sort(
    (a, b) => a.observation.temperatureC - b.observation.temperatureC,
  );
  const coolest = sorted[0];
  const hottest = sorted[sorted.length - 1];

  return (
    <div className="grid grid-cols-2 gap-2 px-3 py-2.5 sm:grid-cols-3 lg:grid-cols-6">
      <Kpi
        icon={<Flame className="h-5 w-5" />}
        label="Current temp"
        value={`${zone.observation.temperatureC.toFixed(1)}°C`}
        sub={
          <span className="text-[11px] text-mist-400">
            feels {zone.observation.feelsLikeC.toFixed(1)}°C · {zone.zone.name}
          </span>
        }
        accent={RISK_COLORS[zone.observation.riskLevel]}
      />
      <Kpi
        icon={<Gauge className="h-5 w-5" />}
        label={`Zone risk (${String(hour).padStart(2, '0')}:00)`}
        value={`${zoneAssessment.score}/100`}
        sub={<RiskBadge level={zoneAssessment.level} small />}
        accent={RISK_COLORS[zoneAssessment.level]}
      />
      <Kpi
        icon={<MapPinned className="h-5 w-5" />}
        label="City spread"
        value={`${coolest.observation.temperatureC.toFixed(1)}–${hottest.observation.temperatureC.toFixed(1)}°C`}
        sub={
          <span className="text-[11px] text-mist-400">
            coolest {coolest.zone.code} · hottest: {hottest.zone.name}
          </span>
        }
        accent="#fb923c"
      />
      <Kpi
        icon={<ClipboardList className="h-5 w-5" />}
        label="Active tasks"
        value={String(activeTasks.length)}
        sub={
          <span className="text-[11px] text-mist-400">
            {activeTasks.filter((t) => t.status === 'active').length} executing now
          </span>
        }
      />
      <Kpi
        icon={<AlarmClock className="h-5 w-5" />}
        label="Recommended window"
        value={recommendedWindow}
        sub={<span className="text-[11px] text-mist-400">for 2h field work in {zone.zone.code}</span>}
        accent="#2dd4bf"
      />
      <Kpi
        icon={<Siren className="h-5 w-5" />}
        label="Alerts"
        value={String(alerts.length)}
        sub={
          <span className={`text-[11px] ${criticalAlerts > 0 ? 'text-risk-severe' : 'text-mist-400'}`}>
            {criticalAlerts} critical
          </span>
        }
        accent={criticalAlerts > 0 ? '#ef4444' : '#8595b0'}
      />
    </div>
  );
}

import {
  AlertCircle,
  AlertTriangle,
  Bell,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { AlertSeverity } from '../../domain/types';
import { EmptyState, PanelCard, SEVERITY_COLORS } from '../ui/primitives';

/* ── Severity icon map — Lucide SVGs only ─────────────────────── */
const SEVERITY_ICON: Record<AlertSeverity, React.ReactNode> = {
  critical: <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />,
  warning:  <AlertTriangle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />,
  caution:  <AlertCircle className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />,
  info:     <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />,
};

const SEVERITY_BORDER: Record<AlertSeverity, string> = {
  critical: 'border-l-risk-severe',
  warning:  'border-l-risk-high',
  caution:  'border-l-risk-moderate',
  info:     'border-l-sky-500',
};

export function AlertsFeed({ className = '' }: { className?: string }) {
  const { alerts, selectZone } = useApp();

  return (
    <PanelCard
      title="Alerts"
      icon={<Bell className="h-3.5 w-3.5" strokeWidth={2} />}
      actions={
        alerts.length > 0 ? (
          <span className="badge-ring border-risk-severe/40 bg-risk-severe/10 text-risk-severe text-[9px] px-1.5 py-0.5">
            {alerts.length} active
          </span>
        ) : undefined
      }
      className={className}
      bodyClassName="overflow-y-auto min-h-0 flex-1"
    >
      {alerts.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-7 w-7" strokeWidth={1.5} />}
          title="No active alerts"
          hint="All zones are within safe operating range for the current hour."
        />
      ) : (
        <ul className="flex flex-col divide-y divide-abyss-700/40">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className={`border-l-2 px-3 py-2 transition hover:bg-abyss-800/40 ${SEVERITY_BORDER[alert.severity]} cursor-pointer animate-fade-in`}
              onClick={() => alert.zoneId && selectZone(alert.zoneId)}
            >
              {/* Header row */}
              <div
                className="flex items-start gap-1.5"
                style={{ color: SEVERITY_COLORS[alert.severity] }}
              >
                {SEVERITY_ICON[alert.severity]}
                <span className="text-[11px] font-semibold leading-tight text-mist-200">
                  {alert.title}
                </span>
              </div>

              {/* Message */}
              <p className="mt-0.5 text-[10px] leading-tight text-mist-400">
                {alert.message}
              </p>

              {/* Action hint */}
              <p
                className="mt-1 text-[9px] font-medium leading-tight"
                style={{ color: SEVERITY_COLORS[alert.severity], opacity: 0.9 }}
              >
                {alert.actionHint}
              </p>
            </li>
          ))}
        </ul>
      )}
    </PanelCard>
  );
}

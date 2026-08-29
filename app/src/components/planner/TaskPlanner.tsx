/**
 * CoolOps — Task Planner
 * ------------------------------------------------------------------
 * Interactive form + live deterministic risk engine preview.
 * Scored in real-time as operator selects zone, start hour, duration,
 * intensity, and crew size.
 */

import { useMemo, useState } from 'react';
import { CalendarClock, ClipboardList, ShieldAlert, Users2, Zap } from 'lucide-react';
import { useApp } from '../../store/AppContext';
import { assessTaskRisk } from '../../domain/riskEngine';
import { recommend } from '../../domain/recommendationEngine';
import { findSaferWindow } from '../../domain/schedulingEngine';
import {
  Task,
  TaskCriticality,
  TaskIntensity,
  TaskType,
} from '../../domain/types';
import { PanelCard, RiskBadge, ScoreDial } from '../ui/primitives';

const TASK_TYPES: { value: TaskType; label: string }[] = [
  { value: 'inspection', label: 'Inspection' },
  { value: 'maintenance', label: 'Maintenance' },
  { value: 'utilities', label: 'Utilities / Power' },
  { value: 'construction', label: 'Construction' },
  { value: 'delivery', label: 'Delivery / Logistics' },
  { value: 'cleaning', label: 'Cleaning / Sanitation' },
  { value: 'event_support', label: 'Event support' },
  { value: 'emergency', label: 'Emergency' },
];

const INTENSITIES: TaskIntensity[] = ['light', 'moderate', 'heavy'];
const CRITICALITIES: TaskCriticality[] = ['routine', 'important', 'critical'];

const inputCls =
  'w-full rounded-lg border border-abyss-700 bg-abyss-850 px-2.5 py-1.5 text-xs text-mist-100 outline-none transition focus:border-accent/50';
const labelCls = 'mb-1 block text-[10px] font-semibold uppercase tracking-widest text-mist-500';

/** Live-preview of the risk result while the operator fills the form. */
function RiskPreview({ draft }: { draft: Omit<Task, 'id' | 'status'> }) {
  const { snapshots } = useApp();
  const snapshot = snapshots.find((s) => s.zone.id === draft.zoneId);

  const result = useMemo(() => {
    if (!snapshot) return null;
    const task: Task = { ...draft, id: 'preview', status: 'planned' };
    const assessment = assessTaskRisk({ snapshot, task });
    const safer = findSaferWindow(snapshot, task);
    const recs = recommend({
      assessment,
      task,
      snapshot,
      saferWindow: safer,
      citySnapshots: snapshots,
    });
    return { assessment, safer, recs };
  }, [snapshot, draft]);

  if (!snapshot || !result) {
    return <div className="p-3 text-xs text-mist-500">Waiting for heat intelligence…</div>;
  }
  const { assessment, safer, recs } = result;
  const top = recs[0];

  return (
    <div className="flex flex-col gap-2.5 p-3">
      {/* Score Summary Header */}
      <div className="flex items-center gap-3 rounded-lg border border-abyss-700/50 bg-abyss-850/60 p-2.5">
        <ScoreDial score={assessment.score} level={assessment.level} size={58} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <RiskBadge level={assessment.level} small />
            <span className="font-mono text-[9px] text-mist-500">
              {assessment.engineVersion}
            </span>
          </div>
          <div className="mt-1 text-[11px] leading-tight text-mist-300">
            Window <span className="font-mono text-mist-100">{String(draft.startHour).padStart(2, '0')}:00–
            {String((draft.startHour + Math.ceil(draft.durationMinutes / 60)) % 24).padStart(2, '0')}:00</span>
          </div>
          <div className="mt-0.5 text-[10px] text-mist-400">
            avg {assessment.avgTempC.toFixed(1)}°C · peak {assessment.peakTempC.toFixed(1)}°C
          </div>
        </div>
      </div>

      {/* Factor trace — transparency is the product */}
      <div className="space-y-1">
        <div className="text-[9px] font-semibold uppercase tracking-widest text-mist-500">
          Score trace (7 factors)
        </div>
        <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
          {assessment.factors
            .slice()
            .sort((a, b) => b.contribution - a.contribution)
            .map((f) => (
              <div key={f.key} className="rounded border border-abyss-700/40 bg-abyss-850/90 px-2 py-1.5">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="font-medium text-mist-200 truncate">{f.label}</span>
                  <span className="font-mono text-accent shrink-0 ml-1">+{f.contribution.toFixed(1)}</span>
                </div>
                <div className="mt-0.5 h-1 rounded-full bg-abyss-800">
                  <div
                    className="h-full rounded-full bg-accent/60"
                    style={{ width: `${Math.min(100, (f.contribution / 40) * 100)}%` }}
                  />
                </div>
                <div className="mt-0.5 text-[9px] text-mist-500 truncate" title={f.detail}>
                  {f.detail}
                </div>
              </div>
            ))}
        </div>
      </div>

      {/* Safer window */}
      {safer && (
        <div className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 p-2.5">
          <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-widest text-emerald-300">
            <span>Safer window available</span>
            <span className="font-mono font-bold">−{safer.improvementPts} pts</span>
          </div>
          <div className="mt-0.5 text-[11px] text-mist-200">
            {String(safer.startHour).padStart(2, '0')}:00–{String(safer.endHour).padStart(2, '0')}:00 ·
            risk drops to <b className="text-emerald-300">{safer.score}/100</b>
          </div>
        </div>
      )}

      {/* Top recommendation */}
      {top && (
        <div className="rounded-lg border border-abyss-700/60 bg-abyss-850 p-2.5">
          <div className="text-[9px] font-semibold uppercase tracking-widest text-mist-500">
            Priority recommendation
          </div>
          <div className="mt-0.5 text-[11px] font-bold text-mist-100">{top.title}</div>
          <p className="mt-0.5 text-[10px] leading-tight text-mist-400">{top.action}</p>
        </div>
      )}
    </div>
  );
}

export function TaskPlanner({ className = '' }: { className?: string }) {
  const { snapshots, zoneId, cityId, hour, addTask } = useApp();
  const zones = snapshots.map((s) => s.zone);

  const [draft, setDraft] = useState<Omit<Task, 'id' | 'status'>>(() => ({
    title: '',
    type: 'maintenance',
    cityId,
    zoneId,
    startHour: Math.min(13, hour),
    durationMinutes: 120,
    teamSize: 3,
    intensity: 'moderate',
    criticality: 'important',
    date: new Date().toISOString().slice(0, 10),
  }));

  // keep draft zone in sync when city/zone selection changes
  const effectiveZoneId = zones.some((z) => z.id === draft.zoneId) ? draft.zoneId : zones[0]?.id;
  const effective = { ...draft, zoneId: effectiveZoneId ?? draft.zoneId, cityId };

  const set = <K extends keyof typeof draft>(k: K, v: (typeof draft)[K]) =>
    setDraft((d) => ({ ...d, [k]: v }));

  const submit = () => {
    const id = `task-${Date.now().toString(36)}`;
    addTask({
      ...effective,
      id,
      title: effective.title.trim() || `${TASK_TYPES.find((t) => t.value === effective.type)?.label} in ${effectiveZoneId?.split('-').pop()?.toUpperCase() ?? 'zone'}`,
      status: 'planned',
    });
    set('title', '');
  };

  // Compute live risk for button coloring — must be before return
  const liveSnapshot = snapshots.find((s) => s.zone.id === effectiveZoneId);
  const liveScore = liveSnapshot
    ? assessTaskRisk({ snapshot: liveSnapshot, task: { ...effective, id: 'preview', status: 'planned' } })
    : null;
  const btnColor =
    !liveScore                        ? 'bg-accent hover:bg-teal-400 text-abyss-950'
    : liveScore.level === 'severe'    ? 'bg-risk-severe hover:bg-red-500 text-white'
    : liveScore.level === 'high'      ? 'bg-risk-high hover:bg-orange-500 text-white'
    : liveScore.level === 'moderate'  ? 'bg-amber-500 hover:bg-amber-400 text-white'
    : 'bg-accent hover:bg-teal-400 text-abyss-950';

  return (
    <PanelCard
      title="Task Planner"
      icon={<ClipboardList className="h-4 w-4 text-accent" />}
      className={className}
      bodyClassName="overflow-y-auto min-h-0 flex-1"
    >
      {/* ── Form Section ────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-2.5 p-3.5 pb-2 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className={labelCls}>Task title</label>
          <input
            className={inputCls}
            value={draft.title}
            onChange={(e) => set('title', e.target.value)}
            placeholder="e.g. Transformer inspection — Sector 4"
          />
        </div>

        <div>
          <label className={labelCls}>Type</label>
          <select
            className={inputCls}
            value={draft.type}
            onChange={(e) => set('type', e.target.value as TaskType)}
          >
            {TASK_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>
            <CalendarClock className="mr-1 inline h-3 w-3" /> Zone
          </label>
          <select
            className={inputCls}
            value={effectiveZoneId}
            onChange={(e) => set('zoneId', e.target.value)}
          >
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.name} ({z.code})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>Start hour</label>
          <select
            className={inputCls}
            value={draft.startHour}
            onChange={(e) => set('startHour', parseInt(e.target.value, 10))}
          >
            {Array.from({ length: 24 }, (_, i) => i).map((h) => (
              <option key={h} value={h}>
                {String(h).padStart(2, '0')}:00
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>Duration</label>
          <select
            className={inputCls}
            value={draft.durationMinutes}
            onChange={(e) => set('durationMinutes', parseInt(e.target.value, 10))}
          >
            {[30, 60, 90, 120, 150, 180, 240, 300].map((m) => (
              <option key={m} value={m}>
                {m} min{m >= 60 ? ` (${m / 60}h)` : ''}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelCls}>
            <Users2 className="mr-1 inline h-3 w-3" /> Crew size
          </label>
          <input
            type="number"
            min={1}
            max={12}
            className={inputCls}
            value={draft.teamSize}
            onChange={(e) => set('teamSize', Math.max(1, parseInt(e.target.value, 10) || 1))}
          />
        </div>

        <div>
          <label className={labelCls}>
            <Zap className="mr-1 inline h-3 w-3" /> Intensity
          </label>
          <div className="flex gap-1">
            {INTENSITIES.map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => set('intensity', i)}
                className={`flex-1 rounded-md border px-1.5 py-1 text-[10px] font-semibold capitalize transition ${
                  draft.intensity === i
                    ? 'border-accent/60 bg-accent/15 text-accent'
                    : 'border-abyss-700 bg-abyss-850 text-mist-400 hover:text-mist-200'
                }`}
              >
                {i}
              </button>
            ))}
          </div>
        </div>

        <div className="sm:col-span-2">
          <label className={labelCls}>Criticality</label>
          <div className="flex gap-1">
            {CRITICALITIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => set('criticality', c)}
                className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-semibold capitalize transition ${
                  draft.criticality === c
                    ? 'border-accent/60 bg-accent/15 text-accent'
                    : 'border-abyss-700 bg-abyss-850 text-mist-400 hover:text-mist-200'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={submit}
          className={`sm:col-span-2 flex items-center justify-center gap-1.5 rounded-lg px-4 py-2.5 text-xs font-bold transition shadow-sm disabled:opacity-40 ${btnColor}`}
          disabled={zones.length === 0}
        >
          <ShieldAlert className="h-3.5 w-3.5" />
          Assess Operational Risk
          {liveScore && (
            <span className="ml-1 rounded-full bg-white/20 px-1.5 py-0.5 text-[10px] font-bold">
              {liveScore.score}/100
            </span>
          )}
        </button>
      </div>

      {/* ── Live Risk Preview Section ───────────────────────────── */}
      <div className="border-t border-abyss-700/60 bg-abyss-950/40">
        <RiskPreview draft={effective} />
      </div>
    </PanelCard>
  );
}

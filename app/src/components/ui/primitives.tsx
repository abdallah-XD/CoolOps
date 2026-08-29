/**
 * CoolOps — Shared UI Primitives
 * ------------------------------------------------------------------
 * Pure presentational components. No business logic, no API calls.
 * All icons are Lucide React SVGs — never emoji.
 */

import React from 'react';
import { AlertSeverity, RiskLevel } from '../../domain/types';

/* ── Risk / Severity color maps ──────────────────────────────── */

export const RISK_COLORS: Record<RiskLevel, string> = {
  low:      '#34d399',
  moderate: '#fbbf24',
  high:     '#f97316',
  severe:   '#ef4444',
};

export const RISK_BG_CLASS: Record<RiskLevel, string> = {
  low:      'border-risk-low/30 bg-risk-low/10 text-risk-low',
  moderate: 'border-risk-moderate/30 bg-risk-moderate/10 text-risk-moderate',
  high:     'border-risk-high/30 bg-risk-high/10 text-risk-high',
  severe:   'border-risk-severe/30 bg-risk-severe/10 text-risk-severe',
};

// Keep backward-compatible alias
export const RISK_BG = RISK_BG_CLASS;

export const SEVERITY_COLORS: Record<AlertSeverity, string> = {
  info:     '#38bdf8',
  caution:  '#fbbf24',
  warning:  '#f97316',
  critical: '#ef4444',
};

export const SEVERITY_BG_CLASS: Record<AlertSeverity, string> = {
  info:     'border-sky-400/30 bg-sky-400/10 text-sky-300',
  caution:  'border-amber-400/30 bg-amber-400/10 text-amber-300',
  warning:  'border-orange-500/30 bg-orange-500/10 text-orange-300',
  critical: 'border-red-500/30 bg-red-500/10 text-red-400',
};

/* ── RiskBadge ───────────────────────────────────────────────── */

export function RiskBadge({
  level,
  small,
}: {
  level: RiskLevel;
  small?: boolean;
}) {
  return (
    <span
      className={`badge-ring ${RISK_BG_CLASS[level]} ${
        small ? 'text-[9px] px-1.5 py-0.5' : 'text-[10px] px-2 py-0.5'
      }`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full animate-pulse-soft shrink-0"
        style={{ background: RISK_COLORS[level] }}
      />
      {level}
    </span>
  );
}

/* ── ScoreDial — SVG arc, animated ──────────────────────────── */

export function ScoreDial({
  score,
  level,
  size = 80,
}: {
  score: number;
  level: RiskLevel;
  size?: number;
}) {
  const color = RISK_COLORS[level];
  const r = 36;
  const circ = 2 * Math.PI * r;
  const offset = circ - (score / 100) * circ;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 90 90"
        style={{ transform: 'rotate(-90deg)' }}
      >
        {/* Track */}
        <circle
          cx="45" cy="45" r={r}
          fill="none"
          stroke="#1d2d4a"
          strokeWidth="7"
        />
        {/* Arc */}
        <circle
          cx="45" cy="45" r={r}
          fill="none"
          stroke={color}
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.7s ease-out, stroke 0.4s' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span
          className="text-mono font-bold leading-none"
          style={{ color, fontSize: size * 0.26 }}
        >
          {score}
        </span>
        <span
          className="uppercase tracking-widest text-mist-500"
          style={{ fontSize: size * 0.1 }}
        >
          /100
        </span>
      </div>
    </div>
  );
}

/* ── PanelCard ───────────────────────────────────────────────── */

export function PanelCard({
  title,
  icon,
  actions,
  children,
  className = '',
  bodyClassName = '',
  noPadding = false,
}: {
  title: string;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  noPadding?: boolean;
}) {
  return (
    <section
      className={`flex flex-col rounded-xl border border-abyss-700/60 bg-abyss-900/90 shadow-panel overflow-hidden ${className}`}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-abyss-700/50 bg-abyss-900/95 px-4 py-2.5">
        <div className="flex items-center gap-2 text-[12px] font-semibold tracking-wide text-mist-300">
          {icon && (
            <span className="text-accent shrink-0">{icon}</span>
          )}
          {title}
        </div>
        {actions && <div className="flex items-center gap-2">{actions}</div>}
      </header>
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>
        {children}
      </div>
    </section>
  );
}

/* ── KpiCard ─────────────────────────────────────────────────── */

export function KpiCard({
  label,
  value,
  sub,
  icon,
  accent,
  className = '',
}: {
  label: string;
  value: React.ReactNode;
  sub?: string;
  icon?: React.ReactNode;
  accent?: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col gap-1.5 rounded-xl border border-abyss-700/60 bg-abyss-900/80 px-4 py-3 shadow-card ${className}`}
    >
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold uppercase tracking-widest text-mist-500">
          {label}
        </span>
        {icon && (
          <span className="text-mist-500">{icon}</span>
        )}
      </div>
      <div
        className="text-mono text-xl font-bold leading-tight text-mist-100"
        style={accent ? { color: accent } : undefined}
      >
        {value}
      </div>
      {sub && (
        <div className="text-[11px] text-mist-500 leading-tight">{sub}</div>
      )}
    </div>
  );
}

/* ── EmptyState ──────────────────────────────────────────────── */

export function EmptyState({
  icon,
  title,
  hint,
}: {
  icon?: React.ReactNode;
  title: string;
  hint?: string;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2.5 p-8 text-center">
      {icon && (
        <div className="text-mist-600 opacity-60">{icon}</div>
      )}
      <p className="text-sm font-medium text-mist-400">{title}</p>
      {hint && (
        <p className="max-w-xs text-xs leading-relaxed text-mist-600">{hint}</p>
      )}
    </div>
  );
}

/* ── Spinner ─────────────────────────────────────────────────── */

export function Spinner({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className="animate-spin"
      style={{ color: '#2dd4bf' }}
    >
      <circle
        cx="12" cy="12" r="10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeDasharray="32"
        strokeDashoffset="12"
        opacity="0.25"
      />
      <path
        d="M12 2a10 10 0 0 1 10 10"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/* ── AlertBadge ──────────────────────────────────────────────── */

export function AlertBadge({ severity }: { severity: AlertSeverity }) {
  return (
    <span
      className={`badge-ring ${SEVERITY_BG_CLASS[severity]}`}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ background: SEVERITY_COLORS[severity] }}
      />
      {severity}
    </span>
  );
}

/* ── DataModeChip ────────────────────────────────────────────── */

export function DataModeChip({ mode }: { mode: 'live' | 'mock' }) {
  const isLive = mode === 'live';
  return (
    <span
      className={`badge-ring ${
        isLive
          ? 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300'
          : 'border-amber-400/40 bg-amber-400/10 text-amber-300'
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${isLive ? 'animate-pulse-soft' : ''}`}
        style={{ background: isLive ? '#34d399' : '#fbbf24' }}
      />
      {isLive ? 'FortyGuard Live' : 'Demo Mode'}
    </span>
  );
}

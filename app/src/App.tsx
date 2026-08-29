/**
 * CoolOps — Application Root
 * ------------------------------------------------------------------
 * Default judge demo state (set in AppContext.initial()):
 *   City:  Phoenix, AZ
 *   Hour:  14:00 (afternoon peak — Zone D is Severe)
 *   Zone:  South Phoenix Industrial (Zone D)
 *   Task:  Electrical Substation Inspection at 13:00 — Severe risk
 *
 * Layout:
 *   Desktop (≥1280px): sticky header + 3-column command center
 *   Tablet  (≥768px):  sticky header + 2-column grid
 *   Mobile  (<768px):  single vertical column, natural scroll
 *
 * DESIGN PRINCIPLES:
 *   - Single vertical document scroll — no overflow: hidden on containers
 *   - Panels have internal scrolling only for long lists (Alerts, Chat)
 *   - SimulationPanel open by default so judges see the Severe scenario
 *   - Demo Intelligence banner visible when mock data is displayed
 */

import { useState } from 'react';
import { AppProvider } from './store/AppContext';
import { Header } from './components/layout/Header';
import { KpiStrip } from './components/dashboard/KpiStrip';
import { HeatMap } from './components/map/HeatMap';
import { ZoneDetail } from './components/map/ZoneDetail';
import { TaskPlanner } from './components/planner/TaskPlanner';
import { TaskBoard } from './components/planner/TaskBoard';
import { CopilotPanel } from './components/copilot/CopilotPanel';
import { AlertsFeed } from './components/alerts/AlertsFeed';
import { SimulationPanel } from './components/simulation/SimulationPanel';
import { useApp } from './store/AppContext';
import { ChevronDown, ChevronUp, GitCompare, Info } from 'lucide-react';

// ── Demo Intelligence Banner ──────────────────────────────────────────────

function DemoIntelligenceBanner() {
  const { dataSource, operationalContext, fallbackReason } = useApp();
  const [dismissed, setDismissed] = useState(false);

  // Never show during live mode or if dismissed
  if (dismissed || dataSource === 'live') return null;

  // Show a subtle pulse while loading (shouldn't happen in mock mode)
  if (dataSource === 'loading') {
    return (
      <div className="flex items-center gap-2.5 border-b border-sky-400/20 bg-sky-400/5 px-4 py-2 text-xs text-sky-400">
        <Info className="h-3.5 w-3.5 shrink-0 animate-pulse" strokeWidth={2} />
        <span className="flex-1 animate-pulse">Connecting to FortyGuard heat intelligence…</span>
      </div>
    );
  }

  const isError = dataSource === 'error';
  const msg = isError
    ? 'Live FortyGuard API unavailable. Showing demo intelligence — scores and recommendations are deterministic and accurate.'
    : `Demo Intelligence Mode — Calibrated Heat Scenario: ${operationalContext.cityName} · deterministic diurnal curves · FortyGuard risk bands`;

  return (
    <div className={`flex items-center gap-2.5 border-b px-4 py-2 text-xs ${
      isError
        ? 'border-red-400/20 bg-red-400/6 text-red-300'
        : 'border-amber-400/20 bg-amber-400/6 text-amber-300'
    }`}>
      <Info className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
      <span className="flex-1 font-medium">{msg}</span>
      {fallbackReason && (
        <code
          className="hidden shrink-0 rounded bg-black/30 px-2 py-0.5 text-[10px] text-inherit opacity-80 xl:inline"
          title="Why the live API fell back to demo data"
        >
          reason: {fallbackReason}
        </code>
      )}
      {!isError && (
        <span className="shrink-0 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          FortyGuard API ✓ configured
        </span>
      )}
      <button
        onClick={() => setDismissed(true)}
        className={`transition ${isError ? 'text-red-400/60 hover:text-red-300' : 'text-amber-400/60 hover:text-amber-300'}`}
        aria-label="Dismiss banner"
      >
        ✕
      </button>
    </div>
  );
}

// ── App shell ─────────────────────────────────────────────────────────────

function AppShell() {
  // Simulation panel collapsed by default — operator expands it when needed.
  // It is FIXED to the bottom of the viewport so it's always reachable
  // without scrolling, regardless of current scroll position.
  const [simOpen, setSimOpen] = useState(true);

  // Height of the sticky bottom bar so we can add matching bottom padding
  // to the scrollable content — prevents the bar from covering content.
  const SIM_HEADER_H = 44;   // collapsed bar height (px)
  const SIM_PANEL_H  = 320;  // approx expanded panel height (px)
  const bottomPad = simOpen ? SIM_PANEL_H + SIM_HEADER_H : SIM_HEADER_H;

  return (
    <div className="flex min-h-dvh flex-col bg-abyss-950 text-mist-100">

      {/* ── Sticky header ─────────────────────────────────────────── */}
      <div className="sticky top-0 z-50">
        <Header />
        <DemoIntelligenceBanner />
      </div>

      {/* ── KPI strip ─────────────────────────────────────────────── */}
      <KpiStrip />

      {/* ── Main command center grid ───────────────────────────────── */}
      {/* bottom padding keeps content clear of the fixed simulation bar */}
      <main
        className="
          grid gap-2.5 p-3
          grid-cols-1
          md:grid-cols-[1fr_340px]
          xl:grid-cols-[310px_1fr_310px]
        "
        style={{ paddingBottom: `${bottomPad + 12}px` }}
      >

        {/* ── Column 1: Task Management ─────────────────────────── */}
        <div className="flex flex-col gap-2.5 order-2 md:order-1 xl:order-1">
          <TaskBoard className="h-[250px] xl:h-[250px]" />
          <TaskPlanner className="h-[480px] xl:h-[500px]" />
        </div>

        {/* ── Column 2: Map & Zone Thermal Detail ─────────────────── */}
        <div className="flex flex-col gap-2.5 order-1 md:order-2 xl:order-2">
          <div className="
            rounded-xl border border-abyss-700/60 shadow-panel overflow-hidden
            h-[340px] md:h-[400px] xl:h-[450px]
          ">
            <HeatMap />
          </div>
          <div className="rounded-xl border border-abyss-700/60 bg-abyss-900/90 shadow-card overflow-hidden">
            <ZoneDetail />
          </div>
        </div>

        {/* ── Column 3: AI Intelligence & Alerts ──────────────────── */}
        <div className="flex flex-col gap-2.5 order-3 xl:order-3">
          <CopilotPanel className="h-[450px] xl:h-[480px]" />
          <AlertsFeed className="h-[260px]" />
        </div>
      </main>

      {/* ── Scenario Simulation Engine — Fixed Bottom Drawer ──────────
          Always visible at the bottom of the viewport regardless of scroll.
          Collapsed: shows only the 44px header strip (always accessible).
          Expanded:  slides up the panel content above the header strip.
          z-[60] keeps it above all panels but below browser chrome.     */}
      <div
        className="fixed bottom-0 left-0 right-0 z-[60]"
        style={{ filter: 'drop-shadow(0 -4px 24px rgba(0,0,0,0.7))' }}
      >
        {/* Expanded panel — slides up from header */}
        {simOpen && (
          <div
            id="sim-panel-fixed"
            className="border-t border-abyss-700/60 bg-[#070d1c] animate-slide-up overflow-auto"
            style={{ maxHeight: `${SIM_PANEL_H}px` }}
          >
            <SimulationPanel />
          </div>
        )}

        {/* Always-visible header strip */}
        <button
          type="button"
          onClick={() => setSimOpen((o) => !o)}
          className="
            flex w-full items-center justify-between px-4 py-3 text-left
            bg-[#0b1220] border-t border-abyss-700/60
            transition hover:bg-[#111d30] min-h-[44px]
          "
          aria-expanded={simOpen}
          aria-controls="sim-panel-fixed"
        >
          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-widest text-mist-400">
            <GitCompare className="h-4 w-4 text-accent" strokeWidth={2} />
            <span>Scenario Simulation Engine</span>
            <span className="rounded-full border border-accent/30 bg-accent/10 px-2 py-0.5 text-[9px] font-bold text-accent">
              What-if
            </span>
            {simOpen && (
              <span className="rounded-full bg-emerald-400/15 border border-emerald-400/30 px-2 py-0.5 text-[9px] font-bold text-emerald-300">
                OPEN
              </span>
            )}
          </div>
          {simOpen
            ? <ChevronDown className="h-4 w-4 text-mist-400" strokeWidth={2} />
            : <ChevronUp   className="h-4 w-4 text-mist-400" strokeWidth={2} />
          }
        </button>
      </div>
    </div>
  );
}

// ── Root export ───────────────────────────────────────────────────────────

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}

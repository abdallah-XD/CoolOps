/**
 * CoolOps — Credit Budget Guard
 * ------------------------------------------------------------------
 * HARD CEILING on FortyGuard submissions per browser profile.
 *
 * Why: on Aug 24 the Hackathon plan's 2M cycle credits were driven to
 * 91% in a single debugging day (repeated heatmap jobs ≈ 50K each +
 * env_params churn after every dev-server restart wiped in-memory
 * caches). Failed/abandoned jobs that COMPLETE server-side still bill.
 *
 * Mechanics:
 *   • Counters persist in localStorage (survive reloads/restarts).
 *   • Every outbound heatmap/env_params submission decrements its pool.
 *   • At zero, submissions stop → services fall back to demo mode.
 *   • DAILY AUTO-REFILL: counters reset automatically each calendar day
 *     (mirrors FortyGuard's monthly credit-reset semantics at demo
 *     scale) — the app can never lock itself into silent demo mode.
 *   • Manual top-up after a FortyGuard grant: CreditGuard.refill()
 *     from the console, or clear the "coolops.credits.v1" key.
 */

const STORE_KEY = 'coolops.credits.v1';

/** Total heatmap jobs allowed per day (each job ≈ 50K server cycles).
 *  20 = full 3-city demo tour (18 jobs) + retries + same-zone refreshes.
 *  Hackathon plan is 2M credits; 20 × 50K = 1M (50% of budget, safe ceiling). */
export const HEATMAP_JOB_BUDGET = 20;
/** Total env_params/report calls allowed per day (cheap per call). */
export const ENV_CALL_BUDGET = 140;

interface CreditState {
  heatmapUsed: number;
  envUsed: number;
  /** Local calendar day (yyyy-mm-dd) the counters belong to. */
  day: string;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Read counters; rolls over to a fresh day automatically. */
function read(): CreditState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const s = JSON.parse(raw) as Partial<CreditState>;
      if (s.day === today()) {
        return { heatmapUsed: s.heatmapUsed ?? 0, envUsed: s.envUsed ?? 0, day: s.day };
      }
      // New day → fresh budgets (auto-refill).
    }
  } catch { /* fresh/corrupt profile */ }
  return { heatmapUsed: 0, envUsed: 0, day: today() };
}

function write(s: CreditState): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(s));
  } catch { /* storage unavailable — fail open to demo anyway */ }
}

export const CreditGuard = {
  heatmapRemaining(): number {
    return Math.max(0, HEATMAP_JOB_BUDGET - read().heatmapUsed);
  },
  envRemaining(): number {
    return Math.max(0, ENV_CALL_BUDGET - read().envUsed);
  },
  /** True when a heatmap submission may proceed. */
  allowHeatmap(): boolean {
    return CreditGuard.heatmapRemaining() > 0;
  },
  /** True when an env_params submission may proceed. */
  allowEnv(): boolean {
    return CreditGuard.envRemaining() > 0;
  },
  recordHeatmap(): void {
    const s = read();
    s.heatmapUsed += 1;
    write(s);
    console.warn(
      `[CoolOps] Heatmap job #${s.heatmapUsed}/${HEATMAP_JOB_BUDGET} submitted today.` +
      (CreditGuard.heatmapRemaining() === 0 ? ' BUDGET EMPTY — demo mode until tomorrow (or CreditGuard.refill()).' : ''),
    );
  },
  recordEnv(): void {
    const s = read();
    s.envUsed += 1;
    write(s);
    if (CreditGuard.envRemaining() === 0) {
      console.warn('[CoolOps] Env-call budget empty for today — demo mode until tomorrow (or CreditGuard.refill()).');
    }
  },
  /** Human-readable status for fallback messaging in the UI. */
  statusSummary(): string {
    return `today: ${read().envUsed}/${ENV_CALL_BUDGET} env · ${read().heatmapUsed}/${HEATMAP_JOB_BUDGET} heatmap`;
  },
  /** After FortyGuard grants more credits, restore full budgets. */
  refill(): void {
    localStorage.removeItem(STORE_KEY);
    console.info('[CoolOps] Credit budgets refilled:', { HEATMAP_JOB_BUDGET, ENV_CALL_BUDGET });
  },
};

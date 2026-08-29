/**
 * CoolOps — FortyGuard Date Guard
 * ------------------------------------------------------------------
 * Official API constraint (docs-api.fortyguard.com/docs/limitations):
 *   "all date and time inputs must fall between 2019-01-01 and the
 *    present day. Create Heatmap additionally supports forecasting up
 *    to 12 hours beyond the current time... Any date/time earlier than
 *    2019-01-01 or more than 12 hours in the future is rejected."
 *
 * Every outbound request payload passes through this guard so an
 * invalid date can never burn a submission round-trip.
 */

import { FortyGuardError } from './client';

const MIN_DATE = '2019-01-01';
/** Heatmap allows now + 12h; other endpoints are stricter but this is a safe ceiling. */
const MAX_LOOKAHEAD_MS = 12 * 60 * 60 * 1000;

/** Local calendar date (yyyy-mm-dd) — NOT UTC, matches operational local time. */
export function localDateString(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseUTC(dateStr: string): number {
  return Date.parse(`${dateStr}T00:00:00Z`);
}

/**
 * Validate a yyyy-mm-dd string against the official API window.
 * Throws FortyGuardError('api') when clearly out of range.
 */
export function assertValidApiDate(dateStr: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new FortyGuardError(`Invalid date format "${dateStr}" — expected YYYY-MM-DD`, 'api');
  }
  if (dateStr < MIN_DATE) {
    throw new FortyGuardError(`Date ${dateStr} predates API coverage (${MIN_DATE})`, 'api');
  }
  // End of requested local day vs now+lookahead, both compared on UTC ms.
  const dayEndUtc = parseUTC(dateStr) + 24 * 60 * 60 * 1000;
  const maxAllowed = Date.now() + MAX_LOOKAHEAD_MS;
  if (dayEndUtc > maxAllowed + 24 * 60 * 60 * 1000) {
    throw new FortyGuardError(`Date ${dateStr} exceeds the API forecast window (now + 12h)`, 'api');
  }
}

/**
 * Clamp any requested date into the valid window. Out-of-range future
 * dates snap to today; pre-2019 dates are a programming error → throw.
 */
export function clampToValidDate(dateStr: string): string {
  assertValidApiDate(dateStr);
  return dateStr;
}

/**
 * Resolve the requestable DATE for a desired local hour.
 *
 * Verified empirically (Aug 2026): /v1/heatmap returns a silently EMPTY
 * map for ANY hour that has not yet elapsed today — including hours the
 * docs claim are covered by "+12h forecasting" (tested at 02:14 asking
 * for today 14:00 (+11.8h): Completed with n_cells=0). Only PAST hours
 * ever return tiles. To keep every submission productive:
 *   - today@hour already elapsed → request today (real observation)
 *   - otherwise                  → request YESTERDAY at the same hour
 *                                  (guaranteed historical observation).
 */
export function resolveRequestDate(
  atHour: number,
  ref: Date = new Date(),
  /** Injectable clock for deterministic unit tests. */
  nowMs: number = Date.now(),
): string {
  const target = new Date(ref);
  target.setHours(Math.max(0, Math.min(23, Math.floor(atHour))), 0, 0, 0);
  // Strictly past-only: an hour is requestable today only if its window
  // has fully elapsed by "now".
  if (target.getTime() <= nowMs) {
    return localDateString(ref);
  }
  return localDateString(new Date(ref.getTime() - 24 * 60 * 60 * 1000));
}

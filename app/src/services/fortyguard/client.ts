/**
 * CoolOps — FortyGuard API Client
 * ------------------------------------------------------------------
 * SECURITY MODEL:
 *   The API key is NEVER in this file or any browser-side code.
 *   In dev:  vite.config.ts injects `api-key` header in the Vite proxy
 *            (Node.js server, reads FORTYGUARD_API_KEY from process.env).
 *   In prod: A backend/serverless proxy reads FORTYGUARD_API_KEY from the
 *            server environment and forwards authenticated requests.
 *
 * This client only sends requests to `/fortyguard/*` (dev proxy) or
 * `/api/fortyguard/*` (production backend). Auth is added upstream.
 *
 * OFFICIAL SPECIFICATION (docs-api.fortyguard.com):
 *   Base URL:   https://api.fortyguard.com
 *   Auth:       header "api-key: KEY" — added by proxy, not browser
 *   Pattern:    POST → get activity_id → GET /v1/status/{id} → bounded poll
 *   Status:     "Processing" | "Completed" | "Failed"
 *               (quickstart also accepts "succeeded"/"error" aliases)
 *   Response:   { error: false, status_code: 200, message, data: { activity_id } }
 *   Notes:      - 404 can occur immediately after submission → retry.
 *               - Failed tasks do NOT consume credits (official limitation).
 */

const PROXY_BASE = '/fortyguard';

export const FG_ENDPOINTS = {
  heatmap:          '/v1/heatmap',
  envParams:        '/v1/env_params',
  heatIntelligence: '/v1/heat_intelligence',
  satellite:        '/v1/satellite',
  streetview:       '/v1/streetview',
  status:           '/v1/status',
  credits:          '/v1/system/fetch-api-key-usage',
} as const;

/** Keep old names as aliases so existing code doesn't break. */
export const FORTYGUARD_ENDPOINTS = {
  heatIntelligence:       FG_ENDPOINTS.heatIntelligence,
  environmentalParams:    FG_ENDPOINTS.envParams,
  heatmap:                FG_ENDPOINTS.heatmap,
  satelliteSegmentation:  FG_ENDPOINTS.satellite,
  streetViewSegmentation: FG_ENDPOINTS.streetview,
  status:                 FG_ENDPOINTS.status,
  credits:                FG_ENDPOINTS.credits,
} as const;

export type TaskState = 'processing' | 'completed' | 'failed' | string;

export interface FortyGuardTask {
  taskId: string;
  status: TaskState;
  result?: unknown;
}

export class FortyGuardError extends Error {
  constructor(
    message: string,
    public readonly kind: 'auth' | 'network' | 'timeout' | 'api' = 'api',
  ) {
    super(message);
    this.name = 'FortyGuardError';
  }
}

/**
 * Check if the Vite proxy has an API key configured (server-side).
 * __VITE_HAS_API_KEY__ is a compile-time boolean set by vite.config.ts.
 * This is NOT the key — just a flag.
 */
export function hasApiKey(): boolean {
  try {
    return typeof __VITE_HAS_API_KEY__ !== 'undefined' && Boolean(__VITE_HAS_API_KEY__);
  } catch {
    return false;
  }
}


// ── HTTP Request ──────────────────────────────────────────────────────────

async function request<T>(
  path: string,
  init: RequestInit,
  timeoutMs = 90000,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${PROXY_BASE}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        // NO API KEY HERE — the Vite proxy / backend proxy adds it server-side.
        ...(init.headers ?? {}),
      },
    });

    if (res.status === 401 || res.status === 403) {
      throw new FortyGuardError(
        'FortyGuard rejected the request — check that FORTYGUARD_API_KEY is set server-side.',
        'auth',
      );
    }
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new FortyGuardError(
        `FortyGuard API ${res.status}: ${body.slice(0, 200)}`,
        res.status >= 500 ? 'network' : 'api',
      );
    }
    return (await res.json()) as T;
  } catch (err) {
    if (err instanceof FortyGuardError) throw err;
    if ((err as Error).name === 'AbortError') {
      throw new FortyGuardError(`FortyGuard timed out (${path})`, 'timeout');
    }
    throw new FortyGuardError(
      `FortyGuard unreachable (${path}): ${(err as Error).message}`,
      'network',
    );
  } finally {
    clearTimeout(timer);
  }
}

// ── Job submission + polling ──────────────────────────────────────────────

export async function submitJob(
  endpoint: string,
  body: Record<string, unknown>,
): Promise<string> {
  const json = await request<Record<string, any>>(endpoint, {
    method: 'POST',
    body: JSON.stringify(body),
  });

  const activityId =
    json?.data?.activity_id ??
    json?.data?.activityId ??
    json?.activity_id ??
    json?.taskId ??
    json?.data?.taskId;

  if (!activityId) {
    throw new FortyGuardError(
      `No activity_id in response for ${endpoint}: ${JSON.stringify(json).slice(0, 200)}`,
      'api',
    );
  }
  return String(activityId);
}

export const submitTask = submitJob;

export async function checkTask(activityId: string): Promise<FortyGuardTask> {
  const json = await request<Record<string, any>>(
    `${FG_ENDPOINTS.status}/${encodeURIComponent(activityId)}`,
    { method: 'GET' },
  );
  const payload = json?.data ?? json;
  const rawStatus = String(payload?.status ?? 'processing').toLowerCase();

  // Official quickstart: success aliases ("completed","succeeded"),
  // failure aliases ("failed","error"); anything else = still processing.
  const status: TaskState =
    rawStatus === 'succeeded' ? 'completed'
    : rawStatus === 'error' ? 'failed'
    : rawStatus;

  return {
    taskId: activityId,
    status,
    result: payload?.result ?? undefined,
  };
}

export async function waitForTask(
  activityId: string,
  { intervalMs = 2000, timeoutMs = 90000 } = {},
): Promise<unknown> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    try {
      const task = await checkTask(activityId);
      if (task.status === 'completed') return task.result;
      if (task.status === 'failed') {
        throw new FortyGuardError(`FortyGuard task ${activityId} failed`, 'api');
      }
    } catch (err) {
      if (err instanceof FortyGuardError && err.kind === 'auth') {
        throw err;
      }
      // Retryable per official docs: transient network errors AND early
      // "404 Activity not found" right after submission.
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new FortyGuardError(
    `FortyGuard task ${activityId} timed out after ${timeoutMs}ms${lastError ? ` (${(lastError as Error).message})` : ''}`,
    'timeout',
  );
}


export async function runAnalysis(
  endpoint: string,
  body: Record<string, unknown>,
  options?: { intervalMs?: number; timeoutMs?: number },
): Promise<unknown> {
  const activityId = await submitJob(endpoint, body);
  return waitForTask(activityId, options);
}

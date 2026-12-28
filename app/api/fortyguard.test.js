import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from './fortyguard.js';

const call = async (method, path, body) => {
  const res = { status(code) { this.code = code; return this; }, json(data) { this.data = data; return this; } };
  await handler({ method, query: { path }, body }, res);
  return res;
};

describe('FortyGuard proxy', () => {
  beforeEach(() => {
    vi.stubEnv('FORTYGUARD_API_KEY', 'test-key');
    vi.stubGlobal('fetch', vi.fn(async () => ({ status: 200, json: async () => ({ ok: true }) })));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('forwards the calls the app makes, with the key added on the server', async () => {
    const res = await call('POST', ['v1', 'heatmap'], { granularity: 60 });
    expect(res.code).toBe(200);
    const [url, options] = fetch.mock.calls[0];
    expect(url).toBe('https://api.fortyguard.com/v1/heatmap');
    expect(options.headers['api-key']).toBe('test-key');
    expect(options.body).toBe('{"granularity":60}');
    expect((await call('GET', 'v1/status/8a1f0e95-5339')).code).toBe(200);
  });

  it.each([
    ['GET', 'v1/heatmap'],
    ['DELETE', 'v1/status/1'],
    ['POST', 'v1/account'],
    ['GET', 'v1/status/../account'],
    ['GET', ''],
  ])('refuses %s %s without calling FortyGuard', async (method, path) => {
    expect((await call(method, path)).code).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers clearly when no key is set', async () => {
    vi.stubEnv('FORTYGUARD_API_KEY', '');
    expect((await call('POST', 'v1/heatmap')).code).toBe(503);
  });
});

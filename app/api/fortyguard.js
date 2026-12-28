// The only FortyGuard calls the app makes. Anything else is refused, so the key kept on
// the server can't be used for other endpoints.
const ALLOWED = [
  { method: 'POST', path: /^v1\/(heatmap|env_params|heat_intelligence)$/ },
  { method: 'GET', path: /^v1\/status\/[\w-]+$/ },
];

export default async function handler(req, res) {
  const apiKey = process.env.FORTYGUARD_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: true, message: 'FORTYGUARD_API_KEY not configured on server.' });
  }

  // Vercel rewrite: /fortyguard/:path* → /api/fortyguard?path=:path*
  const path = Array.isArray(req.query.path) ? req.query.path.join('/') : req.query.path ?? '';
  if (!ALLOWED.some((rule) => rule.method === req.method && rule.path.test(path))) {
    return res.status(404).json({ error: true, message: 'Unknown endpoint.' });
  }

  try {
    const fetchOptions = {
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
    };

    if (req.method === 'POST' && req.body) {
      fetchOptions.body =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    }

    const upstreamRes = await fetch(`https://api.fortyguard.com/${path}`, fetchOptions);
    const data = await upstreamRes.json();
    return res.status(upstreamRes.status).json(data);
  } catch {
    return res.status(502).json({ error: true, message: 'FortyGuard could not be reached.' });
  }
}

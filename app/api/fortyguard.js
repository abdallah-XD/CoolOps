export default async function handler(req, res) {
  const apiKey = process.env.FORTYGUARD_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: true, message: 'FORTYGUARD_API_KEY not configured on server.' });
  }

  // Vercel rewrite: /fortyguard/:path* → /api/fortyguard?path=:path*
  const pathParam = Array.isArray(req.query.path)
    ? req.query.path.join('/')
    : req.query.path ?? '';
  const targetUrl = `https://api.fortyguard.com/${pathParam}`;

  try {
    const fetchOptions = {
      method: req.method,
      headers: {
        'Content-Type': 'application/json',
        'api-key': apiKey,
      },
    };

    if (req.method !== 'GET' && req.method !== 'HEAD' && req.body) {
      fetchOptions.body =
        typeof req.body === 'string' ? req.body : JSON.stringify(req.body);
    }

    const upstreamRes = await fetch(targetUrl, fetchOptions);
    const data = await upstreamRes.json();
    return res.status(upstreamRes.status).json(data);
  } catch (error) {
    return res
      .status(500)
      .json({ error: true, message: (error && error.message) || 'Proxy error' });
  }
}

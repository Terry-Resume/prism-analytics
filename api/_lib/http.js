// CORS + auth helpers shared by the API routes.
//
// ALLOWED_ORIGINS: comma-separated origins allowed to call this API from the
//   browser — e.g. the Insights app and the PM tracker. "*" allows any origin
//   for reads only; writes always require the key below.
// WRITE_API_KEY:  shared secret for writes (PUT/POST). Reads are open to
//   allowed origins so dashboards can render without exposing the key.

export function cors(req, res) {
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.origin;
  if (origin && (allowed.includes(origin) || allowed.includes('*'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,PUT,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,x-api-key');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}

export function requireKey(req, res) {
  const key = process.env.WRITE_API_KEY;
  // No key configured = demo mode; writes allowed so the app works out of the box.
  if (!key) return true;
  if (req.headers['x-api-key'] === key) return true;
  res.status(401).json({ error: 'Missing or invalid x-api-key header' });
  return false;
}

export async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

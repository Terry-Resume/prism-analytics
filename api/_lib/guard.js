// Light abuse protection for endpoints the browser calls without a secret.
//  • sameOrigin: only accept requests from this app's own pages (or
//    ALLOWED_ORIGINS). Browsers always send Origin on POST, so this stops
//    other sites from driving the endpoint; it isn't a substitute for auth.
//  • rateLimit: per-IP fixed window, kept in function memory (best effort —
//    each warm instance counts separately).

const hits = globalThis.__pmHits || (globalThis.__pmHits = new Map());

export function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return true; // server-to-server / curl — covered by rate limit
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  try {
    return new URL(origin).host === host || allowed.includes(origin);
  } catch {
    return false;
  }
}

export function rateLimit(req, key, limit, windowMs = 60_000) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
  const k = `${key}:${ip}`;
  const now = Date.now();
  const h = hits.get(k);
  if (!h || now - h.start > windowMs) {
    hits.set(k, { start: now, n: 1 });
    return true;
  }
  h.n += 1;
  return h.n <= limit;
}

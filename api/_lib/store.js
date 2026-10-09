// Key-value storage for Vercel functions.
//
// Uses Upstash Redis (Vercel Marketplace → "Upstash for Redis") over its REST
// API when UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set — no SDK
// needed. Vercel's KV integration exposes the same values as KV_REST_API_URL /
// KV_REST_API_TOKEN, which are accepted too.
//
// Without credentials it falls back to process memory so the tool runs end to
// end in demo mode. Memory does not survive cold starts, which is why the
// response always says which backend served it.

const URL_ = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const PREFIX = process.env.STORE_PREFIX || 'prism';

const memory = globalThis.__pmMemory || (globalThis.__pmMemory = new Map());

export const backend = URL_ && TOKEN ? 'redis' : 'memory';

async function redis(command) {
  const res = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
  });
  if (!res.ok) throw new Error(`Redis ${command[0]} failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (json.error) throw new Error(json.error);
  return json.result;
}

export async function getJSON(key) {
  const k = `${PREFIX}:${key}`;
  if (backend === 'memory') return memory.has(k) ? structuredClone(memory.get(k)) : null;
  const raw = await redis(['GET', k]);
  return raw ? JSON.parse(raw) : null;
}

export async function setJSON(key, value) {
  const k = `${PREFIX}:${key}`;
  if (backend === 'memory') {
    memory.set(k, structuredClone(value));
    return true;
  }
  await redis(['SET', k, JSON.stringify(value)]);
  return true;
}

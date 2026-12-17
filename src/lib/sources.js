// Getting data in: other studio apps, files, any JSON endpoint, a built-in sample.
import Papa from 'papaparse';

export const MAX_ROWS = 200000;

function cleanHeaders(rows) {
  // Blank / duplicate headers break field selection — make them unique.
  if (!rows.length) return rows;
  const seen = new Map();
  const map = Object.keys(rows[0]).map((h, i) => {
    let name = String(h ?? '').trim() || `Column ${i + 1}`;
    const n = seen.get(name) || 0;
    seen.set(name, n + 1);
    if (n) name = `${name} (${n + 1})`;
    return [h, name];
  });
  if (map.every(([a, b]) => a === b)) return rows;
  return rows.map((r) => Object.fromEntries(map.map(([a, b]) => [b, r[a]])));
}

function capRows(rows) {
  return rows.length > MAX_ROWS ? { rows: rows.slice(0, MAX_ROWS), truncated: rows.length } : { rows, truncated: 0 };
}

export function getPath(obj, path) {
  if (!path) return obj;
  return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
}

// Find the first array of objects in a JSON payload (rows, data, items, …).
export function findRows(json, path) {
  const at = getPath(json, path);
  if (Array.isArray(at)) return at;
  if (path) throw new Error(`No array at "${path}"`);
  for (const k of ['rows', 'data', 'items', 'results', 'records', 'values']) if (Array.isArray(json?.[k])) return json[k];
  if (json && typeof json === 'object') {
    const arr = Object.values(json).find((v) => Array.isArray(v) && v.length && typeof v[0] === 'object');
    if (arr) return arr;
  }
  throw new Error('Could not find a list of records in this JSON');
}

// Nested objects become dotted columns: { stats: { views: 3 } } → "stats.views"
export function flatten(row, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(row || {})) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Date)) flatten(v, key, out);
    else out[key] = Array.isArray(v) ? v.join(', ') : v;
  }
  return out;
}

export async function readFile(file) {
  const name = file.name.replace(/\.[^.]+$/, '');
  const ext = file.name.split('.').pop().toLowerCase();
  if (['csv', 'tsv', 'txt'].includes(ext)) {
    const text = await file.text();
    const res = Papa.parse(text, { header: true, skipEmptyLines: 'greedy', dynamicTyping: false, delimiter: ext === 'tsv' ? '\t' : '' });
    if (!res.data.length) throw new Error(res.errors[0]?.message || 'No rows found');
    return { name, ...capRows(cleanHeaders(res.data)) };
  }
  if (ext === 'json') {
    const json = JSON.parse(await file.text());
    return { name, ...capRows(cleanHeaders(findRows(json).map((r) => flatten(r)))) };
  }
  if (['xlsx', 'xlsm'].includes(ext)) {
    // First sheet only; dates come back as Date objects.
    const { readSheet } = await import('read-excel-file/browser');
    const grid = await readSheet(file);
    if (grid.length < 2) throw new Error('The first sheet has no data rows');
    const [head, ...body] = grid;
    const rows = body
      .filter((r) => r.some((c) => c !== null && c !== ''))
      .map((r) => Object.fromEntries(head.map((h, i) => [h ?? `Column ${i + 1}`, r[i] instanceof Date ? r[i].toISOString().slice(0, 10) : r[i]])));
    return { name, ...capRows(cleanHeaders(rows)) };
  }
  if (ext === 'xls') throw new Error('Old .xls files aren’t supported — save as .xlsx or .csv');
  throw new Error(`Unsupported file type .${ext}`);
}

export function parsePasted(text) {
  const delimiter = text.includes('\t') ? '\t' : '';
  const res = Papa.parse(text.trim(), { header: true, skipEmptyLines: 'greedy', delimiter });
  if (!res.data.length) throw new Error('Paste a table with a header row');
  return capRows(cleanHeaders(res.data));
}

// ── Remote sources ───────────────────────────────────────────────────────────
export async function fetchUrlSource({ url, path, headers }) {
  const res = await fetch(url, { headers: headers || {} });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText || ''}`.trim());
  const type = res.headers.get('content-type') || '';
  if (type.includes('text/csv') || url.endsWith('.csv')) {
    const parsed = Papa.parse(await res.text(), { header: true, skipEmptyLines: 'greedy' });
    return capRows(cleanHeaders(parsed.data));
  }
  const json = await res.json();
  return capRows(cleanHeaders(findRows(json, path).map((r) => flatten(r))));
}

// ── Built-in samples ────────────────────────────────────────────────────────
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function sampleSocial() {
  const r = rng(11);
  const platforms = [
    ['TikTok', 2.2],
    ['YouTube', 1.0],
    ['Instagram', 0.9],
    ['X', 0.45],
    ['LinkedIn', 0.25],
  ];
  const types = ['Gameplay clip', 'Trailer', 'Player story', 'Meme', 'Behind the scenes', 'Announcement'];
  const rows = [];
  const start = Date.now() - 190 * 86400000;
  for (let d = 0; d < 190; d += 2) {
    const date = new Date(start + d * 86400000).toISOString().slice(0, 10);
    for (const [platform, reach] of platforms) {
      if (r() < 0.45) continue;
      const type = types[Math.floor(r() * types.length)];
      const boost = type === 'Trailer' ? 2.4 : type === 'Meme' ? 1.6 : 1;
      const views = Math.round(reach * boost * (800 + r() * 4200) * (1 + d / 260));
      const likes = Math.round(views * (0.03 + r() * 0.06));
      rows.push({
        date,
        platform,
        post_type: type,
        campaign: ['Ember Coast', 'Deepwell', 'Closing Shift', 'Community'][Math.floor(Math.pow(r(), 1.6) * 4)],
        views,
        likes,
        comments: Math.round(likes * (0.05 + r() * 0.1)),
        shares: Math.round(likes * (0.04 + r() * 0.12)),
        follows: Math.round(views * (0.002 + r() * 0.004)),
        engagement_rate: Math.round(((likes * 1.4) / views) * 1000) / 10,
      });
    }
  }
  return rows;
}

/** Live data from the other studio apps. Each one is read again whenever Analytics opens. */
const live = (id, name, desc, url, path) => ({ id: `studio:${id}`, name, desc, source: { type: 'url', url, path, preset: `studio:${id}` } });
const finance = (id) => `/api/finance?view=dataset&name=${id}`;
export const STUDIO_SOURCES = [
  live('tickets', 'Tickets', 'Every ticket in Projects, with points, status and owner', '/api/tickets-flat', 'rows'),
  live('transactions', 'Transactions', 'Every expense and income line in Finance', finance('transactions'), 'rows'),
  live('monthly', 'Monthly burn', 'Spend, income, net burn and budget per month', finance('monthly'), 'rows'),
  live('budget-vs-actual', 'Budget vs actual', 'Plan and spend by month, game and category', finance('budget-vs-actual'), 'rows'),
  live('actions', 'Action items', 'The list in Assistant', '/api/actions'),
  live('people', 'People', 'The team roster in People', '/api/team', 'members'),
];
export const SAMPLES = [{ id: 'sample:social', name: 'Social posts (sample)', desc: 'Six months of post performance across five platforms', build: sampleSocial }];

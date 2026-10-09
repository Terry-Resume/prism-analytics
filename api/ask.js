// /api/ask — turn a plain-English question into a chart spec with Claude.
//
// The browser sends only the schema (field names, types, a few example
// values) and the question — never the dataset itself. Claude returns a
// spec the chart engine understands; we validate every field name against
// the schema before sending it back, so a bad answer can't break the UI.
//
// Env: ANTHROPIC_API_KEY (required), ANTHROPIC_MODEL (optional)

import { cors, readBody } from './_lib/http.js';
import { rateLimit, sameOrigin } from './_lib/guard.js';

const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const AGGS = ['sum', 'avg', 'count', 'countd', 'min', 'max', 'median'];
const TYPES = ['auto', 'bar', 'hbar', 'stacked', 'line', 'area', 'pie', 'scatter', 'kpi', 'table'];
const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
const OPS = ['in', 'notin', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'between', 'contains', 'last'];

const SYSTEM = `You turn questions about a table into a chart specification for a BI tool.
Reply with ONE JSON object and nothing else:
{
  "title": "short chart title",
  "explanation": "one sentence on what the chart shows and any assumption you made",
  "spec": {
    "type": one of ${JSON.stringify(TYPES)} ("auto" lets the tool choose),
    "x": field name for the x-axis / grouping, or null,
    "grain": one of ${JSON.stringify(GRAINS)} when x is a date field, else null,
    "color": field name to split into series (max ~8 values), or null,
    "measures": [{ "field": numeric field name or null for row count, "agg": one of ${JSON.stringify(AGGS)} }],
    "filters": [{ "field": name, "op": one of ${JSON.stringify(OPS)}, "value": ... }],
    "sort": "value-desc" | "value-asc" | "x" | null,
    "limit": integer for top-N or null
  }
}
Rules:
- Use only field names that exist in the schema, spelled exactly.
- "in"/"notin" take an array of values; "between" takes [from, to] (dates as YYYY-MM-DD); "last" takes a number of days.
- Counting rows: { "field": null, "agg": "count" }.
- "Top N" questions: sort "value-desc" and limit N.
- Prefer one measure unless the question asks to compare measures.
- If the question can't be answered from these fields, return the closest useful chart and say so in "explanation".`;

function clean(spec, columns) {
  const names = new Set(columns.map((c) => c.name));
  const typeOf = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  const field = (f) => (f && names.has(f) ? f : null);
  const out = {
    type: TYPES.includes(spec?.type) ? spec.type : 'auto',
    x: field(spec?.x),
    grain: GRAINS.includes(spec?.grain) ? spec.grain : null,
    color: field(spec?.color),
    measures: (Array.isArray(spec?.measures) ? spec.measures : [])
      .map((m) => ({ field: field(m?.field), agg: AGGS.includes(m?.agg) ? m.agg : 'sum' }))
      .filter((m) => m.field === null ? m.agg === 'count' : typeOf[m.field] === 'number' || m.agg.startsWith('count'))
      .slice(0, 4),
    filters: (Array.isArray(spec?.filters) ? spec.filters : []).filter((f) => names.has(f?.field) && OPS.includes(f?.op)).slice(0, 6),
    sort: ['value-desc', 'value-asc', 'x'].includes(spec?.sort) ? spec.sort : null,
    limit: Number.isInteger(spec?.limit) && spec.limit > 0 && spec.limit <= 100 ? spec.limit : null,
  };
  if (!out.measures.length) out.measures = [{ field: null, agg: 'count' }];
  if (out.x && typeOf[out.x] !== 'date') out.grain = null;
  return out;
}

export default async function handler(req, res) {
  if (cors(req, res)) return;
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin requests are not allowed' });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(501).json({ error: 'Plain-English questions need ANTHROPIC_API_KEY set on the server. Build the chart with the shelves meanwhile.' });
  if (!rateLimit(req, 'ask', Number(process.env.ASK_PER_MINUTE) || 10)) return res.status(429).json({ error: 'Too many questions — wait a minute' });

  try {
    const { question, columns, dataset } = await readBody(req);
    if (!question || !Array.isArray(columns) || !columns.length) return res.status(400).json({ error: 'question and columns are required' });
    const schema = columns.slice(0, 120).map((c) => ({ name: String(c.name), type: c.type, distinct: c.distinct, examples: (c.examples || []).slice(0, 3) }));
    const today = new Date().toISOString().slice(0, 10);

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 800,
        system: SYSTEM,
        messages: [{ role: 'user', content: `Today is ${today}.\nDataset: ${dataset || 'untitled'}\nSchema:\n${JSON.stringify(schema)}\n\nQuestion: ${String(question).slice(0, 500)}` }],
      }),
    });
    const j = await r.json();
    if (!r.ok) return res.status(502).json({ error: j?.error?.message || `Claude API error ${r.status}` });
    const text = (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const match = text.match(/\{[\s\S]*\}/);
    if (!match) return res.status(502).json({ error: 'Claude did not return a chart' });
    const parsed = JSON.parse(match[0]);
    return res.status(200).json({ title: String(parsed.title || '').slice(0, 140), explanation: String(parsed.explanation || '').slice(0, 400), spec: clean(parsed.spec, schema) });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

export { clean as _cleanSpec };

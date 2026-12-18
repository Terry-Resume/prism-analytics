// Requests only Analytics makes, answered in the browser.
import { ApiError, read, routes, uid, write } from '../../studio/index.js';

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const singular = (s) => s.replace(/ies$/, 'y').replace(/s$/, '');
const AGG_WORDS = [[/\b(average|avg|mean)\b/, 'avg'], [/\b(highest|max|maximum)\b/, 'max'], [/\b(lowest|min|minimum)\b/, 'min'], [/\bmedian\b/, 'median']];

/**
 * Turns a question into a chart by matching it against field names and example
 * values. No model is involved: the published site has no server to hold a key.
 */
export function chartFromQuestion(question, columns) {
  const q = ` ${norm(question)} `;
  const words = new Set(q.trim().split(' ').map(singular));
  const mentioned = columns
    .map((c) => ({ c, at: norm(c.name).split(' ').map(singular).filter((w) => words.has(w)).length }))
    .filter((m) => m.at)
    .sort((a, b) => b.at - a.at)
    .map((m) => m.c);

  const measure = mentioned.find((c) => c.type === 'number');
  const counting = !measure || /\b(how many|count|number of)\b/.test(q);
  const agg = counting ? 'count' : AGG_WORDS.find(([re]) => re.test(q))?.[1] ?? 'sum';

  const overTime = /\b(over time|trend|by (day|week|month|quarter|year)|daily|weekly|monthly|per (day|week|month))\b/.test(q);
  const date = mentioned.find((c) => c.type === 'date') ?? columns.find((c) => c.type === 'date');
  const groups = mentioned.filter((c) => c.type !== 'number' && c.type !== 'date');
  const x = overTime && date ? date : groups[0] ?? (measure ? columns.find((c) => c.type === 'category') : date) ?? null;
  const color = overTime && date ? groups[0] : groups[1];
  const grain = x?.type === 'date' ? (/\bday|daily\b/.test(q) ? 'day' : /\bweek/.test(q) ? 'week' : /\bquarter/.test(q) ? 'quarter' : /\byear/.test(q) ? 'year' : 'month') : null;

  const filters = [];
  for (const c of columns) {
    const hit = (c.examples ?? []).find((v) => typeof v === 'string' && v.length > 2 && q.includes(` ${norm(v)} `));
    if (hit && c !== x && c !== color) filters.push({ field: c.name, op: 'in', value: [hit] });
  }
  const days = /\blast (\d+) days?\b/.exec(q);
  if (days && date) filters.push({ field: date.name, op: 'last', value: Number(days[1]) });

  const top = /\btop (\d+)\b/.exec(q);
  const what = counting ? 'Number of rows' : `${{ sum: 'Total', avg: 'Average', max: 'Highest', min: 'Lowest', median: 'Median' }[agg]} ${measure.name}`;
  return {
    title: `${what}${x ? ` by ${x.type === 'date' ? grain : x.name}` : ''}`,
    explanation: mentioned.length ? 'Built by matching your words to the field names. Adjust the shelves if it missed something.' : 'None of those words match a field here, so this counts rows. Try using a field name from the list.',
    spec: { type: 'auto', x: x?.name ?? null, grain, color: color?.name ?? null, measures: [counting ? { field: null, agg: 'count' } : { field: measure.name, agg }], filters, sort: x && x.type !== 'date' ? 'value-desc' : null, limit: top ? Number(top[1]) : null },
  };
}

routes({
  'POST /api/ask': ({ body }) => {
    if (!body.question || !body.columns?.length) throw new ApiError(400, 'Type a question first');
    return chartFromQuestion(body.question, body.columns);
  },
  'GET /api/reports': ({ query }) => read('chartReports')[query.id] ?? (() => { throw new ApiError(404, 'This report is not in this browser. Shared reports stay in the browser that made them.') })(),
  'POST /api/reports': ({ body }) => {
    const id = body.id || uid('r');
    write('chartReports', (all) => ({ ...all, [id]: { ...body, id } }), `Shared the report “${body.name}”`);
    return { id, editToken: 'browser', backend: 'browser' };
  },
});

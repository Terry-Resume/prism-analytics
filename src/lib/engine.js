// ─────────────────────────────────────────────────────────────────────────────
// Prism — data engine
// Type inference, filtering, date bucketing, aggregation, pivoting and the
// "Show me" chart picker. Pure functions; shared by the UI and the tests.
// ─────────────────────────────────────────────────────────────────────────────

export const AGGS = [
  { value: 'sum', label: 'Sum' },
  { value: 'avg', label: 'Average' },
  { value: 'count', label: 'Count' },
  { value: 'countd', label: 'Count distinct' },
  { value: 'min', label: 'Min' },
  { value: 'max', label: 'Max' },
  { value: 'median', label: 'Median' },
];
export const GRAINS = ['day', 'week', 'month', 'quarter', 'year'];
export const CHART_TYPES = [
  { value: 'auto', label: 'Auto' },
  { value: 'bar', label: 'Bar' },
  { value: 'hbar', label: 'Horizontal bar' },
  { value: 'stacked', label: 'Stacked bar' },
  { value: 'line', label: 'Line' },
  { value: 'area', label: 'Area' },
  { value: 'pie', label: 'Donut' },
  { value: 'scatter', label: 'Scatter' },
  { value: 'kpi', label: 'Big number' },
  { value: 'table', label: 'Table' },
];
export const MAX_SERIES = 8; // categorical palette size — the tail folds into "Other"

// ── Parsing ──────────────────────────────────────────────────────────────────
const NUM_RE = /^\s*[-+(]?\s*[$€£¥]?\s*-?[\d,]*\.?\d+\s*%?\s*\)?\s*$/;
export function parseNumber(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s || !NUM_RE.test(s)) return null;
  const neg = /^\(.*\)$/.test(s) || /^-|^\$-|\(\s*\$/.test(s);
  const n = Number(s.replace(/[^\d.]/g, ''));
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

const ISO_RE = /^\d{4}-\d{2}(-\d{2})?([T ][\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;
const US_RE = /^\d{1,2}\/\d{1,2}\/\d{2,4}$/;
const TEXT_DATE_RE = /^[A-Za-z]{3,9}\.? \d{1,2},? \d{4}$/;
export function parseDate(v) {
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : v;
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  if (ISO_RE.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    if (s.length <= 10) return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
    const dt = new Date(s);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (US_RE.test(s) || TEXT_DATE_RE.test(s)) {
    const dt = new Date(s);
    if (Number.isNaN(dt.getTime())) return null;
    return new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate()));
  }
  return null;
}

// ── Schema inference ─────────────────────────────────────────────────────────
// number   → a measure (summable)
// date     → a dimension with a time grain
// category → a dimension with a manageable number of values
// text     → free text (filterable, not chartable by default)
// Numeric-looking ID columns (id, zip, year) are kept as dimensions.
const ID_HINT = /(^|_|\b)(id|uuid|zip|postal|phone|sku|code|key)$/i;
const YEAR_HINT = /^(year|yr|fy|fiscal.?year)$/i;

export function inferSchema(rows, sample = 500) {
  if (!rows.length) return [];
  const names = Object.keys(rows[0]);
  const take = rows.slice(0, sample);
  return names.map((name) => {
    const vals = take.map((r) => r[name]).filter((v) => v !== null && v !== undefined && v !== '');
    const nonEmpty = vals.length || 1;
    const numeric = vals.filter((v) => parseNumber(v) !== null).length / nonEmpty;
    const dated = vals.filter((v) => parseDate(v) !== null).length / nonEmpty;
    const distinct = new Set(vals.map(String)).size;
    let type;
    if (vals.length === 0) type = 'text';
    else if (dated >= 0.9 && !vals.every((v) => typeof v === 'number')) type = 'date';
    else if (numeric >= 0.9) type = ID_HINT.test(name) || YEAR_HINT.test(name) ? 'category' : 'number';
    else if (distinct <= Math.max(60, nonEmpty * 0.5) || distinct <= 12) type = 'category';
    else type = 'text';
    const role = type === 'number' ? 'measure' : 'dimension';
    return { name, type, role, distinct };
  });
}

// Coerce raw rows to typed values once, so aggregation is cheap.
export function typeRows(rows, columns) {
  return rows.map((r) => {
    const o = {};
    for (const c of columns) {
      const v = r[c.name];
      if (c.type === 'number') o[c.name] = parseNumber(v);
      else if (c.type === 'date') o[c.name] = parseDate(v);
      else o[c.name] = v === null || v === undefined || v === '' ? null : String(v);
    }
    return o;
  });
}

// ── Dates ────────────────────────────────────────────────────────────────────
export function bucketDate(d, grain) {
  if (!d) return null;
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  const day = d.getUTCDate();
  const pad = (n) => String(n).padStart(2, '0');
  switch (grain) {
    case 'year':
      return `${y}`;
    case 'quarter':
      return `${y}-Q${Math.floor(m / 3) + 1}`;
    case 'month':
      return `${y}-${pad(m + 1)}`;
    case 'week': {
      // ISO week starts Monday — label by the Monday's date
      const t = Date.UTC(y, m, day);
      const dow = (new Date(t).getUTCDay() + 6) % 7;
      return new Date(t - dow * 86400000).toISOString().slice(0, 10);
    }
    default:
      return `${y}-${pad(m + 1)}-${pad(day)}`;
  }
}
export function formatBucket(key, grain) {
  if (key == null) return '(blank)';
  if (grain === 'month') {
    const [y, m] = key.split('-').map(Number);
    return `${new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })} ’${String(y).slice(2)}`;
  }
  if (grain === 'quarter') return key.replace('-', ' ');
  if (grain === 'day' || grain === 'week') {
    const d = new Date(`${key}T00:00:00Z`);
    return `${grain === 'week' ? 'Wk of ' : ''}${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })}`;
  }
  return key;
}
export function autoGrain(rows, field) {
  let min = Infinity;
  let max = -Infinity;
  for (const r of rows) {
    const d = r[field];
    if (!d) continue;
    const t = d.getTime();
    if (t < min) min = t;
    if (t > max) max = t;
  }
  const days = (max - min) / 86400000;
  if (!Number.isFinite(days)) return 'month';
  if (days <= 45) return 'day';
  if (days <= 200) return 'week';
  if (days <= 365 * 3) return 'month';
  if (days <= 365 * 8) return 'quarter';
  return 'year';
}

// ── Filters ──────────────────────────────────────────────────────────────────
// { field, op: 'in'|'notin'|'eq'|'neq'|'gt'|'gte'|'lt'|'lte'|'between'|'contains'|'last', value }
export function applyFilters(rows, filters = [], columns = []) {
  const active = filters.filter((f) => f && f.field && f.op);
  if (!active.length) return rows;
  const typeOf = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  const now = Date.now();
  return rows.filter((r) =>
    active.every((f) => {
      const v = r[f.field];
      const t = typeOf[f.field];
      const cmp = (x) => (t === 'date' ? parseDate(x)?.getTime() : t === 'number' ? parseNumber(x) : x);
      const val = t === 'date' ? v?.getTime() : v;
      switch (f.op) {
        case 'in':
          return !f.value?.length || f.value.includes(v ?? '(blank)');
        case 'notin':
          return !f.value?.includes(v ?? '(blank)');
        case 'eq':
          return String(v) === String(f.value);
        case 'neq':
          return String(v) !== String(f.value);
        case 'contains':
          return String(v ?? '').toLowerCase().includes(String(f.value ?? '').toLowerCase());
        case 'gt':
          return val != null && val > cmp(f.value);
        case 'gte':
          return val != null && val >= cmp(f.value);
        case 'lt':
          return val != null && val < cmp(f.value);
        case 'lte':
          return val != null && val <= cmp(f.value);
        case 'between': {
          const [a, b] = f.value || [];
          const lo = a === '' || a == null ? -Infinity : cmp(a);
          const hi = b === '' || b == null ? Infinity : t === 'date' ? cmp(b) + 86399999 : cmp(b);
          return val != null && val >= lo && val <= hi;
        }
        case 'last':
          // last N days, relative to now
          return val != null && val >= now - Number(f.value || 30) * 86400000;
        default:
          return true;
      }
    }),
  );
}

// ── Aggregation ──────────────────────────────────────────────────────────────
function aggregateValues(values, agg) {
  const nums = values.filter((v) => v !== null && v !== undefined && !Number.isNaN(v));
  switch (agg) {
    case 'count':
      return values.length;
    case 'countd':
      return new Set(values.filter((v) => v !== null && v !== undefined).map(String)).size;
    case 'avg':
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    case 'min':
      return nums.length ? Math.min(...nums) : null;
    case 'max':
      return nums.length ? Math.max(...nums) : null;
    case 'median': {
      if (!nums.length) return null;
      const s = [...nums].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
    }
    default:
      return nums.reduce((a, b) => a + b, 0);
  }
}

export const measureKey = (m) => (m.agg === 'count' && !m.field ? 'Count of rows' : `${AGGS.find((a) => a.value === m.agg)?.label || m.agg} of ${m.field}`);

/**
 * Run a chart spec against typed rows.
 * spec: { x, grain, color, measures: [{ field, agg }], filters, sort: 'x'|'value-desc'|'value-asc', limit }
 * Returns { rows, xKey, seriesKeys, columns, folded, totalRows, matchedRows }
 *   rows: wide format — one row per x value, one column per series
 */
export function runQuery(typedRows, columns, spec) {
  const filtered = applyFilters(typedRows, spec.filters, columns);
  const colType = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  const measures = (spec.measures?.length ? spec.measures : [{ field: null, agg: 'count' }]).map((m) => ({ ...m, key: measureKey(m) }));
  const xField = spec.x || null;
  const isDateX = xField && colType[xField] === 'date';
  const grain = isDateX ? spec.grain || autoGrain(filtered, xField) : null;
  const xOf = (r) => (xField ? (isDateX ? bucketDate(r[xField], grain) : r[xField] ?? '(blank)') : 'All');
  const colorField = spec.color && spec.color !== xField ? spec.color : null;
  const colorOf = (r) => (colorField ? (colType[colorField] === 'date' ? bucketDate(r[colorField], 'year') : r[colorField] ?? '(blank)') : null);

  // Fold colour values past MAX_SERIES into "Other", ranked by the first measure.
  let keepColors = null;
  let folded = 0;
  if (colorField) {
    const m0 = measures[0];
    const groups = new Map();
    for (const r of filtered) {
      const c = colorOf(r);
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(m0.field ? r[m0.field] : 1);
    }
    const ranked = [...groups.entries()].map(([k, v]) => [k, aggregateValues(v, m0.agg) ?? 0]).sort((a, b) => b[1] - a[1]);
    if (ranked.length > MAX_SERIES) {
      keepColors = new Set(ranked.slice(0, MAX_SERIES - 1).map(([k]) => k));
      folded = ranked.length - (MAX_SERIES - 1);
    }
  }
  const colorKeyOf = (r) => {
    const c = colorOf(r);
    return keepColors && !keepColors.has(c) ? 'Other' : String(c);
  };

  // group: x → series → values per measure
  const groups = new Map();
  for (const r of filtered) {
    const x = xOf(r);
    if (x === null) continue;
    if (!groups.has(x)) groups.set(x, new Map());
    const g = groups.get(x);
    const series = colorField ? colorKeyOf(r) : null;
    for (const m of measures) {
      const sk = colorField ? (measures.length > 1 ? `${series} · ${m.key}` : series) : m.key;
      if (!g.has(sk)) g.set(sk, { agg: m.agg, values: [] });
      g.get(sk).values.push(m.field ? r[m.field] : 1);
    }
  }

  const seriesSet = new Set();
  let out = [...groups.entries()].map(([x, g]) => {
    const row = { __x: x };
    for (const [sk, { agg, values }] of g) {
      const v = aggregateValues(values, agg);
      row[sk] = v == null ? null : Math.round(v * 1000) / 1000;
      seriesSet.add(sk);
    }
    return row;
  });

  // Stable series order: by total, desc, with "Other" last
  const seriesKeys = [...seriesSet].sort((a, b) => {
    if (a.startsWith('Other')) return 1;
    if (b.startsWith('Other')) return -1;
    const ta = out.reduce((s, r) => s + (r[a] || 0), 0);
    const tb = out.reduce((s, r) => s + (r[b] || 0), 0);
    return colorField ? tb - ta : measures.findIndex((m) => m.key === a) - measures.findIndex((m) => m.key === b);
  });

  const valueOf = (r) => seriesKeys.reduce((s, k) => s + (r[k] || 0), 0);
  const sort = spec.sort || (isDateX ? 'x' : 'value-desc');
  if (sort === 'x') out.sort((a, b) => (typeof a.__x === 'number' ? a.__x - b.__x : String(a.__x).localeCompare(String(b.__x), undefined, { numeric: true })));
  else if (sort === 'value-asc') out.sort((a, b) => valueOf(a) - valueOf(b));
  else out.sort((a, b) => valueOf(b) - valueOf(a));

  if (spec.limit && !isDateX && out.length > spec.limit) {
    const head = out.slice(0, spec.limit);
    const tail = out.slice(spec.limit);
    if (spec.otherRow !== false) {
      // Only sums can be honestly re-aggregated into "Other"
      const summable = measures.every((m) => m.agg === 'sum' || m.agg === 'count');
      if (summable) {
        const other = { __x: `Other (${tail.length})` };
        for (const k of seriesKeys) other[k] = tail.reduce((s, r) => s + (r[k] || 0), 0);
        head.push(other);
      }
    }
    out = head;
  }

  for (const r of out) r.__label = isDateX ? formatBucket(r.__x, grain) : String(r.__x);

  return {
    rows: out,
    seriesKeys,
    measures,
    grain,
    isDateX,
    folded,
    matchedRows: filtered.length,
    totalRows: typedRows.length,
  };
}

// Scatter: raw points, two measures (optionally coloured), capped for speed.
export function runScatter(typedRows, columns, spec, cap = 2000) {
  const filtered = applyFilters(typedRows, spec.filters, columns);
  const [mx, my] = spec.measures || [];
  if (!mx || !my) return { points: [], groups: [] };
  const pts = filtered
    .filter((r) => r[mx.field] != null && r[my.field] != null)
    .slice(0, cap)
    .map((r) => ({ x: r[mx.field], y: r[my.field], g: spec.color ? String(r[spec.color] ?? '(blank)') : 'All', label: spec.x ? String(r[spec.x] ?? '') : '' }));
  const counts = new Map();
  for (const p of pts) counts.set(p.g, (counts.get(p.g) || 0) + 1);
  // all-pairs palette limit: scatter colour groups cap at 3, rest → Other
  const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([g]) => g);
  const keep = new Set(ranked.slice(0, ranked.length > 3 ? 2 : 3));
  for (const p of pts) if (!keep.has(p.g)) p.g = 'Other';
  const groups = [...new Set(pts.map((p) => p.g))].sort((a, b) => (a === 'Other' ? 1 : b === 'Other' ? -1 : ranked.indexOf(a) - ranked.indexOf(b)));
  return { points: pts, groups, matchedRows: filtered.length, totalRows: typedRows.length, capped: filtered.length > cap };
}

// ── "Show me": pick a sensible chart for the shelves ─────────────────────────
export function pickChart(spec, columns) {
  if (spec.type && spec.type !== 'auto') return spec.type;
  const t = Object.fromEntries(columns.map((c) => [c.name, c.type]));
  const nMeasures = spec.measures?.length || 0;
  if (!spec.x && !spec.color) return nMeasures === 2 ? 'scatter' : 'kpi';
  if (spec.x && t[spec.x] === 'date') return spec.color ? 'line' : nMeasures > 1 ? 'line' : 'area';
  if (spec.color && spec.x) return 'stacked';
  const distinct = columns.find((c) => c.name === spec.x)?.distinct || 0;
  // Horizontal bars keep category labels readable; columns only for ≤3 groups.
  return distinct > 3 ? 'hbar' : 'bar';
}

// ── Suggested charts for a fresh dataset ────────────────────────────────────
const MEASURE_HINT = /(revenue|sales|amount|spend|expense|cost|views|actual|income|units|count|total|value|budget|burn)/i;
const PRIMARY_HINT = /(revenue|amount|spend|expense|views|sales|actual|cost)/i;
export function suggestCharts(columns, rowCount = Infinity) {
  // Lead with the measure people usually care about (revenue, spend, views…)
  const measures = columns
    .filter((c) => c.type === 'number')
    .map((c, i) => ({ c, score: (MEASURE_HINT.test(c.name) ? 10 : 0) + (PRIMARY_HINT.test(c.name) ? 5 : 0) - i * 0.01 }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.c);
  const dates = columns.filter((c) => c.type === 'date');
  // Prefer categories with 3–12 values (readable bars), then the rest
  const cats = columns
    // Skip near-unique columns (labels, ids): one bar per row says nothing
    .filter((c) => c.type === 'category' && c.distinct > 1 && c.distinct <= 40 && !(rowCount > 5 && c.distinct >= rowCount * 0.8))
    .sort((a, b) => {
      const sweet = (c) => (c.distinct >= 3 && c.distinct <= 12 ? 0 : 1);
      return sweet(a) - sweet(b) || a.distinct - b.distinct;
    });
  const out = [];
  const m0 = measures[0];
  if (m0) out.push({ title: `Total ${m0.name}`, spec: { type: 'kpi', measures: [{ field: m0.name, agg: 'sum' }] } });
  if (dates[0] && m0) out.push({ title: `${m0.name} over time`, spec: { type: 'auto', x: dates[0].name, measures: [{ field: m0.name, agg: 'sum' }] } });
  if (cats[0] && m0) out.push({ title: `${m0.name} by ${cats[0].name}`, spec: { type: 'auto', x: cats[0].name, measures: [{ field: m0.name, agg: 'sum' }], limit: 12 } });
  if (dates[0] && cats[0] && m0 && cats[0].distinct <= 8) out.push({ title: `${m0.name} by ${cats[0].name} over time`, spec: { type: 'line', x: dates[0].name, color: cats[0].name, measures: [{ field: m0.name, agg: 'sum' }] } });
  if (cats[1] && m0) out.push({ title: `${m0.name} by ${cats[1].name}`, spec: { type: 'auto', x: cats[1].name, measures: [{ field: m0.name, agg: 'sum' }], limit: 12 } });
  if (measures[1] && m0 && rowCount >= 20) out.push({ title: `${m0.name} vs ${measures[1].name}`, spec: { type: 'scatter', measures: [{ field: m0.name, agg: 'sum' }, { field: measures[1].name, agg: 'sum' }], color: cats[0]?.distinct <= 3 ? cats[0].name : undefined } });
  if (!m0 && cats[0]) out.push({ title: `Rows by ${cats[0].name}`, spec: { type: 'auto', x: cats[0].name, measures: [{ field: null, agg: 'count' }], limit: 12 } });
  if (!m0 && dates[0]) out.push({ title: 'Rows over time', spec: { type: 'auto', x: dates[0].name, measures: [{ field: null, agg: 'count' }] } });
  return out.slice(0, 6);
}

// ── Plain-language takeaways (no AI needed) ──────────────────────────────────
export function quickInsights(result, fmt = (n) => n.toLocaleString()) {
  const { rows, seriesKeys, isDateX } = result;
  if (!rows.length || !seriesKeys.length) return [];
  const out = [];
  const total = (r) => seriesKeys.reduce((s, k) => s + (r[k] || 0), 0);
  if (isDateX && rows.length >= 2) {
    const last = rows[rows.length - 1];
    const prev = rows[rows.length - 2];
    const a = total(prev);
    const b = total(last);
    if (a) out.push(`${last.__label} is ${b >= a ? 'up' : 'down'} ${Math.abs(((b - a) / a) * 100).toFixed(0)}% vs ${prev.__label} (${fmt(b)} vs ${fmt(a)}).`);
    const peak = rows.reduce((m, r) => (total(r) > total(m) ? r : m), rows[0]);
    out.push(`Peak: ${peak.__label} at ${fmt(total(peak))}.`);
  } else if (rows.length >= 2) {
    const sum = rows.reduce((s, r) => s + total(r), 0);
    const top = rows[0];
    if (sum) out.push(`${top.__label} leads with ${fmt(total(top))} (${((total(top) / sum) * 100).toFixed(0)}% of the total).`);
    const bottom = rows[rows.length - 1];
    if (!String(bottom.__label).startsWith('Other')) out.push(`Smallest: ${bottom.__label} at ${fmt(total(bottom))}.`);
  }
  if (seriesKeys.length > 1 && result.measures?.length === 1) {
    const totals = seriesKeys.map((k) => [k, rows.reduce((s, r) => s + (r[k] || 0), 0)]).sort((a, b) => b[1] - a[1]);
    out.push(`Largest series overall: ${totals[0][0]}.`);
  }
  return out;
}

// ── Formatting ───────────────────────────────────────────────────────────────
export function makeFormatter(fieldName = '', { compact = false } = {}) {
  const money = /(amount|revenue|cost|spend|price|budget|actual|income|expense|sales|usd|\$|variance|cash)/i.test(fieldName);
  const pct = /(rate|pct|percent|%)/i.test(fieldName) && !money;
  return (n) => {
    if (n === null || n === undefined || Number.isNaN(n)) return '—';
    if (pct) return `${Number(n).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
    if (money)
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: compact ? 'compact' : 'standard', maximumFractionDigits: compact ? 1 : Math.abs(n) < 100 ? 2 : 0 }).format(n);
    return new Intl.NumberFormat('en-US', { notation: compact ? 'compact' : 'standard', maximumFractionDigits: compact ? 1 : 2 }).format(n);
  };
}

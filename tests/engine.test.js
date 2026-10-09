import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyFilters, bucketDate, inferSchema, parseDate, parseNumber, pickChart, runQuery, runScatter, suggestCharts, typeRows, quickInsights } from '../src/lib/engine.js';

const raw = [
  { date: '2026-01-15', project: 'Mobile App', platform: 'Web', revenue: '$1,200.50', units: '40', id: '101' },
  { date: '2026-01-20', project: 'Data Platform', platform: 'Web', revenue: '300', units: '10', id: '102' },
  { date: '2026-02-03', project: 'Mobile App', platform: 'iOS', revenue: '450', units: '15', id: '103' },
  { date: '2026-02-28', project: 'Web Platform', platform: 'Web', revenue: '(50)', units: '', id: '104' },
  { date: '2026-03-01', project: 'Mobile App', platform: 'Web', revenue: '900', units: '30', id: '105' },
];

test('number and date parsing', () => {
  assert.equal(parseNumber('$1,200.50'), 1200.5);
  assert.equal(parseNumber('(50)'), -50);
  assert.equal(parseNumber('-$7'), -7);
  assert.equal(parseNumber('12%'), 12);
  assert.equal(parseNumber('abc'), null);
  assert.equal(parseNumber('2026-01-01'), null);
  assert.equal(parseDate('2026-02-28').toISOString().slice(0, 10), '2026-02-28');
  assert.equal(parseDate('3/1/2026').toISOString().slice(0, 10), '2026-03-01');
  assert.equal(parseDate('hello'), null);
});

test('schema inference', () => {
  const cols = inferSchema(raw);
  const t = Object.fromEntries(cols.map((c) => [c.name, c.type]));
  assert.deepEqual(t, { date: 'date', project: 'category', platform: 'category', revenue: 'number', units: 'number', id: 'category' });
});

const cols = inferSchema(raw);
const rows = typeRows(raw, cols);

test('sum by category, sorted by value', () => {
  const r = runQuery(rows, cols, { x: 'project', measures: [{ field: 'revenue', agg: 'sum' }] });
  assert.deepEqual(r.rows.map((x) => [x.__x, x['Sum of revenue']]), [['Mobile App', 2550.5], ['Data Platform', 300], ['Web Platform', -50]]);
});

test('date bucketing by month keeps chronological order', () => {
  const r = runQuery(rows, cols, { x: 'date', grain: 'month', measures: [{ field: 'revenue', agg: 'sum' }] });
  assert.deepEqual(r.rows.map((x) => x.__x), ['2026-01', '2026-02', '2026-03']);
  assert.equal(r.rows[1]['Sum of revenue'], 400);
  assert.equal(r.rows[0].__label, 'Jan ’26');
});

test('colour split pivots to wide rows', () => {
  const r = runQuery(rows, cols, { x: 'date', grain: 'month', color: 'platform', measures: [{ field: 'units', agg: 'sum' }] });
  assert.deepEqual(r.seriesKeys, ['Web', 'iOS']);
  assert.equal(r.rows[1]['iOS'], 15);
  assert.equal(r.rows[1].Web, 0); // blank units sum to 0
});

test('avg ignores blanks, count counts rows, countd distinct', () => {
  const r = runQuery(rows, cols, { measures: [{ field: 'units', agg: 'avg' }, { field: null, agg: 'count' }, { field: 'project', agg: 'countd' }] });
  assert.equal(r.rows[0]['Average of units'], 23.75);
  assert.equal(r.rows[0]['Count of rows'], 5);
  assert.equal(r.rows[0]['Count distinct of project'], 3);
});

test('filters: in, between dates, number gt', () => {
  assert.equal(applyFilters(rows, [{ field: 'project', op: 'in', value: ['Mobile App'] }], cols).length, 3);
  assert.equal(applyFilters(rows, [{ field: 'date', op: 'between', value: ['2026-02-01', '2026-02-28'] }], cols).length, 2);
  assert.equal(applyFilters(rows, [{ field: 'revenue', op: 'gt', value: '400' }], cols).length, 3);
});

test('limit folds the tail into an Other row for sums only', () => {
  const r = runQuery(rows, cols, { x: 'project', measures: [{ field: 'revenue', agg: 'sum' }], limit: 1 });
  assert.equal(r.rows.length, 2);
  assert.equal(r.rows[1].__x, 'Other (2)');
  assert.equal(r.rows[1]['Sum of revenue'], 250);
  const a = runQuery(rows, cols, { x: 'project', measures: [{ field: 'revenue', agg: 'avg' }], limit: 1 });
  assert.equal(a.rows.length, 1);
});

test('more than 8 colour values fold into Other', () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ d: '2026-01-01', k: `k${i}`, v: String(i + 1) }));
  const c = inferSchema(many);
  const r = runQuery(typeRows(many, c), c, { x: 'd', color: 'k', measures: [{ field: 'v', agg: 'sum' }] });
  assert.equal(r.seriesKeys.length, 8);
  assert.equal(r.seriesKeys.at(-1), 'Other');
  assert.equal(r.rows[0].Other, (1 + 13) * 13 / 2); // k0..k12 → values 1..13
  assert.equal(r.folded, 13);
});

test('week buckets start on Monday', () => {
  assert.equal(bucketDate(parseDate('2026-10-08'), 'week'), '2026-10-05');
  assert.equal(bucketDate(parseDate('2026-10-11'), 'week'), '2026-10-05');
  assert.equal(bucketDate(parseDate('2026-05-20'), 'quarter'), '2026-Q2');
});

test('chart picker and suggestions', () => {
  assert.equal(pickChart({ x: 'date', measures: [{}] }, cols), 'area');
  assert.equal(pickChart({ x: 'project', measures: [{}] }, cols), 'bar');
  assert.equal(pickChart({ measures: [{}] }, cols), 'kpi');
  assert.equal(pickChart({ measures: [{}, {}] }, cols), 'scatter');
  assert.equal(pickChart({ x: 'project', color: 'platform', measures: [{}] }, cols), 'stacked');
  const s = suggestCharts(cols);
  assert.ok(s.length >= 4);
});

test('scatter keeps at most 3 colour groups', () => {
  const r = runScatter(rows, cols, { measures: [{ field: 'units' }, { field: 'revenue' }], color: 'project' });
  assert.equal(r.points.length, 4); // one row has blank units
  assert.ok(r.groups.length <= 3);
});

test('quick insights read the result', () => {
  const r = runQuery(rows, cols, { x: 'date', grain: 'month', measures: [{ field: 'revenue', agg: 'sum' }] });
  const ins = quickInsights(r);
  assert.match(ins[0], /Mar ’26 is up 125%/);
});

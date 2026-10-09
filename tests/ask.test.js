import { test } from 'node:test';
import assert from 'node:assert/strict';
import { _cleanSpec as clean } from '../api/ask.js';

const cols = [
  { name: 'date', type: 'date' },
  { name: 'platform', type: 'category' },
  { name: 'revenue', type: 'number' },
];

test('ask: keeps valid fields and drops invented ones', () => {
  const s = clean({ type: 'line', x: 'date', grain: 'month', color: 'platfrom', measures: [{ field: 'revenue', agg: 'sum' }, { field: 'profit', agg: 'sum' }], filters: [{ field: 'nope', op: 'eq', value: 1 }, { field: 'date', op: 'last', value: 90 }] }, cols);
  assert.equal(s.color, null);
  assert.deepEqual(s.measures, [{ field: 'revenue', agg: 'sum' }]);
  assert.deepEqual(s.filters, [{ field: 'date', op: 'last', value: 90 }]);
});

test('ask: falls back to row count and clears grain on non-date x', () => {
  const s = clean({ type: 'weird', x: 'platform', grain: 'month', measures: [], limit: 5000 }, cols);
  assert.equal(s.type, 'auto');
  assert.equal(s.grain, null);
  assert.equal(s.limit, null);
  assert.deepEqual(s.measures, [{ field: null, agg: 'count' }]);
});

test('ask: summing a category is rejected, counting it is allowed', () => {
  const s = clean({ measures: [{ field: 'platform', agg: 'sum' }, { field: 'platform', agg: 'countd' }] }, cols);
  assert.deepEqual(s.measures, [{ field: 'platform', agg: 'countd' }]);
});

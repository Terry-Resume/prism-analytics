import { useMemo, useState } from 'react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from 'recharts';
import { ChartTooltip, axisProps } from './ui.jsx';
import { MAX_SERIES, makeFormatter, pickChart, quickInsights, runQuery, runScatter } from '../lib/engine.js';

const SLOTS = Array.from({ length: MAX_SERIES }, (_, i) => `var(--series-${i + 1})`);
const OTHER = 'var(--series-muted)';

// Colour follows the entity, not its rank: slots are assigned from the
// unfiltered data, so filtering never repaints the series that remain.
function usePalette(typed, spec, result) {
  return useMemo(() => {
    const map = new Map();
    if (!result) return map;
    let order = result.seriesKeys;
    if (typed && spec.color && spec.filters?.length) {
      try {
        order = runQuery(typed.rows, typed.columns, { ...spec, filters: [], limit: undefined }).seriesKeys;
      } catch {
        /* fall back to current order */
      }
    }
    let i = 0;
    for (const k of order) {
      if (k === 'Other' || k.startsWith('Other ·')) map.set(k, OTHER);
      else map.set(k, SLOTS[i++ % SLOTS.length]);
    }
    for (const k of result.seriesKeys) if (!map.has(k)) map.set(k, k.startsWith('Other') ? OTHER : SLOTS[i++ % SLOTS.length]);
    return map;
  }, [typed, spec, result]);
}

function LegendRow({ keys, palette, line }) {
  if (keys.length < 2) return null;
  return (
    <div className="legend">
      {keys.map((k) => (
        <span key={k}>
          <i className={line ? 'swatch-line' : 'swatch'} style={{ background: palette.get(k) }} />
          {k}
        </span>
      ))}
    </div>
  );
}

function DataTable({ result, fmt }) {
  return (
    <div className="table-wrap" style={{ maxHeight: 360 }}>
      <table className="data">
        <thead>
          <tr>
            <th>{result.isDateX ? `Period (${result.grain})` : 'Group'}</th>
            {result.seriesKeys.map((k) => (
              <th key={k} className="num">
                {k}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={String(r.__x)}>
              <td>{r.__label}</td>
              {result.seriesKeys.map((k) => (
                <td key={k} className="num">
                  {fmt(r[k])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function computeResult(typed, spec) {
  const kind = pickChart(spec, typed.columns);
  if (kind === 'scatter') return { kind, scatter: runScatter(typed.rows, typed.columns, spec) };
  const s = kind === 'kpi' ? { ...spec, x: null, color: null } : kind === 'pie' ? { ...spec, color: null, limit: spec.limit || 5 } : spec;
  return { kind, result: runQuery(typed.rows, typed.columns, s) };
}

/**
 * Render a chart from a spec + typed dataset, or from a stored snapshot
 * (shared reports carry their aggregated rows so viewers need no source data).
 */
export default function ChartView({ spec, typed, snapshot, height = 320, showInsights = true, showTableToggle = true }) {
  const [asTable, setAsTable] = useState(false);
  const computed = useMemo(() => {
    if (snapshot) return snapshot;
    if (!typed || !typed.columns.length) return null;
    try {
      return computeResult(typed, spec);
    } catch (e) {
      return { error: e.message };
    }
  }, [snapshot, typed, spec]);

  const result = computed?.result;
  const palette = usePalette(snapshot ? null : typed, spec, result);
  const fmtField = spec.measures?.[0]?.field || '';
  const fmt = useMemo(() => makeFormatter(spec.measures?.[0]?.agg === 'count' || spec.measures?.[0]?.agg === 'countd' ? '' : fmtField), [fmtField, spec.measures]);
  const fmtC = useMemo(() => makeFormatter(spec.measures?.[0]?.agg === 'count' || spec.measures?.[0]?.agg === 'countd' ? '' : fmtField, { compact: true }), [fmtField, spec.measures]);

  if (!computed) return <div className="empty">Pick a dataset and drop a field on a shelf.</div>;
  if (computed.error) return <div className="empty">Couldn’t build this chart: {computed.error}</div>;

  const kind = computed.kind;
  const footer = (
    <div className="spread small muted" style={{ marginTop: 8 }}>
      <span>
        {kind === 'scatter'
          ? `${computed.scatter.points.length.toLocaleString()} points${computed.scatter.capped ? ' (first 2,000)' : ''}`
          : `${result.matchedRows.toLocaleString()} of ${result.totalRows.toLocaleString()} rows`}
        {result?.folded ? ` · ${result.folded} smaller groups combined into “Other”` : ''}
      </span>
      {showTableToggle && kind !== 'kpi' && kind !== 'table' && kind !== 'scatter' && (
        <button className="btn btn-ghost btn-sm no-print" onClick={() => setAsTable((v) => !v)}>
          {asTable ? 'Show chart' : 'Show data'}
        </button>
      )}
    </div>
  );

  // ── Big number ──────────────────────────────────────────────────────────
  if (kind === 'kpi') {
    const row = result.rows[0] || {};
    return (
      <div>
        <div style={{ display: 'grid', gap: 14, gridTemplateColumns: `repeat(${Math.min(3, result.seriesKeys.length || 1)}, minmax(0,1fr))`, padding: '12px 0' }}>
          {result.seriesKeys.map((k, i) => {
            const f = makeFormatter(spec.measures?.[i]?.agg?.startsWith('count') ? '' : spec.measures?.[i]?.field || '');
            return (
              <div key={k}>
                <div className="kpi-label">{k}</div>
                <div className="kpi-big">{f(row[k])}</div>
              </div>
            );
          })}
        </div>
        {footer}
      </div>
    );
  }

  if (kind === 'table' || asTable) {
    return (
      <div>
        <DataTable result={result} fmt={fmt} />
        {footer}
      </div>
    );
  }

  if (kind === 'scatter') {
    const sc = computed.scatter;
    const [mx, my] = spec.measures;
    const fx = makeFormatter(mx.field, { compact: true });
    const fy = makeFormatter(my.field, { compact: true });
    const scPalette = new Map(sc.groups.map((g, i) => [g, g === 'Other' ? OTHER : SLOTS[i]]));
    return (
      <div>
        <div style={{ height }}>
          <ResponsiveContainer>
            <ScatterChart margin={{ top: 8, right: 16, left: 4, bottom: 8 }}>
              <CartesianGrid stroke="var(--grid)" />
              <XAxis type="number" dataKey="x" name={mx.field} {...axisProps} tickFormatter={fx} label={{ value: mx.field, position: 'insideBottom', offset: -4, fill: 'var(--ink-3)', fontSize: 11 }} />
              <YAxis type="number" dataKey="y" name={my.field} {...axisProps} axisLine={false} tickFormatter={fy} width={60} />
              <ZAxis range={[48, 48]} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ active, payload }) =>
                  active && payload?.length ? (
                    <div className="tt">
                      {payload[0].payload.label && <div className="tt-title">{payload[0].payload.label}</div>}
                      <div className="tt-row">
                        <span>{mx.field}</span>
                        <b>{fx(payload[0].payload.x)}</b>
                      </div>
                      <div className="tt-row">
                        <span>{my.field}</span>
                        <b>{fy(payload[0].payload.y)}</b>
                      </div>
                      {spec.color && (
                        <div className="tt-row">
                          <span>{spec.color}</span>
                          <b>{payload[0].payload.g}</b>
                        </div>
                      )}
                    </div>
                  ) : null
                }
              />
              {sc.groups.map((g) => (
                <Scatter key={g} name={g} data={sc.points.filter((p) => p.g === g)} fill={scPalette.get(g)} fillOpacity={0.75} stroke="var(--surface)" strokeWidth={1} />
              ))}
            </ScatterChart>
          </ResponsiveContainer>
        </div>
        <LegendRow keys={sc.groups} palette={scPalette} />
        {footer}
      </div>
    );
  }

  const data = result.rows;
  const keys = result.seriesKeys;
  // Dates can thin their ticks; categories must all be labelled (truncated if long).
  // Small cards get shorter labels so neighbours never collide.
  const maxLen = height < 200 ? Math.max(5, Math.floor(36 / Math.max(1, data.length))) : 16;
  const trunc = (v) => (String(v).length > maxLen ? `${String(v).slice(0, maxLen - 1)}…` : v);
  const xTick = result.isDateX
    ? { ...axisProps, dataKey: '__label', interval: 'preserveStartEnd', minTickGap: 12 }
    : { ...axisProps, dataKey: '__label', interval: data.length > 14 ? 'preserveStartEnd' : 0, tickFormatter: trunc };
  const yAxis = <YAxis {...axisProps} axisLine={false} tickFormatter={fmtC} width={60} />;
  const grid = <CartesianGrid vertical={false} stroke="var(--grid)" />;
  const tip = <Tooltip cursor={{ fill: 'var(--surface-hover)' }} content={<ChartTooltip format={(v) => fmt(v)} />} />;
  const insights = showInsights ? quickInsights(result, fmt) : [];

  let chart;
  if (kind === 'pie') {
    const k = keys[0];
    const total = data.reduce((s, r) => s + (r[k] || 0), 0);
    const pieData = data.map((r, i) => ({ name: r.__label, value: r[k], fill: String(r.__x).startsWith('Other') ? OTHER : SLOTS[i % SLOTS.length] }));
    chart = (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(160px, 40%)', alignItems: 'center', gap: 12, height }}>
        <ResponsiveContainer>
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" innerRadius="58%" outerRadius="88%" paddingAngle={1} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
              {pieData.map((d) => (
                <Cell key={d.name} fill={d.fill} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip format={(v) => `${fmt(v)} · ${total ? ((v / total) * 100).toFixed(0) : 0}%`} />} />
          </PieChart>
        </ResponsiveContainer>
        <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
          {pieData.map((d) => (
            <div key={d.name} className="spread">
              <span className="row" style={{ minWidth: 0 }}>
                <i className="swatch" style={{ background: d.fill, flex: 'none' }} />
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</span>
              </span>
              <b className="num">{total ? `${((d.value / total) * 100).toFixed(0)}%` : '—'}</b>
            </div>
          ))}
        </div>
      </div>
    );
  } else if (kind === 'line') {
    chart = (
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
          {grid}
          <XAxis {...xTick} />
          {yAxis}
          <Tooltip content={<ChartTooltip format={(v) => fmt(v)} />} />
          {keys.map((k) => (
            <Line key={k} dataKey={k} name={k} stroke={palette.get(k)} strokeWidth={2} dot={data.length <= 24 ? { r: 3, strokeWidth: 0, fill: palette.get(k) } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    );
  } else if (kind === 'area') {
    const stacked = keys.length > 1 && Boolean(spec.color);
    chart = (
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }}>
          {grid}
          <XAxis {...xTick} />
          {yAxis}
          <Tooltip content={<ChartTooltip format={(v) => fmt(v)} />} />
          {keys.map((k) => (
            <Area key={k} dataKey={k} name={k} stackId={stacked ? 'a' : undefined} stroke={palette.get(k)} strokeWidth={2} fill={palette.get(k)} fillOpacity={stacked ? 0.55 : 0.14} isAnimationActive={false} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    );
  } else if (kind === 'hbar') {
    const h = Math.max(height, data.length * 28 + 40);
    chart = (
      <div style={{ height: h }}>
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ top: 0, right: 16, left: 4, bottom: 0 }} barCategoryGap="22%">
            <CartesianGrid horizontal={false} stroke="var(--grid)" />
            <XAxis type="number" {...axisProps} tickFormatter={fmtC} />
            <YAxis type="category" dataKey="__label" {...axisProps} width={140} interval={0} />
            {tip}
            {keys.map((k) => (
              <Bar key={k} dataKey={k} name={k} stackId={spec.color ? 's' : undefined} fill={palette.get(k)} radius={spec.color ? 0 : [0, 4, 4, 0]} stroke="var(--surface)" strokeWidth={spec.color ? 1 : 0} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
    return (
      <div>
        {chart}
        <LegendRow keys={keys} palette={palette} />
        {insights.length > 0 && (
          <ul className="insights">
            {insights.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        )}
        {footer}
      </div>
    );
  } else {
    const stacked = kind === 'stacked';
    chart = (
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 16, left: 4, bottom: 0 }} barCategoryGap="24%" barGap={2}>
          {grid}
          <XAxis {...xTick} />
          {yAxis}
          {tip}
          {keys.map((k, i) => (
            <Bar
              key={k}
              dataKey={k}
              name={k}
              stackId={stacked ? 's' : undefined}
              fill={palette.get(k)}
              stroke={stacked ? 'var(--surface)' : undefined}
              strokeWidth={stacked ? 1 : 0}
              radius={stacked ? (i === keys.length - 1 ? [4, 4, 0, 0] : 0) : [4, 4, 0, 0]}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    );
  }

  return (
    <div>
      {kind === 'pie' ? chart : <div style={{ height }}>{chart}</div>}
      {kind !== 'pie' && <LegendRow keys={keys} palette={palette} line={kind === 'line'} />}
      {insights.length > 0 && (
        <ul className="insights">
          {insights.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {footer}
    </div>
  );
}


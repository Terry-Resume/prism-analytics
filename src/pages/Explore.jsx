import { useMemo, useState } from 'react';
import ChartView, { computeResult } from '../components/ChartView.jsx';
import FilterEditor, { describeFilter } from '../components/FilterEditor.jsx';
import { Card, Select, TypeBadge } from '../components/ui.jsx';
import { AGGS, CHART_TYPES, GRAINS, pickChart, suggestCharts } from '../lib/engine.js';
import { useDataset, useStore } from '../lib/store.jsx';

const EMPTY = { type: 'auto', x: null, grain: null, color: null, measures: [], filters: [], sort: null, limit: null };

function Shelf({ label, accepts, onDropField, children, hint, extra }) {
  const [over, setOver] = useState(false);
  return (
    <div
      className={`shelf ${over ? 'over' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('application/x-prism-field')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = JSON.parse(e.dataTransfer.getData('application/x-prism-field'));
        if (!accepts || accepts(f)) onDropField(f);
      }}
    >
      <div className="shelf-label">
        <span>{label}</span>
        {extra}
      </div>
      {children || <div className="shelf-empty">{hint}</div>}
    </div>
  );
}

export function specTitle(spec) {
  const m = spec.measures?.map((x) => (x.agg === 'count' && !x.field ? 'Rows' : x.agg === 'sum' ? x.field : `${AGGS.find((a) => a.value === x.agg)?.label} ${x.field}`)).join(' & ') || 'Rows';
  return [m, spec.x && `by ${spec.x}`, spec.color && `split by ${spec.color}`].filter(Boolean).join(' ');
}

export default function Explore({ draft, setDraft, go }) {
  const store = useStore();
  const { datasets, reports, addToReport, createReport, updateReport } = store;
  const datasetId = draft.datasetId || datasets[0]?.id;
  const spec = draft.spec || EMPTY;
  const { columns, rows, loading, meta } = useDataset(datasetId);
  const [search, setSearch] = useState('');
  const [editingFilter, setEditingFilter] = useState(null); // { index | null, column }
  const [ask, setAsk] = useState('');
  const [asking, setAsking] = useState(false);
  const [askNote, setAskNote] = useState('');
  const [saveTo, setSaveTo] = useState('');
  const [toast, setToast] = useState('');

  const typed = useMemo(() => ({ columns, rows }), [columns, rows]);
  const setSpec = (patch) => setDraft((d) => ({ ...d, spec: { ...(d.spec || EMPTY), ...(typeof patch === 'function' ? patch(d.spec || EMPTY) : patch) } }));
  const colByName = Object.fromEntries(columns.map((c) => [c.name, c]));
  const isEmpty = !spec.x && !spec.color && !spec.measures.length;
  const chosenKind = isEmpty ? null : pickChart(spec, columns);

  const flash = (m) => {
    setToast(m);
    setTimeout(() => setToast(''), 2600);
  };

  const addField = (f, target) => {
    const col = colByName[f.name];
    if (!col) return;
    const to = target || (col.type === 'number' ? 'measures' : !spec.x ? 'x' : !spec.color ? 'color' : 'filters');
    if (to === 'measures') {
      if (col.type === 'number') setSpec((s) => ({ measures: [...s.measures, { field: col.name, agg: 'sum' }].slice(0, 4) }));
      else setSpec((s) => ({ measures: [...s.measures, { field: col.name, agg: 'countd' }].slice(0, 4) }));
    } else if (to === 'x') setSpec({ x: col.name, grain: null, limit: col.type === 'date' ? null : spec.limit });
    else if (to === 'color') setSpec({ color: col.name });
    else if (to === 'filters') setEditingFilter({ index: null, column: col });
  };

  const fields = columns.filter((c) => !search || c.name.toLowerCase().includes(search.toLowerCase()));
  const dims = fields.filter((c) => c.type !== 'number');
  const meas = fields.filter((c) => c.type === 'number');

  const chip = (c) => (
    <button
      key={c.name}
      className="field-chip"
      draggable
      onDragStart={(e) => e.dataTransfer.setData('application/x-prism-field', JSON.stringify({ name: c.name, type: c.type }))}
      onClick={() => addField(c)}
      title={`${c.name} · ${c.type}${c.distinct ? ` · ${c.distinct} distinct` : ''} — click to add, or drag to a shelf`}
    >
      <TypeBadge type={c.type} />
      <span className="n">{c.name}</span>
      <span className="add">+</span>
    </button>
  );

  const runAsk = async (e) => {
    e?.preventDefault();
    if (!ask.trim() || !columns.length) return;
    setAsking(true);
    setAskNote('');
    try {
      const sample = rows.slice(0, 3);
      const res = await fetch('/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: ask,
          dataset: meta?.name,
          columns: columns.map((c) => ({
            name: c.name,
            type: c.type,
            distinct: c.distinct,
            examples: sample.map((r) => (r[c.name] instanceof Date ? r[c.name].toISOString().slice(0, 10) : r[c.name])).filter((v) => v != null).slice(0, 3),
          })),
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setDraft((d) => ({ ...d, spec: { ...EMPTY, ...j.spec }, title: j.title || '' }));
      setAskNote(j.explanation || '');
    } catch (err) {
      setAskNote(`Couldn’t answer that: ${err.message}`);
    } finally {
      setAsking(false);
    }
  };

  const saveToReport = () => {
    if (isEmpty) return;
    const title = draft.title || specTitle(spec);
    const item = { type: 'chart', datasetId, spec, title, note: '' };
    if (draft.editing) {
      updateReport(draft.editing.reportId, (r) => ({ ...r, items: r.items.map((it) => (it.id === draft.editing.itemId ? { ...it, ...item } : it)) }));
      flash('Tile updated');
      go(`report/${draft.editing.reportId}`);
      return;
    }
    let id = saveTo || reports[0]?.id;
    if (!id || id === '__new') {
      const r = createReport(meta ? `${meta.name.replace(/ \(sample\)$/, '')} report` : 'New report');
      id = r.id;
      setSaveTo(id);
    }
    addToReport(id, item);
    flash(`Added to “${reports.find((r) => r.id === id)?.name || 'new report'}”`);
  };

  const downloadCsv = () => {
    const out = computeResult(typed, spec);
    if (out.kind === 'scatter') {
      const lines = [['x', 'y', 'group'].join(','), ...out.scatter.points.map((p) => [p.x, p.y, `"${p.g}"`].join(','))];
      return save(lines.join('\n'));
    }
    const { result } = out;
    const head = ['group', ...result.seriesKeys];
    const lines = [head, ...result.rows.map((r) => [r.__label, ...result.seriesKeys.map((k) => r[k] ?? '')])].map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','));
    save(lines.join('\n'));
    function save(text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
      a.download = `${(draft.title || specTitle(spec)).replace(/[^\w-]+/g, '_').slice(0, 60)}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
    }
  };

  if (!datasets.length) {
    return (
      <Card>
        <div className="empty">
          No data yet.{' '}
          <button className="btn btn-primary" onClick={() => go('data')}>
            Add a dataset
          </button>
        </div>
      </Card>
    );
  }

  const suggestions = suggestCharts(columns, rows.length);

  return (
    <div className="explore">
      <Card className="fields">
        <label className="field" style={{ marginBottom: 8 }}>
          Dataset
          <Select
            label="Dataset"
            value={datasetId}
            onChange={(id) => setDraft({ datasetId: id, spec: EMPTY, title: '' })}
            options={datasets.map((d) => ({ value: d.id, label: d.name }))}
          />
        </label>
        <input className="input" style={{ width: '100%' }} placeholder="Search fields" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search fields" />
        <div className="field-group">Dimensions</div>
        {dims.map(chip)}
        {!dims.length && <div className="small muted">None</div>}
        <div className="field-group">Measures</div>
        {meas.map(chip)}
        <button className="field-chip" onClick={() => setSpec((s) => ({ measures: [...s.measures, { field: null, agg: 'count' }].slice(0, 4) }))}>
          <TypeBadge type="number" />
          <span className="n">Count of rows</span>
          <span className="add">+</span>
        </button>
        <p className="small muted" style={{ marginTop: 12 }}>
          Click a field to add it, or drag it onto a shelf. Wrong type? Change it on the Data page.
        </p>
      </Card>

      <div className={`canvas${isEmpty ? ' is-empty' : ''}`} style={{ minWidth: 0 }}>
        <form className="ask no-print" onSubmit={runAsk} style={{ marginBottom: 12 }}>
          <input className="input" placeholder={`Ask a question about ${meta?.name || 'this data'} — e.g. “top 5 by points” or “spend by month”`} value={ask} onChange={(e) => setAsk(e.target.value)} aria-label="Ask a question" />
          <button className="btn btn-primary" disabled={asking || !ask.trim()}>
            {asking ? 'Thinking…' : 'Ask'}
          </button>
        </form>
        {askNote && (
          <div className="banner" style={{ marginTop: -4 }}>
            <span>{askNote}</span>
            <button className="btn btn-ghost btn-sm" onClick={() => setAskNote('')} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}

        <div className="shelves">
          <Shelf
            label="Columns (X)"
            hint="Drop a dimension"
            onDropField={(f) => addField(f, 'x')}
            extra={
              spec.x && colByName[spec.x]?.type === 'date' ? (
                <select className="select" style={{ padding: '0 4px', fontSize: 11 }} value={spec.grain || ''} onChange={(e) => setSpec({ grain: e.target.value || null })} aria-label="Date grain">
                  <option value="">Auto</option>
                  {GRAINS.map((g) => (
                    <option key={g} value={g}>
                      By {g}
                    </option>
                  ))}
                </select>
              ) : null
            }
          >
            {spec.x && (
              <div className="pillbox">
                <span className="token">
                  {spec.x}
                  <button onClick={() => setSpec({ x: null, grain: null })} aria-label={`Remove ${spec.x}`}>
                    ✕
                  </button>
                </span>
              </div>
            )}
          </Shelf>

          <Shelf label="Values" hint="Drop a measure" onDropField={(f) => addField(f, 'measures')}>
            {spec.measures.length > 0 && (
              <div className="pillbox">
                {spec.measures.map((m, i) => (
                  <span className="token measure" key={`${m.field}-${i}`}>
                    <select
                      value={m.agg}
                      aria-label="Aggregation"
                      onChange={(e) => setSpec((s) => ({ measures: s.measures.map((x, j) => (j === i ? { ...x, agg: e.target.value } : x)) }))}
                    >
                      {(m.field && colByName[m.field]?.type === 'number' ? AGGS : AGGS.filter((a) => a.value.startsWith('count'))).map((a) => (
                        <option key={a.value} value={a.value}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    {m.field ? `of ${m.field}` : 'rows'}
                    <button onClick={() => setSpec((s) => ({ measures: s.measures.filter((_, j) => j !== i) }))} aria-label="Remove measure">
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </Shelf>

          <Shelf label="Color / split" hint="Drop a dimension to split into series" onDropField={(f) => addField(f, 'color')}>
            {spec.color && (
              <div className="pillbox">
                <span className="token">
                  {spec.color}
                  <button onClick={() => setSpec({ color: null })} aria-label={`Remove ${spec.color}`}>
                    ✕
                  </button>
                </span>
              </div>
            )}
          </Shelf>

          <Shelf label="Filters" hint="Drop any field to filter" onDropField={(f) => addField(f, 'filters')}>
            {spec.filters.length > 0 && (
              <div className="pillbox">
                {spec.filters.map((f, i) => (
                  <span className="token" key={`${f.field}-${i}`} style={{ background: 'var(--accent-wash)', color: 'var(--accent-ink)' }}>
                    <button style={{ padding: 0, opacity: 1, fontWeight: 600 }} onClick={() => setEditingFilter({ index: i, column: colByName[f.field] })}>
                      {describeFilter(f)}
                    </button>
                    <button onClick={() => setSpec((s) => ({ filters: s.filters.filter((_, j) => j !== i) }))} aria-label="Remove filter">
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            )}
          </Shelf>
        </div>

        {isEmpty ? (
          <div className="suggestions">
            <div className="spread" style={{ marginBottom: 10 }}>
              <h2 className="card-title">Suggested starting points for {meta?.name}</h2>
              <span className="small muted">{loading ? 'Loading…' : `${rows.length.toLocaleString()} rows · ${columns.length} fields`}</span>
            </div>
            <div className="suggest-grid">
              {suggestions.map((s) => (
                <button key={s.title} className="card suggest" onClick={() => setDraft((d) => ({ ...d, spec: { ...EMPTY, ...s.spec }, title: s.title }))}>
                  <div className="card-title" style={{ marginBottom: 6 }}>
                    {s.title}
                  </div>
                  <ChartView spec={{ ...EMPTY, ...s.spec }} typed={typed} height={150} showInsights={false} showTableToggle={false} />
                </button>
              ))}
            </div>
          </div>
        ) : (
          <Card>
            <div className="spread" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
              <input
                className="report-title-input"
                style={{ fontSize: 17, flex: '1 1 280px' }}
                value={draft.title ?? ''}
                placeholder={specTitle(spec)}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                aria-label="Chart title"
              />
              <div className="toolbar no-print">
                <Select
                  label="Chart type"
                  value={spec.type || 'auto'}
                  onChange={(v) => setSpec({ type: v })}
                  options={CHART_TYPES.map((t) => ({ value: t.value, label: t.value === 'auto' && chosenKind ? `Auto (${CHART_TYPES.find((c) => c.value === chosenKind)?.label})` : t.label }))}
                />
                {spec.x && colByName[spec.x]?.type !== 'date' && (
                  <>
                    <Select
                      label="Sort"
                      value={spec.sort || 'value-desc'}
                      onChange={(v) => setSpec({ sort: v })}
                      options={[
                        { value: 'value-desc', label: 'Largest first' },
                        { value: 'value-asc', label: 'Smallest first' },
                        { value: 'x', label: 'A → Z' },
                      ]}
                    />
                    <Select
                      label="Limit"
                      value={String(spec.limit || '')}
                      onChange={(v) => setSpec({ limit: v ? Number(v) : null })}
                      options={[
                        { value: '', label: 'All groups' },
                        { value: '5', label: 'Top 5' },
                        { value: '10', label: 'Top 10' },
                        { value: '20', label: 'Top 20' },
                      ]}
                    />
                  </>
                )}
                <button className="btn" onClick={() => setDraft((d) => ({ ...d, spec: EMPTY, title: '', editing: null }))}>
                  Clear
                </button>
              </div>
            </div>

            <div className="chart-frame">
              <ChartView spec={spec} typed={typed} height={340} />
            </div>

            <div className="spread no-print" style={{ marginTop: 14, borderTop: '1px solid var(--border)', paddingTop: 12, flexWrap: 'wrap' }}>
              <button className="btn" onClick={downloadCsv}>
                Download CSV
              </button>
              <div className="toolbar">
                {draft.editing ? (
                  <>
                    <button className="btn" onClick={() => go(`report/${draft.editing.reportId}`)}>
                      Cancel
                    </button>
                    <button className="btn btn-primary" onClick={saveToReport}>
                      Update report tile
                    </button>
                  </>
                ) : (
                  <>
                    <Select
                      label="Report"
                      value={saveTo || reports[0]?.id || '__new'}
                      onChange={setSaveTo}
                      options={[...reports.map((r) => ({ value: r.id, label: r.name })), { value: '__new', label: '+ New report' }]}
                    />
                    <button className="btn btn-primary" onClick={saveToReport}>
                      Add to report
                    </button>
                  </>
                )}
              </div>
            </div>
          </Card>
        )}
      </div>

      {editingFilter && editingFilter.column && (
        <FilterEditor
          column={editingFilter.column}
          rows={rows}
          filter={editingFilter.index != null ? spec.filters[editingFilter.index] : null}
          onClose={() => setEditingFilter(null)}
          onRemove={editingFilter.index != null ? () => (setSpec((s) => ({ filters: s.filters.filter((_, j) => j !== editingFilter.index) })), setEditingFilter(null)) : null}
          onSave={(f) => {
            setSpec((s) => ({ filters: editingFilter.index != null ? s.filters.map((x, j) => (j === editingFilter.index ? f : x)) : [...s.filters, f] }));
            setEditingFilter(null);
          }}
        />
      )}
      {toast && (
        <div className="pill pill-good" role="status" style={{ position: 'fixed', bottom: 20, right: 20, padding: '8px 14px', zIndex: 30 }}>
          ✓ {toast}
        </div>
      )}
    </div>
  );
}

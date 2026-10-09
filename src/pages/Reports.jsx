import { useEffect, useMemo, useState } from 'react';
import ChartView, { computeResult } from '../components/ChartView.jsx';
import { Card, Modal, Select } from '../components/ui.jsx';
import { useDataset, useStore } from '../lib/store.jsx';
import { specTitle } from './Explore.jsx';

// ── Report-wide date range ───────────────────────────────────────────────────
export const RANGES = [
  { value: 'all', label: 'All time' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: '365', label: 'Last 12 months' },
  { value: 'ytd', label: 'Year to date' },
];

// Applies the report's range to a tile: on its X field if that's a date,
// otherwise on the dataset's first date field. Tiles with no dates are untouched.
export function withRange(spec, columns, range) {
  if (!range || range === 'all') return spec;
  const dateField = columns.find((c) => c.name === spec.x && c.type === 'date')?.name || columns.find((c) => c.type === 'date')?.name;
  if (!dateField) return spec;
  const f = range === 'ytd' ? { field: dateField, op: 'between', value: [`${new Date().getFullYear()}-01-01`, ''] } : { field: dateField, op: 'last', value: Number(range) };
  return { ...spec, filters: [...(spec.filters || []).filter((x) => x.__report !== true), { ...f, __report: true }] };
}

// Minimal, safe markdown: ## headings, - bullets, **bold**, blank-line paragraphs.
export function MiniMarkdown({ text }) {
  const blocks = String(text || '').split(/\n{2,}/);
  const inline = (s) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : <span key={i}>{part}</span>));
  return (
    <div className="prose">
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        if (lines.every((l) => /^\s*[-*]\s+/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, j) => (
                <li key={j}>{inline(l.replace(/^\s*[-*]\s+/, ''))}</li>
              ))}
            </ul>
          );
        // A heading line may be followed by text in the same block
        const head = /^#{1,3}\s/.test(lines[0]) ? lines.shift() : null;
        return (
          <div key={i}>
            {head && <h3>{inline(head.replace(/^#{1,3}\s+/, ''))}</h3>}
            {lines.length > 0 && <p>{lines.map((l, j) => [j > 0 && <br key={`b${j}`} />, ...inline(l)])}</p>}
          </div>
        );
      })}
    </div>
  );
}

function ChartTile({ item, range, readOnly }) {
  const { columns, rows, meta, loading } = useDataset(item.datasetId);
  const typed = useMemo(() => ({ columns, rows }), [columns, rows]);
  const spec = useMemo(() => withRange(item.spec, columns, range), [item.spec, columns, range]);
  if (!meta && !item.snapshot) return <div className="empty small">The dataset for this tile was deleted.</div>;
  if (loading && !rows.length) return <div className="empty small">Loading…</div>;
  return <ChartView spec={spec} typed={typed} height={item.width === 'full' ? 300 : 240} showInsights={!readOnly && item.width === 'full'} />;
}

function Tile({ item, index, count, report, range, onEdit }) {
  const { updateReport } = useStore();
  const [editingText, setEditingText] = useState(false);
  const patch = (p) => updateReport(report.id, (r) => ({ ...r, items: r.items.map((x) => (x.id === item.id ? { ...x, ...p } : x)) }));
  const move = (d) =>
    updateReport(report.id, (r) => {
      const items = [...r.items];
      const [x] = items.splice(index, 1);
      items.splice(index + d, 0, x);
      return { ...r, items };
    });
  const remove = () => updateReport(report.id, (r) => ({ ...r, items: r.items.filter((x) => x.id !== item.id) }));
  const dup = () => updateReport(report.id, (r) => ({ ...r, items: [...r.items.slice(0, index + 1), { ...item, id: `it_${Date.now().toString(36)}` }, ...r.items.slice(index + 1)] }));

  const tools = (
    <div className="tile-tools no-print">
      {item.type === 'chart' && (
        <button className="btn btn-ghost btn-sm" onClick={onEdit} title="Edit in Explore">
          Edit
        </button>
      )}
      {item.type === 'text' && (
        <button className="btn btn-ghost btn-sm" onClick={() => setEditingText((v) => !v)}>
          {editingText ? 'Done' : 'Edit'}
        </button>
      )}
      <button className="btn btn-ghost btn-sm" onClick={() => patch({ width: item.width === 'full' ? 'half' : 'full' })} title="Toggle width">
        {item.width === 'full' ? '⇤⇥' : '⇔'}
      </button>
      <button className="btn btn-ghost btn-sm" disabled={index === 0} onClick={() => move(-1)} aria-label="Move up">
        ↑
      </button>
      <button className="btn btn-ghost btn-sm" disabled={index === count - 1} onClick={() => move(1)} aria-label="Move down">
        ↓
      </button>
      <button className="btn btn-ghost btn-sm" onClick={dup} aria-label="Duplicate">
        ⧉
      </button>
      <button className="btn btn-ghost btn-sm" onClick={remove} aria-label="Remove tile">
        ✕
      </button>
    </div>
  );

  if (item.type === 'text') {
    return (
      <section className={`card text-tile ${item.width === 'full' ? 'full' : ''}`}>
        <div className="spread" style={{ marginBottom: 4 }}>
          <span />
          {tools}
        </div>
        {editingText ? (
          <textarea value={item.text} onChange={(e) => patch({ text: e.target.value })} autoFocus placeholder={'## Heading\nWrite context for readers. Use - for bullets and **bold**.'} />
        ) : (
          <MiniMarkdown text={item.text || '_Empty text block — click Edit._'} />
        )}
      </section>
    );
  }

  return (
    <section className={`card ${item.width === 'full' ? 'full' : ''}`}>
      <div className="spread" style={{ marginBottom: 6, alignItems: 'flex-start' }}>
        <input className="report-title-input" style={{ fontSize: 15 }} value={item.title} onChange={(e) => patch({ title: e.target.value })} aria-label="Tile title" />
        {tools}
      </div>
      <ChartTile item={item} range={range} />
      <input
        className={`input ${item.note ? '' : 'no-print'}`}
        style={{ width: '100%', marginTop: 8, border: '1px dashed transparent', background: 'transparent', color: 'var(--ink-2)', fontSize: 12, padding: '4px 0' }}
        value={item.note || ''}
        onChange={(e) => patch({ note: e.target.value })}
        placeholder="Add a note for readers…"
        aria-label="Tile note"
      />
    </section>
  );
}

export function ReportsIndex({ go }) {
  const { reports, createReport, removeReport } = useStore();
  return (
    <Card
      title="Reports"
      sub="Collections of charts and notes you can share, print or post to Slack or Discord"
      action={
        <button
          className="btn btn-primary"
          onClick={() => {
            const r = createReport('New report');
            go(`report/${r.id}`);
          }}
        >
          New report
        </button>
      }
    >
      {reports.length === 0 ? (
        <div className="empty">No reports yet. Build a chart in Explore and choose “Add to report”.</div>
      ) : (
        <div className="suggest-grid">
          {reports.map((r) => (
            <div key={r.id} className="card ds-card" style={{ boxShadow: 'none' }}>
              <button className="btn btn-ghost" style={{ padding: 0, justifyContent: 'flex-start', fontWeight: 650, fontSize: 15 }} onClick={() => go(`report/${r.id}`)}>
                {r.name}
              </button>
              <div className="small muted">
                {r.items.filter((i) => i.type === 'chart').length} charts · updated {new Date(r.updatedAt).toLocaleDateString()}
                {r.shareId && ' · shared'}
              </div>
              <div className="row">
                <button className="btn btn-sm" onClick={() => go(`report/${r.id}`)}>
                  Open
                </button>
                <button className="btn btn-ghost btn-sm" onClick={() => confirm(`Delete report “${r.name}”?`) && removeReport(r.id)}>
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

export default function Report({ id, go, setDraft }) {
  const store = useStore();
  const { reports, updateReport, getTyped, datasets } = store;
  const report = reports.find((r) => r.id === id);
  const [share, setShare] = useState(null); // { status, url, error }
  const [notify, setNotify] = useState(null);

  if (!report) return <div className="empty">Report not found.</div>;
  const range = report.range || 'all';

  const snapshot = async () => {
    const items = [];
    for (const it of report.items) {
      if (it.type !== 'chart') {
        items.push(it);
        continue;
      }
      const typed = await getTyped(it.datasetId);
      if (!typed) continue;
      const spec = withRange(it.spec, typed.columns, range);
      items.push({ ...it, spec, snapshot: computeResult(typed, spec), datasetName: datasets.find((d) => d.id === it.datasetId)?.name });
    }
    return { id: report.shareId, editToken: report.editToken, name: report.name, description: report.description, range, items, generatedAt: new Date().toISOString() };
  };

  const doShare = async () => {
    setShare({ status: 'working' });
    try {
      const body = await snapshot();
      const res = await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      updateReport(report.id, { shareId: j.id, editToken: j.editToken, sharedAt: new Date().toISOString() });
      setShare({ status: 'done', url: `${window.location.origin}/#/view/${j.id}`, backend: j.backend });
    } catch (e) {
      setShare({ status: 'error', error: e.message });
    }
  };

  const doNotify = async () => {
    setNotify({ status: 'working' });
    try {
      let link = report.shareId ? `${window.location.origin}/#/view/${report.shareId}` : null;
      if (!link) {
        const body = await snapshot();
        const res = await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        const j = await res.json();
        if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
        updateReport(report.id, { shareId: j.id, editToken: j.editToken, sharedAt: new Date().toISOString() });
        link = `${window.location.origin}/#/view/${j.id}`;
      }
      const res = await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: report.name, description: report.description, link, charts: report.items.filter((i) => i.type === 'chart').map((i) => i.title) }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
      setNotify({ status: 'done', channel: j.channel || 'channel' });
    } catch (e) {
      setNotify({ status: 'error', error: e.message });
    }
  };

  return (
    <>
      <div className="spread no-print" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        <button className="btn btn-ghost" onClick={() => go('reports')}>
          ← All reports
        </button>
        <div className="toolbar">
          <Select label="Date range" value={range} onChange={(v) => updateReport(report.id, { range: v })} options={RANGES} />
          <button className="btn" onClick={() => updateReport(report.id, (r) => ({ ...r, items: [...r.items, { id: `it_${Date.now().toString(36)}`, type: 'text', width: 'full', text: '## Summary\nWhat changed, why it matters, what we’re doing next.' }] }))}>
            + Text
          </button>
          <button
            className="btn"
            onClick={() => {
              setDraft({ datasetId: datasets[0]?.id, spec: null, title: '' });
              go('explore');
            }}
          >
            + Chart
          </button>
          <button className="btn" onClick={() => window.print()}>
            Print / PDF
          </button>
          <button className="btn" onClick={doNotify} disabled={notify?.status === 'working' || !report.items.length}>
            {notify?.status === 'working' ? 'Posting…' : 'Post to channel'}
          </button>
          <button className="btn btn-primary" onClick={doShare} disabled={share?.status === 'working' || !report.items.length}>
            {share?.status === 'working' ? 'Publishing…' : report.shareId ? 'Update share link' : 'Share link'}
          </button>
        </div>
      </div>

      <input className="report-title-input" value={report.name} onChange={(e) => updateReport(report.id, { name: e.target.value })} aria-label="Report title" />
      <input
        className="input"
        style={{ width: '100%', border: 0, background: 'transparent', padding: '2px 0 14px', color: 'var(--ink-2)' }}
        value={report.description || ''}
        placeholder="Add a one-line description…"
        onChange={(e) => updateReport(report.id, { description: e.target.value })}
        aria-label="Report description"
      />
      <div className="small muted" style={{ marginTop: -8, marginBottom: 14 }}>
        {RANGES.find((r) => r.value === range)?.label} · {new Date().toLocaleDateString('en-US', { dateStyle: 'medium' })}
      </div>

      {report.items.length === 0 ? (
        <Card>
          <div className="empty">This report is empty. Add a chart from Explore, or a text block for context.</div>
        </Card>
      ) : (
        <div className="report-canvas">
          {report.items.map((it, i) => (
            <Tile
              key={it.id}
              item={it}
              index={i}
              count={report.items.length}
              report={report}
              range={range}
              onEdit={() => {
                setDraft({ datasetId: it.datasetId, spec: it.spec, title: it.title, editing: { reportId: report.id, itemId: it.id } });
                go('explore');
              }}
            />
          ))}
        </div>
      )}

      {share && share.status !== 'working' && (
        <Modal title={share.status === 'done' ? 'Share link ready' : 'Couldn’t share'} onClose={() => setShare(null)}>
          {share.status === 'done' ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <p className="small" style={{ margin: 0 }}>
                Anyone with this link sees a read-only snapshot of the report as it is now. Press “Update share link” after changes.
              </p>
              <div className="row">
                <input className="input" style={{ flex: 1 }} readOnly value={share.url} onFocus={(e) => e.target.select()} />
                <button className="btn btn-primary" onClick={() => navigator.clipboard?.writeText(share.url)}>
                  Copy
                </button>
              </div>
              {share.backend === 'memory' && (
                <p className="small" style={{ color: 'var(--serious-ink)', margin: 0 }}>
                  ▲ Storage isn’t configured, so this link only lasts until the server restarts. Connect Upstash Redis on Vercel to make links permanent.
                </p>
              )}
            </div>
          ) : (
            <p>{share.error}</p>
          )}
        </Modal>
      )}
      {notify && notify.status !== 'working' && (
        <div className={`pill ${notify.status === 'done' ? 'pill-good' : 'pill-critical'}`} role="status" style={{ position: 'fixed', bottom: 20, right: 20, padding: '8px 14px', zIndex: 30 }}>
          {notify.status === 'done' ? `✓ Posted to ${notify.channel}` : `‼ ${notify.error}`}
          <button className="btn btn-ghost btn-sm" onClick={() => setNotify(null)} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}
    </>
  );
}

// Read-only view of a shared snapshot (#/view/<id>) — no local data needed.
export function SharedReport({ id }) {
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    fetch(`/api/reports?id=${encodeURIComponent(id)}`)
      .then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(new Error(j.error || `HTTP ${r.status}`)))))
      .then((report) => setState({ report }))
      .catch((e) => setState({ error: e.message }));
  }, [id]);
  if (state.loading) return <div className="empty">Loading report…</div>;
  if (state.error) return <div className="empty">This report link isn’t available: {state.error}</div>;
  const r = state.report;
  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', padding: '28px 20px 48px' }}>
      <div className="row" style={{ marginBottom: 18 }}>
        <div className="brand-mark" style={{ width: 28, height: 28, fontSize: 12 }}>
          P
        </div>
        <span className="small muted">Prism · shared report</span>
        <button className="btn btn-sm no-print" style={{ marginLeft: 'auto' }} onClick={() => window.print()}>
          Print / PDF
        </button>
      </div>
      <h1 style={{ margin: '0 0 4px', letterSpacing: '-0.02em' }}>{r.name}</h1>
      {r.description && <p className="muted" style={{ margin: '0 0 4px' }}>{r.description}</p>}
      <p className="small muted" style={{ marginTop: 0, marginBottom: 18 }}>
        {RANGES.find((x) => x.value === r.range)?.label || 'All time'} · snapshot from {new Date(r.generatedAt).toLocaleString()}
      </p>
      <div className="report-canvas">
        {r.items.map((it) =>
          it.type === 'text' ? (
            <section key={it.id} className={`card ${it.width === 'full' ? 'full' : ''}`}>
              <MiniMarkdown text={it.text} />
            </section>
          ) : (
            <section key={it.id} className={`card ${it.width === 'full' ? 'full' : ''}`}>
              <h2 className="card-title" style={{ fontSize: 15 }}>
                {it.title || specTitle(it.spec)}
              </h2>
              {it.datasetName && <p className="card-sub" style={{ marginBottom: 8 }}>{it.datasetName}</p>}
              <ChartView spec={it.spec} snapshot={it.snapshot} height={it.width === 'full' ? 300 : 240} showInsights={it.width === 'full'} showTableToggle />
              {it.note && <p className="small muted" style={{ marginTop: 8 }}>{it.note}</p>}
            </section>
          ),
        )}
      </div>
    </div>
  );
}

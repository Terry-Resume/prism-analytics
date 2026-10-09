import { useEffect, useRef, useState } from 'react';
import { Card, Modal, TypeBadge } from '../components/ui.jsx';
import * as db from '../lib/db.js';
import { FINANCE_DATASETS, SAMPLES, fetchUrlSource, financeSource, parsePasted, readFile } from '../lib/sources.js';
import { useStore } from '../lib/store.jsx';

const ago = (iso) => {
  if (!iso) return '—';
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString();
};

function AddData({ onAdded }) {
  const { addDataset, settings, setSettings, datasets } = useStore();
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [paste, setPaste] = useState(null);
  const [url, setUrl] = useState({ open: false, url: '', path: '', name: '' });
  const [financeUrl, setFinanceUrl] = useState(settings.financeUrl || '');
  const fileRef = useRef();

  const wrap = async (label, fn) => {
    setBusy(label);
    setErr('');
    try {
      const meta = await fn();
      if (meta) onAdded(meta);
    } catch (e) {
      setErr(e.message || String(e));
    } finally {
      setBusy('');
    }
  };

  const onFiles = (files) =>
    wrap('Reading file…', async () => {
      let last;
      for (const f of files) {
        const { name, rows, truncated } = await readFile(f);
        last = await addDataset({ name, rows, truncated, source: { type: 'file', filename: f.name } });
      }
      return last;
    });

  const addFinance = (ds) =>
    wrap(`Loading ${ds.label}…`, async () => {
      const base = financeUrl.trim().replace(/\/$/, '');
      if (!base) throw new Error('Enter your Burnrate URL first');
      setSettings({ financeUrl: base });
      const source = financeSource(base, ds.name);
      const { rows, truncated } = await fetchUrlSource(source);
      return addDataset({ name: ds.label, desc: ds.desc, rows, truncated, source });
    });

  const financeAdded = (name) => datasets.some((d) => d.source?.preset === `finance:${name}`);

  return (
    <div className="grid grid-2">
      <Card title="Upload a file" sub="CSV, TSV, Excel (.xlsx) or JSON — up to 200,000 rows each">
        <div
          className={`drop ${over ? 'over' : ''}`}
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            onFiles([...e.dataTransfer.files]);
          }}
        >
          <div style={{ fontWeight: 600 }}>Drop files here or click to browse</div>
          <div className="small muted" style={{ marginTop: 6 }}>
            Stripe exports, product analytics, CRM reports, survey results…
          </div>
          <input ref={fileRef} type="file" multiple hidden accept=".csv,.tsv,.txt,.xlsx,.xlsm,.json" onChange={(e) => onFiles([...e.target.files])} />
        </div>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn btn-sm" onClick={() => setPaste({ text: '', name: 'Pasted data' })}>
            Paste a table
          </button>
          <button className="btn btn-sm" onClick={() => setUrl({ open: true, url: '', path: '', name: '' })}>
            Connect a URL
          </button>
        </div>
      </Card>

      <Card title="Burnrate" sub="Live budget, spend and burn data — refreshes on demand">
        <div className="row" style={{ marginBottom: 10 }}>
          <input className="input" style={{ flex: 1 }} placeholder="https://burnrate.vercel.app" value={financeUrl} onChange={(e) => setFinanceUrl(e.target.value)} aria-label="Finance URL" />
        </div>
        <div style={{ display: 'grid', gap: 6 }}>
          {FINANCE_DATASETS.map((ds) => (
            <div className="spread" key={ds.name}>
              <div>
                <div style={{ fontWeight: 600, fontSize: 13 }}>{ds.label.replace('Finance · ', '')}</div>
                <div className="small muted">{ds.desc}</div>
              </div>
              <button className="btn btn-sm" disabled={Boolean(busy) || financeAdded(ds.name)} onClick={() => addFinance(ds)}>
                {financeAdded(ds.name) ? 'Added' : 'Add'}
              </button>
            </div>
          ))}
        </div>
        <p className="small muted" style={{ marginTop: 10 }}>
          Add this app’s address to <code>ALLOWED_ORIGINS</code> on the Finance Vercel project so the browser can read it.
        </p>
      </Card>

      <Card title="Samples" sub="Fictional data to try every feature with">
        {SAMPLES.map((s) => (
          <div className="spread" key={s.id} style={{ marginBottom: 8 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 13 }}>{s.name}</div>
              <div className="small muted">{s.desc}</div>
            </div>
            <button
              className="btn btn-sm"
              disabled={datasets.some((d) => d.id === s.id || d.name === s.name)}
              onClick={() => wrap('Building sample…', () => addDataset({ name: s.name, desc: s.desc, rows: s.build(), source: { type: 'sample' } }))}
            >
              {datasets.some((d) => d.id === s.id || d.name === s.name) ? 'Added' : 'Add'}
            </button>
          </div>
        ))}
      </Card>

      {(busy || err) && (
        <div className={`pill ${err ? 'pill-critical' : 'pill-neutral'}`} role="status" style={{ position: 'fixed', bottom: 20, right: 20, padding: '8px 14px', zIndex: 30, maxWidth: 420, whiteSpace: 'normal' }}>
          {err ? `‼ ${err}` : busy}
          {err && (
            <button className="btn btn-ghost btn-sm" onClick={() => setErr('')} aria-label="Dismiss">
              ✕
            </button>
          )}
        </div>
      )}

      {paste && (
        <Modal title="Paste a table" onClose={() => setPaste(null)}>
          <div style={{ display: 'grid', gap: 10 }}>
            <input className="input" value={paste.name} onChange={(e) => setPaste({ ...paste, name: e.target.value })} aria-label="Dataset name" />
            <textarea
              className="input"
              style={{ minHeight: 200, fontFamily: 'var(--mono)', fontSize: 12 }}
              placeholder={'Copy cells from a spreadsheet, including the header row, and paste here.'}
              value={paste.text}
              onChange={(e) => setPaste({ ...paste, text: e.target.value })}
              autoFocus
            />
            <button
              className="btn btn-primary"
              disabled={!paste.text.trim()}
              onClick={() =>
                wrap('Parsing…', async () => {
                  const { rows, truncated } = parsePasted(paste.text);
                  setPaste(null);
                  return addDataset({ name: paste.name || 'Pasted data', rows, truncated, source: { type: 'paste' } });
                })
              }
            >
              Add dataset
            </button>
          </div>
        </Modal>
      )}

      {url.open && (
        <Modal title="Connect a URL" onClose={() => setUrl({ ...url, open: false })}>
          <div style={{ display: 'grid', gap: 10 }}>
            <label className="field">
              JSON or CSV endpoint
              <input className="input" placeholder="https://social-media-dash.vercel.app/api/analytics" value={url.url} onChange={(e) => setUrl({ ...url, url: e.target.value })} autoFocus />
            </label>
            <label className="field">
              Path to the list of records (optional)
              <input className="input" placeholder="e.g. data.posts — leave blank to auto-detect" value={url.path} onChange={(e) => setUrl({ ...url, path: e.target.value })} />
            </label>
            <label className="field">
              Name
              <input className="input" value={url.name} onChange={(e) => setUrl({ ...url, name: e.target.value })} />
            </label>
            <p className="small muted" style={{ margin: 0 }}>
              The endpoint must allow browser requests from this app (CORS). Works with the PM tracker, the Social dashboard API, Google Sheets “publish to web” CSV links and most REST APIs.
            </p>
            <button
              className="btn btn-primary"
              disabled={!/^https?:\/\//.test(url.url)}
              onClick={() =>
                wrap('Fetching…', async () => {
                  const source = { type: 'url', url: url.url.trim(), path: url.path.trim() || undefined };
                  const { rows, truncated } = await fetchUrlSource(source);
                  setUrl({ ...url, open: false });
                  return addDataset({ name: url.name || new URL(url.url).hostname, rows, truncated, source });
                })
              }
            >
              Connect
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function DatasetDetail({ ds, onClose, go, setDraft }) {
  const { setColumnType, updateDataset, getRaw } = useStore();
  const [preview, setPreview] = useState([]);
  useEffect(() => {
    getRaw(ds.id).then((r) => setPreview(r.slice(0, 50)));
  }, [ds.id, ds.refreshedAt, getRaw]);

  return (
    <Card
      title={
        <input className="report-title-input" style={{ fontSize: 18 }} value={ds.name} onChange={(e) => updateDataset(ds.id, { name: e.target.value })} aria-label="Dataset name" />
      }
      sub={`${ds.rowCount.toLocaleString()} rows · ${ds.columns.length} fields${ds.truncated ? ` · first 200,000 of ${ds.truncated.toLocaleString()} rows` : ''}`}
      action={
        <div className="toolbar">
          <button
            className="btn btn-primary"
            onClick={() => {
              setDraft({ datasetId: ds.id, spec: null, title: '' });
              go('explore');
            }}
          >
            Explore
          </button>
          <button className="btn" onClick={onClose}>
            Close
          </button>
        </div>
      }
    >
      <div className="grid grid-3">
        <div>
          <div className="field-group" style={{ marginTop: 0 }}>
            Fields
          </div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="data">
              <tbody>
                {ds.columns.map((c) => (
                  <tr key={c.name}>
                    <td>
                      <span className="row">
                        <TypeBadge type={c.type} />
                        {c.name}
                      </span>
                    </td>
                    <td style={{ width: 120 }}>
                      <select className="select" style={{ padding: '3px 6px' }} value={c.type} onChange={(e) => setColumnType(ds.id, c.name, e.target.value)} aria-label={`Type of ${c.name}`}>
                        <option value="number">Number</option>
                        <option value="date">Date</option>
                        <option value="category">Category</option>
                        <option value="text">Text</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="span-2" style={{ minWidth: 0 }}>
          <div className="field-group" style={{ marginTop: 0 }}>
            Preview (first 50 rows)
          </div>
          <div className="table-wrap" style={{ maxHeight: 420 }}>
            <table className="data">
              <thead>
                <tr>
                  {ds.columns.map((c) => (
                    <th key={c.name} className={c.type === 'number' ? 'num' : ''}>
                      {c.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map((r, i) => (
                  <tr key={i}>
                    {ds.columns.map((c) => (
                      <td key={c.name} className={c.type === 'number' ? 'num' : ''} style={{ whiteSpace: 'nowrap', maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {r[c.name] == null ? '' : String(r[c.name])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Card>
  );
}

export default function Data({ go, setDraft }) {
  const { datasets, removeDataset, refreshDataset, updateDataset } = useStore();
  const [open, setOpen] = useState(null);
  const [refreshing, setRefreshing] = useState(null);
  const openDs = datasets.find((d) => d.id === open);

  const refresh = async (id) => {
    setRefreshing(id);
    try {
      await refreshDataset(id);
    } catch (e) {
      updateDataset(id, { error: e.message });
    } finally {
      setRefreshing(null);
    }
  };

  const exportCsv = async (ds) => {
    const rows = (await db.get(`rows:${ds.id}`)) || [];
    const cols = ds.columns.map((c) => c.name);
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const text = [cols.map(esc).join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `${ds.name.replace(/[^\w-]+/g, '_')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      {openDs && <DatasetDetail ds={openDs} onClose={() => setOpen(null)} go={go} setDraft={setDraft} />}

      <Card title="Your datasets" sub={`${datasets.length} dataset${datasets.length === 1 ? '' : 's'} · stored in this browser`}>
        {datasets.length === 0 ? (
          <div className="empty">Nothing here yet — add data below.</div>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Source</th>
                  <th className="num">Rows</th>
                  <th className="num">Fields</th>
                  <th>Updated</th>
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {datasets.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <button className="btn btn-ghost" style={{ padding: 0, fontWeight: 600 }} onClick={() => setOpen(d.id)}>
                        {d.name}
                      </button>
                      {d.error && <div className="small" style={{ color: 'var(--critical-ink)' }}>Refresh failed: {d.error}</div>}
                    </td>
                    <td>
                      <span className="tag">{d.source?.preset?.startsWith('finance') ? 'Burnrate' : { file: d.source.filename, url: 'URL', paste: 'Pasted', sample: 'Sample' }[d.source?.type] || '—'}</span>
                    </td>
                    <td className="num">{d.rowCount.toLocaleString()}</td>
                    <td className="num">{d.columns.length}</td>
                    <td className="small muted">{ago(d.refreshedAt || d.createdAt)}</td>
                    <td style={{ whiteSpace: 'nowrap', textAlign: 'right' }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setDraft({ datasetId: d.id, spec: null, title: '' });
                          go('explore');
                        }}
                      >
                        Explore
                      </button>{' '}
                      {d.source?.type === 'url' && (
                        <button className="btn btn-sm" disabled={refreshing === d.id} onClick={() => refresh(d.id)}>
                          {refreshing === d.id ? 'Refreshing…' : 'Refresh'}
                        </button>
                      )}{' '}
                      <button className="btn btn-sm" onClick={() => exportCsv(d)}>
                        CSV
                      </button>{' '}
                      <button className="btn btn-ghost btn-sm" aria-label={`Delete ${d.name}`} onClick={() => confirm(`Delete “${d.name}”? Report tiles that use it will stop updating.`) && removeDataset(d.id)}>
                        ✕
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <AddData onAdded={(meta) => setOpen(meta.id)} />
    </div>
  );
}

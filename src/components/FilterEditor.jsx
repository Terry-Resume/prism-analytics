import { useMemo, useState } from 'react';
import { Modal } from './ui.jsx';

// Edits one filter. Categories → checklist; dates → range or "last N days";
// numbers → comparison or range; text → contains.
export default function FilterEditor({ column, rows, filter, onSave, onRemove, onClose }) {
  const type = column.type;
  const values = useMemo(() => {
    if (type !== 'category' && type !== 'text') return [];
    const counts = new Map();
    for (const r of rows) {
      const v = r[column.name] ?? '(blank)';
      counts.set(v, (counts.get(v) || 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 300);
  }, [rows, column.name, type]);

  const [op, setOp] = useState(filter?.op || (type === 'date' ? 'between' : type === 'number' ? 'gte' : type === 'text' && values.length > 200 ? 'contains' : 'in'));
  const [selected, setSelected] = useState(() => new Set(filter?.op === 'in' || filter?.op === 'notin' ? filter.value : values.map(([v]) => v)));
  const [a, setA] = useState(Array.isArray(filter?.value) ? filter.value[0] ?? '' : filter?.value ?? (op === 'last' ? 30 : ''));
  const [b, setB] = useState(Array.isArray(filter?.value) ? filter.value[1] ?? '' : '');
  const [q, setQ] = useState('');

  const save = () => {
    let value;
    if (op === 'in' || op === 'notin') value = [...selected];
    else if (op === 'between') value = [a, b];
    else value = a;
    onSave({ field: column.name, op, value });
  };

  const shown = values.filter(([v]) => !q || String(v).toLowerCase().includes(q.toLowerCase()));

  return (
    <Modal title={`Filter: ${column.name}`} onClose={onClose}>
      <div style={{ display: 'grid', gap: 12 }}>
        {(type === 'category' || type === 'text') && (
          <>
            <div className="seg" role="group" aria-label="Mode">
              {[
                ['in', 'Keep selected'],
                ['notin', 'Exclude selected'],
                ['contains', 'Contains text'],
              ].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={op === v} onClick={() => setOp(v)}>
                  {l}
                </button>
              ))}
            </div>
            {op === 'contains' ? (
              <input className="input" value={a} onChange={(e) => setA(e.target.value)} placeholder="Text to match" autoFocus />
            ) : (
              <>
                <div className="row">
                  <input className="input" style={{ flex: 1 }} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search values" />
                  <button className="btn btn-sm" onClick={() => setSelected(new Set(values.map(([v]) => v)))}>
                    All
                  </button>
                  <button className="btn btn-sm" onClick={() => setSelected(new Set())}>
                    None
                  </button>
                </div>
                <div className="table-wrap" style={{ maxHeight: 280, padding: 6 }}>
                  {shown.map(([v, n]) => (
                    <label key={v} className="spread small" style={{ padding: '4px 6px', cursor: 'pointer' }}>
                      <span className="row">
                        <input
                          type="checkbox"
                          checked={selected.has(v)}
                          onChange={(e) => {
                            const s = new Set(selected);
                            if (e.target.checked) s.add(v);
                            else s.delete(v);
                            setSelected(s);
                          }}
                        />
                        {v}
                      </span>
                      <span className="muted">{n.toLocaleString()}</span>
                    </label>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {type === 'date' && (
          <>
            <div className="seg" role="group" aria-label="Mode">
              {[
                ['between', 'Date range'],
                ['last', 'Last N days'],
              ].map(([v, l]) => (
                <button key={v} type="button" aria-pressed={op === v} onClick={() => setOp(v)}>
                  {l}
                </button>
              ))}
            </div>
            {op === 'last' ? (
              <label className="field">
                Days
                <input className="input" type="number" min={1} value={a} onChange={(e) => setA(e.target.value)} />
              </label>
            ) : (
              <div className="grid grid-2" style={{ gap: 10 }}>
                <label className="field">
                  From
                  <input className="input" type="date" value={a} onChange={(e) => setA(e.target.value)} />
                </label>
                <label className="field">
                  To
                  <input className="input" type="date" value={b} onChange={(e) => setB(e.target.value)} />
                </label>
              </div>
            )}
          </>
        )}

        {type === 'number' && (
          <div className="grid grid-2" style={{ gap: 10 }}>
            <label className="field">
              Condition
              <select className="select" value={op} onChange={(e) => setOp(e.target.value)}>
                <option value="gte">at least</option>
                <option value="gt">more than</option>
                <option value="lte">at most</option>
                <option value="lt">less than</option>
                <option value="eq">equals</option>
                <option value="between">between</option>
              </select>
            </label>
            <label className="field">
              Value
              <input className="input" inputMode="decimal" value={a} onChange={(e) => setA(e.target.value)} />
            </label>
            {op === 'between' && (
              <label className="field">
                and
                <input className="input" inputMode="decimal" value={b} onChange={(e) => setB(e.target.value)} />
              </label>
            )}
          </div>
        )}

        <div className="spread">
          {onRemove ? (
            <button className="btn btn-ghost" onClick={onRemove}>
              Remove filter
            </button>
          ) : (
            <span />
          )}
          <button className="btn btn-primary" onClick={save}>
            Apply
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function describeFilter(f) {
  const v = f.value;
  switch (f.op) {
    case 'in':
      return `${f.field}: ${v.length <= 2 ? v.join(', ') : `${v.length} values`}`;
    case 'notin':
      return `${f.field}: not ${v.length <= 2 ? v.join(', ') : `${v.length} values`}`;
    case 'contains':
      return `${f.field} contains “${v}”`;
    case 'between':
      return `${f.field}: ${v[0] || '…'} → ${v[1] || '…'}`;
    case 'last':
      return `${f.field}: last ${v} days`;
    default:
      return `${f.field} ${{ gt: '>', gte: '≥', lt: '<', lte: '≤', eq: '=', neq: '≠' }[f.op] || f.op} ${v}`;
  }
}

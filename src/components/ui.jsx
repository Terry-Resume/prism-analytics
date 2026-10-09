const fmtMoney = (n) => (n == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(n));

export function Card({ title, sub, action, children, className = '', style }) {
  return (
    <section className={`card ${className}`} style={style}>
      {(title || action) && (
        <div className="card-head">
          <div>
            {title && <h2 className="card-title">{title}</h2>}
            {sub && <p className="card-sub">{sub}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Kpi({ label, value, foot, tone }) {
  return (
    <Card>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value" style={tone ? { color: `var(--${tone}-ink)` } : undefined}>
        {value}
      </div>
      {foot && <div className="kpi-foot">{foot}</div>}
    </Card>
  );
}

const STATUS = {
  good: { cls: 'pill-good', icon: '✓', label: 'On track' },
  near: { cls: 'pill-warning', icon: '◐', label: 'Near limit' },
  over: { cls: 'pill-serious', icon: '▲', label: 'Over' },
  critical: { cls: 'pill-critical', icon: '‼', label: 'Over 10%+' },
  unbudgeted: { cls: 'pill-serious', icon: '?', label: 'Unbudgeted' },
  none: { cls: 'pill-neutral', icon: '–', label: 'No activity' },
};
export function StatusPill({ status, label }) {
  const s = STATUS[status] || STATUS.none;
  return (
    <span className={`pill ${s.cls}`}>
      <span aria-hidden="true">{s.icon}</span>
      {label || s.label}
    </span>
  );
}

export function Money({ value, compact, signed }) {
  const v = fmtMoney(Math.abs(value ?? 0), { compact });
  if (!signed || !value) return <>{fmtMoney(value, { compact })}</>;
  return <>{value > 0 ? `+${v}` : `−${v}`}</>;
}

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return (
          <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>
            {l}
          </button>
        );
      })}
    </div>
  );
}

export function Select({ value, onChange, options, label, style }) {
  return (
    <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} style={style}>
      {options.map((o) => {
        const v = typeof o === 'string' ? o : o.value;
        const l = typeof o === 'string' ? o : o.label;
        return (
          <option key={v} value={v}>
            {l}
          </option>
        );
      })}
    </select>
  );
}

// Tooltip body for Recharts — values in ink, identity in the swatch.
export function ChartTooltip({ active, payload, label, format = (v) => fmtMoney(v), labelFormat }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="tt">
      <div className="tt-title">{labelFormat ? labelFormat(label, payload) : label}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div className="tt-row" key={p.dataKey}>
            <span>
              <i className="swatch" style={{ background: p.color || p.stroke || p.fill }} />
              {p.name}
            </span>
            <b>{format(p.value, p)}</b>
          </div>
        ))}
    </div>
  );
}

export function Legend({ items }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}>
          <i className={i.line ? 'swatch-line' : 'swatch'} style={{ background: i.color, ...(i.dashed ? { background: 'none', borderTop: `2px dashed ${i.color}`, height: 0 } : {}) }} />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export const axisProps = {
  tick: { fill: 'var(--ink-3)', fontSize: 11 },
  axisLine: { stroke: 'var(--axis)' },
  tickLine: false,
};

export function Modal({ title, onClose, children }) {
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="spread" style={{ marginBottom: 8 }}>
          <h2>{title}</h2>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function TypeBadge({ type }) {
  const ch = { number: '#', date: '◷', category: 'Aa', text: 'T' }[type] || '?';
  return (
    <span className={`t t-${type}`} aria-label={type} title={type}>
      {ch}
    </span>
  );
}

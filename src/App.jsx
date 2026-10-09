import { useEffect, useState } from 'react';
import { StoreProvider, useStore } from './lib/store.jsx';
import Explore from './pages/Explore.jsx';
import Data from './pages/Data.jsx';
import Report, { ReportsIndex, SharedReport } from './pages/Reports.jsx';

const NAV = [
  { id: 'explore', label: 'Explore', icon: '◇', title: 'Explore', sub: 'Drag fields onto shelves, or just ask a question' },
  { id: 'reports', label: 'Reports', icon: '▤', title: 'Reports', sub: 'Shareable dashboards built from your charts' },
  { id: 'data', label: 'Data', icon: '⛁', title: 'Data', sub: 'Upload files or connect live sources' },
];

function useHashRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, '') || 'explore';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => setRoute(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return [route, (r) => (window.location.hash = `#/${r}`)];
}

function useTheme() {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('pmsuite.theme') || 'system';
    } catch {
      return 'system';
    }
  });
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', theme);
    try {
      localStorage.setItem('pmsuite.theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  return [theme, setTheme];
}

// The chart being built in Explore survives navigation within the session.
function useDraft() {
  const [draft, setDraftState] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem('prism.draft')) || {};
    } catch {
      return {};
    }
  });
  const setDraft = (v) =>
    setDraftState((d) => {
      const next = typeof v === 'function' ? v(d) : v;
      try {
        sessionStorage.setItem('prism.draft', JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  return [draft, setDraft];
}

function Shell() {
  const [route, go] = useHashRoute();
  const [theme, setTheme] = useTheme();
  const [draft, setDraft] = useDraft();
  const { ready, datasets, reports } = useStore();
  const [section, param] = route.split('/');
  const navId = section === 'report' ? 'reports' : section;
  const page = NAV.find((n) => n.id === navId) || NAV[0];

  if (!ready) return <div className="empty">Loading…</div>;

  let body;
  if (section === 'data') body = <Data go={go} setDraft={setDraft} />;
  else if (section === 'reports') body = <ReportsIndex go={go} />;
  else if (section === 'report') body = <Report id={param} go={go} setDraft={setDraft} />;
  else body = <Explore draft={draft} setDraft={setDraft} go={go} />;

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <div className="brand-mark">P</div>
          <div>
            <div className="brand-name">Prism</div>
            <div className="brand-sub">Analytics & reports</div>
          </div>
        </div>
        {NAV.map((n) => (
          <button key={n.id} className="nav-btn" aria-current={n.id === page.id ? 'page' : undefined} onClick={() => go(n.id)}>
            <span className="nav-ico" aria-hidden="true">
              {n.icon}
            </span>
            {n.label}
          </button>
        ))}
        <div className="sidebar-foot">
          <span>
            {datasets.length} datasets · {reports.length} reports
          </span>
          <select className="select" value={theme} onChange={(e) => setTheme(e.target.value)} aria-label="Theme" style={{ background: 'var(--navy-2)', color: '#c9cbe6', border: 0 }}>
            <option value="system">System theme</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>
      </nav>
      <main className="main">
        {section !== 'report' && (
          <header className="page-head">
            <div>
              <h1 className="page-title">{page.title}</h1>
              <p className="page-sub">{page.sub}</p>
            </div>
          </header>
        )}
        {body}
      </main>
    </div>
  );
}

export default function App() {
  const route = window.location.hash.replace(/^#\/?/, '');
  // Shared links render without the workspace (and without local data).
  if (route.startsWith('view/')) return <SharedReport id={route.split('/')[1]} />;
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

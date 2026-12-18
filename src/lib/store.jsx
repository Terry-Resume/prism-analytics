import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import * as db from './db.js';
import { inferSchema, typeRows } from './engine.js';
import { SAMPLES, STUDIO_SOURCES, fetchUrlSource } from './sources.js';

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

const DEFAULT_SETTINGS = {};

/** Reads every studio dataset again, keeping any column types the person changed. */
async function loadStudio(existing = []) {
  const out = [];
  for (const s of STUDIO_SOURCES) {
    const { rows } = await fetchUrlSource(s.source);
    const before = existing.find((d) => d.id === s.id);
    const columns = inferSchema(rows).map((c) => before?.columns.find((o) => o.name === c.name && o.override) || c);
    await db.set(`rows:${s.id}`, rows);
    const now = new Date().toISOString();
    out.push({ ...s, columns, rowCount: rows.length, createdAt: before?.createdAt ?? now, refreshedAt: now });
  }
  return out;
}

export function StoreProvider({ children }) {
  const [ready, setReady] = useState(false);
  const [datasets, setDatasets] = useState([]);
  const [reports, setReports] = useState([]);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const typedCache = useRef(new Map()); // id → { columnsKey, rows }
  const [version, setVersion] = useState(0); // bumps when rows change

  // ── Load ────────────────────────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const meta = await db.get('meta');
      if (meta) {
        const studio = await loadStudio(meta.datasets);
        setDatasets([...studio, ...(meta.datasets || []).filter((d) => !d.id.startsWith('studio:'))]);
        setReports(meta.reports || []);
        setSettings({ ...DEFAULT_SETTINGS, ...(meta.settings || {}) });
      } else {
        // First run: load the samples so every screen has something to show.
        const seeded = await loadStudio();
        for (const s of SAMPLES) {
          const rows = s.build();
          const columns = inferSchema(rows);
          await db.set(`rows:${s.id}`, rows);
          seeded.push({ id: s.id, name: s.name, desc: s.desc, source: { type: 'sample' }, columns, rowCount: rows.length, createdAt: new Date().toISOString(), sample: true });
        }
        setDatasets(seeded);
      }
      setReady(true);
    })();
  }, []);

  // ── Persist metadata whenever it changes ────────────────────────────────
  useEffect(() => {
    if (ready) db.set('meta', { datasets, reports, settings });
  }, [ready, datasets, reports, settings]);

  // ── Datasets ────────────────────────────────────────────────────────────
  const addDataset = useCallback(async ({ name, rows, source, truncated = 0, desc = '' }) => {
    const id = uid('ds');
    const columns = inferSchema(rows);
    await db.set(`rows:${id}`, rows);
    const meta = { id, name, desc, source, columns, rowCount: rows.length, truncated, createdAt: new Date().toISOString(), refreshedAt: new Date().toISOString() };
    setDatasets((d) => [meta, ...d]);
    return meta;
  }, []);

  const removeDataset = useCallback(async (id) => {
    await db.del(`rows:${id}`);
    typedCache.current.delete(id);
    setDatasets((d) => d.filter((x) => x.id !== id));
  }, []);

  const updateDataset = useCallback((id, patch) => {
    typedCache.current.delete(id);
    setDatasets((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    setVersion((v) => v + 1);
  }, []);

  const setColumnType = useCallback(
    (id, name, type) => {
      setDatasets((d) =>
        d.map((x) => (x.id === id ? { ...x, columns: x.columns.map((c) => (c.name === name ? { ...c, type, role: type === "number" ? "measure" : "dimension", override: true } : c)) } : x)),
      );
      typedCache.current.delete(id);
      setVersion((v) => v + 1);
    },
    [],
  );

  const refreshDataset = useCallback(async (id) => {
    const ds = datasets.find((d) => d.id === id);
    if (!ds || ds.source?.type !== 'url') return;
    const { rows, truncated } = await fetchUrlSource(ds.source);
    await db.set(`rows:${id}`, rows);
    // Keep any column-type overrides the user set for columns that still exist.
    const fresh = inferSchema(rows);
    const columns = fresh.map((c) => ds.columns.find((o) => o.name === c.name && o.type !== c.type && o.override) || c);
    typedCache.current.delete(id);
    setDatasets((d) => d.map((x) => (x.id === id ? { ...x, columns, rowCount: rows.length, truncated, refreshedAt: new Date().toISOString(), error: null } : x)));
    setVersion((v) => v + 1);
  }, [datasets]);

  // Typed rows for charts — cached per dataset + schema.
  const getTyped = useCallback(
    async (id) => {
      const ds = datasets.find((d) => d.id === id);
      if (!ds) return null;
      const key = JSON.stringify(ds.columns.map((c) => [c.name, c.type]));
      const hit = typedCache.current.get(id);
      if (hit && hit.key === key) return { columns: ds.columns, rows: hit.rows };
      const raw = (await db.get(`rows:${id}`)) || [];
      const rows = typeRows(raw, ds.columns);
      typedCache.current.set(id, { key, rows });
      return { columns: ds.columns, rows };
    },
    [datasets],
  );

  const getRaw = useCallback(async (id) => (await db.get(`rows:${id}`)) || [], []);

  // ── Reports ─────────────────────────────────────────────────────────────
  const createReport = useCallback((name = 'Untitled report') => {
    const r = { id: uid('rp'), name, description: '', items: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    setReports((x) => [r, ...x]);
    return r;
  }, []);
  const updateReport = useCallback((id, fn) => {
    setReports((x) => x.map((r) => (r.id === id ? { ...(typeof fn === 'function' ? fn(r) : { ...r, ...fn }), updatedAt: new Date().toISOString() } : r)));
  }, []);
  const removeReport = useCallback((id) => setReports((x) => x.filter((r) => r.id !== id)), []);
  const addToReport = useCallback(
    (id, item) => updateReport(id, (r) => ({ ...r, items: [...r.items, { id: uid('it'), width: 'half', ...item }] })),
    [updateReport],
  );

  const value = useMemo(
    () => ({
      ready,
      version,
      datasets,
      reports,
      settings,
      setSettings: (patch) => setSettings((s) => ({ ...s, ...patch })),
      addDataset,
      removeDataset,
      updateDataset,
      setColumnType,
      refreshDataset,
      getTyped,
      getRaw,
      createReport,
      updateReport,
      removeReport,
      addToReport,
    }),
    [ready, version, datasets, reports, settings, addDataset, removeDataset, updateDataset, setColumnType, refreshDataset, getTyped, getRaw, createReport, updateReport, removeReport, addToReport],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// Load typed rows for a dataset id, re-running when the dataset changes.
export function useDataset(id) {
  const { getTyped, datasets, version } = useStore();
  const [state, setState] = useState({ loading: true, columns: [], rows: [] });
  const meta = datasets.find((d) => d.id === id);
  useEffect(() => {
    let live = true;
    if (!id) {
      setState({ loading: false, columns: [], rows: [] });
      return undefined;
    }
    setState((s) => ({ ...s, loading: true }));
    getTyped(id).then((r) => live && setState({ loading: false, columns: r?.columns || [], rows: r?.rows || [] }));
    return () => {
      live = false;
    };
  }, [id, getTyped, version, meta?.refreshedAt, meta?.columns]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, meta };
}

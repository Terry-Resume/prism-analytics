// /api/reports — shared report snapshots.
//
//   POST { name, description, range, items: [...] }        → { id, editToken }
//   POST { id, editToken, ...same }                         → overwrite (same link)
//   GET  ?id=abc123                                          → snapshot (read-only)
//
// A snapshot carries each chart's aggregated rows, so people opening the
// link never need the underlying dataset. The editToken is returned once and
// kept in the creator's browser; without it nobody else can overwrite a link.

import crypto from 'node:crypto';
import { cors, readBody } from './_lib/http.js';
import { backend, getJSON, setJSON } from './_lib/store.js';
import { rateLimit, sameOrigin } from './_lib/guard.js';

const MAX_BYTES = 900_000; // Upstash's request limit is 1 MB
const ID_RE = /^[a-z0-9]{10}$/;

export default async function handler(req, res) {
  if (cors(req, res)) return;
  try {
    if (req.method === 'GET') {
      const id = String(req.query?.id || '');
      if (!ID_RE.test(id)) return res.status(400).json({ error: 'Invalid report id' });
      const doc = await getJSON(`report:${id}`);
      if (!doc) return res.status(404).json({ error: 'Report not found' });
      const { editToken, ...pub } = doc; // eslint-disable-line no-unused-vars
      res.setHeader('Cache-Control', 'no-store');
      return res.status(200).json(pub);
    }

    if (req.method === 'POST') {
      if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin publishing is not allowed' });
      if (!rateLimit(req, 'share', 20)) return res.status(429).json({ error: 'Too many shares — wait a minute' });
      const body = await readBody(req);
      if (!Array.isArray(body.items) || !body.name) return res.status(400).json({ error: 'name and items are required' });
      const size = Buffer.byteLength(JSON.stringify(body));
      if (size > MAX_BYTES) return res.status(413).json({ error: `Report is too large to share (${Math.round(size / 1024)} KB). Remove a scatter plot or large table and try again.` });

      let id = ID_RE.test(body.id || '') ? body.id : null;
      let editToken = body.editToken;
      if (id) {
        const existing = await getJSON(`report:${id}`);
        if (!existing || !editToken || existing.editToken !== editToken) id = null; // not yours → new link
      }
      if (!id) {
        id = crypto.randomBytes(8).toString('hex').replace(/[^a-z0-9]/g, '').slice(0, 10).padEnd(10, '0');
        editToken = crypto.randomBytes(18).toString('base64url');
      }
      const doc = {
        id,
        editToken,
        name: String(body.name).slice(0, 200),
        description: String(body.description || '').slice(0, 500),
        range: String(body.range || 'all'),
        items: body.items.slice(0, 40).map(({ snapshot, ...it }) => ({ ...it, snapshot })),
        generatedAt: body.generatedAt || new Date().toISOString(),
        sharedAt: new Date().toISOString(),
      };
      await setJSON(`report:${id}`, doc);
      return res.status(200).json({ id, editToken, backend });
    }

    res.setHeader('Allow', 'GET,POST,OPTIONS');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}

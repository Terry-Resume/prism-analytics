// Serves the Vercel functions in /api during `npm run dev`, so the app and its
// API run together locally without the Vercel CLI. Production uses Vercel's
// own runtime; this file is dev-only.
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';

export default function vercelApiDev() {
  return {
    name: 'vercel-api-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url.startsWith('/api/')) return next();
        const url = new URL(req.url, 'http://localhost');
        const name = url.pathname.replace(/^\/api\//, '').replace(/\/$/, '');
        const file = path.resolve(server.config.root, 'api', `${name}.js`);
        if (name.startsWith('_') || !fs.existsSync(file)) return next();
        try {
          const mod = await server.ssrLoadModule(pathToFileURL(file).href);
          req.query = Object.fromEntries(url.searchParams);
          res.status = (code) => ((res.statusCode = code), res);
          res.json = (obj) => {
            if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify(obj));
            return res;
          };
          res.send = (body) => (res.end(typeof body === 'string' ? body : JSON.stringify(body)), res);
          await mod.default(req, res);
        } catch (e) {
          server.config.logger.error(e.stack || String(e));
          res.statusCode = 500;
          res.end(JSON.stringify({ error: e.message }));
        }
      });
    },
  };
}

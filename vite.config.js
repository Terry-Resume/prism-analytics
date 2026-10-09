import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import vercelApiDev from './vite-api-dev.js';

export default defineConfig(({ mode }) => {
  // Make .env.local values visible to the /api functions in dev.
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return {
    plugins: [react(), vercelApiDev()],
    server: { port: 5173 },
    build: {
      chunkSizeWarningLimit: 900,
      rolldownOptions: { output: { advancedChunks: { groups: [{ name: 'charts', test: /recharts|d3-|victory/ }] } } },
    },
  };
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';

const shared = fileURLToPath(new URL('../shared', import.meta.url));
// STACKBREAKER's page calls /stackbreaker-api/* same-origin; Express (:5000) forwards it to the C++ server (SPEC §7.11).
// The EmulatorJS player (an iframe) reads ROM status and streams ROMs same-origin from /api/arcade/* (SPEC §7.12).
// The live SSE stream is same-origin too (SPEC §7.14); the proxy pipes it chunk by chunk, so nothing is buffered.
const proxy = { '/stackbreaker-api': 'http://localhost:5000', '/api/arcade': 'http://localhost:5000', '/api/events': 'http://localhost:5000' };
// Cross-origin isolation: SharedArrayBuffer for the threaded PSP core. credentialless keeps TMDB/RAWG posters loading.
const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'credentialless',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

// Each STACKBREAKER sync renames its hashed chunks: a cached entry page would keep loading the old build (SPEC §7.11).
// Only the entry is no-store; the hashed chunks stay cacheable.
const noStoreEntry = (req, res, next) => {
  if (/^\/arcade\/stackbreaker\/(index\.html)?(\?|$)/.test(req.url)) res.setHeader('Cache-Control', 'no-store');
  next();
};
const stackbreakerNoStore = {
  name: 'stackbreaker-no-store',
  configureServer: (server) => void server.middlewares.use(noStoreEntry),
  configurePreviewServer: (server) => void server.middlewares.use(noStoreEntry),
};

export default defineConfig({
  plugins: [react(), tailwindcss(), stackbreakerNoStore],
  resolve: { alias: { '@shared': shared } },
  // The API's CORS allows exactly CLIENT_URL (http://localhost:5173), so dev and preview both serve there.
  server: { port: 5173, strictPort: true, fs: { allow: ['..'] }, proxy, headers },
  preview: { port: 5173, strictPort: true, proxy, headers },
  build: { target: 'es2022' },
});

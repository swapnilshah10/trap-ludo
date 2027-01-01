import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

// TRAP_SERVER points the dev proxy at another game server, e.g. 127.0.0.1:5092.
export default defineConfig(({ mode }) => {
  const server = loadEnv(mode, '.', 'TRAP_').TRAP_SERVER ?? '127.0.0.1:5090';
  return {
    base: './',
    plugins: [react()],
    // Fonts stay files: the server's Content-Security-Policy allows none in data URLs.
    build: { assetsInlineLimit: (file) => (/\.(woff2?|wasm)$/.test(file) ? false : undefined) },
    server: { proxy: { '/ws': { target: `ws://${server}`, ws: true }, '/api': `http://${server}` } },
  };
});

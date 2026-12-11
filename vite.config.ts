import { defineConfig } from 'vite';
import { pwa } from './build/pwa-plugin';

// Relative paths, so the same build works at any address.
export default defineConfig({
  base: './',
  plugins: [pwa('falling-floor')],
  server: { host: '127.0.0.1', port: 5951, strictPort: true },
});

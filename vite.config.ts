import { defineConfig } from 'vite';

// base: './' ensures the built app works cleanly on both GitHub Pages subpaths and Vercel root.
export default defineConfig({
  base: './',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
  server: {
    port: 5173,
    host: true,
  },
});

import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsInlineLimit: 0,
  },
  server: {
    host: '127.0.0.1',
    port: 5180,
    watch: {
      // Source art is kept here untouched. OneDrive locks files in it now and
      // then, and Vite's watcher crashes the dev server on a locked file.
      ignored: ['**/viveks res/**'],
    },
  },
});

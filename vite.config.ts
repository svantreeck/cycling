/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build works under GitHub Pages' /cycling/ subpath (or any host).
  base: './',
  // three.js and the 3D world (~1.5 MB, 465 kB zipped) are their own chunks, loaded after the page: the rider with the first avatar, the world once the page is idle or the Ride tab opens
  // graphics-test.html is a page of its own, which nothing links to (src/ride3d/graphicsTest.ts)
  build: { chunkSizeWarningLimit: 1100, rolldownOptions: { input: ['index.html', 'graphics-test.html'] } },
  // the set-up is the first thing the app does too (main.tsx); whole worlds are built in some tests, which takes a slow machine a while
  test: { globals: true, environment: 'node', setupFiles: ['src/fastArrays.ts'], testTimeout: 30_000 },
});

/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** three.js can draw with WebGL 2 as well, which we never have it do (src/ride3d/renderer.ts). Without this, everyone would download that. */
const withoutWebGL: Plugin = {
  name: 'without-webgl',
  apply: 'build',
  transform: {
    filter: { id: /three\.webgpu\.js$/ },
    handler(code) {
      const out = code.replace('BackendClass = WebGLBackend;', '').replace('return new WebGLBackend( parameters );', '');
      if (/(new|=) WebGLBackend\b/.test(out)) this.error('three.js has changed: see vite.config.ts');
      return { code: out, map: null };
    },
  },
};

export default defineConfig({
  plugins: [react(), withoutWebGL],
  // Relative asset paths so the build works under GitHub Pages' /cycling/ subpath (or any host).
  base: './',
  // three.js and the 3D world (~2 MB, 690 kB zipped) are their own chunks, loaded after the page: first what draws the rider on Home, and once they're there the world, which is built behind it (src/worldAhead.ts)
  // graphics-test.html is a page of its own, which nothing links to (src/ride3d/graphicsTest.ts)
  build: { chunkSizeWarningLimit: 1100, rolldownOptions: { input: ['index.html', 'graphics-test.html'] } },
  // the set-up is the first thing the app does too (main.tsx); whole worlds are built in some tests, which takes a slow machine a while
  // styles are empty in tests, but for the one that reads them (src/components/styles.test.ts); others have memory cleaned up, to see what's still there (src/ride3d/handover.test.ts)
  test: { globals: true, environment: 'node', execArgv: ['--expose-gc'], setupFiles: ['src/fastArrays.ts'], testTimeout: 30_000, hookTimeout: 30_000, css: { include: /\.css\?raw/ } },
});

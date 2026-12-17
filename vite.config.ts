/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths so the build works under GitHub Pages' /cycling/ subpath (or any host).
  base: './',
  // three.js (~560 kB) is its own chunk, loaded only when the Ride tab first opens
  build: { chunkSizeWarningLimit: 600 },
  test: { globals: true, environment: 'node' },
});

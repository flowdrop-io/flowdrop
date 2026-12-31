/**
 * Builds `src/lib/engine/headless.ts` into one file that runs without imports,
 * DOM or Node (`pnpm run build:headless`). Not part of the published package.
 */

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

export default defineConfig({
  publicDir: false,
  resolve: { alias: { $lib: fileURLToPath(new URL('./src/lib', import.meta.url)) } },
  build: {
    target: 'es2020',
    outDir: 'build/headless',
    lib: {
      entry: 'src/lib/engine/headless.ts',
      formats: ['iife'],
      name: 'FlowDropEngine',
      fileName: () => 'flowdrop-engine.js'
    }
  }
});

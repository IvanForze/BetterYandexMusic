import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { build } from 'vite';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(appRoot, 'dist');
const isWatch = process.argv.includes('--watch');

async function buildScript(name: string, entry: string, globalName: string) {
  await build({
    root: appRoot,
    configFile: false,
    plugins: [preact()],
    define: {
      'process.env.NODE_ENV': JSON.stringify('production'),
    },
    build: {
      outDir,
      emptyOutDir: false,
      sourcemap: false,
      minify: 'esbuild',
      watch: isWatch ? {} : null,
      lib: {
        entry: path.join(appRoot, entry),
        name: globalName,
        formats: ['iife'],
        fileName: () => `${name}.js`,
      },
      rollupOptions: {
        output: {
          extend: false,
          inlineDynamicImports: true,
        },
      },
    },
  });
}

async function buildAll() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Popup HTML + Preact app
  await build({
    root: appRoot,
    configFile: false,
    base: './',
    plugins: [preact()],
    build: {
      outDir,
      emptyOutDir: false,
      rollupOptions: {
        input: {
          popup: path.join(appRoot, 'popup.html'),
        },
      },
    },
  });

  // 2. Self-contained MV3 scripts (no chunk splitting required)
  await buildScript('background', 'src/background.ts', 'BymExtensionBackground');
  await buildScript('isolated', 'src/isolated.ts', 'BymExtensionIsolated');
  await buildScript('main', 'src/main.ts', 'BymExtensionMain');

  // 3. Copy MV3 manifest
  fs.copyFileSync(path.join(appRoot, 'manifest.json'), path.join(outDir, 'manifest.json'));
  console.log(`[BYM Extension] Built -> ${outDir}`);
}

buildAll().catch((err) => {
  console.error(err);
  process.exit(1);
});

import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { build } from 'vite';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(appRoot, 'dist');
const installerAssetsDir = path.resolve(appRoot, '../installer/assets');

const nodeExternals = [
  'electron',
  'bufferutil',
  'utf-8-validate',
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
];

async function buildElectronBundles() {
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  // 1. Page context bundle (Browser IIFE, runs inside Yandex Music window)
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
      minify: 'esbuild',
      lib: {
        entry: path.join(appRoot, 'src/page.ts'),
        name: 'BymElectronPage',
        formats: ['iife'],
        fileName: () => 'bym-page.js',
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 2. Preload context bundle (Node CJS, loaded via require() in Yandex Music preload.js)
  await build({
    root: appRoot,
    configFile: false,
    ssr: {
      // The preload is copied into Yandex Music without this workspace's node_modules.
      noExternal: true,
      external: nodeExternals,
    },
    build: {
      outDir,
      emptyOutDir: false,
      minify: 'esbuild',
      ssr: true,
      lib: {
        entry: path.join(appRoot, 'src/preload.ts'),
        formats: ['cjs'],
        fileName: () => 'bym-preload.cjs',
      },
      rollupOptions: {
        external: nodeExternals,
        output: {
          entryFileNames: 'bym-preload.cjs',
          inlineDynamicImports: true,
        },
      },
    },
  });

  // Sync compiled assets into installer/assets for packaging
  fs.mkdirSync(installerAssetsDir, { recursive: true });
  fs.copyFileSync(path.join(outDir, 'bym-page.js'), path.join(installerAssetsDir, 'bym-page.js'));
  fs.copyFileSync(
    path.join(outDir, 'bym-preload.cjs'),
    path.join(installerAssetsDir, 'bym-preload.cjs'),
  );

  console.log(`[BYM Electron] Built -> ${outDir} (and synced to ${installerAssetsDir})`);
}

buildElectronBundles().catch((err) => {
  console.error(err);
  process.exit(1);
});

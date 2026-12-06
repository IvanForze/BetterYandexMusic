import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import preact from '@preact/preset-vite';
import { build } from 'vite';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(appRoot, 'dist');

const nodeExternals = [
  'electron',
  'original-fs',
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
];

async function buildInstaller() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  // 1. Preact renderer app
  await build({
    root: appRoot,
    configFile: false,
    base: './',
    plugins: [preact()],
    build: {
      outDir: path.join(distDir, 'renderer'),
      emptyOutDir: true,
    },
  });

  // 2. Electron Main process (bundles @bym/patcher, @electron/asar & @electron/fuses into dist/main.cjs)
  await build({
    root: appRoot,
    configFile: false,
    ssr: {
      noExternal: true,
    },
    build: {
      outDir: distDir,
      emptyOutDir: false,
      ssr: true,
      minify: 'esbuild',
      lib: {
        entry: path.join(appRoot, 'src/main.ts'),
        formats: ['cjs'],
        fileName: () => 'main.cjs',
      },
      rollupOptions: {
        external: nodeExternals,
        output: {
          entryFileNames: 'main.cjs',
          inlineDynamicImports: true,
        },
      },
    },
  });

  // 3. Electron Preload script
  await build({
    root: appRoot,
    configFile: false,
    build: {
      outDir: distDir,
      emptyOutDir: false,
      ssr: true,
      minify: 'esbuild',
      lib: {
        entry: path.join(appRoot, 'src/preload.ts'),
        formats: ['cjs'],
        fileName: () => 'preload.cjs',
      },
      rollupOptions: {
        external: nodeExternals,
        output: {
          entryFileNames: 'preload.cjs',
          inlineDynamicImports: true,
        },
      },
    },
  });

  console.log(`[BYM Installer] Built -> ${distDir}`);
}

buildInstaller().catch((err) => {
  console.error(err);
  process.exit(1);
});

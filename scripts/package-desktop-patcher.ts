import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { build } from 'vite';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const electronDistDir = path.join(repoRoot, 'apps/electron/dist');
const stagingDir = path.join(repoRoot, 'release/.desktop-patcher-staging');
const releaseDir = path.join(repoRoot, 'release');
const outputZipPath = path.join(releaseDir, 'BetterYandexMusic-desktop-patcher.zip');

const nodeExternals = [...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = (CRC_TABLE[(crc ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipEntrySpec {
  name: string;
  data: Buffer;
  executable?: boolean;
}

function buildZip(entries: readonly ZipEntrySpec[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = zlib.deflateRawSync(entry.data, { level: 9 });
    const checksum = crc32(entry.data);
    const unixMode = entry.executable ? 0o100755 : 0o100644;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE((3 << 8) | 20, 4); // Unix creator for executable permissions
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE((unixMode << 16) >>> 0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDirSize = centralParts.reduce((acc, part) => acc + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDirSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, ...centralParts, eocd]);
}

async function main(): Promise<void> {
  const pageBundle = path.join(electronDistDir, 'bym-page.js');
  const preloadBundle = path.join(electronDistDir, 'bym-preload.cjs');
  if (!fs.existsSync(pageBundle) || !fs.existsSync(preloadBundle)) {
    console.error('[BYM] Electron bundles not found. Run `pnpm build:electron` first.');
    process.exit(1);
  }

  fs.rmSync(stagingDir, { recursive: true, force: true });
  fs.mkdirSync(stagingDir, { recursive: true });

  // Build self-contained CLI patcher (`patch.cjs`) with @electron/asar and @electron/fuses bundled
  await build({
    root: path.join(repoRoot, 'packages/patcher'),
    configFile: false,
    resolve: {
      alias: {
        // Plain Node.js has no Electron `original-fs` module; regular `node:fs` is unpatched
        'original-fs': 'node:fs',
      },
    },
    ssr: {
      noExternal: true,
    },
    build: {
      outDir: stagingDir,
      emptyOutDir: true,
      ssr: true,
      minify: 'esbuild',
      lib: {
        entry: path.join(repoRoot, 'packages/patcher/src/cli.ts'),
        formats: ['cjs'],
        fileName: () => 'patch.cjs',
      },
      rollupOptions: {
        external: nodeExternals,
        output: {
          entryFileNames: 'patch.cjs',
          inlineDynamicImports: true,
        },
      },
    },
  });

  const patchSh = `#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
node "$SCRIPT_DIR/patch.cjs" install
`;

  const unpatchSh = `#!/usr/bin/env bash
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
node "$SCRIPT_DIR/patch.cjs" uninstall
`;

  const patchBat = `@echo off\r\nchcp 65001 >NUL\r\nnode "%~dp0patch.cjs" install\r\npause\r\n`;
  const unpatchBat = `@echo off\r\nchcp 65001 >NUL\r\nnode "%~dp0patch.cjs" uninstall\r\npause\r\n`;

  const readmeTxt = `BetterYandexMusic Desktop Patcher (CLI)
=======================================

Требуется установленный Node.js 18+ (npm install НЕ нужен).

Установка патча:
- Windows: запустите patch.bat
- macOS / Linux: ./patch.sh  (или: node patch.cjs install)

Удаление патча (восстановление из резервной копии):
- Windows: запустите unpatch.bat
- macOS / Linux: ./unpatch.sh  (или: node patch.cjs uninstall)
`;

  const entries: ZipEntrySpec[] = [
    { name: 'patch.cjs', data: fs.readFileSync(path.join(stagingDir, 'patch.cjs')) },
    { name: 'bym-page.js', data: fs.readFileSync(pageBundle) },
    { name: 'bym-preload.cjs', data: fs.readFileSync(preloadBundle) },
    { name: 'patch.sh', data: Buffer.from(patchSh, 'utf8'), executable: true },
    { name: 'unpatch.sh', data: Buffer.from(unpatchSh, 'utf8'), executable: true },
    { name: 'patch.bat', data: Buffer.from(patchBat, 'utf8') },
    { name: 'unpatch.bat', data: Buffer.from(unpatchBat, 'utf8') },
    { name: 'README.txt', data: Buffer.from(readmeTxt, 'utf8') },
  ];

  fs.mkdirSync(releaseDir, { recursive: true });
  const zipBuf = buildZip(entries);
  fs.writeFileSync(outputZipPath, zipBuf);
  fs.rmSync(stagingDir, { recursive: true, force: true });

  console.log(
    `[BYM] Packaged Desktop CLI Patcher (${entries.length} files, ${(zipBuf.length / 1024).toFixed(1)} kB) -> ${outputZipPath}`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

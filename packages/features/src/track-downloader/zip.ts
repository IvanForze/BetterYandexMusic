export interface ZipEntryInput {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Computes IEEE 802.3 CRC-32 checksum over raw bytes.
 */
export function computeCrc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    const tableVal = CRC32_TABLE[(crc ^ (data[i] ?? 0)) & 0xff] ?? 0;
    crc = (crc >>> 8) ^ tableVal;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function replaceControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f ? '_' : input[i];
  }
  return out;
}

/**
 * Prevents Zip Slip traversal by flattening path separators and stripping leading slashes / `..`.
 */
export function sanitizeZipEntryName(rawName: string): string {
  const normalized = replaceControlChars(
    rawName
      .replace(/\\/g, '/')
      .split('/')
      .filter((seg) => seg !== '' && seg !== '.' && seg !== '..')
      .join('_'),
  ).trim();

  return normalized || 'track.bin';
}

interface CentralDirEntry {
  nameBytes: Uint8Array;
  crc: number;
  size: number;
  offset: number;
  dosTime: number;
  dosDate: number;
}

/**
 * Builds a valid PKZIP archive in Store mode (method 0, UTF-8 filenames) with zero dependencies.
 */
export function createZipBytes(files: ReadonlyArray<ZipEntryInput>, now = new Date()): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const centralDirEntries: CentralDirEntry[] = [];
  let currentOffset = 0;

  const year = Math.max(1980, now.getFullYear());
  const dosTime =
    ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff;
  const dosDate = (((year - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  const usedNames = new Set<string>();

  for (const file of files) {
    let safeName = sanitizeZipEntryName(file.name);
    if (usedNames.has(safeName)) {
      const dotIdx = safeName.lastIndexOf('.');
      const stem = dotIdx > 0 ? safeName.slice(0, dotIdx) : safeName;
      const suffix = dotIdx > 0 ? safeName.slice(dotIdx) : '';
      let counter = 2;
      while (usedNames.has(`${stem} (${counter})${suffix}`)) {
        counter++;
      }
      safeName = `${stem} (${counter})${suffix}`;
    }
    usedNames.add(safeName);

    const nameBytes = encoder.encode(safeName);
    const dataBytes = file.data;
    const crc = computeCrc32(dataBytes);
    const size = dataBytes.length;

    // 1. Local File Header (30 bytes)
    const localHeader = new Uint8Array(30);
    const lhView = new DataView(localHeader.buffer);
    lhView.setUint32(0, 0x04034b50, true); // Signature
    lhView.setUint16(4, 20, true); // Version needed (2.0)
    lhView.setUint16(6, 0x0800, true); // Bit 11 = UTF-8 filename
    lhView.setUint16(8, 0, true); // Compression = Store
    lhView.setUint16(10, dosTime, true);
    lhView.setUint16(12, dosDate, true);
    lhView.setUint32(14, crc, true);
    lhView.setUint32(18, size, true);
    lhView.setUint32(22, size, true);
    lhView.setUint16(26, nameBytes.length, true);
    lhView.setUint16(28, 0, true);

    chunks.push(localHeader, nameBytes, dataBytes);
    centralDirEntries.push({
      nameBytes,
      crc,
      size,
      offset: currentOffset,
      dosTime,
      dosDate,
    });
    currentOffset += 30 + nameBytes.length + size;
  }

  const centralDirStart = currentOffset;
  let centralDirSize = 0;

  // 2. Central Directory Headers (46 bytes + filename each)
  for (const entry of centralDirEntries) {
    const cdHeader = new Uint8Array(46);
    const cdView = new DataView(cdHeader.buffer);
    cdView.setUint32(0, 0x02014b50, true);
    cdView.setUint16(4, 20, true);
    cdView.setUint16(6, 20, true);
    cdView.setUint16(8, 0x0800, true);
    cdView.setUint16(10, 0, true);
    cdView.setUint16(12, entry.dosTime, true);
    cdView.setUint16(14, entry.dosDate, true);
    cdView.setUint32(16, entry.crc, true);
    cdView.setUint32(20, entry.size, true);
    cdView.setUint32(24, entry.size, true);
    cdView.setUint16(28, entry.nameBytes.length, true);
    cdView.setUint16(30, 0, true);
    cdView.setUint16(32, 0, true);
    cdView.setUint16(34, 0, true);
    cdView.setUint16(36, 0, true);
    cdView.setUint32(38, 0, true);
    cdView.setUint32(42, entry.offset, true);

    chunks.push(cdHeader, entry.nameBytes);
    centralDirSize += 46 + entry.nameBytes.length;
  }

  // 3. End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const eocdView = new DataView(eocd.buffer);
  eocdView.setUint32(0, 0x06054b50, true);
  eocdView.setUint16(4, 0, true);
  eocdView.setUint16(6, 0, true);
  eocdView.setUint16(8, centralDirEntries.length, true);
  eocdView.setUint16(10, centralDirEntries.length, true);
  eocdView.setUint32(12, centralDirSize, true);
  eocdView.setUint32(16, centralDirStart, true);
  eocdView.setUint16(20, 0, true);

  chunks.push(eocd);

  let totalLength = 0;
  for (const chunk of chunks) totalLength += chunk.length;
  const output = new Uint8Array(totalLength);
  let writeOffset = 0;
  for (const chunk of chunks) {
    output.set(chunk, writeOffset);
    writeOffset += chunk.length;
  }
  return output;
}

export function createZipBlob(files: ReadonlyArray<ZipEntryInput>, now = new Date()): Blob {
  const bytes = createZipBytes(files, now);
  return new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' });
}

export function triggerBlobDownload(blob: Blob, fileName: string, revokeDelayMs = 15_000): void {
  const blobUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  window.setTimeout(() => {
    anchor.remove();
    URL.revokeObjectURL(blobUrl);
  }, revokeDelayMs);
}

/**
 * Pure binary helpers for SoundCloud import:
 * - Base64 <-> Uint8Array conversion (chunked, safe for multi-megabyte MP3 buffers)
 * - ID3v2.3 tag builder (TIT2 title, TPE1 artist, APIC front cover)
 * - RFC 7578 multipart/form-data builder for Yandex Music UGC upload
 */

export function encodeBytesToBase64(bytes: Uint8Array): string {
  const CHUNK_SIZE = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, bytes.length));
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function stringToUtf16LeWithBom(str: string): Uint8Array {
  const uint8 = new Uint8Array(2 + str.length * 2);
  uint8[0] = 0xff;
  uint8[1] = 0xfe;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    uint8[2 + i * 2] = code & 0xff;
    uint8[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return uint8;
}

function encodeUint32(val: number): [number, number, number, number] {
  return [(val >>> 24) & 0xff, (val >>> 16) & 0xff, (val >>> 8) & 0xff, val & 0xff];
}

export function encodeSynchsafe(size: number): [number, number, number, number] {
  return [(size >>> 21) & 0x7f, (size >>> 14) & 0x7f, (size >>> 7) & 0x7f, size & 0x7f];
}

function makeTextFrame(id: string, text: string): Uint8Array {
  const utf16Data = stringToUtf16LeWithBom(text);
  const content = new Uint8Array(1 + utf16Data.length);
  content[0] = 1; // UTF-16 with BOM
  content.set(utf16Data, 1);

  const header = new Uint8Array(10);
  for (let i = 0; i < 4; i++) {
    header[i] = id.charCodeAt(i);
  }
  header.set(encodeUint32(content.length), 4);

  const frame = new Uint8Array(header.length + content.length);
  frame.set(header, 0);
  frame.set(content, header.length);
  return frame;
}

function makeApicFrame(imageBytes: Uint8Array, mimeType = 'image/jpeg'): Uint8Array {
  const mimeBytes = new TextEncoder().encode(mimeType);
  const contentHeaderSize = 1 + mimeBytes.length + 1 + 1 + 1;
  const content = new Uint8Array(contentHeaderSize + imageBytes.length);

  let offset = 0;
  content[offset++] = 0; // ISO-8859-1 encoding for MIME/Description
  content.set(mimeBytes, offset);
  offset += mimeBytes.length;
  content[offset++] = 0; // null terminator for MIME
  content[offset++] = 3; // Picture type: Front cover
  content[offset++] = 0; // Empty description, null-terminated
  content.set(imageBytes, offset);

  const header = new Uint8Array(10);
  header[0] = 0x41; // 'A'
  header[1] = 0x50; // 'P'
  header[2] = 0x49; // 'I'
  header[3] = 0x43; // 'C'
  header.set(encodeUint32(content.length), 4);

  const frame = new Uint8Array(header.length + content.length);
  frame.set(header, 0);
  frame.set(content, header.length);
  return frame;
}

export function generateId3v23Tag(
  title?: string,
  artist?: string,
  imageBytes?: Uint8Array | null,
  mimeType = 'image/jpeg',
): Uint8Array {
  const frames: Uint8Array[] = [];
  if (title) frames.push(makeTextFrame('TIT2', title));
  if (artist) frames.push(makeTextFrame('TPE1', artist));
  if (imageBytes && imageBytes.length > 0) {
    frames.push(makeApicFrame(imageBytes, mimeType));
  }

  let totalSize = 0;
  for (const frame of frames) {
    totalSize += frame.length;
  }

  const header = new Uint8Array(10);
  header[0] = 0x49; // 'I'
  header[1] = 0x44; // 'D'
  header[2] = 0x33; // '3'
  header[3] = 3; // ID3v2.3
  header[4] = 0;
  header[5] = 0;
  header.set(encodeSynchsafe(totalSize), 6);

  const tag = new Uint8Array(10 + totalSize);
  tag.set(header, 0);
  let offset = 10;
  for (const frame of frames) {
    tag.set(frame, offset);
    offset += frame.length;
  }
  return tag;
}

export function stripExistingId3v2Tag(audioBytes: Uint8Array): Uint8Array {
  if (
    audioBytes.length >= 10 &&
    audioBytes[0] === 0x49 && // 'I'
    audioBytes[1] === 0x44 && // 'D'
    audioBytes[2] === 0x33 // '3'
  ) {
    const flags = audioBytes[5] ?? 0;
    const tagSize =
      (((audioBytes[6] ?? 0) & 0x7f) << 21) |
      (((audioBytes[7] ?? 0) & 0x7f) << 14) |
      (((audioBytes[8] ?? 0) & 0x7f) << 7) |
      ((audioBytes[9] ?? 0) & 0x7f);
    const hasFooter = (flags & 0x10) !== 0;
    const totalTagBytes = 10 + tagSize + (hasFooter ? 10 : 0);
    if (totalTagBytes > 10 && totalTagBytes < audioBytes.length) {
      return audioBytes.subarray(totalTagBytes);
    }
  }
  return audioBytes;
}

export function prependId3Tag(
  audioBytes: Uint8Array,
  title?: string,
  artist?: string,
  imageBytes?: Uint8Array | null,
  mimeType = 'image/jpeg',
): Uint8Array {
  const cleanAudio = stripExistingId3v2Tag(audioBytes);
  const id3Tag = generateId3v23Tag(title, artist, imageBytes, mimeType);
  const combined = new Uint8Array(id3Tag.length + cleanAudio.length);
  combined.set(id3Tag, 0);
  combined.set(cleanAudio, id3Tag.length);
  return combined;
}

// --- MP4 / M4A (ISO BMFF) iTunes Metadata Writer (©nam, ©ART, covr) ---

function makeMp4Box(
  typeBytes: [number, number, number, number],
  ...payloads: Uint8Array[]
): Uint8Array {
  let payloadSize = 0;
  for (const p of payloads) payloadSize += p.length;
  const totalSize = 8 + payloadSize;
  const out = new Uint8Array(totalSize);
  out.set(encodeUint32(totalSize), 0);
  out[4] = typeBytes[0];
  out[5] = typeBytes[1];
  out[6] = typeBytes[2];
  out[7] = typeBytes[3];
  let offset = 8;
  for (const p of payloads) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function makeMp4DataBox(dataType: number, payload: Uint8Array): Uint8Array {
  const header = new Uint8Array(8);
  header.set(encodeUint32(dataType), 0);
  // locale (4 zero bytes) at offset 4..7
  return makeMp4Box([0x64, 0x61, 0x74, 0x61], header, payload); // 'data'
}

interface Mp4BoxSlice {
  start: number;
  size: number;
  type: string;
}

function readBoxType(bytes: Uint8Array, pos: number): string {
  return String.fromCharCode(
    bytes[pos + 4] ?? 0,
    bytes[pos + 5] ?? 0,
    bytes[pos + 6] ?? 0,
    bytes[pos + 7] ?? 0,
  );
}

function findChildBox(
  bytes: Uint8Array,
  start: number,
  end: number,
  targetType: string,
): Mp4BoxSlice | null {
  let pos = start;
  while (pos + 8 <= end) {
    const size = readUint32BE(bytes, pos);
    if (size < 8 || pos + size > end) break;
    const type = readBoxType(bytes, pos);
    if (type === targetType) {
      return { start: pos, size, type };
    }
    pos += size;
  }
  return null;
}

function extractExistingIlstItems(
  bytes: Uint8Array,
  udtaBox: Mp4BoxSlice,
): { types: Set<string>; items: Uint8Array[] } {
  const types = new Set<string>();
  const items: Uint8Array[] = [];
  const metaBox = findChildBox(bytes, udtaBox.start + 8, udtaBox.start + udtaBox.size, 'meta');
  if (!metaBox || metaBox.size < 12) return { types, items };

  const ilstBox = findChildBox(bytes, metaBox.start + 12, metaBox.start + metaBox.size, 'ilst');
  if (!ilstBox) return { types, items };

  let pos = ilstBox.start + 8;
  const end = ilstBox.start + ilstBox.size;
  while (pos + 8 <= end) {
    const size = readUint32BE(bytes, pos);
    if (size < 8 || pos + size > end) break;
    const type = readBoxType(bytes, pos);
    types.add(type);
    items.push(bytes.slice(pos, pos + size));
    pos += size;
  }
  return { types, items };
}

function buildMp4UdtaBox(
  title?: string,
  artist?: string,
  imageBytes?: Uint8Array | null,
  mimeType = 'image/jpeg',
  existingIlst?: { types: Set<string>; items: Uint8Array[] },
): Uint8Array | null {
  const encoder = new TextEncoder();
  const ilstItems: Uint8Array[] = [];
  const existingTypes = existingIlst?.types ?? new Set<string>();

  if (existingIlst) {
    for (const item of existingIlst.items) {
      const type = readBoxType(item, 0);
      // Replace existing covr only if we are supplying fresh cover art
      if (type === 'covr' && imageBytes && imageBytes.length > 0) continue;
      ilstItems.push(item);
    }
  }

  // Preserve existing ©nam / ©ART from official distributor files (e.g. multi-artist credits)
  if (title && !existingTypes.has('\xa9nam')) {
    // '©nam' (0xA9, 'n', 'a', 'm'), data type 1 = UTF-8
    ilstItems.push(makeMp4Box([0xa9, 0x6e, 0x61, 0x6d], makeMp4DataBox(1, encoder.encode(title))));
  }
  if (artist && !existingTypes.has('\xa9ART')) {
    // '©ART' (0xA9, 'A', 'R', 'T'), data type 1 = UTF-8
    ilstItems.push(makeMp4Box([0xa9, 0x41, 0x52, 0x54], makeMp4DataBox(1, encoder.encode(artist))));
  }
  if (imageBytes && imageBytes.length > 0) {
    // 'covr', data type 14 = PNG, 13 = JPEG
    const isPng =
      mimeType.toLowerCase().includes('png') ||
      (imageBytes.length >= 4 &&
        imageBytes[0] === 0x89 &&
        imageBytes[1] === 0x50 &&
        imageBytes[2] === 0x4e &&
        imageBytes[3] === 0x47);
    ilstItems.push(
      makeMp4Box([0x63, 0x6f, 0x76, 0x72], makeMp4DataBox(isPng ? 14 : 13, imageBytes)),
    );
  }

  if (ilstItems.length === 0) return null;

  // hdlr FullBox for iTunes metadata ('mdir' / 'appl')
  const hdlrPayload = new Uint8Array(25);
  hdlrPayload.set([0x6d, 0x64, 0x69, 0x72], 8); // 'mdir'
  hdlrPayload.set([0x61, 0x70, 0x70, 0x6c], 12); // 'appl'
  const hdlrBox = makeMp4Box([0x68, 0x64, 0x6c, 0x72], hdlrPayload); // 'hdlr'

  const ilstBox = makeMp4Box([0x69, 0x6c, 0x73, 0x74], ...ilstItems); // 'ilst'
  const metaVersionFlags = new Uint8Array(4); // version 0, flags 0
  const metaBox = makeMp4Box([0x6d, 0x65, 0x74, 0x61], metaVersionFlags, hdlrBox, ilstBox); // 'meta'

  return makeMp4Box([0x75, 0x64, 0x74, 0x61], metaBox); // 'udta'
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    (((bytes[offset] ?? 0) << 24) |
      ((bytes[offset + 1] ?? 0) << 16) |
      ((bytes[offset + 2] ?? 0) << 8) |
      (bytes[offset + 3] ?? 0)) >>>
    0
  );
}

function patchStcoOffsetsInContainer(
  bytes: Uint8Array,
  start: number,
  end: number,
  delta: number,
): void {
  if (delta === 0) return;
  const CONTAINER_TYPES = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl']);
  let pos = start;
  while (pos + 8 <= end) {
    const size = readUint32BE(bytes, pos);
    if (size < 8 || pos + size > end) break;
    const type = readBoxType(bytes, pos);
    if (type === 'stco' && size >= 16) {
      const entryCount = readUint32BE(bytes, pos + 12);
      for (let i = 0; i < entryCount; i++) {
        const entryPos = pos + 16 + i * 4;
        if (entryPos + 4 > pos + size) break;
        const oldOffset = readUint32BE(bytes, entryPos);
        bytes.set(encodeUint32(oldOffset + delta), entryPos);
      }
    } else if (CONTAINER_TYPES.has(type)) {
      patchStcoOffsetsInContainer(bytes, pos + 8, pos + size, delta);
    }
    pos += size;
  }
}

/**
 * Embeds iTunes metadata (`©nam` title, `©ART` artist, `covr` cover art) into an MP4/M4A/fMP4 buffer.
 * Preserves existing `©nam` / `©ART` atoms when the source file already has official metadata
 * (e.g. full multi-artist credits) and merges `covr` cover art cleanly into `moov/udta/meta/ilst`.
 */
export function embedMp4Metadata(
  mp4Bytes: Uint8Array,
  title?: string,
  artist?: string,
  imageBytes?: Uint8Array | null,
  mimeType = 'image/jpeg',
): Uint8Array {
  const moov = findChildBox(mp4Bytes, 0, mp4Bytes.length, 'moov');
  if (!moov || moov.size < 8) {
    return mp4Bytes;
  }

  const moovEnd = moov.start + moov.size;
  const existingUdta = findChildBox(mp4Bytes, moov.start + 8, moovEnd, 'udta');
  const existingIlst = existingUdta ? extractExistingIlstItems(mp4Bytes, existingUdta) : undefined;
  const newUdta = buildMp4UdtaBox(title, artist, imageBytes, mimeType, existingIlst);
  if (!newUdta) return mp4Bytes;

  if (existingUdta) {
    const oldUdtaEnd = existingUdta.start + existingUdta.size;
    const delta = newUdta.length - existingUdta.size;
    const out = new Uint8Array(mp4Bytes.length + delta);
    out.set(mp4Bytes.subarray(0, existingUdta.start), 0);
    out.set(newUdta, existingUdta.start);
    out.set(mp4Bytes.subarray(oldUdtaEnd), existingUdta.start + newUdta.length);

    out.set(encodeUint32(moov.size + delta), moov.start);
    patchStcoOffsetsInContainer(out, moov.start + 8, moovEnd + delta, delta);
    return out;
  }

  const out = new Uint8Array(mp4Bytes.length + newUdta.length);
  out.set(mp4Bytes.subarray(0, moovEnd), 0);
  out.set(newUdta, moovEnd);
  out.set(mp4Bytes.subarray(moovEnd), moovEnd + newUdta.length);

  out.set(encodeUint32(moov.size + newUdta.length), moov.start);
  patchStcoOffsetsInContainer(out, moov.start + 8, moovEnd, newUdta.length);

  return out;
}

export interface MultipartPayload {
  contentType: string;
  body: Uint8Array;
}

export function buildMultipartFileBody(
  fieldName: string,
  filename: string,
  mimeType: string,
  fileBytes: Uint8Array,
  boundary = `----BymScUpload${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
): MultipartPayload {
  const safeField = fieldName.replace(/["\r\n]/g, '');
  const safeFilename = filename.replace(/["\r\n]/g, '_');
  const encoder = new TextEncoder();

  const preamble = encoder.encode(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${safeField}"; filename="${safeFilename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
  );
  const epilogue = encoder.encode(`\r\n--${boundary}--\r\n`);

  const body = new Uint8Array(preamble.length + fileBytes.length + epilogue.length);
  body.set(preamble, 0);
  body.set(fileBytes, preamble.length);
  body.set(epilogue, preamble.length + fileBytes.length);

  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body,
  };
}

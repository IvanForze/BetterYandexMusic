/**
 * Public client protocol signing salt used by Yandex Music's `/get-file-info` endpoint.
 * This is a public protocol parameter (not a private API secret or user credential).
 */
const YM_FILE_INFO_SIGN_SALT = 'kzqU4XhfCaY6B6JTHODeq5';

const HEX_PAIR_RE = /^[0-9a-fA-F]+$/;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

export async function computeYmFileInfoSign(
  data: string,
  salt: string = YM_FILE_INFO_SIGN_SALT,
): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(salt),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data));
  const bytes = new Uint8Array(signature);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i] ?? 0);
  }
  return btoa(binary).slice(0, -1);
}

export function hexToBytes(hex: string): Uint8Array {
  const trimmed = hex.trim();
  if (trimmed.length === 0 || trimmed.length % 2 !== 0 || !HEX_PAIR_RE.test(trimmed)) {
    throw new Error('Некорректный hex-ключ дешифрования');
  }
  const bytes = new Uint8Array(trimmed.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function decryptAesCtr(
  encrypted: ArrayBuffer | Uint8Array,
  hexKey: string,
): Promise<Uint8Array> {
  const keyBytes = hexToBytes(hexKey);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes.buffer as ArrayBuffer,
    { name: 'AES-CTR' },
    false,
    ['decrypt'],
  );
  const counter = new Uint8Array(16);
  const input =
    encrypted instanceof Uint8Array
      ? (encrypted.buffer.slice(
          encrypted.byteOffset,
          encrypted.byteOffset + encrypted.byteLength,
        ) as ArrayBuffer)
      : encrypted;
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-CTR', counter, length: 128 },
    cryptoKey,
    input,
  );
  return new Uint8Array(decrypted);
}

export function resolveAudioFormat(codec?: string): {
  ext: 'flac' | 'm4a' | 'mp3';
  mime: string;
} {
  const lower = (codec ?? '').toLowerCase();
  if (lower.includes('flac')) {
    return { ext: 'flac', mime: 'audio/flac' };
  }
  if (lower.includes('aac')) {
    return { ext: 'm4a', mime: 'audio/mp4' };
  }
  return { ext: 'mp3', mime: 'audio/mpeg' };
}

function replaceControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f ? '_' : input[i];
  }
  return out;
}

export function sanitizeFileNameSegment(
  raw: string | undefined,
  fallback: string,
  maxLength = 120,
): string {
  let cleaned = replaceControlChars(String(raw ?? ''))
    .replace(/[<>:"/\\|?*]/g, '_')
    .trim()
    .replace(/\.+$/g, '')
    .replace(/\.\./g, '_')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..' || WINDOWS_RESERVED_RE.test(cleaned)) {
    cleaned = fallback;
  }

  return cleaned.slice(0, maxLength);
}

export function buildTrackFileName(
  meta: { artist?: string; title?: string },
  ext: string,
  trackIndex?: number,
): { fileName: string; safeArtist: string; safeTitle: string } {
  const safeArtist = sanitizeFileNameSegment(meta.artist, 'Artist', 80);
  const safeTitle = sanitizeFileNameSegment(meta.title, 'Track', 90);
  const prefix =
    typeof trackIndex === 'number' && trackIndex > 0
      ? `${String(trackIndex).padStart(2, '0')}. `
      : '';
  const baseName = `${prefix}${safeArtist} - ${safeTitle}`;
  const maxBaseLength = Math.max(16, 180 - ext.length - 1);
  const fileName = `${baseName.slice(0, maxBaseLength)}.${ext}`;
  return { fileName, safeArtist, safeTitle };
}

function concatUint8Arrays(arrays: ReadonlyArray<Uint8Array>): Uint8Array {
  let total = 0;
  for (const arr of arrays) total += arr.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function encodeAscii(str: string): Uint8Array {
  const out = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    out[i] = str.charCodeAt(i) & 0x7f;
  }
  return out;
}

function encodeUtf16LeWithBom(str: string): Uint8Array {
  const out = new Uint8Array(2 + str.length * 2);
  out[0] = 0xff;
  out[1] = 0xfe;
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    out[2 + i * 2] = code & 0xff;
    out[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return out;
}

function makeId3Frame(id: string, content: Uint8Array): Uint8Array {
  const header = new Uint8Array(10);
  header.set(encodeAscii(id.slice(0, 4)), 0);
  const view = new DataView(header.buffer);
  view.setUint32(4, content.length, false);
  return concatUint8Arrays([header, content]);
}

function detectImageMime(bytes: Uint8Array): string {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return 'image/png';
  }
  return 'image/jpeg';
}

/**
 * Pure Uint8Array ID3v2.3 tag builder (UTF-16LE text frames + APIC cover art).
 * Works identically in browser and Node without external dependencies.
 */
export function buildId3v2Tag(
  metadata: { title?: string; artist?: string; album?: string; year?: string },
  coverBytes?: Uint8Array | null,
): Uint8Array {
  const frames: Uint8Array[] = [];

  const pushText = (id: string, value?: string) => {
    if (!value) return;
    const textBytes = encodeUtf16LeWithBom(value);
    const content = new Uint8Array(1 + textBytes.length);
    content[0] = 0x01; // UTF-16 with BOM
    content.set(textBytes, 1);
    frames.push(makeId3Frame(id, content));
  };

  pushText('TIT2', metadata.title);
  pushText('TPE1', metadata.artist);
  pushText('TALB', metadata.album);
  pushText('TYER', metadata.year);

  if (coverBytes && coverBytes.length > 0) {
    const mimeBytes = encodeAscii(`${detectImageMime(coverBytes)}\0`);
    const apicContent = concatUint8Arrays([
      new Uint8Array([0x00]), // ISO-8859-1 encoding
      mimeBytes,
      new Uint8Array([0x03, 0x00]), // Picture type: Cover (front), empty description
      coverBytes,
    ]);
    frames.push(makeId3Frame('APIC', apicContent));
  }

  if (frames.length === 0) return new Uint8Array(0);

  const framesBuffer = concatUint8Arrays(frames);
  const tagSize = framesBuffer.length;
  const header = new Uint8Array(10);
  header.set([0x49, 0x44, 0x33, 0x03, 0x00, 0x00], 0); // "ID3" v2.3.0
  header[6] = (tagSize >> 21) & 0x7f;
  header[7] = (tagSize >> 14) & 0x7f;
  header[8] = (tagSize >> 7) & 0x7f;
  header[9] = tagSize & 0x7f;

  return concatUint8Arrays([header, framesBuffer]);
}

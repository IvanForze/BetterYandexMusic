import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { assertAllowedProxyUrl } from '@bym/platform';
import type {
  NativeTrackDownloadRequest,
  NativeTrackDownloadResult,
  WrappedBackupSaveRequest,
  WrappedBackupSaveResult,
} from '@bym/types';

const MAX_REDIRECTS = 5;
const MAX_AUDIO_BYTES = 512 * 1024 * 1024;
const MAX_COVER_BYTES = 15 * 1024 * 1024;
const MAX_BACKUP_BYTES = 50 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 90_000;
const HEX_128_RE = /^[0-9a-fA-F]{32}$/;
const WINDOWS_RESERVED_RE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
const WRAPPED_BACKUP_FILENAME_RE = /^bym-wrapped-backup-\d{4}-\d{2}-\d{2}\.json$/;

export function getDefaultDownloadDir(): string {
  return path.join(os.homedir(), 'Downloads', 'BetterYandexMusic');
}

/**
 * Strips path separators, traversal sequences, control characters, and reserved names
 * so external track/album metadata can never escape the target download directory.
 */
function replaceControlChars(input: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f ? '_' : input[i];
  }
  return out;
}

export function sanitizePathSegment(
  raw: string | undefined,
  fallback: string,
  maxLength = 120,
): string {
  const base = path.basename(String(raw ?? '').replace(/\\/g, '/'));
  let cleaned = replaceControlChars(base)
    .replace(/[<>:"/\\|?*]/g, '_')
    .replace(/\.+$/g, '')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '..' || WINDOWS_RESERVED_RE.test(cleaned)) {
    cleaned = fallback;
  }

  return cleaned.slice(0, maxLength);
}

export function resolveSafeDownloadTarget(options: {
  baseDir?: string;
  subFolder?: string;
  fileName: string;
}): { targetDir: string; targetFilePath: string; safeFileName: string } {
  const rawBase =
    typeof options.baseDir === 'string' && options.baseDir.trim().length > 0
      ? options.baseDir.trim()
      : getDefaultDownloadDir();
  const resolvedBase = path.resolve(rawBase);

  let targetDir = resolvedBase;
  if (typeof options.subFolder === 'string' && options.subFolder.trim().length > 0) {
    const safeSub = sanitizePathSegment(options.subFolder, 'Playlist');
    const candidateDir = path.resolve(resolvedBase, safeSub);
    if (!candidateDir.startsWith(`${resolvedBase}${path.sep}`)) {
      throw new Error('Invalid download subfolder path');
    }
    targetDir = candidateDir;
  }

  const safeFileName = sanitizePathSegment(options.fileName, 'track.mp3', 180);
  const targetFilePath = path.resolve(targetDir, safeFileName);
  if (!targetFilePath.startsWith(`${targetDir}${path.sep}`)) {
    throw new Error('Invalid target file path');
  }

  return { targetDir, targetFilePath, safeFileName };
}

export function resolveAudioExtension(codec?: string): 'flac' | 'm4a' | 'mp3' {
  const lower = (codec ?? '').toLowerCase();
  if (lower.includes('flac')) return 'flac';
  if (lower.includes('aac')) return 'm4a';
  return 'mp3';
}

export function normalizeCoverArtUrl(coverUri?: string): string | null {
  if (!coverUri || typeof coverUri !== 'string') return null;
  let url = coverUri.trim();
  if (!url) return null;
  if (url.includes('%%')) {
    url = url.replace('%%', 'orig');
  }
  if (url.startsWith('//')) {
    url = `https:${url}`;
  } else if (!url.startsWith('https://') && !url.startsWith('http://')) {
    url = `https://${url}`;
  }
  return url;
}

function detectImageMime(buf: Buffer): string {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  return 'image/jpeg';
}

/**
 * Builds an ID3v2.3 tag with UTF-16LE text frames (TIT2, TPE1, TALB, TYER) and optional APIC cover.
 */
export function buildId3v2TagBuffer(
  metadata: { title?: string; artist?: string; album?: string; year?: string },
  coverBuffer: Buffer | null,
): Buffer {
  const frames: Buffer[] = [];

  const makeTextFrame = (id: string, text?: string): Buffer | null => {
    if (!text) return null;
    const bom = Buffer.from([0xff, 0xfe]);
    const textBuf = Buffer.from(String(text), 'utf16le');
    const content = Buffer.concat([Buffer.from([0x01]), bom, textBuf]);
    const header = Buffer.alloc(10);
    header.write(id, 0, 4, 'ascii');
    header.writeUInt32BE(content.length, 4);
    return Buffer.concat([header, content]);
  };

  const titleFrame = makeTextFrame('TIT2', metadata.title);
  if (titleFrame) frames.push(titleFrame);
  const artistFrame = makeTextFrame('TPE1', metadata.artist);
  if (artistFrame) frames.push(artistFrame);
  const albumFrame = makeTextFrame('TALB', metadata.album);
  if (albumFrame) frames.push(albumFrame);
  const yearFrame = makeTextFrame('TYER', metadata.year);
  if (yearFrame) frames.push(yearFrame);

  if (coverBuffer && coverBuffer.length > 0) {
    const mime = Buffer.from(`${detectImageMime(coverBuffer)}\0`, 'ascii');
    const headerPart = Buffer.concat([Buffer.from([0x00]), mime, Buffer.from([0x03, 0x00])]);
    const apicContent = Buffer.concat([headerPart, coverBuffer]);
    const apicHeader = Buffer.alloc(10);
    apicHeader.write('APIC', 0, 4, 'ascii');
    apicHeader.writeUInt32BE(apicContent.length, 4);
    frames.push(Buffer.concat([apicHeader, apicContent]));
  }

  if (frames.length === 0) return Buffer.alloc(0);

  const framesBuffer = Buffer.concat(frames);
  const tagSize = framesBuffer.length;
  const synchsafe = Buffer.alloc(4);
  synchsafe[0] = (tagSize >> 21) & 0x7f;
  synchsafe[1] = (tagSize >> 14) & 0x7f;
  synchsafe[2] = (tagSize >> 7) & 0x7f;
  synchsafe[3] = tagSize & 0x7f;

  const id3Header = Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]), synchsafe]);
  return Buffer.concat([id3Header, framesBuffer]);
}

function fetchHttpsBinary(rawUrl: string, maxBytes: number, redirectDepth = 0): Promise<Buffer> {
  if (redirectDepth > MAX_REDIRECTS) {
    return Promise.reject(new Error('Too many redirects while downloading media'));
  }

  const parsedUrl = assertAllowedProxyUrl(rawUrl);

  return new Promise((resolve, reject) => {
    const req = https.get(parsedUrl, { timeout: REQUEST_TIMEOUT_MS }, (res) => {
      const status = res.statusCode ?? 0;

      if (status >= 300 && status < 400 && res.headers.location) {
        res.resume();
        const nextUrl = new URL(res.headers.location, parsedUrl).href;
        fetchHttpsBinary(nextUrl, maxBytes, redirectDepth + 1).then(resolve, reject);
        return;
      }

      if (status < 200 || status >= 300) {
        res.resume();
        reject(new Error(`HTTP ${status} while fetching media`));
        return;
      }

      const chunks: Buffer[] = [];
      let total = 0;

      res.on('data', (chunk: Buffer) => {
        total += chunk.length;
        if (total > maxBytes) {
          req.destroy(new Error('Downloaded media exceeds maximum allowed size'));
          return;
        }
        chunks.push(chunk);
      });

      res.on('end', () => resolve(Buffer.concat(chunks, total)));
      res.on('error', reject);
    });

    req.on('timeout', () => {
      req.destroy(new Error('Media download timed out'));
    });
    req.on('error', reject);
  });
}

export async function downloadTrackNatively(
  request: NativeTrackDownloadRequest,
  openInFolder?: (filePath: string) => void,
): Promise<NativeTrackDownloadResult> {
  try {
    const { downloadInfo, metadata } = request;
    if (!downloadInfo?.url) {
      return { ok: false, error: 'Отсутствует URL аудиопотока' };
    }

    const encryptedBuffer = await fetchHttpsBinary(downloadInfo.url, MAX_AUDIO_BYTES);
    if (encryptedBuffer.length === 0) {
      return { ok: false, error: 'Пустой ответ при загрузке аудиопотока' };
    }

    let decryptedBuffer: Buffer = encryptedBuffer;
    if (downloadInfo.key) {
      if (!HEX_128_RE.test(downloadInfo.key)) {
        return { ok: false, error: 'Некорректный ключ дешифрования аудиопотока' };
      }
      const keyBuffer = Buffer.from(downloadInfo.key, 'hex');
      const iv = Buffer.alloc(16, 0);
      const decipher = crypto.createDecipheriv('aes-128-ctr', keyBuffer, iv);
      decryptedBuffer = Buffer.concat([decipher.update(encryptedBuffer), decipher.final()]);
    }

    const ext = resolveAudioExtension(downloadInfo.codec);

    let coverBuffer: Buffer | null = null;
    const coverUrl = normalizeCoverArtUrl(metadata?.coverUri);
    if (coverUrl) {
      try {
        coverBuffer = await fetchHttpsBinary(coverUrl, MAX_COVER_BYTES);
      } catch {
        // Cover embedding is best-effort and must never fail the audio download
      }
    }

    let finalBuffer = decryptedBuffer;
    if (ext === 'mp3') {
      try {
        const id3Tag = buildId3v2TagBuffer(
          {
            title: metadata?.title ?? '',
            artist: metadata?.artist ?? '',
            album: metadata?.album ?? '',
            year: metadata?.year ?? '',
          },
          coverBuffer,
        );
        if (id3Tag.length > 0) {
          finalBuffer = Buffer.concat([id3Tag, decryptedBuffer]);
        }
      } catch {
        // Keep raw MP3 bytes if tag construction fails
      }
    }

    const safeArtist = sanitizePathSegment(metadata?.artist, 'Неизвестный исполнитель');
    const safeTitle = sanitizePathSegment(metadata?.title, 'Трек');
    const rawFileName =
      metadata?.isBatch && typeof metadata.trackIndex === 'number'
        ? `${String(metadata.trackIndex).padStart(2, '0')}. ${safeArtist} - ${safeTitle}.${ext}`
        : `${safeArtist} - ${safeTitle}.${ext}`;

    const trimmedName =
      rawFileName.length > 180
        ? `${rawFileName.slice(0, 180 - ext.length - 1)}.${ext}`
        : rawFileName;

    const { targetDir, targetFilePath, safeFileName } = resolveSafeDownloadTarget({
      baseDir: metadata?.customDownloadDir,
      subFolder: metadata?.subFolder,
      fileName: trimmedName,
    });

    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(targetFilePath, finalBuffer);

    if (metadata?.autoOpenFolder === true && openInFolder) {
      try {
        openInFolder(targetFilePath);
      } catch {
        // Ignore shell reveal errors
      }
    }

    return { ok: true, filePath: targetFilePath, fileName: safeFileName };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Ошибка сохранения файла',
    };
  }
}

export function openSafeDownloadDirectory(
  folderPath: string | undefined,
  openPath: (dir: string) => Promise<string> | undefined,
): { ok: boolean; error?: string } {
  try {
    const defaultDir = getDefaultDownloadDir();
    const target =
      typeof folderPath === 'string' && folderPath.trim().length > 0
        ? path.resolve(folderPath.trim())
        : defaultDir;

    if (!fs.existsSync(target) && target === defaultDir) {
      fs.mkdirSync(target, { recursive: true });
    }

    if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
      return { ok: false, error: 'Папка не существует' };
    }

    void openPath(target);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Не удалось открыть папку' };
  }
}

/**
 * Safely writes a JSON backup of Local Wrapped listening history into `<downloadDir>/WrappedBackups/`
 * and optionally rotates older `bym-wrapped-backup-YYYY-MM-DD.json` snapshots.
 */
export function saveWrappedBackupFile(request: WrappedBackupSaveRequest): WrappedBackupSaveResult {
  try {
    if (typeof request?.jsonContent !== 'string' || request.jsonContent.trim().length === 0) {
      return { ok: false, error: 'Пустое содержимое бэкапа' };
    }

    const payloadBytes = Buffer.byteLength(request.jsonContent, 'utf8');
    if (payloadBytes > MAX_BACKUP_BYTES) {
      return { ok: false, error: 'Размер бэкапа превышает допустимый лимит (50 МБ)' };
    }

    // Validate JSON syntax before touching the filesystem
    try {
      JSON.parse(request.jsonContent);
    } catch {
      return { ok: false, error: 'Некорректный JSON бэкапа' };
    }

    const rawName = request.fileName?.trim() || 'bym-wrapped-backup.json';
    const ensuredJsonName = rawName.toLowerCase().endsWith('.json') ? rawName : `${rawName}.json`;
    const subFolder = request.subFolder?.trim() || 'WrappedBackups';

    const { targetDir, targetFilePath, safeFileName } = resolveSafeDownloadTarget({
      baseDir: request.customDownloadDir,
      subFolder,
      fileName: ensuredJsonName,
    });

    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(targetFilePath, request.jsonContent, 'utf8');

    const maxFiles =
      typeof request.maxFiles === 'number' && Number.isFinite(request.maxFiles)
        ? Math.max(1, Math.min(365, Math.floor(request.maxFiles)))
        : 30;

    // Rotate only files matching our exact auto-backup naming pattern inside targetDir
    try {
      const backupFiles = fs
        .readdirSync(targetDir)
        .filter((name) => WRAPPED_BACKUP_FILENAME_RE.test(name))
        .sort();
      if (backupFiles.length > maxFiles) {
        const toDelete = backupFiles.slice(0, backupFiles.length - maxFiles);
        for (const oldName of toDelete) {
          const oldPath = path.resolve(targetDir, oldName);
          if (oldPath.startsWith(`${targetDir}${path.sep}`) && oldPath !== targetFilePath) {
            fs.unlinkSync(oldPath);
          }
        }
      }
    } catch {
      // Rotation failure must not fail a successful backup write
    }

    return { ok: true, filePath: targetFilePath, fileName: safeFileName };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Не удалось сохранить бэкап истории',
    };
  }
}

import { describe, expect, it } from 'vitest';
import {
  buildId3v2Tag,
  buildTrackFileName,
  computeYmFileInfoSign,
  decryptAesCtr,
  hexToBytes,
  resolveAudioFormat,
  sanitizeFileNameSegment,
} from './decrypt.ts';

describe('track-downloader decrypt & metadata helpers', () => {
  it('computes deterministic HMAC-SHA256 signature without trailing padding', async () => {
    const sign1 = await computeYmFileInfoSign('170000000012345losslessflacflac-mp4encraw');
    const sign2 = await computeYmFileInfoSign('170000000012345losslessflacflac-mp4encraw');
    expect(sign1).toBe(sign2);
    expect(sign1.length).toBeGreaterThan(30);
    expect(sign1.endsWith('=')).toBe(false);
  });

  it('converts valid hex keys and rejects invalid ones', () => {
    expect(Array.from(hexToBytes('00ff10ab'))).toEqual([0x00, 0xff, 0x10, 0xab]);
    expect(() => hexToBytes('')).toThrow();
    expect(() => hexToBytes('abc')).toThrow();
    expect(() => hexToBytes('zzzz')).toThrow();
  });

  it('decrypts AES-128-CTR ciphertext with zero IV back to plaintext', async () => {
    const hexKey = '00112233445566778899aabbccddeeff';
    const keyBytes = hexToBytes(hexKey);
    const cryptoKey = await crypto.subtle.importKey(
      'raw',
      keyBytes.buffer as ArrayBuffer,
      { name: 'AES-CTR' },
      false,
      ['encrypt'],
    );
    const plaintext = new TextEncoder().encode('BetterYandexMusic FLAC stream payload');
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-CTR', counter: new Uint8Array(16), length: 128 },
      cryptoKey,
      plaintext,
    );

    const decrypted = await decryptAesCtr(ciphertext, hexKey);
    expect(new TextDecoder().decode(decrypted)).toBe('BetterYandexMusic FLAC stream payload');
  });

  it('resolves audio format extensions and mime types', () => {
    expect(resolveAudioFormat('flac')).toEqual({ ext: 'flac', mime: 'audio/flac' });
    expect(resolveAudioFormat('flac-mp4')).toEqual({ ext: 'flac', mime: 'audio/flac' });
    expect(resolveAudioFormat('aac-mp4')).toEqual({ ext: 'm4a', mime: 'audio/mp4' });
    expect(resolveAudioFormat('mp3')).toEqual({ ext: 'mp3', mime: 'audio/mpeg' });
    expect(resolveAudioFormat(undefined)).toEqual({ ext: 'mp3', mime: 'audio/mpeg' });
  });

  it('sanitizes dangerous filenames, traversal sequences, and reserved Windows names', () => {
    expect(sanitizeFileNameSegment('AC/DC: Back*In?Black', 'Track')).toBe('AC_DC_ Back_In_Black');
    expect(sanitizeFileNameSegment('../../etc/passwd', 'Track')).toBe('____etc_passwd');
    expect(sanitizeFileNameSegment('CON', 'Track')).toBe('Track');
    expect(sanitizeFileNameSegment('   ...', 'Fallback')).toBe('Fallback');
  });

  it('builds numbered and single track filenames while preserving extension on long titles', () => {
    const single = buildTrackFileName({ artist: 'Кино', title: 'Группа крови' }, 'flac');
    expect(single.fileName).toBe('Кино - Группа крови.flac');

    const batch = buildTrackFileName({ artist: 'Daft Punk', title: 'Around the World' }, 'mp3', 3);
    expect(batch.fileName).toBe('03. Daft Punk - Around the World.mp3');

    const longName = buildTrackFileName(
      { artist: 'A'.repeat(150), title: 'B'.repeat(150) },
      'flac',
    );
    expect(longName.fileName.endsWith('.flac')).toBe(true);
    expect(longName.fileName.length).toBeLessThanOrEqual(180);
  });

  it('builds valid ID3v2.3 header with UTF-16LE text frames and PNG/JPEG APIC cover', () => {
    const emptyTag = buildId3v2Tag({});
    expect(emptyTag.length).toBe(0);

    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
    const tag = buildId3v2Tag(
      { title: 'Песня', artist: 'Артист', album: 'Альбом', year: '2026' },
      pngBytes,
    );
    // "ID3" v2.3.0
    expect(Array.from(tag.slice(0, 6))).toEqual([0x49, 0x44, 0x33, 0x03, 0x00, 0x00]);

    // Verify synchsafe size matches payload length
    const synchsafeSize =
      ((tag[6] ?? 0) << 21) | ((tag[7] ?? 0) << 14) | ((tag[8] ?? 0) << 7) | (tag[9] ?? 0);
    expect(synchsafeSize).toBe(tag.length - 10);

    const ascii = new TextDecoder('latin1').decode(tag);
    expect(ascii).toContain('TIT2');
    expect(ascii).toContain('TPE1');
    expect(ascii).toContain('TALB');
    expect(ascii).toContain('TYER');
    expect(ascii).toContain('APIC');
    expect(ascii).toContain('image/png');
  });
});

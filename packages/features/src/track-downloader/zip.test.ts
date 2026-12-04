import { describe, expect, it } from 'vitest';
import { computeCrc32, createZipBytes, sanitizeZipEntryName } from './zip.ts';

describe('track-downloader PKZIP builder', () => {
  it('computes standard IEEE 802.3 CRC-32 check vector', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(computeCrc32(bytes)).toBe(0xcbf43926);
  });

  it('prevents Zip Slip traversal in archive entry names', () => {
    expect(sanitizeZipEntryName('../../etc/passwd')).toBe('etc_passwd');
    expect(sanitizeZipEntryName('..\\..\\Windows\\evil.mp3')).toBe('Windows_evil.mp3');
    expect(sanitizeZipEntryName('/absolute/path/track.flac')).toBe('absolute_path_track.flac');
    expect(sanitizeZipEntryName('..')).toBe('track.bin');
  });

  it('creates a structurally valid Store-mode UTF-8 ZIP with deduplicated filenames', () => {
    const data1 = new TextEncoder().encode('audio-data-one');
    const data2 = new TextEncoder().encode('audio-data-two');
    const zip = createZipBytes(
      [
        { name: '01. Кино - Звезда.flac', data: data1 },
        { name: '01. Кино - Звезда.flac', data: data2 },
      ],
      new Date('2026-06-15T12:30:00Z'),
    );

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);

    // Local File Header 1 signature
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // UTF-8 flag bit 11 set
    expect(view.getUint16(6, true) & 0x0800).toBe(0x0800);
    // Compression method 0 (Store)
    expect(view.getUint16(8, true)).toBe(0);
    // CRC-32 matches first payload
    expect(view.getUint32(14, true)).toBe(computeCrc32(data1));
    expect(view.getUint32(18, true)).toBe(data1.length);

    // End of Central Directory Record at the tail (22 bytes)
    const eocdOffset = zip.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);

    const cdStart = view.getUint32(eocdOffset + 16, true);
    expect(view.getUint32(cdStart, true)).toBe(0x02014b50);

    // Ensure deduplicated UTF-8 filename appears in the archive
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(zip);
    expect(decoded).toContain('01. Кино - Звезда.flac');
    expect(decoded).toContain('01. Кино - Звезда (2).flac');
  });
});

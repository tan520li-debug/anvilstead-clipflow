import { describe, expect, it } from 'vitest';
import { buildZipBytes, crc32 } from './zipBuilder';

describe('zipBuilder', () => {
  it('computes standard IEEE 802.3 CRC-32 checksum accurately', () => {
    const input = new TextEncoder().encode('123456789');
    expect(crc32(input)).toBe(0xcbf43926);
  });

  it('builds a valid UTF-8 Store ZIP archive containing local headers, central directory, and EOCD', () => {
    const bytes = buildZipBytes([
      { name: 'zh-CN/文案.txt', data: '你好 ClipFlow' },
      { name: 'en-US/subtitles.srt', data: '1\n00:00:00,000 --> 00:00:02,000\nHello\n' },
    ]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Local file header signature PK\x03\x04
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // UTF-8 bit flag set (0x0800)
    expect(view.getUint16(6, true)).toBe(0x0800);

    // End of Central Directory signature PK\x05\x06 at tail - 22
    const eocdOffset = bytes.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    // Entry count = 2
    expect(view.getUint16(eocdOffset + 8, true)).toBe(2);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(2);
  });
});

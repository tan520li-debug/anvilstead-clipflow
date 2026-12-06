import { describe, expect, it } from 'vitest';
import { omitInboundMedia } from './omitInboundMedia';

describe('omitInboundMedia', () => {
  it('keeps the brief and drops frames, file refs, and long image payloads', () => {
    const frame = `data:image/jpeg;base64,${'A'.repeat(5000)}`;
    const cleaned = omitInboundMedia({
      brief: '雨天的地铁',
      sampleFramesBase64: [{ index: 0, base64: frame }],
      cover: frame,
      stored: 'clipflow-media:11111111-1111-1111-1111-111111111111',
      note: '短句',
    });
    expect(cleaned).toEqual({
      brief: '雨天的地铁',
      sampleFramesBase64: [],
      cover: '',
      stored: '',
      note: '短句',
    });
  });
});

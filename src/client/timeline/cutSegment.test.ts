import { describe, expect, it } from 'vitest';
import type { TimelineClip } from '../../types/studio';
import { applyClipRangeTrim } from './cutSegment';

const makeClip = (overrides: Partial<TimelineClip> = {}): TimelineClip => ({
  id: 'clip-1',
  assetId: 'asset-1',
  label: '主镜头',
  trimStart: 1.0,
  duration: 6.0,
  transition: 'crossfade',
  motion: 'ken-burns-in',
  filter: 'natural',
  speed: 1,
  ...overrides,
});

describe('applyClipRangeTrim', () => {
  it('cuts out a middle segment of a video clip and stitches head and tail seamlessly', () => {
    const result = applyClipRangeTrim(makeClip(), 2.0, 1.5, 4.0, 'cut-out', true, 'clip-1-tail');
    expect(result).not.toBeNull();
    expect(result?.clips).toHaveLength(2);
    expect(result?.clips[0].duration).toBe(1.5);
    expect(result?.clips[0].trimStart).toBe(1.0);
    expect(result?.clips[1].id).toBe('clip-1-tail');
    expect(result?.clips[1].duration).toBe(2.0);
    expect(result?.clips[1].trimStart).toBe(5.0);
    expect(result?.removedSpan).toEqual({ start: 3.5, duration: 2.5 });
  });

  it('trims head when cutting from the beginning of a clip', () => {
    const result = applyClipRangeTrim(makeClip(), 0, 0, 2.2, 'cut-out', true, 'clip-1-tail');
    expect(result).not.toBeNull();
    expect(result?.clips).toHaveLength(1);
    expect(result?.clips[0].duration).toBe(3.8);
    expect(result?.clips[0].trimStart).toBe(3.2);
  });

  it('keeps only the selected range in keep-only mode', () => {
    const result = applyClipRangeTrim(makeClip({ speed: 1.5 }), 0, 1.0, 3.0, 'keep-only', true, 'clip-1-tail');
    expect(result).not.toBeNull();
    expect(result?.clips).toHaveLength(1);
    expect(result?.clips[0].duration).toBe(2.0);
    expect(result?.clips[0].trimStart).toBe(2.5);
  });
});

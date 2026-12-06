import { describe, expect, it } from 'vitest';
import { computeClipDropSlot, reorderTimelineClips } from './reorderClips';

const sampleClips = [
  { id: 'c1', label: 'A' },
  { id: 'c2', label: 'B' },
  { id: 'c3', label: 'C' },
  { id: 'c4', label: 'D' },
];

describe('reorderTimelineClips', () => {
  it('moves a clip forward to a later slot', () => {
    // Drop c1 before index 3 (between c3 and c4) -> [c2, c3, c1, c4]
    const result = reorderTimelineClips(sampleClips, 'c1', 3);
    expect(result).not.toBeNull();
    expect(result!.clips.map((c) => c.id)).toEqual(['c2', 'c3', 'c1', 'c4']);
    expect(result!.fromIdx).toBe(0);
    expect(result!.targetIdx).toBe(2);
  });

  it('moves a clip to the very end', () => {
    const result = reorderTimelineClips(sampleClips, 'c1', 4);
    expect(result).not.toBeNull();
    expect(result!.clips.map((c) => c.id)).toEqual(['c2', 'c3', 'c4', 'c1']);
    expect(result!.targetIdx).toBe(3);
  });

  it('moves a clip backward to the beginning', () => {
    const result = reorderTimelineClips(sampleClips, 'c3', 0);
    expect(result).not.toBeNull();
    expect(result!.clips.map((c) => c.id)).toEqual(['c3', 'c1', 'c2', 'c4']);
    expect(result!.fromIdx).toBe(2);
    expect(result!.targetIdx).toBe(0);
  });

  it('returns null when dropping onto its own left or right boundary (no-op)', () => {
    expect(reorderTimelineClips(sampleClips, 'c2', 1)).toBeNull();
    expect(reorderTimelineClips(sampleClips, 'c2', 2)).toBeNull();
  });

  it('returns null when clip id does not exist', () => {
    expect(reorderTimelineClips(sampleClips, 'missing', 1)).toBeNull();
  });

  it('clamps out-of-range slots safely', () => {
    const toStart = reorderTimelineClips(sampleClips, 'c4', -5);
    expect(toStart!.clips.map((c) => c.id)).toEqual(['c4', 'c1', 'c2', 'c3']);
    const toEnd = reorderTimelineClips(sampleClips, 'c1', 99);
    expect(toEnd!.clips.map((c) => c.id)).toEqual(['c2', 'c3', 'c4', 'c1']);
  });
});

describe('computeClipDropSlot', () => {
  const bounds = [
    { start: 0, end: 2 },
    { start: 2, end: 5 },
    { start: 5, end: 8 },
  ];

  it('selects slot before clip when cursor is in left half and after when in right half', () => {
    expect(computeClipDropSlot(bounds, 0.2)).toBe(0);
    expect(computeClipDropSlot(bounds, 1.5)).toBe(1);
    expect(computeClipDropSlot(bounds, 3.0)).toBe(1);
    expect(computeClipDropSlot(bounds, 4.0)).toBe(2);
    expect(computeClipDropSlot(bounds, 7.5)).toBe(3);
  });
});

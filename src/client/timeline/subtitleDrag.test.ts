import { describe, expect, it } from 'vitest';
import { computeSubtitleDragResult } from './subtitleDrag';

describe('computeSubtitleDragResult', () => {
  it('trims the left edge while keeping the subtitle end time anchored', () => {
    const res = computeSubtitleDragResult({
      mode: 'left',
      origStartTime: 2.0,
      origDuration: 3.0,
      deltaSec: 0.75,
    });
    expect(res).toEqual({ startTime: 2.75, duration: 2.25 });

    // Clamps to minDuration when dragged past end
    const clamped = computeSubtitleDragResult({
      mode: 'left',
      origStartTime: 2.0,
      origDuration: 3.0,
      deltaSec: 4.5,
      minDuration: 0.4,
    });
    expect(clamped).toEqual({ startTime: 4.6, duration: 0.4 });
  });

  it('trims the right edge and respects minDuration and maxEndTime', () => {
    const extended = computeSubtitleDragResult({
      mode: 'right',
      origStartTime: 1.5,
      origDuration: 2.0,
      deltaSec: 1.25,
      maxEndTime: 10,
    });
    expect(extended).toEqual({ startTime: 1.5, duration: 3.25 });

    const shrunk = computeSubtitleDragResult({
      mode: 'right',
      origStartTime: 1.5,
      origDuration: 2.0,
      deltaSec: -5.0,
      minDuration: 0.4,
    });
    expect(shrunk).toEqual({ startTime: 1.5, duration: 0.4 });
  });

  it('shifts subtitle horizontally without changing duration and clamps to >= 0', () => {
    const movedRight = computeSubtitleDragResult({
      mode: 'move',
      origStartTime: 2.0,
      origDuration: 2.5,
      deltaSec: 1.4,
      maxEndTime: 12,
    });
    expect(movedRight).toEqual({ startTime: 3.4, duration: 2.5 });

    const movedPastZero = computeSubtitleDragResult({
      mode: 'move',
      origStartTime: 1.0,
      origDuration: 2.5,
      deltaSec: -3.0,
      maxEndTime: 12,
    });
    expect(movedPastZero).toEqual({ startTime: 0, duration: 2.5 });
  });
});

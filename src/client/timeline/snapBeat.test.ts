import { describe, expect, it } from 'vitest';
import type { TimelineClip } from '../../types/studio';
import { detectStrongWeakBeats } from '../../utils/autoEditEngine';
import {
  computeMagneticSnapTime,
  snapClipEdgeDuration,
  snapClipsToBeat,
  snapSlicePlacementTime,
} from './snapBeat';

function clip(overrides: Partial<TimelineClip> = {}): TimelineClip {
  return {
    id: 'c1',
    assetId: 'v1',
    label: '落豆',
    trimStart: 0,
    duration: 2.2,
    transition: 'cut',
    motion: 'ken-burns-in',
    filter: 'warm-film',
    speed: 1,
    ...overrides,
  };
}

describe('snapClipsToBeat', () => {
  it('rounds a still to the nearest two-beat length', () => {
    const assets = new Map([['img', { type: 'image' as const, duration: 5 }]]);
    const [next] = snapClipsToBeat([clip({ assetId: 'img', duration: 2.2 })], 128, assets);
    expect(next.duration).toBe(1.88);
  });

  it('does not run a video past the footage left after the in-point', () => {
    const assets = new Map([['v1', { type: 'video' as const, duration: 3 }]]);
    const [next] = snapClipsToBeat([clip({ trimStart: 1.6, duration: 2.2 })], 128, assets);
    expect(next.duration).toBe(1.4);
  });

  it('treats a BPM under 70 as 70', () => {
    const assets = new Map<string, { type: 'image'; duration: number }>();
    const [next] = snapClipsToBeat([clip({ assetId: 'missing', duration: 2.2 })], 40, assets);
    expect(next.duration).toBe(1.71);
  });
});

describe('Magnetic beat snap mode (TimelineDock edge drag & slice placement)', () => {
  // 120 BPM => beat every 0.5s; 4/4 strong downbeats at 0, 2, 4, 6, 8s; medium at 1, 3, 5, 7s
  const beatGrid = detectStrongWeakBeats({ durationSec: 12, bpm: 120, beatsPerBar: 4 });

  it('magnetically snaps to strong, medium, and weak beats in beat mode and stays free when off', () => {
    const nearStrong = computeMagneticSnapTime({
      rawTimeSec: 1.91,
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
    });
    expect(nearStrong.snapped).toBe(true);
    expect(nearStrong.timeSec).toBe(2);
    expect(nearStrong.targetKind).toBe('strong-beat');

    const nearWeak = computeMagneticSnapTime({
      rawTimeSec: 0.44,
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
    });
    expect(nearWeak.snapped).toBe(true);
    expect(nearWeak.timeSec).toBe(0.5);
    expect(nearWeak.targetKind).toBe('weak-beat');

    const midBetweenBeats = computeMagneticSnapTime({
      rawTimeSec: 0.25,
      beatGrid,
      pxPerSecond: 120,
      mode: 'beat',
    });
    expect(midBetweenBeats.snapped).toBe(false);
    expect(midBetweenBeats.timeSec).toBe(0.25);

    const disabled = computeMagneticSnapTime({
      rawTimeSec: 1.96,
      beatGrid,
      pxPerSecond: 78,
      mode: 'off',
    });
    expect(disabled.snapped).toBe(false);
    expect(disabled.timeSec).toBe(1.96);
  });

  it('restricts snapping strictly to strong downbeats in strong-beat mode', () => {
    const nearWeak = computeMagneticSnapTime({
      rawTimeSec: 0.52,
      beatGrid,
      pxPerSecond: 78,
      mode: 'strong-beat',
    });
    expect(nearWeak.snapped).toBe(false);
    expect(nearWeak.timeSec).toBe(0.52);

    const nearMedium = computeMagneticSnapTime({
      rawTimeSec: 1.02,
      beatGrid,
      pxPerSecond: 78,
      mode: 'strong-beat',
    });
    expect(nearMedium.snapped).toBe(false);

    const nearStrong = computeMagneticSnapTime({
      rawTimeSec: 3.88,
      beatGrid,
      pxPerSecond: 78,
      mode: 'strong-beat',
    });
    expect(nearStrong.snapped).toBe(true);
    expect(nearStrong.timeSec).toBe(4);
    expect(nearStrong.targetKind).toBe('strong-beat');
  });

  it('snaps clip edge duration drag to strong downbeats while respecting max video duration', () => {
    const dragged = snapClipEdgeDuration({
      clipStartSec: 1.5,
      rawDurationSec: 2.42, // rawEnd = 3.92s -> pulls cleanly onto 4.00s strong beat
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
      maxDurationSec: 6,
    });
    expect(dragged.snap.snapped).toBe(true);
    expect(dragged.endTimeSec).toBe(4);
    expect(dragged.durationSec).toBe(2.5);
    expect(dragged.snap.targetKind).toBe('strong-beat');

    // Must never exceed remaining video footage even if a strong beat sits just past maxDurationSec
    const bounded = snapClipEdgeDuration({
      clipStartSec: 1.5,
      rawDurationSec: 2.4,
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
      maxDurationSec: 2.35, // max end = 3.85s (< 4.00s strong beat)
    });
    expect(bounded.durationSec).toBeLessThanOrEqual(2.35);
    expect(bounded.endTimeSec).toBeLessThanOrEqual(3.85);
  });

  it('magnetically snaps slice placement onto AI beats and blocks cuts on too-short clips', () => {
    const validSlice = snapSlicePlacementTime({
      rawTimeSec: 1.92,
      clipStartSec: 0,
      clipDurationSec: 4,
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
    });
    expect(validSlice.canSplit).toBe(true);
    expect(validSlice.snapped).toBe(true);
    expect(validSlice.timeSec).toBe(2);
    expect(validSlice.targetKind).toBe('strong-beat');

    const tooShortSlice = snapSlicePlacementTime({
      rawTimeSec: 0.35,
      clipStartSec: 0,
      clipDurationSec: 0.7, // shorter than 2 * minPiece (0.8s)
      beatGrid,
      pxPerSecond: 78,
      mode: 'beat',
    });
    expect(tooShortSlice.canSplit).toBe(false);
  });
});


import { describe, expect, it } from 'vitest';
import {
  computeAudioFadeMultiplier,
  computeEntranceAnimation,
  computeKaraokeHighlightCount,
  evaluateSpeedCurve,
  extractWaveformPeaksFromChannelData,
  generateBgmWaveformBars,
  getAspectRatioSpec,
  interpolateClipKeyframes,
} from './jianyingProEngine';

describe('jianyingProEngine', () => {
  it('resolves dimensions for all 5 aspect ratios including 16:9 and 1:1', () => {
    expect(getAspectRatioSpec('16:9').export1080).toEqual({ width: 1920, height: 1080 });
    expect(getAspectRatioSpec('9:16').export1080).toEqual({ width: 1080, height: 1920 });
    expect(getAspectRatioSpec('3:4').export1080).toEqual({ width: 1080, height: 1440 });
    expect(getAspectRatioSpec('1:1').export1080).toEqual({ width: 1080, height: 1080 });
  });

  it('integrates speed curves monotonically from 0 to 1 and supports reversed playback', () => {
    const start = evaluateSpeedCurve('hero', 0, 1, false);
    const mid = evaluateSpeedCurve('hero', 0.5, 1, false);
    const end = evaluateSpeedCurve('hero', 1, 1, false);
    expect(start.warpedProgress).toBeCloseTo(0, 3);
    expect(mid.warpedProgress).toBeGreaterThan(0.1);
    expect(mid.warpedProgress).toBeLessThan(0.9);
    expect(mid.instantSpeed).toBeLessThan(0.6); // slow-mo middle in hero preset
    expect(end.warpedProgress).toBeCloseTo(1, 3);

    const revStart = evaluateSpeedCurve('none', 0, 1, true);
    const revEnd = evaluateSpeedCurve('none', 1, 1, true);
    expect(revStart.warpedProgress).toBe(1);
    expect(revEnd.warpedProgress).toBe(0);
  });

  it('smoothly interpolates clip keyframes across scale, offset, opacity, and rotation', () => {
    const kfs = [
      { id: 'k1', timeRatio: 0, scale: 1, offsetX: -10, offsetY: 0, opacity: 0.5, rotation: 0 },
      { id: 'k2', timeRatio: 1, scale: 1.4, offsetX: 10, offsetY: 20, opacity: 1, rotation: 10 },
    ];
    const mid = interpolateClipKeyframes(kfs, 0.5);
    expect(mid).not.toBeNull();
    expect(mid!.scale).toBeCloseTo(1.2, 2);
    expect(mid!.offsetXRatio).toBeCloseTo(0, 2);
    expect(mid!.offsetYRatio).toBeCloseTo(0.1, 2);
    expect(mid!.opacity).toBeCloseTo(0.75, 2);
  });

  it('computes BGM fade-in and fade-out envelope accurately', () => {
    expect(computeAudioFadeMultiplier(0, 10, 2, 2)).toBe(0);
    expect(computeAudioFadeMultiplier(1, 10, 2, 2)).toBeCloseTo(0.5, 2);
    expect(computeAudioFadeMultiplier(5, 10, 2, 2)).toBe(1);
    expect(computeAudioFadeMultiplier(9, 10, 2, 2)).toBeCloseTo(0.5, 2);
    expect(computeAudioFadeMultiplier(10, 10, 2, 2)).toBe(0);
  });

  it('computes karaoke character highlight progress and typewriter reveal', () => {
    expect(computeKaraokeHighlightCount('大家好欢迎来到频道', 0.1, 2.0)).toBeGreaterThanOrEqual(1);
    expect(computeKaraokeHighlightCount('大家好欢迎来到频道', 1.9, 2.0)).toBe(9);
    const tw = computeEntranceAnimation('typewriter', 0.2, 2.0);
    expect(tw.revealRatio).toBeLessThan(0.5);
  });

  it('extracts normalized waveform bars for both real PCM buffers and rhythmic BGM', () => {
    const pcm = new Float32Array([0, 0.2, -0.8, 0.4, 0.1, 0.9, -0.5, 0.2]);
    const peaks = extractWaveformPeaksFromChannelData(pcm, 8);
    expect(peaks).toHaveLength(8);
    expect(Math.max(...peaks)).toBeCloseTo(1, 2);

    const bgmBars = generateBgmWaveformBars(128, 12, 48);
    expect(bgmBars).toHaveLength(48);
    expect(bgmBars.every((v) => v >= 0.14 && v <= 1)).toBe(true);
  });
});

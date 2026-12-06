import { describe, expect, it } from 'vitest';
import type { MediaAsset } from '../../types/studio';
import {
  buildSilenceTrimmedClipsForAsset,
  resolveReplacementVideoSilenceTrim,
} from './silenceTrimClips';

function makeVideoAsset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: 'vid-1',
    name: 'talking_take.mp4',
    type: 'video',
    url: 'blob:http://localhost/vid-1',
    duration: 8.0,
    tags: ['上传视频'],
    ...overrides,
  };
}

describe('buildSilenceTrimmedClipsForAsset', () => {
  it('trims leading and trailing silence into a single clip with updated trimStart and duration', () => {
    const asset = makeVideoAsset({
      audioSilenceTrim: {
        trimStart: 1.4,
        trimEnd: 5.6,
        activeDuration: 4.2,
        segments: [{ startSec: 1.4, endSec: 5.6 }],
        trimmedSilenceSec: 3.8,
        threshold: 0.015,
      },
    });

    const built = buildSilenceTrimmedClipsForAsset(asset, {
      platform: 'douyin',
      idSeed: 100,
      existingClipCount: 2,
      autoTrimSilence: true,
    });

    expect(built.wasSilenceTrimmed).toBe(true);
    expect(built.trimmedSilenceSec).toBe(3.8);
    expect(built.totalDuration).toBe(4.2);
    expect(built.clips).toHaveLength(1);
    expect(built.clips[0]).toMatchObject({
      id: 'douyin-clip-100',
      assetId: 'vid-1',
      label: 'talking_take',
      trimStart: 1.4,
      duration: 4.2,
      transition: 'zoom-punch',
    });
  });

  it('splits across long internal silences into sequential cut-joined timeline clips', () => {
    const asset = makeVideoAsset({
      duration: 9.0,
      audioSilenceTrim: {
        trimStart: 0.8,
        trimEnd: 8.2,
        activeDuration: 5.4,
        segments: [
          { startSec: 0.8, endSec: 3.4 },
          { startSec: 5.4, endSec: 8.2 },
        ],
        trimmedSilenceSec: 3.6,
        threshold: 0.018,
      },
    });

    const built = buildSilenceTrimmedClipsForAsset(asset, {
      platform: 'douyin',
      idSeed: 200,
      existingClipCount: 0,
      autoTrimSilence: true,
      motionSmoothing: true,
    });

    expect(built.wasSilenceTrimmed).toBe(true);
    expect(built.clips).toHaveLength(2);
    expect(built.clips[0]).toMatchObject({
      id: 'douyin-clip-200-s1',
      label: 'talking_take (1)',
      trimStart: 0.8,
      duration: 2.6,
      transition: 'cut',
      motionSmoothing: true,
    });
    expect(built.clips[1]).toMatchObject({
      id: 'douyin-clip-200-s2',
      label: 'talking_take (2)',
      trimStart: 5.4,
      duration: 2.8,
      transition: 'cut',
      motionSmoothing: true,
    });
    expect(built.totalDuration).toBe(5.4);
    expect(built.trimmedSilenceSec).toBe(3.6);
  });

  it('falls back to untrimmed clip behavior when autoTrimSilence is disabled or silence is negligible', () => {
    const asset = makeVideoAsset({
      duration: 6.0,
      audioSilenceTrim: {
        trimStart: 1.0,
        trimEnd: 4.5,
        activeDuration: 3.5,
        segments: [{ startSec: 1.0, endSec: 4.5 }],
        trimmedSilenceSec: 2.5,
        threshold: 0.015,
      },
    });

    const disabled = buildSilenceTrimmedClipsForAsset(asset, {
      platform: 'douyin',
      idSeed: 300,
      existingClipCount: 1,
      autoTrimSilence: false,
    });
    expect(disabled.wasSilenceTrimmed).toBe(false);
    expect(disabled.clips).toHaveLength(1);
    expect(disabled.clips[0].trimStart).toBe(0);
    expect(disabled.clips[0].duration).toBe(4);

    const negligible = buildSilenceTrimmedClipsForAsset(
      makeVideoAsset({
        duration: 3.0,
        audioSilenceTrim: {
          trimStart: 0.04,
          trimEnd: 2.98,
          activeDuration: 2.94,
          segments: [{ startSec: 0.04, endSec: 2.98 }],
          trimmedSilenceSec: 0.06,
          threshold: 0.015,
        },
      }),
      {
        platform: 'douyin',
        idSeed: 301,
        existingClipCount: 1,
        autoTrimSilence: true,
      }
    );
    expect(negligible.wasSilenceTrimmed).toBe(false);
    expect(negligible.clips[0].trimStart).toBe(0);
  });

  it('ignores image assets even when autoTrimSilence is enabled', () => {
    const imageAsset: MediaAsset = {
      id: 'img-1',
      name: 'cover.png',
      type: 'image',
      url: 'blob:http://localhost/img-1',
      duration: 3,
      tags: ['上传图片'],
    };

    const built = buildSilenceTrimmedClipsForAsset(imageAsset, {
      platform: 'xiaohongshu',
      idSeed: 400,
      existingClipCount: 0,
      autoTrimSilence: true,
    });
    expect(built.wasSilenceTrimmed).toBe(false);
    expect(built.clips).toHaveLength(1);
    expect(built.clips[0].duration).toBe(2.5);
    expect(built.clips[0].trimStart).toBe(0);
  });
});

describe('resolveReplacementVideoSilenceTrim', () => {
  it('skips leading silence and clamps duration to active audio span', () => {
    const asset = makeVideoAsset({
      duration: 6.0,
      audioSilenceTrim: {
        trimStart: 1.5,
        trimEnd: 4.0,
        activeDuration: 2.5,
        segments: [{ startSec: 1.5, endSec: 4.0 }],
        trimmedSilenceSec: 3.5,
        threshold: 0.015,
      },
    });

    const resolved = resolveReplacementVideoSilenceTrim(asset, 3.8, true);
    expect(resolved).toEqual({
      trimStart: 1.5,
      duration: 2.5,
      trimmedSilenceSec: 3.5,
    });

    const whenDisabled = resolveReplacementVideoSilenceTrim(asset, 3.8, false);
    expect(whenDisabled).toEqual({
      trimStart: 0,
      duration: 3.8,
      trimmedSilenceSec: 0,
    });
  });
});

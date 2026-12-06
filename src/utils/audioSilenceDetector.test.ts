import { describe, expect, it } from 'vitest';
import {
  detectActiveAudioSegmentsFromPcm,
  mixAudioBufferToMono,
} from './audioSilenceDetector';

function buildPcm(
  totalSec: number,
  sampleRate: number,
  tones: Array<{ startSec: number; endSec: number; amplitude: number }>,
  ambientNoiseAmplitude = 0
): Float32Array {
  const length = Math.round(totalSec * sampleRate);
  const samples = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    const t = i / sampleRate;
    let value = ambientNoiseAmplitude > 0 ? ambientNoiseAmplitude * Math.sin(2 * Math.PI * 317 * t) : 0;
    for (const tone of tones) {
      if (t >= tone.startSec && t <= tone.endSec) {
        value += tone.amplitude * Math.sin(2 * Math.PI * 100 * t);
      }
    }
    samples[i] = value;
  }
  return samples;
}

describe('mixAudioBufferToMono', () => {
  it('returns empty buffer for zero-length or zero-channel inputs', () => {
    const empty = {
      length: 0,
      numberOfChannels: 2,
      getChannelData: () => new Float32Array(0),
    } as unknown as AudioBuffer;
    expect(mixAudioBufferToMono(empty).length).toBe(0);
  });

  it('averages stereo channels into a mono buffer', () => {
    const left = new Float32Array([0.8, -0.4, 0.2, 0.0]);
    const right = new Float32Array([0.2, 0.4, -0.6, 0.4]);
    const stereo = {
      length: 4,
      numberOfChannels: 2,
      getChannelData: (ch: number) => (ch === 0 ? left : right),
    } as unknown as AudioBuffer;

    const mono = mixAudioBufferToMono(stereo);
    expect(mono.length).toBe(4);
    expect(mono[0]).toBeCloseTo(0.5, 5);
    expect(mono[1]).toBeCloseTo(0.0, 5);
    expect(mono[2]).toBeCloseTo(-0.2, 5);
    expect(mono[3]).toBeCloseTo(0.2, 5);
  });
});

describe('detectActiveAudioSegmentsFromPcm', () => {
  const sampleRate = 1000;

  it('trims leading and trailing silence while preserving gentle edge padding', () => {
    const pcm = buildPcm(5.0, sampleRate, [{ startSec: 1.5, endSec: 3.5, amplitude: 0.5 }]);
    const result = detectActiveAudioSegmentsFromPcm(pcm, sampleRate, 5.0);

    expect(result).not.toBeNull();
    expect(result!.segments).toHaveLength(1);
    expect(result!.trimStart).toBeGreaterThanOrEqual(1.38);
    expect(result!.trimStart).toBeLessThanOrEqual(1.46);
    expect(result!.trimEnd).toBeGreaterThanOrEqual(3.54);
    expect(result!.trimEnd).toBeLessThanOrEqual(3.62);
    expect(result!.trimmedSilenceSec).toBeGreaterThan(2.5);
  });

  it('splits across long internal silences while keeping short natural pauses merged', () => {
    const pcm = buildPcm(6.0, sampleRate, [
      { startSec: 0.5, endSec: 1.8, amplitude: 0.45 },
      // 0.25s short pause (< 0.55s default) -> should stay merged with first segment
      { startSec: 2.05, endSec: 3.0, amplitude: 0.45 },
      // 1.0s long silence (>= 0.55s default) -> should split into a second segment
      { startSec: 4.0, endSec: 5.2, amplitude: 0.45 },
    ]);
    const result = detectActiveAudioSegmentsFromPcm(pcm, sampleRate, 6.0);

    expect(result).not.toBeNull();
    expect(result!.segments).toHaveLength(2);
    expect(result!.segments[0].startSec).toBeLessThan(0.5);
    expect(result!.segments[0].endSec).toBeGreaterThan(3.0);
    expect(result!.segments[1].startSec).toBeGreaterThan(3.85);
    expect(result!.segments[1].endSec).toBeGreaterThan(5.2);
    expect(result!.trimmedSilenceSec).toBeGreaterThan(1.5);
  });

  it('ignores brief transient clicks shorter than minActiveDurationSec', () => {
    const pcm = buildPcm(4.0, sampleRate, [
      { startSec: 0.2, endSec: 0.25, amplitude: 0.6 }, // 50ms click
      { startSec: 1.8, endSec: 3.2, amplitude: 0.5 }, // real speech
    ]);
    const result = detectActiveAudioSegmentsFromPcm(pcm, sampleRate, 4.0);

    expect(result).not.toBeNull();
    expect(result!.segments).toHaveLength(1);
    expect(result!.trimStart).toBeGreaterThan(1.65);
    expect(result!.trimEnd).toBeGreaterThan(3.2);
  });

  it('adapts to a steady low-level ambient room noise floor', () => {
    // Ambient noise amplitude 0.03 has RMS ~0.021, above the 0.015 base threshold
    const pcm = buildPcm(
      5.0,
      sampleRate,
      [{ startSec: 1.5, endSec: 3.5, amplitude: 0.4 }],
      0.03
    );
    const result = detectActiveAudioSegmentsFromPcm(pcm, sampleRate, 5.0);

    expect(result).not.toBeNull();
    expect(result!.threshold).toBeGreaterThan(0.03);
    expect(result!.segments).toHaveLength(1);
    expect(result!.trimStart).toBeGreaterThan(1.3);
    expect(result!.trimEnd).toBeLessThan(3.7);
  });

  it('returns null for completely silent or empty buffers', () => {
    expect(detectActiveAudioSegmentsFromPcm(new Float32Array(0), sampleRate)).toBeNull();
    expect(detectActiveAudioSegmentsFromPcm(new Float32Array(3000), sampleRate, 3.0)).toBeNull();
  });
});

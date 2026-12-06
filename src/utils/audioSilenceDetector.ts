import type { AudioSilenceTrimRange, AudioSilenceTrimSegment } from '../types/studio';

export interface SilenceDetectionOptions {
  /** Minimum linear RMS amplitude (0..1) considered audible. Default: 0.015 (~ -36.5 dBFS). */
  threshold?: number;
  /** Adapt threshold upward when steady background noise floor is higher. Default: true. */
  adaptiveNoiseFloor?: boolean;
  /** Analysis window duration in milliseconds. Default: 20 ms. */
  windowMs?: number;
  /** Step hop between analysis windows in milliseconds. Default: 10 ms. */
  hopMs?: number;
  /** Minimum contiguous silence length (seconds) required to split an internal pause. Default: 0.55 s. */
  minSilenceDurationSec?: number;
  /** Minimum contiguous active audio length (seconds) to keep as a valid speech/sound island. Default: 0.15 s. */
  minActiveDurationSec?: number;
  /** Safety padding (seconds) preserved on both sides of active audio so words are never clipped. Default: 0.08 s. */
  paddingSec?: number;
}

const DEFAULT_MIN_THRESHOLD = 0.015;
const DEFAULT_MAX_ADAPTIVE_THRESHOLD = 0.06;
const DEFAULT_WINDOW_MS = 20;
const DEFAULT_HOP_MS = 10;
const DEFAULT_MIN_SILENCE_SEC = 0.55;
const DEFAULT_MIN_ACTIVE_SEC = 0.15;
const DEFAULT_PADDING_SEC = 0.08;
const MAX_ANALYZABLE_FILE_BYTES = 180 * 1024 * 1024; // 180 MB guard against browser OOM

function roundSec(value: number): number {
  return Number(Math.max(0, value).toFixed(2));
}

/**
 * Mixes all channels of a decoded WebAudio AudioBuffer into a single mono Float32Array.
 */
export function mixAudioBufferToMono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  if (channels <= 0 || length <= 0) {
    return new Float32Array(0);
  }
  if (channels === 1) {
    return buffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  const invChannels = 1 / channels;
  for (let ch = 0; ch < channels; ch += 1) {
    const channelData = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      mono[i] += channelData[i] * invChannels;
    }
  }
  return mono;
}

/**
 * Pure deterministic PCM silence analyzer.
 *
 * Scans mono PCM samples with a sliding RMS window, computes an optional adaptive
 * noise floor, identifies active audio segments (trimming leading, trailing, and
 * long internal silences), applies gentle edge padding, and merges overlapping ranges.
 *
 * Returns `null` when the track has no detectable audible content (so callers can
 * safely keep the original video untrimmed).
 */
export function detectActiveAudioSegmentsFromPcm(
  samples: Float32Array,
  sampleRate: number,
  totalDurationSec?: number,
  options: SilenceDetectionOptions = {}
): AudioSilenceTrimRange | null {
  if (!samples || samples.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return null;
  }

  const audioDurationSec = samples.length / sampleRate;
  const durationSec =
    typeof totalDurationSec === 'number' && Number.isFinite(totalDurationSec) && totalDurationSec > 0
      ? Math.max(audioDurationSec, totalDurationSec)
      : audioDurationSec;

  if (durationSec <= 0.1) {
    return null;
  }

  const baseThreshold =
    typeof options.threshold === 'number' && Number.isFinite(options.threshold) && options.threshold > 0
      ? options.threshold
      : DEFAULT_MIN_THRESHOLD;
  const adaptiveNoiseFloor = options.adaptiveNoiseFloor !== false;
  const windowMs = Math.max(5, options.windowMs ?? DEFAULT_WINDOW_MS);
  const hopMs = Math.max(5, options.hopMs ?? DEFAULT_HOP_MS);
  const minSilenceDurationSec = Math.max(0.1, options.minSilenceDurationSec ?? DEFAULT_MIN_SILENCE_SEC);
  const minActiveDurationSec = Math.max(0.05, options.minActiveDurationSec ?? DEFAULT_MIN_ACTIVE_SEC);
  const paddingSec = Math.max(0, options.paddingSec ?? DEFAULT_PADDING_SEC);

  const windowSamples = Math.max(1, Math.round((windowMs / 1000) * sampleRate));
  const hopSamples = Math.max(1, Math.round((hopMs / 1000) * sampleRate));

  const frameCount = Math.max(1, Math.ceil((samples.length - windowSamples) / hopSamples) + 1);
  const frameRms = new Float32Array(frameCount);
  let maxRms = 0;

  for (let frame = 0; frame < frameCount; frame += 1) {
    const start = frame * hopSamples;
    const end = Math.min(samples.length, start + windowSamples);
    if (end <= start) break;
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (end - start));
    frameRms[frame] = rms;
    if (rms > maxRms) {
      maxRms = rms;
    }
  }

  // Track is completely silent or virtually muted
  if (maxRms < baseThreshold) {
    return null;
  }

  // Estimate ambient noise floor from the 15th percentile of frame RMS values
  let effectiveThreshold = baseThreshold;
  if (adaptiveNoiseFloor && frameCount >= 10) {
    const sorted = Array.from(frameRms).sort((a, b) => a - b);
    const p15 = sorted[Math.floor(sorted.length * 0.15)] ?? 0;
    const p85 = sorted[Math.floor(sorted.length * 0.85)] ?? maxRms;
    // Only lift threshold if there is clear separation between floor and signal
    if (p15 > 0 && p85 > p15 * 2.5) {
      const lifted = Math.min(DEFAULT_MAX_ADAPTIVE_THRESHOLD, Math.max(baseThreshold, p15 * 2.2));
      if (lifted < maxRms * 0.75) {
        effectiveThreshold = lifted;
      }
    }
  }

  // 1. Collect raw contiguous active frame intervals
  const rawActive: AudioSilenceTrimSegment[] = [];
  let inActive = false;
  let activeStartFrame = 0;

  for (let frame = 0; frame < frameCount; frame += 1) {
    const isAudible = frameRms[frame] >= effectiveThreshold;
    if (isAudible && !inActive) {
      inActive = true;
      activeStartFrame = frame;
    } else if (!isAudible && inActive) {
      inActive = false;
      const startSec = (activeStartFrame * hopSamples) / sampleRate;
      const endSec = Math.min(audioDurationSec, ((frame - 1) * hopSamples + windowSamples) / sampleRate);
      rawActive.push({ startSec, endSec });
    }
  }

  if (inActive) {
    const startSec = (activeStartFrame * hopSamples) / sampleRate;
    rawActive.push({ startSec, endSec: audioDurationSec });
  }

  if (rawActive.length === 0) {
    return null;
  }

  // 2. Merge neighboring active islands separated by short pauses (< minSilenceDurationSec)
  const gapMerged: AudioSilenceTrimSegment[] = [];
  for (const seg of rawActive) {
    const prev = gapMerged[gapMerged.length - 1];
    if (prev && seg.startSec - prev.endSec < minSilenceDurationSec) {
      prev.endSec = Math.max(prev.endSec, seg.endSec);
    } else {
      gapMerged.push({ ...seg });
    }
  }

  // 3. Filter out brief transient clicks/pops shorter than minActiveDurationSec
  const validSegments = gapMerged.filter((seg) => seg.endSec - seg.startSec >= minActiveDurationSec);
  const candidates = validSegments.length > 0 ? validSegments : gapMerged;

  // 4. Add gentle edge padding and merge any intervals that now touch/overlap
  const paddedMerged: AudioSilenceTrimSegment[] = [];
  for (const seg of candidates) {
    const paddedStart = roundSec(Math.max(0, seg.startSec - paddingSec));
    const paddedEnd = roundSec(Math.min(durationSec, seg.endSec + paddingSec));
    if (paddedEnd <= paddedStart) continue;

    const prev = paddedMerged[paddedMerged.length - 1];
    if (prev && paddedStart <= prev.endSec + 0.05) {
      prev.endSec = Math.max(prev.endSec, paddedEnd);
    } else {
      paddedMerged.push({ startSec: paddedStart, endSec: paddedEnd });
    }
  }

  if (paddedMerged.length === 0) {
    return null;
  }

  const trimStart = paddedMerged[0].startSec;
  const trimEnd = paddedMerged[paddedMerged.length - 1].endSec;
  const activeDuration = roundSec(
    paddedMerged.reduce((sum, seg) => sum + Math.max(0, seg.endSec - seg.startSec), 0)
  );
  const trimmedSilenceSec = roundSec(Math.max(0, durationSec - activeDuration));

  return {
    trimStart,
    trimEnd,
    activeDuration,
    segments: paddedMerged,
    trimmedSilenceSec,
    threshold: Number(effectiveThreshold.toFixed(4)),
  };
}

/**
 * Decodes the audio track of an imported video file (or local object URL) in the browser
 * using WebAudio and analyzes its non-silent segments.
 *
 * Returns `null` safely if the file has no audio track, exceeds memory bounds,
 * or cannot be decoded in the current runtime.
 */
export async function analyzeVideoAudioSilence(
  source: File | Blob | string,
  fallbackDurationSec?: number,
  options: SilenceDetectionOptions = {}
): Promise<AudioSilenceTrimRange | null> {
  if (typeof window === 'undefined') {
    return null;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }

  let arrayBuffer: ArrayBuffer;
  try {
    if (typeof source === 'string') {
      if (!source.trim()) return null;
      const response = await fetch(source);
      if (!response.ok) return null;
      const contentLength = Number(response.headers.get('content-length') || 0);
      if (contentLength > MAX_ANALYZABLE_FILE_BYTES) return null;
      arrayBuffer = await response.arrayBuffer();
    } else {
      if (source.size <= 0 || source.size > MAX_ANALYZABLE_FILE_BYTES) return null;
      arrayBuffer = await source.arrayBuffer();
    }
  } catch {
    return null;
  }

  if (!arrayBuffer || arrayBuffer.byteLength === 0) {
    return null;
  }

  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (!decoded || decoded.numberOfChannels === 0 || decoded.duration <= 0.1) {
      return null;
    }
    const mono = mixAudioBufferToMono(decoded);
    return detectActiveAudioSegmentsFromPcm(
      mono,
      decoded.sampleRate,
      fallbackDurationSec ?? decoded.duration,
      options
    );
  } catch {
    // Video has no audio track or unsupported codec
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

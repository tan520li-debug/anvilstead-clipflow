export interface FrameVisualMetrics {
  /** Average luminance 0-100 */
  brightness: number;
  /** Edge sharpness / focus clarity score 0-100 */
  sharpness: number;
  /** Frame-to-frame visual change / motion energy 0-100 */
  motion: number;
}

export interface ExtractedVideoKeyframe {
  timeSec: number;
  base64: string;
  metrics?: FrameVisualMetrics;
}

/**
 * Compute evenly spaced sample timestamps across a source video so Gemini Vision
 * can inspect opening, middle, climax, and ending moments without missing beats.
 */
export function buildVideoSampleTimestamps(durationSec: number, maxSamples = 10): number[] {
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 6;
  const clampedCount = Math.max(2, Math.min(16, Math.round(maxSamples)));
  const count =
    safeDuration <= 4
      ? Math.min(4, clampedCount)
      : safeDuration <= 10
        ? Math.min(6, clampedCount)
        : clampedCount;

  const startPad = Math.min(0.35, safeDuration * 0.05);
  const endPad = Math.max(startPad + 0.1, safeDuration - Math.min(0.45, safeDuration * 0.05));
  const span = Math.max(0.1, endPad - startPad);

  const times: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const ratio = count === 1 ? 0 : i / (count - 1);
    const t = Number((startPad + span * ratio).toFixed(2));
    if (times.length === 0 || Math.abs(t - times[times.length - 1]) >= 0.05) {
      times.push(t);
    }
  }
  return times;
}

/**
 * Lightweight deterministic per-frame luminance, edge sharpness, and frame-to-frame motion scorer.
 * Runs on a downscaled grayscale grid (e.g. 64x64) in < 0.5ms per frame.
 */
export function computeFrameVisualMetrics(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  prevGray?: Uint8Array | null
): { metrics: FrameVisualMetrics; gray: Uint8Array } {
  const pixelCount = Math.max(1, width * height);
  const gray = new Uint8Array(pixelCount);
  let lumaSum = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const idx = i * 4;
    const y = Math.round(0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2]);
    gray[i] = y;
    lumaSum += y;
  }

  // Edge sharpness via adjacent horizontal + vertical gradient magnitude (captures both fine & broad edges)
  let gradSum = 0;
  let gradCount = 0;
  for (let y = 0; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 0; x < width - 1; x += 1) {
      const curr = gray[row + x];
      const gx = Math.abs(gray[row + x + 1] - curr);
      const gy = Math.abs(gray[row + width + x] - curr);
      gradSum += gx + gy;
      gradCount += 1;
    }
  }

  let motionScore = 0;
  if (prevGray && prevGray.length === gray.length) {
    let diffSum = 0;
    for (let i = 0; i < pixelCount; i += 1) {
      diffSum += Math.abs(gray[i] - prevGray[i]);
    }
    const meanDiff = diffSum / pixelCount;
    motionScore = Math.max(0, Math.min(100, Math.round((meanDiff / 45) * 100)));
  }

  const brightness = Math.max(0, Math.min(100, Math.round((lumaSum / pixelCount / 255) * 100)));
  const meanGrad = gradCount > 0 ? gradSum / gradCount : 0;
  const sharpness = Math.max(0, Math.min(100, Math.round((meanGrad / 48) * 100)));

  return {
    metrics: { brightness, sharpness, motion: motionScore },
    gray,
  };
}

function waitForEvent(
  target: HTMLVideoElement,
  eventName: 'loadeddata' | 'seeked',
  timeoutMs = 2400
): Promise<boolean> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      target.removeEventListener(eventName, onOk);
      target.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onOk = () => finish(true);
    const onErr = () => finish(false);
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    target.addEventListener(eventName, onOk, { once: true });
    target.addEventListener('error', onErr, { once: true });
  });
}

/**
 * Extracts timestamped JPEG keyframes + visual sharpness/motion/brightness telemetry
 * from a browser-playable video URL for Gemini multimodal scene & highlight analysis.
 */
export async function extractVideoKeyframes(
  videoUrl: string,
  durationHintSec: number,
  maxSamples = 10
): Promise<{ durationSec: number; keyframes: ExtractedVideoKeyframe[] }> {
  if (typeof document === 'undefined' || !videoUrl) {
    return { durationSec: Math.max(1, durationHintSec || 10), keyframes: [] };
  }

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = videoUrl;

  const loaded = await waitForEvent(video, 'loadeddata', 4000);
  const actualDuration =
    Number.isFinite(video.duration) && video.duration > 0.2
      ? Number(video.duration.toFixed(2))
      : Math.max(1, durationHintSec || 10);

  if (!loaded || video.videoWidth <= 0 || video.videoHeight <= 0) {
    video.src = '';
    return { durationSec: actualDuration, keyframes: [] };
  }

  const maxSide = 480;
  const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(64, Math.round(video.videoWidth * scale));
  const height = Math.max(64, Math.round(video.videoHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  // Small scratch canvas for fast sharpness/motion/brightness scoring
  const metricSize = 64;
  const metricCanvas = document.createElement('canvas');
  metricCanvas.width = metricSize;
  metricCanvas.height = metricSize;
  const metricCtx = metricCanvas.getContext('2d', { willReadFrequently: true });

  if (!ctx) {
    video.src = '';
    return { durationSec: actualDuration, keyframes: [] };
  }

  const timestamps = buildVideoSampleTimestamps(actualDuration, maxSamples);
  const keyframes: ExtractedVideoKeyframe[] = [];
  let prevGray: Uint8Array | null = null;

  for (const t of timestamps) {
    try {
      const clampedT = Math.max(0, Math.min(Math.max(0, actualDuration - 0.08), t));
      const seekPromise = waitForEvent(video, 'seeked', 2200);
      video.currentTime = clampedT;
      await seekPromise;
      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      if (base64.length > 0) {
        let metrics: FrameVisualMetrics | undefined;
        if (metricCtx) {
          metricCtx.drawImage(video, 0, 0, metricSize, metricSize);
          const imgData = metricCtx.getImageData(0, 0, metricSize, metricSize);
          const computed = computeFrameVisualMetrics(imgData.data, metricSize, metricSize, prevGray);
          metrics = computed.metrics;
          prevGray = computed.gray;
        }
        keyframes.push({ timeSec: clampedT, base64, metrics });
      }
    } catch {
      // Skip unreadable frame without aborting the remaining samples
    }
  }

  video.pause();
  video.src = '';
  return { durationSec: actualDuration, keyframes };
}

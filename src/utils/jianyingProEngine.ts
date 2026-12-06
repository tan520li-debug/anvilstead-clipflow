import type {
  AspectRatio,
  ClipKeyframe,
  FancyTextStyle,
  OverlayAnimation,
  SpeedCurvePreset,
  SubtitleAnimation,
} from '../types/studio';

export interface AspectRatioSpec {
  id: AspectRatio;
  label: string;
  shortLabel: string;
  cssRatio: string;
  previewWidth: number;
  previewHeight: number;
  export1080: { width: number; height: number };
  export720: { width: number; height: number };
}

export const ASPECT_RATIO_SPECS: Record<AspectRatio, AspectRatioSpec> = {
  '9:16': {
    id: '9:16',
    label: '9:16 竖屏',
    shortLabel: '9:16',
    cssRatio: '9 / 16',
    previewWidth: 540,
    previewHeight: 960,
    export1080: { width: 1080, height: 1920 },
    export720: { width: 720, height: 1280 },
  },
  '16:9': {
    id: '16:9',
    label: '16:9 横屏',
    shortLabel: '16:9',
    cssRatio: '16 / 9',
    previewWidth: 960,
    previewHeight: 540,
    export1080: { width: 1920, height: 1080 },
    export720: { width: 1280, height: 720 },
  },
  '3:4': {
    id: '3:4',
    label: '3:4 小红书',
    shortLabel: '3:4',
    cssRatio: '3 / 4',
    previewWidth: 540,
    previewHeight: 720,
    export1080: { width: 1080, height: 1440 },
    export720: { width: 720, height: 960 },
  },
  '4:5': {
    id: '4:5',
    label: '4:5 信息流',
    shortLabel: '4:5',
    cssRatio: '4 / 5',
    previewWidth: 540,
    previewHeight: 675,
    export1080: { width: 1080, height: 1350 },
    export720: { width: 720, height: 900 },
  },
  '1:1': {
    id: '1:1',
    label: '1:1 方形',
    shortLabel: '1:1',
    cssRatio: '1 / 1',
    previewWidth: 640,
    previewHeight: 640,
    export1080: { width: 1080, height: 1080 },
    export720: { width: 720, height: 720 },
  },
};

export const ALL_ASPECT_RATIOS: AspectRatio[] = ['9:16', '16:9', '3:4', '4:5', '1:1'];

export function getAspectRatioSpec(ratio?: AspectRatio): AspectRatioSpec {
  return ASPECT_RATIO_SPECS[ratio ?? '9:16'] ?? ASPECT_RATIO_SPECS['9:16'];
}

export interface SpeedCurvePresetInfo {
  id: SpeedCurvePreset;
  label: string;
  desc: string;
  /** Control points: [normalizedTime 0..1, speedMultiplier 0.25..4]. */
  points: Array<[number, number]>;
}

export const SPEED_CURVE_PRESETS: SpeedCurvePresetInfo[] = [
  {
    id: 'none',
    label: '匀速',
    desc: '标准恒定播放速度',
    points: [
      [0, 1],
      [1, 1],
    ],
  },
  {
    id: 'montage',
    label: '蒙太奇',
    desc: '慢入→高潮快切→慢出',
    points: [
      [0, 0.55],
      [0.28, 0.65],
      [0.52, 2.4],
      [0.78, 0.65],
      [1, 0.55],
    ],
  },
  {
    id: 'hero',
    label: '英雄时刻',
    desc: '快进→定格慢动作→加速冲出',
    points: [
      [0, 2.2],
      [0.25, 0.4],
      [0.72, 0.4],
      [1, 2.2],
    ],
  },
  {
    id: 'bullet',
    label: '子弹时间',
    desc: '骤降至 0.3x 超慢镜头再恢复',
    points: [
      [0, 1.5],
      [0.2, 0.3],
      [0.8, 0.3],
      [1, 1.5],
    ],
  },
  {
    id: 'jump-cut',
    label: '跳切脉冲',
    desc: '节奏感双峰加速卡点',
    points: [
      [0, 0.7],
      [0.25, 2.3],
      [0.5, 0.55],
      [0.75, 2.3],
      [1, 0.7],
    ],
  },
  {
    id: 'flash-in',
    label: '闪进',
    desc: '开场疾速冲入后平稳展示',
    points: [
      [0, 2.8],
      [0.32, 1.0],
      [1, 0.85],
    ],
  },
  {
    id: 'flash-out',
    label: '闪出',
    desc: '平稳展示后结尾疾速收尾',
    points: [
      [0, 0.85],
      [0.68, 1.0],
      [1, 2.8],
    ],
  },
];

function samplePiecewiseLinear(points: Array<[number, number]>, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  for (let i = 0; i < points.length - 1; i++) {
    const [t0, v0] = points[i];
    const [t1, v1] = points[i + 1];
    if (clamped >= t0 && clamped <= t1) {
      const span = Math.max(1e-5, t1 - t0);
      const u = (clamped - t0) / span;
      return v0 + (v1 - v0) * u;
    }
  }
  return points[points.length - 1]?.[1] ?? 1;
}

/**
 * Evaluates a CapCut/Jianying-style speed curve at normalized clip time `t` (0..1).
 * Returns:
 * - `warpedProgress`: normalized position in source clip span (0..1)
 * - `instantSpeed`: instantaneous playback speed multiplier at time `t`
 */
export function evaluateSpeedCurve(
  preset: SpeedCurvePreset | undefined,
  normalizedT: number,
  baseSpeed = 1,
  reversed = false
): { warpedProgress: number; instantSpeed: number } {
  const clampedT = Math.max(0, Math.min(1, normalizedT));
  const safeBase = Math.max(0.25, Math.min(4, baseSpeed || 1));

  if (!preset || preset === 'none') {
    const warped = reversed ? 1 - clampedT : clampedT;
    return { warpedProgress: warped, instantSpeed: safeBase };
  }

  const def = SPEED_CURVE_PRESETS.find((p) => p.id === preset);
  if (!def) {
    const warped = reversed ? 1 - clampedT : clampedT;
    return { warpedProgress: warped, instantSpeed: safeBase };
  }

  // Integrate curve over 40 steps so warped progress strictly spans [0, 1]
  const steps = 40;
  let totalArea = 0;
  let partialArea = 0;
  for (let i = 0; i < steps; i++) {
    const a = i / steps;
    const b = (i + 1) / steps;
    const mid = (a + b) / 2;
    const val = samplePiecewiseLinear(def.points, mid);
    const segArea = val * (b - a);
    totalArea += segArea;
    if (b <= clampedT) {
      partialArea += segArea;
    } else if (a < clampedT) {
      const frac = (clampedT - a) / (b - a);
      partialArea += segArea * frac;
    }
  }

  const normalizedProgress = totalArea > 0 ? Math.max(0, Math.min(1, partialArea / totalArea)) : clampedT;
  const instantCurve = samplePiecewiseLinear(def.points, clampedT);
  const warpedProgress = reversed ? 1 - normalizedProgress : normalizedProgress;
  return {
    warpedProgress,
    instantSpeed: Math.max(0.25, Math.min(4, safeBase * instantCurve)),
  };
}

export interface EvaluatedKeyframeTransform {
  scale: number;
  offsetXRatio: number;
  offsetYRatio: number;
  opacity: number;
  rotationRad: number;
}

function easeInOutQuad(u: number): number {
  return u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
}

/**
 * Smoothly interpolates clip transform keyframes at normalized clip progress `t` (0..1).
 */
export function interpolateClipKeyframes(
  keyframes: ClipKeyframe[] | undefined,
  normalizedT: number
): EvaluatedKeyframeTransform | null {
  if (!keyframes || keyframes.length === 0) return null;
  const sorted = [...keyframes].sort((a, b) => a.timeRatio - b.timeRatio);
  const t = Math.max(0, Math.min(1, normalizedT));

  if (sorted.length === 1 || t <= sorted[0].timeRatio) {
    const k = sorted[0];
    return {
      scale: k.scale,
      offsetXRatio: k.offsetX / 100,
      offsetYRatio: k.offsetY / 100,
      opacity: k.opacity,
      rotationRad: ((k.rotation ?? 0) * Math.PI) / 180,
    };
  }
  const last = sorted[sorted.length - 1];
  if (t >= last.timeRatio) {
    return {
      scale: last.scale,
      offsetXRatio: last.offsetX / 100,
      offsetYRatio: last.offsetY / 100,
      opacity: last.opacity,
      rotationRad: ((last.rotation ?? 0) * Math.PI) / 180,
    };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const k0 = sorted[i];
    const k1 = sorted[i + 1];
    if (t >= k0.timeRatio && t <= k1.timeRatio) {
      const span = Math.max(1e-5, k1.timeRatio - k0.timeRatio);
      const u = easeInOutQuad((t - k0.timeRatio) / span);
      const rot0 = k0.rotation ?? 0;
      const rot1 = k1.rotation ?? 0;
      return {
        scale: k0.scale + (k1.scale - k0.scale) * u,
        offsetXRatio: (k0.offsetX + (k1.offsetX - k0.offsetX) * u) / 100,
        offsetYRatio: (k0.offsetY + (k1.offsetY - k0.offsetY) * u) / 100,
        opacity: k0.opacity + (k1.opacity - k0.opacity) * u,
        rotationRad: ((rot0 + (rot1 - rot0) * u) * Math.PI) / 180,
      };
    }
  }
  return null;
}

/**
 * Computes BGM fade-in and fade-out gain multiplier (0..1) for a given timeline timestamp.
 */
export function computeAudioFadeMultiplier(
  timeSec: number,
  totalDurationSec: number,
  fadeInSec = 0,
  fadeOutSec = 0
): number {
  const safeTotal = Math.max(0.1, totalDurationSec);
  const t = Math.max(0, Math.min(safeTotal, timeSec));
  let mult = 1;
  if (fadeInSec > 0.02 && t < fadeInSec) {
    mult = Math.min(mult, Math.max(0, t / fadeInSec));
  }
  if (fadeOutSec > 0.02 && t > safeTotal - fadeOutSec) {
    mult = Math.min(mult, Math.max(0, (safeTotal - t) / fadeOutSec));
  }
  return Number(Math.max(0, Math.min(1, mult)).toFixed(3));
}

/**
 * Computes entrance transform & visibility for animated subtitles and overlays.
 */
export function computeEntranceAnimation(
  animation: SubtitleAnimation | OverlayAnimation | undefined,
  elapsedSec: number,
  durationSec: number
): { alpha: number; scale: number; offsetYRatio: number; revealRatio: number } {
  const anim = animation ?? 'pop';
  const t = Math.max(0, elapsedSec);
  const fadeOutWin = Math.min(0.14, durationSec * 0.2);
  const remaining = Math.max(0, durationSec - t);
  const outAlpha = remaining < fadeOutWin && fadeOutWin > 0.01 ? remaining / fadeOutWin : 1;

  if (anim === 'none') {
    return { alpha: 1, scale: 1, offsetYRatio: 0, revealRatio: 1 };
  }
  if (anim === 'fade') {
    const p = Math.min(1, t / 0.24);
    return { alpha: p * outAlpha, scale: 1, offsetYRatio: 0, revealRatio: 1 };
  }
  if (anim === 'slide-up') {
    const p = Math.min(1, t / 0.22);
    const ease = 1 - Math.pow(1 - p, 3);
    return { alpha: ease * outAlpha, scale: 1, offsetYRatio: (1 - ease) * 0.045, revealRatio: 1 };
  }
  if (anim === 'bounce') {
    const p = Math.min(1, t / 0.34);
    const overshoot = p < 0.6 ? (p / 0.6) * 1.14 : 1.14 - ((p - 0.6) / 0.4) * 0.14;
    return {
      alpha: Math.min(1, p * 2.4) * outAlpha,
      scale: 0.4 + 0.6 * overshoot,
      offsetYRatio: 0,
      revealRatio: 1,
    };
  }
  if (anim === 'typewriter') {
    const typeSpan = Math.max(0.25, Math.min(durationSec * 0.78, 1.4));
    const revealRatio = Math.max(0.05, Math.min(1, t / typeSpan));
    return { alpha: outAlpha, scale: 1, offsetYRatio: 0, revealRatio };
  }
  if (anim === 'float') {
    const p = Math.min(1, t / 0.2);
    const bob = Math.sin(t * 4.2) * 0.012;
    return { alpha: p * outAlpha, scale: 1, offsetYRatio: bob, revealRatio: 1 };
  }
  // default 'pop'
  const p = Math.min(1, t / 0.14);
  return { alpha: p * outAlpha, scale: 0.92 + 0.08 * p, offsetYRatio: 0, revealRatio: 1 };
}

/**
 * Computes how many characters in `text` should be highlighted for karaoke-style captions.
 */
export function computeKaraokeHighlightCount(
  text: string,
  elapsedInSub: number,
  durationSec: number
): number {
  const chars = Array.from(text);
  if (chars.length === 0) return 0;
  const safeDur = Math.max(0.15, durationSec);
  const progress = Math.max(0, Math.min(1, elapsedInSub / (safeDur * 0.92)));
  return Math.max(1, Math.min(chars.length, Math.ceil(progress * chars.length)));
}

/**
 * Generates deterministic rhythmic waveform bars (0.12..1) for the BGM timeline track
 * synchronized to project BPM so users can visually align cuts to beat energy.
 */
export function generateBgmWaveformBars(bpm: number, durationSec: number, barCount: number): number[] {
  const safeCount = Math.max(8, Math.min(400, Math.round(barCount)));
  const safeBpm = Math.max(60, Math.min(180, bpm || 120));
  const beatInterval = 60 / safeBpm;
  const bars: number[] = [];
  for (let i = 0; i < safeCount; i++) {
    const timeSec = (i / safeCount) * Math.max(1, durationSec);
    const beatPhase = (timeSec % beatInterval) / beatInterval;
    const barIndex = Math.floor(timeSec / beatInterval) % 4;
    const kickHit = Math.exp(-beatPhase * 5.2) * (barIndex === 0 ? 0.98 : barIndex === 2 ? 0.8 : 0.62);
    const harmonic = 0.22 + 0.18 * Math.abs(Math.sin(i * 0.73 + safeBpm * 0.05));
    bars.push(Number(Math.max(0.14, Math.min(1, kickHit * 0.72 + harmonic)).toFixed(3)));
  }
  return bars;
}

/**
 * Decodes real PCM amplitude peaks (0.1..1) from an AudioBuffer for timeline waveform rendering.
 */
export function extractWaveformPeaksFromChannelData(
  samples: Float32Array,
  barCount: number
): number[] {
  const count = Math.max(6, Math.min(120, Math.round(barCount)));
  if (samples.length === 0) return Array.from({ length: count }, () => 0.2);
  const blockSize = Math.max(1, Math.floor(samples.length / count));
  const raw: number[] = [];
  let maxPeak = 0.001;
  for (let i = 0; i < count; i++) {
    const start = i * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let peak = 0;
    for (let j = start; j < end; j += 2) {
      const a = Math.abs(samples[j]);
      if (a > peak) peak = a;
    }
    if (peak > maxPeak) maxPeak = peak;
    raw.push(peak);
  }
  return raw.map((p) => Number(Math.max(0.12, Math.min(1, p / maxPeak)).toFixed(3)));
}

export const BUILTIN_STICKER_PRESETS: Array<{ label: string; text: string }> = [
  { label: '爆款推荐', text: '🔥 爆款必看' },
  { label: '点赞关注', text: '👍 点赞收藏' },
  { label: '高能预警', text: '⚡ 高能预警' },
  { label: '划重点', text: '💡 划重点' },
  { label: '限时福利', text: '🎁 福利在最后' },
  { label: '评论区见', text: '👇 评论区见' },
  { label: '真实测评', text: '💯 实测有效' },
  { label: '绝绝子', text: '✨ 质感拉满' },
];

export const FANCY_TEXT_STYLE_CATALOG: Array<{
  id: FancyTextStyle;
  label: string;
  previewClass: string;
}> = [
  {
    id: 'neon-pink',
    label: '霓虹粉紫',
    previewClass: 'bg-fuchsia-950/80 border-fuchsia-400/70 text-fuchsia-100',
  },
  {
    id: 'gold-3d',
    label: '黑金立体',
    previewClass: 'bg-amber-950/80 border-amber-400/80 text-amber-200',
  },
  {
    id: 'comic-pop',
    label: '综艺漫画',
    previewClass: 'bg-yellow-400 border-zinc-950 text-zinc-950 font-black',
  },
  {
    id: 'glass-card',
    label: '磨砂标签',
    previewClass: 'bg-zinc-900/90 border-white/40 text-white',
  },
  {
    id: 'red-stamp',
    label: '爆款红章',
    previewClass: 'bg-rose-600 border-rose-200 text-white font-bold',
  },
];

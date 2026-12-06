import type {
  AudioConfig,
  MasterEqBandId,
  MasterEqBands,
  MasterEqPresetId,
} from '../types/studio';

export const MASTER_VOLUME_MIN = 0;
export const MASTER_VOLUME_MAX = 1.5;
export const MASTER_VOLUME_DEFAULT = 1.0;

export const MASTER_EQ_MIN_DB = -12;
export const MASTER_EQ_MAX_DB = 12;

export interface MasterEqBandDefinition {
  id: MasterEqBandId;
  frequencyHz: number;
  type: BiquadFilterType;
  q: number;
  freqLabel: string;
  labelZh: string;
  roleHintZh: string;
}

export const MASTER_EQ_BAND_DEFS: readonly MasterEqBandDefinition[] = [
  {
    id: 'sub',
    frequencyHz: 60,
    type: 'lowshelf',
    q: 0.71,
    freqLabel: '60Hz',
    labelZh: '低频',
    roleHintZh: '厚重下潜与节奏鼓点',
  },
  {
    id: 'lowMid',
    frequencyHz: 250,
    type: 'peaking',
    q: 1.05,
    freqLabel: '250Hz',
    labelZh: '暖度',
    roleHintZh: '控制闷浊感与人声厚度',
  },
  {
    id: 'mid',
    frequencyHz: 1000,
    type: 'peaking',
    q: 0.9,
    freqLabel: '1kHz',
    labelZh: '中频',
    roleHintZh: '人声主体与乐器核心',
  },
  {
    id: 'presence',
    frequencyHz: 3500,
    type: 'peaking',
    q: 1.15,
    freqLabel: '3.5kHz',
    labelZh: '人声',
    roleHintZh: '咬字清晰度与穿透力',
  },
  {
    id: 'air',
    frequencyHz: 10000,
    type: 'highshelf',
    q: 0.71,
    freqLabel: '10kHz',
    labelZh: '空气感',
    roleHintZh: '高频光泽与空间通透',
  },
] as const;

export interface MasterEqPresetDefinition {
  id: Exclude<MasterEqPresetId, 'custom'>;
  labelZh: string;
  descriptionZh: string;
  bands: MasterEqBands;
}

export function clampMasterVolume(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return MASTER_VOLUME_DEFAULT;
  return Number(Math.max(MASTER_VOLUME_MIN, Math.min(MASTER_VOLUME_MAX, value)).toFixed(2));
}

export function clampEqDb(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Number(Math.max(MASTER_EQ_MIN_DB, Math.min(MASTER_EQ_MAX_DB, value)).toFixed(1));
}

/**
 * Continuous psychoacoustic target curve for short-video broadcast mastering.
 *
 * Uses smooth log2-frequency Gaussian lobes inspired by Fletcher–Munson
 * mobile-playback compensation and studio vocal-clarity mastering:
 *  - Subtle bass weight around 60 Hz for phone/headphone fullness
 *  - Gentle low-mid de-mud dip around 240 Hz so voice & BGM stay clean
 *  - Transparent midrange equilibrium near 1 kHz
 *  - Presence lift near 3.5 kHz for immediate speech intelligibility
 *  - Smooth airy brilliance shelf above 10 kHz
 */
export function evaluateOptimalMasterCurveDb(frequencyHz: number, intensity = 1.0): number {
  const safeFreq = Math.max(20, Math.min(20000, frequencyHz));
  const safeIntensity = Math.max(0, Math.min(1.5, Number.isFinite(intensity) ? intensity : 1.0));
  const logF = Math.log2(safeFreq);

  const gaussianLobe = (centerHz: number, widthOct: number, gainDb: number) => {
    const dist = (logF - Math.log2(centerHz)) / widthOct;
    return gainDb * Math.exp(-0.5 * dist * dist);
  };

  // Weighted acoustic lobes in octave space
  const subWarmth = gaussianLobe(58, 0.95, 1.8);
  const deMudDip = gaussianLobe(245, 0.72, -2.05);
  const midBalance = gaussianLobe(1020, 0.85, 0.35);
  const vocalPresence = gaussianLobe(3550, 0.82, 2.35);
  const airSparkle = gaussianLobe(10800, 1.05, 1.55);

  const rawDb = (subWarmth + deMudDip + midBalance + vocalPresence + airSparkle) * safeIntensity;
  return clampEqDb(rawDb);
}

/**
 * Computes the default optimal 5-band master equalizer curve mathematically.
 */
export function computeOptimalDefaultEqBands(intensity = 1.0): MasterEqBands {
  return {
    sub: evaluateOptimalMasterCurveDb(60, intensity),
    lowMid: evaluateOptimalMasterCurveDb(250, intensity),
    mid: evaluateOptimalMasterCurveDb(1000, intensity),
    presence: evaluateOptimalMasterCurveDb(3500, intensity),
    air: evaluateOptimalMasterCurveDb(10000, intensity),
  };
}

export const OPTIMAL_DEFAULT_EQ_BANDS: MasterEqBands = computeOptimalDefaultEqBands(1.0);

export const MASTER_EQ_PRESETS: readonly MasterEqPresetDefinition[] = [
  {
    id: 'optimal-default',
    labelZh: '黄金均衡',
    descriptionZh: '默认函数曲线：轻提低频与人声清晰度、削减250Hz闷浊，适配手机与耳机外放',
    bands: OPTIMAL_DEFAULT_EQ_BANDS,
  },
  {
    id: 'vocal-focus',
    labelZh: '人声穿透',
    descriptionZh: '强化口播咬字与中高频存在感，收紧低频，适合干货口播与剧情旁白',
    bands: {
      sub: -1.5,
      lowMid: -2.6,
      mid: 1.0,
      presence: 4.2,
      air: 2.0,
    },
  },
  {
    id: 'cinema-bass',
    labelZh: '影院低音',
    descriptionZh: '饱满低频下潜与宽阔高频光泽，适合卡点混剪、旅拍与大片氛围',
    bands: {
      sub: 4.2,
      lowMid: 1.0,
      mid: -0.8,
      presence: 1.6,
      air: 2.2,
    },
  },
  {
    id: 'crisp-bright',
    labelZh: '清脆明亮',
    descriptionZh: '通透轻盈的高频细节，适合好物开箱、轻快 Vlog 与治愈系画面',
    bands: {
      sub: 0.4,
      lowMid: -1.4,
      mid: 0.6,
      presence: 3.0,
      air: 4.2,
    },
  },
  {
    id: 'flat',
    labelZh: '平直原声',
    descriptionZh: '全频段 0 dB 无染色直出，保留原始素材频响',
    bands: {
      sub: 0,
      lowMid: 0,
      mid: 0,
      presence: 0,
      air: 0,
    },
  },
] as const;

export function getMasterEqPresetById(
  presetId: MasterEqPresetId | undefined
): MasterEqPresetDefinition | undefined {
  if (!presetId || presetId === 'custom') return undefined;
  return MASTER_EQ_PRESETS.find((preset) => preset.id === presetId);
}

export function sanitizeMasterEqBands(
  bands: Partial<MasterEqBands> | undefined,
  fallback: MasterEqBands = OPTIMAL_DEFAULT_EQ_BANDS
): MasterEqBands {
  return {
    sub: clampEqDb(bands?.sub ?? fallback.sub),
    lowMid: clampEqDb(bands?.lowMid ?? fallback.lowMid),
    mid: clampEqDb(bands?.mid ?? fallback.mid),
    presence: clampEqDb(bands?.presence ?? fallback.presence),
    air: clampEqDb(bands?.air ?? fallback.air),
  };
}

export function matchMasterEqPresetId(bands: MasterEqBands): MasterEqPresetId {
  for (const preset of MASTER_EQ_PRESETS) {
    const matches = MASTER_EQ_BAND_DEFS.every(
      (def) => Math.abs(bands[def.id] - preset.bands[def.id]) < 0.05
    );
    if (matches) return preset.id;
  }
  return 'custom';
}

export interface ResolvedMasterAudioSettings {
  masterVolume: number;
  masterEqEnabled: boolean;
  masterEqPresetId: MasterEqPresetId;
  bands: MasterEqBands;
  /** Effective gains sent to Web Audio BiquadFilterNodes (all 0 dB when EQ is bypassed). */
  appliedBands: MasterEqBands;
}

export function resolveMasterAudioSettings(
  audio?: Partial<
    Pick<
      AudioConfig,
      'masterVolume' | 'masterEqEnabled' | 'masterEqPresetId' | 'masterEqBands'
    >
  >
): ResolvedMasterAudioSettings {
  const masterVolume = clampMasterVolume(audio?.masterVolume);
  const masterEqEnabled = audio?.masterEqEnabled !== false;
  const requestedPresetId: MasterEqPresetId = audio?.masterEqPresetId ?? 'optimal-default';
  const preset = getMasterEqPresetById(requestedPresetId);

  const bands =
    requestedPresetId === 'custom'
      ? sanitizeMasterEqBands(audio?.masterEqBands, OPTIMAL_DEFAULT_EQ_BANDS)
      : preset
        ? { ...preset.bands }
        : sanitizeMasterEqBands(audio?.masterEqBands, OPTIMAL_DEFAULT_EQ_BANDS);

  const appliedBands: MasterEqBands = masterEqEnabled
    ? bands
    : { sub: 0, lowMid: 0, mid: 0, presence: 0, air: 0 };

  return {
    masterVolume,
    masterEqEnabled,
    masterEqPresetId: preset ? preset.id : matchMasterEqPresetId(bands),
    bands,
    appliedBands,
  };
}

/**
 * Exact digital biquad transfer-function magnitude (dB) matching the Web Audio API
 * RBJ Audio EQ Cookbook formulas for `lowshelf`, `peaking`, and `highshelf`.
 */
function biquadMagnitudeDbAtFreq(
  type: BiquadFilterType,
  centerHz: number,
  q: number,
  gainDb: number,
  evalHz: number,
  sampleRate = 48000
): number {
  if (Math.abs(gainDb) < 0.001) return 0;

  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * centerHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);

  let b0 = 1;
  let b1 = 0;
  let b2 = 0;
  let a0 = 1;
  let a1 = 0;
  let a2 = 0;

  if (type === 'peaking') {
    const alpha = sinW0 / (2 * Math.max(0.1, q));
    b0 = 1 + alpha * A;
    b1 = -2 * cosW0;
    b2 = 1 - alpha * A;
    a0 = 1 + alpha / A;
    a1 = -2 * cosW0;
    a2 = 1 - alpha / A;
  } else if (type === 'lowshelf') {
    const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / 0.7071 - 1) + 2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
    b2 = A * (A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = -2 * (A - 1 + (A + 1) * cosW0);
    a2 = A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha;
  } else if (type === 'highshelf') {
    const alpha = (sinW0 / 2) * Math.sqrt((A + 1 / A) * (1 / 0.7071 - 1) + 2);
    const twoSqrtAAlpha = 2 * Math.sqrt(A) * alpha;
    b0 = A * (A + 1 + (A - 1) * cosW0 + twoSqrtAAlpha);
    b1 = -2 * A * (A - 1 + (A + 1) * cosW0);
    b2 = A * (A + 1 + (A - 1) * cosW0 - twoSqrtAAlpha);
    a0 = A + 1 - (A - 1) * cosW0 + twoSqrtAAlpha;
    a1 = 2 * (A - 1 - (A + 1) * cosW0);
    a2 = A + 1 - (A - 1) * cosW0 - twoSqrtAAlpha;
  }

  // Evaluate H(e^{jw}) at evalHz
  const w = (2 * Math.PI * evalHz) / sampleRate;
  const cosW = Math.cos(w);
  const sinW = Math.sin(w);
  const cos2W = Math.cos(2 * w);
  const sin2W = Math.sin(2 * w);

  const numRe = (b0 + b1 * cosW + b2 * cos2W) / a0;
  const numIm = (-b1 * sinW - b2 * sin2W) / a0;
  const denRe = (a0 + a1 * cosW + a2 * cos2W) / a0;
  const denIm = (-a1 * sinW - a2 * sin2W) / a0;

  const numMagSq = numRe * numRe + numIm * numIm;
  const denMagSq = Math.max(1e-12, denRe * denRe + denIm * denIm);
  return 10 * Math.log10(Math.max(1e-12, numMagSq / denMagSq));
}

export interface EqResponseSample {
  /** Normalized horizontal coordinate [0..1] on logarithmic frequency axis (30 Hz – 16 kHz). */
  xNorm: number;
  frequencyHz: number;
  gainDb: number;
}

/**
 * Computes the exact combined frequency response (in dB) of the 5-band master EQ chain
 * over 30 Hz – 16 kHz on a logarithmic axis for accurate curve rendering.
 */
export function computeEqFrequencyResponse(
  bands: MasterEqBands,
  enabled = true,
  sampleCount = 48
): EqResponseSample[] {
  const minHz = 30;
  const maxHz = 16000;
  const count = Math.max(8, Math.min(128, Math.round(sampleCount)));
  const logMin = Math.log(minHz);
  const logMax = Math.log(maxHz);
  const out: EqResponseSample[] = [];

  for (let i = 0; i < count; i++) {
    const xNorm = count > 1 ? i / (count - 1) : 0;
    const frequencyHz = Math.exp(logMin + xNorm * (logMax - logMin));
    let totalDb = 0;
    if (enabled) {
      for (const def of MASTER_EQ_BAND_DEFS) {
        totalDb += biquadMagnitudeDbAtFreq(
          def.type,
          def.frequencyHz,
          def.q,
          clampEqDb(bands[def.id]),
          frequencyHz
        );
      }
    }
    out.push({
      xNorm,
      frequencyHz,
      gainDb: Number(Math.max(-15, Math.min(15, totalDb)).toFixed(2)),
    });
  }

  return out;
}

export function formatEqDb(db: number): string {
  const rounded = Number(clampEqDb(db).toFixed(1));
  if (Math.abs(rounded) < 0.05) return '0.0 dB';
  return `${rounded > 0 ? '+' : ''}${rounded.toFixed(1)} dB`;
}

export function formatMasterVolumePercent(volume: number | undefined): string {
  return `${Math.round(clampMasterVolume(volume) * 100)}%`;
}

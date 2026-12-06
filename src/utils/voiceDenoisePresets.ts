import type { VoiceDenoisePresetId, VoiceDenoiseProfile } from '../types/studio';

export interface VoiceDenoisePresetDefinition {
  id: Exclude<VoiceDenoisePresetId, 'ai-calibrated' | 'custom'>;
  label: string;
  description: string;
  noiseGateDb: number;
  strength: number;
  highpassHz: number;
  lowpassHz: number;
  presenceBoostDb: number;
}

export const VOICE_DENOISE_PRESETS: VoiceDenoisePresetDefinition[] = [
  {
    id: 'balanced',
    label: '标准人声降噪 (Balanced)',
    description: '日常室内口播与手机录音通用，兼顾底噪清理与自然气声',
    noiseGateDb: -42,
    strength: 0.72,
    highpassHz: 95,
    lowpassHz: 11800,
    presenceBoostDb: 2.0,
  },
  {
    id: 'studio-gentle',
    label: '静谧室内轻柔 (Gentle Studio)',
    description: '安静房间或电容麦录音，仅消除轻微底噪并完整保留呼吸感',
    noiseGateDb: -50,
    strength: 0.45,
    highpassHz: 75,
    lowpassHz: 14200,
    presenceBoostDb: 1.4,
  },
  {
    id: 'podcast-warm',
    label: '播客口播清晰 (Podcast Warm)',
    description: '近讲人声专属调校，收紧句间杂音并增强中高频穿透力',
    noiseGateDb: -44,
    strength: 0.68,
    highpassHz: 85,
    lowpassHz: 13000,
    presenceBoostDb: 2.6,
  },
  {
    id: 'room-ac-hum',
    label: '空调/风扇低频抑制 (AC & Fan Hum)',
    description: '针对电脑风扇、空调低频嗡鸣与室内混响加强低切与门限',
    noiseGateDb: -38,
    strength: 0.82,
    highpassHz: 135,
    lowpassHz: 10800,
    presenceBoostDb: 2.4,
  },
  {
    id: 'outdoor-wind',
    label: '户外风噪强力清理 (Outdoor Strong)',
    description: '街头、车内或有风环境录音，高阈值深度抑制突发背景噪声',
    noiseGateDb: -32,
    strength: 0.9,
    highpassHz: 165,
    lowpassHz: 9800,
    presenceBoostDb: 3.0,
  },
];

export function getVoiceDenoisePreset(
  presetId: VoiceDenoisePresetId | undefined
): VoiceDenoisePresetDefinition {
  return (
    VOICE_DENOISE_PRESETS.find((preset) => preset.id === presetId) ?? VOICE_DENOISE_PRESETS[0]
  );
}

export interface EffectiveVoiceDenoiseSettings {
  presetId: VoiceDenoisePresetId;
  strength: number;
  noiseGateDb: number;
  highpassHz: number;
  lowpassHz: number;
  presenceBoostDb: number;
}

export function clampDenoiseNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Single source of truth for resolving active voice denoise DSP parameters
 * across InspectorPanel controls, live StudioAudioEngine playback, and export.
 */
export function resolveEffectiveDenoiseSettings(input: {
  denoisePresetId?: VoiceDenoisePresetId;
  denoiseStrength?: number;
  denoiseThresholdDb?: number;
  denoiseHighpassHz?: number;
  denoisePresenceBoostDb?: number;
  denoiseProfile?: VoiceDenoiseProfile;
}): EffectiveVoiceDenoiseSettings {
  const presetId: VoiceDenoisePresetId =
    input.denoisePresetId ?? (input.denoiseProfile ? 'ai-calibrated' : 'balanced');

  const preset = getVoiceDenoisePreset(
    presetId === 'ai-calibrated' || presetId === 'custom' ? 'balanced' : presetId
  );

  const useAiBase = presetId === 'ai-calibrated' && Boolean(input.denoiseProfile);
  const ai = input.denoiseProfile;

  const baseGateDb = useAiBase && ai ? ai.noiseGateDb : preset.noiseGateDb;
  const baseStrength = useAiBase && ai ? ai.recommendedStrength : preset.strength;
  const baseHighpassHz = useAiBase && ai ? ai.highpassHz : preset.highpassHz;
  const baseLowpassHz = useAiBase && ai ? ai.lowpassHz : preset.lowpassHz;
  const basePresenceDb = useAiBase && ai ? ai.presenceBoostDb : preset.presenceBoostDb;

  const strength = clampDenoiseNumber(
    typeof input.denoiseStrength === 'number' && Number.isFinite(input.denoiseStrength)
      ? input.denoiseStrength
      : baseStrength,
    0.1,
    1.0
  );

  const noiseGateDb = clampDenoiseNumber(
    typeof input.denoiseThresholdDb === 'number' && Number.isFinite(input.denoiseThresholdDb)
      ? input.denoiseThresholdDb
      : baseGateDb,
    -60,
    -20
  );

  const highpassHz = clampDenoiseNumber(
    typeof input.denoiseHighpassHz === 'number' && Number.isFinite(input.denoiseHighpassHz)
      ? input.denoiseHighpassHz
      : baseHighpassHz,
    60,
    220
  );

  const presenceBoostDb = clampDenoiseNumber(
    typeof input.denoisePresenceBoostDb === 'number' &&
      Number.isFinite(input.denoisePresenceBoostDb)
      ? input.denoisePresenceBoostDb
      : basePresenceDb,
    0,
    4.5
  );

  return {
    presetId,
    strength,
    noiseGateDb,
    highpassHz,
    lowpassHz: clampDenoiseNumber(baseLowpassHz, 8000, 16000),
    presenceBoostDb,
  };
}

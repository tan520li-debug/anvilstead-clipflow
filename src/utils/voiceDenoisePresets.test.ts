import { describe, expect, it } from 'vitest';
import {
  getVoiceDenoisePreset,
  resolveEffectiveDenoiseSettings,
  VOICE_DENOISE_PRESETS,
} from './voiceDenoisePresets';

describe('voiceDenoisePresets', () => {
  it('resolves named profile presets with their tuned threshold, highpass, and clarity values', () => {
    const outdoor = resolveEffectiveDenoiseSettings({
      denoisePresetId: 'outdoor-wind',
    });

    expect(outdoor.presetId).toBe('outdoor-wind');
    expect(outdoor.noiseGateDb).toBe(-32);
    expect(outdoor.highpassHz).toBe(165);
    expect(outdoor.strength).toBe(0.9);
    expect(outdoor.presenceBoostDb).toBe(3.0);
  });

  it('allows granular user overrides to supersede preset and AI profile defaults with clamping', () => {
    const custom = resolveEffectiveDenoiseSettings({
      denoisePresetId: 'custom',
      denoiseThresholdDb: -28,
      denoiseStrength: 0.85,
      denoiseHighpassHz: 140,
      denoisePresenceBoostDb: 3.2,
    });

    expect(custom.noiseGateDb).toBe(-28);
    expect(custom.strength).toBe(0.85);
    expect(custom.highpassHz).toBe(140);
    expect(custom.presenceBoostDb).toBe(3.2);

    const clamped = resolveEffectiveDenoiseSettings({
      denoisePresetId: 'custom',
      denoiseThresholdDb: -10,
      denoiseStrength: 2.5,
      denoiseHighpassHz: 500,
      denoisePresenceBoostDb: -4,
    });
    expect(clamped.noiseGateDb).toBe(-20);
    expect(clamped.strength).toBe(1.0);
    expect(clamped.highpassHz).toBe(220);
    expect(clamped.presenceBoostDb).toBe(0);
  });

  it('uses AI calibrated profile values when preset is ai-calibrated or omitted with an AI profile', () => {
    const aiResolved = resolveEffectiveDenoiseSettings({
      denoiseProfile: {
        ambientNoiseLevelDb: -45,
        snrDb: 22,
        clarityScoreBefore: 70,
        clarityScoreAfter: 92,
        detectedNoiseTypes: ['空调低频嗡鸣'],
        highpassHz: 120,
        lowpassHz: 11000,
        noiseGateDb: -36,
        presenceBoostDb: 2.5,
        recommendedStrength: 0.78,
        summary: '低频空调底噪已抑制',
      },
    });

    expect(aiResolved.presetId).toBe('ai-calibrated');
    expect(aiResolved.noiseGateDb).toBe(-36);
    expect(aiResolved.highpassHz).toBe(120);
    expect(aiResolved.presenceBoostDb).toBe(2.5);
    expect(aiResolved.strength).toBe(0.78);
  });

  it('falls back to balanced preset for unknown ids', () => {
    expect(getVoiceDenoisePreset(undefined).id).toBe(VOICE_DENOISE_PRESETS[0].id);
  });
});

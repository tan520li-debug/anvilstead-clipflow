import { describe, expect, it } from 'vitest';
import {
  clampEqDb,
  clampMasterVolume,
  computeEqFrequencyResponse,
  computeOptimalDefaultEqBands,
  evaluateOptimalMasterCurveDb,
  formatEqDb,
  formatMasterVolumePercent,
  MASTER_EQ_BAND_DEFS,
  MASTER_EQ_PRESETS,
  matchMasterEqPresetId,
  OPTIMAL_DEFAULT_EQ_BANDS,
  resolveMasterAudioSettings,
} from './masterAudioEq';

describe('masterAudioEq', () => {
  it('computes a balanced optimal default broadcast EQ curve via analytic function', () => {
    const bands = computeOptimalDefaultEqBands(1.0);
    // Gentle bass weight, clean 250Hz de-mud dip, sweet mid, crisp vocal presence, airy sheen
    expect(bands.sub).toBeGreaterThan(0.8);
    expect(bands.sub).toBeLessThan(3.0);
    expect(bands.lowMid).toBeLessThan(-1.0);
    expect(bands.lowMid).toBeGreaterThan(-3.5);
    expect(Math.abs(bands.mid)).toBeLessThan(1.2);
    expect(bands.presence).toBeGreaterThan(1.5);
    expect(bands.presence).toBeLessThan(3.8);
    expect(bands.air).toBeGreaterThan(0.8);
    expect(bands.air).toBeLessThan(3.0);
    expect(bands).toEqual(OPTIMAL_DEFAULT_EQ_BANDS);
  });

  it('scales optimal curve linearly with intensity and clamps cleanly', () => {
    expect(evaluateOptimalMasterCurveDb(3500, 0)).toBe(0);
    expect(evaluateOptimalMasterCurveDb(3500, 1.2)).toBeGreaterThan(
      evaluateOptimalMasterCurveDb(3500, 0.8)
    );
    expect(clampMasterVolume(-0.4)).toBe(0);
    expect(clampMasterVolume(2.4)).toBe(1.5);
    expect(clampMasterVolume(undefined)).toBe(1.0);
    expect(clampEqDb(-20)).toBe(-12);
    expect(clampEqDb(18)).toBe(12);
  });

  it('resolves defaults with masterVolume=1.0, masterEqEnabled=true, optimal-default preset', () => {
    const resolved = resolveMasterAudioSettings(undefined);
    expect(resolved.masterVolume).toBe(1.0);
    expect(resolved.masterEqEnabled).toBe(true);
    expect(resolved.masterEqPresetId).toBe('optimal-default');
    expect(resolved.bands).toEqual(OPTIMAL_DEFAULT_EQ_BANDS);
    expect(resolved.appliedBands).toEqual(OPTIMAL_DEFAULT_EQ_BANDS);
  });

  it('bypasses appliedBands to all zeros when masterEqEnabled is false while preserving saved bands', () => {
    const resolved = resolveMasterAudioSettings({
      masterVolume: 1.3,
      masterEqEnabled: false,
      masterEqPresetId: 'vocal-focus',
    });
    expect(resolved.masterVolume).toBe(1.3);
    expect(resolved.masterEqEnabled).toBe(false);
    expect(resolved.bands.presence).toBeGreaterThan(3);
    expect(resolved.appliedBands).toEqual({
      sub: 0,
      lowMid: 0,
      mid: 0,
      presence: 0,
      air: 0,
    });
  });

  it('resolves custom band values and matches exact preset ids', () => {
    const customBands = { sub: 3.5, lowMid: -2.0, mid: 0.5, presence: 5.0, air: 1.5 };
    const resolved = resolveMasterAudioSettings({
      masterVolume: 0.75,
      masterEqEnabled: true,
      masterEqPresetId: 'custom',
      masterEqBands: customBands,
    });
    expect(resolved.masterEqPresetId).toBe('custom');
    expect(resolved.appliedBands).toEqual(customBands);

    for (const preset of MASTER_EQ_PRESETS) {
      expect(matchMasterEqPresetId(preset.bands)).toBe(preset.id);
    }
  });

  it('computes accurate biquad frequency response curve', () => {
    const flatResp = computeEqFrequencyResponse(
      { sub: 0, lowMid: 0, mid: 0, presence: 0, air: 0 },
      true,
      32
    );
    expect(flatResp).toHaveLength(32);
    expect(flatResp.every((pt) => pt.gainDb === 0)).toBe(true);

    const bypassedResp = computeEqFrequencyResponse(OPTIMAL_DEFAULT_EQ_BANDS, false, 24);
    expect(bypassedResp.every((pt) => pt.gainDb === 0)).toBe(true);

    const vocalBoostResp = computeEqFrequencyResponse(
      { sub: 0, lowMid: 0, mid: 0, presence: 6.0, air: 0 },
      true,
      48
    );
    const near3500 = vocalBoostResp.reduce((best, cur) =>
      Math.abs(cur.frequencyHz - 3500) < Math.abs(best.frequencyHz - 3500) ? cur : best
    );
    expect(near3500.gainDb).toBeGreaterThan(5.0);
    expect(near3500.gainDb).toBeLessThan(6.5);
  });

  it('formats volume percentages and dB labels cleanly', () => {
    expect(MASTER_EQ_BAND_DEFS).toHaveLength(5);
    expect(formatMasterVolumePercent(1.25)).toBe('125%');
    expect(formatMasterVolumePercent(0)).toBe('0%');
    expect(formatEqDb(2.4)).toBe('+2.4 dB');
    expect(formatEqDb(-1.8)).toBe('-1.8 dB');
    expect(formatEqDb(0)).toBe('0.0 dB');
  });
});

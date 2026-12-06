import { describe, expect, it } from 'vitest';
import {
  BGM_CATALOG,
  BGM_PRESET_BPM,
  SFX_CATALOG,
  SFX_CATEGORY_LABELS,
  SFX_DURATION_MAP,
  VALID_BGM_PRESETS,
  VALID_SFX_TYPES,
} from './audioCatalog';

describe('audioCatalog', () => {
  it('exposes 12 unique melodic BGM presets with matching valid list and BPM table', () => {
    expect(BGM_CATALOG).toHaveLength(12);
    expect(VALID_BGM_PRESETS).toHaveLength(12);

    const uniqueIds = new Set(BGM_CATALOG.map((item) => item.id));
    expect(uniqueIds.size).toBe(12);

    for (const item of BGM_CATALOG) {
      expect(VALID_BGM_PRESETS).toContain(item.id);
      expect(BGM_PRESET_BPM[item.id]).toBe(item.bpm);
      expect(item.bpm).toBeGreaterThanOrEqual(80);
      expect(item.bpm).toBeLessThanOrEqual(140);
      expect(item.label.length).toBeGreaterThan(0);
      expect(item.descriptionEn.length).toBeGreaterThan(0);
    }

    expect(BGM_PRESET_BPM.none).toBe(120);
  });

  it('exposes 18 unique SFX types covering all four categories with positive durations', () => {
    expect(SFX_CATALOG).toHaveLength(18);
    expect(VALID_SFX_TYPES).toHaveLength(18);

    const uniqueTypes = new Set(SFX_CATALOG.map((item) => item.type));
    expect(uniqueTypes.size).toBe(18);

    const categories = new Set(SFX_CATALOG.map((item) => item.defaultCategory));
    expect(categories).toEqual(new Set(['transition', 'subtitle', 'action', 'hook']));

    for (const item of SFX_CATALOG) {
      expect(VALID_SFX_TYPES).toContain(item.type);
      expect(SFX_DURATION_MAP[item.type]).toBe(item.duration);
      expect(item.duration).toBeGreaterThan(0);
      expect(item.duration).toBeLessThanOrEqual(1.0);
      expect(SFX_CATEGORY_LABELS[item.defaultCategory]).toBeTruthy();
    }
  });
});

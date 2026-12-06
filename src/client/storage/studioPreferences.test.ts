import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_STUDIO_PREFERENCES,
  hasStoredPreference,
  loadStudioPreferences,
  saveStudioPreferences,
  STUDIO_PREFS_STORAGE_KEY,
} from './studioPreferences';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe('studioPreferences', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  beforeEach(() => {
    (globalThis as { window?: unknown }).window = {
      localStorage: createMemoryStorage(),
    };
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('defaults autoFrameExpand and autoTrimSilenceOnImport to ON (true) on a fresh workspace', () => {
    const prefs = loadStudioPreferences();
    expect(prefs.autoFrameExpand).toBe(true);
    expect(prefs.autoTrimSilenceOnImport).toBe(true);
    expect(prefs).toEqual(DEFAULT_STUDIO_PREFERENCES);
    expect(hasStoredPreference('autoFrameExpand')).toBe(false);
    expect(hasStoredPreference('autoTrimSilenceOnImport')).toBe(false);
  });

  it('persists manual OFF and ON toggles faithfully across reloads', () => {
    // User turns autoFrameExpand & autoTrimSilenceOnImport OFF and autoRewriteScript ON, plus disables watermark
    saveStudioPreferences({
      autoFrameExpand: false,
      autoTrimSilenceOnImport: false,
      autoRewriteScript: true,
      voiceDenoiseEnabled: true,
      bgmAutoDucking: false,
      exportBurnAiWatermark: false,
      magneticSnapMode: 'off',
    });

    expect(hasStoredPreference('autoFrameExpand')).toBe(true);
    expect(hasStoredPreference('autoTrimSilenceOnImport')).toBe(true);
    expect(hasStoredPreference('hideSubtitles')).toBe(false);

    // Re-read simulates reopening the app
    const reopened = loadStudioPreferences();
    expect(reopened.autoFrameExpand).toBe(false);
    expect(reopened.autoTrimSilenceOnImport).toBe(false);
    expect(reopened.autoRewriteScript).toBe(true);
    expect(reopened.voiceDenoiseEnabled).toBe(true);
    expect(reopened.bgmAutoDucking).toBe(false);
    expect(reopened.exportBurnAiWatermark).toBe(false);
    expect(reopened.magneticSnapMode).toBe('off');
    // Unmodified preferences keep defaults
    expect(reopened.autoSoundOnEdit).toBe(true);

    // User turns autoFrameExpand & autoTrimSilenceOnImport back ON; other saved toggles stay intact
    saveStudioPreferences({ autoFrameExpand: true, autoTrimSilenceOnImport: true });
    const reopenedAgain = loadStudioPreferences();
    expect(reopenedAgain.autoFrameExpand).toBe(true);
    expect(reopenedAgain.autoTrimSilenceOnImport).toBe(true);
    expect(reopenedAgain.autoRewriteScript).toBe(true);
    expect(reopenedAgain.bgmAutoDucking).toBe(false);
  });

  it('recovers safely from corrupted or invalid localStorage values', () => {
    window.localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, '{not-valid-json');
    expect(loadStudioPreferences().autoFrameExpand).toBe(true);

    window.localStorage.setItem(
      STUDIO_PREFS_STORAGE_KEY,
      JSON.stringify({
        autoFrameExpand: 'yes',
        magneticSnapMode: 'invalid-mode',
        hideSubtitles: true,
      })
    );
    const loaded = loadStudioPreferences();
    expect(loaded.autoFrameExpand).toBe(true);
    expect(loaded.magneticSnapMode).toBe('beat');
    expect(loaded.hideSubtitles).toBe(true);
  });
});

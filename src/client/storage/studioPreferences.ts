import type { MagneticSnapMode } from '../timeline/snapBeat';

export const STUDIO_PREFS_STORAGE_KEY = 'clipflow_studio_prefs_v1';

/**
 * Persistent user ON/OFF feature toggle preferences.
 *
 * Design rule:
 * - Persists ONLY feature switch states (ON/OFF / snap mode) so manually enabled
 *   or disabled controls keep their exact state across reloads, tab switches,
 *   new projects, and AI generations.
 * - Does NOT persist or lock concrete AI-chosen tags/modes (e.g. frameExpand.mode,
 *   filter, visualEffect, transition, editingStyle, bgmPreset, voiceoverVoice,
 *   viralPlugin bundle tags), so AI continues choosing specific tags automatically.
 */
export interface StudioPreferences {
  /** Auto Frame Expand (自动画面扩展) — defaults ON per user requirement. */
  autoFrameExpand: boolean;
  /** Media import: automatically analyze and trim silence from imported videos before adding to timeline. */
  autoTrimSilenceOnImport: boolean;
  /** AI Auto-Edit: auto voice + BGM + SFX toggle. */
  autoSoundOnEdit: boolean;
  /** AI Auto-Edit: let AI pick voiceover automatically. */
  autoVoiceOnEdit: boolean;
  /** AI Auto-Edit: let AI pick BGM automatically. */
  autoBgmOnEdit: boolean;
  /** Text-to-Video: auto rewrite script before generating video. */
  autoRewriteScript: boolean;
  /** Video-to-Video: mix library images / B-roll. */
  includeLibraryBroll: boolean;
  /** Video-to-Video: keep original source shot order. */
  keepOriginalOrder: boolean;
  /** Video-to-Video: generate new voiceover narration. */
  generateNewVoiceover: boolean;
  /** Timeline: hide subtitle overlay track. */
  hideSubtitles: boolean;
  /** Timeline: magnetic beat snap mode ('beat' | 'strong-beat' | 'off'). */
  magneticSnapMode: MagneticSnapMode;
  /** Audio: AI smart background noise reduction switch. */
  voiceDenoiseEnabled: boolean;
  /** Audio: gently snap sentence onset to BGM beat. */
  voiceBeatSnap: boolean;
  /** Audio: auto-duck BGM under voiceover. */
  bgmAutoDucking: boolean;
  /** Audio: built-in 5-band master equalizer toggle (defaults ON). */
  masterEqEnabled: boolean;
  /** Clip inspector: optical-flow motion smoothing switch preference. */
  motionSmoothing: boolean;
  /** Export modal: apply platform-recommended encoding preset. */
  exportMultiPlatformOptimize: boolean;
  /** Export modal: burn "AI 生成" watermark. */
  exportBurnAiWatermark: boolean;
  /** Export modal: server FFmpeg H.264 MP4 transcode. */
  exportTranscodeToH264Mp4: boolean;
  /** Export modal: show platform safe-zone overlay in preview. */
  exportShowSafeZone: boolean;
  /** Digital Human: multilingual translation toggle. */
  dhMultilingualEnabled: boolean;
  /** Digital Human: sync translated script to subtitle track. */
  dhApplyTranslatedToCaption: boolean;
  /** Digital Human: AI auto-suggest body action toggle. */
  dhAutoActionSuggestEnabled: boolean;
  /** Digital Human: voice emotion facial-muscle matching toggle. */
  dhEmotionMatchEnabled: boolean;
  /** Digital Human: mel-spectrum phoneme lip-sync alignment toggle. */
  dhPhonemeAlignEnabled: boolean;
  /** Digital Human: show live audio wave ring on PiP anchor. */
  dhShowLiveWaveRing: boolean;
  /** Digital Human: sync driven voiceover when embedding into timeline. */
  dhSyncDrivenVoiceOnEmbed: boolean;
}

export const DEFAULT_STUDIO_PREFERENCES: StudioPreferences = {
  autoFrameExpand: true,
  autoTrimSilenceOnImport: true,
  autoSoundOnEdit: true,
  autoVoiceOnEdit: true,
  autoBgmOnEdit: true,
  autoRewriteScript: false,
  includeLibraryBroll: true,
  keepOriginalOrder: false,
  generateNewVoiceover: true,
  hideSubtitles: false,
  magneticSnapMode: 'beat',
  voiceDenoiseEnabled: false,
  voiceBeatSnap: true,
  bgmAutoDucking: true,
  masterEqEnabled: true,
  motionSmoothing: false,
  exportMultiPlatformOptimize: true,
  exportBurnAiWatermark: true,
  exportTranscodeToH264Mp4: true,
  exportShowSafeZone: true,
  dhMultilingualEnabled: false,
  dhApplyTranslatedToCaption: true,
  dhAutoActionSuggestEnabled: true,
  dhEmotionMatchEnabled: true,
  dhPhonemeAlignEnabled: true,
  dhShowLiveWaveRing: true,
  dhSyncDrivenVoiceOnEmbed: true,
};

const VALID_SNAP_MODES: readonly MagneticSnapMode[] = ['beat', 'strong-beat', 'off'];

function readRawStoredPreferences(): Partial<StudioPreferences> {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(STUDIO_PREFS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Partial<StudioPreferences>;
  } catch {
    return {};
  }
}

function sanitizeStoredPreferences(raw: Partial<StudioPreferences>): Partial<StudioPreferences> {
  const clean: Partial<StudioPreferences> = {};
  (Object.keys(DEFAULT_STUDIO_PREFERENCES) as Array<keyof StudioPreferences>).forEach((key) => {
    const val = raw[key];
    if (key === 'magneticSnapMode') {
      if (typeof val === 'string' && VALID_SNAP_MODES.includes(val as MagneticSnapMode)) {
        clean.magneticSnapMode = val as MagneticSnapMode;
      }
      return;
    }
    if (typeof val === 'boolean') {
      (clean as Record<string, boolean>)[key] = val;
    }
  });
  return clean;
}

/**
 * Load all user toggle preferences with safe defaults.
 * Any toggle manually set to ON or OFF is faithfully restored.
 */
export function loadStudioPreferences(): StudioPreferences {
  const stored = sanitizeStoredPreferences(readRawStoredPreferences());
  return {
    ...DEFAULT_STUDIO_PREFERENCES,
    ...stored,
  };
}

/**
 * Check whether the user has explicitly saved a value for a given preference key.
 */
export function hasStoredPreference(key: keyof StudioPreferences): boolean {
  const stored = sanitizeStoredPreferences(readRawStoredPreferences());
  return Object.prototype.hasOwnProperty.call(stored, key);
}

/**
 * Persist a partial patch of user toggle preferences immediately (synchronously)
 * to localStorage so even rapid reloads or mid-playback toggles are never lost.
 */
export function saveStudioPreferences(patch: Partial<StudioPreferences>): StudioPreferences {
  const currentStored = sanitizeStoredPreferences(readRawStoredPreferences());
  const cleanPatch = sanitizeStoredPreferences(patch);
  const nextStored: Partial<StudioPreferences> = {
    ...currentStored,
    ...cleanPatch,
  };
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.setItem(STUDIO_PREFS_STORAGE_KEY, JSON.stringify(nextStored));
    } catch {
      // Ignore quota/private-mode storage failures gracefully.
    }
  }
  return {
    ...DEFAULT_STUDIO_PREFERENCES,
    ...nextStored,
  };
}

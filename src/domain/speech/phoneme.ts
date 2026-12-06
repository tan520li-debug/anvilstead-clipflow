import type { DigitalHumanPhonemeAlignmentProfile } from '../../types/studio';

/**
 * Lip-sync analysis stays on the anvilstead.com server.
 * The open panel keeps the profile shape so the editor can store a result it receives.
 */
export function extractMelPhonemeAlignmentFromPcm(
  _pcm: Float32Array,
  _sampleRate: number,
  options?: {
    enabled?: boolean;
    keyframeOffsetMs?: number;
    onsetAdvanceMs?: number;
    fps?: number;
  }
): DigitalHumanPhonemeAlignmentProfile {
  const fps = Math.max(20, Math.min(40, options?.fps ?? 30));
  return {
    enabled: options?.enabled !== false,
    fps,
    melBands: 0,
    keyframeOffsetMs: Math.max(-45, Math.min(45, Math.round(options?.keyframeOffsetMs ?? 0))),
    onsetAdvanceMs: Math.max(0, Math.min(35, Math.round(options?.onsetAdvanceMs ?? 0))),
    dominantVisemes: [],
    spectralSummary: '',
    formantCentroidHz: 0,
    frames: [],
    analyzedAt: new Date().toISOString(),
  };
}

import type { MediaAsset, PlatformId, TimelineClip } from '../../types/studio';

export const MIN_MEANINGFUL_SILENCE_TRIM_SEC = 0.12;
export const MIN_TRIMMED_CLIP_DURATION_SEC = 0.4;

export interface BuildSilenceTrimmedClipsOptions {
  platform: PlatformId;
  idSeed: number;
  existingClipCount: number;
  autoTrimSilence: boolean;
  motionSmoothing?: boolean;
}

export interface BuiltSilenceTrimmedClips {
  clips: TimelineClip[];
  totalDuration: number;
  trimmedSilenceSec: number;
  wasSilenceTrimmed: boolean;
}

function roundSec(value: number): number {
  return Number(Math.max(0, value).toFixed(2));
}

/**
 * Builds the timeline clip(s) to insert for a media asset.
 *
 * When `autoTrimSilence` is enabled and a video asset carries audio silence
 * analysis (`asset.audioSilenceTrim`) with meaningful silence removed, this
 * automatically constructs trimmed TimelineClip segment(s) that exclude leading,
 * trailing, and long internal silent pauses before placing them on the timeline.
 */
export function buildSilenceTrimmedClipsForAsset(
  asset: MediaAsset,
  options: BuildSilenceTrimmedClipsOptions
): BuiltSilenceTrimmedClips {
  const baseLabel = asset.name.replace(/\.[^.]+$/, '') || asset.name;
  const firstTransition = options.existingClipCount === 0 ? 'cut' : 'zoom-punch';
  const motionSmoothing = options.motionSmoothing ? true : undefined;

  const silenceTrim = asset.type === 'video' && options.autoTrimSilence ? asset.audioSilenceTrim : undefined;
  const rawSegments =
    silenceTrim && silenceTrim.trimmedSilenceSec >= MIN_MEANINGFUL_SILENCE_TRIM_SEC
      ? silenceTrim.segments
      : [];

  const validSegments = rawSegments
    .map((seg) => {
      const safeStart = roundSec(Math.max(0, Math.min(seg.startSec, Math.max(0, asset.duration - MIN_TRIMMED_CLIP_DURATION_SEC))));
      const maxEnd = Math.max(safeStart, asset.duration);
      const safeEnd = roundSec(Math.min(maxEnd, Math.max(seg.endSec, safeStart)));
      const duration = roundSec(safeEnd - safeStart);
      return { startSec: safeStart, endSec: safeEnd, duration };
    })
    .filter((seg) => seg.duration >= MIN_TRIMMED_CLIP_DURATION_SEC);

  if (validSegments.length > 0) {
    const clips: TimelineClip[] = validSegments.map((seg, index) => ({
      id:
        validSegments.length === 1
          ? `${options.platform}-clip-${options.idSeed}`
          : `${options.platform}-clip-${options.idSeed}-s${index + 1}`,
      assetId: asset.id,
      label: validSegments.length === 1 ? baseLabel : `${baseLabel} (${index + 1})`,
      trimStart: seg.startSec,
      duration: seg.duration,
      transition: index === 0 ? firstTransition : 'cut',
      motion: 'ken-burns-in',
      filter: 'cinematic',
      speed: 1,
      motionSmoothing,
    }));

    const totalDuration = roundSec(clips.reduce((sum, clip) => sum + clip.duration, 0));
    const trimmedSilenceSec = roundSec(Math.max(0, asset.duration - totalDuration));

    return {
      clips,
      totalDuration,
      trimmedSilenceSec,
      wasSilenceTrimmed: trimmedSilenceSec >= MIN_MEANINGFUL_SILENCE_TRIM_SEC,
    };
  }

  const fallbackDuration =
    asset.type === 'video' ? roundSec(Math.min(4, Math.max(1.5, asset.duration))) : 2.5;
  const fallbackClip: TimelineClip = {
    id: `${options.platform}-clip-${options.idSeed}`,
    assetId: asset.id,
    label: baseLabel,
    trimStart: 0,
    duration: fallbackDuration,
    transition: firstTransition,
    motion: 'ken-burns-in',
    filter: 'cinematic',
    speed: 1,
    motionSmoothing,
  };

  return {
    clips: [fallbackClip],
    totalDuration: fallbackDuration,
    trimmedSilenceSec: 0,
    wasSilenceTrimmed: false,
  };
}

/**
 * Resolves the best silence-trimmed `trimStart` (and optional clamped duration)
 * when replacing an existing timeline clip with a newly imported video asset.
 */
export function resolveReplacementVideoSilenceTrim(
  asset: MediaAsset,
  existingDurationSec: number,
  autoTrimSilence: boolean
): { trimStart: number; duration: number; trimmedSilenceSec: number } {
  const safeExisting = Math.max(MIN_TRIMMED_CLIP_DURATION_SEC, existingDurationSec);
  const silenceTrim = asset.type === 'video' && autoTrimSilence ? asset.audioSilenceTrim : undefined;

  if (
    !silenceTrim ||
    silenceTrim.trimmedSilenceSec < MIN_MEANINGFUL_SILENCE_TRIM_SEC ||
    silenceTrim.segments.length === 0
  ) {
    return {
      trimStart: 0,
      duration: roundSec(safeExisting),
      trimmedSilenceSec: 0,
    };
  }

  const trimStart = roundSec(
    Math.max(0, Math.min(silenceTrim.trimStart, Math.max(0, asset.duration - MIN_TRIMMED_CLIP_DURATION_SEC)))
  );
  const activeSpan = Math.max(MIN_TRIMMED_CLIP_DURATION_SEC, silenceTrim.trimEnd - trimStart);
  const duration = roundSec(Math.min(safeExisting, activeSpan));

  return {
    trimStart,
    duration,
    trimmedSilenceSec: roundSec(silenceTrim.trimmedSilenceSec),
  };
}

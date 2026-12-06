import type { TimelineClip } from '../../types/studio';

export const MIN_CLIP_DURATION = 0.3;

export interface CutClipRangeResult {
  clips: TimelineClip[];
  removedSpan: { start: number; duration: number };
  nextSelectedClipId: string;
}

/**
 * Shorten a clip by either cutting out an unwanted interior/edge range (`cut-out`)
 * or keeping only the chosen range (`keep-only`).
 *
 * `startSec` and `endSec` are relative to the clip's own timeline duration `[0, clip.duration]`.
 */
export function applyClipRangeTrim(
  clip: TimelineClip,
  clipTimelineStart: number,
  rawStartSec: number,
  rawEndSec: number,
  mode: 'cut-out' | 'keep-only',
  isVideoAsset: boolean,
  secondClipId: string
): CutClipRangeResult | null {
  const dur = Math.max(MIN_CLIP_DURATION, clip.duration);
  const startSec = Math.max(0, Math.min(dur, Number(rawStartSec.toFixed(2))));
  const endSec = Math.max(0, Math.min(dur, Number(rawEndSec.toFixed(2))));
  if (endSec - startSec < 0.1) return null;

  const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;

  if (mode === 'keep-only') {
    const keptDur = Number((endSec - startSec).toFixed(2));
    if (keptDur < MIN_CLIP_DURATION) return null;
    const nextTrimStart = isVideoAsset
      ? Number((clip.trimStart + startSec * speed).toFixed(2))
      : clip.trimStart;
    return {
      clips: [
        {
          ...clip,
          duration: keptDur,
          trimStart: nextTrimStart,
        },
      ],
      removedSpan: {
        start: Number(clipTimelineStart.toFixed(2)),
        duration: Number(Math.max(0, dur - keptDur).toFixed(2)),
      },
      nextSelectedClipId: clip.id,
    };
  }

  // mode === 'cut-out': remove [startSec, endSec]
  const cutDur = Number((endSec - startSec).toFixed(2));
  const headDur = Number(startSec.toFixed(2));
  const tailDur = Number((dur - endSec).toFixed(2));

  // Cut from head (keep only tail)
  if (headDur < MIN_CLIP_DURATION && tailDur >= MIN_CLIP_DURATION) {
    const nextTrimStart = isVideoAsset
      ? Number((clip.trimStart + endSec * speed).toFixed(2))
      : clip.trimStart;
    return {
      clips: [
        {
          ...clip,
          duration: tailDur,
          trimStart: nextTrimStart,
        },
      ],
      removedSpan: {
        start: Number(clipTimelineStart.toFixed(2)),
        duration: Number(endSec.toFixed(2)),
      },
      nextSelectedClipId: clip.id,
    };
  }

  // Cut from tail (keep only head)
  if (tailDur < MIN_CLIP_DURATION && headDur >= MIN_CLIP_DURATION) {
    return {
      clips: [
        {
          ...clip,
          duration: headDur,
        },
      ],
      removedSpan: {
        start: Number((clipTimelineStart + headDur).toFixed(2)),
        duration: Number((dur - headDur).toFixed(2)),
      },
      nextSelectedClipId: clip.id,
    };
  }

  // Cut from middle -> split into head + tail stitched together
  if (headDur >= MIN_CLIP_DURATION && tailDur >= MIN_CLIP_DURATION) {
    const headClip: TimelineClip = {
      ...clip,
      duration: headDur,
    };
    const tailClip: TimelineClip = {
      ...clip,
      id: secondClipId,
      label: clip.label.includes('(后段)') ? clip.label : `${clip.label} (后段)`,
      duration: tailDur,
      trimStart: isVideoAsset
        ? Number((clip.trimStart + endSec * speed).toFixed(2))
        : clip.trimStart,
      transition: 'cut',
    };
    return {
      clips: [headClip, tailClip],
      removedSpan: {
        start: Number((clipTimelineStart + startSec).toFixed(2)),
        duration: cutDur,
      },
      nextSelectedClipId: headClip.id,
    };
  }

  return null;
}

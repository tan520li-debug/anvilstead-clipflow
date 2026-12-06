import type { MediaAsset, TimelineClip } from '../../types/studio';
import type { BeatStrengthGrid, BeatStrengthLevel } from '../../utils/autoEditEngine';

/** Two beats, and never faster than 70 BPM. Matches the timeline snap button. */
export function beatPairSec(bpm: number): number {
  const safe = Number.isFinite(bpm) ? bpm : 70;
  return (60 / Math.max(70, safe)) * 2;
}

/** How much of a video is left after the in-point. Stills have no cap. */
export function videoRemainSec(
  trimStart: number,
  asset: Pick<MediaAsset, 'type' | 'duration'> | undefined,
): number | undefined {
  if (!asset || asset.type !== 'video' || !Number.isFinite(asset.duration)) return undefined;
  const start = Number.isFinite(trimStart) ? trimStart : 0;
  const remain = asset.duration - start;
  return remain > 0 ? remain : undefined;
}

/**
 * Round a clip to the nearest pair of beats.
 * A video cannot run past the source file.
 */
export function snapDurationToBeat(duration: number, beatSec: number, maxDuration?: number): number {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 1;
  const safeBeat = Number.isFinite(beatSec) && beatSec > 0 ? beatSec : beatPairSec(70);
  const beats = Math.max(1, Math.round(safeDuration / safeBeat));
  let next = Number(Math.max(1, beats * safeBeat).toFixed(2));
  if (maxDuration !== undefined && Number.isFinite(maxDuration) && maxDuration > 0) {
    next = Number(Math.min(next, maxDuration).toFixed(2));
  }
  return next;
}

export function snapClipsToBeat(
  clips: TimelineClip[],
  bpm: number,
  assets: Map<string, Pick<MediaAsset, 'type' | 'duration'>>,
): TimelineClip[] {
  const beatSec = beatPairSec(bpm);
  return clips.map((clip) => ({
    ...clip,
    duration: snapDurationToBeat(clip.duration, beatSec, videoRemainSec(clip.trimStart, assets.get(clip.assetId))),
  }));
}

export type MagneticSnapMode = 'off' | 'beat' | 'strong-beat';

export type MagneticSnapTargetKind =
  | 'strong-beat'
  | 'medium-beat'
  | 'weak-beat'
  | 'playhead'
  | 'none';

export interface MagneticSnapResult {
  timeSec: number;
  snapped: boolean;
  targetKind: MagneticSnapTargetKind;
  beatLevel?: BeatStrengthLevel;
  beatIndex?: number;
  barIndex?: number;
  beatInBar?: number;
  deltaSec: number;
}

/**
 * Computes magnetic beat snapping for any timeline timestamp (edge drag, slice placement, or ruler scrub)
 * using pixel-calibrated capture radius so magnetic feel stays consistent across all zoom levels.
 */
export function computeMagneticSnapTime(params: {
  rawTimeSec: number;
  beatGrid: BeatStrengthGrid;
  pxPerSecond: number;
  mode: MagneticSnapMode;
  snapThresholdPx?: number;
  minTimeSec?: number;
  maxTimeSec?: number;
  playheadTimeSec?: number;
  excludePlayhead?: boolean;
}): MagneticSnapResult {
  const minTime = params.minTimeSec ?? 0;
  const maxTime = params.maxTimeSec ?? Infinity;
  const clampedRaw = Number(
    Math.max(minTime, Math.min(maxTime, Number.isFinite(params.rawTimeSec) ? params.rawTimeSec : 0)).toFixed(2)
  );

  if (params.mode === 'off' || params.beatGrid.beats.length === 0) {
    return {
      timeSec: clampedRaw,
      snapped: false,
      targetKind: 'none',
      deltaSec: 0,
    };
  }

  const safePxPerSec = Math.max(24, Number.isFinite(params.pxPerSecond) ? params.pxPerSecond : 78);
  const thresholdPx = Math.max(4, params.snapThresholdPx ?? 13);
  const maxAllowedThresholdSec = Math.max(
    0.05,
    params.beatGrid.beatIntervalSec * (params.mode === 'strong-beat' ? 0.85 : 0.44)
  );
  const thresholdSec = Math.min(maxAllowedThresholdSec, Math.max(0.04, thresholdPx / safePxPerSec));

  let bestResult: MagneticSnapResult | null = null;
  let bestWeightedDist = Infinity;

  for (const beat of params.beatGrid.beats) {
    if (params.mode === 'strong-beat' && beat.level !== 'strong') continue;
    if (beat.timeSec < minTime - 0.005 || beat.timeSec > maxTime + 0.005) continue;

    const absDelta = Math.abs(beat.timeSec - clampedRaw);
    if (absDelta > thresholdSec + 0.001) continue;

    // Give strong downbeats slightly stronger magnetic pull when competing with neighboring targets
    const pullFactor =
      beat.level === 'strong' ? 0.82 : beat.level === 'medium' ? 0.92 : 1.0;
    const weightedDist = absDelta * pullFactor;

    if (weightedDist < bestWeightedDist) {
      bestWeightedDist = weightedDist;
      const snappedTime = Number(Math.max(minTime, Math.min(maxTime, beat.timeSec)).toFixed(2));
      bestResult = {
        timeSec: snappedTime,
        snapped: true,
        targetKind:
          beat.level === 'strong'
            ? 'strong-beat'
            : beat.level === 'medium'
              ? 'medium-beat'
              : 'weak-beat',
        beatLevel: beat.level,
        beatIndex: beat.index,
        barIndex: beat.barIndex,
        beatInBar: beat.beatInBar,
        deltaSec: Number((snappedTime - clampedRaw).toFixed(3)),
      };
    }
  }

  // Also consider snapping to the playhead cursor (when dragging clip edges)
  if (
    !params.excludePlayhead &&
    typeof params.playheadTimeSec === 'number' &&
    Number.isFinite(params.playheadTimeSec)
  ) {
    const ph = params.playheadTimeSec;
    if (ph >= minTime - 0.005 && ph <= maxTime + 0.005) {
      const absDelta = Math.abs(ph - clampedRaw);
      const playheadThreshold = Math.min(0.14, thresholdSec * 0.85);
      if (absDelta <= playheadThreshold && absDelta * 0.95 < bestWeightedDist) {
        const snappedTime = Number(Math.max(minTime, Math.min(maxTime, ph)).toFixed(2));
        bestResult = {
          timeSec: snappedTime,
          snapped: true,
          targetKind: 'playhead',
          deltaSec: Number((snappedTime - clampedRaw).toFixed(3)),
        };
      }
    }
  }

  if (bestResult) return bestResult;

  return {
    timeSec: clampedRaw,
    snapped: false,
    targetKind: 'none',
    deltaSec: 0,
  };
}

/**
 * Snaps a clip's right-edge duration drag magnetically onto the AI beat grid
 * while strictly respecting min/max duration and video source remaining duration.
 */
export function snapClipEdgeDuration(params: {
  clipStartSec: number;
  rawDurationSec: number;
  beatGrid: BeatStrengthGrid;
  pxPerSecond: number;
  mode: MagneticSnapMode;
  minDurationSec?: number;
  maxDurationSec?: number;
  playheadTimeSec?: number;
  snapThresholdPx?: number;
}): { durationSec: number; endTimeSec: number; snap: MagneticSnapResult } {
  const minDur = Math.max(0.4, params.minDurationSec ?? 0.6);
  const maxDur = Math.max(minDur, params.maxDurationSec ?? 12);
  const clampedDur = Math.max(minDur, Math.min(maxDur, params.rawDurationSec));
  const rawEnd = params.clipStartSec + clampedDur;

  const snap = computeMagneticSnapTime({
    rawTimeSec: rawEnd,
    beatGrid: params.beatGrid,
    pxPerSecond: params.pxPerSecond,
    mode: params.mode,
    snapThresholdPx: params.snapThresholdPx,
    minTimeSec: params.clipStartSec + minDur,
    maxTimeSec: params.clipStartSec + maxDur,
    playheadTimeSec: params.playheadTimeSec,
  });

  const durationSec = Number(Math.max(minDur, Math.min(maxDur, snap.timeSec - params.clipStartSec)).toFixed(2));
  const endTimeSec = Number((params.clipStartSec + durationSec).toFixed(2));

  return {
    durationSec,
    endTimeSec,
    snap: {
      ...snap,
      timeSec: endTimeSec,
    },
  };
}

/**
 * Snaps a slice/split placement point magnetically onto the AI beat grid while ensuring
 * both resulting clip halves stay at or above `minPieceDurationSec` (default 0.4s).
 */
export function snapSlicePlacementTime(params: {
  rawTimeSec: number;
  clipStartSec: number;
  clipDurationSec: number;
  beatGrid: BeatStrengthGrid;
  pxPerSecond: number;
  mode: MagneticSnapMode;
  minPieceDurationSec?: number;
  snapThresholdPx?: number;
}): MagneticSnapResult & { canSplit: boolean } {
  const minPiece = Math.max(0.25, params.minPieceDurationSec ?? 0.4);
  const minSplitTime = params.clipStartSec + minPiece;
  const maxSplitTime = params.clipStartSec + params.clipDurationSec - minPiece;

  if (maxSplitTime < minSplitTime) {
    return {
      timeSec: Number(params.rawTimeSec.toFixed(2)),
      snapped: false,
      targetKind: 'none',
      deltaSec: 0,
      canSplit: false,
    };
  }

  const snap = computeMagneticSnapTime({
    rawTimeSec: params.rawTimeSec,
    beatGrid: params.beatGrid,
    pxPerSecond: params.pxPerSecond,
    mode: params.mode,
    snapThresholdPx: params.snapThresholdPx,
    minTimeSec: minSplitTime,
    maxTimeSec: maxSplitTime,
    excludePlayhead: true,
  });

  return {
    ...snap,
    canSplit: snap.timeSec >= minSplitTime - 0.005 && snap.timeSec <= maxSplitTime + 0.005,
  };
}


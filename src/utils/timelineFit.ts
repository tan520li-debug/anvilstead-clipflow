export type FilmSkeleton =
  | 'decrescendo'
  | 'ellipsis'
  | 'crescendo'
  | 'suspense'
  | 'linear'
  | 'fragment';

/** Scale clip lengths so they add up to the duration the user set. */
export function fitDurationsToTarget(durations: number[], targetSec: number): number[] {
  if (durations.length === 0 || !Number.isFinite(targetSec) || targetSec <= 0) return durations;
  const target = Number(targetSec.toFixed(2));
  const sum = durations.reduce((total, item) => total + Math.max(0, item), 0);
  const weights =
    sum > 0
      ? durations.map((item) => Math.max(0, item) / sum)
      : durations.map(() => 1 / durations.length);
  const fitted = weights.map((weight) => Number((weight * target).toFixed(2)));
  const drift = Number((target - fitted.reduce((total, item) => total + item, 0)).toFixed(2));
  fitted[fitted.length - 1] = Number((fitted[fitted.length - 1] + drift).toFixed(2));
  return fitted;
}

/** Shot shape stays on the server. The open panel keeps the durations it was given. */
export function skeletonShapeWeight(_skeleton: FilmSkeleton, _index: number, _count: number): number {
  return 1;
}

/** Emotion ordering stays on the server. The panel falls back to its own stage labels. */
export function coreEmotionTurn(_coreEmotion: string): null {
  return null;
}

export function stagesOnSpokenOrder(lines: unknown[], _coreEmotion: string): string[] {
  return lines.map(() => 'setup');
}

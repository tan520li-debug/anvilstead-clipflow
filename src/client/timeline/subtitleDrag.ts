export type SubtitleDragMode = 'left' | 'right' | 'move';

export interface SubtitleDragInput {
  mode: SubtitleDragMode;
  origStartTime: number;
  origDuration: number;
  deltaSec: number;
  minDuration?: number;
  maxEndTime?: number;
}

export interface SubtitleDragOutput {
  startTime: number;
  duration: number;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

export function computeSubtitleDragResult(input: SubtitleDragInput): SubtitleDragOutput {
  const minDur = Math.max(0.2, input.minDuration ?? 0.4);
  const origStart = Math.max(0, Number.isFinite(input.origStartTime) ? input.origStartTime : 0);
  const origDur = Math.max(minDur, Number.isFinite(input.origDuration) ? input.origDuration : minDur);
  const origEnd = origStart + origDur;
  const maxEnd = Math.max(
    origEnd,
    Number.isFinite(input.maxEndTime) ? (input.maxEndTime as number) : origEnd + 60
  );
  const delta = Number.isFinite(input.deltaSec) ? input.deltaSec : 0;

  if (input.mode === 'left') {
    const maxStart = Math.max(0, origEnd - minDur);
    const nextStart = Math.min(maxStart, Math.max(0, origStart + delta));
    const nextDur = Math.max(minDur, origEnd - nextStart);
    return {
      startTime: round2(nextStart),
      duration: round2(nextDur),
    };
  }

  if (input.mode === 'right') {
    const maxDur = Math.max(minDur, maxEnd - origStart);
    const nextDur = Math.min(maxDur, Math.max(minDur, origDur + delta));
    return {
      startTime: round2(origStart),
      duration: round2(nextDur),
    };
  }

  // 'move'
  const maxStart = Math.max(0, maxEnd - origDur);
  const nextStart = Math.min(maxStart, Math.max(0, origStart + delta));
  return {
    startTime: round2(nextStart),
    duration: round2(origDur),
  };
}

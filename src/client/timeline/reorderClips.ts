export interface ReorderClipsResult<T extends { id: string }> {
  clips: T[];
  fromIdx: number;
  targetIdx: number;
}

/**
 * Reorders a clip array by moving the clip with `fromClipId` to the boundary slot
 * `insertBeforeIndex` (0..clips.length, where 0 is before the first clip and
 * clips.length is after the last clip).
 *
 * Returns `null` if the clip is not found or the drop produces no order change.
 */
export function reorderTimelineClips<T extends { id: string }>(
  clips: readonly T[],
  fromClipId: string,
  insertBeforeIndex: number
): ReorderClipsResult<T> | null {
  const fromIdx = clips.findIndex((c) => c.id === fromClipId);
  if (fromIdx === -1) return null;

  const clampedSlot = Math.max(0, Math.min(clips.length, Math.round(insertBeforeIndex)));
  const targetIdx = clampedSlot > fromIdx ? clampedSlot - 1 : clampedSlot;
  if (targetIdx === fromIdx) return null;

  const next = [...clips];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(targetIdx, 0, moved);

  return {
    clips: next,
    fromIdx,
    targetIdx,
  };
}

/**
 * Given a timeline horizontal cursor position (in seconds) and each clip's
 * `{ start, end }` span, determines the closest insertion slot index
 * (0..bounds.length) for drag-to-reorder visual indicator & drop placement.
 */
export function computeClipDropSlot(
  bounds: ReadonlyArray<{ start: number; end: number }>,
  cursorSec: number
): number {
  for (let i = 0; i < bounds.length; i += 1) {
    const mid = (bounds[i].start + bounds[i].end) / 2;
    if (cursorSec < mid) {
      return i;
    }
  }
  return bounds.length;
}

import type { TimelineClip } from '../../types/studio';

function formatPoint(sec: number): string {
  return sec.toFixed(2);
}

/** Reference shot for this clip. Absent when the library had no match. */
export function LibraryShotNote({
  shot,
  compact = false,
}: {
  shot?: TimelineClip['libraryShot'];
  compact?: boolean;
}) {
  if (!shot?.id) return null;
  const range = `${formatPoint(shot.tStart)}–${formatPoint(shot.tEnd)}`;
  const description = shot.description.replace(/\s+/g, ' ').trim();
  if (compact) {
    return (
      <p
        className="text-[10px] leading-tight text-amber-200/90 truncate"
        data-library-shot={shot.id}
        title={description || shot.id}
      >
        {shot.id} · {range}
        {description ? ` · ${description}` : ''}
      </p>
    );
  }
  return (
    <div className="rounded-lg border border-amber-900/40 bg-amber-950/20 px-3 py-2 space-y-0.5" data-library-shot={shot.id}>
      <p className="text-[11px] font-mono-nums text-amber-100">{shot.id}</p>
      <p className="text-[11px] font-mono-nums text-amber-200/80">{range}</p>
      {description ? <p className="text-[11px] text-zinc-300 leading-snug">{description}</p> : null}
    </div>
  );
}

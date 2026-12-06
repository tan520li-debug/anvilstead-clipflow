import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Expand, Loader2, Sparkles } from 'lucide-react';
import type {
  AspectRatio,
  FrameExpandConfig,
  FrameExpandMode,
  MediaAsset,
  TimelineClip,
} from '../../types/studio';
import { apiFetch } from '../../client/api/http';
import { useUiText } from '../../utils/i18n';
import {
  captureClipSnapshotBase64,
  describeAspectRatioLabel,
  isAspectRatioMismatched,
  type LoadedMediaElement,
} from '../../utils/canvasRenderer';

interface AutoFrameExpandCardProps {
  aspectRatio: AspectRatio;
  autoFrameExpand: boolean;
  clips: TimelineClip[];
  assets: MediaAsset[];
  selectedClip: TimelineClip | null;
  selectedAsset: MediaAsset | null;
  mediaCache: Map<string, LoadedMediaElement>;
  mediaVersion?: number;
  onToggleAutoFrameExpand: (enabled: boolean) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
}

const TARGET_DIMENSIONS: Record<AspectRatio, { w: number; h: number }> = {
  '9:16': { w: 9, h: 16 },
  '16:9': { w: 16, h: 9 },
  '3:4': { w: 3, h: 4 },
  '4:5': { w: 4, h: 5 },
  '1:1': { w: 1, h: 1 },
};

const MODE_OPTIONS: Array<{ id: FrameExpandMode; labelZh: string; labelEn: string }> = [
  { id: 'mirror-extend', labelZh: '智能延展', labelEn: 'Smart extend' },
  { id: 'smart-blur', labelZh: '电影柔焦', labelEn: 'Film blur' },
  { id: 'ambient-gradient', labelZh: '氛围渐变', labelEn: 'Gradient' },
];

export function AutoFrameExpandCard({
  aspectRatio,
  autoFrameExpand,
  clips,
  assets,
  selectedClip,
  selectedAsset,
  mediaCache,
  mediaVersion = 0,
  onToggleAutoFrameExpand,
  onUpdateClip,
}: AutoFrameExpandCardProps) {
  const { tx } = useUiText();
  const [analyzing, setAnalyzing] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const analyzedKeysRef = useRef<Set<string>>(new Set());

  const targetDim = TARGET_DIMENSIONS[aspectRatio] ?? { w: 9, h: 16 };

  const assetsById = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    for (const a of assets) map.set(a.id, a);
    return map;
  }, [assets]);

  const getMediaNaturalDims = useCallback(
    (clip: TimelineClip): { w: number; h: number } | null => {
      const el = mediaCache.get(clip.assetId);
      if (el instanceof HTMLImageElement && el.naturalWidth && el.naturalHeight) {
        return { w: el.naturalWidth, h: el.naturalHeight };
      }
      if (el instanceof HTMLVideoElement && el.videoWidth && el.videoHeight) {
        return { w: el.videoWidth, h: el.videoHeight };
      }
      const asset = assetsById.get(clip.assetId);
      if (asset && asset.width > 0 && asset.height > 0) {
        return { w: asset.width, h: asset.height };
      }
      return null;
    },
    [assetsById, mediaCache]
  );

  const mismatchedClips = useMemo(() => {
    return clips.filter((clip) => {
      const dims = getMediaNaturalDims(clip);
      if (!dims) return false;
      return isAspectRatioMismatched(dims.w, dims.h, targetDim.w, targetDim.h);
    });
  }, [clips, getMediaNaturalDims, targetDim.w, targetDim.h]);

  const selectedDims = selectedClip ? getMediaNaturalDims(selectedClip) : null;
  const selectedMismatched = Boolean(
    selectedDims && isAspectRatioMismatched(selectedDims.w, selectedDims.h, targetDim.w, targetDim.h)
  );
  const selectedRatioLabel = selectedDims
    ? describeAspectRatioLabel(selectedDims.w, selectedDims.h)
    : null;

  const analyzeClipWithAi = useCallback(
    async (clip: TimelineClip, force = false) => {
      const cacheKey = `${clip.id}:${clip.assetId}:${aspectRatio}`;
      if (!force && analyzedKeysRef.current.has(cacheKey)) return;
      const el = mediaCache.get(clip.assetId);
      const frameBase64 = captureClipSnapshotBase64(el, clip.filter, clip.colorAdjustments);
      if (!frameBase64) return;

      const dims = getMediaNaturalDims(clip) ?? { w: 1080, h: 1080 };
      analyzedKeysRef.current.add(cacheKey);
      setAnalyzing(true);
      setStatusNote(null);

      try {
        const res = await apiFetch('/api/expand-frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            frameBase64,
            sourceWidth: dims.w,
            sourceHeight: dims.h,
            targetAspectRatio: aspectRatio,
            clipLabel: clip.label,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || 'AI 分析暂不可用，已启用本地智能背景补齐。');
        }
        const nextConfig: FrameExpandConfig = {
          enabled: true,
          mode:
            data.mode === 'smart-blur' || data.mode === 'ambient-gradient'
              ? data.mode
              : 'mirror-extend',
          blurPx: typeof data.blurPx === 'number' ? data.blurPx : 26,
          featherPct: typeof data.featherPct === 'number' ? data.featherPct : 0.12,
          brightness: typeof data.brightness === 'number' ? data.brightness : 0.84,
          topColor: typeof data.topColor === 'string' ? data.topColor : undefined,
          bottomColor: typeof data.bottomColor === 'string' ? data.bottomColor : undefined,
          accentGlow: typeof data.accentGlow === 'string' ? data.accentGlow : undefined,
          reason: typeof data.reason === 'string' ? data.reason : undefined,
          aiAnalyzed: true,
        };
        onUpdateClip(clip.id, { frameExpand: nextConfig });
      } catch (err: unknown) {
        analyzedKeysRef.current.delete(cacheKey);
        setStatusNote(
          err instanceof Error ? err.message : 'AI 分析暂不可用，已启用本地智能背景补齐。'
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [aspectRatio, getMediaNaturalDims, mediaCache, onUpdateClip]
  );

  // When Auto Frame Expand is ON, let AI automatically pick the concrete mode/tag & edge colors
  // for each mismatched image clip once its image has loaded into mediaCache.
  useEffect(() => {
    if (!autoFrameExpand || analyzing) return;
    const needsAiAnalysis = (clip: TimelineClip): boolean => {
      const asset = assetsById.get(clip.assetId);
      if (asset && asset.type !== 'image') return false;
      const cacheKey = `${clip.id}:${clip.assetId}:${aspectRatio}`;
      if (analyzedKeysRef.current.has(cacheKey)) return false;
      return !clip.frameExpand?.topColor || clip.frameExpand?.aiAnalyzed === false;
    };

    const targetClip =
      selectedClip && selectedMismatched && needsAiAnalysis(selectedClip)
        ? selectedClip
        : mismatchedClips.find(needsAiAnalysis);
    if (!targetClip) return;
    void analyzeClipWithAi(targetClip, false);
  }, [
    autoFrameExpand,
    analyzing,
    aspectRatio,
    selectedClip,
    selectedMismatched,
    mismatchedClips,
    assetsById,
    mediaVersion,
    analyzeClipWithAi,
  ]);

  const activeConfig: FrameExpandConfig = selectedClip?.frameExpand ?? {
    enabled: autoFrameExpand,
    mode: 'mirror-extend',
    blurPx: 26,
    featherPct: 0.12,
    brightness: 0.84,
  };

  const handleSelectMode = (mode: FrameExpandMode) => {
    if (!autoFrameExpand) {
      onToggleAutoFrameExpand(true);
    }
    if (selectedClip) {
      onUpdateClip(selectedClip.id, {
        frameExpand: {
          ...activeConfig,
          enabled: true,
          mode,
        },
      });
    }
  };

  const handleBlurChange = (blurPx: number) => {
    if (!selectedClip) return;
    onUpdateClip(selectedClip.id, {
      frameExpand: {
        ...activeConfig,
        enabled: true,
        blurPx,
      },
    });
  };

  return (
    <div className="rounded-xl border border-zinc-800/90 bg-[#0B0D10] p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Expand className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span className="text-xs font-semibold text-zinc-100">{tx('自动画面扩展', 'Auto frame expand')}</span>
            {analyzing && <Loader2 className="w-3 h-3 animate-spin text-rose-400 shrink-0" />}
          </div>
          <p className="mt-0.5 text-[10px] leading-relaxed text-zinc-400">
            {tx(
              `照片比例与当前 ${aspectRatio} 项目不符时，保留完整画面并智能填充延展背景，避免黑边。`,
              `When a photo does not match ${aspectRatio}, keep the full frame and fill the edges.`
            )}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={autoFrameExpand}
          aria-label={tx('自动画面扩展开关', 'Auto frame expand')}
          onClick={() => onToggleAutoFrameExpand(!autoFrameExpand)}
          className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus:outline-none ${
            autoFrameExpand ? 'bg-rose-600' : 'bg-zinc-700'
          }`}
        >
          <span
            className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
              autoFrameExpand ? 'translate-x-4.5' : 'translate-x-0.5'
            }`}
          />
        </button>
      </div>

      {/* Ratio Detection Status */}
      <div className="flex items-center justify-between gap-2 text-[10px] pt-1 border-t border-zinc-800/70">
        {selectedClip && selectedRatioLabel ? (
          selectedMismatched ? (
            <span className="text-amber-300 font-medium">
              {tx('当前片段', 'This clip')} {selectedRatioLabel} ≠ {aspectRatio}
              {autoFrameExpand
                ? tx(' · 已智能补齐背景', ' · edges filled')
                : tx(' · 开启后可避免黑边/裁切', ' · turn on to avoid black bars')}
            </span>
          ) : (
            <span className="text-zinc-400">
              {tx(
                `当前片段比例 (${selectedRatioLabel}) 与项目 ${aspectRatio} 一致`,
                `This clip (${selectedRatioLabel}) matches ${aspectRatio}`
              )}
              {mismatchedClips.length > 0 ? ` · 另有 ${mismatchedClips.length} 段不符` : ''}
            </span>
          )
        ) : (
          <span className="text-zinc-400">
            {mismatchedClips.length > 0
              ? `检测到 ${mismatchedClips.length} 个比例不符片段`
              : `当前全部素材与 ${aspectRatio} 比例匹配`}
          </span>
        )}
      </div>

      {autoFrameExpand && (
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-zinc-400">{tx('扩展方式', 'Fill style')}</span>
            <span className="text-emerald-300/90">
              {selectedClip?.frameExpand?.aiAnalyzed
                ? tx('AI 已按画面自动选择', 'Chosen from the image')
                : tx('AI 自动匹配标签', 'Auto match')}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {MODE_OPTIONS.map((opt) => {
              const active = activeConfig.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSelectMode(opt.id)}
                  className={`py-1 px-2 rounded-md text-[10px] font-medium border transition-colors ${
                    active
                      ? 'border-rose-500/70 bg-rose-500/15 text-rose-100'
                      : 'border-zinc-800 bg-[#11141B] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tx(opt.labelZh, opt.labelEn)}
                </button>
              );
            })}
          </div>

          {selectedClip && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                <span>{tx('边缘柔化与背景虚化', 'Edge softness')}</span>
                <span className="font-mono-nums text-zinc-300">
                  {Math.round(activeConfig.blurPx ?? 26)}px
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={48}
                step={2}
                value={activeConfig.blurPx ?? 26}
                onChange={(e) => handleBlurChange(Number(e.target.value))}
                className="w-full accent-rose-500 h-1.5 bg-zinc-800 rounded-lg cursor-pointer"
              />
            </div>
          )}

          {selectedClip && selectedAsset?.type === 'image' && (
            <button
              type="button"
              disabled={analyzing}
              onClick={() => void analyzeClipWithAi(selectedClip, true)}
              className="w-full py-1.5 px-2.5 rounded-lg border border-zinc-700/80 hover:border-rose-500/60 bg-[#11141B] disabled:opacity-50 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin text-rose-400" />
                  <span>{tx('AI 正在分析边缘色调...', 'Matching edge color...')}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3 h-3 text-rose-400" />
                  <span>{tx('AI 智能匹配背景色调', 'Match background color')}</span>
                </>
              )}
            </button>
          )}

          {selectedClip?.frameExpand?.reason && (
            <p className="text-[10px] text-emerald-300/90 leading-relaxed">
              {selectedClip.frameExpand.reason}
            </p>
          )}

          {statusNote && (
            <p className="text-[10px] text-amber-300/90 leading-relaxed">{statusNote}</p>
          )}
        </div>
      )}
    </div>
  );
}

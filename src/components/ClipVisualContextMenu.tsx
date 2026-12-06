import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Camera,
  Copy,
  Film,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ColorFilter,
  MediaAsset,
  TimelineClip,
  TransitionType,
  VisualEffectType,
} from '../types/studio';
import {
  TRANSITION_CATALOG,
  VISUAL_EFFECT_CATALOG,
  transitionName,
  visualEffectName,
} from '../utils/effectsCatalog';
import { ClipVisualEditor, type EmotionSceneEditParams } from './ClipVisualEditor';
import { useUiText } from '../utils/i18n';

interface ClipVisualContextMenuProps {
  clip: TimelineClip;
  x: number;
  y: number;
  assets: MediaAsset[];
  defaultEmotion?: string;
  canDelete?: boolean;
  onReplaceAsset: (clipId: string, assetId: string) => void;
  onReplaceWithFile: (clipId: string, file: File) => void | Promise<void>;
  onRegenerateEmotionScene: (
    clipId: string,
    params: EmotionSceneEditParams
  ) => void | Promise<void>;
  onUpdateClip?: (clipId: string, patch: Partial<TimelineClip>) => void;
  onPreviewTransitionAtCut?: (clipId: string) => void;
  onOpenCameraRecord?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onDeleteClip?: (clipId: string) => void;
  onClose: () => void;
}

type ClipMenuTab = 'media' | 'transition' | 'effect';

const MENU_WIDTH = 344;
const VIEWPORT_PADDING = 12;

const FILTER_OPTIONS: Array<{ id: ColorFilter; zh: string; en: string }> = [
  { id: 'natural', zh: '原色', en: 'Natural' },
  { id: 'cinematic', zh: '电影感', en: 'Cinematic' },
  { id: 'vibrant', zh: '鲜明高饱和', en: 'Vibrant' },
  { id: 'warm-film', zh: '暖调胶片', en: 'Warm film' },
  { id: 'cool-clean', zh: '清爽通透', en: 'Cool clean' },
];

const SPEED_OPTIONS = [0.5, 1, 1.25, 1.5, 2];

export function ClipVisualContextMenu({
  clip,
  x,
  y,
  assets,
  defaultEmotion,
  canDelete = false,
  onReplaceAsset,
  onReplaceWithFile,
  onRegenerateEmotionScene,
  onUpdateClip,
  onPreviewTransitionAtCut,
  onOpenCameraRecord,
  onDuplicateClip,
  onDeleteClip,
  onClose,
}: ClipVisualContextMenuProps) {
  const { uiLang, tx } = useUiText();
  const menuRef = useRef<HTMLDivElement | null>(null);
  const directFileRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<ClipMenuTab>('media');
  const [uploading, setUploading] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: x, top: y });

  useLayoutEffect(() => {
    const el = menuRef.current;
    const width = el?.offsetWidth || MENU_WIDTH;
    const height = el?.offsetHeight || 360;
    const maxLeft = Math.max(VIEWPORT_PADDING, window.innerWidth - width - VIEWPORT_PADDING);
    const maxTop = Math.max(VIEWPORT_PADDING, window.innerHeight - height - VIEWPORT_PADDING);
    const clampedLeft = Math.min(Math.max(VIEWPORT_PADDING, x), maxLeft);
    const preferredTop = y + height + VIEWPORT_PADDING > window.innerHeight ? y - height - 8 : y;
    const clampedTop = Math.min(Math.max(VIEWPORT_PADDING, preferredTop), maxTop);
    setPos({ left: clampedLeft, top: clampedTop });
  }, [x, y, tab]);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  const currentAsset = assets.find((a) => a.id === clip.assetId);

  const handleDirectUpload = async (file: File) => {
    setUploading(true);
    try {
      await onReplaceWithFile(clip.id, file);
      onClose();
    } finally {
      setUploading(false);
    }
  };

  const handleSelectTransition = (nextTransition: TransitionType) => {
    onUpdateClip?.(clip.id, { transition: nextTransition });
    onPreviewTransitionAtCut?.(clip.id);
  };

  const handleSelectVisualEffect = (nextEffect: VisualEffectType) => {
    onUpdateClip?.(clip.id, {
      visualEffect: nextEffect,
      visualEffectIntensity: clip.visualEffectIntensity ?? 0.65,
    });
  };

  return (
    <div
      ref={menuRef}
      role="dialog"
      aria-label={`编辑片段 ${clip.label}`}
      style={{ left: `${pos.left}px`, top: `${pos.top}px`, width: `${MENU_WIDTH}px` }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/75 p-2.5 space-y-2.5"
    >
      <input
        ref={directFileRef}
        type="file"
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleDirectUpload(f);
          e.target.value = '';
        }}
      />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
        <div className="flex items-center gap-1.5 min-w-0">
          <Film className="w-3.5 h-3.5 text-rose-400 shrink-0" />
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-zinc-100 truncate">
              {tx('片段右键菜单', 'Clip menu')} · {clip.label}
            </p>
            {currentAsset && (
              <p className="text-[10px] text-zinc-400 truncate">
                {tx('当前素材：', 'Current: ')}{currentAsset.name}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          title={tx('关闭 (Esc)', 'Close (Esc)')}
          className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 transition-colors shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mode Tabs */}
      <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-[#0B0D10] border border-zinc-800/90">
        <button
          type="button"
          onClick={() => setTab('media')}
          className={`py-1 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            tab === 'media'
              ? 'bg-zinc-800 text-zinc-50'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Upload className="w-3 h-3 text-emerald-400" />
          <span>{tx('替换视频', 'Replace')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('transition')}
          className={`py-1 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            tab === 'transition'
              ? 'bg-zinc-800 text-zinc-50'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <ArrowLeftRight className="w-3 h-3 text-amber-400" />
          <span>{tx('换转场', 'Transition')}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('effect')}
          className={`py-1 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors ${
            tab === 'effect'
              ? 'bg-zinc-800 text-zinc-50'
              : 'text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Sparkles className="w-3 h-3 text-rose-400" />
          <span>{tx('特效调色', 'Look')}</span>
        </button>
      </div>

      {/* Tab Body */}
      {tab === 'media' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={uploading}
              onClick={() => directFileRef.current?.click()}
              className="py-2 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>{tx('导入中…', 'Importing…')}</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 shrink-0" />
                  <span>{tx('上传视频/图片', 'Upload video or image')}</span>
                </>
              )}
            </button>

            {onOpenCameraRecord && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => {
                  onOpenCameraRecord(clip.id);
                  onClose();
                }}
                className="py-2 px-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700/80 disabled:opacity-60 text-[11px] font-semibold text-zinc-100 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Camera className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{tx('摄像头重录', 'Record with camera')}</span>
              </button>
            )}
          </div>

          <ClipVisualEditor
            clipId={clip.id}
            currentAssetId={clip.assetId}
            defaultEmotion={defaultEmotion}
            defaultHeadline={clip.label}
            assets={assets}
            onReplaceAsset={onReplaceAsset}
            onReplaceWithFile={onReplaceWithFile}
            onRegenerateEmotionScene={onRegenerateEmotionScene}
            onClose={onClose}
          />
        </div>
      )}

      {tab === 'transition' && (
        <div className="space-y-1.5">
          <div className="text-[10px] text-zinc-400 flex items-center justify-between">
            <span>{tx('点击即刻替换本段入场转场并预览', 'Click a transition to preview it')}</span>
            <span className="font-mono text-amber-300">
              {transitionName(clip.transition, uiLang)}
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5 max-h-52 overflow-y-auto pr-0.5">
            {TRANSITION_CATALOG.map((item) => {
              const active = clip.transition === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.hint}
                  onClick={() => handleSelectTransition(item.id)}
                  className={`px-2 py-1.5 rounded-lg border text-[11px] font-medium text-left truncate transition-colors ${
                    active
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                  }`}
                >
                  {transitionName(item.id, uiLang)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {tab === 'effect' && (
        <div className="space-y-2.5 max-h-60 overflow-y-auto pr-0.5">
          <div className="space-y-1">
            <div className="text-[10px] text-zinc-400">{tx('画面特效', 'Effects')}</div>
            <div className="grid grid-cols-2 gap-1.5">
              {VISUAL_EFFECT_CATALOG.map((ef) => {
                const active = (clip.visualEffect ?? 'none') === ef.id;
                return (
                  <button
                    key={ef.id}
                    type="button"
                    title={ef.hint}
                    onClick={() => handleSelectVisualEffect(ef.id)}
                    className={`px-2 py-1.5 rounded-lg border text-[11px] text-left transition-colors ${
                      active
                        ? 'border-rose-400 bg-rose-500/20 text-rose-100 font-medium'
                        : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    <div className="truncate">{visualEffectName(ef.id, uiLang)}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] text-zinc-400">{tx('色调滤镜', 'Color filter')}</div>
            <div className="flex flex-wrap gap-1.5">
              {FILTER_OPTIONS.map((f) => {
                const active = clip.filter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => onUpdateClip?.(clip.id, { filter: f.id })}
                    className={`px-2 py-1 rounded border text-[10px] transition-colors ${
                      active
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100 font-medium'
                        : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {tx(f.zh, f.en)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-[10px] text-zinc-400">{tx('片段倍速', 'Speed')}</div>
            <div className="flex items-center gap-1">
              {SPEED_OPTIONS.map((sp) => {
                const active = Math.abs((clip.speed ?? 1) - sp) < 0.05;
                return (
                  <button
                    key={sp}
                    type="button"
                    onClick={() => onUpdateClip?.(clip.id, { speed: sp })}
                    className={`flex-1 py-1 rounded border text-[10px] font-mono-nums transition-colors ${
                      active
                        ? 'border-cyan-400 bg-cyan-500/20 text-cyan-100 font-semibold'
                        : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600'
                    }`}
                  >
                    {sp}x
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Footer Actions */}
      {(onDuplicateClip || (onDeleteClip && canDelete)) && (
        <div className="pt-1.5 border-t border-zinc-800/80 flex items-center justify-between gap-1.5">
          {onDuplicateClip && (
            <button
              type="button"
              onClick={() => {
                onDuplicateClip(clip.id);
                onClose();
              }}
              className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center justify-center gap-1 transition-colors"
            >
              <Copy className="w-3 h-3" />
              <span>{tx('复制片段', 'Duplicate')}</span>
            </button>
          )}
          {onDeleteClip && canDelete && (
            <button
              type="button"
              onClick={() => {
                onDeleteClip(clip.id);
                onClose();
              }}
              className="flex-1 py-1.5 px-2 rounded-lg bg-zinc-800/80 hover:bg-red-950/70 hover:text-red-200 text-[11px] font-medium text-zinc-300 flex items-center justify-center gap-1 transition-colors"
            >
              <Trash2 className="w-3 h-3" />
              <span>{tx('删除片段', 'Delete')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

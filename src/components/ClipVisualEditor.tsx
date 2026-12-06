import { useRef, useState } from 'react';
import { Check, Image as ImageIcon, Loader2, Sparkles, Upload } from 'lucide-react';
import type { EmotionSceneMotif, EmotionVisualKey, MediaAsset } from '../types/studio';
import { CURATED_EMOTION_SCENE_STYLES } from '../utils/emotionSceneGenerator';
import { useUiText } from '../utils/i18n';

export interface EmotionSceneEditParams {
  emotion: string;
  emotionKey: EmotionVisualKey;
  sceneHeadline: string;
  sceneMotif: EmotionSceneMotif;
  scenePrompt?: string;
  showTitleOverlay?: boolean;
}

interface ClipVisualEditorProps {
  clipId: string;
  currentAssetId: string;
  defaultEmotion?: string;
  defaultHeadline?: string;
  assets: MediaAsset[];
  onReplaceAsset: (clipId: string, assetId: string) => void;
  onReplaceWithFile?: (clipId: string, file: File) => void | Promise<void>;
  onRegenerateEmotionScene?: (
    clipId: string,
    params: EmotionSceneEditParams
  ) => void | Promise<void>;
  onClose?: () => void;
}

export function ClipVisualEditor({
  clipId,
  currentAssetId,
  defaultEmotion = '温暖治愈',
  defaultHeadline = '',
  assets,
  onReplaceAsset,
  onReplaceWithFile,
  onRegenerateEmotionScene,
  onClose,
}: ClipVisualEditorProps) {
  const { tx } = useUiText();
  const [tab, setTab] = useState<'library' | 'scene'>('library');
  const [selectedPresetIdx, setSelectedPresetIdx] = useState(0);
  const [emotionInput, setEmotionInput] = useState(defaultEmotion);
  const [headlineInput, setHeadlineInput] = useState(defaultHeadline);
  const [showTitleOverlay, setShowTitleOverlay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleUploadFile = async (file: File) => {
    if (!onReplaceWithFile) return;
    setBusy(true);
    try {
      await onReplaceWithFile(clipId, file);
      onClose?.();
    } finally {
      setBusy(false);
    }
  };

  const handleRegenerate = async () => {
    if (!onRegenerateEmotionScene) return;
    const preset = CURATED_EMOTION_SCENE_STYLES[selectedPresetIdx] ?? CURATED_EMOTION_SCENE_STYLES[0];
    setBusy(true);
    setErrorText('');
    try {
      await onRegenerateEmotionScene(clipId, {
        emotion: emotionInput.trim() || preset.emotion,
        emotionKey: preset.emotionKey,
        sceneHeadline: headlineInput.trim() || emotionInput.trim() || preset.label,
        sceneMotif: preset.sceneMotif,
        scenePrompt: `${preset.label} ${emotionInput.trim()} ${headlineInput.trim()}`.trim(),
        showTitleOverlay,
      });
      onClose?.();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'DeepSeek 生图失败。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-md border border-zinc-700/90 bg-[#0B0D10] p-2 space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadFile(f);
          e.target.value = '';
        }}
      />

      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors flex items-center gap-1 ${
              tab === 'library'
                ? 'bg-emerald-600/25 text-emerald-200 border border-emerald-500/40'
                : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 border border-transparent'
            }`}
          >
            <ImageIcon className="w-3 h-3" />
            <span>{tx('素材库选图', 'Library')}</span>
          </button>
          {onRegenerateEmotionScene && (
            <button
              type="button"
              onClick={() => setTab('scene')}
              className={`px-2 py-0.5 rounded text-[10px] font-medium transition-colors flex items-center gap-1 ${
                tab === 'scene'
                  ? 'bg-violet-600/25 text-violet-200 border border-violet-500/40'
                  : 'bg-zinc-800/80 text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{tx('电影情绪配图', 'Mood still')}</span>
            </button>
          )}
        </div>

        {onReplaceWithFile && (
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-zinc-200 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <span>{tx('本地上传', 'Upload')}</span>
          </button>
        )}
      </div>

      {tab === 'library' ? (
        <div className="grid grid-cols-4 gap-1.5 max-h-36 overflow-y-auto pr-0.5">
          {assets.map((asset) => {
            const isCurrent = asset.id === currentAssetId;
            return (
              <button
                key={asset.id}
                type="button"
                title={asset.name}
                onClick={() => {
                  onReplaceAsset(clipId, asset.id);
                  onClose?.();
                }}
                className={`relative aspect-[9/12] rounded overflow-hidden border transition-all ${
                  isCurrent
                    ? 'border-emerald-400 ring-1 ring-emerald-400/70'
                    : 'border-zinc-800 hover:border-zinc-500'
                }`}
              >
                {asset.type === 'video' ? (
                  <video
                    src={asset.url}
                    muted
                    playsInline
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <img
                    src={asset.url}
                    alt={asset.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                )}
                {isCurrent && (
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center">
                    <Check className="w-2.5 h-2.5" />
                  </span>
                )}
                <span className="absolute bottom-0 inset-x-0 bg-black/75 text-[8px] text-zinc-200 px-1 py-0.5 truncate">
                  {asset.name.replace(/\.[^.]+$/, '')}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-3 gap-1.5">
            {CURATED_EMOTION_SCENE_STYLES.map((preset, idx) => {
              const selected = selectedPresetIdx === idx;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setSelectedPresetIdx(idx);
                    setEmotionInput(preset.emotion);
                  }}
                  className={`relative aspect-[9/12] rounded-md overflow-hidden border transition-all text-left ${
                    selected
                      ? 'border-violet-400 ring-1 ring-violet-400/80'
                      : 'border-zinc-800 hover:border-zinc-600'
                  }`}
                >
                  <img
                    src={preset.previewUrl}
                    alt={preset.label}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-1.5 pt-3 pb-1">
                    <span className="text-[10px] font-medium text-zinc-100 block truncate">
                      {preset.label}
                    </span>
                  </div>
                  {selected && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-violet-500 text-white flex items-center justify-center shadow">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              value={emotionInput}
              onChange={(e) => setEmotionInput(e.target.value)}
              placeholder="场景/情绪关键词（如 雨夜、海边）"
              className="rounded bg-[#11141B] border border-zinc-800 px-2 py-1 text-[10px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
            <input
              type="text"
              value={headlineInput}
              onChange={(e) => setHeadlineInput(e.target.value)}
              placeholder="可选画面标题（默认纯净无字）"
              className="rounded bg-[#11141B] border border-zinc-800 px-2 py-1 text-[10px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-violet-500"
            />
          </div>

          <label className="flex items-center gap-1.5 text-[10px] text-zinc-400 select-none cursor-pointer">
            <input
              type="checkbox"
              checked={showTitleOverlay}
              onChange={(e) => setShowTitleOverlay(e.target.checked)}
              className="rounded border-zinc-700 bg-zinc-900 accent-violet-500"
            />
            <span>在画面顶部叠加极简艺术标题（默认关闭，保留纯净电影画面）</span>
          </label>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRegenerate()}
            className="w-full py-1.5 px-2.5 rounded bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-[11px] font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            {busy ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{tx('正在从素材库选图...', 'Loading library…')}</span>
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                <span>从素材库换一张</span>
              </>
            )}
          </button>
          {errorText && (
            <p className="text-[10px] leading-snug text-rose-300 break-all">{errorText}</p>
          )}
        </div>
      )}
    </div>
  );
}

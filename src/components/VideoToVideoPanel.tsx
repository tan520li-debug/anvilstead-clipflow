import { useEffect, useRef } from 'react';
import { Clock, Copy, Film, Image as ImageIcon, Layers, Sparkles, Upload, Wand2 } from 'lucide-react';
import type {
  MediaAsset,
  TimelineClip,
  VideoRemixGoal,
  VideoToVideoAnalysis,
  VideoToVideoMode,
} from '../types/studio';

export const VIDEO_REMIX_GOALS: Array<{
  id: VideoRemixGoal;
  label: string;
  desc: string;
}> = [
  { id: 'auto', label: '✨ AI 自动判断', desc: 'AI 看完所有视频画面后，自动决定最出片的混剪方向、节奏与转场' },
  { id: 'highlight-remix', label: '高光混剪', desc: '跨视频精选最吸睛镜头交叉编排，自动去废片' },
  { id: 'viral-hook', label: '爆款强钩子', desc: '最强高光前置到前 3 秒，多机位快切提完播' },
  { id: 'story-reframe', label: '情绪叙事', desc: '多镜头故事曲线 + 统一电影感调色与情绪旁白' },
  { id: 'aesthetic-grade', label: '氛围调色', desc: '强化统一光影质感、慢动作强调与空镜呼吸感' },
  { id: 'fast-recap', label: '高燃卡点', desc: '多段变速卡点混剪，高频切换视觉冲击' },
];

const VIDEO_REMIX_EXAMPLES: Record<VideoToVideoMode, Array<{ label: string; text: string }>> = {
  'multi-remix': [
    {
      label: '多视角交叉高光',
      text: '把多条视频里最抓人的动作和特写交叉剪辑，前 3 秒放最强画面钩子，穿插空镜过渡并统一暖调电影感。',
    },
    {
      label: '探店 / Vlog 精选',
      text: '按「环境开场 → 细节特写 → 互动高光 → 氛围收尾」重排多条视频，去掉晃动拖沓片段并自动配口播。',
    },
    {
      label: '节奏卡点混剪',
      text: '快节奏交叉切换不同机位，高潮画面 0.8x 慢放突出质感，过渡镜头 1.3x 加速，整体干脆利落。',
    },
  ],
  'reference-clone': [
    {
      label: '1:1 复刻节奏',
      text: '严格提取参考爆款视频的开场钩子节奏、分镜切点长度和转场风格，用我的视频素材复刻一条同款成片。',
    },
    {
      label: '复刻风格 + 新文案',
      text: '参考该视频的视觉氛围与色调质感，按我的素材内容重新生成更自然接地气的口播和字幕。',
    },
  ],
};

interface VideoToVideoPanelProps {
  mode: VideoToVideoMode;
  onChangeMode: (mode: VideoToVideoMode) => void;
  videoAssets: MediaAsset[];
  imageAssetCount: number;
  selectedVideoIds: string[];
  onChangeSelectedVideoIds: (ids: string[]) => void;
  includeLibraryBroll: boolean;
  onToggleIncludeLibraryBroll: (val: boolean) => void;
  referenceVideoId: string;
  onChangeReferenceVideoId: (id: string) => void;
  remixTargetDuration: number;
  onChangeRemixTargetDuration: (sec: number) => void;
  remixGoal: VideoRemixGoal;
  onChangeRemixGoal: (goal: VideoRemixGoal) => void;
  remixPrompt: string;
  onChangeRemixPrompt: (val: string) => void;
  keepOriginalOrder: boolean;
  onToggleKeepOriginalOrder: (val: boolean) => void;
  generateNewVoiceover: boolean;
  onToggleGenerateNewVoiceover: (val: boolean) => void;
  onUploadVideoFiles: (files: FileList) => void;
  onOpenMediaLibrary?: () => void;
  analysis?: VideoToVideoAnalysis | null;
  isGenerating: boolean;
  currentClips?: TimelineClip[];
  onSelectClip?: (clipId: string) => void;
  onOpenClipVisualMenu?: (clipId: string, clientX: number, clientY: number) => void;
}

export function VideoToVideoPanel({
  mode,
  onChangeMode,
  videoAssets,
  imageAssetCount,
  selectedVideoIds,
  onChangeSelectedVideoIds,
  includeLibraryBroll,
  onToggleIncludeLibraryBroll,
  referenceVideoId,
  onChangeReferenceVideoId,
  remixTargetDuration,
  onChangeRemixTargetDuration,
  remixGoal,
  onChangeRemixGoal,
  remixPrompt,
  onChangeRemixPrompt,
  keepOriginalOrder,
  onToggleKeepOriginalOrder,
  generateNewVoiceover,
  onToggleGenerateNewVoiceover,
  onUploadVideoFiles,
  onOpenMediaLibrary,
  analysis = null,
  isGenerating,
  currentClips = [],
  onSelectClip,
  onOpenClipVisualMenu,
}: VideoToVideoPanelProps) {
  const sourceUploadInputRef = useRef<HTMLInputElement | null>(null);
  const referenceUploadInputRef = useRef<HTMLInputElement | null>(null);
  const pendingUploadRoleRef = useRef<'source' | 'reference' | null>(null);
  const prevVideoIdsRef = useRef<string[]>(videoAssets.map((v) => v.id));
  const selectionTouchedRef = useRef(false);

  // Automatically route newly uploaded videos to either source selection or reference video slot
  useEffect(() => {
    const prevSet = new Set(prevVideoIdsRef.current);
    const newlyAdded = videoAssets.filter((v) => !prevSet.has(v.id));
    prevVideoIdsRef.current = videoAssets.map((v) => v.id);

    if (newlyAdded.length > 0) {
      const role = pendingUploadRoleRef.current;
      pendingUploadRoleRef.current = null;
      if (role === 'reference') {
        const refVid = newlyAdded[0];
        onChangeReferenceVideoId(refVid.id);
        onChangeSelectedVideoIds(selectedVideoIds.filter((id) => id !== refVid.id));
        const refSec = Math.max(5, Math.min(120, Math.round(refVid.duration || 20)));
        onChangeRemixTargetDuration(refSec);
        return;
      }

      const addedIds = newlyAdded.map((v) => v.id);
      const validExisting = selectedVideoIds.filter(
        (id) => videoAssets.some((v) => v.id === id) && (mode !== 'reference-clone' || id !== referenceVideoId)
      );
      const merged = Array.from(new Set([...addedIds, ...validExisting]));
      onChangeSelectedVideoIds(merged);
      if (validExisting.length === 0) {
        const total = newlyAdded.reduce((sum, v) => sum + (v.duration || 12), 0);
        const smartSec = Math.max(8, Math.min(60, Math.round(total * 0.7)));
        onChangeRemixTargetDuration(smartSec);
      }
      return;
    }

    // Keep selections synced with valid videos. An empty list after the user
    // clears or unchecks stays empty; auto-pick only before they touch the list.
    const validIds = selectedVideoIds.filter((id) => videoAssets.some((v) => v.id === id));
    if (validIds.length !== selectedVideoIds.length) {
      onChangeSelectedVideoIds(validIds);
    } else if (!selectionTouchedRef.current && validIds.length === 0 && videoAssets.length > 0) {
      const candidates =
        mode === 'reference-clone' && referenceVideoId
          ? videoAssets.filter((v) => v.id !== referenceVideoId)
          : videoAssets;
      if (candidates.length > 0) {
        onChangeSelectedVideoIds(candidates.slice(0, 4).map((v) => v.id));
      }
    }
  }, [
    videoAssets,
    selectedVideoIds,
    mode,
    referenceVideoId,
    onChangeSelectedVideoIds,
    onChangeReferenceVideoId,
    onChangeRemixTargetDuration,
  ]);

  const selectedSet = new Set(selectedVideoIds);
  const selectedVideos = videoAssets.filter((v) => selectedSet.has(v.id));
  const referenceVideo = videoAssets.find((v) => v.id === referenceVideoId) ?? null;

  const combinedSourceDuration = Math.round(
    selectedVideos.reduce((sum, v) => sum + (v.duration || 10), 0)
  );
  const refDurationRounded = referenceVideo
    ? Math.max(4, Math.min(180, Math.round(referenceVideo.duration || 15)))
    : null;
  const sliderMax = Math.max(
    60,
    Math.min(120, Math.max(combinedSourceDuration, refDurationRounded ?? 20) + 15)
  );

  const activeGoalMeta =
    VIDEO_REMIX_GOALS.find((g) => g.id === remixGoal) ?? VIDEO_REMIX_GOALS[0];

  const durationPresets: Array<{ label: string; sec: number }> = [
    ...(mode === 'reference-clone' && refDurationRounded
      ? [{ label: `参考片同长 (${refDurationRounded}s)`, sec: refDurationRounded }]
      : []),
    ...(combinedSourceDuration >= 5 && combinedSourceDuration <= 120
      ? [{ label: `素材总长 (${combinedSourceDuration}s)`, sec: combinedSourceDuration }]
      : []),
    { label: '15s', sec: 15 },
    { label: '25s', sec: 25 },
    { label: '40s', sec: 40 },
    { label: '60s', sec: 60 },
  ];

  const toggleSourceVideo = (assetId: string) => {
    if (mode === 'reference-clone' && assetId === referenceVideoId) {
      return;
    }
    selectionTouchedRef.current = true;
    if (selectedSet.has(assetId)) {
      onChangeSelectedVideoIds(selectedVideoIds.filter((id) => id !== assetId));
    } else {
      onChangeSelectedVideoIds([...selectedVideoIds, assetId]);
    }
  };

  const selectAllSourceVideos = () => {
    selectionTouchedRef.current = true;
    const ids = videoAssets
      .filter((v) => mode !== 'reference-clone' || v.id !== referenceVideoId)
      .map((v) => v.id);
    onChangeSelectedVideoIds(ids);
  };

  const clearSourceVideos = () => {
    selectionTouchedRef.current = true;
    onChangeSelectedVideoIds([]);
    onOpenMediaLibrary?.();
  };

  return (
    <div className="space-y-3">
      <input
        ref={sourceUploadInputRef}
        type="file"
        accept="video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            pendingUploadRoleRef.current = 'source';
            onUploadVideoFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />
      <input
        ref={referenceUploadInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            pendingUploadRoleRef.current = 'reference';
            onUploadVideoFiles(e.target.files);
          }
          e.target.value = '';
        }}
      />

      {/* Sub-mode Switcher: Multi-Video Remix vs Reference Viral Clone */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#0B0D10] border border-sky-500/30">
        <button
          type="button"
          onClick={() => onChangeMode('multi-remix')}
          className={`py-1.5 px-2 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
            mode === 'multi-remix'
              ? 'bg-sky-600/25 text-sky-100 border border-sky-400/50'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <Layers className="w-3.5 h-3.5 shrink-0" />
          <span>多视频智能混剪</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('reference-clone')}
          className={`py-1.5 px-2 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
            mode === 'reference-clone'
              ? 'bg-violet-600/25 text-violet-100 border border-violet-400/50'
              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
          }`}
        >
          <Copy className="w-3.5 h-3.5 shrink-0" />
          <span>参考视频复刻同款</span>
        </button>
      </div>

      {/* Reference Viral Video Picker (Only in reference-clone mode) */}
      {mode === 'reference-clone' && (
        <div className="rounded-lg border border-violet-500/40 bg-[#0B0D10] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-violet-200 flex items-center gap-1">
              <Copy className="w-3.5 h-3.5 text-violet-400 shrink-0" />
              <span>1. 爆款参考视频（扒节奏模板）</span>
            </span>
            <button
              type="button"
              onClick={() => referenceUploadInputRef.current?.click()}
              className="px-2 py-0.5 rounded bg-violet-600/25 hover:bg-violet-600/40 border border-violet-400/45 text-[10px] font-medium text-violet-100 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              <span>上传参考视频</span>
            </button>
          </div>

          {referenceVideo ? (
            <div className="flex items-center gap-2 rounded-md bg-[#11141B] border border-violet-500/40 p-1.5">
              <video
                src={referenceVideo.url}
                muted
                playsInline
                className="w-12 h-14 rounded object-cover bg-black shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-medium text-zinc-100 truncate">
                  {referenceVideo.name}
                </p>
                <p className="text-[10px] font-mono-nums text-violet-300 mt-0.5">
                  参考时长 {referenceVideo.duration.toFixed(1)}s · AI 将复刻其节奏与转场
                </p>
              </div>
              <button
                type="button"
                onClick={() => onChangeReferenceVideoId('')}
                className="text-[10px] text-zinc-400 hover:text-zinc-200 px-1.5 py-0.5"
              >
                清除
              </button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {videoAssets.length > 0 && (
                <select
                  aria-label="选择已有视频作为参考爆款模板"
                  value={referenceVideoId}
                  onChange={(e) => {
                    const id = e.target.value;
                    onChangeReferenceVideoId(id);
                    if (id) {
                      onChangeSelectedVideoIds(selectedVideoIds.filter((x) => x !== id));
                      const found = videoAssets.find((v) => v.id === id);
                      if (found) {
                        onChangeRemixTargetDuration(
                          Math.max(5, Math.min(120, Math.round(found.duration || 20)))
                        );
                      }
                    }
                  }}
                  className="w-full rounded-md bg-[#11141B] border border-zinc-800 px-2 py-1.5 text-[11px] text-zinc-200 focus:outline-none focus:border-violet-400"
                >
                  <option value="">从已有视频中选择一条作参考，或点右上角上传...</option>
                  {videoAssets.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.duration.toFixed(1)}s)
                    </option>
                  ))}
                </select>
              )}
              <p className="text-[10px] text-zinc-400 leading-snug">
                上传一条你喜欢的爆款样片，AI 会抽帧扒出它的剪辑节奏、转场和色调，再用下方你的素材复刻同款。
              </p>
            </div>
          )}
        </div>
      )}

      {/* Main Source Videos Multi-Selector + Controls */}
      <div className="rounded-lg border border-sky-500/35 bg-[#0B0D10] p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-sky-200 flex items-center gap-1.5">
            <Film className="w-3.5 h-3.5 text-sky-400 shrink-0" />
            <span>
              {mode === 'reference-clone'
                ? '2. 勾选我的素材视频（可多选）'
                : '勾选多条视频跨镜头混剪'}
            </span>
          </span>
          <button
            type="button"
            onClick={() => sourceUploadInputRef.current?.click()}
            className="px-2 py-1 rounded-md bg-sky-600/25 hover:bg-sky-600/40 border border-sky-500/45 text-[10px] font-medium text-sky-100 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Upload className="w-3 h-3" />
            <span>上传多条视频</span>
          </button>
        </div>

        {selectedVideos.length > 0 && (
          <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
            <span>
              本次选用{' '}
              <span className="font-mono-nums text-sky-300 font-semibold">
                {selectedVideos.length}
              </span>{' '}
              条视频
              {combinedSourceDuration > 0 ? `（共 ${combinedSourceDuration}s）` : ''}
            </span>
            <div className="flex items-center gap-2">
              {selectedVideos.length < videoAssets.length && (
                <button
                  type="button"
                  onClick={selectAllSourceVideos}
                  className="text-sky-300 hover:text-sky-200 transition-colors"
                >
                  全选视频
                </button>
              )}
              <button
                type="button"
                onClick={clearSourceVideos}
                className="text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                清空
              </button>
            </div>
          </div>
        )}

        {selectedVideos.length === 0 ? (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => sourceUploadInputRef.current?.click()}
              className="w-full py-5 px-3 rounded-lg border border-dashed border-sky-500/40 hover:border-sky-400 bg-[#11141B] hover:bg-sky-950/20 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
            >
              <Upload className="w-4 h-4 text-sky-400" />
              <span className="text-[11px] font-medium text-zinc-200">
                一次上传 1–6 条 MP4 / MOV 原视频
              </span>
              <span className="text-[10px] text-zinc-500">
                AI 分别抽帧理解每条视频，跨镜头交叉挑选高光、统一调色并重剪成片
              </span>
            </button>
            {videoAssets.length > 0 && (
              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                <span>素材库里还有 {videoAssets.length} 条视频，没有删掉</span>
                <button
                  type="button"
                  onClick={() => onOpenMediaLibrary?.()}
                  className="text-sky-300 hover:text-sky-200 transition-colors whitespace-nowrap"
                >
                  回到素材库
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-0.5">
            {selectedVideos.map((video, index) => (
              <button
                key={video.id}
                type="button"
                onClick={() => toggleSourceVideo(video.id)}
                title="从本次选用拿掉，视频仍留在素材库"
                className="relative rounded-md overflow-hidden border text-left transition-all bg-[#11141B] border-sky-400 ring-1 ring-sky-400/60"
              >
                <div className="relative h-16 bg-black">
                  <video
                    src={video.url}
                    muted
                    playsInline
                    className="w-full h-full object-cover opacity-90"
                  />
                  <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded bg-black/80 text-[9px] font-mono-nums text-zinc-100">
                    {Number.isFinite(video.duration) ? `${video.duration.toFixed(1)}s` : ''}
                  </span>
                  <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-sky-500 text-zinc-950 text-[10px] font-bold flex items-center justify-center">
                    {index + 1}
                  </span>
                </div>
                <p className="px-1.5 py-1 text-[10px] text-zinc-200 truncate">
                  {video.name}
                </p>
              </button>
            ))}
          </div>
        )}

        {/* B-Roll photo intercut toggle */}
        <label className="flex items-start gap-2 rounded-md bg-[#11141B] border border-zinc-800/90 p-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeLibraryBroll}
            onChange={(e) => onToggleIncludeLibraryBroll(e.target.checked)}
            className="mt-0.5 accent-sky-500 rounded"
          />
          <span className="min-w-0 flex-1">
            <span className="flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-200">
              <span className="flex items-center gap-1">
                <ImageIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>自动穿插素材库照片作 B-Roll 空镜</span>
              </span>
              <span className="text-[10px] font-mono-nums text-zinc-400">
                可用 {imageAssetCount} 张
              </span>
            </span>
            <span className="block text-[10px] text-zinc-500 leading-snug mt-0.5">
              在转折或情绪节点穿插推拉空镜画面，彻底打破单机位枯燥感
            </span>
          </span>
        </label>

        {/* User-Controlled Custom Output Duration */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="v2v-duration-number"
              className="text-[11px] font-semibold text-zinc-200 flex items-center gap-1"
            >
              <Clock className="w-3.5 h-3.5 text-sky-400" />
              <span>目标成片时长（自由调节）</span>
            </label>
            <div className="flex items-center gap-1">
              <input
                id="v2v-duration-number"
                type="number"
                min={4}
                max={180}
                step={1}
                value={remixTargetDuration}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  if (Number.isFinite(val)) {
                    onChangeRemixTargetDuration(Math.max(4, Math.min(180, Math.round(val))));
                  }
                }}
                className="w-14 rounded bg-[#11141B] border border-zinc-700 px-1.5 py-0.5 text-right text-xs font-mono-nums text-sky-200 focus:outline-none focus:border-sky-400"
              />
              <span className="text-[11px] text-zinc-400">秒</span>
            </div>
          </div>

          <input
            type="range"
            aria-label="目标成片时长滑块"
            min={5}
            max={sliderMax}
            step={1}
            value={Math.min(sliderMax, Math.max(5, remixTargetDuration))}
            onChange={(e) => onChangeRemixTargetDuration(Number(e.target.value))}
            className="w-full accent-sky-500"
          />

          <div className="flex flex-wrap gap-1">
            {durationPresets.map((preset) => {
              const active = Math.abs(remixTargetDuration - preset.sec) < 0.5;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onChangeRemixTargetDuration(preset.sec)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono-nums border transition-colors whitespace-nowrap ${
                    active
                      ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                      : 'border-zinc-800 bg-[#11141B] text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Remix Goal Selector */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
          <span className="block text-[11px] font-semibold text-zinc-200">混剪方向</span>
          <div className="grid grid-cols-3 gap-1">
            {VIDEO_REMIX_GOALS.map((goal) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => onChangeRemixGoal(goal.id)}
                className={`py-1 px-1.5 rounded text-[10px] font-medium border transition-colors whitespace-nowrap ${
                  remixGoal === goal.id
                    ? 'border-sky-400/70 bg-sky-500/20 text-sky-100'
                    : 'border-zinc-800 bg-[#11141B] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {goal.label}
              </button>
            ))}
          </div>
          <p className="text-[10px] text-sky-200/80 leading-snug">{activeGoalMeta.desc}</p>
        </div>

        {/* Optional Remix Prompt */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="v2v-remix-prompt" className="text-[11px] font-medium text-zinc-300">
              二创编排指令（可留空，AI 自动策划）
            </label>
            {remixPrompt.trim() && (
              <button
                type="button"
                onClick={() => onChangeRemixPrompt('')}
                className="text-[10px] text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                清空
              </button>
            )}
          </div>
          <textarea
            id="v2v-remix-prompt"
            value={remixPrompt}
            onChange={(e) => onChangeRemixPrompt(e.target.value)}
            rows={3}
            placeholder={
              mode === 'reference-clone'
                ? '例如：照搬参考视频的快切卡点节奏，保留我素材里的产品特写镜头，配活力种草口播...'
                : '例如：跨视频挑最抓眼的高光交叉剪辑，穿插空镜过渡，统一暖阳电影感并重新配音...'
            }
            className="w-full rounded-md bg-[#11141B] border border-zinc-800 px-2.5 py-2 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-sky-500/80 resize-y"
          />
          <div className="flex flex-wrap gap-1">
            {VIDEO_REMIX_EXAMPLES[mode].map((ex) => (
              <button
                key={ex.label}
                type="button"
                onClick={() => onChangeRemixPrompt(ex.text)}
                className="px-2 py-0.5 text-[10px] font-medium text-zinc-300 bg-zinc-800/80 hover:bg-zinc-700 rounded transition-colors whitespace-nowrap"
              >
                示例：{ex.label}
              </button>
            ))}
          </div>
        </div>

        {/* Remix Options */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
          <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={keepOriginalOrder}
              onChange={(e) => onToggleKeepOriginalOrder(e.target.checked)}
              className="accent-sky-500 rounded"
            />
            <span>尽量按素材原始时间顺序推进（不把后段高光提前）</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer select-none text-[11px] text-zinc-300">
            <input
              type="checkbox"
              checked={generateNewVoiceover}
              onChange={(e) => onToggleGenerateNewVoiceover(e.target.checked)}
              className="accent-sky-500 rounded"
            />
            <span>为成片自动生成新口播与字幕</span>
          </label>
        </div>
      </div>

      {/* Analysis Result Card */}
      {analysis && !isGenerating && (
        <div className="rounded-lg border border-sky-500/35 bg-[#0B0D10] p-2.5 space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-1.5">
            <span className="font-semibold text-sky-300 flex items-center gap-1">
              <Wand2 className="w-3 h-3 shrink-0" />
              <span>
                {analysis.mode === 'reference-clone' ? '爆款复刻拆镜分析' : '多视频混剪拆镜分析'}
              </span>
            </span>
            <span className="text-[10px] font-mono-nums text-zinc-400">
              目标 {analysis.targetDurationSec}s
            </span>
          </div>

          <div className="flex flex-wrap gap-1 text-[10px]">
            {typeof analysis.sourceVideoCount === 'number' && (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-200">
                {analysis.sourceVideoCount} 条视频
              </span>
            )}
            {(analysis.brollAssetCount ?? 0) > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200">
                +{analysis.brollAssetCount} 张空镜 B-Roll
              </span>
            )}
            {analysis.referenceVideoName && (
              <span className="px-1.5 py-0.5 rounded bg-violet-500/15 border border-violet-500/35 text-violet-200 truncate max-w-[190px]">
                参考：{analysis.referenceVideoName}
              </span>
            )}
          </div>

          {analysis.referencePacingTemplate && (
            <p className="text-[10px] text-violet-200 leading-relaxed rounded bg-violet-950/30 border border-violet-500/30 px-2 py-1">
              <span className="text-violet-300 font-medium">扒出节奏模板：</span>
              {analysis.referencePacingTemplate}
            </p>
          )}

          <p className="text-[10px] text-zinc-200 leading-relaxed">
            <span className="text-zinc-500">画面理解：</span>
            {analysis.detectedSceneOverview}
          </p>
          <p className="text-[10px] text-sky-200/90 leading-relaxed">
            <span className="text-zinc-500">钩子策略：</span>
            {analysis.hookStrategy}
          </p>
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            <span className="text-zinc-500">精简优化：</span>
            {analysis.droppedSegmentsNote}
          </p>

          {analysis.highlights.length > 0 && (
            <div className="space-y-1 max-h-56 overflow-y-auto pr-0.5 pt-1 border-t border-zinc-800/80">
              {analysis.highlights.map((h, idx) => {
                const clip = currentClips[idx];
                const shortName = h.sourceAssetName?.replace(/\.[^.]+$/, '') ?? '';
                return (
                  <div
                    key={`${h.label}-${idx}`}
                    onClick={() => clip && onSelectClip?.(clip.id)}
                    onContextMenu={(e) => {
                      if (!clip || !onOpenClipVisualMenu) return;
                      e.preventDefault();
                      onSelectClip?.(clip.id);
                      onOpenClipVisualMenu(clip.id, e.clientX, e.clientY);
                    }}
                    title="点击跳转预览 · 右键可换图/替换素材"
                    className="rounded bg-[#11141B] hover:bg-zinc-900/90 border border-zinc-800/80 p-1.5 cursor-pointer space-y-0.5 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-semibold text-zinc-100 truncate">
                        镜{idx + 1} · {h.label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0 font-mono-nums">
                        {h.sourceAssetType === 'image' ? (
                          <span className="px-1 py-0.5 rounded bg-emerald-500/15 text-emerald-200 text-[9px]">
                            空镜图
                          </span>
                        ) : (
                          <span className="px-1 py-0.5 rounded bg-sky-500/15 text-sky-200 text-[9px]">
                            {h.sourceStartSec.toFixed(1)}s–{h.sourceEndSec.toFixed(1)}s
                          </span>
                        )}
                        {Math.abs(h.speed - 1) > 0.04 && (
                          <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-200 text-[9px]">
                            {h.speed}x
                          </span>
                        )}
                        <span className="text-emerald-300 text-[9px] flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" />
                          {h.score}
                        </span>
                      </div>
                    </div>
                    {shortName && (
                      <p className="text-[9px] text-zinc-500 truncate">
                        来源：{shortName}
                      </p>
                    )}
                    <p className="text-[10px] text-zinc-400 leading-snug line-clamp-2">
                      {h.reason}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

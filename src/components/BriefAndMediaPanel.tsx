import { useRef, useState } from 'react';
import { Check, FileText, Film, Image as ImageIcon, Loader2, Mic, Music, Play, Plus, RotateCcw, Scissors, Sparkles, Square, Upload, Wand2, X, Zap } from 'lucide-react';
import type {
  BgmPreset,
  ClonedVoiceProfile,
  EditingStyle,
  MediaAsset,
  NarrativeRhythmPreset,
  PlatformId,
  ScriptIntentAnalysis,
  TimelineClip,
  VideoRemixGoal,
  VideoToVideoAnalysis,
  VideoToVideoMode,
  VoiceoverVoice,
} from '../types/studio';
import { formatEditSeconds } from '../client/timeline/editSeconds';
import { apiFetch } from '../client/api/http';
import { loadStudioPreferences, saveStudioPreferences } from '../client/storage/studioPreferences';
import {
  estimateScriptDurationSeconds,
  getNarrativeRhythmConfig,
  NARRATIVE_RHYTHM_OPTIONS,
  resolveGenerationAssets,
} from '../utils/autoEditEngine';
import { BGM_CATALOG, BGM_PRESET_BPM } from '../utils/audioCatalog';
import { captureClipSnapshotBase64, type LoadedMediaElement } from '../utils/canvasRenderer';
import { ClipVisualEditor, type EmotionSceneEditParams } from './ClipVisualEditor';
import { VideoToVideoPanel } from './VideoToVideoPanel';
import { isUserUploadedPicture } from '../utils/uploadedPicture';
import { useUiText } from '../utils/i18n';

function libraryPictureNote(
  userPictureCount: number,
  tx: (zh: string, en: string) => string
): string {
  if (userPictureCount > 0) {
    return tx(
      `素材库里有 ${userPictureCount} 张你的图。成片怎么配图由 anvilstead.com 的服务器决定。`,
      `The library has ${userPictureCount} of your pictures. https://anvilstead.com decides how the cut uses them.`
    );
  }
  return tx(
    '把图片放进素材库。成片怎么配图由 anvilstead.com 的服务器决定。',
    'Add pictures to the library. https://anvilstead.com decides how the cut uses them.'
  );
}

const PRESET_VOICES: Array<{ id: VoiceoverVoice; labelZh: string; labelEn: string }> = [
  { id: 'Kore', labelZh: 'Kore · 温暖自然女声', labelEn: 'Kore · Warm female' },
  { id: 'Zephyr', labelZh: 'Zephyr · 清亮活力女声', labelEn: 'Zephyr · Bright female' },
  { id: 'Puck', labelZh: 'Puck · 轻快阳光男声', labelEn: 'Puck · Light male' },
  { id: 'Charon', labelZh: 'Charon · 沉稳磁性男声', labelEn: 'Charon · Steady male' },
  { id: 'Fenrir', labelZh: 'Fenrir · 低沉力量男声', labelEn: 'Fenrir · Deep male' },
];

interface BriefAndMediaPanelProps {
  brief: string;
  onChangeBrief: (val: string) => void;
  editingStyle: EditingStyle;
  onChangeEditingStyle: (style: EditingStyle) => void;
  narrativeRhythm?: NarrativeRhythmPreset;
  onChangeNarrativeRhythm?: (rhythm: NarrativeRhythmPreset) => void;
  targetPlatforms: PlatformId[];
  onToggleTargetPlatform: (pid: PlatformId) => void;
  targetDuration: number;
  onChangeTargetDuration: (sec: number) => void;
  bpm: number;
  onChangeBpm: (bpm: number) => void;
  isGenerating: boolean;
  aiError: string | null;
  aiMatchSummary?: string | null;
  scriptIntentAnalysis?: ScriptIntentAnalysis | null;
  videoRemixAnalysis?: VideoToVideoAnalysis | null;
  autoSoundOnEdit: boolean;
  onToggleAutoSound: (enabled: boolean) => void;
  autoVoiceOnEdit?: boolean;
  autoBgmOnEdit?: boolean;
  voiceoverVoice: VoiceoverVoice;
  activeClonedVoiceId?: string;
  clonedVoices: ClonedVoiceProfile[];
  onSelectVoiceForGen: (patch: {
    auto?: boolean;
    voiceoverVoice?: VoiceoverVoice;
    activeClonedVoiceId?: string;
  }) => void;
  onOpenVoiceClone: () => void;
  bgmPreset: BgmPreset;
  customAudioName?: string;
  isPreviewingBgm?: boolean;
  onSelectBgmForGen: (preset: BgmPreset | 'auto', nextBpm?: number) => void;
  onPreviewBgm?: (preset: BgmPreset, bpm: number) => void;
  onUploadAudio?: (file: File) => void;
  onRunAiAutoEdit: () => void;
  onRunScriptToVideo?: (
    scriptText: string,
    options?: {
      autoRewrite?: boolean;
    }
  ) => void;
  onRunVideoToVideo?: (params: {
    mode: VideoToVideoMode;
    sourceAssetIds: string[];
    includeLibraryBroll: boolean;
    referenceVideoId?: string | null;
    remixPrompt: string;
    remixGoal: VideoRemixGoal;
    targetDurationSec: number;
    keepOriginalOrder: boolean;
    generateNewVoiceover: boolean;
  }) => void;
  onRunLocalBeatSync: () => void;
  onRunSmartRemix?: () => void;
  assets: MediaAsset[];
  selectedAssetIdsForGen: string[];
  onToggleSelectAssetForGen: (assetId: string) => void;
  onSelectUploadedAssetsForGen: () => void;
  onClearSelectedAssetsForGen: () => void;
  mediaCache: Map<string, LoadedMediaElement>;
  onUploadFiles: (files: FileList) => void;
  onInsertClipToTimeline: (asset: MediaAsset) => void;
  currentClips?: TimelineClip[];
  onSelectClip?: (clipId: string) => void;
  onReplaceClipAsset?: (clipId: string, assetId: string) => void;
  onReplaceClipWithFile?: (clipId: string, file: File) => void | Promise<void>;
  onRegenerateClipEmotionScene?: (
    clipId: string,
    params: EmotionSceneEditParams
  ) => void | Promise<void>;
  onOpenClipVisualMenu?: (clipId: string, clientX: number, clientY: number) => void;
}

type PolishToneGoal = 'viral-hook' | 'storytelling' | 'conversion';

interface PolishedStoryboardResult {
  hookLine: string;
  viralAngle: string;
  shots: Array<{
    shotNumber: number;
    durationRange: string;
    visualCue: string;
    voiceoverLine: string;
  }>;
  polishedBrief: string;
}

const POLISH_TONE_OPTIONS: Array<{ id: PolishToneGoal; labelZh: string; labelEn: string }> = [
  { id: 'viral-hook', labelZh: '强钩子高完播', labelEn: 'Strong hook' },
  { id: 'storytelling', labelZh: '沉浸故事感', labelEn: 'Story feel' },
  { id: 'conversion', labelZh: '种草高转化', labelEn: 'High conversion' },
];

const DEFAULT_BRIEF_PRESETS = [
  {
    label: '穿搭形象',
    text: '气质穿搭与形象展示短视频：突出整体造型质感、服装版型细节与自信气场，开头3秒抓眼球，节奏利落有氛围感。',
  },
  {
    label: '个人IP口播',
    text: '个人IP干货分享短视频：用强共鸣观点开场，结合个人形象镜头与金句字幕，打造专业可信赖的账号人设。',
  },
  {
    label: '好物测评',
    text: '高质感好物开箱种草：聚焦产品细节特写、真实体验亮点与使用场景，节奏明快突出核心卖点。',
  },
  {
    label: '日常Vlog',
    text: '精致日常氛围感 Vlog：记录真实生活片段与情绪光影，画面连贯自然，搭配治愈系字幕与卡点节奏。',
  },
];

const SCRIPT_TO_VIDEO_EXAMPLES = [
  {
    label: '咖啡治愈日记',
    text: '每天早上的仪式感，从研磨一杯现磨咖啡豆开始。热水缓缓注入手冲壶，热气和焦糖香气瞬间散开。再把浓缩倒入冰燕麦奶里轻轻融合，坐到阳光洒满的窗边桌面，开启元气满满的一天。',
  },
  {
    label: '好物真实种草',
    text: '如果你也在找一件每天都用得上的高质感好物，今天这个一定要看完。近距离看看它的细节做工，上手体验完全超出预期，无论是日常通勤还是居家使用都特别省心，喜欢记得收藏试试。',
  },
  {
    label: '情绪生活感悟',
    text: '别总急着赶路，偶尔也要给自己留出十分钟慢下来。一束照进窗台的光、一杯刚做好的热饮，就能把紧绷的情绪悄悄抚平。认真对待每一个平凡瞬间，生活本来就很好看。',
  },
];

export function BriefAndMediaPanel({
  brief,
  onChangeBrief,
  editingStyle,
  onChangeEditingStyle,
  narrativeRhythm = 'narrative',
  onChangeNarrativeRhythm,
  targetPlatforms,
  onToggleTargetPlatform,
  targetDuration,
  onChangeTargetDuration,
  bpm,
  onChangeBpm,
  isGenerating,
  aiError,
  aiMatchSummary = null,
  scriptIntentAnalysis = null,
  videoRemixAnalysis = null,
  autoSoundOnEdit,
  onToggleAutoSound,
  autoVoiceOnEdit = true,
  autoBgmOnEdit = true,
  voiceoverVoice,
  activeClonedVoiceId,
  clonedVoices,
  onSelectVoiceForGen,
  onOpenVoiceClone,
  bgmPreset,
  customAudioName,
  isPreviewingBgm = false,
  onSelectBgmForGen,
  onPreviewBgm,
  onUploadAudio,
  onRunAiAutoEdit,
  onRunScriptToVideo,
  onRunVideoToVideo,
  onRunLocalBeatSync,
  onRunSmartRemix,
  assets,
  selectedAssetIdsForGen,
  onToggleSelectAssetForGen,
  onSelectUploadedAssetsForGen,
  onClearSelectedAssetsForGen,
  mediaCache,
  onUploadFiles,
  onInsertClipToTimeline,
  currentClips = [],
  onSelectClip,
  onReplaceClipAsset,
  onReplaceClipWithFile,
  onRegenerateClipEmotionScene,
  onOpenClipVisualMenu,
}: BriefAndMediaPanelProps) {
  const { uiLang, tx } = useUiText();
  const [activeTab, setActiveTab] = useState<'ai' | 'media'>('ai');
  const [aiMode, setAiMode] = useState<'media' | 'script' | 'video'>('media');
  const [scriptText, setScriptText] = useState('');
  const [autoRewriteScript, setAutoRewriteScript] = useState<boolean>(
    () => loadStudioPreferences().autoRewriteScript
  );
  const [rewritingScript, setRewritingScript] = useState(false);
  const [rewriteScriptError, setRewriteScriptError] = useState<string | null>(null);
  const [rewriteScriptNotice, setRewriteScriptNotice] = useState<string | null>(null);
  const [originalScriptBackup, setOriginalScriptBackup] = useState<string | null>(null);
  const [editingShotIdx, setEditingShotIdx] = useState<number | null>(null);
  const [videoMode, setVideoMode] = useState<VideoToVideoMode>('multi-remix');
  const [selectedSourceVideoIds, setSelectedSourceVideoIds] = useState<string[]>([]);
  const [includeLibraryBroll, setIncludeLibraryBroll] = useState<boolean>(
    () => loadStudioPreferences().includeLibraryBroll
  );
  const [referenceVideoId, setReferenceVideoId] = useState<string>('');
  const [videoRemixDuration, setVideoRemixDuration] = useState<number>(20);
  const [videoRemixGoal, setVideoRemixGoal] = useState<VideoRemixGoal>('auto');
  const [videoRemixPrompt, setVideoRemixPrompt] = useState<string>('');
  const [keepOriginalOrder, setKeepOriginalOrder] = useState<boolean>(
    () => loadStudioPreferences().keepOriginalOrder
  );
  const [generateNewVoiceover, setGenerateNewVoiceover] = useState<boolean>(
    () => loadStudioPreferences().generateNewVoiceover
  );
  const [autoTrimSilenceOnImport, setAutoTrimSilenceOnImport] = useState<boolean>(
    () => loadStudioPreferences().autoTrimSilenceOnImport
  );
  const [toneGoal, setToneGoal] = useState<PolishToneGoal>('viral-hook');
  const [polishing, setPolishing] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);
  const [polishedResult, setPolishedResult] = useState<PolishedStoryboardResult | null>(null);
  const [appliedPolish, setAppliedPolish] = useState(false);
  const [suggestingBrief, setSuggestingBrief] = useState(false);
  const [suggestBriefError, setSuggestBriefError] = useState<string | null>(null);
  const [dynamicPresets, setDynamicPresets] = useState<Array<{ label: string; text: string }> | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bgmFileInputRef = useRef<HTMLInputElement | null>(null);

  const uploadedAssets = assets.filter((a) => a.source === 'upload');
  const videoAssets = assets.filter((a) => a.type === 'video');
  const imageAssets = assets.filter((a) => a.type === 'image');
  const uploadedImages = imageAssets.filter((a) => a.source === 'upload');
  const selectedSourceVideos = videoAssets.filter((v) => selectedSourceVideoIds.includes(v.id));
  const hasUsableVideoRemixSource =
    selectedSourceVideos.length > 0 || (includeLibraryBroll && imageAssets.length > 0);
  const canRunVideoToVideoNow =
    hasUsableVideoRemixSource &&
    (videoMode !== 'reference-clone' || Boolean(videoAssets.find((v) => v.id === referenceVideoId)));
  const scriptCharCount = scriptText.replace(/\s+/g, '').length;
  const estScriptDuration = estimateScriptDurationSeconds(scriptText);
  const selectedSet = new Set(selectedAssetIdsForGen);
  const selectedImageCount = imageAssets.filter((a) => selectedSet.has(a.id)).length;
  const userPictureCount = assets.filter((asset) => isUserUploadedPicture(asset)).length;
  const pictureNote = libraryPictureNote(userPictureCount, tx);
  const canGenerateWithoutBrief = selectedImageCount > 0 || uploadedImages.length > 0;
  const visiblePresets = dynamicPresets && dynamicPresets.length > 0 ? dynamicPresets : DEFAULT_BRIEF_PRESETS;

  const handleSuggestBriefFromAssets = async () => {
    if (suggestingBrief) return;
    const targets = resolveGenerationAssets(assets, selectedAssetIdsForGen);
    if (targets.length === 0) return;

    setSuggestingBrief(true);
    setSuggestBriefError(null);
    try {
      const sampleFramesBase64 = targets
        .slice(0, 4)
        .map((a) => captureClipSnapshotBase64(mediaCache.get(a.id), 'natural'))
        .filter((f): f is string => Boolean(f));

      const res = await apiFetch('/api/suggest-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editingStyle,
          targetDuration,
          mediaSummary: targets.map((a) => ({
            name: a.name,
            type: a.type,
            summary: a.aiTags?.sceneSummary,
          })),
          sampleFramesBase64,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        brief?: string;
        presets?: Array<{ label: string; text: string }>;
        error?: string;
      };
      if (!res.ok || !data?.brief) {
        throw new Error(data?.error || 'AI 看图生成主题失败，请稍后重试。');
      }
      onChangeBrief(data.brief);
      setAppliedPolish(false);
      if (Array.isArray(data.presets) && data.presets.length > 0) {
        setDynamicPresets(data.presets);
      }
    } catch (err: unknown) {
      setSuggestBriefError(err instanceof Error ? err.message : 'AI 看图生成主题失败，请重试。');
    } finally {
      setSuggestingBrief(false);
    }
  };

  const handlePolishBrief = async () => {
    if (!brief.trim() || polishing) return;
    setPolishing(true);
    setPolishError(null);
    setAppliedPolish(false);

    try {
      const res = await apiFetch('/api/polish-brief', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: brief.trim(),
          editingStyle,
          targetDuration,
          targetPlatforms,
          toneGoal,
          mediaSummary: resolveGenerationAssets(assets, selectedAssetIdsForGen).map((a) => ({
            name: a.name,
            type: a.type,
            duration: a.duration,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'AI 脚本辅助润色失败，请稍后重试。');
      }
      setPolishedResult(data as PolishedStoryboardResult);
    } catch (err: unknown) {
      setPolishError(err instanceof Error ? err.message : 'AI 脚本辅助润色失败，请重试。');
    } finally {
      setPolishing(false);
    }
  };

  const handleApplyPolishedBrief = () => {
    if (!polishedResult?.polishedBrief) return;
    onChangeBrief(polishedResult.polishedBrief);
    setAppliedPolish(true);
  };

  const handleRewriteScript = async () => {
    const trimmed = scriptText.trim();
    if (!trimmed || rewritingScript || isGenerating) return;
    setRewritingScript(true);
    setRewriteScriptError(null);
    setRewriteScriptNotice(null);

    try {
      const res = await apiFetch('/api/rewrite-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scriptText: trimmed,
          style: editingStyle,
          targetPlatforms: targetPlatforms.filter((id) => id === 'douyin' || id === 'tiktok'),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        rewrittenScript?: string;
        primaryIntent?: string;
        coreEmotion?: string;
        rewriteHighlights?: string;
        error?: string;
      };
      if (!res.ok || !data?.rewrittenScript) {
        throw new Error(data?.error || 'AI 一键改写失败，请稍后重试。');
      }
      setOriginalScriptBackup((prev) => prev ?? trimmed);
      setScriptText(data.rewrittenScript);
      setRewriteScriptNotice(
        data.rewriteHighlights ||
          `已完成改写（${data.primaryIntent || '口播优化'} · ${data.coreEmotion || '自然流畅'}）`
      );
    } catch (err: unknown) {
      setRewriteScriptError(err instanceof Error ? err.message : 'AI 一键改写失败，请稍后重试。');
    } finally {
      setRewritingScript(false);
    }
  };

  const handleRestoreOriginalScript = () => {
    if (originalScriptBackup === null) return;
    setScriptText(originalScriptBackup);
    setOriginalScriptBackup(null);
    setRewriteScriptNotice(null);
    setRewriteScriptError(null);
  };

  return (
    <aside className="w-[310px] shrink-0 border-r border-zinc-800/90 bg-[#11141B] flex flex-col min-h-0">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,image/*"
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            onUploadFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />
      <div className="p-3 border-b border-zinc-800/90">
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D10] rounded-lg border border-zinc-800/80">
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'ai'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tx('智能自动剪辑', 'Auto Edit')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('media')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeTab === 'media'
                ? 'bg-zinc-800 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tx('素材库', 'Library')} ({assets.length})
          </button>
        </div>
      </div>

      <div className={activeTab === 'ai' ? 'flex-1 overflow-y-auto p-4 space-y-5' : 'hidden'}>
          {/* Mode Switcher: Image-to-Video vs Text-to-Video vs Video-to-Video */}
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D10] border border-zinc-800/90">
            <button
              type="button"
              onClick={() => setAiMode('media')}
              className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                aiMode === 'media'
                  ? 'bg-rose-600/20 text-rose-200 border border-rose-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5 shrink-0" />
              <span>{tx('图生视频', 'Image')}</span>
            </button>
            <button
              type="button"
              onClick={() => setAiMode('script')}
              className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                aiMode === 'script'
                  ? 'bg-emerald-600/20 text-emerald-200 border border-emerald-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>{tx('文生视频', 'Script')}</span>
            </button>
            <button
              type="button"
              onClick={() => setAiMode('video')}
              className={`py-1.5 px-1.5 rounded-md text-[11px] font-medium flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                aiMode === 'video'
                  ? 'bg-sky-600/20 text-sky-200 border border-sky-500/40'
                  : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
              }`}
            >
              <Film className="w-3.5 h-3.5 shrink-0" />
              <span>{tx('视频生视频', 'Video')}</span>
            </button>
          </div>

          {aiMode === 'video' ? (
            <VideoToVideoPanel
              mode={videoMode}
              onChangeMode={setVideoMode}
              videoAssets={videoAssets}
              imageAssetCount={imageAssets.length}
              selectedVideoIds={selectedSourceVideoIds}
              onChangeSelectedVideoIds={setSelectedSourceVideoIds}
              includeLibraryBroll={includeLibraryBroll}
              onToggleIncludeLibraryBroll={(val) => {
                setIncludeLibraryBroll(val);
                saveStudioPreferences({ includeLibraryBroll: val });
              }}
              referenceVideoId={referenceVideoId}
              onChangeReferenceVideoId={setReferenceVideoId}
              remixTargetDuration={videoRemixDuration}
              onChangeRemixTargetDuration={setVideoRemixDuration}
              remixGoal={videoRemixGoal}
              onChangeRemixGoal={setVideoRemixGoal}
              remixPrompt={videoRemixPrompt}
              onChangeRemixPrompt={setVideoRemixPrompt}
              keepOriginalOrder={keepOriginalOrder}
              onToggleKeepOriginalOrder={(val) => {
                setKeepOriginalOrder(val);
                saveStudioPreferences({ keepOriginalOrder: val });
              }}
              generateNewVoiceover={generateNewVoiceover}
              onToggleGenerateNewVoiceover={(val) => {
                setGenerateNewVoiceover(val);
                saveStudioPreferences({ generateNewVoiceover: val });
              }}
              onUploadVideoFiles={onUploadFiles}
              onOpenMediaLibrary={() => setActiveTab('media')}
              analysis={videoRemixAnalysis}
              isGenerating={isGenerating}
              currentClips={currentClips}
              onSelectClip={onSelectClip}
              onOpenClipVisualMenu={onOpenClipVisualMenu}
            />
          ) : aiMode === 'script' ? (
            <div className="rounded-lg border border-emerald-500/35 bg-[#0B0D10] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="script-to-video-input" className="text-xs font-semibold text-emerald-200 flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>输入口播/旁白文字</span>
                </label>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-[10px] font-medium text-zinc-200 flex items-center gap-1 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3 h-3" />
                  <span>上传素材</span>
                </button>
              </div>

              <textarea
                id="script-to-video-input"
                value={scriptText}
                onChange={(e) => {
                  setScriptText(e.target.value);
                  if (rewriteScriptError) setRewriteScriptError(null);
                }}
                rows={6}
                placeholder="输入一段你想配音的文字；可先点「一键改写」单独润色，或直接点击下方「生成视频」..."
                className="w-full rounded-lg bg-[#11141B] border border-zinc-800 px-3 py-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/80 resize-y"
              />

              <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
                <span className="font-mono-nums">
                  {scriptCharCount > 0 ? `${scriptCharCount} 字 · 预计 ${estScriptDuration} 秒` : '支持中英文口播文稿'}
                </span>
                <div className="flex items-center gap-2">
                  {originalScriptBackup !== null && (
                    <button
                      type="button"
                      onClick={handleRestoreOriginalScript}
                      className="text-amber-300 hover:text-amber-200 flex items-center gap-1 transition-colors"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>恢复原文</span>
                    </button>
                  )}
                  {scriptText.trim() && (
                    <button
                      type="button"
                      onClick={() => {
                        setScriptText('');
                        setOriginalScriptBackup(null);
                        setRewriteScriptNotice(null);
                        setRewriteScriptError(null);
                      }}
                      className="text-zinc-500 hover:text-zinc-300 transition-colors"
                    >
                      清空
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-md bg-[#11141B] border border-zinc-800/90 p-2.5 space-y-2.5">
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={rewritingScript || isGenerating || !scriptText.trim()}
                    onClick={() => void handleRewriteScript()}
                    className="w-full py-2 px-3 rounded-md border border-emerald-500/50 bg-emerald-500/12 hover:bg-emerald-500/22 disabled:opacity-45 disabled:cursor-not-allowed text-[11px] font-semibold text-emerald-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                  >
                    {rewritingScript ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>正在 AI 一键改写文案...</span>
                      </>
                    ) : (
                      <>
                        <Wand2 className="w-3.5 h-3.5" />
                        <span>一键改写文案</span>
                      </>
                    )}
                  </button>

                  {rewriteScriptError && (
                    <p className="text-[10px] text-red-300 leading-relaxed">{rewriteScriptError}</p>
                  )}
                  {rewriteScriptNotice && !rewriteScriptError && (
                    <p className="text-[10px] text-emerald-300/90 leading-relaxed">
                      {rewriteScriptNotice}
                    </p>
                  )}

                  <div className="flex items-center justify-between gap-2.5 pt-2 border-t border-zinc-800/80">
                    <div className="min-w-0">
                      <span className="block text-[11px] font-medium text-zinc-200">
                        生成视频时自动改写
                      </span>
                      <span className="block text-[10px] text-zinc-500 leading-snug mt-0.5">
                        {autoRewriteScript
                          ? '已开启：点「生成视频」会自动改写文案'
                          : '已关闭：点「生成视频」不改写，保留原文'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoRewriteScript}
                      aria-label="生成视频时自动改写开关"
                      onClick={() =>
                        setAutoRewriteScript((prev) => {
                          const next = !prev;
                          saveStudioPreferences({ autoRewriteScript: next });
                          return next;
                        })
                      }
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                        autoRewriteScript
                          ? 'bg-emerald-500 border-emerald-400'
                          : 'bg-zinc-800 border-zinc-700'
                      }`}
                    >
                      <span
                        className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                          autoRewriteScript ? 'translate-x-4' : 'translate-x-0.5'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                <div className="pt-1.5 border-t border-zinc-800/80 space-y-1.5">
                  <p className="text-[10px] text-emerald-200/85 leading-relaxed">{pictureNote}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {SCRIPT_TO_VIDEO_EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setScriptText(ex.text);
                      setOriginalScriptBackup(null);
                      setRewriteScriptNotice(null);
                      setRewriteScriptError(null);
                    }}
                    className="px-2 py-1 text-[10px] font-medium text-zinc-300 bg-zinc-800/80 hover:bg-zinc-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    示例：{ex.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
          {/* Generation Asset Picker */}
          <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-200">
                {tx('本次生成素材', 'Pictures for this cut')}
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-1 rounded-md bg-rose-600/20 hover:bg-rose-600/35 border border-rose-500/40 text-[11px] font-medium text-rose-200 flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Upload className="w-3 h-3" />
                <span>{tx('上传新图', 'Upload')}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
              <span>{pictureNote}</span>
              <div className="flex items-center gap-2 shrink-0">
                {uploadedImages.length > 0 && (
                  <button
                    type="button"
                    onClick={onSelectUploadedAssetsForGen}
                    className="text-rose-300 hover:text-rose-200 transition-colors"
                  >
                    {tx('仅选上传', 'Uploads only')}
                  </button>
                )}
                {selectedAssetIdsForGen.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearSelectedAssetsForGen}
                    className="text-zinc-400 hover:text-zinc-200 transition-colors"
                  >
                    {tx('清空', 'Clear')}
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-4 gap-1.5 max-h-32 overflow-y-auto pr-0.5">
              {imageAssets.map((asset) => {
                const isExplicitSelected = selectedSet.has(asset.id);
                const isImplicitSelected =
                  selectedAssetIdsForGen.length === 0 && isUserUploadedPicture(asset);
                const highlighted = isExplicitSelected || isImplicitSelected;
                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => onToggleSelectAssetForGen(asset.id)}
                    title={`${asset.name}${asset.source === 'builtin' ? '（示例）' : ''}`}
                    className={`relative aspect-[9/12] rounded-md overflow-hidden border transition-all text-left ${
                      isExplicitSelected
                        ? 'border-rose-500 ring-1 ring-rose-500/70 opacity-100'
                        : highlighted
                          ? 'border-emerald-500/50 opacity-95 hover:border-rose-400'
                          : 'border-zinc-800 opacity-45 hover:opacity-80'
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
                    <span
                      className={`absolute top-1 right-1 w-4 h-4 rounded-full flex items-center justify-center border ${
                        isExplicitSelected
                          ? 'bg-rose-600 border-rose-400 text-white'
                          : highlighted
                            ? 'bg-emerald-600/90 border-emerald-300/70 text-white'
                            : 'bg-black/60 border-zinc-500 text-transparent'
                      }`}
                    >
                      <Check className="w-2.5 h-2.5" />
                    </span>
                    {asset.source === 'builtin' && (
                      <span className="absolute bottom-0 inset-x-0 bg-black/70 text-[9px] text-zinc-300 text-center py-0.5 truncate px-0.5">
                        {tx('示例', 'Sample')}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-2">
              <label htmlFor="brief-input" className="text-xs font-semibold text-zinc-200">
                {tx('成片主题', 'Video theme')}
              </label>
              <button
                type="button"
                disabled={suggestingBrief || assets.length === 0}
                onClick={() => void handleSuggestBriefFromAssets()}
                className="px-2 py-1 rounded-md border border-rose-500/45 bg-rose-600/15 hover:bg-rose-600/30 disabled:opacity-50 text-[11px] font-medium text-rose-200 flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                {suggestingBrief ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{tx('看图识别中...', 'Reading images...')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3 h-3" />
                    <span>{tx('AI 看图写主题', 'Write from images')}</span>
                  </>
                )}
              </button>
            </div>
            <textarea
              id="brief-input"
              value={brief}
              onChange={(e) => {
                onChangeBrief(e.target.value);
                if (appliedPolish) setAppliedPolish(false);
              }}
              rows={3}
              placeholder={tx(
                '描述你想生成的短视频内容或卖点，或点右上角「AI 看图写主题」自动根据所选图片生成...',
                'Describe the short video, or use Write from images to draft it from the selected photos...'
              )}
              className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-3 py-2.5 text-xs leading-relaxed text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500/80 resize-none"
            />
            {suggestBriefError && (
              <p className="mt-1.5 text-[10px] text-red-300 leading-relaxed">{suggestBriefError}</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1.5">
              {visiblePresets.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    onChangeBrief(preset.text);
                    setAppliedPolish(false);
                  }}
                  className="px-2.5 py-1 text-[11px] font-medium text-zinc-300 bg-zinc-800/70 hover:bg-zinc-700/80 rounded-md transition-colors whitespace-nowrap"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            {/* AI Script Polish Assistant */}
            <div className="mt-3 rounded-lg border border-amber-500/30 bg-[#0B0D10] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                  <Wand2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{tx('AI 脚本辅助润色', 'Polish the script')}</span>
                </span>
                <span className="text-[10px] text-zinc-500">{tx('简述变爆款分镜', 'Brief to shots')}</span>
              </div>

              <div className="grid grid-cols-3 gap-1">
                {POLISH_TONE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setToneGoal(opt.id)}
                    className={`py-1 px-1.5 rounded border text-[10px] font-medium transition-colors whitespace-nowrap ${
                      toneGoal === opt.id
                        ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                        : 'border-zinc-800 bg-[#11141B] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tx(opt.labelZh, opt.labelEn)}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={polishing || !brief.trim()}
                onClick={() => void handlePolishBrief()}
                className="w-full py-1.5 px-2.5 rounded-md border border-amber-600/60 bg-amber-950/30 hover:bg-amber-900/45 disabled:opacity-45 text-[11px] font-semibold text-amber-200 flex items-center justify-center gap-1.5 transition-colors"
              >
                {polishing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>{tx('正在拆解吸睛分镜文案...', 'Building the shot list...')}</span>
                  </>
                ) : (
                  <>
                    <Wand2 className="w-3.5 h-3.5" />
                    <span>
                      {polishedResult
                        ? tx('重新生成分镜润色', 'Regenerate shots')
                        : tx('拆解并润色为分镜文案', 'Turn into shot list')}
                    </span>
                  </>
                )}
              </button>

              {polishError && (
                <p className="text-[10px] text-red-300 leading-relaxed">{polishError}</p>
              )}

              {polishedResult && (
                <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[10px] text-zinc-400">{tx('黄金 3 秒钩子', '3-second hook')}</div>
                      <p className="text-[11px] font-semibold text-amber-200 leading-snug mt-0.5">
                        “{polishedResult.hookLine}”
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={tx('收起润色结果', 'Hide polish result')}
                      onClick={() => setPolishedResult(null)}
                      className="p-0.5 text-zinc-500 hover:text-zinc-300 shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-[10px] text-zinc-400 leading-relaxed">
                    {polishedResult.viralAngle}
                  </p>

                  <div className="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
                    {polishedResult.shots.map((shot) => (
                      <div
                        key={shot.shotNumber}
                        className="rounded border border-zinc-800 bg-[#11141B] p-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="font-semibold text-zinc-200">
                            {tx('镜', 'Shot')} {shot.shotNumber}
                          </span>
                          <span className="font-mono-nums text-amber-300">
                            {shot.durationRange}
                          </span>
                        </div>
                        <p className="text-[10px] text-zinc-300 leading-snug">
                          {tx('画面：', 'Picture: ')}{shot.visualCue}
                        </p>
                        <p className="text-[10px] text-emerald-300/90 leading-snug">
                          {tx('口播：', 'Voice: ')}{shot.voiceoverLine}
                        </p>
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyPolishedBrief}
                    className={`w-full py-1.5 px-2.5 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                      appliedPolish
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-amber-600 hover:bg-amber-500 text-white'
                    }`}
                  >
                    {appliedPolish ? (
                      <>
                        <Check className="w-3.5 h-3.5" />
                        <span>{tx('已更新到上方脚本 Brief', 'Applied to the brief above')}</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{tx('一键更新至上方脚本 (Brief)', 'Apply to the brief')}</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
            </>
          )}

          <div className="border-t border-zinc-800/70 pt-4">
            <span className="block text-xs font-semibold text-zinc-200 mb-2">
              {tx('成片语言', 'Cut language')}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'douyin', label: tx('中文版', 'Chinese cut') },
                  { id: 'tiktok', label: tx('英文版', 'English cut') },
                ] as const
              ).map((p) => {
                const selected = targetPlatforms.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onToggleTargetPlatform(p.id)}
                    className={`py-2 px-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      selected
                        ? 'bg-rose-500/15 border-rose-500/60 text-rose-200'
                        : 'bg-[#0B0D10] border-zinc-800 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-zinc-800/70 pt-4 space-y-3">
            <div>
              <label htmlFor="style-select" className="block text-xs font-semibold text-zinc-200 mb-1.5">
                {tx('自动剪辑风格', 'Edit style')}
              </label>
              <select
                id="style-select"
                value={editingStyle}
                onChange={(e) => onChangeEditingStyle(e.target.value as EditingStyle)}
                className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              >
                <option value="auto">{tx('✨ AI 看图自动匹配风格（推荐）', '✨ Match style from images')}</option>
                <option value="beat-sync">{tx('高燃卡点混剪 (快切 + 推拉转场)', 'Beat sync (fast cuts)')}</option>
                <option value="product-showcase">{tx('爆款种草带货 (黄金3秒 + 卖点字幕)', 'Product showcase')}</option>
                <option value="cinematic-story">{tx('电影感叙事 (叠化 + 慢推镜头)', 'Cinematic story')}</option>
                <option value="talking-head">{tx('干货口播节奏 (结构化分段)', 'Talking head')}</option>
              </select>
            </div>

            {(() => {
              const activeRhythmCfg = getNarrativeRhythmConfig(narrativeRhythm);
              const sensitivityPct = Math.round(activeRhythmCfg.beatSensitivity * 100);
              return (
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-1.5">
                    <span className="text-xs font-semibold text-zinc-200">{tx('叙事节奏', 'Pacing')}</span>
                    <span className="text-[11px] text-zinc-400 font-mono-nums whitespace-nowrap">
                      {tx('灵敏度', 'Sensitivity')} {sensitivityPct}% · {activeRhythmCfg.targetCutsPerMinHint}{' '}
                      {tx('切/分', 'cuts/min')}
                    </span>
                  </div>
                  <div
                    role="group"
                    aria-label={tx('叙事节奏', 'Pacing')}
                    className="grid grid-cols-4 gap-1 p-1 rounded-lg bg-[#0B0D10] border border-zinc-800"
                  >
                    {NARRATIVE_RHYTHM_OPTIONS.map((option) => {
                      const active = option.id === narrativeRhythm;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onChangeNarrativeRhythm?.(option.id)}
                          title={`${uiLang === 'en' ? option.labelEn : option.labelZh}: ${uiLang === 'en' ? option.shortDescEn : option.shortDescZh}`}
                          className={`py-1.5 px-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                            active
                              ? 'bg-rose-500/20 text-rose-100 border border-rose-500/50'
                              : 'border border-transparent text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/70'
                          }`}
                        >
                          {uiLang === 'en' ? option.labelEn : option.labelZh}
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1.5 text-[11px] text-zinc-400 leading-snug">
                    {uiLang === 'en' ? activeRhythmCfg.shortDescEn : activeRhythmCfg.shortDescZh}
                    {tx('，自动校准卡点敏感度与切镜频率', '. Beat snap and cut rate follow this pacing.')}
                  </p>
                </div>
              );
            })()}

            <div className={aiMode === 'media' ? 'grid grid-cols-2 gap-3' : 'grid grid-cols-1 gap-3'}>
              {aiMode === 'media' && (
                <div>
                  <label htmlFor="duration-input" className="block text-[11px] font-medium text-zinc-400 mb-1">
                    {tx('目标时长 (秒)', 'Duration (sec)')}
                  </label>
                  <input
                    id="duration-input"
                    type="number"
                    min={5}
                    max={120}
                    step={1}
                    value={targetDuration}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        onChangeTargetDuration(Math.max(5, Math.min(120, Math.round(val))));
                      }
                    }}
                    className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-2.5 py-2 text-xs text-zinc-100 font-mono-nums focus:outline-none focus:border-rose-500"
                  />
                </div>
              )}
              <div>
                <label htmlFor="bpm-input" className="block text-[11px] font-medium text-zinc-400 mb-1">
                  {tx('节拍速度 (BPM)', 'Tempo (BPM)')}
                </label>
                <input
                  id="bpm-input"
                  type="number"
                  min={75}
                  max={160}
                  value={bpm}
                  onChange={(e) => onChangeBpm(Number(e.target.value) || 120)}
                  className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-2.5 py-2 text-xs text-zinc-100 font-mono-nums focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>
          </div>

          {aiError && (
            <div className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200 leading-relaxed">
              {aiError}
            </div>
          )}

          <div className="rounded-lg border border-zinc-800/80 bg-[#0B0D10] p-2.5 space-y-2.5">
            <label className="flex items-start gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSoundOnEdit}
                onChange={(e) => onToggleAutoSound(e.target.checked)}
                className="mt-0.5 accent-emerald-500 rounded"
              />
              <span className="min-w-0">
                <span className="block text-[11px] font-medium text-zinc-200">
                  {tx('同步配齐 AI 声音（配音 + 配乐 + 音效）', 'Add voice, music, and sound effects')}
                </span>
                <span className="block text-[10px] text-zinc-500 leading-snug mt-0.5">
                  {tx(
                    '剪辑完成后自动为所选中文版、英文版同步生成对应语言配音、匹配 BGM 与节点音效并开启人声闪避',
                    'After the edit, generate matching voiceover, music, and sound effects for each selected cut.'
                  )}
                </span>
              </span>
            </label>

            {autoSoundOnEdit && (
              <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="pregen-voice-select" className="text-[11px] font-medium text-zinc-300">
                    {tx('配音音色（生成前先选）', 'Voice (pick before generating)')}
                  </label>
                  <button
                    type="button"
                    onClick={onOpenVoiceClone}
                    className="text-[10px] font-medium text-emerald-300 hover:text-emerald-200 flex items-center gap-1 transition-colors whitespace-nowrap"
                  >
                    <Mic className="w-3 h-3" />
                    <span>{tx('克隆我的声音', 'Clone my voice')}</span>
                  </button>
                </div>
                <select
                  id="pregen-voice-select"
                  value={
                    activeClonedVoiceId
                      ? `clone:${activeClonedVoiceId}`
                      : autoVoiceOnEdit
                        ? 'auto'
                        : `preset:${voiceoverVoice}`
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'auto') {
                      onSelectVoiceForGen({ auto: true, activeClonedVoiceId: undefined });
                    } else if (val.startsWith('clone:')) {
                      const cloneId = val.slice(6);
                      const matched = clonedVoices.find((v) => v.id === cloneId);
                      onSelectVoiceForGen({
                        activeClonedVoiceId: cloneId,
                        voiceoverVoice: matched?.baseVoice ?? voiceoverVoice,
                      });
                    } else if (val.startsWith('preset:')) {
                      onSelectVoiceForGen({
                        activeClonedVoiceId: undefined,
                        voiceoverVoice: val.slice(7) as VoiceoverVoice,
                      });
                    }
                  }}
                  className="w-full rounded-md bg-[#11141B] border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                >
                  <option value="auto">{tx('✨ AI 看图自动选音色（推荐）', '✨ Pick a voice from the images')}</option>
                  {clonedVoices.length > 0 && (
                    <optgroup label={tx('我的克隆音色', 'My cloned voices')}>
                      {clonedVoices.map((v) => (
                        <option key={v.id} value={`clone:${v.id}`}>
                          ★ {v.name}{tx('（克隆声线）', ' (cloned)')}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  <optgroup label={tx('手动指定内置 AI 音色', 'Built-in voices')}>
                    {PRESET_VOICES.map((v) => (
                      <option key={v.id} value={`preset:${v.id}`}>
                        {tx(v.labelZh, v.labelEn)}
                      </option>
                    ))}
                  </optgroup>
                </select>

                {/* Pre-generation BGM style picker + instant audition */}
                <div className="pt-2 border-t border-zinc-800/70 space-y-1.5">
                  <div className="flex items-center justify-between gap-1.5">
                    <label htmlFor="pregen-bgm-select" className="text-[11px] font-medium text-zinc-300 flex items-center gap-1">
                      <Music className="w-3 h-3 text-rose-400" />
                      <span>{tx('背景音乐（12 种免费旋律）', 'Music (12 free tracks)')}</span>
                    </label>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {onPreviewBgm && bgmPreset !== 'none' && (
                        <button
                          type="button"
                          onClick={() => onPreviewBgm(bgmPreset, BGM_PRESET_BPM[bgmPreset] || bpm)}
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium flex items-center gap-1 transition-colors ${
                            isPreviewingBgm
                              ? 'bg-rose-600 text-white'
                              : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-200'
                          }`}
                        >
                          {isPreviewingBgm ? <Square className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                          <span>{isPreviewingBgm ? '停止' : '试听'}</span>
                        </button>
                      )}
                      {onUploadAudio && (
                        <button
                          type="button"
                          onClick={() => bgmFileInputRef.current?.click()}
                          className="text-[10px] text-zinc-400 hover:text-zinc-200 transition-colors"
                          title="上传本地 MP3/WAV 背景音乐"
                        >
                          传本地
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    ref={bgmFileInputRef}
                    type="file"
                    accept="audio/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f && onUploadAudio) onUploadAudio(f);
                      e.target.value = '';
                    }}
                  />
                  <select
                    id="pregen-bgm-select"
                    value={autoBgmOnEdit && !customAudioName ? 'auto' : bgmPreset}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'auto') {
                        onSelectBgmForGen('auto');
                        return;
                      }
                      const nextPreset = val as BgmPreset;
                      const nextBpm = nextPreset === 'none' ? undefined : BGM_PRESET_BPM[nextPreset];
                      onSelectBgmForGen(nextPreset, nextBpm);
                    }}
                    className="w-full rounded-md bg-[#11141B] border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
                  >
                    <option value="auto">✨ AI 看图自动选配乐（推荐）</option>
                    {BGM_CATALOG.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.label}
                      </option>
                    ))}
                    <option value="none">静音无背景音乐</option>
                  </select>
                  {customAudioName && (
                    <p className="text-[10px] text-emerald-300 truncate">
                      已导入本地音乐：{customAudioName}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-2 pt-1">
            {aiMode === 'video' ? (
              <button
                type="button"
                disabled={
                  isGenerating ||
                  !canRunVideoToVideoNow ||
                  targetPlatforms.length === 0 ||
                  !onRunVideoToVideo
                }
                onClick={() =>
                  onRunVideoToVideo?.({
                    mode: videoMode,
                    sourceAssetIds: selectedSourceVideos.map((v) => v.id),
                    includeLibraryBroll,
                    referenceVideoId: videoMode === 'reference-clone' ? referenceVideoId : null,
                    remixPrompt: videoRemixPrompt,
                    remixGoal: videoRemixGoal,
                    targetDurationSec: videoRemixDuration,
                    keepOriginalOrder,
                    generateNewVoiceover,
                  })
                }
                className={`w-full py-2.5 px-4 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  videoMode === 'reference-clone'
                    ? 'bg-violet-600 hover:bg-violet-500'
                    : 'bg-sky-600 hover:bg-sky-500'
                }`}
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>
                      {videoMode === 'reference-clone'
                        ? `正在扒参考片节奏并复刻 ${videoRemixDuration}s 同款...`
                        : `正在跨素材抽帧并混剪 ${videoRemixDuration}s 成片...`}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {videoMode === 'reference-clone'
                        ? `一键复刻参考同款（约 ${videoRemixDuration} 秒）`
                        : `一键多视频智能混剪（约 ${videoRemixDuration} 秒）`}
                    </span>
                  </>
                )}
              </button>
            ) : aiMode === 'script' ? (
              <div className="space-y-1.5">
                <button
                  type="button"
                  disabled={
                    isGenerating ||
                    rewritingScript ||
                    !scriptText.trim() ||
                    targetPlatforms.length === 0 ||
                    !onRunScriptToVideo
                  }
                  onClick={() =>
                    onRunScriptToVideo?.(scriptText, {
                      autoRewrite: autoRewriteScript,
                    })
                  }
                  className="w-full py-2.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>
                        {autoRewriteScript
                          ? '正在自动改写并生成视频...'
                          : '正在按当前文案生成视频...'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>生成视频</span>
                    </>
                  )}
                </button>
                <p className="text-[10px] text-center text-zinc-400">
                  {autoRewriteScript
                    ? '自动改写开关已开：生成视频时将先自动改写文案'
                    : '自动改写开关已关：将严格按当前文案配音配图'}
                </p>
              </div>
            ) : (
              <button
                type="button"
                disabled={isGenerating || (!brief.trim() && !canGenerateWithoutBrief) || targetPlatforms.length === 0}
                onClick={onRunAiAutoEdit}
                className="w-full py-2.5 px-4 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>{tx('正在编排中英文两版...', 'Building both cuts...')}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>{tx('AI 生成中英文两版', 'Generate both cuts')}</span>
                  </>
                )}
              </button>
            )}

            {aiMode === 'script' && scriptIntentAnalysis && !isGenerating && (
              <div className="rounded-lg border border-emerald-500/35 bg-[#0B0D10] p-2.5 space-y-2 text-[11px]">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-semibold text-emerald-300 flex items-center gap-1">
                    <Wand2 className="w-3 h-3 shrink-0" />
                    <span>意图与情绪分析</span>
                  </span>
                  <span className="text-[10px] text-zinc-400">
                    素材库 {scriptIntentAnalysis.matchedLibraryCount ?? 0} 镜 · 生图{' '}
                    {scriptIntentAnalysis.generatedSceneCount ?? 0} 镜
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[10px]">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-200 font-medium">
                    意图：{scriptIntentAnalysis.primaryIntent}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-200 font-medium">
                    主情绪：{scriptIntentAnalysis.coreEmotion}
                  </span>
                </div>

                {scriptIntentAnalysis.emotionArc.length > 0 && (
                  <div className="text-[10px] text-zinc-300 leading-relaxed">
                    <span className="text-zinc-500">情绪曲线：</span>
                    {scriptIntentAnalysis.emotionArc.join(' → ')}
                  </div>
                )}

                {scriptIntentAnalysis.rewrittenScript && (
                  <div className="rounded-md bg-[#11141B] border border-zinc-800/90 p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-zinc-300">
                        {scriptIntentAnalysis.rewriteHighlights?.includes('已关闭自动改写')
                          ? '本次口播原稿'
                          : 'AI 改写后口播稿'}
                      </span>
                      <button
                        type="button"
                        onClick={() => setScriptText(scriptIntentAnalysis.rewrittenScript)}
                        className="text-[10px] text-emerald-300 hover:text-emerald-200 transition-colors"
                      >
                        填入输入框微调
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-300 leading-relaxed max-h-24 overflow-y-auto">
                      {scriptIntentAnalysis.rewrittenScript}
                    </p>
                  </div>
                )}

                {scriptIntentAnalysis.shotMatches && scriptIntentAnalysis.shotMatches.length > 0 && (
                  <div className="space-y-1.5 max-h-72 overflow-y-auto pr-0.5">
                    {scriptIntentAnalysis.shotMatches.map((shot, idx) => {
                      const clip = currentClips[idx];
                      const clipAsset = clip ? assets.find((a) => a.id === clip.assetId) : undefined;
                      const isEditing = editingShotIdx === idx;
                      return (
                        <div
                          key={`${shot.label}-${idx}`}
                          onContextMenu={(e) => {
                            if (!clip || !onOpenClipVisualMenu) return;
                            e.preventDefault();
                            onSelectClip?.(clip.id);
                            onOpenClipVisualMenu(clip.id, e.clientX, e.clientY);
                          }}
                          title={clip ? '右键可快速换图' : undefined}
                          className="rounded bg-[#11141B] border border-zinc-800/80 p-1.5 space-y-1.5"
                        >
                          <div className="flex items-start gap-2">
                            {clip && clipAsset && (
                              <button
                                type="button"
                                onClick={() => onSelectClip?.(clip.id)}
                                title="定位到该镜头预览"
                                className="w-9 h-12 rounded overflow-hidden border border-zinc-700 hover:border-emerald-400 shrink-0 bg-black"
                              >
                                {clipAsset.type === 'video' ? (
                                  <video
                                    src={clipAsset.url}
                                    muted
                                    playsInline
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <img
                                    src={clipAsset.url}
                                    alt={clipAsset.name}
                                    referrerPolicy="no-referrer"
                                    className="w-full h-full object-cover"
                                  />
                                )}
                              </button>
                            )}
                            <div className="min-w-0 flex-1 text-[10px]">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate">
                                  <span className="text-zinc-200 font-semibold">镜{idx + 1}</span>
                                  <span className="text-amber-300 ml-1">[{shot.emotion}]</span>
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-medium ${
                                      shot.visualSource === 'ai-scene'
                                        ? 'bg-violet-500/20 text-violet-200'
                                        : 'bg-zinc-800 text-zinc-300'
                                    }`}
                                  >
                                    {shot.visualSource === 'ai-scene' ? '情绪生图' : '素材库'}
                                  </span>
                                  {clip && onReplaceClipAsset && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingShotIdx(isEditing ? null : idx)}
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-medium transition-colors ${
                                        isEditing
                                          ? 'bg-emerald-600 text-white'
                                          : 'bg-zinc-800 hover:bg-zinc-700 text-emerald-300'
                                      }`}
                                    >
                                      {isEditing ? '收起' : '换图'}
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="text-zinc-400 leading-snug mt-0.5 line-clamp-2">
                                {shot.matchReason}
                              </p>
                            </div>
                          </div>

                          {isEditing && clip && onReplaceClipAsset && (
                            <ClipVisualEditor
                              clipId={clip.id}
                              currentAssetId={clip.assetId}
                              defaultEmotion={shot.emotion}
                              defaultHeadline={clip.label}
                              assets={assets}
                              onReplaceAsset={onReplaceClipAsset}
                              onReplaceWithFile={onReplaceClipWithFile}
                              onRegenerateEmotionScene={onRegenerateClipEmotionScene}
                              onClose={() => setEditingShotIdx(null)}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {aiMatchSummary && !isGenerating && (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/30 px-2.5 py-2 text-[11px] leading-relaxed text-emerald-200 flex items-start gap-2">
                <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                <span>{aiMatchSummary}</span>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onRunLocalBeatSync}
                disabled={isGenerating}
                className="py-2 px-3 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
              >
                <Scissors className="w-3.5 h-3.5 shrink-0" />
                <span>{tx('节拍自动重剪', 'Recut to beat')}</span>
              </button>
              {onRunSmartRemix && (
                <button
                  type="button"
                  onClick={onRunSmartRemix}
                  disabled={isGenerating}
                  title="识别视频动作高潮点并强制对齐背景音乐 BPM 节拍"
                  className="py-2 px-3 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 disabled:opacity-50 text-xs font-medium text-rose-200 flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Zap className="w-3.5 h-3.5 shrink-0 text-rose-400" />
                  <span>{tx('智能混剪卡点', 'Smart beat mix')}</span>
                </button>
              )}
            </div>
          </div>
      </div>
      <div className={activeTab === 'media' ? 'flex-1 overflow-y-auto p-4 space-y-3' : 'hidden'}>
        {isGenerating && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-rose-400" />
            <span>正在后台生成视频，切换素材库不会打断</span>
          </div>
        )}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-full py-4 px-3 rounded-lg border border-dashed border-zinc-700 hover:border-rose-500/70 bg-[#0B0D10] hover:bg-zinc-900/60 transition-colors flex flex-col items-center justify-center gap-1.5 text-center"
          >
            <Upload className="w-4 h-4 text-zinc-300" />
            <span className="text-xs font-medium text-zinc-200">导入本地视频或图片素材</span>
            <span className="text-[11px] text-zinc-500">支持 MP4 / MOV / WebM / JPG / PNG</span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800/80 bg-[#0B0D10] px-2.5 py-2">
            <div className="min-w-0">
              <div className="text-[11px] font-medium text-zinc-200 flex items-center gap-1.5">
                <Scissors className="w-3 h-3 text-emerald-400 shrink-0" />
                <span>导入视频自动裁剪静音</span>
              </div>
              <p className="text-[10px] text-zinc-500 mt-0.5 leading-snug">
                加入时间轴前自动分析音轨，去除片头片尾及长静音停顿
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={autoTrimSilenceOnImport}
              aria-label="导入视频自动裁剪静音"
              onClick={() => {
                const next = !autoTrimSilenceOnImport;
                setAutoTrimSilenceOnImport(next);
                saveStudioPreferences({ autoTrimSilenceOnImport: next });
              }}
              className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer rounded-full border border-transparent transition-colors ${
                autoTrimSilenceOnImport ? 'bg-emerald-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                  autoTrimSilenceOnImport ? 'translate-x-3' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2 pt-1">
            {assets.map((asset) => {
              const isSelectedForGen = selectedSet.has(asset.id);
              const trimmedSilenceSec =
                asset.type === 'video' && asset.audioSilenceTrim
                  ? asset.audioSilenceTrim.trimmedSilenceSec
                  : 0;
              return (
              <div
                key={asset.id}
                className={`group flex items-center gap-2.5 p-2 rounded-lg border bg-[#0E1015] transition-colors ${
                  isSelectedForGen
                    ? 'border-rose-500/60'
                    : 'border-zinc-800/80 hover:border-zinc-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSelectAssetForGen(asset.id)}
                  title={isSelectedForGen ? '取消用于本次生成' : '勾选用于本次生成'}
                  className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors ${
                    isSelectedForGen
                      ? 'bg-rose-600 border-rose-500 text-white'
                      : 'bg-[#0B0D10] border-zinc-700 text-transparent hover:border-zinc-500'
                  }`}
                >
                  <Check className="w-3 h-3" />
                </button>
                <div className="w-10 h-14 rounded bg-zinc-900 overflow-hidden shrink-0 flex items-center justify-center border border-zinc-800">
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
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-zinc-200 truncate">{asset.name}</p>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-zinc-500 font-mono-nums flex-wrap">
                    {asset.type === 'video' ? (
                      <Film className="w-3 h-3 shrink-0" />
                    ) : (
                      <ImageIcon className="w-3 h-3 shrink-0" />
                    )}
                    <span>{asset.type === 'video' ? '视频' : '图片'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatEditSeconds(asset.duration)}s</span>
                    {trimmedSilenceSec >= 0.12 && (
                      <span
                        className="text-emerald-400"
                        title="入轨前将自动跳过检测到的静音片段"
                      >
                        · 去静音 -{formatEditSeconds(trimmedSilenceSec)}s
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onInsertClipToTimeline(asset)}
                  title="插入到播放头"
                  className="p-2 rounded-md bg-zinc-800 hover:bg-rose-600 text-zinc-200 hover:text-white transition-colors shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              );
            })}
          </div>
      </div>
    </aside>
  );
}

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Image as ImageIcon,
  Layers,
  Plus,
  Sliders,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  AspectRatio,
  AudioConfig,
  BgmPreset,
  ClonedVoiceProfile,
  DigitalHumanActionId,
  DigitalHumanCameraMotion,
  DigitalHumanClipConfig,
  DigitalHumanEmotionId,
  DigitalHumanFacialMuscles,
  DigitalHumanPhonemeAlignmentProfile,
  DigitalHumanProfile,
  MediaAsset,
  MotionType,
  OverlayItem,
  PlatformCopy,
  PlatformId,
  SfxEvent,
  SfxType,
  SubtitleSegment,
  TimelineClip,
  TransitionType,
  ViralPluginsConfig,
  VisualEffectType,
  VoiceoverCue,
  VoiceoverVoice,
} from '../types/studio';
import { getTotalDuration } from '../utils/autoEditEngine';
import { useUiText } from '../utils/i18n';
import { countEnabledViralPlugins } from '../utils/effectsCatalog';
import { type LoadedMediaElement } from '../utils/canvasRenderer';
import type { DigitalHumanInsertTarget } from './DigitalHumanTab';
import { ClipVisualEditor, type EmotionSceneEditParams } from './ClipVisualEditor';
import { VoiceCloneModal } from './VoiceCloneModal';
import { AutoFrameExpandCard } from './inspector/AutoFrameExpandCard';
import { BgmCopyrightSection, type BgmCopyrightHandle } from './inspector/BgmCopyrightSection';
import { ColorSection } from './inspector/ColorSection';
import { EffectsAndPluginsSection } from './inspector/EffectsAndPluginsSection';
import { JianyingClipProTools } from './inspector/JianyingClipProTools';
import { LibraryShotNote } from './inspector/LibraryShotNote';
import { OverlaysAndPipTab } from './inspector/OverlaysAndPipTab';
import { SfxSection, type SfxSectionHandle } from './inspector/SfxSection';
import { SubtitleVoiceSection } from './inspector/SubtitleVoiceSection';
import { TransitionSection } from './inspector/TransitionSection';

interface InspectorPanelProps {
  isEditorVisible?: boolean;
  selectedClip: TimelineClip | null;
  selectedAsset: MediaAsset | null;
  selectedClipStartTime: number;
  nextClip: TimelineClip | null;
  clips: TimelineClip[];
  subtitles: SubtitleSegment[];
  voiceoverCues: VoiceoverCue[];
  sfxEvents: SfxEvent[];
  currentTime: number;
  platform: PlatformId;
  aspectRatio?: AspectRatio;
  autoFrameExpand?: boolean;
  onToggleAutoFrameExpand?: (enabled: boolean) => void;
  viralPlugins?: ViralPluginsConfig;
  copy?: PlatformCopy;
  onUpdateViralPlugins?: (nextConfig: ViralPluginsConfig) => void;
  onBatchApplyVisualEffect?: (effect: VisualEffectType, intensity: number) => void;
  mediaCache: Map<string, LoadedMediaElement>;
  mediaVersion?: number;
  selectedSubtitle: SubtitleSegment | null;
  audio: AudioConfig;
  clonedVoices: ClonedVoiceProfile[];
  onOpenVoiceClone?: () => void;
  onSaveClonedVoice: (profile: ClonedVoiceProfile, activateNow: boolean) => void;
  onUpdateClonedVoice: (profileId: string, patch: Partial<ClonedVoiceProfile>) => void;
  onDeleteClonedVoice: (profileId: string) => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onReplaceClipAsset?: (clipId: string, assetId: string) => void;
  onReplaceClipWithFile?: (clipId: string, file: File) => void | Promise<void>;
  onRegenerateClipEmotionScene?: (
    clipId: string,
    params: EmotionSceneEditParams
  ) => void | Promise<void>;
  onApplyTransitionSequence: (
    updates: Array<{ clipId: string; transition: TransitionType }>
  ) => void;
  onMoveClip: (clipId: string, direction: -1 | 1) => void;
  onDuplicateClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onPreviewTransitionAtCut: (targetClipId: string) => void;
  onApplyClipSubtitles: (
    clipStartTime: number,
    clipDuration: number,
    newSubs: SubtitleSegment[]
  ) => void;
  onUpdateSubtitle: (subId: string, patch: Partial<SubtitleSegment>) => void;
  onUpdateAllSubtitles?: (
    patch: Partial<Pick<SubtitleSegment, 'style' | 'position' | 'posY' | 'posX' | 'fontScale'>>
  ) => void;
  onDeleteSubtitle: (subId: string) => void;
  onAddSubtitle: () => void;
  onUpdateAudio: (patch: Partial<AudioConfig>) => void;
  onUploadAudio: (file: File) => void;
  onPreviewBgm?: (preset: BgmPreset, bpm: number, volume?: number) => void;
  isPreviewingBgm?: boolean;
  onPreviewSfx: (type: SfxType, volume?: number) => void;
  onSetSfxEvents: (events: SfxEvent[]) => SfxEvent[] | void;
  onAddSfxEvent: (event: SfxEvent) => void;
  onRemoveSfxEvent: (eventId: string) => void;
  onSetVoiceoverCues: (cues: VoiceoverCue[], sfxEvents?: SfxEvent[]) => SfxEvent[] | undefined;
  onUpsertVoiceoverCue: (cue: VoiceoverCue) => void;
  onRemoveVoiceoverCue: (cueId: string) => void;
  onPreviewVoiceoverCue: (cue: VoiceoverCue) => void;
  onSeek: (timeSec: number) => void;
  assets: MediaAsset[];
  digitalHumans: DigitalHumanProfile[];
  onSaveDigitalHuman: (profile: DigitalHumanProfile) => void;
  onDeleteDigitalHuman: (profileId: string) => void;
  onUploadMediaAssetForAnchor: (file: File) => Promise<MediaAsset | null>;
  onEmbedDigitalHumanPip: (
    clipId: string,
    config: DigitalHumanClipConfig,
    drivenAudio?: {
      audioBase64: string;
      mimeType: string;
      durationSec: number;
      text: string;
      baseVoice: VoiceoverVoice;
      clonedVoiceId?: string;
      phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
    }
  ) => void;
  onRemoveClipDigitalHuman: (clipId: string) => void;
  onUpdateClipDigitalHumanAction: (
    clipId: string,
    action: DigitalHumanActionId,
    actionIntensity?: number,
    options?: {
      actionBlendDuration?: number;
      blendFromAction?: DigitalHumanActionId;
    }
  ) => void;
  onBatchApplyDigitalHumanActions?: (
    updates: Array<{
      clipId: string;
      action: DigitalHumanActionId;
      actionIntensity?: number;
      actionBlendDuration?: number;
    }>
  ) => void;
  onUpdateClipDigitalHumanEmotion: (
    clipId: string,
    payload: {
      emotionMatchEnabled: boolean;
      emotion: DigitalHumanEmotionId;
      facialMuscles: DigitalHumanFacialMuscles;
      emotionSummary?: string;
    }
  ) => void;
  onUpdateClipDigitalHumanCameraMotion?: (
    clipId: string,
    cameraMotion: DigitalHumanCameraMotion
  ) => void;
  onUpdateClipDigitalHumanPhonemeAlignment?: (
    clipId: string,
    phonemeAlignment: DigitalHumanPhonemeAlignmentProfile
  ) => void;
  onInsertDigitalHumanClip: (params: {
    insertAt: DigitalHumanInsertTarget;
    config: DigitalHumanClipConfig;
    duration: number;
    transition: TransitionType;
    drivenAudio?: {
      audioBase64: string;
      mimeType: string;
      durationSec: number;
      text: string;
      baseVoice: VoiceoverVoice;
      clonedVoiceId?: string;
      phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
    };
  }) => void;
  brief?: string;
  overlays?: OverlayItem[];
  selectedOverlayId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  onAddOverlay?: (item: OverlayItem) => void;
  onUpdateOverlay?: (id: string, patch: Partial<OverlayItem>) => void;
  onDeleteOverlay?: (id: string) => void;
}

export function InspectorPanel({
  isEditorVisible = true,
  selectedClip,
  selectedAsset,
  selectedClipStartTime,
  nextClip,
  clips,
  subtitles,
  voiceoverCues,
  sfxEvents,
  currentTime,
  platform,
  aspectRatio = '9:16',
  autoFrameExpand = true,
  onToggleAutoFrameExpand,
  viralPlugins,
  copy,
  onUpdateViralPlugins,
  onBatchApplyVisualEffect,
  mediaCache,
  mediaVersion = 0,
  selectedSubtitle,
  audio,
  clonedVoices,
  onOpenVoiceClone,
  onSaveClonedVoice,
  onUpdateClonedVoice,
  onDeleteClonedVoice,
  onUpdateClip,
  onReplaceClipAsset,
  onReplaceClipWithFile,
  onRegenerateClipEmotionScene,
  onApplyTransitionSequence,
  onMoveClip,
  onDuplicateClip,
  onDeleteClip,
  onPreviewTransitionAtCut,
  onApplyClipSubtitles,
  onUpdateSubtitle,
  onUpdateAllSubtitles,
  onDeleteSubtitle,
  onAddSubtitle,
  onUpdateAudio,
  onUploadAudio,
  onPreviewBgm,
  isPreviewingBgm = false,
  onPreviewSfx,
  onSetSfxEvents,
  onAddSfxEvent,
  onRemoveSfxEvent,
  onSetVoiceoverCues,
  onUpsertVoiceoverCue,
  onRemoveVoiceoverCue,
  onPreviewVoiceoverCue,
  onSeek,
  assets,
  onUploadMediaAssetForAnchor,
  overlays = [],
  selectedOverlayId = null,
  onSelectOverlay,
  onAddOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
}: InspectorPanelProps) {
  const { tx } = useUiText();
  const bgmRef = useRef<BgmCopyrightHandle>(null);
  const sfxRef = useRef<SfxSectionHandle>(null);
  const [inspectorTab, setInspectorTab] = useState<'controls' | 'overlays' | 'effects'>('controls');
  const [voiceCloneModalOpen, setVoiceCloneModalOpen] = useState(false);
  const [visualEditorOpen, setVisualEditorOpen] = useState(false);

  useEffect(() => {
    if (selectedOverlayId) {
      setInspectorTab('overlays');
    }
  }, [selectedOverlayId]);

  const totalTimelineDuration = Math.max(4, getTotalDuration(clips));
  const activePluginOrVfxCount =
    countEnabledViralPlugins(viralPlugins) +
    (clips.some((c) => c.visualEffect && c.visualEffect !== 'none') ? 1 : 0);

  return (
    <aside className="w-[318px] shrink-0 border-l border-zinc-800/90 bg-[#11141B] flex flex-col min-h-0">
      {/* Top Tab Switcher */}
      <div className="px-2.5 pt-2.5 pb-2 border-b border-zinc-800/90 space-y-2">
        <div
          role="tablist"
          aria-label={tx('属性面板切换', 'Inspector tabs')}
          className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-[#0B0D10] border border-zinc-800/90"
        >
          <button
            type="button"
            role="tab"
            aria-selected={inspectorTab === 'controls'}
            onClick={() => setInspectorTab('controls')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
              inspectorTab === 'controls'
                ? 'bg-zinc-800 text-zinc-100 shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sliders className="w-3 h-3 shrink-0" />
            <span>{tx('剪辑', 'Edit')}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inspectorTab === 'overlays'}
            onClick={() => setInspectorTab('overlays')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
              inspectorTab === 'overlays'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Layers className="w-3 h-3 shrink-0" />
            <span>{tx('贴片', 'Overlay')}</span>
            {overlays.length > 0 && inspectorTab !== 'overlays' && (
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inspectorTab === 'effects'}
            onClick={() => setInspectorTab('effects')}
            className={`py-1.5 px-1 rounded-md text-[11px] font-semibold flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
              inspectorTab === 'effects'
                ? 'bg-rose-600 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3 h-3 shrink-0" />
            <span>{tx('特效', 'Effects')}</span>
            {activePluginOrVfxCount > 0 && inspectorTab !== 'effects' && (
              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
            )}
          </button>
        </div>

        {inspectorTab === 'controls' && (
          <div className="px-1.5 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-zinc-300">
              {selectedSubtitle
                ? tx('字幕参数调节', 'Caption settings')
                : selectedClip
                  ? tx('片段剪辑参数', 'Clip settings')
                  : tx('音频与节奏参数', 'Audio and pacing')}
            </h2>
            {selectedSubtitle ? (
              <button
                type="button"
                onClick={onAddSubtitle}
                className="text-[11px] font-medium text-rose-400 hover:text-rose-300 flex items-center gap-1"
              >
                <Plus className="w-3 h-3" />
                <span>{tx('新增字幕', 'Add caption')}</span>
              </button>
            ) : null}
          </div>
        )}
      </div>

    <TransitionSection
      selectedClip={selectedClip}
      nextClip={nextClip}
      clips={clips}
      platform={platform}
      audio={audio}
      mediaCache={mediaCache}
      onUpdateClip={onUpdateClip}
      onApplyTransitionSequence={onApplyTransitionSequence}
      onPreviewTransitionAtCut={onPreviewTransitionAtCut}
    >
      {(picker, advisor) => (
        <ColorSection
          selectedClip={selectedClip}
          nextClip={nextClip}
          platform={platform}
          mediaCache={mediaCache}
          onUpdateClip={onUpdateClip}
        >
          {(colorNode) => (
            <div className="flex-1 overflow-y-auto p-4">
              <div hidden={inspectorTab !== 'controls'} className="space-y-5">
                {onToggleAutoFrameExpand && (
                  <AutoFrameExpandCard
                    aspectRatio={aspectRatio}
                    autoFrameExpand={autoFrameExpand}
                    clips={clips}
                    assets={assets}
                    selectedClip={selectedClip}
                    selectedAsset={selectedAsset}
                    mediaCache={mediaCache}
                    mediaVersion={mediaVersion}
                    onToggleAutoFrameExpand={onToggleAutoFrameExpand}
                    onUpdateClip={onUpdateClip}
                  />
                )}
                {selectedClip && !selectedSubtitle ? (
                  <div className="space-y-4">
            {onReplaceClipAsset && (
              <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {selectedAsset && (
                      <div className="w-8 h-11 rounded overflow-hidden border border-zinc-700 shrink-0 bg-black">
                        {selectedAsset.type === 'video' ? (
                          <video
                            src={selectedAsset.url}
                            muted
                            playsInline
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <img
                            src={selectedAsset.url}
                            alt={selectedAsset.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-[11px] font-medium text-zinc-200 flex items-center gap-1">
                        <ImageIcon className="w-3 h-3 text-emerald-400 shrink-0" />
                        <span>{tx('当前片段配图', 'Clip image')}</span>
                      </div>
                      <p className="text-[10px] text-zinc-400 truncate mt-0.5">
                        {selectedAsset?.name || tx('未绑定素材', 'No media')}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setVisualEditorOpen((v) => !v)}
                    className={`px-2 py-1 rounded text-[10px] font-medium shrink-0 transition-colors ${
                      visualEditorOpen
                        ? 'bg-emerald-600 text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 text-emerald-300'
                    }`}
                  >
                    {visualEditorOpen ? tx('收起', 'Close') : tx('更换 / 重绘', 'Replace')}
                  </button>
                </div>

                {visualEditorOpen && (
                  <ClipVisualEditor
                    clipId={selectedClip.id}
                    currentAssetId={selectedClip.assetId}
                    defaultHeadline={selectedClip.label}
                    assets={assets}
                    onReplaceAsset={onReplaceClipAsset}
                    onReplaceWithFile={onReplaceClipWithFile}
                    onRegenerateEmotionScene={onRegenerateClipEmotionScene}
                    onClose={() => setVisualEditorOpen(false)}
                  />
                )}
              </div>
            )}

            <div>
              <label htmlFor="clip-label" className="block text-[11px] text-zinc-400 mb-1">
                {tx('片段名称', 'Clip name')}
              </label>
              <input
                id="clip-label"
                type="text"
                value={selectedClip.label}
                onChange={(e) => onUpdateClip(selectedClip.id, { label: e.target.value })}
                className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              />
            </div>

            <LibraryShotNote shot={selectedClip.libraryShot} />

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="clip-duration" className="block text-[11px] text-zinc-400 mb-1">
                  {tx('片段时长 (秒)', 'Duration (sec)')}
                </label>
                <input
                  id="clip-duration"
                  type="number"
                  step={0.1}
                  min={0.8}
                  max={12}
                  value={selectedClip.duration}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      duration: Math.max(0.8, Math.min(12, Number(e.target.value) || 2)),
                    })
                  }
                  className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 font-mono-nums focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label htmlFor="clip-trim" className="block text-[11px] text-zinc-400 mb-1">
                  {tx('入点偏移 (秒)', 'Trim in (sec)')}
                </label>
                <input
                  id="clip-trim"
                  type="number"
                  step={0.1}
                  min={0}
                  max={selectedAsset ? Math.max(0, selectedAsset.duration - 0.5) : 30}
                  disabled={selectedAsset?.type !== 'video'}
                  value={selectedClip.trimStart}
                  onChange={(e) =>
                    onUpdateClip(selectedClip.id, {
                      trimStart: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 font-mono-nums disabled:opacity-40 focus:outline-none focus:border-rose-500"
                />
              </div>
            </div>

            {/* Quick CapCut-style Transform & Speed Controls */}
            <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-2.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-zinc-300">{tx('画面变换与变速', 'Transform and speed')}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, {
                      scale: 1,
                      rotation: 0,
                      flipH: false,
                      speed: 1,
                      opacity: 1,
                    })
                  }
                  className="text-[10px] text-zinc-500 hover:text-zinc-200 transition-colors"
                >
                  {tx('重置', 'Reset')}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-0.5">
                    <span>{tx('缩放', 'Scale')}</span>
                    <span className="font-mono-nums">{Math.round((selectedClip.scale ?? 1) * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.6}
                    max={1.8}
                    step={0.05}
                    value={selectedClip.scale ?? 1}
                    onChange={(e) => onUpdateClip(selectedClip.id, { scale: Number(e.target.value) })}
                    className="w-full accent-rose-500"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-0.5">
                    <span>{tx('倍速', 'Speed')}</span>
                    <span className="font-mono-nums">{(selectedClip.speed ?? 1).toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.0}
                    step={0.25}
                    value={selectedClip.speed ?? 1}
                    onChange={(e) => onUpdateClip(selectedClip.id, { speed: Number(e.target.value) })}
                    className="w-full accent-rose-500"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { flipH: !selectedClip.flipH })}
                  className={`py-1 px-2 rounded text-[10px] font-medium border transition-colors ${
                    selectedClip.flipH
                      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                      : 'border-zinc-800 bg-[#11141B] text-zinc-300 hover:text-white'
                  }`}
                >
                  {tx('水平镜像', 'Flip')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateClip(selectedClip.id, {
                      rotation: ((selectedClip.rotation ?? 0) + 90) % 360,
                    })
                  }
                  className={`py-1 px-2 rounded text-[10px] font-medium border transition-colors ${
                    (selectedClip.rotation ?? 0) !== 0
                      ? 'border-rose-500/60 bg-rose-500/15 text-rose-200'
                      : 'border-zinc-800 bg-[#11141B] text-zinc-300 hover:text-white'
                  }`}
                >
                  {tx('旋转', 'Rotate')} {(selectedClip.rotation ?? 0)}°
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateClip(selectedClip.id, { frozen: !selectedClip.frozen })}
                  className={`py-1 px-2 rounded text-[10px] font-medium border transition-colors ${
                    selectedClip.frozen
                      ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                      : 'border-zinc-800 bg-[#11141B] text-zinc-300 hover:text-white'
                  }`}
                >
                  {selectedClip.frozen ? tx('已定格', 'Frozen') : tx('定格画面', 'Freeze')}
                </button>
              </div>
            </div>

            <JianyingClipProTools
              clip={selectedClip}
              clipStartTime={selectedClipStartTime}
              asset={selectedAsset}
              currentTime={currentTime}
              onUpdateClip={onUpdateClip}
              onDetachAudioToVoiceover={onUpsertVoiceoverCue}
              onSeek={onSeek}
            />

            <div>
              <label htmlFor="clip-motion" className="block text-[11px] text-zinc-400 mb-1">
                {tx('动态运镜 (Ken Burns)', 'Camera move')}
              </label>
              <select
                id="clip-motion"
                value={selectedClip.motion}
                onChange={(e) =>
                  onUpdateClip(selectedClip.id, { motion: e.target.value as MotionType })
                }
                className="w-full rounded-lg bg-[#0B0D10] border border-zinc-800 px-3 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-rose-500"
              >
                <option value="ken-burns-in">{tx('缓慢推进 (Zoom In)', 'Slow zoom in')}</option>
                <option value="ken-burns-out">{tx('缓慢拉远 (Zoom Out)', 'Slow zoom out')}</option>
                <option value="pan-left">{tx('横向左移 (Pan Left)', 'Pan left')}</option>
                <option value="pan-right">{tx('横向右移 (Pan Right)', 'Pan right')}</option>
                <option value="static">{tx('静止锁定 (Static)', 'Locked')}</option>
              </select>
            </div>

            <div className="rounded-lg border border-zinc-800/90 bg-[#0B0D10] p-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-xs font-medium text-zinc-200">
                  {tx('动态平滑（光流补帧）', 'Motion smoothing')}
                </span>
                <span className="mt-0.5 block text-[11px] text-zinc-500 leading-snug">
                  {selectedAsset?.type === 'video'
                    ? tx('对低帧率视频开启帧间混合插值，消除抽帧顿挫感', 'Blend frames on low-fps video so motion stays smooth.')
                    : tx('启用亚像素运动平滑插值，提升运镜顺滑度', 'Smooth camera moves with sub-pixel interpolation.')}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(selectedClip.motionSmoothing)}
                aria-label="动态平滑（光流补帧）"
                onClick={() =>
                  onUpdateClip(selectedClip.id, {
                    motionSmoothing: !selectedClip.motionSmoothing,
                  })
                }
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                  selectedClip.motionSmoothing
                    ? 'bg-rose-600 border-rose-500'
                    : 'bg-zinc-800 border-zinc-700'
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                    selectedClip.motionSmoothing ? 'translate-x-4' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>
                    {picker}
                    {colorNode}
            <div className="pt-1 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onMoveClip(selectedClip.id, -1)}
                className="flex-1 py-1.5 px-2 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center justify-center gap-1"
                title="向左前移"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{tx('前移', 'Earlier')}</span>
              </button>
              <button
                type="button"
                onClick={() => onMoveClip(selectedClip.id, 1)}
                className="flex-1 py-1.5 px-2 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center justify-center gap-1"
                title="向右后移"
              >
                <span>{tx('后移', 'Later')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDuplicateClip(selectedClip.id)}
                className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-zinc-700 text-zinc-200"
                title="复制片段"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDeleteClip(selectedClip.id)}
                className="p-1.5 rounded-md bg-zinc-800/80 hover:bg-red-600/80 text-zinc-300 hover:text-white"
                title="删除片段"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
                    {advisor}
                  </div>
                ) : null}
                <SubtitleVoiceSection
                  selectedClip={selectedClip}
                  selectedClipStartTime={selectedClipStartTime}
                  selectedAsset={selectedAsset}
                  selectedSubtitle={selectedSubtitle}
                  clips={clips}
                  subtitles={subtitles}
                  voiceoverCues={voiceoverCues}
                  currentTime={currentTime}
                  platform={platform}
                  mediaCache={mediaCache}
                  audio={audio}
                  clonedVoices={clonedVoices}
                  onApplyClipSubtitles={onApplyClipSubtitles}
                  onUpdateSubtitle={onUpdateSubtitle}
                  onUpdateAllSubtitles={onUpdateAllSubtitles}
                  onDeleteSubtitle={onDeleteSubtitle}
                  onUpdateAudio={onUpdateAudio}
                  onUpdateClonedVoice={onUpdateClonedVoice}
                  onDeleteClonedVoice={onDeleteClonedVoice}
                  onSetVoiceoverCues={onSetVoiceoverCues}
                  onUpsertVoiceoverCue={onUpsertVoiceoverCue}
                  onRemoveVoiceoverCue={onRemoveVoiceoverCue}
                  onPreviewVoiceoverCue={onPreviewVoiceoverCue}
                  onSeek={onSeek}
                  onSetSfxEvents={onSetSfxEvents}
                  onOpenVoiceClone={() => (onOpenVoiceClone ? onOpenVoiceClone() : setVoiceCloneModalOpen(true))}
                  bgmRef={bgmRef}
                  sfxRef={sfxRef}
                >
                  <BgmCopyrightSection
                    ref={bgmRef}
                    clips={clips}
                    platform={platform}
                    audio={audio}
                    mediaCache={mediaCache}
                    sfxEvents={sfxEvents}
                    onUpdateAudio={onUpdateAudio}
                    onUploadAudio={onUploadAudio}
                    onPreviewBgm={onPreviewBgm}
                    isPreviewingBgm={isPreviewingBgm}
                  />
                  <SfxSection
                    ref={sfxRef}
                    clips={clips}
                    subtitles={subtitles}
                    sfxEvents={sfxEvents}
                    platform={platform}
                    audio={audio}
                    mediaCache={mediaCache}
                    currentTime={currentTime}
                    onPreviewSfx={onPreviewSfx}
                    onSetSfxEvents={onSetSfxEvents}
                    onAddSfxEvent={onAddSfxEvent}
                    onRemoveSfxEvent={onRemoveSfxEvent}
                    onSeek={onSeek}
                  />
                </SubtitleVoiceSection>
              </div>
              <div hidden={inspectorTab !== 'overlays'}>
                <OverlaysAndPipTab
                  overlays={overlays}
                  selectedOverlayId={selectedOverlayId}
                  onSelectOverlay={(id) => onSelectOverlay?.(id)}
                  onAddOverlay={(item) => onAddOverlay?.(item)}
                  onUpdateOverlay={(id, patch) => onUpdateOverlay?.(id, patch)}
                  onDeleteOverlay={(id) => onDeleteOverlay?.(id)}
                  assets={assets}
                  onUploadMediaAsset={onUploadMediaAssetForAnchor}
                  currentTime={currentTime}
                  totalDuration={totalTimelineDuration}
                  onSeek={onSeek}
                />
              </div>
              <div hidden={inspectorTab !== 'effects'}>
                <EffectsAndPluginsSection
                  selectedClip={selectedClip}
                  clipsCount={clips.length}
                  viralPlugins={viralPlugins}
                  copy={copy}
                  onUpdateClip={onUpdateClip}
                  onBatchApplyVisualEffect={(effect, intensity) => {
                    if (onBatchApplyVisualEffect) {
                      onBatchApplyVisualEffect(effect, intensity);
                    } else {
                      clips.forEach((c) =>
                        onUpdateClip(c.id, {
                          visualEffect: effect,
                          visualEffectIntensity: intensity,
                        })
                      );
                    }
                  }}
                  onUpdateViralPlugins={(nextCfg) => {
                    onUpdateViralPlugins?.(nextCfg);
                  }}
                />
              </div>
            </div>
          )}
        </ColorSection>
      )}
    </TransitionSection>
      {voiceCloneModalOpen && (
        <VoiceCloneModal
          onClose={() => setVoiceCloneModalOpen(false)}
          onSaveProfile={onSaveClonedVoice}
        />
      )}
    </aside>
  );
}

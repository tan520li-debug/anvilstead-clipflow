import { useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { DigitalHumanInsertTarget } from '../DigitalHumanTab';
import type {
  AudioConfig,
  AudioSilenceTrimRange,
  AutoEditApiResponse,
  BgmPreset,
  ClonedVoiceProfile,
  DigitalHumanActionId,
  DigitalHumanCameraMotion,
  DigitalHumanClipConfig,
  DigitalHumanEmotionId,
  DigitalHumanFacialMuscles,
  DigitalHumanPhonemeAlignmentProfile,
  DigitalHumanProfile,
  EditingStyle,
  EmotionSceneMotif,
  EmotionVisualKey,
  MediaAiTags,
  MediaAsset,
  NarrativeRhythmPreset,
  OverlayItem,
  PlatformId,
  PlatformProjectState,
  ScriptIntentAnalysis,
  ScriptVisualSourceMode,
  SfxEvent,
  SfxType,
  SubtitleSegment,
  TimelineClip,
  TransitionType,
  VideoRemixGoal,
  VideoToVideoAnalysis,
  VideoToVideoMode,
  VoiceoverCue,
  VoiceoverVoice,
} from '../../types/studio';
import { apiFetch } from '../../client/api/http';
import { saveUploadedMediaBlob } from '../../client/storage/studioLibrary';
import { placeSuggestedSfxEvents, boundsForClips } from '../../domain/timeline/placeSfx';
import { duplicateClip } from '../../client/timeline/duplicateClip';
import { reorderTimelineClips } from '../../client/timeline/reorderClips';
import { snapClipsToBeat } from '../../client/timeline/snapBeat';
import {
  assignPointsToSplitClip,
  clipStart,
  duplicatePointSpan,
  duplicateTimeSpan,
  followSubtitleTimes,
  cuesAfterSubtitleEdit,
  matchCuesToChangedRanges,
  sfxAfterSubtitleEdit,
  splitRangesAt,
  replaceSubtitlesInWindow,
  insertPointSpan,
  insertTimeSpan,
  movePointSpan,
  moveTimeSpan,
  remapPointsToDurations,
  remapRangesToDurations,
  removePointSpan,
  removeTimeSpan,
  scalePoints,
} from '../../client/timeline/shiftTracks';
import { placeInsertedClips } from '../../client/timeline/insertClip';
import {
  buildSilenceTrimmedClipsForAsset,
  resolveReplacementVideoSilenceTrim,
} from '../../client/timeline/silenceTrimClips';
import { splitClipAtLocalTime } from '../../client/timeline/splitClip';
import { StudioAudioEngine } from '../../utils/audioEngine';
import { analyzeVideoAudioSilence } from '../../utils/audioSilenceDetector';
import { extractAudioSliceAsWavBase64 } from '../../utils/audioExtractor';
import { SFX_CATALOG, VALID_BGM_PRESETS } from '../../utils/audioCatalog';
import {
  alignProjectTimelineToVoiceover,
  applyAiPlanToProjects,
  BUILTIN_MEDIA_ASSETS,
  buildLocalBeatSyncTimeline,
  createEmptyPlatformProjects,
  orderLibraryAssetsForScriptMatching,
  PLATFORM_META,
  resolveGenerationAssets,
  runSmartRemixForAssets,
  scoreNarrativePacing,
} from '../../utils/autoEditEngine';
import {
  loadStudioPreferences,
  saveStudioPreferences,
} from '../../client/storage/studioPreferences';
import {
  captureClipSnapshotBase64,
  findClipAtTime,
  type LoadedMediaElement,
} from '../../utils/canvasRenderer';
import { fileToPersistentAvatarDataUrl } from '../../utils/digitalHumanAssets';
import { createEmotionSceneAsset } from '../../utils/emotionSceneGenerator';
import { isUserUploadedPicture } from '../../utils/uploadedPicture';
import { extractVideoKeyframes } from '../../utils/videoFrameExtractor';

async function materializeSceneAssets(
  platforms: AutoEditApiResponse['platforms'],
  motion: 'static' | 'ken-burns-in',
  matchReason?: string
): Promise<{ platforms: AutoEditApiResponse['platforms']; assets: MediaAsset[] }> {
  const assets: MediaAsset[] = [];
  const cache = new Map<string, number>();
  const nextPlatforms = [];
  for (const platformPlan of platforms ?? []) {
    const clips = [];
    for (let idx = 0; idx < (platformPlan.clips ?? []).length; idx += 1) {
      const clip = platformPlan.clips[idx];
      const cacheKey = `${clip.scenePrompt ?? ''}|${clip.sceneHeadline ?? ''}|${clip.label}|${clip.emotionKey ?? 'warm-healing'}`;
      let targetIndex = cache.get(cacheKey);
      if (targetIndex === undefined) {
        const created = await createEmotionSceneAsset({
          idSuffix: `${platformPlan.platform}-${idx}`,
          label: clip.label,
          emotion: clip.emotion || '温暖治愈',
          emotionKey: clip.emotionKey || 'warm-healing',
          sceneHeadline: clip.sceneHeadline || clip.label,
          sceneMotif: clip.sceneMotif || 'sunlight-bokeh',
          scenePalette: clip.scenePalette,
          scenePrompt: clip.scenePrompt,
          generatedImageDataUrl: clip.generatedImageDataUrl,
          showTitleOverlay: false,
          variantSeed: idx,
        });
        if (!created) {
          throw new Error('这一镜的画面没有生成。');
        }
        targetIndex = assets.length;
        assets.push(created.asset);
        cache.set(cacheKey, targetIndex);
        void saveUploadedMediaBlob(created.asset.id, created.blob).catch((err) =>
          console.warn('[emotion-scene] persist failed:', err)
        );
      }
      clips.push({
        ...clip,
        visualSource: 'ai-scene' as const,
        assetIndex: targetIndex,
        trimStart: 0,
        motion: motion === 'static' ? ('static' as const) : clip.motion && clip.motion !== 'static' ? clip.motion : ('ken-burns-in' as const),
        ...(matchReason ? { matchReason } : {}),
      });
    }
    nextPlatforms.push({ ...platformPlan, clips });
  }
  return { platforms: nextPlatforms, assets };
}

function retimedForDurations<
  T extends {
    clips: { duration: number }[];
    subtitles: SubtitleSegment[];
    voiceoverCues?: VoiceoverCue[];
    sfxEvents?: SfxEvent[];
  },
>(prev: T, clips: T['clips']): T {
  const oldDurations = prev.clips.map((clip) => clip.duration);
  const newDurations = clips.map((clip) => clip.duration);
  if (
    oldDurations.length !== newDurations.length ||
    oldDurations.every((duration, index) => duration === newDurations[index])
  ) {
    return { ...prev, clips };
  }
  return {
    ...prev,
    clips,
    subtitles: remapRangesToDurations(prev.subtitles, oldDurations, newDurations),
    voiceoverCues: prev.voiceoverCues
      ? remapRangesToDurations(prev.voiceoverCues, oldDurations, newDurations)
      : prev.voiceoverCues,
    sfxEvents: prev.sfxEvents
      ? remapPointsToDurations(prev.sfxEvents, oldDurations, newDurations)
      : prev.sfxEvents,
  };
}

export interface StudioCommandInput {
  activePlatform: PlatformId;
  setActivePlatform: Dispatch<SetStateAction<PlatformId>>;
  setIsPlaying: Dispatch<SetStateAction<boolean>>;
  currentTime: number;
  setCurrentTime: Dispatch<SetStateAction<number>>;
  selectedClipId: string | null;
  setSelectedClipId: Dispatch<SetStateAction<string | null>>;
  selectedSubtitleId: string | null;
  setSelectedSubtitleId: Dispatch<SetStateAction<string | null>>;
  selectedVoiceoverCueId?: string | null;
  setSelectedVoiceoverCueId?: Dispatch<SetStateAction<string | null>>;
  assets: MediaAsset[];
  setAssets: Dispatch<SetStateAction<MediaAsset[]>>;
  selectedAssetIdsForGen: string[];
  setSelectedAssetIdsForGen: Dispatch<SetStateAction<string[]>>;
  projects: Record<PlatformId, PlatformProjectState>;
  setProjects: Dispatch<SetStateAction<Record<PlatformId, PlatformProjectState>>>;
  currentProject: PlatformProjectState;
  assetsMap: Map<string, MediaAsset>;
  totalDuration: number;
  brief: string;
  setBrief: Dispatch<SetStateAction<string>>;
  editingStyle: EditingStyle;
  narrativeRhythm?: NarrativeRhythmPreset;
  targetPlatforms: PlatformId[];
  targetDuration: number;
  bpm: number;
  setBpm: Dispatch<SetStateAction<number>>;
  autoSoundOnEdit: boolean;
  autoVoiceOnEdit: boolean;
  autoBgmOnEdit: boolean;
  setIsGenerating: Dispatch<SetStateAction<boolean>>;
  setAiError: Dispatch<SetStateAction<string | null>>;
  setAiMatchSummary: Dispatch<SetStateAction<string | null>>;
  setScriptIntentAnalysis?: Dispatch<SetStateAction<ScriptIntentAnalysis | null>>;
  setVideoRemixAnalysis?: Dispatch<SetStateAction<VideoToVideoAnalysis | null>>;
  clonedVoices: ClonedVoiceProfile[];
  setClonedVoices: Dispatch<SetStateAction<ClonedVoiceProfile[]>>;
  setDigitalHumans: Dispatch<SetStateAction<DigitalHumanProfile[]>>;
  mediaCacheRef: MutableRefObject<Map<string, LoadedMediaElement>>;
  audioEngineRef: MutableRefObject<StudioAudioEngine | null>;
}

async function collectRemixSpeechCues(assets: MediaAsset[], platform: PlatformId) {
  const cues: Array<{ assetIndex: number; startSec: number; endSec: number; text: string }> = [];
  for (let assetIndex = 0; assetIndex < assets.length && cues.length < 8; assetIndex += 1) {
    const asset = assets[assetIndex];
    if (asset.type !== 'video') continue;
    const silence = await analyzeVideoAudioSilence(asset.url, asset.duration);
    const islands = (silence?.segments ?? [])
      .filter((segment) => segment.endSec - segment.startSec >= 0.8)
      .slice(0, 4);
    for (const island of islands) {
      if (cues.length >= 8) break;
      const duration = Math.min(20, island.endSec - island.startSec);
      const extracted = await extractAudioSliceAsWavBase64(asset.url, island.startSec, duration);
      let text = '';
      if (extracted.hasAudio && extracted.base64) {
        try {
          const res = await apiFetch('/api/transcribe-subtitles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform,
              clipLabel: asset.name,
              clipDuration: duration,
              audioBase64: extracted.base64,
              mimeType: extracted.mimeType ?? 'audio/wav',
            }),
          });
          const data = await res.json();
          if (res.ok && !data?.emptySpeech) {
            text = Array.isArray(data.segments)
              ? data.segments
                  .map((segment: { text?: string }) => segment.text ?? '')
                  .join('')
              : String(data.transcript ?? '');
          }
        } catch {
          text = '';
        }
      }
      cues.push({
        assetIndex,
        startSec: island.startSec,
        endSec: island.endSec,
        text: text.trim(),
      });
    }
  }
  return cues;
}

export function useStudioCommands(input: StudioCommandInput) {
  const {
    activePlatform,
    setActivePlatform,
    setIsPlaying,
    currentTime,
    setCurrentTime,
    selectedClipId,
    setSelectedClipId,
    selectedSubtitleId,
    setSelectedSubtitleId,
    selectedVoiceoverCueId = null,
    setSelectedVoiceoverCueId,
    assets,
    setAssets,
    selectedAssetIdsForGen,
    setSelectedAssetIdsForGen,
    projects,
    setProjects,
    currentProject,
    assetsMap,
    totalDuration,
    brief,
    setBrief,
    editingStyle,
    narrativeRhythm = 'narrative',
    targetPlatforms,
    targetDuration,
    bpm,
    setBpm,
    autoSoundOnEdit,
    autoVoiceOnEdit,
    autoBgmOnEdit,
    setIsGenerating,
    setAiError,
    setAiMatchSummary,
    setScriptIntentAnalysis,
    setVideoRemixAnalysis,
    clonedVoices,
    setClonedVoices,
    setDigitalHumans,
    mediaCacheRef,
    audioEngineRef,
  } = input;

  const usedSceneImageIdsRef = useRef<string[]>([]);
  const silenceAnalysisPromisesRef = useRef<Map<string, Promise<AudioSilenceTrimRange | null>>>(
    new Map()
  );

  const captureAssetImageFallbackBase64 = (asset: MediaAsset): Promise<string | null> => {
    if (asset.type !== 'image' || !asset.url || typeof Image === 'undefined' || typeof document === 'undefined') {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 1800);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const maxDim = 360;
          const nw = img.naturalWidth || 360;
          const nh = img.naturalHeight || 360;
          const scale = Math.min(1, maxDim / Math.max(nw, nh));
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(32, Math.round(nw * scale));
          canvas.height = Math.max(32, Math.round(nh * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
          resolve(dataUrl.includes(',') ? dataUrl.split(',')[1] : null);
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = asset.url;
    });
  };

  const handleNewProject = () => {
    setIsPlaying(false);
    const prefs = loadStudioPreferences();
    const empty = createEmptyPlatformProjects();
    (Object.keys(empty) as PlatformId[]).forEach((pid) => {
      empty[pid] = {
        ...empty[pid],
        autoFrameExpand: prefs.autoFrameExpand,
        audio: {
          ...empty[pid].audio,
          voiceDenoiseEnabled: prefs.voiceDenoiseEnabled,
          voiceBeatSnap: prefs.voiceBeatSnap,
          bgmAutoDucking: prefs.bgmAutoDucking,
        },
      };
    });
    setProjects(empty);
    setBrief('');
    setScriptIntentAnalysis?.(null);
    setVideoRemixAnalysis?.(null);
    setSelectedAssetIdsForGen([]);
    setSelectedClipId(null);
    setSelectedSubtitleId(null);
    setCurrentTime(0);
    setAiError(null);
  };

  const handleChangePlatform = (pid: PlatformId) => {
    setIsPlaying(false);
    setActivePlatform(pid);
    setCurrentTime(0);
    setSelectedClipId(projects[pid].clips[0]?.id ?? null);
    setSelectedSubtitleId(null);
  };

  const updateCurrentProject = (updater: (prev: PlatformProjectState) => PlatformProjectState) => {
    setProjects((prev) => ({
      ...prev,
      [activePlatform]: updater(prev[activePlatform]),
    }));
  };

  const autoTagUploadedAsset = async (asset: MediaAsset, el: LoadedMediaElement) => {
    const frameBase64 = captureClipSnapshotBase64(el, 'natural');
    if (!frameBase64) return;
    try {
      const res = await apiFetch('/api/tag-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: asset.name,
          type: asset.type,
          frameBase64,
        }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const aiTags: MediaAiTags = {
        subjects: Array.isArray(data.subjects) ? data.subjects : [],
        visuals: Array.isArray(data.visuals) ? data.visuals : [],
        sceneSummary: typeof data.sceneSummary === 'string' ? data.sceneSummary : undefined,
      };
      setAssets((prev) => prev.map((a) => (a.id === asset.id ? { ...a, aiTags } : a)));
    } catch {
      // Background auto-tagging is best-effort; user can also trigger manually in MediaLibraryView
    }
  };

  const analyzeAndAttachVideoSilence = async (
    asset: MediaAsset,
    sourceOverride?: File | Blob
  ): Promise<AudioSilenceTrimRange | null> => {
    if (asset.type !== 'video') return null;
    if (asset.audioSilenceTrim) return asset.audioSilenceTrim;

    const existingPromise = silenceAnalysisPromisesRef.current.get(asset.id);
    if (existingPromise) {
      return existingPromise;
    }

    const analysisPromise = analyzeVideoAudioSilence(sourceOverride ?? asset.url, asset.duration)
      .then((result) => {
        if (result) {
          setAssets((prev) =>
            prev.map((item) =>
              item.id === asset.id ? { ...item, audioSilenceTrim: result } : item
            )
          );
        }
        return result;
      })
      .catch(() => null)
      .finally(() => {
        silenceAnalysisPromisesRef.current.delete(asset.id);
      });

    silenceAnalysisPromisesRef.current.set(asset.id, analysisPromise);
    return analysisPromise;
  };

  const insertBuiltClipsToTimeline = (asset: MediaAsset) => {
    const prefs = loadStudioPreferences();
    const built = buildSilenceTrimmedClipsForAsset(asset, {
      platform: activePlatform,
      idSeed: Date.now(),
      existingClipCount: currentProject.clips.length,
      autoTrimSilence: prefs.autoTrimSilenceOnImport,
      motionSmoothing: prefs.motionSmoothing,
    });
    const firstClip = built.clips[0];
    if (!firstClip) return;

    updateCurrentProject((prev) => {
      const placed = placeInsertedClips(prev.clips, built.clips, currentTime);
      const splitSubtitles = splitRangesAt(
        prev.subtitles,
        placed.at,
        (id) => `${id}-ins-${firstClip.id}`
      );
      const sfxAfterSplit =
        prev.sfxEvents && placed.splitFromId && placed.secondId
          ? assignPointsToSplitClip(prev.sfxEvents, placed.at, placed.splitFromId, placed.secondId)
          : prev.sfxEvents;
      return {
        ...prev,
        clips: placed.clips,
        subtitles: insertTimeSpan(splitSubtitles, placed.at, built.totalDuration),
        voiceoverCues: prev.voiceoverCues
          ? insertTimeSpan(
              matchCuesToChangedRanges(prev.voiceoverCues, prev.subtitles, splitSubtitles),
              placed.at,
              built.totalDuration
            )
          : prev.voiceoverCues,
        sfxEvents: sfxAfterSplit
          ? insertPointSpan(sfxAfterSplit, placed.at, built.totalDuration)
          : sfxAfterSplit,
      };
    });

    if (built.wasSilenceTrimmed) {
      const cleanName = asset.name.replace(/\.[^.]+$/, '') || asset.name;
      const segmentNote =
        built.clips.length > 1 ? `（自动切分为 ${built.clips.length} 段有效画面）` : '';
      setAiMatchSummary(
        `音轨分析完成：已自动裁剪「${cleanName}」中的 ${built.trimmedSilenceSec.toFixed(1)}s 静音${segmentNote}并加入时间轴。`
      );
    }

    setSelectedClipId(firstClip.id);
    setSelectedSubtitleId(null);
  };

  const handleUploadFiles = (
    files: FileList,
    options?: {
      autoAddToTimeline?: boolean;
    }
  ) => {
    const builtinIds = new Set(assets.filter((a) => a.source === 'builtin').map((a) => a.id));
    setBrief((prev) =>
      prev.includes('手冲冰拿铁') || prev.includes('V60注水蒸汽') ? '' : prev
    );
    const selectUploadedAsset = (assetId: string) => {
      setSelectedAssetIdsForGen((prev) => {
        const cleaned = prev.filter((id) => !builtinIds.has(id));
        return cleaned.includes(assetId) ? cleaned : [...cleaned, assetId];
      });
    };

    Array.from(files).forEach((file) => {
      const assetId = `upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      void saveUploadedMediaBlob(assetId, file);
      const url = URL.createObjectURL(file);
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      const isVideo = file.type.startsWith('video/');

      if (isVideo) {
        const probe = document.createElement('video');
        probe.preload = 'auto';
        probe.muted = true;
        probe.onloadeddata = () => {
          const asset: MediaAsset = {
            id: assetId,
            name: file.name,
            type: 'video',
            url,
            duration: Math.max(1.5, probe.duration || 5),
            width: probe.videoWidth || 1080,
            height: probe.videoHeight || 1920,
            source: 'upload',
            fileSizeLabel: `${sizeMb}MB`,
          };
          setAssets((prev) => [asset, ...prev]);
          selectUploadedAsset(asset.id);
          void autoTagUploadedAsset(asset, probe);

          const prefs = loadStudioPreferences();
          const silencePromise = prefs.autoTrimSilenceOnImport
            ? analyzeAndAttachVideoSilence(asset, file)
            : Promise.resolve(null);

          if (options?.autoAddToTimeline) {
            void silencePromise.then((audioSilenceTrim) => {
              const readyAsset = audioSilenceTrim ? { ...asset, audioSilenceTrim } : asset;
              insertBuiltClipsToTimeline(readyAsset);
            });
          }
        };
        probe.src = url;
      } else {
        const img = new Image();
        img.onload = () => {
          const asset: MediaAsset = {
            id: assetId,
            name: file.name,
            type: 'image',
            url,
            duration: 5,
            width: img.naturalWidth || 1080,
            height: img.naturalHeight || 1920,
            source: 'upload',
            fileSizeLabel: `${sizeMb}MB`,
          };
          setAssets((prev) => [asset, ...prev]);
          selectUploadedAsset(asset.id);
          void autoTagUploadedAsset(asset, img);
          if (options?.autoAddToTimeline) {
            insertBuiltClipsToTimeline(asset);
          }
        };
        img.src = url;
      }
    });
  };

  const handleInsertClipToTimeline = async (asset: MediaAsset) => {
    const prefs = loadStudioPreferences();
    let readyAsset = asset;
    if (asset.type === 'video' && prefs.autoTrimSilenceOnImport && !asset.audioSilenceTrim) {
      const audioSilenceTrim = await analyzeAndAttachVideoSilence(asset);
      if (audioSilenceTrim) {
        readyAsset = { ...asset, audioSilenceTrim };
      }
    }
    insertBuiltClipsToTimeline(readyAsset);
  };

  const synthesizeAudioForEditions = async (
    nextProjects: Record<PlatformId, PlatformProjectState>,
    platformsToSound: PlatformId[],
    options: { forceVoiceover?: boolean; planHasDirectorBgm?: boolean; emotionTag?: string } = {}
  ) => {
    const validBgm: BgmPreset[] = VALID_BGM_PRESETS;
    const includeBgmAndSfx = autoSoundOnEdit;
    const includeVoiceover = autoSoundOnEdit || Boolean(options.forceVoiceover);
    if (!includeVoiceover && !includeBgmAndSfx) return;

    for (const pid of platformsToSound) {
      const editionState = nextProjects[pid];
      if (!editionState || editionState.clips.length === 0) continue;

      let cursor = 0;
      const timelineNodes = editionState.clips.map((c, index) => {
        const startTime = Number(cursor.toFixed(2));
        const endTime = Number((cursor + c.duration).toFixed(2));
        cursor += c.duration;
        return {
          clipId: c.id,
          index,
          label: c.label,
          startTime,
          endTime,
          transition: c.transition,
          motion: c.motion,
          filter: c.filter,
          speed: c.speed,
          hookTag: c.hookTag,
        };
      });
      const editionFramesBase64 = [
        0,
        Math.floor(editionState.clips.length / 2),
        editionState.clips.length - 1,
      ]
        .filter((idx, i, arr) => arr.indexOf(idx) === i && editionState.clips[idx])
        .map((idx) => {
          const c = editionState.clips[idx];
          return captureClipSnapshotBase64(
            mediaCacheRef.current.get(c.assetId),
            c.filter,
            c.colorAdjustments
          );
        })
        .filter((f): f is string => Boolean(f));

      // Keep the full-context AI director's BGM/BPM match when already provided;
      // only run fallback /api/suggest-bgm if the director plan did not pick one.
      const shouldAutoPickBgm =
        includeBgmAndSfx &&
        autoBgmOnEdit &&
        !editionState.audio.customAudioUrl &&
        !options.planHasDirectorBgm;

      const [bgmRes, voRes, sfxRes] = await Promise.allSettled([
        shouldAutoPickBgm
          ? apiFetch('/api/suggest-bgm', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platform: pid,
                totalDuration: cursor,
                currentBpm: editionState.audio.bpm,
                clipsSummary: editionState.clips.map((c) => ({
                  label: c.label,
                  duration: c.duration,
                  transition: c.transition,
                  filter: c.filter,
                })),
                sampleFramesBase64: editionFramesBase64,
              }),
            }).then((r) => (r.ok ? r.json() : null))
          : Promise.resolve(null),
        includeVoiceover && editionState.subtitles.length > 0
          ? (() => {
              const activeClone = clonedVoices.find(
                (v) => v.id === editionState.audio.activeClonedVoiceId
              );
              return apiFetch('/api/generate-voiceover', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  platform: pid,
                  voiceName: activeClone
                    ? activeClone.baseVoice
                    : (editionState.audio.voiceoverVoice ?? 'Kore'),
                  naturalMode: editionState.audio.naturalMode ?? 'expressive',
                  voicePersonaPrompt: editionState.audio.voicePersonaPrompt ?? '',
                  clonedVoice: activeClone
                    ? {
                        id: activeClone.id,
                        name: activeClone.name,
                        baseVoice: activeClone.baseVoice,
                        voiceDesignPrompt: activeClone.voiceDesignPrompt,
                        playbackRate: activeClone.playbackRate,
                        eqLowGainDb: activeClone.eqLowGainDb,
                        eqMidGainDb: activeClone.eqMidGainDb ?? 0,
                        eqHighGainDb: activeClone.eqHighGainDb,
                        expressiveness: activeClone.expressiveness ?? 0.75,
                      }
                    : null,
                  cues: editionState.subtitles.map((s) => ({
                    id: s.id,
                    subtitleId: s.id,
                    startTime: s.startTime,
                    duration: s.duration,
                    text: s.text,
                  })),
                }),
              }).then((r) => (r.ok ? r.json() : null));
            })()
          : Promise.resolve(null),
        includeBgmAndSfx
          ? apiFetch('/api/suggest-sfx', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                platform: pid,
                bpm: editionState.audio.bpm,
                totalDuration: cursor,
                timelineNodes,
                subtitleNodes: editionState.subtitles.map((s) => ({
                  startTime: s.startTime,
                  text: s.text,
                  position: s.position,
                })),
                sampleFramesBase64: editionFramesBase64,
              }),
            }).then((r) => (r.ok ? r.json() : null))
          : Promise.resolve(null),
      ]);

      const bgmData = bgmRes.status === 'fulfilled' ? bgmRes.value : null;
      const voData = voRes.status === 'fulfilled' ? voRes.value : null;
      const sfxData = sfxRes.status === 'fulfilled' ? sfxRes.value : null;

      let adjustedVoiceoverCues: VoiceoverCue[] = Array.isArray(voData?.cues)
        ? (voData.cues as VoiceoverCue[])
        : [];

      const filmSpeechRate = editionState.audio.voicePlaybackRate;
      if (adjustedVoiceoverCues.length > 0 && filmSpeechRate && filmSpeechRate > 0) {
        adjustedVoiceoverCues = adjustedVoiceoverCues.map((cue) => ({
          ...cue,
          playbackRate: filmSpeechRate,
        }));
      }

      if (adjustedVoiceoverCues.length > 0) {
        const hasMissingAudioDur = adjustedVoiceoverCues.some(
          (c) => !(typeof c.audioDurationSec === 'number' && c.audioDurationSec > 0)
        );
        if (hasMissingAudioDur) {
          if (!audioEngineRef.current) {
            audioEngineRef.current = new StudioAudioEngine();
          }
          try {
            const measuredDurations =
              await audioEngineRef.current.measureVoiceoverCues(adjustedVoiceoverCues);
            adjustedVoiceoverCues = adjustedVoiceoverCues.map((cue) => {
              const measured = measuredDurations[cue.id];
              return measured && measured > 0
                ? { ...cue, audioDurationSec: measured }
                : cue;
            });
          } catch {
            // Fall back to server-provided WAV duration if WebAudio decode is unavailable
          }
        }

        let origClipCursor = 0;
        const origClipBounds = editionState.clips.map((c) => {
          const bound = {
            start: origClipCursor,
            end: origClipCursor + c.duration,
            duration: c.duration,
          };
          origClipCursor += c.duration;
          return bound;
        });

        const sortedVoiceCues = [...adjustedVoiceoverCues].sort(
          (a, b) => a.startTime - b.startTime
        );
        const hasExceededClipDuration = sortedVoiceCues.some((cue, idx) => {
          const rate = cue.playbackRate && cue.playbackRate > 0 ? cue.playbackRate : 1.0;
          const effectiveAudioSec = (cue.audioDurationSec ?? cue.duration) / rate;
          let clipIdx = origClipBounds.findIndex(
            (b) => cue.startTime + 0.05 >= b.start && cue.startTime + 0.05 < b.end
          );
          if (clipIdx === -1 && origClipBounds.length === sortedVoiceCues.length) {
            clipIdx = idx;
          }
          if (clipIdx < 0 || clipIdx >= origClipBounds.length) return false;
          const localStart = Math.max(0, cue.startTime - origClipBounds[clipIdx].start);
          const tailBuffer = clipIdx === origClipBounds.length - 1 ? 0.25 : 0.08;
          return localStart + effectiveAudioSec + tailBuffer > origClipBounds[clipIdx].duration;
        });

        if (hasExceededClipDuration) {
          adjustedVoiceoverCues = sortedVoiceCues;
        }
      }

      setProjects((prev) => {
        const cur = prev[pid];
        const nextPreset: BgmPreset =
          bgmData && validBgm.includes(bgmData.recommendedPreset)
            ? bgmData.recommendedPreset
            : cur.audio.bgmPreset;

        const nextProjectBase: PlatformProjectState = {
          ...cur,
          audio: {
            ...cur.audio,
            bgmPreset: nextPreset,
            bpm: Number(bgmData?.recommendedBpm) || cur.audio.bpm,
            volume: Number(bgmData?.recommendedVolume) || cur.audio.volume,
            voiceoverEnabled: adjustedVoiceoverCues.length > 0,
            bgmAutoDucking: true,
          },
          sfxEvents: Array.isArray(sfxData?.events)
            ? placeSuggestedSfxEvents(sfxData.events as SfxEvent[], {
                totalDuration: cursor,
                clips: timelineNodes.map((node) => ({
                  startTime: node.startTime,
                  endTime: node.endTime,
                })),
                subtitles: cur.subtitles,
              })
            : cur.sfxEvents,
        };

        return {
          ...prev,
          [pid]:
            adjustedVoiceoverCues.length > 0
              ? alignProjectTimelineToVoiceover(nextProjectBase, adjustedVoiceoverCues, {
                  emotionTag: options.emotionTag || brief.trim() || cur.copy.title || undefined,
                })
              : nextProjectBase,
        };
      });
    }
  };

  const applyPlanState = (
    plan: AutoEditApiResponse,
    planAssets: MediaAsset[],
    emotionHint?: string,
    pacingOptions?: { preserveSpokenDurations?: boolean; muteSourceVideoAudio?: boolean }
  ): {
    nextProjects: Record<PlatformId, PlatformProjectState>;
    platformsToSound: PlatformId[];
  } => {
    const resolvedEmotionTag =
      emotionHint?.trim() || plan.intentAnalysis?.coreEmotion?.trim() || brief.trim() || undefined;
    const prefs = loadStudioPreferences();
    const nextProjects = applyAiPlanToProjects(plan, planAssets, projects, {
      autoBgm: autoBgmOnEdit,
      autoVoice: autoVoiceOnEdit,
      emotionTag: resolvedEmotionTag,
      rhythmPreset: narrativeRhythm,
      defaultMotionSmoothing: prefs.motionSmoothing,
      preserveSpokenDurations: pacingOptions?.preserveSpokenDurations,
      muteSourceVideoAudio: pacingOptions?.muteSourceVideoAudio,
    });
    setProjects(nextProjects);
    if (autoBgmOnEdit && Number.isFinite(plan.recommendedBpm)) {
      setBpm(Math.max(70, Math.min(160, Math.round(plan.recommendedBpm))));
    }
    const activePlan =
      plan.platforms.find((p) => p.platform === activePlatform) ?? plan.platforms[0];
    const pacingScoreReport = activePlan
      ? scoreNarrativePacing({
          clips: activePlan.clips || [],
          emotionTag: resolvedEmotionTag,
          emotionArc: plan.intentAnalysis?.emotionArc,
          fallbackText: [plan.projectTitle, plan.recommendedColorSummary].filter(Boolean).join(' '),
          style: plan.recommendedStyle,
          bpm: plan.recommendedBpm,
          platform: activePlan.platform,
          rhythmPreset: narrativeRhythm,
        })
      : undefined;
    const pacingSummary = pacingScoreReport
      ? `${pacingScoreReport.cadenceLabelZh}（节奏分 ${pacingScoreReport.overallScore} · ${pacingScoreReport.targetCutFrequencyPerMin} 切/分）`
      : undefined;

    if (plan.aiMatchSummary && typeof plan.aiMatchSummary === 'string') {
      const genderTag =
        autoVoiceOnEdit && plan.voiceGenderAnalysis?.toneProfile && plan.recommendedVoice
          ? `（配音自动匹配：${plan.voiceGenderAnalysis.toneProfile} · ${plan.recommendedVoice}）`
          : '';
      const trimmedSummary = plan.aiMatchSummary.trim();
      setAiMatchSummary(
        genderTag && !trimmedSummary.includes(plan.recommendedVoice ?? '')
          ? `${trimmedSummary}${genderTag}`
          : trimmedSummary
      );
    } else {
      const parts: string[] = [];
      if (pacingSummary) parts.push(pacingSummary);
      if (plan.recommendedStyle) parts.push(`风格 ${plan.recommendedStyle}`);
      if (autoBgmOnEdit && plan.recommendedBgmPreset) parts.push(`配乐 ${plan.recommendedBgmPreset}`);
      if (autoVoiceOnEdit && plan.recommendedVoice) {
        const toneSuffix = plan.voiceGenderAnalysis?.toneProfile
          ? `（${plan.voiceGenderAnalysis.toneProfile}）`
          : '';
        parts.push(`音色 ${plan.recommendedVoice}${toneSuffix}`);
      }
      if (plan.recommendedColorSummary) parts.push(plan.recommendedColorSummary);
      setAiMatchSummary(parts.length > 0 ? `AI 已自动匹配：${parts.join(' · ')}` : null);
    }
    setCurrentTime(0);
    setSelectedClipId(nextProjects[activePlatform].clips[0]?.id ?? null);
    setSelectedSubtitleId(null);

    const requestedEditions = targetPlatforms.filter(
      (id): id is PlatformId => id === 'douyin' || id === 'tiktok'
    );
    const platformsToSound: PlatformId[] =
      requestedEditions.length > 0
        ? [
            ...requestedEditions.filter((id) => id === activePlatform),
            ...requestedEditions.filter((id) => id !== activePlatform),
          ]
        : [activePlatform];

    return { nextProjects, platformsToSound };
  };

  const handleRunAiAutoEdit = async () => {
    const generationAssets = resolveGenerationAssets(assets, selectedAssetIdsForGen);
    const effectiveBrief =
      brief.trim() ||
      (generationAssets.length > 0
        ? `基于以下已选素材创作一段节奏紧凑、适合短视频发布的成片：${generationAssets
            .map((a) => a.aiTags?.sceneSummary || a.name.replace(/\.[^.]+$/, ''))
            .join('、')}`
        : '');
    if (!effectiveBrief || targetPlatforms.length === 0) return;
    setIsPlaying(false);
    setIsGenerating(true);
    setAiError(null);

    try {
      const sampleFramesBase64 = generationAssets
        .slice(0, 8)
        .map((a, index) => {
          const base64 = captureClipSnapshotBase64(mediaCacheRef.current.get(a.id), 'natural');
          return base64 ? { index, name: a.name, base64 } : null;
        })
        .filter((item): item is { index: number; name: string; base64: string } => Boolean(item));

      const res = await apiFetch('/api/auto-edit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brief: effectiveBrief,
          style: editingStyle,
          narrativeRhythm,
          targetPlatforms: targetPlatforms.filter((id) => id === 'douyin' || id === 'tiktok'),
          bpm,
          durationTarget: targetDuration,
          mediaSummary: generationAssets.map((a, index) => ({
            index,
            name: a.name,
            type: a.type,
            duration: a.duration,
            summary: a.aiTags?.sceneSummary,
          })),
          sampleFramesBase64,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || 'AI 自动剪辑生成失败，请稍后重试。');
      }

      const plan = data as AutoEditApiResponse;
      const pictureRoute = plan.pictureRoute;
      let planAssets = generationAssets;
      let planForApply = plan;
      if (pictureRoute === 'still-frames' || (pictureRoute === 'video-model' && generationAssets.length === 0)) {
        const materialized = await materializeSceneAssets(
          plan.platforms ?? [],
          pictureRoute === 'still-frames' ? 'static' : 'ken-burns-in',
          pictureRoute === 'video-model' ? '按主题出动态镜头' : undefined
        );
        planForApply = { ...plan, platforms: materialized.platforms, pictureRoute };
        planAssets = materialized.assets;
        if (materialized.assets.length > 0) {
          setAssets((prev) => [...materialized.assets, ...prev]);
        }
      } else if (pictureRoute === 'video-model') {
        planForApply = {
          ...plan,
          pictureRoute,
          platforms: (plan.platforms ?? []).map((platform) => ({
            ...platform,
            clips: (platform.clips ?? []).map((clip) => ({
              ...clip,
              motion: !clip.motion || clip.motion === 'static' ? 'ken-burns-in' : clip.motion,
            })),
          })),
        };
      }
      const { nextProjects, platformsToSound } = applyPlanState(
        planForApply,
        planAssets,
        effectiveBrief,
        { preserveSpokenDurations: true }
      );
      if (autoSoundOnEdit) {
        const hasDirectorBgm = Boolean(
          plan.recommendedBgmPreset &&
            VALID_BGM_PRESETS.includes(plan.recommendedBgmPreset as Exclude<BgmPreset, 'none'>)
        );
        await synthesizeAudioForEditions(nextProjects, platformsToSound, {
          planHasDirectorBgm: hasDirectorBgm,
        });
      }
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : '请求失败，请检查网络连接后重试。'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunScriptToVideo = async (
    scriptText: string,
    options?: {
      autoRewrite?: boolean;
      visualSourceMode?: ScriptVisualSourceMode;
    }
  ) => {
    const trimmed = scriptText.trim();
    if (!trimmed || targetPlatforms.length === 0) return;
    setIsPlaying(false);
    setIsGenerating(true);
    setAiError(null);

    try {
      const orderedLibrary = orderLibraryAssetsForScriptMatching(assets, 30, {
        selectedAssetIds: selectedAssetIdsForGen,
        scriptText: trimmed,
      }).filter((asset) => asset.type !== 'video');
      const candidateForFrames = orderedLibrary.slice(0, 20);
      const capturedFrames = await Promise.all(
        candidateForFrames.map(async (asset, index) => {
          const cachedBase64 = captureClipSnapshotBase64(mediaCacheRef.current.get(asset.id), 'natural');
          if (cachedBase64) return { index, base64: cachedBase64 };
          const fallbackBase64 = await captureAssetImageFallbackBase64(asset);
          return fallbackBase64 ? { index, base64: fallbackBase64 } : null;
        })
      );
      const sampleFramesBase64 = capturedFrames.filter(
        (item): item is { index: number; base64: string } => Boolean(item)
      );

      const res = await apiFetch('/api/script-to-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scriptText: trimmed,
          style: editingStyle,
          targetPlatforms: targetPlatforms.filter((id) => id === 'douyin' || id === 'tiktok'),
          bpm,
          autoRewrite: options?.autoRewrite !== false,
          visualSourceMode: options?.visualSourceMode ?? 'auto',
          mediaLibrary: orderedLibrary.map((a, index) => ({
            index,
            name: a.name,
            type: a.type,
            duration: a.duration,
            source: a.source,
            subjects: a.aiTags?.subjects ?? [],
            visuals: a.aiTags?.visuals ?? [],
            summary: a.aiTags?.sceneSummary,
          })),
          sampleFramesBase64,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || '文字自动配音配图失败，请稍后重试。');
      }

      const rawPlan = data as AutoEditApiResponse;
      const pictureRoute = rawPlan.pictureRoute;
      const boundLibrary =
        pictureRoute === 'user-images'
          ? orderedLibrary.filter((asset) => isUserUploadedPicture(asset))
          : pictureRoute === 'sample-images'
            ? orderedLibrary.filter((asset) => asset.type !== 'video' && asset.source !== 'upload')
            : [];
      let assetsForPlan: MediaAsset[] = [...boundLibrary];
      let generatedAssets: MediaAsset[] = [];
      let resolvedPlatforms = rawPlan.platforms ?? [];
      if (pictureRoute === 'still-frames' || pictureRoute === 'video-model') {
        const materialized = await materializeSceneAssets(
          resolvedPlatforms,
          pictureRoute === 'still-frames' ? 'static' : 'ken-burns-in',
          pictureRoute === 'video-model' ? '按脚本出动态镜头' : undefined
        );
        resolvedPlatforms = materialized.platforms;
        generatedAssets = materialized.assets;
        assetsForPlan = materialized.assets;
      } else {
        resolvedPlatforms = resolvedPlatforms.map((platformPlan) => {
          const clips = platformPlan.clips ?? [];
          return {
            ...platformPlan,
            clips: clips.map((clip) => {
              const libraryIndex =
                boundLibrary.length > 0
                  ? Math.max(0, Math.min(boundLibrary.length - 1, Math.floor(Number(clip.assetIndex) || 0)))
                  : 0;
              const libraryName = boundLibrary[libraryIndex]?.name.replace(/\.[^.]+$/, '');
              return {
                ...clip,
                visualSource: 'library' as const,
                assetIndex: libraryIndex,
                matchReason: libraryName ? `从素材库选用「${libraryName}」` : clip.matchReason,
              };
            }),
          };
        });
      }

      if (generatedAssets.length > 0) {
        setAssets((prev) => [...generatedAssets, ...prev]);
      }

      const resolvedPlan: AutoEditApiResponse = {
        ...rawPlan,
        platforms: resolvedPlatforms,
      };
      setScriptIntentAnalysis?.(resolvedPlan.intentAnalysis ?? null);

      const { nextProjects, platformsToSound } = applyPlanState(
        resolvedPlan,
        assetsForPlan,
        resolvedPlan.intentAnalysis?.coreEmotion || trimmed,
        { preserveSpokenDurations: true }
      );
      const hasDirectorBgm = Boolean(
        resolvedPlan.recommendedBgmPreset &&
          VALID_BGM_PRESETS.includes(resolvedPlan.recommendedBgmPreset as Exclude<BgmPreset, 'none'>)
      );
      await synthesizeAudioForEditions(nextProjects, platformsToSound, {
        forceVoiceover: true,
        planHasDirectorBgm: hasDirectorBgm,
        emotionTag: resolvedPlan.intentAnalysis?.coreEmotion,
      });
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : '文字自动配音配图失败，请检查网络连接后重试。'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunVideoToVideo = async (params: {
    mode: VideoToVideoMode;
    sourceAssetIds: string[];
    includeLibraryBroll: boolean;
    referenceVideoId?: string | null;
    remixPrompt: string;
    remixGoal: VideoRemixGoal;
    targetDurationSec: number;
    keepOriginalOrder: boolean;
    generateNewVoiceover: boolean;
  }) => {
    const selectedIdSet = new Set(params.sourceAssetIds);
    const selectedVideos = assets.filter(
      (a) => a.type === 'video' && selectedIdSet.has(a.id)
    );
    const referenceAsset =
      params.mode === 'reference-clone' && params.referenceVideoId
        ? assets.find((a) => a.id === params.referenceVideoId && a.type === 'video') ?? null
        : null;

    // In reference-clone mode, ensure we have at least one creator video or photo to reconstruct with
    const brollPhotos = params.includeLibraryBroll
      ? orderLibraryAssetsForScriptMatching(
          assets.filter((a) => a.type === 'image'),
          4
        )
      : [];

    const combinedRawAssets: MediaAsset[] = [...selectedVideos, ...brollPhotos];
    if (combinedRawAssets.length === 0) {
      setAiError('请先上传或勾选至少一条你的视频（或开启素材库空镜）再开始视频二创。');
      return;
    }
    if (params.mode === 'reference-clone' && !referenceAsset) {
      setAiError('请先选择或上传一条「参考爆款视频」作为节奏模板。');
      return;
    }
    if (targetPlatforms.length === 0) return;

    setIsPlaying(false);
    setIsGenerating(true);
    setAiError(null);

    try {
      // Distribute keyframe budget across selected source videos (up to 18 frames total with motion/sharpness metrics)
      const videoCount = selectedVideos.length;
      const samplesPerVideo =
        videoCount <= 1 ? 10 : videoCount === 2 ? 6 : videoCount === 3 ? 5 : 4;

      const effectiveAssets: MediaAsset[] = [];
      const keyframesBase64: Array<{
        assetIndex: number;
        timeSec: number;
        base64: string;
        metrics?: { brightness: number; sharpness: number; motion: number };
      }> = [];

      for (let i = 0; i < combinedRawAssets.length; i += 1) {
        const asset = combinedRawAssets[i];
        if (asset.type === 'video') {
          const extracted = await extractVideoKeyframes(asset.url, asset.duration, samplesPerVideo);
          const effectiveAsset: MediaAsset =
            extracted.durationSec > 0 && Math.abs(extracted.durationSec - asset.duration) > 0.3
              ? { ...asset, duration: extracted.durationSec }
              : asset;
          effectiveAssets.push(effectiveAsset);
          extracted.keyframes.forEach((kf) => {
            keyframesBase64.push({
              assetIndex: i,
              timeSec: kf.timeSec,
              base64: kf.base64,
              metrics: kf.metrics,
            });
          });
        } else {
          effectiveAssets.push(asset);
          const snap = captureClipSnapshotBase64(mediaCacheRef.current.get(asset.id), 'natural');
          if (snap) {
            keyframesBase64.push({
              assetIndex: i,
              timeSec: 0,
              base64: snap,
            });
          }
        }
      }

      let referencePayload:
        | {
            name: string;
            durationSec: number;
            keyframesBase64: Array<{
              timeSec: number;
              base64: string;
              metrics?: { brightness: number; sharpness: number; motion: number };
            }>;
          }
        | null = null;

      if (referenceAsset) {
        const refExtracted = await extractVideoKeyframes(
          referenceAsset.url,
          referenceAsset.duration,
          8
        );
        referencePayload = {
          name: referenceAsset.name,
          durationSec: refExtracted.durationSec || referenceAsset.duration,
          keyframesBase64: refExtracted.keyframes,
        };
      }

      const speechCues = await collectRemixSpeechCues(effectiveAssets, activePlatform);

      const totalVideoDur = effectiveAssets
        .filter((a) => a.type === 'video')
        .reduce((sum, a) => sum + a.duration, 0);
      const requestedDuration = Math.max(
        4,
        Math.min(
          180,
          Number(params.targetDurationSec) ||
            Math.round(referencePayload?.durationSec || totalVideoDur || 20)
        )
      );

      const res = await apiFetch('/api/video-to-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: params.mode,
          sourceAssets: effectiveAssets.map((a, index) => ({
            index,
            name: a.name,
            type: a.type,
            durationSec: a.duration,
            width: a.width,
            height: a.height,
            summary: a.aiTags?.sceneSummary,
          })),
          keyframesBase64,
          speechCues,
          referenceVideo: referencePayload,
          remixPrompt: params.remixPrompt.trim(),
          remixGoal: params.remixGoal,
          targetDurationSec: requestedDuration,
          keepOriginalOrder: params.keepOriginalOrder,
          generateNewVoiceover: params.generateNewVoiceover,
          style: editingStyle,
          targetPlatforms: targetPlatforms.filter((id) => id === 'douyin' || id === 'tiktok'),
          bpm,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || '视频智能二创生成失败，请稍后重试。');
      }

      const plan = data as AutoEditApiResponse;
      setVideoRemixAnalysis?.(plan.videoRemixAnalysis ?? null);

      const { nextProjects, platformsToSound } = applyPlanState(
        plan,
        effectiveAssets,
        params.remixPrompt.trim() || plan.videoRemixAnalysis?.visualStyleApplied,
        {
          preserveSpokenDurations: true,
          muteSourceVideoAudio: params.generateNewVoiceover,
        }
      );
      if (params.generateNewVoiceover || autoSoundOnEdit) {
        const hasDirectorBgm = Boolean(
          plan.recommendedBgmPreset &&
            VALID_BGM_PRESETS.includes(plan.recommendedBgmPreset as Exclude<BgmPreset, 'none'>)
        );
        await synthesizeAudioForEditions(nextProjects, platformsToSound, {
          forceVoiceover: params.generateNewVoiceover,
          planHasDirectorBgm: hasDirectorBgm,
        });
      }
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : '视频智能二创生成失败，请检查网络连接后重试。'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRunLocalBeatSync = () => {
    setIsPlaying(false);
    const generationAssets = resolveGenerationAssets(assets, selectedAssetIdsForGen);
    const localEmotionHint = brief.trim() || currentProject.copy.title || undefined;
    const result = buildLocalBeatSyncTimeline(
      activePlatform,
      generationAssets,
      bpm,
      currentProject.subtitles,
      'zh-CN',
      localEmotionHint,
      { rhythmPreset: narrativeRhythm }
    );
    updateCurrentProject((prev) => {
      const oldTotal = prev.clips.reduce((sum, clip) => sum + clip.duration, 0);
      const newTotal = result.clips.reduce((sum, clip) => sum + clip.duration, 0);
      const factor = oldTotal > 0 ? newTotal / oldTotal : 1;
      return {
        ...prev,
        clips: result.clips,
        subtitles: result.subtitles,
        audio: { ...prev.audio, bpm },
        voiceoverCues: prev.voiceoverCues
          ? followSubtitleTimes(prev.voiceoverCues, result.subtitles, factor)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents ? scalePoints(prev.sfxEvents, factor) : prev.sfxEvents,
      };
    });
    setCurrentTime(0);
    setSelectedClipId(result.clips[0]?.id ?? null);
    setSelectedSubtitleId(null);
  };

  const handleRunSmartRemix = async () => {
    setIsPlaying(false);
    setIsGenerating(true);
    setAiError(null);
    try {
      const generationAssets = resolveGenerationAssets(assets, selectedAssetIdsForGen);
      const localEmotionHint = brief.trim() || currentProject.copy.title || undefined;
      const result = await runSmartRemixForAssets({
        platform: activePlatform,
        assets: generationAssets,
        bpm,
        existingSubtitles: currentProject.subtitles,
        contentLang: 'zh-CN',
        emotionTag: localEmotionHint,
        rhythmPreset: narrativeRhythm,
      });

      updateCurrentProject((prev) => {
        const oldTotal = prev.clips.reduce((sum, clip) => sum + clip.duration, 0);
        const newTotal = result.clips.reduce((sum, clip) => sum + clip.duration, 0);
        const factor = oldTotal > 0 ? newTotal / oldTotal : 1;
        return {
          ...prev,
          clips: result.clips,
          subtitles: result.subtitles,
          audio: { ...prev.audio, bpm: result.bpm },
          voiceoverCues: prev.voiceoverCues
            ? followSubtitleTimes(prev.voiceoverCues, result.subtitles, factor)
            : prev.voiceoverCues,
          sfxEvents: result.sfxEvents,
        };
      });
      setAiMatchSummary(result.summaryText);
      setCurrentTime(0);
      setSelectedClipId(result.clips[0]?.id ?? null);
      setSelectedSubtitleId(null);
    } catch (err: unknown) {
      setAiError(
        err instanceof Error ? err.message : '智能混剪执行失败，请检查素材后重试。'
      );
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSplitAtPlayhead = (overrideTimeSec?: number) => {
    const targetTime =
      typeof overrideTimeSec === 'number' && Number.isFinite(overrideTimeSec)
        ? overrideTimeSec
        : currentTime;
    const info = findClipAtTime(currentProject.clips, targetTime);
    if (!info) return;
    const { index, clip, localTime } = info;
    const stamp = Date.now();
    const split = splitClipAtLocalTime(clip, localTime, `${clip.id}-split-${stamp}`);
    if (!split) return;

    const splitAt = clipStart(currentProject.clips, index) + split.first.duration;

    updateCurrentProject((prev) => {
      const nextClips = [...prev.clips];
      nextClips.splice(index, 1, split.first, split.second);
      const exactSplitAt = clipStart(prev.clips, index) + split.first.duration;
      const subtitles = splitRangesAt(prev.subtitles, exactSplitAt, (id) => `${id}-split-${stamp}`);
      return {
        ...prev,
        clips: nextClips,
        subtitles,
        voiceoverCues: prev.voiceoverCues
          ? matchCuesToChangedRanges(prev.voiceoverCues, prev.subtitles, subtitles)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents
          ? assignPointsToSplitClip(prev.sfxEvents, exactSplitAt, clip.id, split.second.id)
          : prev.sfxEvents,
      };
    });
    setCurrentTime(Number(splitAt.toFixed(2)));
    setSelectedClipId(split.second.id);
    setSelectedSubtitleId(null);
  };

  const handleTrimClipToPlayhead = (side: 'left' | 'right') => {
    const info = findClipAtTime(currentProject.clips, currentTime);
    if (!info) return;
    const { index, clip, localTime, clipStart: startSec } = info;
    const minDur = 0.6;
    if (side === 'left') {
      if (localTime < 0.2 || clip.duration - localTime < minDur) return;
      const cutDur = Number(localTime.toFixed(2));
      const nextDuration = Number((clip.duration - cutDur).toFixed(2));
      const asset = assetsMap.get(clip.assetId);
      const nextTrimStart =
        asset?.type === 'video' ? Number((clip.trimStart + cutDur * (clip.speed || 1)).toFixed(2)) : clip.trimStart;
      updateCurrentProject((prev) => {
        const nextClips = prev.clips.map((c, i) =>
          i === index ? { ...c, duration: nextDuration, trimStart: nextTrimStart } : c
        );
        return retimedForDurations(prev, nextClips);
      });
      setCurrentTime(startSec);
      setSelectedClipId(clip.id);
    } else {
      if (localTime < minDur || clip.duration - localTime < 0.2) return;
      const nextDuration = Number(localTime.toFixed(2));
      updateCurrentProject((prev) => {
        const nextClips = prev.clips.map((c, i) =>
          i === index ? { ...c, duration: nextDuration } : c
        );
        return retimedForDurations(prev, nextClips);
      });
      setSelectedClipId(clip.id);
    }
  };

  const handleFreezeFrameAtPlayhead = () => {
    const info = findClipAtTime(currentProject.clips, currentTime);
    if (!info) return;
    const { index, clip, localTime } = info;
    const freezeDur = 2.0;
    const stamp = Date.now();
    const asset = assetsMap.get(clip.assetId);
    const freezeTrim =
      asset?.type === 'video' ? Number((clip.trimStart + localTime * (clip.speed || 1)).toFixed(2)) : clip.trimStart;
    const frozenClip: TimelineClip = {
      ...clip,
      id: `${clip.id}-freeze-${stamp}`,
      label: clip.label.includes('定格') ? clip.label : `${clip.label} (定格)`,
      trimStart: freezeTrim,
      duration: freezeDur,
      transition: 'cut',
      motion: 'static',
      frozen: true,
    };

    updateCurrentProject((prev) => {
      const split = splitClipAtLocalTime(clip, localTime, `${clip.id}-postfreeze-${stamp}`);
      const insertAtTime = split
        ? clipStart(prev.clips, index) + split.first.duration
        : clipStart(prev.clips, index) + clip.duration;
      const nextClips = [...prev.clips];
      if (split) {
        nextClips.splice(index, 1, split.first, frozenClip, split.second);
      } else {
        nextClips.splice(index + 1, 0, frozenClip);
      }
      return {
        ...prev,
        clips: nextClips,
        subtitles: insertTimeSpan(prev.subtitles, insertAtTime, freezeDur),
        voiceoverCues: prev.voiceoverCues
          ? insertTimeSpan(prev.voiceoverCues, insertAtTime, freezeDur)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents
          ? insertPointSpan(prev.sfxEvents, insertAtTime, freezeDur)
          : prev.sfxEvents,
      };
    });
    setSelectedClipId(frozenClip.id);
    setSelectedSubtitleId(null);
  };

  const handleQuickAddSfxAtPlayhead = (type: SfxType) => {
    const meta = SFX_CATALOG.find((item) => item.type === type);
    const newEvent: SfxEvent = {
      id: `sfx-quick-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      name: meta?.label ?? type,
      time: Number(Math.max(0, currentTime).toFixed(2)),
      duration: meta?.duration ?? 0.3,
      volume: 0.82,
      category: meta?.defaultCategory ?? 'action',
      reason: `快捷插入于 ${currentTime.toFixed(1)}s`,
    };
    handleAddSfxEvent(newEvent);
    handlePreviewSfx(type, 0.82);
  };

  const handleDeleteSelected = () => {
    if (selectedVoiceoverCueId) {
      handleRemoveVoiceoverCue(selectedVoiceoverCueId);
      setSelectedVoiceoverCueId?.(null);
      return;
    }
    if (selectedSubtitleId) {
      handleDeleteSubtitle(selectedSubtitleId);
      return;
    }
    if (selectedClip && currentProject.clips.length > 1) {
      handleDeleteClip(selectedClip.id);
    }
  };

  const handleReverseClipOrder = () => {
    if (currentProject.clips.length < 2) return;
    updateCurrentProject((prev) => ({
      ...prev,
      clips: [...prev.clips].reverse(),
    }));
  };

  const handleSnapToBeat = () => {
    updateCurrentProject((prev) => {
      const clips = snapClipsToBeat(prev.clips, prev.audio.bpm, assetsMap);
      return retimedForDurations(prev, clips);
    });
  };

  const handleUpdateClip = (clipId: string, patch: Partial<TimelineClip>) => {
    if (patch.motionSmoothing !== undefined) {
      saveStudioPreferences({ motionSmoothing: Boolean(patch.motionSmoothing) });
    }
    updateCurrentProject((prev) => {
      const clips = prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c));
      if (!Number.isFinite(patch.duration)) return { ...prev, clips };
      return retimedForDurations(prev, clips);
    });
  };

  const handleReplaceClipAsset = (
    clipId: string,
    assetId: string,
    options?: {
      visualSource?: 'library' | 'ai-scene';
      matchReason?: string;
      emotion?: string;
      assetOverride?: MediaAsset;
    }
  ) => {
    const clipIndex = currentProject.clips.findIndex((c) => c.id === clipId);
    const jumpTime = clipIndex >= 0 ? clipStart(currentProject.clips, clipIndex) : null;
    const picked = options?.assetOverride ?? assets.find((a) => a.id === assetId);
    const autoTrimSilence = loadStudioPreferences().autoTrimSilenceOnImport;

    updateCurrentProject((prev) => {
      const nextClips = prev.clips.map((c) => {
        if (c.id !== clipId) return c;
        const trimmed =
          picked && picked.type === 'video'
            ? resolveReplacementVideoSilenceTrim(picked, c.duration, autoTrimSilence)
            : { trimStart: 0, duration: c.duration, trimmedSilenceSec: 0 };
        return {
          ...c,
          assetId,
          trimStart: trimmed.trimStart,
          duration: trimmed.duration,
          frameExpand: c.frameExpand ? { ...c.frameExpand, aiAnalyzed: false } : undefined,
        };
      });
      return retimedForDurations(prev, nextClips);
    });
    setSelectedClipId(clipId);
    setSelectedSubtitleId(null);
    if (jumpTime !== null) {
      setIsPlaying(false);
      setCurrentTime(Number((jumpTime + 0.05).toFixed(2)));
    }
    if (clipIndex >= 0 && setScriptIntentAnalysis) {
      setScriptIntentAnalysis((prev) => {
        if (!prev?.shotMatches || !prev.shotMatches[clipIndex]) return prev;
        const nextShots = prev.shotMatches.map((shot, idx) =>
          idx === clipIndex
            ? {
                ...shot,
                emotion: options?.emotion ?? shot.emotion,
                visualSource: options?.visualSource ?? 'library',
                matchReason:
                  options?.matchReason ??
                  (picked
                    ? `已手动替换为「${picked.name.replace(/\.[^.]+$/, '')}」`
                    : '已手动替换配图'),
              }
            : shot
        );
        return {
          ...prev,
          shotMatches: nextShots,
          matchedLibraryCount: nextShots.filter((s) => s.visualSource !== 'ai-scene').length,
          generatedSceneCount: nextShots.filter((s) => s.visualSource === 'ai-scene').length,
        };
      });
    }
  };

  const handleReplaceClipWithFile = async (clipId: string, file: File) => {
    const isVideo = file.type.startsWith('video/');
    const url = URL.createObjectURL(file);
    const assetId = `replace-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const sizeMb = Math.max(0.1, file.size / (1024 * 1024)).toFixed(1);

    void saveUploadedMediaBlob(assetId, file).catch((err) =>
      console.warn('[library] failed to save replacement media blob:', err)
    );

    const createdAsset = await new Promise<MediaAsset | null>((resolve) => {
      if (isVideo) {
        const probe = document.createElement('video');
        probe.preload = 'auto';
        probe.muted = true;
        probe.onloadeddata = () => {
          resolve({
            id: assetId,
            name: file.name,
            type: 'video',
            url,
            duration: Math.max(1.5, probe.duration || 5),
            width: probe.videoWidth || 1080,
            height: probe.videoHeight || 1920,
            source: 'upload',
            fileSizeLabel: `${sizeMb}MB`,
          });
        };
        probe.onerror = () => resolve(null);
        probe.src = url;
      } else {
        const img = new Image();
        img.onload = () => {
          resolve({
            id: assetId,
            name: file.name,
            type: 'image',
            url,
            duration: 5,
            width: img.naturalWidth || 1080,
            height: img.naturalHeight || 1920,
            source: 'upload',
            fileSizeLabel: `${sizeMb}MB`,
          });
        };
        img.onerror = () => resolve(null);
        img.src = url;
      }
    });

    if (!createdAsset) return;
    let finalAsset = createdAsset;
    if (createdAsset.type === 'video' && loadStudioPreferences().autoTrimSilenceOnImport) {
      const audioSilenceTrim = await analyzeVideoAudioSilence(file, createdAsset.duration);
      if (audioSilenceTrim) {
        finalAsset = { ...createdAsset, audioSilenceTrim };
      }
    }
    setAssets((prev) => [finalAsset, ...prev]);
    handleReplaceClipAsset(clipId, finalAsset.id, {
      visualSource: 'library',
      matchReason: `已手动上传替换为「${file.name.replace(/\.[^.]+$/, '')}」`,
      assetOverride: finalAsset,
    });
  };

  const handleRegenerateClipEmotionScene = async (
    clipId: string,
    params: {
      emotion: string;
      emotionKey: EmotionVisualKey;
      sceneHeadline: string;
      sceneMotif: EmotionSceneMotif;
      scenePrompt?: string;
      showTitleOverlay?: boolean;
    }
  ) => {
    const targetClip = currentProject.clips.find((c) => c.id === clipId);
    const query = [params.scenePrompt, params.sceneHeadline, targetClip?.label, params.emotion]
      .filter((part): part is string => typeof part === 'string' && Boolean(part.trim()))
      .join(' ')
      .toLowerCase();
    const tokens = query.split(/[^\p{L}\p{N}]+/u).filter((token) => token.length >= 2);
    const pool = assets.filter((asset) => asset.id !== targetClip?.assetId);
    if (pool.length === 0) {
      throw new Error('素材库里没有另一张可换的画面。');
    }
    const scored = pool
      .map((asset) => {
        const haystack = [
          asset.name,
          ...(asset.aiTags?.subjects ?? []),
          ...(asset.aiTags?.visuals ?? []),
          asset.aiTags?.sceneSummary ?? '',
        ]
          .join(' ')
          .toLowerCase();
        const score = tokens.reduce((sum, token) => (haystack.includes(token) ? sum + token.length : sum), 0);
        return { asset, score };
      })
      .sort((left, right) => right.score - left.score);
    const picked = scored[0]?.asset;
    if (!picked) {
      throw new Error('素材库里没有另一张可换的画面。');
    }
    const pickedName = picked.name.replace(/\.[^.]+$/, '');
    handleReplaceClipAsset(clipId, picked.id, {
      visualSource: 'library',
      emotion: params.emotion,
      matchReason: `从素材库选用「${pickedName}」`,
    });
  };

  const handleApplyTransitionSequence = (
    updates: Array<{ clipId: string; transition: TransitionType }>
  ) => {
    const map = new Map(updates.map((u) => [u.clipId, u.transition]));
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        const nextTr = map.get(c.id);
        return nextTr ? { ...c, transition: nextTr } : c;
      }),
    }));
  };

  const handleMoveClip = (clipId: string, direction: -1 | 1) => {
    updateCurrentProject((prev) => {
      const idx = prev.clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const targetIdx = idx + direction;
      if (targetIdx < 0 || targetIdx >= prev.clips.length) return prev;
      const from = { start: clipStart(prev.clips, idx), duration: prev.clips[idx].duration };
      const next = [...prev.clips];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      const toStart = clipStart(next, next.findIndex((clip) => clip.id === clipId));
      return {
        ...prev,
        clips: next,
        subtitles: moveTimeSpan(prev.subtitles, from, toStart),
        voiceoverCues: prev.voiceoverCues
          ? moveTimeSpan(prev.voiceoverCues, from, toStart)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents ? movePointSpan(prev.sfxEvents, from, toStart) : prev.sfxEvents,
      };
    });
  };

  const handleReorderClip = (clipId: string, insertBeforeIndex: number) => {
    updateCurrentProject((prev) => {
      const reordered = reorderTimelineClips(prev.clips, clipId, insertBeforeIndex);
      if (!reordered) return prev;
      const from = {
        start: clipStart(prev.clips, reordered.fromIdx),
        duration: prev.clips[reordered.fromIdx].duration,
      };
      const toStart = clipStart(reordered.clips, reordered.targetIdx);
      return {
        ...prev,
        clips: reordered.clips,
        subtitles: moveTimeSpan(prev.subtitles, from, toStart),
        voiceoverCues: prev.voiceoverCues
          ? moveTimeSpan(prev.voiceoverCues, from, toStart)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents ? movePointSpan(prev.sfxEvents, from, toStart) : prev.sfxEvents,
      };
    });
    setSelectedClipId(clipId);
    setSelectedSubtitleId(null);
  };

  const handleDuplicateClip = (clipId: string) => {
    updateCurrentProject((prev) => {
      const idx = prev.clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const orig = prev.clips[idx];
      const stamp = Date.now();
      const copy = duplicateClip(orig, `${orig.id}-copy-${stamp}`);
      const source = { start: clipStart(prev.clips, idx), duration: orig.duration };
      const copyId = (id: string) => `${id}-copy-${stamp}`;
      const next = [...prev.clips];
      next.splice(idx + 1, 0, copy);
      return {
        ...prev,
        clips: next,
        subtitles: duplicateTimeSpan(prev.subtitles, source, copyId),
        voiceoverCues: prev.voiceoverCues
          ? duplicateTimeSpan(prev.voiceoverCues, source, copyId)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents
          ? duplicatePointSpan(prev.sfxEvents, source, copyId).map((event) =>
              event.linkedClipId === orig.id && event.id.endsWith(`-copy-${stamp}`)
                ? { ...event, linkedClipId: copy.id }
                : event,
            )
          : prev.sfxEvents,
      };
    });
  };

  const handleDeleteClip = (clipId: string) => {
    if (currentProject.clips.length <= 1) return;
    updateCurrentProject((prev) => {
      if (prev.clips.length <= 1) return prev;
      const idx = prev.clips.findIndex((c) => c.id === clipId);
      if (idx === -1) return prev;
      const span = { start: clipStart(prev.clips, idx), duration: prev.clips[idx].duration };
      return {
        ...prev,
        clips: prev.clips.filter((c) => c.id !== clipId),
        subtitles: removeTimeSpan(prev.subtitles, span),
        voiceoverCues: prev.voiceoverCues
          ? removeTimeSpan(prev.voiceoverCues, span)
          : prev.voiceoverCues,
        sfxEvents: prev.sfxEvents
          ? removePointSpan(prev.sfxEvents, span).filter((event) => event.linkedClipId !== clipId)
          : prev.sfxEvents,
      };
    });
    setSelectedClipId(null);
  };

  const handleAddSubtitle = (atTimeSec?: number): SubtitleSegment => {
    const style = PLATFORM_META[activePlatform].defaultSubtitleStyle;
    const rawStart = typeof atTimeSec === 'number' && Number.isFinite(atTimeSec) ? atTimeSec : currentTime;
    const clampedStart = Number(
      Math.max(0, Math.min(Math.max(0, totalDuration - 0.6), rawStart)).toFixed(2)
    );
    const newSub: SubtitleSegment = {
      id: `${activePlatform}-sub-${Date.now()}`,
      startTime: clampedStart,
      duration: 2.0,
      text: activePlatform === 'douyin' ? '重点亮点字幕提示' : 'New Key Highlight Caption',
      style,
      position: 'bottom',
    };
    updateCurrentProject((prev) => ({
      ...prev,
      subtitles: [...prev.subtitles, newSub].sort((a, b) => a.startTime - b.startTime),
    }));
    setSelectedSubtitleId(newSub.id);
    setSelectedClipId(null);
    return newSub;
  };

  const handleUpdateSubtitle = (subId: string, patch: Partial<SubtitleSegment>) => {
    updateCurrentProject((prev) => {
      const previous = prev.subtitles.find((s) => s.id === subId);
      const subtitles = prev.subtitles.map((s) => (s.id === subId ? { ...s, ...patch } : s));
      const subtitle = subtitles.find((s) => s.id === subId);
      const retimed = patch.startTime !== undefined || patch.duration !== undefined;
      return {
        ...prev,
        subtitles,
        voiceoverCues:
          subtitle && prev.voiceoverCues && (retimed || patch.text !== undefined)
            ? cuesAfterSubtitleEdit(prev.voiceoverCues, subId, {
                startTime: subtitle.startTime,
                duration: subtitle.duration,
                ...(patch.text !== undefined ? { text: patch.text } : {}),
              })
            : prev.voiceoverCues,
        sfxEvents:
          previous && subtitle && prev.sfxEvents && patch.startTime !== undefined
            ? sfxAfterSubtitleEdit(prev.sfxEvents, prev.subtitles, subId, { startTime: subtitle.startTime })
            : prev.sfxEvents,
      };
    });
  };

  const handleUpdateAllSubtitles = (
    patch: Partial<Pick<SubtitleSegment, 'style' | 'position' | 'posY' | 'posX' | 'fontScale'>>
  ) => {
    updateCurrentProject((prev) => ({
      ...prev,
      subtitles: prev.subtitles.map((s) => ({ ...s, ...patch })),
    }));
  };

  const handleDeleteSubtitle = (subId: string) => {
    updateCurrentProject((prev) => ({
      ...prev,
      subtitles: prev.subtitles.filter((s) => s.id !== subId),
      voiceoverCues: prev.voiceoverCues
        ? cuesAfterSubtitleEdit(prev.voiceoverCues, subId, null)
        : prev.voiceoverCues,
      sfxEvents: prev.sfxEvents
        ? sfxAfterSubtitleEdit(prev.sfxEvents, prev.subtitles, subId, null)
        : prev.sfxEvents,
    }));
    setSelectedSubtitleId(null);
  };

  const handleUpdateAudio = (patch: Partial<AudioConfig>) => {
    const prefPatch: Partial<ReturnType<typeof loadStudioPreferences>> = {};
    if (patch.voiceDenoiseEnabled !== undefined) {
      prefPatch.voiceDenoiseEnabled = Boolean(patch.voiceDenoiseEnabled);
    }
    if (patch.voiceBeatSnap !== undefined) {
      prefPatch.voiceBeatSnap = Boolean(patch.voiceBeatSnap);
    }
    if (patch.bgmAutoDucking !== undefined) {
      prefPatch.bgmAutoDucking = Boolean(patch.bgmAutoDucking);
    }
    if (patch.masterEqEnabled !== undefined) {
      prefPatch.masterEqEnabled = Boolean(patch.masterEqEnabled);
    }
    if (Object.keys(prefPatch).length > 0) {
      saveStudioPreferences(prefPatch);
    }
    updateCurrentProject((prev) => {
      const nextBase: PlatformProjectState = {
        ...prev,
        audio: { ...prev.audio, ...patch },
      };
      const shouldRealignVoice =
        (patch.voiceBreathPacing !== undefined || patch.voiceBeatSnap !== undefined) &&
        Boolean(prev.voiceoverCues && prev.voiceoverCues.length > 0);
      if (shouldRealignVoice && prev.voiceoverCues) {
        return alignProjectTimelineToVoiceover(nextBase, prev.voiceoverCues, {
          breathPacing: nextBase.audio.voiceBreathPacing ?? 'natural',
          beatSnap: nextBase.audio.voiceBeatSnap !== false,
          emotionTag: brief.trim() || prev.copy.title || undefined,
          recomputeSpacing: true,
        });
      }
      return nextBase;
    });
  };

  const handleUploadAudio = (file: File) => {
    const url = URL.createObjectURL(file);
    handleUpdateAudio({ customAudioUrl: url, customAudioName: file.name });
  };

  const selectedClipIndex = currentProject.clips.findIndex((c) => c.id === selectedClipId);
  const resolvedClipIndex = selectedClipIndex >= 0 ? selectedClipIndex : 0;
  const selectedClip = currentProject.clips[resolvedClipIndex] ?? null;
  const selectedClipStartTime = currentProject.clips
    .slice(0, resolvedClipIndex)
    .reduce((sum, c) => sum + c.duration, 0);
  const nextClip =
    selectedClip && resolvedClipIndex < currentProject.clips.length - 1
      ? currentProject.clips[resolvedClipIndex + 1]
      : null;
  const selectedAsset = selectedClip ? assetsMap.get(selectedClip.assetId) ?? null : null;
  const selectedSubtitle =
    currentProject.subtitles.find((s) => s.id === selectedSubtitleId) ?? null;

  const handlePreviewSfx = (type: SfxType, volume = 0.8) => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    audioEngineRef.current.previewSfx(type, volume);
  };

  const handleSetSfxEvents = (events: SfxEvent[]): SfxEvent[] => {
    let placed: SfxEvent[] = [];
    updateCurrentProject((prev) => {
      const clips = boundsForClips(prev.clips);
      const totalDuration = clips.length > 0 ? clips[clips.length - 1].endTime : 0;
      placed = placeSuggestedSfxEvents(events, {
        totalDuration,
        clips,
        subtitles: prev.subtitles,
      }).sort((a, b) => a.time - b.time);
      return {
        ...prev,
        sfxEvents: placed,
      };
    });
    return placed;
  };

  const handleAddSfxEvent = (event: SfxEvent) => {
    updateCurrentProject((prev) => {
      const existing = prev.sfxEvents ?? [];
      const filtered = existing.filter((e) => e.id !== event.id);
      return {
        ...prev,
        sfxEvents: [...filtered, event].sort((a, b) => a.time - b.time),
      };
    });
  };

  const handleRemoveSfxEvent = (eventId: string) => {
    updateCurrentProject((prev) => ({
      ...prev,
      sfxEvents: (prev.sfxEvents ?? []).filter((e) => e.id !== eventId),
    }));
  };

  const handleSetVoiceoverCues = (cues: VoiceoverCue[], sfxEvents?: SfxEvent[]): SfxEvent[] | undefined => {
    let placed: SfxEvent[] | undefined;
    updateCurrentProject((prev) => {
      const aligned = alignProjectTimelineToVoiceover(prev, cues);
      if (!sfxEvents) return aligned;
      const clips = boundsForClips(aligned.clips);
      const totalDuration = clips.length > 0 ? clips[clips.length - 1].endTime : 0;
      placed = placeSuggestedSfxEvents(sfxEvents, {
        totalDuration,
        clips,
        subtitles: aligned.subtitles,
      }).sort((a, b) => a.time - b.time);
      return { ...aligned, sfxEvents: placed };
    });
    return placed;
  };

  const handleUpsertVoiceoverCue = (cue: VoiceoverCue) => {
    updateCurrentProject((prev) => {
      const existing = prev.voiceoverCues ?? [];
      const filtered = existing.filter((c) => {
        if (c.id === cue.id) return false;
        if (cue.subtitleId && c.subtitleId === cue.subtitleId) return false;
        return true;
      });
      const nextCues = [...filtered, cue].sort((a, b) => a.startTime - b.startTime);
      const aligned = alignProjectTimelineToVoiceover(prev, nextCues);
      return {
        ...aligned,
        audio: {
          ...aligned.audio,
          voiceoverEnabled: true,
        },
      };
    });
  };

  const handleUpdateVoiceoverCue = (cueId: string, patch: Partial<VoiceoverCue>) => {
    updateCurrentProject((prev) => {
      const existing = prev.voiceoverCues ?? [];
      const nextCues = existing
        .map((c) => (c.id === cueId ? { ...c, ...patch } : c))
        .sort((a, b) => a.startTime - b.startTime);
      return {
        ...prev,
        voiceoverCues: nextCues,
        audio: {
          ...prev.audio,
          voiceoverEnabled: true,
        },
      };
    });
  };

  const handleRemoveVoiceoverCue = (cueId: string) => {
    updateCurrentProject((prev) => ({
      ...prev,
      voiceoverCues: (prev.voiceoverCues ?? []).filter((c) => c.id !== cueId),
    }));
    setSelectedVoiceoverCueId?.((prev) => (prev === cueId ? null : prev));
  };

  const handleClearVoiceoverCues = () => {
    updateCurrentProject((prev) => ({
      ...prev,
      voiceoverCues: [],
    }));
    setSelectedVoiceoverCueId?.(null);
  };

  const handlePreviewVoiceoverCue = (cue: VoiceoverCue) => {
    setIsPlaying(false);
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    void audioEngineRef.current.previewVoiceoverCue(cue);
  };

  const handleSaveClonedVoice = (profile: ClonedVoiceProfile, activateNow: boolean) => {
    setClonedVoices((prev) => [profile, ...prev.filter((p) => p.id !== profile.id)]);
    if (activateNow) {
      handleUpdateAudio({
        activeClonedVoiceId: profile.id,
        voiceoverVoice: profile.baseVoice,
        voicePersonaPrompt: profile.voiceDesignPrompt,
        naturalMode: 'expressive',
        voiceoverEnabled: true,
      });
    }
  };

  const handleUpdateClonedVoice = (
    profileId: string,
    patch: Partial<ClonedVoiceProfile>
  ) => {
    setClonedVoices((prev) =>
      prev.map((p) => (p.id === profileId ? { ...p, ...patch } : p))
    );
    const shouldSyncCueAudio =
      patch.playbackRate !== undefined ||
      patch.eqLowGainDb !== undefined ||
      patch.eqMidGainDb !== undefined ||
      patch.eqHighGainDb !== undefined;
    if (shouldSyncCueAudio) {
      setProjects((prev) => {
        const next = { ...prev };
        (['douyin', 'tiktok', 'facebook'] as PlatformId[]).forEach((pid) => {
          const cues = next[pid].voiceoverCues ?? [];
          let changed = false;
          const updatedCues = cues.map((cue) => {
            if (cue.clonedVoiceId !== profileId) return cue;
            changed = true;
            return {
              ...cue,
              ...(patch.playbackRate !== undefined ? { playbackRate: patch.playbackRate } : {}),
              ...(patch.eqLowGainDb !== undefined ? { eqLowGainDb: patch.eqLowGainDb } : {}),
              ...(patch.eqMidGainDb !== undefined ? { eqMidGainDb: patch.eqMidGainDb } : {}),
              ...(patch.eqHighGainDb !== undefined ? { eqHighGainDb: patch.eqHighGainDb } : {}),
            };
          });
          if (changed) {
            next[pid] =
              patch.playbackRate !== undefined
                ? alignProjectTimelineToVoiceover(next[pid], updatedCues)
                : { ...next[pid], voiceoverCues: updatedCues };
          }
        });
        return next;
      });
    }
  };

  const handleDeleteClonedVoice = (profileId: string) => {
    setClonedVoices((prev) => prev.filter((p) => p.id !== profileId));
    setProjects((prev) => {
      const next = { ...prev };
      (['douyin', 'tiktok', 'facebook'] as PlatformId[]).forEach((pid) => {
        if (next[pid].audio.activeClonedVoiceId === profileId) {
          next[pid] = {
            ...next[pid],
            audio: {
              ...next[pid].audio,
              activeClonedVoiceId: undefined,
            },
          };
        }
      });
      return next;
    });
  };

  const handleApplyClipSubtitles = (
    clipStartTime: number,
    clipDuration: number,
    newSubs: SubtitleSegment[]
  ) => {
    updateCurrentProject((prev) => {
      const replaced = replaceSubtitlesInWindow({
        subtitles: prev.subtitles,
        cues: prev.voiceoverCues,
        sfxEvents: prev.sfxEvents,
        clipStart: clipStartTime,
        clipDuration,
        nextSubtitles: newSubs,
      });
      return {
        ...prev,
        subtitles: replaced.subtitles,
        voiceoverCues: replaced.cues ?? prev.voiceoverCues,
        sfxEvents: replaced.sfxEvents ?? prev.sfxEvents,
      };
    });
    if (newSubs[0]) {
      setSelectedSubtitleId(newSubs[0].id);
      setCurrentTime(newSubs[0].startTime + 0.05);
    }
  };

  const handlePreviewTransitionAtCut = (targetClipId: string) => {
    let cursor = 0;
    for (const c of currentProject.clips) {
      if (c.id === targetClipId) {
        const previewStart = Math.max(0, cursor - 0.35);
        setCurrentTime(previewStart);
        setIsPlaying(true);
        return;
      }
      cursor += c.duration;
    }
  };

  const handleSaveDigitalHuman = (profile: DigitalHumanProfile) => {
    setDigitalHumans((prev) => [profile, ...prev.filter((p) => p.id !== profile.id)]);
    if (profile.faceRig) {
      updateCurrentProject((prev) => {
        const hasMatch = prev.clips.some((c) => c.digitalHuman?.profileId === profile.id);
        if (!hasMatch) return prev;
        return {
          ...prev,
          clips: prev.clips.map((c) =>
            c.digitalHuman?.profileId === profile.id
              ? {
                  ...c,
                  digitalHuman: {
                    ...c.digitalHuman,
                    faceRig: profile.faceRig,
                  },
                }
              : c
          ),
        };
      });
    }
  };

  const handleDeleteDigitalHuman = (profileId: string) => {
    setDigitalHumans((prev) => prev.filter((p) => p.id !== profileId));
  };

  const handleUploadMediaAssetForAnchor = async (file: File): Promise<MediaAsset | null> => {
    const converted = await fileToPersistentAvatarDataUrl(file);
    if (!converted) return null;

    const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
    const asset: MediaAsset = {
      id: `dh-upload-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      type: converted.mediaType,
      url: converted.url,
      duration: converted.duration,
      width: converted.width,
      height: converted.height,
      source: 'upload',
      fileSizeLabel: `${sizeMb}MB`,
    };
    setAssets((prev) => [asset, ...prev]);

    if (converted.mediaType === 'video') {
      const probe = document.createElement('video');
      probe.preload = 'auto';
      probe.muted = true;
      probe.onloadeddata = () => {
        void autoTagUploadedAsset(asset, probe);
      };
      probe.src = converted.url;
    } else {
      const img = new Image();
      img.onload = () => {
        void autoTagUploadedAsset(asset, img);
      };
      img.src = converted.url;
    }

    return asset;
  };

  const handleEmbedDigitalHumanPip = (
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
  ) => {
    let targetStart = 0;
    let targetDuration = 3;
    for (const c of currentProject.clips) {
      if (c.id === clipId) {
        targetDuration = c.duration;
        break;
      }
      targetStart += c.duration;
    }

    const linkedCueId = drivenAudio ? `dh-cue-${Date.now()}` : config.linkedCueId;
    const finalConfig: DigitalHumanClipConfig = {
      ...config,
      mode: 'pip-overlay',
      linkedCueId,
    };

    updateCurrentProject((prev) => {
      const updatedClips = prev.clips.map((c) =>
        c.id === clipId ? { ...c, digitalHuman: finalConfig } : c
      );

      let nextSubtitles = prev.subtitles;
      let nextCues = prev.voiceoverCues ?? [];
      let nextAudio = prev.audio;

      if (drivenAudio && linkedCueId) {
        const subId = `dh-sub-${Date.now()}`;
        const cueDuration = Math.max(0.8, drivenAudio.durationSec);
        const clipEnd = targetStart + targetDuration;

        // Replace overlapping cue/sub inside this clip window to keep speech clean
        nextCues = nextCues.filter((cue) => {
          const mid = cue.startTime + cue.duration / 2;
          return mid < targetStart || mid > clipEnd;
        });
        nextCues = [
          ...nextCues,
          {
            id: linkedCueId,
            subtitleId: subId,
            startTime: Number(targetStart.toFixed(2)),
            duration: cueDuration,
            text: drivenAudio.text,
            audioBase64: drivenAudio.audioBase64,
            mimeType: drivenAudio.mimeType,
            voiceName: drivenAudio.baseVoice,
            source: 'ai-tts' as const,
            clonedVoiceId: drivenAudio.clonedVoiceId,
            audioDurationSec: cueDuration,
            phonemeAlignment: drivenAudio.phonemeAlignment ?? config.phonemeAlignment,
          },
        ].sort((a, b) => a.startTime - b.startTime);

        nextSubtitles = nextSubtitles.filter((s) => {
          const mid = s.startTime + s.duration / 2;
          return mid < targetStart || mid > clipEnd;
        });
        nextSubtitles = [
          ...nextSubtitles,
          {
            id: subId,
            startTime: Number(targetStart.toFixed(2)),
            duration: cueDuration,
            text: drivenAudio.text,
            style: PLATFORM_META[prev.platform].defaultSubtitleStyle,
            position: 'bottom' as const,
          },
        ].sort((a, b) => a.startTime - b.startTime);

        nextAudio = {
          ...prev.audio,
          voiceoverEnabled: true,
          bgmAutoDucking: true,
        };
      }

      const nextState: PlatformProjectState = {
        ...prev,
        clips: updatedClips,
        subtitles: nextSubtitles,
        voiceoverCues: nextCues,
        audio: nextAudio,
      };
      return drivenAudio ? alignProjectTimelineToVoiceover(nextState, nextCues) : nextState;
    });

    setCurrentTime(targetStart + 0.05);
  };

  const handleRemoveClipDigitalHuman = (clipId: string) => {
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => (c.id === clipId ? { ...c, digitalHuman: undefined } : c)),
    }));
  };

  const handleUpdateClipDigitalHumanAction = (
    clipId: string,
    action: DigitalHumanActionId,
    actionIntensity?: number,
    options?: {
      actionBlendDuration?: number;
      blendFromAction?: DigitalHumanActionId;
    }
  ) => {
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) => {
        if (c.id !== clipId || !c.digitalHuman) return c;
        const prevAction = c.digitalHuman.action ?? 'explain';
        const resolvedBlendFrom =
          options?.blendFromAction ??
          (prevAction !== action ? prevAction : c.digitalHuman.blendFromAction);
        return {
          ...c,
          digitalHuman: {
            ...c.digitalHuman,
            action,
            actionIntensity: actionIntensity ?? c.digitalHuman.actionIntensity ?? 1,
            actionBlendDuration:
              options?.actionBlendDuration ?? c.digitalHuman.actionBlendDuration ?? 0.45,
            blendFromAction: resolvedBlendFrom,
          },
        };
      }),
    }));
  };

  const handleBatchApplyDigitalHumanActions = (
    updates: Array<{
      clipId: string;
      action: DigitalHumanActionId;
      actionIntensity?: number;
      actionBlendDuration?: number;
    }>
  ) => {
    const map = new Map(updates.map((u) => [u.clipId, u]));
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c, idx) => {
        const match = map.get(c.id);
        if (!match || !c.digitalHuman) return c;
        const prevClipAction = idx > 0 ? prev.clips[idx - 1]?.digitalHuman?.action : undefined;
        return {
          ...c,
          digitalHuman: {
            ...c.digitalHuman,
            action: match.action,
            actionIntensity: match.actionIntensity ?? c.digitalHuman.actionIntensity ?? 1,
            actionBlendDuration:
              match.actionBlendDuration ?? c.digitalHuman.actionBlendDuration ?? 0.45,
            blendFromAction:
              prevClipAction ??
              (c.digitalHuman.action && c.digitalHuman.action !== match.action
                ? c.digitalHuman.action
                : c.digitalHuman.blendFromAction),
          },
        };
      }),
    }));
  };

  const handleUpdateClipDigitalHumanEmotion = (
    clipId: string,
    payload: {
      emotionMatchEnabled: boolean;
      emotion: DigitalHumanEmotionId;
      facialMuscles: DigitalHumanFacialMuscles;
      emotionSummary?: string;
    }
  ) => {
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId && c.digitalHuman
          ? {
              ...c,
              digitalHuman: {
                ...c.digitalHuman,
                emotionMatchEnabled: payload.emotionMatchEnabled,
                emotion: payload.emotion,
                facialMuscles: payload.facialMuscles,
                emotionSummary: payload.emotionSummary,
              },
            }
          : c
      ),
    }));
  };

  const handleUpdateClipDigitalHumanCameraMotion = (
    clipId: string,
    cameraMotion: DigitalHumanCameraMotion
  ) => {
    updateCurrentProject((prev) => ({
      ...prev,
      clips: prev.clips.map((c) =>
        c.id === clipId && c.digitalHuman
          ? {
              ...c,
              digitalHuman: {
                ...c.digitalHuman,
                cameraMotion,
              },
            }
          : c
      ),
    }));
  };

  const handleUpdateClipDigitalHumanPhonemeAlignment = (
    clipId: string,
    phonemeAlignment: DigitalHumanPhonemeAlignmentProfile
  ) => {
    updateCurrentProject((prev) => {
      const targetClip = prev.clips.find((c) => c.id === clipId);
      const linkedCueId = targetClip?.digitalHuman?.linkedCueId;
      return {
        ...prev,
        clips: prev.clips.map((c) =>
          c.id === clipId && c.digitalHuman
            ? {
                ...c,
                digitalHuman: {
                  ...c.digitalHuman,
                  phonemeAlignment,
                },
              }
            : c
        ),
        voiceoverCues:
          linkedCueId && prev.voiceoverCues
            ? prev.voiceoverCues.map((cue) =>
                cue.id === linkedCueId ? { ...cue, phonemeAlignment } : cue
              )
            : prev.voiceoverCues,
      };
    });
  };

  const handleInsertDigitalHumanClip = ({
    insertAt,
    config,
    duration,
    transition,
    drivenAudio,
  }: {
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
  }) => {
    // Ensure a MediaAsset exists for the digital human anchor so asset lookup & timeline thumbnails work
    let anchorAssetId = config.avatarAssetId;
    if (!anchorAssetId || !assetsMap.has(anchorAssetId)) {
      const existing = assets.find((a) => a.url === config.avatarUrl);
      if (existing) {
        anchorAssetId = existing.id;
      } else {
        const newAsset: MediaAsset = {
          id: `dh-asset-${Date.now()}`,
          name: `数字人-${config.profileName}`,
          type: config.avatarMediaType,
          url: config.avatarUrl,
          duration: Math.max(duration, 5),
          width: 540,
          height: 960,
          source: 'upload',
        };
        anchorAssetId = newAsset.id;
        setAssets((prev) => [newAsset, ...prev]);
      }
    }

    const newClipId = `${activePlatform}-dh-${Date.now()}`;
    const linkedCueId = drivenAudio ? `dh-cue-${Date.now()}` : undefined;
    const finalConfig: DigitalHumanClipConfig = {
      ...config,
      avatarAssetId: anchorAssetId,
      mode: 'full-scene',
      linkedCueId,
    };

    const newClip: TimelineClip = {
      id: newClipId,
      assetId: anchorAssetId,
      label: `数字人·${config.profileName}`,
      trimStart: 0,
      duration: Number(duration.toFixed(2)),
      transition,
      motion: 'static',
      filter: 'natural',
      speed: 1,
      hookTag: insertAt === 'start' ? '数字人开场钩子' : undefined,
      digitalHuman: finalConfig,
    };

    let insertedStartTime = 0;

    updateCurrentProject((prev) => {
      let insertIdx = prev.clips.length;
      if (insertAt === 'start') {
        insertIdx = 0;
      } else if (insertAt === 'before') {
        insertIdx = Math.max(0, selectedClipIndex >= 0 ? selectedClipIndex : 0);
      } else if (insertAt === 'after') {
        insertIdx =
          selectedClipIndex >= 0 ? Math.min(prev.clips.length, selectedClipIndex + 1) : prev.clips.length;
      }

      insertedStartTime = prev.clips
        .slice(0, insertIdx)
        .reduce((sum, c) => sum + c.duration, 0);

      const nextClips = [...prev.clips];
      nextClips.splice(insertIdx, 0, newClip);

      let nextSubtitles = insertTimeSpan(prev.subtitles, insertedStartTime, duration);
      let nextCues = insertTimeSpan(prev.voiceoverCues ?? [], insertedStartTime, duration);
      const nextSfx = insertPointSpan(prev.sfxEvents ?? [], insertedStartTime, duration);

      let nextAudio = prev.audio;
      if (drivenAudio && linkedCueId) {
        const subId = `dh-sub-${Date.now()}`;
        const cueDur = Math.min(duration, Math.max(0.8, drivenAudio.durationSec));
        nextCues = [
          ...nextCues,
          {
            id: linkedCueId,
            subtitleId: subId,
            startTime: Number(insertedStartTime.toFixed(2)),
            duration: cueDur,
            text: drivenAudio.text,
            audioBase64: drivenAudio.audioBase64,
            mimeType: drivenAudio.mimeType,
            voiceName: drivenAudio.baseVoice,
            source: 'ai-tts' as const,
            clonedVoiceId: drivenAudio.clonedVoiceId,
            audioDurationSec: cueDur,
            phonemeAlignment: drivenAudio.phonemeAlignment ?? config.phonemeAlignment,
          },
        ].sort((a, b) => a.startTime - b.startTime);

        nextSubtitles = [
          ...nextSubtitles,
          {
            id: subId,
            startTime: Number(insertedStartTime.toFixed(2)),
            duration: cueDur,
            text: drivenAudio.text,
            style: PLATFORM_META[prev.platform].defaultSubtitleStyle,
            position: 'bottom' as const,
          },
        ].sort((a, b) => a.startTime - b.startTime);

        nextAudio = {
          ...prev.audio,
          voiceoverEnabled: true,
          bgmAutoDucking: true,
        };
      }

      return {
        ...prev,
        clips: nextClips,
        subtitles: nextSubtitles,
        voiceoverCues: nextCues,
        sfxEvents: nextSfx,
        audio: nextAudio,
      };
    });

    setSelectedClipId(newClipId);
    setSelectedSubtitleId(null);
    setCurrentTime(Number((insertedStartTime + 0.05).toFixed(2)));
  };

  const handleAddOverlay = (item: OverlayItem) => {
    updateCurrentProject((prev) => ({
      ...prev,
      overlays: [...(prev.overlays ?? []), item],
    }));
  };

  const handleUpdateOverlay = (id: string, patch: Partial<OverlayItem>) => {
    updateCurrentProject((prev) => ({
      ...prev,
      overlays: (prev.overlays ?? []).map((ov) =>
        ov.id === id ? { ...ov, ...patch } : ov
      ),
    }));
  };

  const handleDeleteOverlay = (id: string) => {
    updateCurrentProject((prev) => ({
      ...prev,
      overlays: (prev.overlays ?? []).filter((ov) => ov.id !== id),
    }));
  };

  return {
    updateCurrentProject,
    handleNewProject,
    handleChangePlatform,
    handleUploadFiles,
    handleInsertClipToTimeline,
    handleRunAiAutoEdit,
    handleRunScriptToVideo,
    handleRunVideoToVideo,
    handleRunLocalBeatSync,
    handleRunSmartRemix,
    handleSplitAtPlayhead,
    handleTrimClipToPlayhead,
    handleFreezeFrameAtPlayhead,
    handleQuickAddSfxAtPlayhead,
    handleDeleteSelected,
    handleReverseClipOrder,
    handleSnapToBeat,
    handleUpdateClip,
    handleReplaceClipAsset,
    handleReplaceClipWithFile,
    handleRegenerateClipEmotionScene,
    handleApplyTransitionSequence,
    handleMoveClip,
    handleReorderClip,
    handleDuplicateClip,
    handleDeleteClip,
    handleAddSubtitle,
    handleUpdateSubtitle,
    handleUpdateAllSubtitles,
    handleDeleteSubtitle,
    handleUpdateAudio,
    handleUploadAudio,
    selectedClip,
    selectedClipStartTime,
    nextClip,
    selectedAsset,
    selectedSubtitle,
    handlePreviewSfx,
    handleSetSfxEvents,
    handleAddSfxEvent,
    handleRemoveSfxEvent,
    handleSetVoiceoverCues,
    handleUpsertVoiceoverCue,
    handleUpdateVoiceoverCue,
    handleRemoveVoiceoverCue,
    handleClearVoiceoverCues,
    handlePreviewVoiceoverCue,
    handleSaveClonedVoice,
    handleUpdateClonedVoice,
    handleDeleteClonedVoice,
    handleApplyClipSubtitles,
    handlePreviewTransitionAtCut,
    handleSaveDigitalHuman,
    handleDeleteDigitalHuman,
    handleUploadMediaAssetForAnchor,
    handleEmbedDigitalHumanPip,
    handleRemoveClipDigitalHuman,
    handleUpdateClipDigitalHumanAction,
    handleBatchApplyDigitalHumanActions,
    handleUpdateClipDigitalHumanEmotion,
    handleUpdateClipDigitalHumanCameraMotion,
    handleUpdateClipDigitalHumanPhonemeAlignment,
    handleInsertDigitalHumanClip,
    handleAddOverlay,
    handleUpdateOverlay,
    handleDeleteOverlay,
  };
}

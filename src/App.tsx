import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BriefAndMediaPanel } from './components/BriefAndMediaPanel';
import { ClipVisualContextMenu } from './components/ClipVisualContextMenu';
import { ExportModal } from './components/ExportModal';
import { InspectorPanel } from './components/InspectorPanel';
import { MediaLibraryView } from './components/MediaLibraryView';
import { MultiPlatformMatrixView } from './components/MultiPlatformMatrixView';
import { PreviewStage } from './components/PreviewStage';
import { TimelineDock } from './components/TimelineDock';
import { AccessTokenModal } from './components/AccessTokenModal';
import { AiModelSettingsModal } from './components/AiModelSettingsModal';
import { ClipCameraRecordModal } from './components/ClipCameraRecordModal';
import { CoverGeneratorModal } from './components/CoverGeneratorModal';
import { ProjectDraftsModal } from './components/ProjectDraftsModal';
import { ShortcutsHelpModal } from './components/ShortcutsHelpModal';
import { StyleTemplatesModal } from './components/StyleTemplatesModal';
import { TopBar } from './components/TopBar';
import { VoiceCloneModal } from './components/VoiceCloneModal';
import {
  getAuthSnapshot,
  initAccountAuth,
  subscribeAuthRequired,
  subscribeAuthState,
  type AuthAccountUser,
} from './utils/apiAuth';
import { useStudioCommands } from './components/studio/useStudioCommands';
import type {
  AspectRatio,
  BgmPreset,
  ClonedVoiceProfile,
  DigitalHumanProfile,
  EditingStyle,
  MediaAsset,
  NarrativeRhythmPreset,
  PlatformId,
  PlatformProjectState,
  ScriptIntentAnalysis,
  VideoToVideoAnalysis,
  WorkspaceView,
} from './types/studio';
import { StudioAudioEngine } from './utils/audioEngine';
import {
  alignProjectTimelineToVoiceover,
  BUILTIN_MEDIA_ASSETS,
  createInitialPlatformProjects,
  getTotalDuration,
} from './utils/autoEditEngine';
import {
  findClipAtTime,
  renderTimelineFrame,
  type LoadedMediaElement,
} from './utils/canvasRenderer';
import { evaluateSpeedCurve } from './utils/jianyingProEngine';
import { primeVoiceEnvelopeCache } from './utils/digitalHumanAssets';
import { advanceStudioCursor, clipVideoSeekSec, digitalHumanSeekSec, playheadTickChanged, shouldSeekMedia, shouldWhooshOnClipChange } from './client/playback/studioClock';
import {
  deleteUploadedMediaBlob,
  loadStudioLibrary,
  mergeHydratedAssets,
  preferSessionRecords,
  saveClonedVoices,
  saveDigitalHumanProfiles,
  saveStudioSession,
  saveUploadedAssets,
} from './client/storage/studioLibrary';
import type { StudioSessionSnapshot } from './client/storage/studioSession';
import {
  hasStoredPreference,
  loadStudioPreferences,
  saveStudioPreferences,
  type StudioPreferences,
} from './client/storage/studioPreferences';
import {
  buildProjectDraftRecord,
  createDraftId,
  deriveProjectName,
  getActiveProjectId,
  loadProjectDrafts,
  parseDraftBackupJson,
  saveProjectDrafts,
  serializeDraftToBackupJson,
  setActiveProjectId,
  type ProjectDraftRecord,
} from './client/storage/projectDrafts';
import {
  deleteCloudProjectDraft,
  listCloudProjectDrafts,
  saveProjectDraftToCloud,
} from './client/storage/cloudProjectSync';
import {
  applyStyleTemplateToProject,
  extractStyleTemplateFromProject,
  loadCustomStyleTemplates,
  renameCustomStyleTemplate,
  saveCustomStyleTemplates,
  type BrandStyleTemplate,
} from './client/storage/styleTemplates';
import {
  loadAiModelConfig,
  resetAiModelConfig,
  saveAiModelConfig,
  type AiModelConfig,
} from './client/storage/aiModelConfig';

function applyPrefsToProjectMap(
  base: Record<PlatformId, PlatformProjectState>,
  prefs: StudioPreferences,
  overrideExisting: boolean
): Record<PlatformId, PlatformProjectState> {
  const next = { ...base };
  (Object.keys(next) as PlatformId[]).forEach((pid) => {
    const proj = next[pid];
    if (!proj) return;
    const shouldOverrideExpand = overrideExisting || proj.autoFrameExpand === undefined;
    next[pid] = {
      ...proj,
      autoFrameExpand: shouldOverrideExpand ? prefs.autoFrameExpand : proj.autoFrameExpand,
      audio: {
        ...proj.audio,
        voiceDenoiseEnabled:
          overrideExisting || proj.audio.voiceDenoiseEnabled === undefined
            ? prefs.voiceDenoiseEnabled
            : proj.audio.voiceDenoiseEnabled,
        voiceBeatSnap:
          overrideExisting || proj.audio.voiceBeatSnap === undefined
            ? prefs.voiceBeatSnap
            : proj.audio.voiceBeatSnap,
        bgmAutoDucking:
          overrideExisting || proj.audio.bgmAutoDucking === undefined
            ? prefs.bgmAutoDucking
            : proj.audio.bgmAutoDucking,
        masterEqEnabled:
          overrideExisting || proj.audio.masterEqEnabled === undefined
            ? prefs.masterEqEnabled
            : proj.audio.masterEqEnabled,
      },
    };
  });
  return next;
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('editor');
  const [activePlatform, setActivePlatform] = useState<PlatformId>('douyin');
  // Library records and the project timeline hydrate from IndexedDB.
  const [storageHydrated, setStorageHydrated] = useState(false);
  const [digitalHumans, setDigitalHumans] = useState<DigitalHumanProfile[]>([]);
  const [assets, setAssets] = useState<MediaAsset[]>(() => [...BUILTIN_MEDIA_ASSETS]);
  const [selectedAssetIdsForGen, setSelectedAssetIdsForGen] = useState<string[]>([]);
  const [initialPrefs] = useState<StudioPreferences>(() => loadStudioPreferences());
  const [projects, setProjects] = useState<Record<PlatformId, PlatformProjectState>>(() =>
    applyPrefsToProjectMap(createInitialPlatformProjects(), initialPrefs, true)
  );

  // AI Auto-Edit Controls
  const [brief, setBrief] = useState(
    '早八人3分钟居家手冲冰拿铁教程：展示磨豆、V60注水蒸汽、浓缩液倒入燕麦奶，最后呈现窗边极简办公桌面。'
  );
  const [editingStyle, setEditingStyle] = useState<EditingStyle>('auto');
  const [narrativeRhythm, setNarrativeRhythm] = useState<NarrativeRhythmPreset>('narrative');
  const [targetPlatforms, setTargetPlatforms] = useState<PlatformId[]>([
    'douyin',
    'tiktok',
    'facebook',
  ]);
  const [targetDuration, setTargetDuration] = useState<number>(15);
  const [bpm, setBpm] = useState<number>(128);
  const [autoSoundOnEdit, setAutoSoundOnEdit] = useState<boolean>(initialPrefs.autoSoundOnEdit);
  const [autoVoiceOnEdit, setAutoVoiceOnEdit] = useState<boolean>(initialPrefs.autoVoiceOnEdit);
  const [autoBgmOnEdit, setAutoBgmOnEdit] = useState<boolean>(initialPrefs.autoBgmOnEdit);
  const [isGenerating, setIsGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiMatchSummary, setAiMatchSummary] = useState<string | null>(null);
  const [scriptIntentAnalysis, setScriptIntentAnalysis] = useState<ScriptIntentAnalysis | null>(null);
  const [videoRemixAnalysis, setVideoRemixAnalysis] = useState<VideoToVideoAnalysis | null>(null);

  // Playback & Selection State
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>('dy-c1');
  const [selectedSubtitleId, setSelectedSubtitleId] = useState<string | null>(null);
  const [selectedVoiceoverCueId, setSelectedVoiceoverCueId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [voiceCloneModalOpen, setVoiceCloneModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [draftsModalOpen, setDraftsModalOpen] = useState(false);
  const [templatesModalOpen, setTemplatesModalOpen] = useState(false);
  const [aiModelModalOpen, setAiModelModalOpen] = useState(false);
  const [aiModelConfig, setAiModelConfig] = useState<AiModelConfig>(() => loadAiModelConfig());
  const [cameraRecordClipId, setCameraRecordClipId] = useState<string | null>(null);
  const [coverModalPlatform, setCoverModalPlatform] = useState<PlatformId | null>(null);
  const [shortcutsModalOpen, setShortcutsModalOpen] = useState(false);
  const [projectDrafts, setProjectDrafts] = useState<ProjectDraftRecord[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(() => getActiveProjectId());
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);
  const [cloudSyncMessage, setCloudSyncMessage] = useState<string | null>(null);
  const [customStyleTemplates, setCustomStyleTemplates] = useState<BrandStyleTemplate[]>(() =>
    loadCustomStyleTemplates()
  );
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => getAuthSnapshot().authenticated);
  const [authUser, setAuthUser] = useState<AuthAccountUser | null>(() => getAuthSnapshot().user);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [hideSubtitles, setHideSubtitles] = useState<boolean>(initialPrefs.hideSubtitles);
  const [isPreviewingBgm, setIsPreviewingBgm] = useState(false);
  const [visualMenuState, setVisualMenuState] = useState<{
    clipId: string;
    x: number;
    y: number;
  } | null>(null);

  // Undo / Redo History Stack for project timeline edits
  const pastProjectsRef = useRef<Array<Record<PlatformId, PlatformProjectState>>>([]);
  const futureProjectsRef = useRef<Array<Record<PlatformId, PlatformProjectState>>>([]);
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 });

  const setProjectsWithHistory = useCallback(
    (
      updater:
        | Record<PlatformId, PlatformProjectState>
        | ((prev: Record<PlatformId, PlatformProjectState>) => Record<PlatformId, PlatformProjectState>)
    ) => {
      setProjects((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        if (next === prev) return prev;
        pastProjectsRef.current = [...pastProjectsRef.current.slice(-29), prev];
        futureProjectsRef.current = [];
        setHistoryCounts({ past: pastProjectsRef.current.length, future: 0 });
        return next;
      });
    },
    []
  );

  const handleUndo = useCallback(() => {
    setProjects((current) => {
      if (pastProjectsRef.current.length === 0) return current;
      const previous = pastProjectsRef.current[pastProjectsRef.current.length - 1];
      pastProjectsRef.current = pastProjectsRef.current.slice(0, -1);
      futureProjectsRef.current = [current, ...futureProjectsRef.current.slice(0, 29)];
      setHistoryCounts({
        past: pastProjectsRef.current.length,
        future: futureProjectsRef.current.length,
      });
      return previous;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setProjects((current) => {
      if (futureProjectsRef.current.length === 0) return current;
      const next = futureProjectsRef.current[0];
      futureProjectsRef.current = futureProjectsRef.current.slice(1);
      pastProjectsRef.current = [...pastProjectsRef.current.slice(-29), current];
      setHistoryCounts({
        past: pastProjectsRef.current.length,
        future: futureProjectsRef.current.length,
      });
      return next;
    });
  }, []);

  useEffect(() => {
    initAccountAuth();
    const unsubState = subscribeAuthState((authed, snap) => {
      setIsAuthenticated(authed);
      setAuthUser(snap.user);
    });
    const unsubPrompt = subscribeAuthRequired(() => setAuthModalOpen(true));
    const current = getAuthSnapshot();
    setIsAuthenticated(current.authenticated);
    setAuthUser(current.user);
    return () => {
      unsubState();
      unsubPrompt();
    };
  }, []);
  const [clonedVoices, setClonedVoices] = useState<ClonedVoiceProfile[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([loadStudioLibrary(), loadProjectDrafts()])
      .then(([stored, storedDrafts]) => {
        if (cancelled) return;
        setProjectDrafts(storedDrafts);
        setDigitalHumans((current) => preferSessionRecords(current, stored.digitalHumans));
        setClonedVoices((current) => preferSessionRecords(current, stored.clonedVoices));
        setAssets((current) => mergeHydratedAssets(current, stored.assets));
        if (stored.session) {
          const session = stored.session;
          const livePrefs = loadStudioPreferences();
          const hasExpandPref = hasStoredPreference('autoFrameExpand');
          const hasDenoisePref = hasStoredPreference('voiceDenoiseEnabled');
          const hasBeatSnapPref = hasStoredPreference('voiceBeatSnap');
          const hasDuckingPref = hasStoredPreference('bgmAutoDucking');
          const hasMasterEqPref = hasStoredPreference('masterEqEnabled');
          setProjects((current) => {
            const merged = { ...current, ...session.projects } as Record<
              PlatformId,
              PlatformProjectState
            >;
            (Object.keys(merged) as PlatformId[]).forEach((pid) => {
              const proj = merged[pid];
              if (!proj) return;
              merged[pid] = {
                ...proj,
                autoFrameExpand:
                  hasExpandPref || proj.autoFrameExpand === undefined
                    ? livePrefs.autoFrameExpand
                    : proj.autoFrameExpand,
                audio: {
                  ...proj.audio,
                  voiceDenoiseEnabled:
                    hasDenoisePref || proj.audio.voiceDenoiseEnabled === undefined
                      ? livePrefs.voiceDenoiseEnabled
                      : proj.audio.voiceDenoiseEnabled,
                  voiceBeatSnap:
                    hasBeatSnapPref || proj.audio.voiceBeatSnap === undefined
                      ? livePrefs.voiceBeatSnap
                      : proj.audio.voiceBeatSnap,
                  bgmAutoDucking:
                    hasDuckingPref || proj.audio.bgmAutoDucking === undefined
                      ? livePrefs.bgmAutoDucking
                      : proj.audio.bgmAutoDucking,
                  masterEqEnabled:
                    hasMasterEqPref || proj.audio.masterEqEnabled === undefined
                      ? livePrefs.masterEqEnabled
                      : proj.audio.masterEqEnabled,
                },
              };
            });
            return merged;
          });
          setActivePlatform(session.activePlatform);
          setBrief(session.brief);
          setEditingStyle(session.editingStyle);
          setTargetPlatforms(session.targetPlatforms);
          setTargetDuration(session.targetDuration);
          setBpm(session.bpm);
          setAutoSoundOnEdit(
            hasStoredPreference('autoSoundOnEdit')
              ? livePrefs.autoSoundOnEdit
              : session.autoSoundOnEdit
          );
          setSelectedClipId(session.selectedClipId);
          setSelectedSubtitleId(session.selectedSubtitleId);
          if (session.selectedAssetIdsForGen && session.selectedAssetIdsForGen.length > 0) {
            const validIds = new Set(stored.assets.map((a) => a.id));
            const restoredIds = session.selectedAssetIdsForGen.filter((id) => validIds.has(id));
            if (restoredIds.length > 0) {
              setSelectedAssetIdsForGen((prev) => (prev.length > 0 ? prev : restoredIds));
            }
          }
          const clips = session.projects[session.activePlatform]?.clips ?? [];
          const total = getTotalDuration(clips);
          setCurrentTime(total > 0 ? Math.min(session.playheadSec, total) : session.playheadSec);
        }
        setStorageHydrated(true);
      })
      .catch(() => {
        // Leave storageHydrated false so empty arrays are not written over saved records.
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!storageHydrated) return;
    void saveClonedVoices(clonedVoices);
  }, [clonedVoices, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    void saveDigitalHumanProfiles(digitalHumans);
  }, [digitalHumans, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    void saveUploadedAssets(assets);
  }, [assets, storageHydrated]);

  useEffect(() => {
    if (!storageHydrated) return;
    const session: StudioSessionSnapshot = {
      activePlatform,
      projects,
      brief,
      editingStyle,
      targetPlatforms,
      targetDuration,
      bpm,
      autoSoundOnEdit,
      selectedClipId,
      selectedSubtitleId,
      selectedAssetIdsForGen,
      playheadSec: currentTimeRef.current,
    };
    const handle = window.setTimeout(() => {
      void saveStudioSession(session);
    }, 150);
    const flush = () => {
      void saveStudioSession({ ...session, playheadSec: currentTimeRef.current });
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.clearTimeout(handle);
      window.removeEventListener('pagehide', flush);
    };
  }, [
    activePlatform,
    projects,
    brief,
    editingStyle,
    targetPlatforms,
    targetDuration,
    bpm,
    autoSoundOnEdit,
    selectedClipId,
    selectedSubtitleId,
    selectedAssetIdsForGen,
    storageHydrated,
  ]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaCacheRef = useRef<Map<string, LoadedMediaElement>>(new Map());
  const audioEngineRef = useRef<StudioAudioEngine | null>(null);
  const lastClipIdRef = useRef<string | null>(null);
  const currentTimeRef = useRef<number>(currentTime);
  currentTimeRef.current = currentTime;

  const currentProject = projects[activePlatform];
  const totalDuration = useMemo(
    () => getTotalDuration(currentProject.clips),
    [currentProject.clips]
  );

  const assetsMap = useMemo(() => {
    const map = new Map<string, MediaAsset>();
    assets.forEach((a) => map.set(a.id, a));
    return map;
  }, [assets]);

  // Preload media elements into mediaCacheRef
  useEffect(() => {
    assets.forEach((asset) => {
      if (mediaCacheRef.current.has(asset.id)) return;

      if (asset.type === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => setMediaVersion((v) => v + 1);
        img.src = asset.url;
        mediaCacheRef.current.set(asset.id, img);
      } else {
        const vid = document.createElement('video');
        vid.crossOrigin = 'anonymous';
        vid.muted = true;
        vid.playsInline = true;
        vid.preload = 'auto';
        vid.onloadeddata = () => setMediaVersion((v) => v + 1);
        vid.src = asset.url;
        mediaCacheRef.current.set(asset.id, vid);
      }
    });
  }, [assets]);

  // Sync audio engine config, timeline SFX events, and voiceover cues
  useEffect(() => {
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    audioEngineRef.current.setConfig({
      preset: currentProject.audio.bgmPreset,
      bpm: currentProject.audio.bpm,
      volume: currentProject.audio.volume,
      muted: isMuted,
      customAudioUrl: currentProject.audio.customAudioUrl,
      bgmFadeInSec: currentProject.audio.bgmFadeInSec ?? 0,
      bgmFadeOutSec: currentProject.audio.bgmFadeOutSec ?? 0,
      totalDurationSec: totalDuration,
    });
    audioEngineRef.current.setSfxEvents(currentProject.sfxEvents ?? []);
    audioEngineRef.current.setVoiceoverConfig({
      cues: currentProject.voiceoverCues ?? [],
      enabled: Boolean(currentProject.audio.voiceoverEnabled),
      volume: currentProject.audio.voiceoverVolume ?? 0.95,
      autoDucking: currentProject.audio.bgmAutoDucking ?? true,
      denoiseEnabled: Boolean(currentProject.audio.voiceDenoiseEnabled),
      denoiseStrength: currentProject.audio.voiceDenoiseStrength ?? 0.72,
      denoisePresetId: currentProject.audio.voiceDenoisePresetId,
      denoiseThresholdDb: currentProject.audio.voiceDenoiseThresholdDb,
      denoiseHighpassHz: currentProject.audio.voiceDenoiseHighpassHz,
      denoisePresenceBoostDb: currentProject.audio.voiceDenoisePresenceBoostDb,
      denoiseProfile: currentProject.audio.voiceDenoiseProfile,
    });
    audioEngineRef.current.setMasterAudioConfig({
      volume: currentProject.audio.masterVolume,
      muted: isMuted,
      eqEnabled: currentProject.audio.masterEqEnabled,
      eqPresetId: currentProject.audio.masterEqPresetId,
      eqBands: currentProject.audio.masterEqBands,
    });
  }, [
    currentProject.audio,
    currentProject.sfxEvents,
    currentProject.voiceoverCues,
    isMuted,
    totalDuration,
  ]);

  // Measure real AudioBuffer durations for any cues lacking audioDurationSec and align timeline
  useEffect(() => {
    const cues = currentProject.voiceoverCues ?? [];
    if (cues.length === 0) return;
    const missing = cues.some((c) => !(typeof c.audioDurationSec === 'number' && c.audioDurationSec > 0));
    if (!missing) return;
    let cancelled = false;
    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    void audioEngineRef.current.measureVoiceoverCues(cues).then((durations) => {
      if (cancelled || Object.keys(durations).length === 0) return;
      setProjects((prev) => {
        const current = prev[activePlatform];
        const curCues = current.voiceoverCues ?? [];
        if (curCues.length === 0) return prev;
        const enriched = curCues.map((cue) => {
          const measured = durations[cue.id];
          return measured ? { ...cue, audioDurationSec: measured } : cue;
        });
        return {
          ...prev,
          [activePlatform]: alignProjectTimelineToVoiceover(current, enriched),
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activePlatform, currentProject.voiceoverCues]);

  useEffect(() => {
    primeVoiceEnvelopeCache(currentProject.voiceoverCues ?? []);
  }, [currentProject.voiceoverCues]);

  // Render single frame whenever paused / state changes
  const drawFrameAt = useCallback(
    (timeSec: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const activeInfo = findClipAtTime(currentProject.clips, timeSec);
      if (activeInfo) {
        const el = mediaCacheRef.current.get(activeInfo.clip.assetId);
        if (el instanceof HTMLVideoElement) {
          const clipSpeed = activeInfo.clip.speed || 1;
          const normT =
            activeInfo.clip.duration > 0 ? activeInfo.localTime / activeInfo.clip.duration : 0;
          const { warpedProgress, instantSpeed } = evaluateSpeedCurve(
            activeInfo.clip.speedCurve,
            normT,
            clipSpeed,
            Boolean(activeInfo.clip.reversed)
          );
          const targetVidTime = activeInfo.clip.frozen
            ? Math.min(Math.max(0, activeInfo.clip.trimStart), Math.max(0, (el.duration || 10) - 0.05))
            : clipVideoSeekSec(
                activeInfo.clip.trimStart,
                warpedProgress * activeInfo.clip.duration * clipSpeed,
                el.duration,
              );
          const hasCurveOrReverse =
            Boolean(activeInfo.clip.reversed) ||
            Boolean(activeInfo.clip.speedCurve && activeInfo.clip.speedCurve !== 'none');
          el.muted = Boolean(isMuted || activeInfo.clip.audioMuted);
          if (Math.abs(el.playbackRate - instantSpeed) > 0.02) {
            el.playbackRate = Math.max(0.25, Math.min(4, instantSpeed));
          }
          if (shouldSeekMedia(el.currentTime, targetVidTime, !isPlaying || Boolean(activeInfo.clip.frozen) || hasCurveOrReverse)) {
            el.currentTime = targetVidTime;
          }
          if (isPlaying && !activeInfo.clip.frozen && !activeInfo.clip.reversed && el.paused) {
            void el.play().catch(() => undefined);
          } else if ((!isPlaying || activeInfo.clip.frozen || activeInfo.clip.reversed) && !el.paused) {
            el.pause();
          }
        }
        if (activeInfo.clip.digitalHuman?.avatarAssetId) {
          const dhEl = mediaCacheRef.current.get(activeInfo.clip.digitalHuman.avatarAssetId);
          if (dhEl instanceof HTMLVideoElement) {
            const targetDhTime = digitalHumanSeekSec(activeInfo.localTime, dhEl.duration);
            if (shouldSeekMedia(dhEl.currentTime, targetDhTime, !isPlaying)) {
              dhEl.currentTime = targetDhTime;
            }
            if (isPlaying && dhEl.paused) {
              void dhEl.play().catch(() => undefined);
            } else if (!isPlaying && !dhEl.paused) {
              dhEl.pause();
            }
          }
        }
      }

      for (const ov of currentProject.overlays ?? []) {
        if (ov.kind !== 'pip' || !ov.assetId) continue;
        const ovEl = mediaCacheRef.current.get(ov.assetId);
        if (!(ovEl instanceof HTMLVideoElement)) continue;
        const isActiveOv = timeSec >= ov.startTime && timeSec <= ov.startTime + ov.duration;
        if (isActiveOv) {
          const localOvT = Math.max(0, timeSec - ov.startTime);
          const dur =
            ovEl.duration && Number.isFinite(ovEl.duration) && ovEl.duration > 0
              ? ovEl.duration
              : 10;
          const targetOvT = localOvT % dur;
          if (shouldSeekMedia(ovEl.currentTime, targetOvT, !isPlaying)) {
            ovEl.currentTime = targetOvT;
          }
          if (isPlaying && ovEl.paused) {
            void ovEl.play().catch(() => undefined);
          } else if (!isPlaying && !ovEl.paused) {
            ovEl.pause();
          }
        } else if (!ovEl.paused) {
          ovEl.pause();
        }
      }

      try {
        renderTimelineFrame({
          ctx,
          width: canvas.width,
          height: canvas.height,
          timeSec,
          clips: currentProject.clips,
          subtitles: currentProject.subtitles,
          assetsMap,
          mediaCache: mediaCacheRef.current,
          voiceoverCues: currentProject.voiceoverCues,
          voiceoverEnabled: Boolean(currentProject.audio.voiceoverEnabled),
          hideSubtitles,
          autoFrameExpand: Boolean(currentProject.autoFrameExpand),
          bpm: currentProject.audio.bpm,
          copy: currentProject.copy,
          viralPlugins: currentProject.viralPlugins,
          overlays: currentProject.overlays,
        });
      } catch {
        // A broken sample image must not take down the studio shell.
      }
    },
    [
      currentProject.clips,
      currentProject.subtitles,
      currentProject.voiceoverCues,
      currentProject.audio.voiceoverEnabled,
      currentProject.audio.bpm,
      currentProject.autoFrameExpand,
      currentProject.copy,
      currentProject.viralPlugins,
      currentProject.overlays,
      assetsMap,
      isPlaying,
      isMuted,
      hideSubtitles,
    ]
  );

  useEffect(() => {
    if (!isPlaying) {
      drawFrameAt(currentTime);
    }
  }, [currentTime, isPlaying, drawFrameAt, mediaVersion, activeView, currentProject.aspectRatio]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      audioEngineRef.current?.stop();
      mediaCacheRef.current.forEach((el) => {
        if (el instanceof HTMLVideoElement && !el.paused) el.pause();
      });
      return;
    }

    if (!audioEngineRef.current) {
      audioEngineRef.current = new StudioAudioEngine();
    }
    const resumeAt = currentTimeRef.current;
    audioEngineRef.current.start(resumeAt);

    let rafId = 0;
    let lastPerfMs = performance.now();
    let localCursor = resumeAt;
    let publishedSec = resumeAt;

    const tick = (now: number) => {
      const step = advanceStudioCursor({
        cursorSec: localCursor,
        lastPerfMs,
        nowMs: now,
        durationSec: totalDuration,
        loop: true,
      });
      lastPerfMs = step.lastPerfMs;
      localCursor = step.cursorSec;
      if (step.reachedEnd) {
        lastClipIdRef.current = null;
      }

      const activeInfo = findClipAtTime(currentProject.clips, localCursor);
      if (activeInfo) {
        if (
          shouldWhooshOnClipChange({
            previousClipId: lastClipIdRef.current,
            clipId: activeInfo.clip.id,
            transition: activeInfo.clip.transition,
            cursorSec: localCursor,
            sfxTimes: (currentProject.sfxEvents ?? []).map((ev) => ev.time),
          })
        ) {
          audioEngineRef.current?.triggerTransitionWhoosh();
        }
        lastClipIdRef.current = activeInfo.clip.id;
      }

      try {
        audioEngineRef.current?.syncStep(localCursor);
      } catch {
        // Keep playback clock running even if an audio node throws transiently
      }
      try {
        drawFrameAt(localCursor);
      } catch {
        // Keep playback clock running even if a frame draw fails transiently
      }
      if (playheadTickChanged(publishedSec, localCursor)) {
        publishedSec = localCursor;
        setCurrentTime(localCursor);
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioEngineRef.current?.stop();
      setCurrentTime(localCursor);
    };
  }, [isPlaying, totalDuration, currentProject.clips, currentProject.sfxEvents, drawFrameAt]);

  const handlePreviewBgm = useCallback(
    (preset: BgmPreset, previewBpm: number, previewVol = 0.65) => {
      if (!audioEngineRef.current) {
        audioEngineRef.current = new StudioAudioEngine();
      }
      if (isPreviewingBgm) {
        audioEngineRef.current.stopBgmPreview();
        setIsPreviewingBgm(false);
        return;
      }
      setIsPlaying(false);
      setIsPreviewingBgm(true);
      audioEngineRef.current.previewBgmPreset(preset, previewBpm, previewVol, 3600, () => {
        setIsPreviewingBgm(false);
      });
    },
    [isPreviewingBgm]
  );

  const handleStepTime = useCallback(
    (deltaSec: number) => {
      setIsPlaying(false);
      setCurrentTime((prev) => Math.max(0, Math.min(totalDuration, Number((prev + deltaSec).toFixed(2)))));
    },
    [totalDuration]
  );

  const {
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
  } = useStudioCommands({
    activePlatform,
    setActivePlatform,
    setIsPlaying,
    currentTime,
    setCurrentTime,
    selectedClipId,
    setSelectedClipId,
    selectedSubtitleId,
    setSelectedSubtitleId,
    selectedVoiceoverCueId,
    setSelectedVoiceoverCueId,
    assets,
    setAssets,
    selectedAssetIdsForGen,
    setSelectedAssetIdsForGen,
    projects,
    setProjects: setProjectsWithHistory,
    currentProject,
    assetsMap,
    totalDuration,
    brief,
    setBrief,
    editingStyle,
    narrativeRhythm,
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
  });

  const handleOpenClipVisualMenu = useCallback(
    (clipId: string, clientX: number, clientY: number) => {
      setIsPlaying(false);
      setSelectedClipId(clipId);
      setSelectedSubtitleId(null);
      setVisualMenuState({ clipId, x: clientX, y: clientY });
    },
    []
  );

  const handleOpenVisualMenuAtPlayhead = useCallback(
    (clientX: number, clientY: number) => {
      const activeInfo = findClipAtTime(currentProject.clips, currentTimeRef.current);
      const targetClip = activeInfo?.clip ?? selectedClip ?? currentProject.clips[0];
      if (!targetClip) return;
      handleOpenClipVisualMenu(targetClip.id, clientX, clientY);
    },
    [currentProject.clips, selectedClip, handleOpenClipVisualMenu]
  );

  const visualMenuClip = visualMenuState
    ? currentProject.clips.find((c) => c.id === visualMenuState.clipId) ?? null
    : null;
  const visualMenuShotEmotion = useMemo(() => {
    if (!visualMenuClip || !scriptIntentAnalysis?.shotMatches) return undefined;
    const idx = currentProject.clips.findIndex((c) => c.id === visualMenuClip.id);
    if (idx < 0) return undefined;
    return scriptIntentAnalysis.shotMatches[idx]?.emotion;
  }, [visualMenuClip, currentProject.clips, scriptIntentAnalysis]);

  const buildCurrentSessionSnapshot = useCallback((): StudioSessionSnapshot => {
    return {
      activePlatform,
      projects,
      brief,
      editingStyle,
      targetPlatforms,
      targetDuration,
      bpm,
      autoSoundOnEdit,
      selectedClipId,
      selectedSubtitleId,
      selectedAssetIdsForGen,
      playheadSec: currentTimeRef.current,
    };
  }, [
    activePlatform,
    projects,
    brief,
    editingStyle,
    targetPlatforms,
    targetDuration,
    bpm,
    autoSoundOnEdit,
    selectedClipId,
    selectedSubtitleId,
    selectedAssetIdsForGen,
  ]);

  const activeDraftRecord = useMemo(
    () => projectDrafts.find((d) => d.id === activeDraftId) ?? null,
    [projectDrafts, activeDraftId]
  );

  const activeProjectName = useMemo(() => {
    if (activeDraftRecord?.name) return activeDraftRecord.name;
    return deriveProjectName(buildCurrentSessionSnapshot());
  }, [activeDraftRecord, buildCurrentSessionSnapshot]);

  const handleSaveCurrentDraft = useCallback(
    async (customName?: string) => {
      const snapshot = buildCurrentSessionSnapshot();
      const existing = projectDrafts.find((d) => d.id === activeDraftId);
      const draftId = existing?.id ?? activeDraftId ?? createDraftId();
      const record = buildProjectDraftRecord(snapshot, {
        id: draftId,
        name: customName ?? existing?.name,
        createdAtMs: existing?.createdAtMs,
        updatedAtMs: Date.now(),
        cloudSyncedAtMs: existing?.cloudSyncedAtMs,
      });

      const nextList = [record, ...projectDrafts.filter((d) => d.id !== record.id)];
      setProjectDrafts(nextList);
      setActiveDraftId(record.id);
      setActiveProjectId(record.id);
      await saveProjectDrafts(nextList);

      if (isAuthenticated) {
        try {
          const syncedAt = await saveProjectDraftToCloud(record);
          if (syncedAt) {
            const syncedRecord = { ...record, cloudSyncedAtMs: syncedAt };
            const updatedList = [syncedRecord, ...nextList.filter((d) => d.id !== syncedRecord.id)];
            setProjectDrafts(updatedList);
            await saveProjectDrafts(updatedList);
            setCloudSyncMessage(`「${syncedRecord.name}」已保存到本地并同步至云端。`);
          }
        } catch {
          setCloudSyncMessage('已保存到本地草稿箱（云端同步稍后可重试）。');
        }
      } else {
        setCloudSyncMessage(`「${record.name}」已保存到本地草稿箱。`);
      }
    },
    [activeDraftId, buildCurrentSessionSnapshot, isAuthenticated, projectDrafts]
  );

  const handleOpenDraft = useCallback((draft: ProjectDraftRecord) => {
    setIsPlaying(false);
    const snap = draft.snapshot;
    setProjects((prev) => ({
      ...prev,
      ...snap.projects,
    }));
    setActivePlatform(snap.activePlatform);
    setBrief(snap.brief);
    setEditingStyle(snap.editingStyle);
    setTargetPlatforms(snap.targetPlatforms);
    setTargetDuration(snap.targetDuration);
    setBpm(snap.bpm);
    setAutoSoundOnEdit(snap.autoSoundOnEdit);
    setSelectedClipId(snap.selectedClipId);
    setSelectedSubtitleId(snap.selectedSubtitleId);
    if (snap.selectedAssetIdsForGen) {
      setSelectedAssetIdsForGen(snap.selectedAssetIdsForGen);
    }
    const clips = snap.projects[snap.activePlatform]?.clips ?? [];
    const dur = getTotalDuration(clips);
    setCurrentTime(dur > 0 ? Math.min(snap.playheadSec, dur) : 0);
    setActiveDraftId(draft.id);
    setActiveProjectId(draft.id);
    pastProjectsRef.current = [];
    futureProjectsRef.current = [];
    setHistoryCounts({ past: 0, future: 0 });
    setActiveView('editor');
  }, []);

  const handleCreateNewProjectSafe = useCallback(() => {
    // Auto-save current work into drafts before starting a clean project
    if (currentProject.clips.length > 0 || brief.trim().length > 0) {
      void handleSaveCurrentDraft();
    }
    const freshId = createDraftId();
    setActiveDraftId(freshId);
    setActiveProjectId(freshId);
    handleNewProject();
    setActiveView('editor');
  }, [brief, currentProject.clips.length, handleNewProject, handleSaveCurrentDraft]);

  const handleRenameDraft = useCallback(
    (draftId: string, nextName: string) => {
      const cleaned = nextName.trim().slice(0, 120);
      if (!cleaned) return;
      const updated = projectDrafts.map((d) =>
        d.id === draftId ? { ...d, name: cleaned, updatedAtMs: Date.now() } : d
      );
      setProjectDrafts(updated);
      void saveProjectDrafts(updated);
      const target = updated.find((d) => d.id === draftId);
      if (target && isAuthenticated) {
        void saveProjectDraftToCloud(target).catch(() => undefined);
      }
    },
    [isAuthenticated, projectDrafts]
  );

  const handleDuplicateDraft = useCallback(
    (draft: ProjectDraftRecord) => {
      const copy = buildProjectDraftRecord(draft.snapshot, {
        id: createDraftId(),
        name: `${draft.name.slice(0, 108)} (副本)`,
      });
      const updated = [copy, ...projectDrafts];
      setProjectDrafts(updated);
      void saveProjectDrafts(updated);
    },
    [projectDrafts]
  );

  const handleDeleteDraft = useCallback(
    (draftId: string) => {
      const updated = projectDrafts.filter((d) => d.id !== draftId);
      setProjectDrafts(updated);
      void saveProjectDrafts(updated);
      if (activeDraftId === draftId) {
        setActiveDraftId(null);
        setActiveProjectId(null);
      }
      if (isAuthenticated) {
        void deleteCloudProjectDraft(draftId).catch(() => undefined);
      }
    },
    [activeDraftId, isAuthenticated, projectDrafts]
  );

  const handleExportDraftJson = useCallback((draft: ProjectDraftRecord) => {
    const json = serializeDraftToBackupJson(draft);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safeName = draft.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 48) || 'clipflow_project';
    a.download = `${safeName}.clipflow.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleImportDraftJson = useCallback(
    async (file: File) => {
      const text = await file.text();
      const imported = parseDraftBackupJson(text);
      if (!imported) {
        setCloudSyncMessage('导入失败：工程文件格式无效。');
        return;
      }
      const updated = [imported, ...projectDrafts];
      setProjectDrafts(updated);
      await saveProjectDrafts(updated);
      handleOpenDraft(imported);
      setCloudSyncMessage(`已导入并打开项目「${imported.name}」。`);
    },
    [handleOpenDraft, projectDrafts]
  );

  const handleSyncOneToCloud = useCallback(
    async (draft: ProjectDraftRecord) => {
      if (!isAuthenticated) return;
      setIsSyncingCloud(true);
      try {
        const syncedAt = await saveProjectDraftToCloud(draft);
        if (syncedAt) {
          const updated = projectDrafts.map((d) =>
            d.id === draft.id ? { ...d, cloudSyncedAtMs: syncedAt } : d
          );
          setProjectDrafts(updated);
          await saveProjectDrafts(updated);
          setCloudSyncMessage(`「${draft.name}」已推送至云端。`);
        }
      } catch {
        setCloudSyncMessage('云端同步失败，请确认已使用已验证的 Google 账号登录。');
      } finally {
        setIsSyncingCloud(false);
      }
    },
    [isAuthenticated, projectDrafts]
  );

  const handleSyncAllWithCloud = useCallback(async () => {
    if (!isAuthenticated) return;
    setIsSyncingCloud(true);
    try {
      const cloudDrafts = await listCloudProjectDrafts();
      const mergedMap = new Map<string, ProjectDraftRecord>();
      for (const local of projectDrafts) {
        mergedMap.set(local.id, local);
      }
      for (const remote of cloudDrafts) {
        const existing = mergedMap.get(remote.id);
        if (!existing || remote.updatedAtMs >= existing.updatedAtMs) {
          mergedMap.set(remote.id, remote);
        }
      }
      const mergedList = Array.from(mergedMap.values()).sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      setProjectDrafts(mergedList);
      await saveProjectDrafts(mergedList);
      setCloudSyncMessage(`云端同步完成，当前共 ${mergedList.length} 个项目草稿。`);
    } catch {
      setCloudSyncMessage('拉取云端草稿失败，请检查网络连接或重新登录。');
    } finally {
      setIsSyncingCloud(false);
    }
  }, [isAuthenticated, projectDrafts]);

  const handleSaveStyleTemplate = useCallback(
    (name: string, description: string) => {
      const created = extractStyleTemplateFromProject(currentProject, name, description);
      setCustomStyleTemplates((prev) => {
        const next = [created, ...prev];
        saveCustomStyleTemplates(next);
        return next;
      });
    },
    [currentProject]
  );

  const handleAddCustomStyleTemplate = useCallback((template: BrandStyleTemplate) => {
    setCustomStyleTemplates((prev) => {
      const next = [template, ...prev];
      saveCustomStyleTemplates(next);
      return next;
    });
  }, []);

  const handleRenameStyleTemplate = useCallback((id: string, nextName: string) => {
    setCustomStyleTemplates((prev) => {
      const next = renameCustomStyleTemplate(prev, id, nextName);
      saveCustomStyleTemplates(next);
      return next;
    });
  }, []);

  const handleApplyStyleTemplate = useCallback(
    (template: BrandStyleTemplate, applyToAllEditions: boolean) => {
      setProjectsWithHistory((prev) => {
        const next = { ...prev };
        const targets = applyToAllEditions ? (Object.keys(next) as PlatformId[]) : [activePlatform];
        for (const pid of targets) {
          const proj = next[pid];
          if (!proj) continue;
          next[pid] = applyStyleTemplateToProject(proj, template);
        }
        return next;
      });
      setBpm(template.bpm);
      setAiMatchSummary(`已套用风格模板「${template.name}」，可随时按 Ctrl/⌘+Z 撤销。`);
    },
    [activePlatform, setProjectsWithHistory]
  );

  const handleDeleteStyleTemplate = useCallback((id: string) => {
    setCustomStyleTemplates((prev) => {
      const next = prev.filter((t) => t.id !== id);
      saveCustomStyleTemplates(next);
      return next;
    });
  }, []);

  // Editor keyboard shortcuts (Space/K, J/L, Left/Right, B split, [/] trim, D duplicate, M mute, Cmd+S save, Cmd+Z/Shift+Z undo/redo, ? help)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'Escape') {
        if (shortcutsModalOpen) setShortcutsModalOpen(false);
        else if (draftsModalOpen) setDraftsModalOpen(false);
        else if (templatesModalOpen) setTemplatesModalOpen(false);
        else if (aiModelModalOpen) setAiModelModalOpen(false);
        else if (cameraRecordClipId) setCameraRecordClipId(null);
        else if (coverModalPlatform) setCoverModalPlatform(null);
        return;
      }

      if (e.key === '?' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShortcutsModalOpen((prev) => !prev);
        return;
      }

      if (
        activeView !== 'editor' ||
        exportOpen ||
        voiceCloneModalOpen ||
        authModalOpen ||
        draftsModalOpen ||
        templatesModalOpen ||
        aiModelModalOpen ||
        cameraRecordClipId !== null ||
        coverModalPlatform !== null ||
        shortcutsModalOpen
      ) {
        return;
      }

      const mod = e.metaKey || e.ctrlKey;
      const lower = e.key.toLowerCase();
      if (mod && lower === 's') {
        e.preventDefault();
        void handleSaveCurrentDraft();
        return;
      }
      if (mod && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (mod && lower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (e.code === 'Space' || (lower === 'k' && !mod)) {
        e.preventDefault();
        setIsPlaying((prev) => !prev);
      } else if (lower === 'j' && !mod) {
        e.preventDefault();
        handleStepTime(-1.0);
      } else if (lower === 'l' && !mod) {
        e.preventDefault();
        handleStepTime(1.0);
      } else if (lower === 'b' && !mod) {
        e.preventDefault();
        handleSplitAtPlayhead();
      } else if (e.key === '[' && !mod) {
        e.preventDefault();
        handleTrimClipToPlayhead('left');
      } else if (e.key === ']' && !mod) {
        e.preventDefault();
        handleTrimClipToPlayhead('right');
      } else if (lower === 'd' && !mod) {
        e.preventDefault();
        if (selectedClip) handleDuplicateClip(selectedClip.id);
      } else if (lower === 'm' && !mod) {
        e.preventDefault();
        setIsMuted((prev) => !prev);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && !mod) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleStepTime(e.shiftKey ? -0.5 : -0.1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleStepTime(e.shiftKey ? 0.5 : 0.1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeView,
    exportOpen,
    voiceCloneModalOpen,
    authModalOpen,
    draftsModalOpen,
    templatesModalOpen,
    aiModelModalOpen,
    cameraRecordClipId,
    coverModalPlatform,
    shortcutsModalOpen,
    selectedClip,
    handleUndo,
    handleRedo,
    handleSplitAtPlayhead,
    handleTrimClipToPlayhead,
    handleDuplicateClip,
    handleDeleteSelected,
    handleStepTime,
    handleSaveCurrentDraft,
  ]);

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#0B0D10] text-zinc-100">
      <TopBar
        activeView={activeView}
        onChangeView={(view) => {
          setIsPlaying(false);
          setActiveView(view);
        }}
        activeProjectName={activeProjectName}
        draftCount={projectDrafts.length}
        onOpenDrafts={() => {
          setIsPlaying(false);
          setDraftsModalOpen(true);
        }}
        onOpenTemplates={() => {
          setIsPlaying(false);
          setTemplatesModalOpen(true);
        }}
        onOpenAiModel={() => {
          setIsPlaying(false);
          setAiModelModalOpen(true);
        }}
        onNewProject={handleCreateNewProjectSafe}
        onOpenExport={() => {
          setIsPlaying(false);
          setExportOpen(true);
        }}
        isAuthenticated={isAuthenticated}
        authUser={authUser}
        onOpenAuth={() => setAuthModalOpen(true)}
      />

      <div className={activeView === 'editor' ? 'flex-1 flex flex-col min-h-0' : 'hidden'}>
        <div className="flex-1 flex min-h-0 overflow-x-auto overflow-y-hidden">
          <BriefAndMediaPanel
            brief={brief}
            onChangeBrief={setBrief}
            editingStyle={editingStyle}
            onChangeEditingStyle={setEditingStyle}
            narrativeRhythm={narrativeRhythm}
            onChangeNarrativeRhythm={setNarrativeRhythm}
            targetPlatforms={targetPlatforms}
            onToggleTargetPlatform={(pid) => {
              setTargetPlatforms((prev) =>
                prev.includes(pid)
                  ? prev.length > 1
                    ? prev.filter((x) => x !== pid)
                    : prev
                  : [...prev, pid]
              );
            }}
            targetDuration={targetDuration}
            onChangeTargetDuration={setTargetDuration}
            bpm={bpm}
            onChangeBpm={setBpm}
            isGenerating={isGenerating}
            aiError={aiError}
            aiMatchSummary={aiMatchSummary}
            scriptIntentAnalysis={scriptIntentAnalysis}
            videoRemixAnalysis={videoRemixAnalysis}
            autoSoundOnEdit={autoSoundOnEdit}
            onToggleAutoSound={(enabled) => {
              setAutoSoundOnEdit(enabled);
              saveStudioPreferences({ autoSoundOnEdit: enabled });
            }}
            autoVoiceOnEdit={autoVoiceOnEdit}
            autoBgmOnEdit={autoBgmOnEdit}
            voiceoverVoice={currentProject.audio.voiceoverVoice ?? 'Kore'}
            activeClonedVoiceId={currentProject.audio.activeClonedVoiceId}
            clonedVoices={clonedVoices}
            onSelectVoiceForGen={(patch) => {
              if (patch.auto) {
                setAutoVoiceOnEdit(true);
                saveStudioPreferences({ autoVoiceOnEdit: true });
                setProjects((prev) => {
                  const updated = { ...prev };
                  (Object.keys(updated) as PlatformId[]).forEach((pid) => {
                    updated[pid] = {
                      ...updated[pid],
                      audio: {
                        ...updated[pid].audio,
                        activeClonedVoiceId: undefined,
                      },
                    };
                  });
                  return updated;
                });
                return;
              }
              setAutoVoiceOnEdit(false);
              saveStudioPreferences({ autoVoiceOnEdit: false });
              setProjects((prev) => {
                const updated = { ...prev };
                (Object.keys(updated) as PlatformId[]).forEach((pid) => {
                  updated[pid] = {
                    ...updated[pid],
                    audio: {
                      ...updated[pid].audio,
                      ...(patch.voiceoverVoice ? { voiceoverVoice: patch.voiceoverVoice } : {}),
                      activeClonedVoiceId: patch.activeClonedVoiceId,
                    },
                  };
                });
                return updated;
              });
            }}
            onOpenVoiceClone={() => setVoiceCloneModalOpen(true)}
            bgmPreset={currentProject.audio.bgmPreset}
            customAudioName={currentProject.audio.customAudioName}
            isPreviewingBgm={isPreviewingBgm}
            onSelectBgmForGen={(preset, nextBpm) => {
              if (preset === 'auto') {
                setAutoBgmOnEdit(true);
                saveStudioPreferences({ autoBgmOnEdit: true });
                setProjects((prev) => {
                  const updated = { ...prev };
                  (Object.keys(updated) as PlatformId[]).forEach((pid) => {
                    updated[pid] = {
                      ...updated[pid],
                      audio: {
                        ...updated[pid].audio,
                        customAudioUrl: undefined,
                        customAudioName: undefined,
                      },
                    };
                  });
                  return updated;
                });
                return;
              }
              setAutoBgmOnEdit(false);
              saveStudioPreferences({ autoBgmOnEdit: false });
              if (nextBpm) setBpm(nextBpm);
              setProjectsWithHistory((prev) => {
                const updated = { ...prev };
                (Object.keys(updated) as PlatformId[]).forEach((pid) => {
                  updated[pid] = {
                    ...updated[pid],
                    audio: {
                      ...updated[pid].audio,
                      bgmPreset: preset,
                      ...(nextBpm ? { bpm: nextBpm } : {}),
                      customAudioUrl: undefined,
                      customAudioName: undefined,
                    },
                  };
                });
                return updated;
              });
            }}
            onPreviewBgm={handlePreviewBgm}
            onUploadAudio={(file) => {
              setAutoBgmOnEdit(false);
              saveStudioPreferences({ autoBgmOnEdit: false });
              handleUploadAudio(file);
            }}
            onRunAiAutoEdit={handleRunAiAutoEdit}
            onRunScriptToVideo={handleRunScriptToVideo}
            onRunVideoToVideo={handleRunVideoToVideo}
            onRunLocalBeatSync={handleRunLocalBeatSync}
            onRunSmartRemix={handleRunSmartRemix}
            assets={assets}
            selectedAssetIdsForGen={selectedAssetIdsForGen}
            onToggleSelectAssetForGen={(assetId) => {
              setSelectedAssetIdsForGen((prev) =>
                prev.includes(assetId) ? prev.filter((id) => id !== assetId) : [...prev, assetId]
              );
            }}
            onSelectUploadedAssetsForGen={() => {
              setSelectedAssetIdsForGen(
                assets.filter((a) => a.source === 'upload').map((a) => a.id)
              );
            }}
            onClearSelectedAssetsForGen={() => setSelectedAssetIdsForGen([])}
            mediaCache={mediaCacheRef.current}
            onUploadFiles={handleUploadFiles}
            onInsertClipToTimeline={handleInsertClipToTimeline}
            currentClips={currentProject.clips}
            onSelectClip={(clipId) => {
              const idx = currentProject.clips.findIndex((c) => c.id === clipId);
              if (idx >= 0) {
                const start = currentProject.clips
                  .slice(0, idx)
                  .reduce((acc, c) => acc + c.duration, 0);
                setIsPlaying(false);
                setCurrentTime(Number((start + 0.05).toFixed(2)));
              }
              setSelectedClipId(clipId);
              setSelectedSubtitleId(null);
            }}
            onReplaceClipAsset={handleReplaceClipAsset}
            onReplaceClipWithFile={handleReplaceClipWithFile}
            onRegenerateClipEmotionScene={handleRegenerateClipEmotionScene}
            onOpenClipVisualMenu={handleOpenClipVisualMenu}
          />

          <PreviewStage
            activePlatform={activePlatform}
            onChangePlatform={handleChangePlatform}
            project={currentProject}
            onChangeAspectRatio={(ratio: AspectRatio) =>
              updateCurrentProject((prev) => ({ ...prev, aspectRatio: ratio }))
            }
            canvasRef={canvasRef}
            isPlaying={isPlaying}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onSeekStart={() => {
              setIsPlaying(false);
              setCurrentTime(0);
            }}
            onStepTime={handleStepTime}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            currentTime={currentTime}
            isMuted={isMuted}
            onToggleMute={() => setIsMuted((m) => !m)}
            onSetMuted={setIsMuted}
            onUpdateAudio={handleUpdateAudio}
            inspectorCollapsed={inspectorCollapsed}
            onToggleInspector={() => setInspectorCollapsed((c) => !c)}
            onOpenVisualMenu={handleOpenVisualMenuAtPlayhead}
            onOpenCoverGenerator={() => {
              setIsPlaying(false);
              setCoverModalPlatform(activePlatform);
            }}
            onOpenShortcuts={() => setShortcutsModalOpen(true)}
          />

          <div className={inspectorCollapsed ? 'hidden' : 'flex min-h-0'}>
            <InspectorPanel
              isEditorVisible={activeView === 'editor' && !inspectorCollapsed}
              selectedClip={selectedClip}
              selectedAsset={selectedAsset}
              selectedClipStartTime={selectedClipStartTime}
              nextClip={nextClip}
              clips={currentProject.clips}
              subtitles={currentProject.subtitles}
              voiceoverCues={currentProject.voiceoverCues ?? []}
              sfxEvents={currentProject.sfxEvents ?? []}
              currentTime={currentTime}
              platform={activePlatform}
              aspectRatio={currentProject.aspectRatio}
              autoFrameExpand={currentProject.autoFrameExpand ?? true}
              onToggleAutoFrameExpand={(enabled) => {
                saveStudioPreferences({ autoFrameExpand: enabled });
                setProjectsWithHistory((prev) => {
                  const next = { ...prev };
                  (Object.keys(next) as PlatformId[]).forEach((pid) => {
                    const target = next[pid];
                    if (!target) return;
                    next[pid] = {
                      ...target,
                      autoFrameExpand: enabled,
                      clips: target.clips.map((c) =>
                        c.frameExpand
                          ? { ...c, frameExpand: { ...c.frameExpand, enabled } }
                          : c
                      ),
                    };
                  });
                  return next;
                });
              }}
              viralPlugins={currentProject.viralPlugins}
              copy={currentProject.copy}
              onUpdateViralPlugins={(nextPlugins) => {
                setProjectsWithHistory((prev) => ({
                  ...prev,
                  [activePlatform]: {
                    ...prev[activePlatform],
                    viralPlugins: nextPlugins,
                  },
                }));
              }}
              onBatchApplyVisualEffect={(effect, intensity) => {
                setProjectsWithHistory((prev) => ({
                  ...prev,
                  [activePlatform]: {
                    ...prev[activePlatform],
                    clips: prev[activePlatform].clips.map((c) => ({
                      ...c,
                      visualEffect: effect,
                      visualEffectIntensity: intensity,
                    })),
                  },
                }));
              }}
              mediaCache={mediaCacheRef.current}
              mediaVersion={mediaVersion}
              selectedSubtitle={selectedSubtitle}
              audio={currentProject.audio}
              clonedVoices={clonedVoices}
              onOpenVoiceClone={() => setVoiceCloneModalOpen(true)}
              onSaveClonedVoice={handleSaveClonedVoice}
              onUpdateClonedVoice={handleUpdateClonedVoice}
              onDeleteClonedVoice={handleDeleteClonedVoice}
              onUpdateClip={handleUpdateClip}
              onReplaceClipAsset={handleReplaceClipAsset}
              onReplaceClipWithFile={handleReplaceClipWithFile}
              onRegenerateClipEmotionScene={handleRegenerateClipEmotionScene}
              onApplyTransitionSequence={handleApplyTransitionSequence}
              onMoveClip={handleMoveClip}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onPreviewTransitionAtCut={handlePreviewTransitionAtCut}
              onApplyClipSubtitles={handleApplyClipSubtitles}
              onUpdateSubtitle={handleUpdateSubtitle}
              onUpdateAllSubtitles={handleUpdateAllSubtitles}
              onDeleteSubtitle={handleDeleteSubtitle}
              onAddSubtitle={handleAddSubtitle}
              onUpdateAudio={handleUpdateAudio}
              onUploadAudio={handleUploadAudio}
              onPreviewBgm={handlePreviewBgm}
              isPreviewingBgm={isPreviewingBgm}
              onPreviewSfx={handlePreviewSfx}
              onSetSfxEvents={handleSetSfxEvents}
              onAddSfxEvent={handleAddSfxEvent}
              onRemoveSfxEvent={handleRemoveSfxEvent}
              onSetVoiceoverCues={handleSetVoiceoverCues}
              onUpsertVoiceoverCue={handleUpsertVoiceoverCue}
              onRemoveVoiceoverCue={handleRemoveVoiceoverCue}
              onPreviewVoiceoverCue={handlePreviewVoiceoverCue}
              onSeek={(t) => {
                setIsPlaying(false);
                setCurrentTime(t);
              }}
              assets={assets}
              digitalHumans={digitalHumans}
              onSaveDigitalHuman={handleSaveDigitalHuman}
              onDeleteDigitalHuman={handleDeleteDigitalHuman}
              onUploadMediaAssetForAnchor={handleUploadMediaAssetForAnchor}
              onEmbedDigitalHumanPip={handleEmbedDigitalHumanPip}
              onRemoveClipDigitalHuman={handleRemoveClipDigitalHuman}
              onUpdateClipDigitalHumanAction={handleUpdateClipDigitalHumanAction}
              onBatchApplyDigitalHumanActions={handleBatchApplyDigitalHumanActions}
              onUpdateClipDigitalHumanEmotion={handleUpdateClipDigitalHumanEmotion}
              onUpdateClipDigitalHumanCameraMotion={handleUpdateClipDigitalHumanCameraMotion}
              onUpdateClipDigitalHumanPhonemeAlignment={handleUpdateClipDigitalHumanPhonemeAlignment}
              onInsertDigitalHumanClip={handleInsertDigitalHumanClip}
              brief={brief}
              overlays={currentProject.overlays ?? []}
              selectedOverlayId={selectedOverlayId}
              onSelectOverlay={setSelectedOverlayId}
              onAddOverlay={handleAddOverlay}
              onUpdateOverlay={handleUpdateOverlay}
              onDeleteOverlay={handleDeleteOverlay}
            />
          </div>
        </div>

        <TimelineDock
          clips={currentProject.clips}
          subtitles={currentProject.subtitles}
          voiceoverCues={currentProject.voiceoverCues ?? []}
          sfxEvents={currentProject.sfxEvents ?? []}
          assetsMap={assetsMap}
          bpm={currentProject.audio.bpm}
          bgmPreset={currentProject.audio.bgmPreset}
          currentTime={currentTime}
          selectedClipId={selectedClip?.id ?? null}
          selectedSubtitleId={selectedSubtitleId}
          selectedVoiceoverCueId={selectedVoiceoverCueId}
          canUndo={historyCounts.past > 0}
          canRedo={historyCounts.future > 0}
          hideSubtitles={hideSubtitles}
          voiceoverEnabled={Boolean(currentProject.audio.voiceoverEnabled)}
          bgmMuted={isMuted || currentProject.audio.volume <= 0.01}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onSplitAtPlayhead={handleSplitAtPlayhead}
          onTrimClipToPlayhead={handleTrimClipToPlayhead}
          onFreezeFrameAtPlayhead={handleFreezeFrameAtPlayhead}
          onDuplicateSelectedClip={() => selectedClip && handleDuplicateClip(selectedClip.id)}
          onDeleteSelected={handleDeleteSelected}
          onMoveSelectedClip={(dir) => selectedClip && handleMoveClip(selectedClip.id, dir)}
          onReorderClip={handleReorderClip}
          onReverseClipOrder={handleReverseClipOrder}
          onUpdateClip={handleUpdateClip}
          onQuickAddSfx={handleQuickAddSfxAtPlayhead}
          onToggleHideSubtitles={() =>
            setHideSubtitles((h) => {
              const next = !h;
              saveStudioPreferences({ hideSubtitles: next });
              return next;
            })
          }
          onToggleVoiceoverEnabled={() =>
            handleUpdateAudio({ voiceoverEnabled: !currentProject.audio.voiceoverEnabled })
          }
          onToggleBgmMute={() =>
            handleUpdateAudio({
              volume: currentProject.audio.volume > 0.01 ? 0 : 0.65,
            })
          }
          onSelectClip={(id) => {
            setSelectedClipId(id);
            setSelectedSubtitleId(null);
            setSelectedVoiceoverCueId(null);
          }}
          onSelectSubtitle={(id) => {
            setSelectedSubtitleId(id);
            setSelectedVoiceoverCueId(null);
          }}
          onSelectVoiceoverCue={(id) => {
            setSelectedVoiceoverCueId(id);
            if (id) setSelectedSubtitleId(null);
          }}
          onUpdateVoiceoverCue={handleUpdateVoiceoverCue}
          onRemoveVoiceoverCue={handleRemoveVoiceoverCue}
          onClearVoiceoverCues={handleClearVoiceoverCues}
          onPreviewSfx={handlePreviewSfx}
          onPreviewVoiceoverCue={handlePreviewVoiceoverCue}
          onSeek={(t) => {
            setIsPlaying(false);
            setCurrentTime(t);
          }}
          onAddSubtitle={() => handleAddSubtitle()}
          onAddSubtitleAt={handleAddSubtitle}
          onSnapToBeat={handleSnapToBeat}
          onOpenClipVisualMenu={handleOpenClipVisualMenu}
          onApplyTransitionSequence={handleApplyTransitionSequence}
          onPreviewTransitionAtCut={handlePreviewTransitionAtCut}
          audio={currentProject.audio}
          onUpdateSubtitle={handleUpdateSubtitle}
          onDeleteSubtitle={handleDeleteSubtitle}
          onUpdateAudio={handleUpdateAudio}
          onUploadAudio={handleUploadAudio}
          onPreviewBgm={handlePreviewBgm}
          onUpdateSfxEvent={(id, patch) => {
            const nextEvents = (currentProject.sfxEvents ?? []).map((ev) =>
              ev.id === id ? { ...ev, ...patch } : ev
            );
            handleSetSfxEvents(nextEvents);
          }}
          onRemoveSfxEvent={handleRemoveSfxEvent}
          overlays={currentProject.overlays ?? []}
          selectedOverlayId={selectedOverlayId}
          onSelectOverlay={setSelectedOverlayId}
          onUpdateOverlay={handleUpdateOverlay}
          onDeleteOverlay={handleDeleteOverlay}
        />
      </div>

      {activeView === 'matrix' && (
        <MultiPlatformMatrixView
          projects={projects}
          assetsMap={assetsMap}
          mediaCache={mediaCacheRef.current}
          onEditPlatform={(pid) => {
            setActivePlatform(pid);
            setActiveView('editor');
          }}
          onExportPlatform={(pid) => {
            setActivePlatform(pid);
            setExportOpen(true);
          }}
          onOpenCover={(pid) => {
            setIsPlaying(false);
            setCoverModalPlatform(pid);
          }}
        />
      )}

      {activeView === 'media' && (
        <MediaLibraryView
          assets={assets}
          activePlatform={activePlatform}
          mediaCache={mediaCacheRef.current}
          onUploadFiles={handleUploadFiles}
          onInsertAndOpenEditor={(asset) => {
            handleInsertClipToTimeline(asset);
            setActiveView('editor');
          }}
          onDeleteAsset={(assetId) => {
            const target = assets.find((a) => a.id === assetId);
            if (target?.url.startsWith('blob:')) {
              URL.revokeObjectURL(target.url);
            }
            mediaCacheRef.current.delete(assetId);
            void deleteUploadedMediaBlob(assetId);
            setAssets((prev) => prev.filter((a) => a.id !== assetId));
            setSelectedAssetIdsForGen((prev) => prev.filter((id) => id !== assetId));
          }}
          onUpdateAssetTags={(assetId, aiTags) => {
            setAssets((prev) => prev.map((a) => (a.id === assetId ? { ...a, aiTags } : a)));
          }}
        />
      )}

      {exportOpen && (
        <ExportModal
          project={currentProject}
          assetsMap={assetsMap}
          mediaCache={mediaCacheRef.current}
          onClose={() => setExportOpen(false)}
        />
      )}

      {voiceCloneModalOpen && (
        <VoiceCloneModal
          onClose={() => setVoiceCloneModalOpen(false)}
          onSaveProfile={(profile, activateNow) => {
            handleSaveClonedVoice(profile, activateNow);
            if (activateNow) {
              setProjects((prev) => {
                const updated = { ...prev };
                (Object.keys(updated) as PlatformId[]).forEach((pid) => {
                  updated[pid] = {
                    ...updated[pid],
                    audio: {
                      ...updated[pid].audio,
                      voiceoverVoice: profile.baseVoice,
                      activeClonedVoiceId: profile.id,
                    },
                  };
                });
                return updated;
              });
            }
          }}
        />
      )}

      {authModalOpen && (
        <AccessTokenModal
          onClose={() => setAuthModalOpen(false)}
          onAuthenticated={() => {
            const snap = getAuthSnapshot();
            setIsAuthenticated(snap.authenticated);
            setAuthUser(snap.user);
          }}
        />
      )}

      {visualMenuState && visualMenuClip && (
        <ClipVisualContextMenu
          clip={visualMenuClip}
          x={visualMenuState.x}
          y={visualMenuState.y}
          assets={assets}
          defaultEmotion={visualMenuShotEmotion}
          canDelete={currentProject.clips.length > 1}
          onReplaceAsset={handleReplaceClipAsset}
          onReplaceWithFile={handleReplaceClipWithFile}
          onRegenerateEmotionScene={handleRegenerateClipEmotionScene}
          onUpdateClip={handleUpdateClip}
          onPreviewTransitionAtCut={handlePreviewTransitionAtCut}
          onOpenCameraRecord={(clipId) => {
            setIsPlaying(false);
            setCameraRecordClipId(clipId);
          }}
          onDuplicateClip={handleDuplicateClip}
          onDeleteClip={handleDeleteClip}
          onClose={() => setVisualMenuState(null)}
        />
      )}

      {cameraRecordClipId &&
        (() => {
          let clipStart = 0;
          let targetClip: (typeof currentProject.clips)[number] | undefined;
          for (const c of currentProject.clips) {
            if (c.id === cameraRecordClipId) {
              targetClip = c;
              break;
            }
            clipStart += c.duration;
          }
          if (!targetClip) return null;
          const clipEnd = clipStart + targetClip.duration;
          const teleprompterLines = currentProject.subtitles
            .filter(
              (s) => s.startTime < clipEnd - 0.05 && s.startTime + s.duration > clipStart + 0.05
            )
            .map((s) => s.text);
          return (
            <ClipCameraRecordModal
              clip={targetClip}
              teleprompterLines={teleprompterLines}
              onConfirmReplace={handleReplaceClipWithFile}
              onClose={() => setCameraRecordClipId(null)}
            />
          );
        })()}

      {draftsModalOpen && (
        <ProjectDraftsModal
          drafts={projectDrafts}
          activeDraftId={activeDraftId}
          activeProjectName={activeProjectName}
          isAuthenticated={isAuthenticated}
          isSyncingCloud={isSyncingCloud}
          cloudMessage={cloudSyncMessage}
          onClose={() => setDraftsModalOpen(false)}
          onSaveCurrentProject={handleSaveCurrentDraft}
          onCreateNewProject={handleCreateNewProjectSafe}
          onOpenDraft={handleOpenDraft}
          onRenameDraft={handleRenameDraft}
          onDuplicateDraft={handleDuplicateDraft}
          onDeleteDraft={handleDeleteDraft}
          onExportDraftJson={handleExportDraftJson}
          onImportDraftJson={handleImportDraftJson}
          onSyncAllWithCloud={handleSyncAllWithCloud}
          onSyncOneToCloud={handleSyncOneToCloud}
          onOpenAuth={() => {
            setDraftsModalOpen(false);
            setAuthModalOpen(true);
          }}
        />
      )}

      {templatesModalOpen && (
        <StyleTemplatesModal
          customTemplates={customStyleTemplates}
          onClose={() => setTemplatesModalOpen(false)}
          onSaveCurrentAsTemplate={handleSaveStyleTemplate}
          onAddCustomTemplate={handleAddCustomStyleTemplate}
          onRenameCustomTemplate={handleRenameStyleTemplate}
          onApplyTemplate={handleApplyStyleTemplate}
          onDeleteCustomTemplate={handleDeleteStyleTemplate}
        />
      )}

      {coverModalPlatform && projects[coverModalPlatform] && (
        <CoverGeneratorModal
          project={projects[coverModalPlatform]}
          assetsMap={assetsMap}
          mediaCache={mediaCacheRef.current}
          initialTimeSec={coverModalPlatform === activePlatform ? currentTime : 0.4}
          onClose={() => setCoverModalPlatform(null)}
        />
      )}

      {aiModelModalOpen && (
        <AiModelSettingsModal
          config={aiModelConfig}
          onSave={(next) => setAiModelConfig(saveAiModelConfig(next))}
          onReset={() => setAiModelConfig(resetAiModelConfig())}
          onClose={() => setAiModelModalOpen(false)}
        />
      )}

      {shortcutsModalOpen && (
        <ShortcutsHelpModal onClose={() => setShortcutsModalOpen(false)} />
      )}
    </div>
  );
}

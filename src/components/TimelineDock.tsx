import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowLeftToLine,
  ArrowRightToLine,
  ChevronLeft,
  ChevronRight,
  Copy,
  Eye,
  EyeOff,
  Film,
  Flame,
  FlipHorizontal2,
  Gauge,
  Image as ImageIcon,
  Layers,
  Magnet,
  Maximize2,
  Mic,
  Music,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  Type,
  Undo2,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  AudioConfig,
  BgmPreset,
  MediaAsset,
  OverlayItem,
  SfxEvent,
  SfxTriggerCategory,
  SfxType,
  SubtitleSegment,
  TimelineClip,
  TransitionType,
  VoiceoverCue,
} from '../types/studio';
import { decodeVoiceoverWaveformPeaks } from '../utils/audioEngine';
import { generateBgmWaveformBars } from '../utils/jianyingProEngine';
import { formatEditSeconds } from '../client/timeline/editSeconds';
import { LibraryShotNote } from './inspector/LibraryShotNote';
import { computeClipDropSlot } from '../client/timeline/reorderClips';
import {
  computeSubtitleDragResult,
  type SubtitleDragMode,
} from '../client/timeline/subtitleDrag';
import {
  computeMagneticSnapTime,
  snapClipEdgeDuration,
  snapSlicePlacementTime,
  videoRemainSec,
  type MagneticSnapMode,
  type MagneticSnapResult,
} from '../client/timeline/snapBeat';
import { loadStudioPreferences, saveStudioPreferences } from '../client/storage/studioPreferences';
import {
  detectStrongWeakBeats,
  formatTimecode,
  getTotalDuration,
  type BeatStrengthGrid,
} from '../utils/autoEditEngine';
import { SFX_CATALOG, SFX_CATEGORY_LABELS } from '../utils/audioCatalog';
import { useUiText } from '../utils/i18n';
import {
  TRANSITION_CATALOG,
  TRANSITION_DISPLAY_NAMES,
  transitionCategoryName,
  transitionName,
  TRANSITION_SHORT_LABELS,
  VIRAL_TRANSITION_PACKS,
  VIRAL_TRANSITION_PRESETS,
  type TransitionCategory,
} from '../utils/effectsCatalog';
import { TransitionMiniPreview } from './TransitionMiniPreview';
import {
  BgmTrackContextMenu,
  SfxContextMenu,
  SubtitleContextMenu,
} from './TimelineTrackContextMenus';
import {
  getDigitalHumanActionTemplate,
  getDigitalHumanCameraPreset,
  getDigitalHumanEmotionPreset,
} from '../utils/digitalHumanAssets';

interface TimelineDockProps {
  clips: TimelineClip[];
  subtitles: SubtitleSegment[];
  voiceoverCues?: VoiceoverCue[];
  sfxEvents?: SfxEvent[];
  assetsMap: Map<string, MediaAsset>;
  bpm: number;
  bgmPreset?: BgmPreset;
  beatGrid?: BeatStrengthGrid;
  currentTime: number;
  selectedClipId: string | null;
  selectedSubtitleId: string | null;
  selectedVoiceoverCueId?: string | null;
  canUndo: boolean;
  canRedo: boolean;
  hideSubtitles: boolean;
  voiceoverEnabled: boolean;
  bgmMuted: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSplitAtPlayhead: (atTimeSec?: number) => void;
  onTrimClipToPlayhead: (side: 'left' | 'right') => void;
  onFreezeFrameAtPlayhead: () => void;
  onDuplicateSelectedClip: () => void;
  onDeleteSelected: () => void;
  onMoveSelectedClip: (dir: -1 | 1) => void;
  onReorderClip?: (clipId: string, insertBeforeIndex: number) => void;
  onReverseClipOrder: () => void;
  onUpdateClip: (clipId: string, patch: Partial<TimelineClip>) => void;
  onQuickAddSfx: (type: SfxType) => void;
  onToggleHideSubtitles: () => void;
  onToggleVoiceoverEnabled: () => void;
  onToggleBgmMute: () => void;
  onSelectClip: (clipId: string) => void;
  onSelectSubtitle: (subId: string) => void;
  onSelectVoiceoverCue?: (cueId: string | null) => void;
  onUpdateVoiceoverCue?: (cueId: string, patch: Partial<VoiceoverCue>) => void;
  onRemoveVoiceoverCue?: (cueId: string) => void;
  onClearVoiceoverCues?: () => void;
  onPreviewSfx?: (type: SfxType, volume?: number) => void;
  onPreviewVoiceoverCue?: (cue: VoiceoverCue) => void;
  onSeek: (timeSec: number) => void;
  onAddSubtitle: () => void;
  onAddSubtitleAt?: (timeSec: number) => SubtitleSegment | void;
  onSnapToBeat: () => void;
  onOpenClipVisualMenu?: (clipId: string, clientX: number, clientY: number) => void;
  onApplyTransitionSequence?: (
    updates: Array<{ clipId: string; transition: TransitionType }>
  ) => void;
  onPreviewTransitionAtCut?: (targetClipId: string) => void;
  audio?: AudioConfig;
  onUpdateSubtitle?: (subId: string, patch: Partial<SubtitleSegment>) => void;
  onDeleteSubtitle?: (subId: string) => void;
  onUpdateAudio?: (patch: Partial<AudioConfig>) => void;
  onUploadAudio?: (file: File) => void;
  onPreviewBgm?: (preset: BgmPreset, bpm: number, volume?: number) => void;
  onUpdateSfxEvent?: (id: string, patch: Partial<SfxEvent>) => void;
  onRemoveSfxEvent?: (id: string) => void;
  overlays?: OverlayItem[];
  selectedOverlayId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  onUpdateOverlay?: (id: string, patch: Partial<OverlayItem>) => void;
  onDeleteOverlay?: (id: string) => void;
}

const TRANSITION_LABELS = TRANSITION_SHORT_LABELS;

const SPEED_CYCLE = [0.5, 1, 1.25, 1.5, 2];

export function TimelineDock({
  clips,
  subtitles,
  voiceoverCues = [],
  sfxEvents = [],
  assetsMap,
  bpm,
  bgmPreset,
  beatGrid: propBeatGrid,
  currentTime,
  selectedClipId,
  selectedSubtitleId,
  selectedVoiceoverCueId = null,
  canUndo,
  canRedo,
  hideSubtitles,
  voiceoverEnabled,
  bgmMuted,
  onUndo,
  onRedo,
  onSplitAtPlayhead,
  onTrimClipToPlayhead,
  onFreezeFrameAtPlayhead,
  onDuplicateSelectedClip,
  onDeleteSelected,
  onMoveSelectedClip,
  onReorderClip,
  onReverseClipOrder,
  onUpdateClip,
  onQuickAddSfx,
  onToggleHideSubtitles,
  onToggleVoiceoverEnabled,
  onToggleBgmMute,
  onSelectClip,
  onSelectSubtitle,
  onSelectVoiceoverCue,
  onUpdateVoiceoverCue,
  onRemoveVoiceoverCue,
  onClearVoiceoverCues,
  onPreviewSfx,
  onPreviewVoiceoverCue,
  onSeek,
  onAddSubtitle,
  onAddSubtitleAt,
  onSnapToBeat,
  onOpenClipVisualMenu,
  onApplyTransitionSequence,
  onPreviewTransitionAtCut,
  audio,
  onUpdateSubtitle,
  onDeleteSubtitle,
  onUpdateAudio,
  onUploadAudio,
  onPreviewBgm,
  onUpdateSfxEvent,
  onRemoveSfxEvent,
  overlays = [],
  selectedOverlayId = null,
  onSelectOverlay,
  onUpdateOverlay,
  onDeleteOverlay,
}: TimelineDockProps) {
  const { uiLang, tx } = useUiText();
  const trackContainerRef = useRef<HTMLDivElement | null>(null);
  const sfxMenuRef = useRef<HTMLDivElement | null>(null);
  const transitionMenuRef = useRef<HTMLDivElement | null>(null);
  const voiceoverMenuRef = useRef<HTMLDivElement | null>(null);
  const subtitleEmptyMenuRef = useRef<HTMLDivElement | null>(null);
  const voiceoverReplaceInputRef = useRef<HTMLInputElement | null>(null);
  const pendingVoiceoverReplaceCueIdRef = useRef<string | null>(null);
  const [pxPerSecond, setPxPerSecond] = useState<number>(78);
  const [sfxMenuOpen, setSfxMenuOpen] = useState(false);
  const [sfxMenuCat, setSfxMenuCat] = useState<'all' | SfxTriggerCategory>('all');
  const [transitionMenuOpen, setTransitionMenuOpen] = useState(false);
  const [transitionMenuTab, setTransitionMenuTab] = useState<TransitionCategory | 'packs'>('viral');
  const [transitionTargetClipId, setTransitionTargetClipId] = useState<string | null>(null);
  const [voiceoverContextMenu, setVoiceoverContextMenu] = useState<{
    cue: VoiceoverCue;
    x: number;
    y: number;
  } | null>(null);
  const [inlineEditingSubId, setInlineEditingSubId] = useState<string | null>(null);
  const [inlineEditingSubText, setInlineEditingSubText] = useState('');
  const [subtitleContextMenu, setSubtitleContextMenu] = useState<{
    subtitleId: string;
    x: number;
    y: number;
  } | null>(null);
  const [subtitleEmptyMenu, setSubtitleEmptyMenu] = useState<{
    timeSec: number;
    x: number;
    y: number;
  } | null>(null);
  const [bgmContextMenu, setBgmContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [sfxContextMenu, setSfxContextMenu] = useState<{
    eventId: string;
    x: number;
    y: number;
  } | null>(null);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [clipDropSlot, setClipDropSlot] = useState<number | null>(null);

  // Magnetic beat snap mode ('beat' = all AI beats with strong-beat pull, 'strong-beat' = strong downbeats only, 'off' = free)
  const [magneticSnapMode, setMagneticSnapMode] = useState<MagneticSnapMode>(
    () => loadStudioPreferences().magneticSnapMode
  );
  const [lastActiveSnapMode, setLastActiveSnapMode] = useState<Exclude<MagneticSnapMode, 'off'>>(
    () => {
      const saved = loadStudioPreferences().magneticSnapMode;
      return saved === 'off' ? 'beat' : saved;
    }
  );
  const [sliceToolActive, setSliceToolActive] = useState(false);
  const [activeSnapGuide, setActiveSnapGuide] = useState<MagneticSnapResult | null>(null);
  const [isScrubbingRuler, setIsScrubbingRuler] = useState(false);
  const [sliceHover, setSliceHover] = useState<{
    clipId: string;
    timeSec: number;
    canSplit: boolean;
    snap: MagneticSnapResult;
  } | null>(null);

  const [resizingState, setResizingState] = useState<{
    clipId: string;
    clipStart: number;
    startX: number;
    origDuration: number;
    maxDuration: number;
    edge: 'left' | 'right';
  } | null>(null);

  const [subtitleDragState, setSubtitleDragState] = useState<{
    subId: string;
    mode: SubtitleDragMode;
    startX: number;
    origStartTime: number;
    origDuration: number;
    didDrag: boolean;
    liveStartTime: number;
    liveDuration: number;
  } | null>(null);
  const subtitleDragSuppressClickRef = useRef(false);

  const [voiceoverDragState, setVoiceoverDragState] = useState<{
    cueId: string;
    startX: number;
    origStartTime: number;
    duration: number;
    didDrag: boolean;
    liveStartTime: number;
  } | null>(null);
  const voiceoverDragSuppressClickRef = useRef(false);

  const [sfxDragState, setSfxDragState] = useState<{
    eventId: string;
    startX: number;
    origTime: number;
    didDrag: boolean;
    liveTime: number;
  } | null>(null);
  const sfxDragSuppressClickRef = useRef(false);

  const [overlayDragState, setOverlayDragState] = useState<{
    overlayId: string;
    startX: number;
    origStartTime: number;
    duration: number;
    didDrag: boolean;
    liveStartTime: number;
  } | null>(null);
  const overlayDragSuppressClickRef = useRef(false);

  const [voiceWaveformMap, setVoiceWaveformMap] = useState<Record<string, number[]>>({});

  const rawTotalDuration = getTotalDuration(clips);
  const totalDuration = Math.max(8, rawTotalDuration);
  const trackWidth = Math.max(760, Math.ceil(totalDuration * pxPerSecond) + 60);

  const voiceoverWaveformKey = useMemo(
    () => voiceoverCues.map((c) => `${c.id}:${c.audioBase64?.length ?? 0}`).join('|'),
    [voiceoverCues]
  );

  useEffect(() => {
    if (voiceoverCues.length === 0) {
      setVoiceWaveformMap({});
      return;
    }
    let cancelled = false;
    void decodeVoiceoverWaveformPeaks(voiceoverCues, 28)
      .then((peaks) => {
        if (!cancelled) setVoiceWaveformMap(peaks);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [voiceoverWaveformKey]);

  const bgmWaveformBars = useMemo(() => {
    const barCount = Math.min(220, Math.max(48, Math.round(totalDuration * 7)));
    return generateBgmWaveformBars(bpm, totalDuration, barCount);
  }, [bpm, totalDuration]);

  // AI-detected strong/medium/weak beat grid synced to project BPM & BGM meter
  const beatGrid = useMemo(
    () =>
      propBeatGrid ??
      detectStrongWeakBeats({
        durationSec: totalDuration + 4,
        bpm,
        bgmPreset,
      }),
    [propBeatGrid, totalDuration, bpm, bgmPreset]
  );

  // Pre-compute clip start/end bounds for fast magnetic edge & slice snapping
  const clipBounds = useMemo(() => {
    let cursor = 0;
    return clips.map((clip) => {
      const start = Number(cursor.toFixed(2));
      const end = Number((cursor + clip.duration).toFixed(2));
      cursor += clip.duration;
      return { clip, start, end };
    });
  }, [clips]);

  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  const selectedClipIdx = selectedClip ? clips.findIndex((c) => c.id === selectedClip.id) : -1;

  const isMagneticSnapOn = magneticSnapMode !== 'off';

  const toggleMagneticSnap = () => {
    setMagneticSnapMode((prev) => {
      if (prev === 'off') {
        saveStudioPreferences({ magneticSnapMode: lastActiveSnapMode });
        return lastActiveSnapMode;
      }
      setLastActiveSnapMode(prev);
      saveStudioPreferences({ magneticSnapMode: 'off' });
      return 'off';
    });
    setActiveSnapGuide(null);
  };

  const selectMagneticSnapSubmode = (mode: Exclude<MagneticSnapMode, 'off'>) => {
    setLastActiveSnapMode(mode);
    setMagneticSnapMode(mode);
    saveStudioPreferences({ magneticSnapMode: mode });
  };

  // Resolve which clip's incoming cut transition is targeted by the TimelineDock transition picker
  const resolvedTransitionClip =
    (transitionTargetClipId ? clips.find((c) => c.id === transitionTargetClipId) : null) ??
    (selectedClip && selectedClipIdx > 0
      ? selectedClip
      : clips.length > 1
        ? clips[1]
        : selectedClip);
  const resolvedTransitionClipIdx = resolvedTransitionClip
    ? clips.findIndex((c) => c.id === resolvedTransitionClip.id)
    : -1;

  // Keyboard shortcuts: N toggles Magnetic Snap Mode; Escape exits Slice Placement Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'Escape' && sliceToolActive) {
        setSliceToolActive(false);
        setSliceHover(null);
        setActiveSnapGuide(null);
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && (e.key === 'n' || e.key === 'N')) {
        e.preventDefault();
        setMagneticSnapMode((prev) => {
          if (prev === 'off') {
            saveStudioPreferences({ magneticSnapMode: lastActiveSnapMode });
            return lastActiveSnapMode;
          }
          setLastActiveSnapMode(prev);
          saveStudioPreferences({ magneticSnapMode: 'off' });
          return 'off';
        });
        setActiveSnapGuide(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lastActiveSnapMode, sliceToolActive]);

  // Close popovers on outside click
  useEffect(() => {
    if (!sfxMenuOpen && !transitionMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (sfxMenuOpen && sfxMenuRef.current && !sfxMenuRef.current.contains(e.target as Node)) {
        setSfxMenuOpen(false);
      }
      if (
        transitionMenuOpen &&
        transitionMenuRef.current &&
        !transitionMenuRef.current.contains(e.target as Node)
      ) {
        setTransitionMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [sfxMenuOpen, transitionMenuOpen]);

  // Direct edge-drag duration resizing for clips with AI BPM magnetic beat snapping
  useEffect(() => {
    if (!resizingState) return;
    const onMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - resizingState.startX;
      const deltaSec = deltaPx / pxPerSecond;
      const rawDur = resizingState.origDuration + deltaSec;
      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;

      const { durationSec, snap } = snapClipEdgeDuration({
        clipStartSec: resizingState.clipStart,
        rawDurationSec: rawDur,
        beatGrid,
        pxPerSecond,
        mode: effectiveMode,
        minDurationSec: 0.6,
        maxDurationSec: resizingState.maxDuration,
        playheadTimeSec: currentTime,
      });

      setActiveSnapGuide(snap.snapped ? snap : null);
      onUpdateClip(resizingState.clipId, { duration: durationSec });
    };
    const onUp = () => {
      setResizingState(null);
      setActiveSnapGuide(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [resizingState, pxPerSecond, onUpdateClip, beatGrid, magneticSnapMode, currentTime]);

  // Direct edge-trimming & horizontal shifting for subtitle bars
  useEffect(() => {
    if (!subtitleDragState || !onUpdateSubtitle) return;
    const onMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - subtitleDragState.startX;
      if (!subtitleDragState.didDrag && Math.abs(deltaPx) < 4) return;
      const deltaSec = deltaPx / pxPerSecond;
      const result = computeSubtitleDragResult({
        mode: subtitleDragState.mode,
        origStartTime: subtitleDragState.origStartTime,
        origDuration: subtitleDragState.origDuration,
        deltaSec,
        minDuration: 0.4,
        maxEndTime: totalDuration + 4,
      });

      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;
      let finalStart = result.startTime;
      let finalDuration = result.duration;

      if (effectiveMode !== 'off') {
        const edgeTime =
          subtitleDragState.mode === 'right'
            ? result.startTime + result.duration
            : result.startTime;
        const snap = computeMagneticSnapTime({
          rawTimeSec: edgeTime,
          beatGrid,
          playheadTimeSec: currentTime,
          pxPerSecond,
          mode: effectiveMode,
          minTimeSec: 0,
          maxTimeSec: totalDuration + 4,
        });
        setActiveSnapGuide(snap.snapped ? snap : null);
        if (snap.snapped) {
          if (subtitleDragState.mode === 'left') {
            const origEnd = subtitleDragState.origStartTime + subtitleDragState.origDuration;
            const snappedStart = Math.min(origEnd - 0.4, Math.max(0, snap.timeSec));
            finalStart = Number(snappedStart.toFixed(2));
            finalDuration = Number(Math.max(0.4, origEnd - snappedStart).toFixed(2));
          } else if (subtitleDragState.mode === 'right') {
            finalDuration = Number(
              Math.max(0.4, snap.timeSec - subtitleDragState.origStartTime).toFixed(2)
            );
          } else {
            finalStart = Number(Math.max(0, snap.timeSec).toFixed(2));
          }
        }
      } else {
        setActiveSnapGuide(null);
      }

      subtitleDragSuppressClickRef.current = true;
      setSubtitleDragState((prev) =>
        prev
          ? {
              ...prev,
              didDrag: true,
              liveStartTime: finalStart,
              liveDuration: finalDuration,
            }
          : null
      );
      onUpdateSubtitle(subtitleDragState.subId, {
        startTime: finalStart,
        duration: finalDuration,
      });
    };
    const onUp = () => {
      setSubtitleDragState(null);
      setActiveSnapGuide(null);
      window.setTimeout(() => {
        subtitleDragSuppressClickRef.current = false;
      }, 60);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [subtitleDragState, onUpdateSubtitle, pxPerSecond, totalDuration, magneticSnapMode, beatGrid, currentTime]);

  // Direct horizontal drag-to-retime for voiceover cues with magnetic beat snapping
  useEffect(() => {
    if (!voiceoverDragState || !onUpdateVoiceoverCue) return;
    const onMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - voiceoverDragState.startX;
      if (!voiceoverDragState.didDrag && Math.abs(deltaPx) < 4) return;
      const rawStart = Math.max(
        0,
        Math.min(
          Math.max(0, totalDuration + 4 - voiceoverDragState.duration),
          voiceoverDragState.origStartTime + deltaPx / pxPerSecond
        )
      );
      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;
      let nextStart = Number(rawStart.toFixed(2));
      if (effectiveMode !== 'off') {
        const snap = computeMagneticSnapTime({
          rawTimeSec: rawStart,
          beatGrid,
          playheadTimeSec: currentTime,
          pxPerSecond,
          mode: effectiveMode,
          minTimeSec: 0,
          maxTimeSec: Math.max(0, totalDuration + 4 - voiceoverDragState.duration),
        });
        setActiveSnapGuide(snap.snapped ? snap : null);
        if (snap.snapped) {
          nextStart = Number(Math.max(0, snap.timeSec).toFixed(2));
        }
      } else {
        setActiveSnapGuide(null);
      }

      voiceoverDragSuppressClickRef.current = true;
      setVoiceoverDragState((prev) =>
        prev ? { ...prev, didDrag: true, liveStartTime: nextStart } : null
      );
      onUpdateVoiceoverCue(voiceoverDragState.cueId, { startTime: nextStart });
    };
    const onUp = () => {
      setVoiceoverDragState(null);
      setActiveSnapGuide(null);
      window.setTimeout(() => {
        voiceoverDragSuppressClickRef.current = false;
      }, 60);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [voiceoverDragState, onUpdateVoiceoverCue, pxPerSecond, totalDuration, magneticSnapMode, beatGrid, currentTime]);

  // Direct horizontal drag-to-retime for micro SFX chips with magnetic beat snapping
  useEffect(() => {
    if (!sfxDragState || !onUpdateSfxEvent) return;
    const onMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - sfxDragState.startX;
      if (!sfxDragState.didDrag && Math.abs(deltaPx) < 4) return;
      const rawTime = Math.max(
        0,
        Math.min(totalDuration + 2, sfxDragState.origTime + deltaPx / pxPerSecond)
      );
      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;
      let nextTime = Number(rawTime.toFixed(2));
      if (effectiveMode !== 'off') {
        const snap = computeMagneticSnapTime({
          rawTimeSec: rawTime,
          beatGrid,
          playheadTimeSec: currentTime,
          pxPerSecond,
          mode: effectiveMode,
          minTimeSec: 0,
          maxTimeSec: totalDuration + 2,
        });
        setActiveSnapGuide(snap.snapped ? snap : null);
        if (snap.snapped) {
          nextTime = Number(Math.max(0, snap.timeSec).toFixed(2));
        }
      } else {
        setActiveSnapGuide(null);
      }

      sfxDragSuppressClickRef.current = true;
      setSfxDragState((prev) => (prev ? { ...prev, didDrag: true, liveTime: nextTime } : null));
      onUpdateSfxEvent(sfxDragState.eventId, { time: nextTime });
    };
    const onUp = () => {
      setSfxDragState(null);
      setActiveSnapGuide(null);
      window.setTimeout(() => {
        sfxDragSuppressClickRef.current = false;
      }, 60);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [sfxDragState, onUpdateSfxEvent, pxPerSecond, totalDuration, magneticSnapMode, beatGrid, currentTime]);

  // Direct horizontal drag-to-retime for sticker/fancy-text/PiP overlays
  useEffect(() => {
    if (!overlayDragState || !onUpdateOverlay) return;
    const onMove = (e: MouseEvent) => {
      const deltaPx = e.clientX - overlayDragState.startX;
      if (!overlayDragState.didDrag && Math.abs(deltaPx) < 4) return;
      const maxStart = Math.max(0, totalDuration + 2 - overlayDragState.duration);
      const rawStart = Math.max(
        0,
        Math.min(maxStart, overlayDragState.origStartTime + deltaPx / pxPerSecond)
      );
      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;
      let nextStart = Number(rawStart.toFixed(2));
      if (effectiveMode !== 'off') {
        const snap = computeMagneticSnapTime({
          rawTimeSec: rawStart,
          beatGrid,
          playheadTimeSec: currentTime,
          pxPerSecond,
          mode: effectiveMode,
          minTimeSec: 0,
          maxTimeSec: maxStart,
        });
        setActiveSnapGuide(snap.snapped ? snap : null);
        if (snap.snapped) {
          nextStart = Number(Math.max(0, snap.timeSec).toFixed(2));
        }
      } else {
        setActiveSnapGuide(null);
      }

      overlayDragSuppressClickRef.current = true;
      setOverlayDragState((prev) =>
        prev ? { ...prev, didDrag: true, liveStartTime: nextStart } : null
      );
      onUpdateOverlay(overlayDragState.overlayId, { startTime: nextStart });
    };
    const onUp = () => {
      setOverlayDragState(null);
      setActiveSnapGuide(null);
      window.setTimeout(() => {
        overlayDragSuppressClickRef.current = false;
      }, 60);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [overlayDragState, onUpdateOverlay, pxPerSecond, totalDuration, magneticSnapMode, beatGrid, currentTime]);

  const computeTimeFromClientX = (clientX: number): number | null => {
    const el = trackContainerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft;
    return Math.max(0, Math.min(totalDuration, x / pxPerSecond));
  };

  const handleRulerSeek = (clientX: number, altKey = false, showGuide = false) => {
    const rawSec = computeTimeFromClientX(clientX);
    if (rawSec === null) return;
    const effectiveMode: MagneticSnapMode = altKey ? 'off' : magneticSnapMode;
    const snap = computeMagneticSnapTime({
      rawTimeSec: rawSec,
      beatGrid,
      pxPerSecond,
      mode: effectiveMode,
      minTimeSec: 0,
      maxTimeSec: totalDuration,
      excludePlayhead: true,
    });
    if (showGuide) {
      setActiveSnapGuide(snap.snapped ? snap : null);
    }
    onSeek(snap.timeSec);
  };

  // Smooth magnetic ruler scrubbing when dragging along the time ruler
  useEffect(() => {
    if (!isScrubbingRuler) return;
    const onMove = (e: MouseEvent) => {
      handleRulerSeek(e.clientX, e.altKey, true);
    };
    const onUp = () => {
      setIsScrubbingRuler(false);
      setActiveSnapGuide(null);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  });

  // Toolbar Split button: magnetically snaps split point to nearby beat if snap mode is ON
  const handleSplitAction = () => {
    if (clips.length === 0) return;
    if (!isMagneticSnapOn) {
      onSplitAtPlayhead();
      return;
    }
    const targetBound = clipBounds.find(
      (b) => currentTime >= b.start && currentTime < b.end
    );
    if (!targetBound) {
      onSplitAtPlayhead();
      return;
    }
    const sliced = snapSlicePlacementTime({
      rawTimeSec: currentTime,
      clipStartSec: targetBound.start,
      clipDurationSec: targetBound.clip.duration,
      beatGrid,
      pxPerSecond,
      mode: magneticSnapMode,
    });
    if (sliced.canSplit) {
      onSplitAtPlayhead(sliced.timeSec);
    } else {
      onSplitAtPlayhead();
    }
  };

  const handleFitZoom = () => {
    const el = trackContainerRef.current;
    if (!el || totalDuration <= 0) {
      setPxPerSecond(78);
      return;
    }
    const available = Math.max(420, el.clientWidth - 48);
    const ideal = Math.max(36, Math.min(150, Math.round(available / totalDuration)));
    setPxPerSecond(ideal);
  };

  const handleCycleSpeed = () => {
    if (!selectedClip) return;
    const cur = selectedClip.speed || 1;
    const idx = SPEED_CYCLE.findIndex((s) => Math.abs(s - cur) < 0.05);
    const next = SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length];
    onUpdateClip(selectedClip.id, { speed: next });
  };

  // Visible beat grid markers from AI strong/weak beat detection
  const visibleBeats = useMemo(
    () => beatGrid.beats.filter((b) => b.timeSec >= 0 && b.timeSec <= totalDuration + 0.05),
    [beatGrid.beats, totalDuration]
  );

  const formatSnapBadgeLabel = (snap: MagneticSnapResult): string => {
    if (snap.targetKind === 'playhead') {
      return `播放头 · ${formatEditSeconds(snap.timeSec)}s`;
    }
    const barLabel =
      typeof snap.barIndex === 'number' && typeof snap.beatInBar === 'number'
        ? `${snap.barIndex + 1}.${snap.beatInBar + 1}`
        : '';
    if (snap.targetKind === 'strong-beat') {
      return `重拍 ${barLabel} · ${formatEditSeconds(snap.timeSec)}s`;
    }
    if (snap.targetKind === 'medium-beat') {
      return `次强 ${barLabel} · ${formatEditSeconds(snap.timeSec)}s`;
    }
    return `节拍 ${barLabel} · ${formatEditSeconds(snap.timeSec)}s`;
  };

  let clipCursor = 0;
  const filteredQuickSfx =
    sfxMenuCat === 'all'
      ? SFX_CATALOG
      : SFX_CATALOG.filter((item) => item.defaultCategory === sfxMenuCat);

  const filteredTransitions =
    transitionMenuTab === 'viral'
      ? VIRAL_TRANSITION_PRESETS
      : transitionMenuTab === 'packs'
        ? []
        : TRANSITION_CATALOG.filter((item) => item.category === transitionMenuTab);

  const handleApplyTransitionChoice = (tr: TransitionType) => {
    if (!resolvedTransitionClip) return;
    onUpdateClip(resolvedTransitionClip.id, { transition: tr });
    onSelectClip(resolvedTransitionClip.id);
    if (onPreviewTransitionAtCut && resolvedTransitionClipIdx > 0) {
      onPreviewTransitionAtCut(resolvedTransitionClip.id);
    }
  };

  const handleApplyTransitionToAllCuts = (tr: TransitionType) => {
    if (clips.length < 2) return;
    const updates = clips.slice(1).map((c) => ({ clipId: c.id, transition: tr }));
    if (onApplyTransitionSequence) {
      onApplyTransitionSequence(updates);
    } else {
      updates.forEach((u) => onUpdateClip(u.clipId, { transition: u.transition }));
    }
    if (onPreviewTransitionAtCut && clips[1]) {
      onPreviewTransitionAtCut(clips[1].id);
    }
    setTransitionMenuOpen(false);
  };

  const handleApplyViralPack = (sequence: TransitionType[]) => {
    if (clips.length < 2 || sequence.length === 0) return;
    const updates = clips.slice(1).map((c, idx) => ({
      clipId: c.id,
      transition: sequence[idx % sequence.length],
    }));
    if (onApplyTransitionSequence) {
      onApplyTransitionSequence(updates);
    } else {
      updates.forEach((u) => onUpdateClip(u.clipId, { transition: u.transition }));
    }
    if (onPreviewTransitionAtCut && clips[1]) {
      onPreviewTransitionAtCut(clips[1].id);
    }
    setTransitionMenuOpen(false);
  };

  useEffect(() => {
    if (!voiceoverContextMenu && !subtitleEmptyMenu) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        voiceoverContextMenu &&
        voiceoverMenuRef.current &&
        !voiceoverMenuRef.current.contains(e.target as Node)
      ) {
        setVoiceoverContextMenu(null);
      }
      if (
        subtitleEmptyMenu &&
        subtitleEmptyMenuRef.current &&
        !subtitleEmptyMenuRef.current.contains(e.target as Node)
      ) {
        setSubtitleEmptyMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setVoiceoverContextMenu(null);
        setSubtitleEmptyMenu(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [voiceoverContextMenu, subtitleEmptyMenu]);

  const handleVoiceoverAudioFileSelected = (file: File | undefined) => {
    const targetCueId = pendingVoiceoverReplaceCueIdRef.current;
    pendingVoiceoverReplaceCueIdRef.current = null;
    if (!file || !targetCueId || !onUpdateVoiceoverCue) return;

    const existingCue = voiceoverCues.find((c) => c.id === targetCueId);
    const cleanName = file.name.replace(/\.[^.]+$/, '').slice(0, 28) || '本地音频';
    const mimeType = file.type || 'audio/mpeg';

    const readBase64 = new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(reader.error ?? new Error('读取音频文件失败'));
      reader.readAsDataURL(file);
    });

    const probeDuration = new Promise<number | undefined>((resolve) => {
      const objectUrl = URL.createObjectURL(file);
      const probe = new Audio();
      probe.preload = 'metadata';
      let settled = false;
      const finish = (dur?: number) => {
        if (settled) return;
        settled = true;
        probe.onloadedmetadata = null;
        probe.onerror = null;
        URL.revokeObjectURL(objectUrl);
        resolve(dur);
      };
      probe.onloadedmetadata = () => finish(probe.duration);
      probe.onerror = () => finish(undefined);
      probe.src = objectUrl;
      window.setTimeout(() => finish(undefined), 1800);
    });

    void Promise.all([readBase64, probeDuration])
      .then(([audioBase64, measuredDur]) => {
        if (!audioBase64) return;
        const nextDuration =
          typeof measuredDur === 'number' && Number.isFinite(measuredDur) && measuredDur >= 0.3
            ? Number(Math.min(30, measuredDur).toFixed(2))
            : existingCue?.duration ?? 2.5;
        onUpdateVoiceoverCue(targetCueId, {
          audioBase64,
          mimeType,
          duration: nextDuration,
          audioDurationSec: nextDuration,
          source: 'upload',
          clonedVoiceName: cleanName,
        });
      })
      .catch(() => {
        // Ignore unreadable local audio file
      });
  };

  const canDeleteNow =
    Boolean(selectedVoiceoverCueId) ||
    Boolean(selectedSubtitleId) ||
    (Boolean(selectedClip) && clips.length > 1);

  return (
    <section
      className={`${
        overlays.length > 0 ? 'h-[294px]' : 'h-[264px]'
      } shrink-0 border-t border-zinc-800/90 bg-[#0E1015] flex flex-col transition-[height] duration-150`}
    >
      {/* CapCut / Jianying-style NLE Editing Toolbar */}
      <div className="h-10 px-3 border-b border-zinc-800/80 flex items-center justify-between gap-2 bg-[#11141B] overflow-visible">
        <div className="flex items-center gap-1 flex-wrap min-w-0">
          {/* Undo / Redo */}
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            title={tx('撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)')}
            className="p-1.5 rounded hover:bg-zinc-800 disabled:opacity-35 text-zinc-200 transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={tx('重做 (Ctrl+Shift+Z)', 'Redo (Ctrl+Shift+Z)')}
            className="p-1.5 rounded hover:bg-zinc-800 disabled:opacity-35 text-zinc-200 transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-zinc-800 mx-1" aria-hidden="true" />

          {/* Split / Razor Slice Placement / Trim Left / Trim Right */}
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={handleSplitAction}
            title={
              isMagneticSnapOn
                ? tx('在播放头位置分割片段（自动磁力吸附附近节拍点，快捷键 B）', 'Split at the playhead and snap to the beat (B)')
                : tx('在播放头位置分割片段 (快捷键 B)', 'Split at the playhead (B)')
            }
            className="px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 disabled:opacity-40 text-[11px] font-medium text-zinc-100 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <Scissors className="w-3.5 h-3.5 text-rose-400" />
            <span>{tx('分割', 'Split')}</span>
          </button>
          <button
            type="button"
            disabled={clips.length === 0}
            aria-pressed={sliceToolActive}
            onClick={() => {
              setSliceToolActive((active) => !active);
              setSliceHover(null);
              setActiveSnapGuide(null);
            }}
            title={
              sliceToolActive
                ? '退出切片放置模式 (Esc)'
                : '开启切片放置模式：鼠标悬停视频片段预览节拍切点，点击直接精准下刀'
            }
            className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
              sliceToolActive
                ? 'bg-rose-600 text-white border border-rose-400/70'
                : 'bg-zinc-800/70 hover:bg-zinc-700 text-zinc-300 hover:text-white border border-transparent'
            }`}
          >
            <Scissors className="w-3 h-3" />
            <span>{sliceToolActive ? tx('切片中', 'Slicing') : tx('切片', 'Slice')}</span>
          </button>
          {onOpenClipVisualMenu && (
            <button
              type="button"
              disabled={!selectedClip}
              onClick={(e) => {
                if (!selectedClip) return;
                const rect = e.currentTarget.getBoundingClientRect();
                onOpenClipVisualMenu(selectedClip.id, rect.left, rect.top);
              }}
              title="更换当前选中片段配图（也可直接右键任意镜头换图）"
              className="px-2 py-1 rounded bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/45 disabled:opacity-40 text-[11px] font-medium text-emerald-200 flex items-center gap-1 transition-colors whitespace-nowrap"
            >
              <ImageIcon className="w-3.5 h-3.5 text-emerald-400" />
              <span>{tx('换图', 'Swap')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={() => onTrimClipToPlayhead('left')}
            title="删除播放头左侧片段（裁剪入点）"
            className="px-1.5 py-1 rounded hover:bg-zinc-800 disabled:opacity-40 text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ArrowLeftToLine className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{tx('裁左', 'Trim L')}</span>
          </button>
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={() => onTrimClipToPlayhead('right')}
            title="删除播放头右侧片段（裁剪出点）"
            className="px-1.5 py-1 rounded hover:bg-zinc-800 disabled:opacity-40 text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ArrowRightToLine className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">{tx('裁右', 'Trim R')}</span>
          </button>

          <span className="w-px h-4 bg-zinc-800 mx-1" aria-hidden="true" />

          {/* Duplicate / Delete / Reorder */}
          <button
            type="button"
            disabled={!selectedClip}
            onClick={onDuplicateSelectedClip}
            title="复制选中片段"
            className="p-1.5 rounded hover:bg-zinc-800 disabled:opacity-35 text-zinc-300 hover:text-white transition-colors"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canDeleteNow}
            onClick={onDeleteSelected}
            title="删除选中片段、字幕或配音 (Delete)"
            className="p-1.5 rounded hover:bg-red-900/50 disabled:opacity-35 text-zinc-300 hover:text-red-200 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!selectedClip || selectedClipIdx <= 0}
            onClick={() => onMoveSelectedClip(-1)}
            title="片段左移"
            className="p-1 rounded hover:bg-zinc-800 disabled:opacity-35 text-zinc-300 hover:text-white transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!selectedClip || selectedClipIdx < 0 || selectedClipIdx >= clips.length - 1}
            onClick={() => onMoveSelectedClip(1)}
            title="片段右移"
            className="p-1 rounded hover:bg-zinc-800 disabled:opacity-35 text-zinc-300 hover:text-white transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <span className="w-px h-4 bg-zinc-800 mx-1" aria-hidden="true" />

          {/* Freeze / Mirror / Rotate / Speed / Reverse */}
          <button
            type="button"
            disabled={clips.length === 0}
            onClick={onFreezeFrameAtPlayhead}
            title="在当前播放头插入 2 秒定格画面"
            className="px-2 py-1 rounded hover:bg-zinc-800 disabled:opacity-40 text-[11px] text-zinc-300 hover:text-amber-200 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Snowflake className="w-3.5 h-3.5 text-amber-400" />
            <span>{tx('定格', 'Freeze')}</span>
          </button>
          <button
            type="button"
            disabled={!selectedClip}
            onClick={() => selectedClip && onUpdateClip(selectedClip.id, { flipH: !selectedClip.flipH })}
            title="水平镜像翻转选中片段"
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
              selectedClip?.flipH
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : 'hover:bg-zinc-800 text-zinc-300 hover:text-white'
            }`}
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
            <span>{tx('镜像', 'Flip')}</span>
          </button>
          <button
            type="button"
            disabled={!selectedClip}
            onClick={() =>
              selectedClip &&
              onUpdateClip(selectedClip.id, { rotation: ((selectedClip.rotation ?? 0) + 90) % 360 })
            }
            title="顺时针旋转 90°"
            className={`px-2 py-1 rounded text-[11px] flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
              (selectedClip?.rotation ?? 0) !== 0
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : 'hover:bg-zinc-800 text-zinc-300 hover:text-white'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>{(selectedClip?.rotation ?? 0) ? `${selectedClip?.rotation}°` : tx('旋转', 'Rotate')}</span>
          </button>
          <button
            type="button"
            disabled={!selectedClip}
            onClick={handleCycleSpeed}
            title="切换选中片段倍速 (0.5x / 1x / 1.25x / 1.5x / 2x)"
            className={`px-2 py-1 rounded text-[11px] font-mono-nums flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
              selectedClip && selectedClip.speed !== 1
                ? 'bg-rose-500/20 text-rose-200 border border-rose-500/40'
                : 'hover:bg-zinc-800 text-zinc-300 hover:text-white'
            }`}
          >
            <Gauge className="w-3.5 h-3.5" />
            <span>{(selectedClip?.speed ?? 1)}x</span>
          </button>
          <button
            type="button"
            disabled={clips.length < 2}
            onClick={onReverseClipOrder}
            title="一键倒序排列所有镜头"
            className="px-1.5 py-1 rounded hover:bg-zinc-800 disabled:opacity-35 text-[11px] text-zinc-300 hover:text-white flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <ArrowLeftRight className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">{tx('倒序', 'Reverse')}</span>
          </button>

          <span className="w-px h-4 bg-zinc-800 mx-1" aria-hidden="true" />

          {/* Quick Insert Subtitle / Quick Insert SFX / Beat Snap */}
          <button
            type="button"
            onClick={onAddSubtitle}
            title="在当前播放头插入一条字幕"
            className="px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center gap-1 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3 h-3" />
            <span>{tx('插字幕', 'Caption')}</span>
          </button>

          <div ref={sfxMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setSfxMenuOpen((o) => !o)}
              title="在播放头快捷插入 18 种免费音效"
              className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
                sfxMenuOpen
                  ? 'bg-cyan-600 text-white'
                  : 'bg-zinc-800/80 hover:bg-zinc-700 text-cyan-200'
              }`}
            >
              <Volume2 className="w-3 h-3" />
              <span>{tx('插音效', 'SFX')}</span>
            </button>

            {sfxMenuOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-[310px] rounded-xl border border-zinc-700 bg-[#131722] shadow-2xl p-2.5 z-50 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-zinc-100">
                    在 {currentTime.toFixed(1)}s 插入免费音效
                  </span>
                  <span className="text-[10px] text-zinc-400">共 18 种</span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {(
                    [
                      { id: 'all', label: '全部' },
                      { id: 'transition', label: SFX_CATEGORY_LABELS.transition },
                      { id: 'subtitle', label: SFX_CATEGORY_LABELS.subtitle },
                      { id: 'action', label: SFX_CATEGORY_LABELS.action },
                      { id: 'hook', label: SFX_CATEGORY_LABELS.hook },
                    ] as Array<{ id: 'all' | SfxTriggerCategory; label: string }>
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSfxMenuCat(cat.id)}
                      className={`px-2 py-0.5 rounded text-[10px] border transition-colors ${
                        sfxMenuCat === cat.id
                          ? 'border-cyan-500/60 bg-cyan-500/20 text-cyan-200'
                          : 'border-zinc-800 bg-[#0B0D10] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-1 max-h-48 overflow-y-auto pr-0.5">
                  {filteredQuickSfx.map((item) => (
                    <button
                      key={item.type}
                      type="button"
                      onClick={() => {
                        onQuickAddSfx(item.type);
                        setSfxMenuOpen(false);
                      }}
                      className="px-2 py-1.5 rounded-md border border-zinc-800 bg-[#0B0D10] hover:border-cyan-500/60 hover:bg-cyan-950/30 text-left text-[11px] text-zinc-200 flex items-center justify-between gap-1 transition-colors"
                    >
                      <span className="truncate">{item.shortTag}</span>
                      <Plus className="w-3 h-3 text-cyan-400 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Viral Transition Library Picker */}
          <div ref={transitionMenuRef} className="relative">
            <button
              type="button"
              disabled={clips.length < 2}
              onClick={() => {
                setSfxMenuOpen(false);
                if (!transitionMenuOpen) {
                  setTransitionTargetClipId(
                    selectedClip && selectedClipIdx > 0
                      ? selectedClip.id
                      : clips[1]?.id ?? null
                  );
                }
                setTransitionMenuOpen((o) => !o);
              }}
              title="爆款短视频转场预设库（运镜模糊 / 快速拉伸 / 故障叠化 / 分屏擦除等）"
              className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap disabled:opacity-40 ${
                transitionMenuOpen
                  ? 'bg-rose-600 text-white'
                  : 'bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-200'
              }`}
            >
              <Zap className="w-3 h-3 text-rose-400" />
              <span>
                {tx('转场', 'Transition')}
                {resolvedTransitionClip && resolvedTransitionClip.transition !== 'cut'
                  ? `·${transitionName(resolvedTransitionClip.transition, uiLang, true)}`
                  : ''}
              </span>
            </button>

            {transitionMenuOpen && (
              <div className="absolute bottom-full left-0 mb-2 w-[372px] rounded-xl border border-zinc-700/90 bg-[#131722] shadow-2xl p-3 z-50 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Flame className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                    <span className="text-xs font-semibold text-zinc-100 truncate">
                      {tx('爆款转场预设库', 'Transition library')}
                    </span>
                    {resolvedTransitionClip && resolvedTransitionClipIdx > 0 && (
                      <span className="text-[10px] font-mono-nums text-zinc-400 shrink-0">
                        切点 #{resolvedTransitionClipIdx} → #{resolvedTransitionClipIdx + 1}
                      </span>
                    )}
                  </div>
                  {resolvedTransitionClip && (
                    <span className="text-[10px] font-medium text-rose-300 shrink-0">
                      {tx('当前：', 'Now: ')}{transitionName(resolvedTransitionClip.transition, uiLang)}
                    </span>
                  )}
                </div>

                {/* Category Tabs */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {(
                    [
                      { id: 'viral', label: `${transitionCategoryName('viral', uiLang)} (${VIRAL_TRANSITION_PRESETS.length})` },
                      { id: 'packs', label: tx('整轨套餐', 'Packs') },
                      { id: 'rhythm', label: transitionCategoryName('rhythm', uiLang) },
                      { id: 'film-light', label: transitionCategoryName('film-light', uiLang) },
                      { id: 'creative-mask', label: transitionCategoryName('creative-mask', uiLang) },
                      { id: 'basic', label: transitionCategoryName('basic', uiLang) },
                    ] as Array<{ id: TransitionCategory | 'packs'; label: string }>
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setTransitionMenuTab(tab.id)}
                      className={`px-2 py-1 rounded text-[10px] font-medium border shrink-0 transition-colors ${
                        transitionMenuTab === tab.id
                          ? 'border-rose-500/70 bg-rose-500/20 text-rose-100'
                          : 'border-zinc-800 bg-[#0B0D10] text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {transitionMenuTab === 'packs' ? (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-0.5">
                    {VIRAL_TRANSITION_PACKS.map((pack) => (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => handleApplyViralPack(pack.sequence)}
                        className="w-full rounded-lg border border-zinc-800 bg-[#0B0D10] hover:border-rose-500/60 hover:bg-rose-950/20 p-2.5 text-left transition-colors flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-zinc-100">{pack.label}</div>
                          <div className="text-[10px] text-zinc-400 mt-0.5 truncate">{pack.desc}</div>
                        </div>
                        <span className="px-2 py-1 rounded bg-rose-600/20 border border-rose-500/40 text-[10px] font-medium text-rose-200 shrink-0">
                          一键套用
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5 max-h-60 overflow-y-auto pr-0.5">
                    {filteredTransitions.map((item) => {
                      const isActive = resolvedTransitionClip?.transition === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          title={item.hint}
                          onClick={() => handleApplyTransitionChoice(item.id)}
                          className={`p-1.5 rounded-lg border text-center transition-colors flex flex-col items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
                            isActive
                              ? 'border-rose-500 bg-rose-500/15 text-rose-100'
                              : 'border-zinc-800 bg-[#0B0D10] text-zinc-300 hover:border-zinc-600 hover:text-white'
                          }`}
                        >
                          <TransitionMiniPreview type={item.id} active={isActive} />
                          <div className="w-full flex items-center justify-center gap-1">
                            <span className="text-[10px] font-medium truncate">
                              {transitionName(item.id, uiLang)}
                            </span>
                            {item.viralBadge === '爆款' && (
                              <span className="w-1.5 h-1.5 rounded-full bg-rose-400 shrink-0" />
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Quick Bottom Actions */}
                {resolvedTransitionClip && (
                  <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleApplyTransitionToAllCuts(resolvedTransitionClip.transition)
                      }
                      className="flex-1 py-1.5 px-2 rounded-md border border-zinc-800 bg-[#0B0D10] hover:bg-zinc-900 hover:border-zinc-700 text-[10px] font-medium text-zinc-200 flex items-center justify-center gap-1 transition-colors"
                    >
                      <Layers className="w-3 h-3 text-zinc-400 shrink-0" />
                      <span className="truncate">
                        「{TRANSITION_DISPLAY_NAMES[resolvedTransitionClip.transition]}」应用到全部切点
                      </span>
                    </button>
                    {onPreviewTransitionAtCut && resolvedTransitionClipIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => onPreviewTransitionAtCut(resolvedTransitionClip.id)}
                        className="py-1.5 px-2.5 rounded-md bg-rose-600 hover:bg-rose-500 text-[10px] font-semibold text-white flex items-center gap-1 shrink-0 transition-colors"
                      >
                        <Play className="w-2.5 h-2.5" />
                        <span>预览</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onSnapToBeat}
            title="一键将所有镜头切点对齐音乐节拍"
            className="px-2 py-1 rounded bg-zinc-800/80 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3 h-3 text-rose-400" />
            <span>{tx('卡点对齐', 'Snap beats')}</span>
          </button>

          {/* Magnetic Beat Snap Mode Control */}
          <div className="flex items-center rounded bg-[#0B0D10] border border-zinc-800/90 p-0.5 shrink-0">
            <button
              type="button"
              aria-pressed={isMagneticSnapOn}
              onClick={toggleMagneticSnap}
              title={`磁力吸附模式 (快捷键 N)：拖动剪辑边缘或放置切片时自动吸附到 ${bpm} BPM 节拍点；操作时按住 Alt 临时自由微调`}
              className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                magneticSnapMode === 'strong-beat'
                  ? 'bg-amber-500/20 text-amber-200'
                  : magneticSnapMode === 'beat'
                    ? 'bg-rose-500/20 text-rose-200'
                    : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/70'
              }`}
            >
              <Magnet
                className={`w-3 h-3 shrink-0 ${
                  magneticSnapMode === 'strong-beat'
                    ? 'text-amber-400'
                    : magneticSnapMode === 'beat'
                      ? 'text-rose-400'
                      : 'text-zinc-500'
                }`}
              />
              <span>{isMagneticSnapOn ? tx('吸附开', 'Snap on') : tx('吸附关', 'Snap off')}</span>
            </button>
            {isMagneticSnapOn && (
              <div
                className="flex items-center border-l border-zinc-800 ml-0.5 pl-0.5 gap-0.5"
                role="group"
                aria-label="节拍吸附精度"
              >
                <button
                  type="button"
                  aria-pressed={magneticSnapMode === 'beat'}
                  onClick={() => selectMagneticSnapSubmode('beat')}
                  title="吸附到全部 AI 节拍点（重拍吸力更强）"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    magneticSnapMode === 'beat'
                      ? 'bg-zinc-700/90 text-zinc-100'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tx('全拍', 'All')}
                </button>
                <button
                  type="button"
                  aria-pressed={magneticSnapMode === 'strong-beat'}
                  onClick={() => selectMagneticSnapSubmode('strong-beat')}
                  title="仅吸附到小节重拍，适合高燃重鼓点卡点"
                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    magneticSnapMode === 'strong-beat'
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tx('重拍', 'Down')}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Group: Duration Info + Timeline Zoom */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden lg:inline text-[11px] font-mono-nums text-zinc-400 whitespace-nowrap">
            {formatTimecode(rawTotalDuration)} · {bpm} BPM
          </span>
          <div className="flex items-center gap-1 bg-[#0B0D10] border border-zinc-800 rounded-md px-1.5 py-0.5">
            <button
              type="button"
              onClick={() => setPxPerSecond((z) => Math.max(36, z - 14))}
              title="缩小时间轴"
              className="p-0.5 text-zinc-400 hover:text-white transition-colors"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              aria-label="时间轴缩放"
              min={36}
              max={150}
              step={2}
              value={pxPerSecond}
              onChange={(e) => setPxPerSecond(Number(e.target.value))}
              className="w-16 accent-rose-500"
            />
            <button
              type="button"
              onClick={() => setPxPerSecond((z) => Math.min(150, z + 14))}
              title="放大时间轴"
              className="p-0.5 text-zinc-400 hover:text-white transition-colors"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleFitZoom}
              title="时间轴自适应全览"
              className="p-0.5 text-zinc-400 hover:text-white transition-colors border-l border-zinc-800 pl-1"
            >
              <Maximize2 className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* Tracks Layout */}
      <div className="flex-1 flex min-h-0">
        {/* Left Track Headers with Mute / Visibility Toggles */}
        <div className="w-28 shrink-0 border-r border-zinc-800/80 bg-[#101319] flex flex-col">
          <div className="h-6 border-b border-zinc-800/70 px-2.5 flex items-center text-[10px] font-mono-nums text-zinc-500">
            TIMECODE
          </div>
          <div className="h-[64px] border-b border-zinc-800/60 px-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
            <span className="flex items-center gap-1.5 min-w-0">
              <Film className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">{tx('视频轨', 'Video')}</span>
            </span>
            <span className="text-[10px] font-mono-nums text-zinc-500">{clips.length}</span>
          </div>
          {overlays.length > 0 && (
            <div className="h-[30px] border-b border-zinc-800/60 px-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-amber-300">
              <span className="flex items-center gap-1.5 min-w-0">
                <Layers className="w-3 h-3 text-amber-400 shrink-0" />
                <span className="truncate">贴片·PiP</span>
              </span>
              <span className="text-[10px] font-mono-nums text-amber-400/80">{overlays.length}</span>
            </div>
          )}
          <div className="h-[46px] border-b border-zinc-800/60 px-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
            <span className="flex items-center gap-1.5 min-w-0">
              <Type className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">{tx('字幕轨', 'Captions')}</span>
            </span>
            <button
              type="button"
              onClick={onToggleHideSubtitles}
              title={hideSubtitles ? '显示画面字幕' : '隐藏画面字幕'}
              className={`p-1 rounded transition-colors ${
                hideSubtitles ? 'text-amber-400 bg-amber-950/50' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {hideSubtitles ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            </button>
          </div>
          <div className="h-[34px] border-b border-zinc-800/60 px-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
            <span className="flex items-center gap-1.5 min-w-0">
              <Mic className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">{tx('配音轨', 'Voice')}</span>
            </span>
            <div className="flex items-center gap-0.5 shrink-0">
              {voiceoverCues.length > 0 && onClearVoiceoverCues && (
                <button
                  type="button"
                  onClick={() => {
                    setVoiceoverContextMenu(null);
                    onClearVoiceoverCues();
                  }}
                  title="清空全部配音轨"
                  aria-label="清空全部配音轨"
                  className="p-1 rounded text-zinc-500 hover:text-red-300 hover:bg-red-950/50 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleVoiceoverEnabled}
                title={voiceoverEnabled ? '静音配音轨' : '开启配音轨'}
                className={`p-1 rounded transition-colors ${
                  !voiceoverEnabled ? 'text-rose-400 bg-rose-950/50' : 'text-zinc-500 hover:text-zinc-200'
                }`}
              >
                {voiceoverEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
              </button>
            </div>
          </div>
          <div className="flex-1 px-2.5 flex items-center justify-between gap-1 text-[11px] font-medium text-zinc-300">
            <span className="flex items-center gap-1.5 min-w-0">
              <Music className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <span className="truncate">{tx('音效·配乐', 'SFX · Music')}</span>
            </span>
            <button
              type="button"
              onClick={onToggleBgmMute}
              title={bgmMuted ? '恢复配乐声音' : '静音背景配乐'}
              className={`p-1 rounded transition-colors ${
                bgmMuted ? 'text-rose-400 bg-rose-950/50' : 'text-zinc-500 hover:text-zinc-200'
              }`}
            >
              {bgmMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
            </button>
          </div>
        </div>

        {/* Scrollable Track Area */}
        <div
          ref={trackContainerRef}
          className="flex-1 overflow-x-auto overflow-y-hidden relative select-none"
        >
          <div
            className="relative h-full"
            style={{ width: `${trackWidth}px` }}
            onMouseDown={(e) => {
              if ((e.target as HTMLElement).dataset.ruler === 'true') {
                setIsScrubbingRuler(true);
                handleRulerSeek(e.clientX, e.altKey, true);
              }
            }}
          >
            {/* Full-Height Subtle Magnetic Beat Gridlines when Snap Mode is ON */}
            {isMagneticSnapOn && (
              <div className="absolute inset-0 pointer-events-none z-0">
                {visibleBeats.map((beat) => {
                  if (magneticSnapMode === 'strong-beat' && beat.level !== 'strong') {
                    return null;
                  }
                  const lineTone =
                    beat.level === 'strong'
                      ? magneticSnapMode === 'strong-beat'
                        ? 'bg-amber-400/25'
                        : 'bg-amber-400/18'
                      : beat.level === 'medium'
                        ? 'bg-rose-400/10'
                        : 'bg-zinc-700/20';
                  return (
                    <div
                      key={`grid-${beat.index}`}
                      className={`absolute top-6 bottom-0 w-px ${lineTone}`}
                      style={{ left: `${beat.timeSec * pxPerSecond}px` }}
                    />
                  );
                })}
              </div>
            )}

            {/* Time Ruler */}
            <div
              data-ruler="true"
              className="h-6 border-b border-zinc-800/80 bg-[#0C0E13] relative cursor-pointer"
              onClick={(e) => handleRulerSeek(e.clientX, e.altKey, false)}
            >
              {Array.from({ length: Math.ceil(totalDuration) + 1 }).map((_, sec) => (
                <div
                  key={sec}
                  data-ruler="true"
                  className="absolute top-0 bottom-0 border-l border-zinc-800 pl-1 text-[10px] font-mono-nums text-zinc-500 flex items-center pointer-events-none"
                  style={{ left: `${sec * pxPerSecond}px` }}
                >
                  {sec}s
                </div>
              ))}
              {/* Downbeat & Beat Ticks along bottom of Time Ruler */}
              {isMagneticSnapOn &&
                visibleBeats.map((beat) => {
                  if (magneticSnapMode === 'strong-beat' && beat.level !== 'strong') return null;
                  return (
                    <div
                      key={`ruler-beat-${beat.index}`}
                      className={`absolute bottom-0 pointer-events-none ${
                        beat.level === 'strong'
                          ? 'w-[2px] h-2 bg-amber-400/80'
                          : beat.level === 'medium'
                            ? 'w-px h-1.5 bg-rose-400/55'
                            : 'w-px h-1 bg-zinc-600/70'
                      }`}
                      style={{ left: `${beat.timeSec * pxPerSecond}px` }}
                    />
                  );
                })}
            </div>

            {/* Video Clips Track (with magnetic left/right edge drag handles, drag-to-reorder & direct slice placement) */}
            <div
              className={`h-[64px] border-b border-zinc-800/60 relative flex items-center px-0 ${
                sliceToolActive ? 'cursor-crosshair' : ''
              }`}
              onDragOver={(e) => {
                if (!draggingClipId || !onReorderClip) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const rawSec = computeTimeFromClientX(e.clientX);
                if (rawSec !== null) {
                  setClipDropSlot(computeClipDropSlot(clipBounds, rawSec));
                }
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setClipDropSlot(null);
                }
              }}
              onDrop={(e) => {
                if (!draggingClipId || !onReorderClip) return;
                e.preventDefault();
                const rawSec = computeTimeFromClientX(e.clientX);
                const slot =
                  rawSec !== null ? computeClipDropSlot(clipBounds, rawSec) : clipDropSlot;
                if (slot !== null) {
                  onReorderClip(draggingClipId, slot);
                }
                setDraggingClipId(null);
                setClipDropSlot(null);
              }}
              onMouseLeave={() => {
                if (sliceToolActive) {
                  setSliceHover(null);
                  setActiveSnapGuide(null);
                }
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget) handleRulerSeek(e.clientX, e.altKey, false);
              }}
            >
              {clips.map((clip, idx) => {
                const start = clipCursor;
                clipCursor += clip.duration;
                const widthPx = Math.max(44, clip.duration * pxPerSecond - 2);
                const asset = assetsMap.get(clip.assetId);
                const isSelected = selectedClipId === clip.id && !selectedSubtitleId;
                const isBeingDragged = draggingClipId === clip.id;
                const prevClip = idx > 0 ? clips[idx - 1] : null;
                const prevBound = idx > 0 ? clipBounds[idx - 1] : null;
                const prevAsset = prevClip ? assetsMap.get(prevClip.assetId) : undefined;

                const hasDhFull = clip.digitalHuman?.mode === 'full-scene';
                const hasDhPip = clip.digitalHuman?.mode === 'pip-overlay';
                const thumbUrl = hasDhFull
                  ? clip.digitalHuman?.avatarUrl
                  : asset && asset.type === 'image'
                    ? asset.url
                    : undefined;

                const transformTags: string[] = [];
                if (clip.frozen) transformTags.push('定格');
                if (clip.reversed) transformTags.push('倒放');
                if (clip.speedCurve && clip.speedCurve !== 'none') transformTags.push('曲线');
                if (clip.audioMuted) transformTags.push('静音');
                if (clip.chromaKey?.enabled) transformTags.push('抠像');
                if (clip.beauty?.enabled) transformTags.push('美颜');
                if (clip.flipH) transformTags.push('镜像');
                if (clip.rotation) transformTags.push(`${clip.rotation}°`);
                if (clip.speed && clip.speed !== 1) transformTags.push(`${clip.speed}x`);
                if (clip.scale && Math.abs(clip.scale - 1) > 0.02) {
                  transformTags.push(`${Math.round(clip.scale * 100)}%`);
                }

                const maxRightDuration = Math.min(
                  12,
                  videoRemainSec(clip.trimStart, asset) ?? 12
                );

                return (
                  <div
                    key={clip.id}
                    draggable={
                      Boolean(onReorderClip) &&
                      clips.length > 1 &&
                      !sliceToolActive &&
                      !resizingState
                    }
                    onDragStart={(e) => {
                      if (!onReorderClip || clips.length <= 1 || sliceToolActive || resizingState) {
                        e.preventDefault();
                        return;
                      }
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', clip.id);
                      setDraggingClipId(clip.id);
                      setClipDropSlot(idx);
                      onSelectClip(clip.id);
                    }}
                    onDragEnd={() => {
                      setDraggingClipId(null);
                      setClipDropSlot(null);
                    }}
                    style={{
                      position: 'absolute',
                      left: `${start * pxPerSecond}px`,
                      width: `${widthPx}px`,
                    }}
                    onMouseMove={(e) => {
                      if (!sliceToolActive) return;
                      const rawSec = computeTimeFromClientX(e.clientX);
                      if (rawSec === null) return;
                      const effectiveMode: MagneticSnapMode = e.altKey ? 'off' : magneticSnapMode;
                      const sliced = snapSlicePlacementTime({
                        rawTimeSec: rawSec,
                        clipStartSec: start,
                        clipDurationSec: clip.duration,
                        beatGrid,
                        pxPerSecond,
                        mode: effectiveMode,
                      });
                      setSliceHover({
                        clipId: clip.id,
                        timeSec: sliced.timeSec,
                        canSplit: sliced.canSplit,
                        snap: sliced,
                      });
                      setActiveSnapGuide(sliced.snapped ? sliced : null);
                    }}
                    className={`h-[52px] rounded-md overflow-hidden border transition-all flex items-center ${
                      isBeingDragged ? 'opacity-45 scale-[0.98]' : ''
                    } ${
                      isSelected
                        ? 'border-rose-500 bg-rose-950/35 ring-1 ring-rose-500/40 z-10'
                        : hasDhFull
                          ? 'border-violet-500/60 bg-violet-950/30 hover:border-violet-400'
                          : clip.frozen
                            ? 'border-amber-500/60 bg-amber-950/25 hover:border-amber-400'
                            : 'border-zinc-700/80 bg-[#171B24] hover:border-zinc-500'
                    }`}
                  >
                    {/* Left-edge cut-boundary drag handle (moves shared cut with previous clip onto beats) */}
                    {prevClip && prevBound && !sliceToolActive && (
                      <div
                        role="separator"
                        draggable={false}
                        aria-label={`拖拽调整 ${clip.label} 入点切口`}
                        title={
                          isMagneticSnapOn
                            ? '拖拽调整入点切口（磁力吸附到节拍点；按住 Alt 自由微调）'
                            : '拖拽调整入点切口'
                        }
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          const prevMaxDur = Math.min(
                            12,
                            videoRemainSec(prevClip.trimStart, prevAsset) ?? 12
                          );
                          setResizingState({
                            clipId: prevClip.id,
                            clipStart: prevBound.start,
                            startX: e.clientX,
                            origDuration: prevClip.duration,
                            maxDuration: prevMaxDur,
                            edge: 'left',
                          });
                        }}
                        className="w-1.5 h-full shrink-0 cursor-ew-resize bg-transparent hover:bg-amber-400/70 transition-colors"
                      />
                    )}

                    <button
                      type="button"
                      title={
                        sliceToolActive
                          ? `${clip.label} · 点击在当前节拍位置精准放置切片`
                          : `${clip.label} · 点击选中 · 拖拽左右调序 · 右键换视频/转场/特效`
                      }
                      onClick={(e) => {
                        if (sliceToolActive) {
                          e.stopPropagation();
                          const rawSec = computeTimeFromClientX(e.clientX);
                          if (rawSec !== null) {
                            const effectiveMode: MagneticSnapMode = e.altKey
                              ? 'off'
                              : magneticSnapMode;
                            const sliced = snapSlicePlacementTime({
                              rawTimeSec: rawSec,
                              clipStartSec: start,
                              clipDurationSec: clip.duration,
                              beatGrid,
                              pxPerSecond,
                              mode: effectiveMode,
                            });
                            if (sliced.canSplit) {
                              onSplitAtPlayhead(sliced.timeSec);
                              setSliceHover(null);
                              setActiveSnapGuide(null);
                            }
                          }
                          return;
                        }
                        onSelectClip(clip.id);
                        onSeek(start + 0.05);
                      }}
                      onContextMenu={(e) => {
                        if (!onOpenClipVisualMenu) return;
                        e.preventDefault();
                        e.stopPropagation();
                        onSelectClip(clip.id);
                        onSeek(start + 0.05);
                        onOpenClipVisualMenu(clip.id, e.clientX, e.clientY);
                      }}
                      className={`flex-1 h-full flex items-center gap-2 px-2 text-left min-w-0 ${
                        sliceToolActive
                          ? 'cursor-crosshair'
                          : onReorderClip && clips.length > 1
                            ? 'cursor-grab active:cursor-grabbing'
                            : ''
                      }`}
                    >
                      {thumbUrl && (
                        <div className="relative shrink-0">
                          <img
                            src={thumbUrl}
                            alt={clip.label}
                            referrerPolicy="no-referrer"
                            className="w-7 h-9 rounded-sm object-cover border border-zinc-700/60"
                          />
                          {hasDhPip && clip.digitalHuman?.avatarUrl && (
                            <img
                              src={clip.digitalHuman.avatarUrl}
                              alt={clip.digitalHuman.profileName}
                              className="w-4 h-4 rounded-full object-cover border border-violet-400 absolute -bottom-1 -right-1 shadow"
                            />
                          )}
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-zinc-100 truncate">
                          {idx + 1}. {clip.label}
                        </p>
                        <LibraryShotNote shot={clip.libraryShot} compact />
                        <p className="text-[10px] font-mono-nums text-zinc-400 truncate">
                          {formatEditSeconds(clip.duration)}s · {transitionName(clip.transition, uiLang, true)}
                          {transformTags.length > 0 ? ` · ${transformTags.join('/')}` : ''}
                          {hasDhFull
                            ? ` · 数字人[${getDigitalHumanActionTemplate(clip.digitalHuman?.action).label}${
                                clip.digitalHuman?.emotionMatchEnabled !== false &&
                                clip.digitalHuman?.emotion &&
                                clip.digitalHuman.emotion !== 'neutral'
                                  ? `/${getDigitalHumanEmotionPreset(clip.digitalHuman.emotion).label}`
                                  : ''
                              }${
                                clip.digitalHuman?.cameraMotion?.enabled &&
                                clip.digitalHuman.cameraMotion.preset !== 'none'
                                  ? `/${getDigitalHumanCameraPreset(clip.digitalHuman.cameraMotion.preset).label}`
                                  : ''
                              }]`
                            : hasDhPip
                              ? ` · +数字人PiP`
                              : ''}
                        </p>
                      </div>
                    </button>
                    {/* Keyframe Diamond Markers along bottom of clip */}
                    {clip.keyframes && clip.keyframes.length > 0 && (
                      <div className="pointer-events-none absolute inset-x-1 bottom-0.5 h-2 z-20">
                        {clip.keyframes.map((kf) => (
                          <span
                            key={kf.id}
                            title={`关键帧 ${Math.round(kf.timeRatio * 100)}%`}
                            style={{ left: `${Math.max(4, Math.min(96, kf.timeRatio * 100))}%` }}
                            className="absolute bottom-0 w-1.5 h-1.5 -translate-x-1/2 rotate-45 bg-cyan-400 border border-zinc-950 shadow"
                          />
                        ))}
                      </div>
                    )}
                    {/* Right-edge duration resize handle (magnetically snaps to AI BPM beats) */}
                    {!sliceToolActive && (
                      <div
                        role="separator"
                        draggable={false}
                        aria-label={`拖拽调整 ${clip.label} 时长`}
                        title={
                          isMagneticSnapOn
                            ? '拖拽调整片段时长（自动磁力吸附到节拍点；按住 Alt 自由微调）'
                            : '拖拽调整片段时长'
                        }
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          onSelectClip(clip.id);
                          setResizingState({
                            clipId: clip.id,
                            clipStart: start,
                            startX: e.clientX,
                            origDuration: clip.duration,
                            maxDuration: maxRightDuration,
                            edge: 'right',
                          });
                        }}
                        className={`w-2 h-full shrink-0 cursor-ew-resize transition-colors flex items-center justify-center ${
                          resizingState?.clipId === clip.id && resizingState.edge === 'right'
                            ? 'bg-amber-400/80'
                            : 'bg-zinc-700/20 hover:bg-rose-500/70'
                        }`}
                      >
                        <span className="w-[2px] h-4 rounded-full bg-zinc-400/60" />
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Drag-to-reorder Drop Target Insertion Indicator */}
              {draggingClipId && clipDropSlot !== null && (() => {
                const dropLeftPx =
                  clipDropSlot <= 0
                    ? 0
                    : clipDropSlot >= clipBounds.length
                      ? (clipBounds[clipBounds.length - 1]?.end ?? 0) * pxPerSecond
                      : clipBounds[clipDropSlot].start * pxPerSecond;
                return (
                  <div
                    aria-hidden="true"
                    style={{ left: `${Math.max(0, dropLeftPx - 1.5)}px` }}
                    className="absolute top-1 bottom-1 w-[3px] rounded-full bg-rose-400 shadow-[0_0_10px_rgba(251,113,133,0.9)] pointer-events-none z-40"
                  >
                    <div className="w-2.5 h-2.5 rounded-full bg-rose-400 -translate-x-[3.5px] -translate-y-1 shadow" />
                    <div className="w-2.5 h-2.5 rounded-full bg-rose-400 -translate-x-[3.5px] absolute bottom-0 translate-y-1 shadow" />
                  </div>
                );
              })()}

              {/* Live Razor Slice Placement Preview Line on Video Track */}
              {sliceToolActive && sliceHover && (
                <div
                  className={`absolute top-0 bottom-0 w-[2px] pointer-events-none z-30 ${
                    !sliceHover.canSplit
                      ? 'bg-zinc-500/70'
                      : sliceHover.snap.targetKind === 'strong-beat'
                        ? 'bg-amber-400'
                        : 'bg-rose-400'
                  }`}
                  style={{ left: `${sliceHover.timeSec * pxPerSecond}px` }}
                >
                  <div
                    className={`-translate-x-1/2 -translate-y-1 px-1.5 py-0.5 rounded text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-md ${
                      !sliceHover.canSplit
                        ? 'bg-zinc-800 text-zinc-400 border border-zinc-700'
                        : sliceHover.snap.targetKind === 'strong-beat'
                          ? 'bg-amber-500 text-zinc-950'
                          : 'bg-rose-600 text-white'
                    }`}
                  >
                    {!sliceHover.canSplit
                      ? '片段过短'
                      : sliceHover.snap.snapped
                        ? `切片·${formatSnapBadgeLabel(sliceHover.snap)}`
                        : `切片 ${formatEditSeconds(sliceHover.timeSec)}s`}
                  </div>
                </div>
              )}

              {/* Direct Clickable Cut-Junction Transition Badges between consecutive clips */}
              {(() => {
                let junctionCursor = 0;
                return clips.map((clip, idx) => {
                  const cutTime = junctionCursor;
                  junctionCursor += clip.duration;
                  if (idx === 0) return null;
                  const isCustomTransition = clip.transition !== 'cut';
                  const isTargetingThis =
                    transitionMenuOpen && resolvedTransitionClip?.id === clip.id;
                  return (
                    <button
                      key={`tr-junction-${clip.id}`}
                      type="button"
                      aria-label={`设置第 ${idx} 与第 ${idx + 1} 段之间的转场（当前：${TRANSITION_DISPLAY_NAMES[clip.transition]}）`}
                      title={`切点转场 #${idx}→#${idx + 1}：${TRANSITION_DISPLAY_NAMES[clip.transition]}（点击切换爆款转场）`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClip(clip.id);
                        setTransitionTargetClipId(clip.id);
                        setSfxMenuOpen(false);
                        setTransitionMenuOpen(true);
                      }}
                      style={{
                        position: 'absolute',
                        left: `${Math.max(4, cutTime * pxPerSecond - 11)}px`,
                      }}
                      className={`z-20 w-[22px] h-[22px] rounded-md border flex items-center justify-center shadow-md transition-transform hover:scale-110 ${
                        isTargetingThis
                          ? 'bg-rose-500 border-white text-white scale-110 ring-2 ring-rose-400/50'
                          : isCustomTransition
                            ? 'bg-rose-600/95 border-rose-300/80 text-white hover:bg-rose-500'
                            : 'bg-[#11141B]/95 border-zinc-600 text-zinc-400 hover:border-rose-400 hover:text-rose-200'
                      }`}
                    >
                      <Zap className="w-3 h-3" />
                    </button>
                  );
                });
              })()}
            </div>

            {/* Overlays / Stickers / Fancy Text / PiP Track */}
            {overlays.length > 0 && (
              <div
                title="贴片·花字·画中画轨（点击在右侧编辑，左右拖动对时）"
                className="h-[30px] border-b border-zinc-800/60 relative flex items-center bg-amber-950/10"
                onClick={(e) => {
                  if (e.target === e.currentTarget) {
                    onSelectOverlay?.(null);
                    handleRulerSeek(e.clientX);
                  }
                }}
              >
                {overlays.map((ov) => {
                  const widthPx = Math.max(46, ov.duration * pxPerSecond - 2);
                  const isSelected = selectedOverlayId === ov.id;
                  const isDraggingOv =
                    overlayDragState?.overlayId === ov.id && overlayDragState.didDrag;
                  const kindPrefix =
                    ov.kind === 'sticker' ? '贴纸' : ov.kind === 'fancy-text' ? '花字' : 'PiP';
                  const displayTitle =
                    ov.kind === 'pip'
                      ? ov.label || assetsMap.get(ov.assetId ?? '')?.name || '画中画'
                      : ov.text || ov.label || kindPrefix;
                  return (
                    <div
                      key={ov.id}
                      style={{
                        position: 'absolute',
                        left: `${ov.startTime * pxPerSecond}px`,
                        width: `${widthPx}px`,
                      }}
                      className={`group h-[22px] rounded border transition-colors flex items-center select-none ${
                        isSelected || isDraggingOv
                          ? 'border-amber-300 bg-amber-600/35 text-amber-50 ring-1 ring-amber-400/50 z-20'
                          : 'border-amber-500/45 bg-amber-950/55 hover:bg-amber-900/60 text-amber-100 z-10'
                      }`}
                    >
                      {isDraggingOv && (
                        <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-amber-400 text-zinc-950 text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-lg z-40">
                          {overlayDragState.liveStartTime.toFixed(2)}s
                        </div>
                      )}
                      <button
                        type="button"
                        title={`${kindPrefix} · ${displayTitle}（点击调节位置/动画 · 左右拖动平移）`}
                        onMouseDown={(e) => {
                          if (e.button !== 0 || !onUpdateOverlay) return;
                          e.stopPropagation();
                          setOverlayDragState({
                            overlayId: ov.id,
                            startX: e.clientX,
                            origStartTime: ov.startTime,
                            duration: ov.duration,
                            didDrag: false,
                            liveStartTime: ov.startTime,
                          });
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (overlayDragSuppressClickRef.current) return;
                          onSelectOverlay?.(ov.id);
                          onSeek(ov.startTime + 0.05);
                        }}
                        className="flex-1 min-w-0 h-full px-1.5 text-left flex items-center gap-1 overflow-hidden cursor-grab active:cursor-grabbing"
                      >
                        <span className="text-[9px] px-1 rounded bg-amber-500/25 text-amber-200 shrink-0">
                          {kindPrefix}
                        </span>
                        <span className="text-[10px] truncate">{displayTitle}</span>
                      </button>
                      {onDeleteOverlay && (
                        <button
                          type="button"
                          aria-label={`删除贴片：${displayTitle}`}
                          title="删除该贴片"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (selectedOverlayId === ov.id) onSelectOverlay?.(null);
                            onDeleteOverlay(ov.id);
                          }}
                          className={`h-full px-1 shrink-0 flex items-center justify-center transition-opacity ${
                            isSelected
                              ? 'opacity-90 hover:opacity-100'
                              : 'opacity-0 group-hover:opacity-90 focus:opacity-100'
                          } hover:bg-red-600/80 hover:text-white`}
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Subtitles Track */}
            <div
              title="字幕轨（右键空白处可在当前位置新增字幕；双击字幕条直接改字）"
              className={`h-[46px] border-b border-zinc-800/60 relative flex items-center transition-opacity ${
                hideSubtitles ? 'opacity-40' : 'opacity-100'
              }`}
              onClick={(e) => {
                if (e.target === e.currentTarget) handleRulerSeek(e.clientX);
              }}
              onContextMenu={(e) => {
                if (e.target !== e.currentTarget) return;
                e.preventDefault();
                e.stopPropagation();
                const rawSec = computeTimeFromClientX(e.clientX) ?? currentTime;
                setVoiceoverContextMenu(null);
                setSubtitleContextMenu(null);
                setBgmContextMenu(null);
                setSfxContextMenu(null);
                setSubtitleEmptyMenu({
                  timeSec: Number(rawSec.toFixed(2)),
                  x: e.clientX,
                  y: e.clientY,
                });
              }}
            >
              {subtitles.map((sub) => {
                const widthPx = Math.max(40, sub.duration * pxPerSecond - 2);
                const isSelected = selectedSubtitleId === sub.id;
                const isInlineEditing = inlineEditingSubId === sub.id;

                if (isInlineEditing) {
                  const commitInline = () => {
                    const trimmed = inlineEditingSubText.trim();
                    if (trimmed && trimmed !== sub.text) {
                      onUpdateSubtitle?.(sub.id, { text: trimmed });
                    }
                    setInlineEditingSubId(null);
                  };
                  return (
                    <div
                      key={sub.id}
                      style={{
                        position: 'absolute',
                        left: `${sub.startTime * pxPerSecond}px`,
                        width: `${Math.max(168, widthPx)}px`,
                      }}
                      className="h-8 z-30 flex items-center"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={inlineEditingSubText}
                        onChange={(e) => setInlineEditingSubText(e.target.value)}
                        onBlur={commitInline}
                        onKeyDown={(e) => {
                          e.stopPropagation();
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitInline();
                          } else if (e.key === 'Escape') {
                            e.preventDefault();
                            setInlineEditingSubId(null);
                          }
                        }}
                        autoFocus
                        aria-label="直接编辑字幕内容"
                        className="w-full h-8 px-2 rounded border border-amber-400 bg-[#0D1016] text-[11px] text-amber-50 shadow-lg focus:outline-none"
                      />
                    </div>
                  );
                }

                const isDraggingThis =
                  subtitleDragState?.subId === sub.id && subtitleDragState.didDrag;
                const displayStart = isDraggingThis
                  ? subtitleDragState.liveStartTime
                  : sub.startTime;
                const displayDur = isDraggingThis
                  ? subtitleDragState.liveDuration
                  : sub.duration;

                return (
                  <div
                    key={sub.id}
                    style={{
                      position: 'absolute',
                      left: `${sub.startTime * pxPerSecond}px`,
                      width: `${widthPx}px`,
                    }}
                    className={`group h-8 rounded border transition-colors flex items-center select-none ${
                      isSelected || isDraggingThis
                        ? 'border-amber-400 bg-amber-500/20 text-amber-100 z-20'
                        : 'border-zinc-700/80 bg-zinc-800/70 hover:border-zinc-500 text-zinc-200 z-10'
                    }`}
                  >
                    {isDraggingThis && (
                      <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-amber-400 text-zinc-950 text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-lg z-40">
                        {displayStart.toFixed(1)}s – {(displayStart + displayDur).toFixed(1)}s ({displayDur.toFixed(1)}s)
                      </div>
                    )}

                    {/* Left Edge Trim Handle */}
                    {onUpdateSubtitle && (
                      <div
                        role="separator"
                        aria-label="拖动调整字幕开始时间"
                        title="向左/右拖动调整字幕入点"
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectSubtitle(sub.id);
                          setSubtitleContextMenu(null);
                          setSubtitleDragState({
                            subId: sub.id,
                            mode: 'left',
                            startX: e.clientX,
                            origStartTime: sub.startTime,
                            origDuration: sub.duration,
                            didDrag: false,
                            liveStartTime: sub.startTime,
                            liveDuration: sub.duration,
                          });
                        }}
                        className="w-2 h-full shrink-0 cursor-ew-resize flex items-center justify-center hover:bg-amber-400/35 rounded-l transition-colors"
                      >
                        <span className="w-[2px] h-3 rounded-full bg-amber-300/60 group-hover:bg-amber-300" />
                      </div>
                    )}

                    {/* Center Body: click to select, drag to move, double-click to edit text, right-click for menu */}
                    <button
                      type="button"
                      title={`${sub.text}（拖动平移 · 拖左右边调时长 · 双击改字 · 右键换样式）`}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || !onUpdateSubtitle) return;
                        e.stopPropagation();
                        setSubtitleDragState({
                          subId: sub.id,
                          mode: 'move',
                          startX: e.clientX,
                          origStartTime: sub.startTime,
                          origDuration: sub.duration,
                          didDrag: false,
                          liveStartTime: sub.startTime,
                          liveDuration: sub.duration,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (subtitleDragSuppressClickRef.current) return;
                        onSelectSubtitle(sub.id);
                        onSeek(sub.startTime + 0.05);
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        if (!onUpdateSubtitle) return;
                        setSubtitleDragState(null);
                        onSelectSubtitle(sub.id);
                        setSubtitleContextMenu(null);
                        setInlineEditingSubId(sub.id);
                        setInlineEditingSubText(sub.text);
                      }}
                      onContextMenu={(e) => {
                        if (!onUpdateSubtitle || !onDeleteSubtitle) return;
                        e.preventDefault();
                        e.stopPropagation();
                        setSubtitleDragState(null);
                        onSelectSubtitle(sub.id);
                        setVoiceoverContextMenu(null);
                        setBgmContextMenu(null);
                        setSfxContextMenu(null);
                        setSubtitleContextMenu({
                          subtitleId: sub.id,
                          x: e.clientX,
                          y: e.clientY,
                        });
                      }}
                      className="flex-1 min-w-0 h-full px-1 text-left flex items-center cursor-grab active:cursor-grabbing"
                    >
                      <span className="text-[11px] truncate">{sub.text}</span>
                    </button>

                    {/* Right Edge Trim Handle */}
                    {onUpdateSubtitle && (
                      <div
                        role="separator"
                        aria-label="拖动调整字幕结束时间"
                        title="向左/右拖动调整字幕时长"
                        onMouseDown={(e) => {
                          if (e.button !== 0) return;
                          e.preventDefault();
                          e.stopPropagation();
                          onSelectSubtitle(sub.id);
                          setSubtitleContextMenu(null);
                          setSubtitleDragState({
                            subId: sub.id,
                            mode: 'right',
                            startX: e.clientX,
                            origStartTime: sub.startTime,
                            origDuration: sub.duration,
                            didDrag: false,
                            liveStartTime: sub.startTime,
                            liveDuration: sub.duration,
                          });
                        }}
                        className="w-2 h-full shrink-0 cursor-ew-resize flex items-center justify-center hover:bg-amber-400/35 rounded-r transition-colors"
                      >
                        <span className="w-[2px] h-3 rounded-full bg-amber-300/60 group-hover:bg-amber-300" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Voiceover Track */}
            <div
              className={`h-[34px] border-b border-zinc-800/60 relative flex items-center transition-opacity ${
                voiceoverEnabled ? 'opacity-100' : 'opacity-40'
              }`}
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  onSelectVoiceoverCue?.(null);
                  handleRulerSeek(e.clientX);
                }
              }}
            >
              {voiceoverCues.map((cue) => {
                const widthPx = Math.max(44, cue.duration * pxPerSecond - 2);
                const isMic = cue.source === 'mic-record' || cue.source === 'upload';
                const isSelected = selectedVoiceoverCueId === cue.id;
                const isDraggingCue =
                  voiceoverDragState?.cueId === cue.id && voiceoverDragState.didDrag;
                const sourceLabel =
                  cue.source === 'mic-record'
                    ? '真人录音'
                    : cue.source === 'upload'
                      ? '导入音频'
                      : `AI 配音 (${cue.voiceName})`;
                return (
                  <div
                    key={cue.id}
                    style={{
                      position: 'absolute',
                      left: `${cue.startTime * pxPerSecond}px`,
                      width: `${widthPx}px`,
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setVoiceoverDragState(null);
                      setSubtitleContextMenu(null);
                      setSubtitleEmptyMenu(null);
                      setBgmContextMenu(null);
                      setSfxContextMenu(null);
                      onSelectVoiceoverCue?.(cue.id);
                      setVoiceoverContextMenu({
                        cue,
                        x: e.clientX,
                        y: e.clientY,
                      });
                    }}
                    className={`group h-6 rounded border transition-colors flex items-center select-none ${
                      isSelected || isDraggingCue
                        ? isMic
                          ? 'border-amber-300 bg-amber-900/80 text-amber-50 ring-1 ring-amber-400/60 z-20'
                          : 'border-emerald-300 bg-emerald-900/80 text-emerald-50 ring-1 ring-emerald-400/60 z-20'
                        : isMic
                          ? 'border-amber-500/60 bg-amber-950/60 hover:bg-amber-900/70 text-amber-100 z-10'
                          : 'border-emerald-500/50 bg-emerald-950/65 hover:bg-emerald-900/75 text-emerald-100 z-10'
                    }`}
                  >
                    {isDraggingCue && (
                      <div className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-emerald-400 text-zinc-950 text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-lg z-40">
                        {voiceoverDragState.liveStartTime.toFixed(2)}s
                      </div>
                    )}
                    <button
                      type="button"
                      title={`${sourceLabel} · ${cue.text}（左键试听 · 拖动平移对时 · 右键上传替换或删除）`}
                      onMouseDown={(e) => {
                        if (e.button !== 0 || !onUpdateVoiceoverCue) return;
                        e.stopPropagation();
                        setVoiceoverDragState({
                          cueId: cue.id,
                          startX: e.clientX,
                          origStartTime: cue.startTime,
                          duration: cue.duration,
                          didDrag: false,
                          liveStartTime: cue.startTime,
                        });
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (voiceoverDragSuppressClickRef.current) return;
                        onSelectVoiceoverCue?.(cue.id);
                        onSeek(cue.startTime);
                        onPreviewVoiceoverCue?.(cue);
                      }}
                      className={`relative flex-1 min-w-0 h-full px-1.5 text-left flex items-center gap-1 overflow-hidden ${
                        onUpdateVoiceoverCue ? 'cursor-grab active:cursor-grabbing' : ''
                      }`}
                    >
                      {voiceWaveformMap[cue.id] && voiceWaveformMap[cue.id].length > 0 && (
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-0 px-0.5 flex items-center justify-between gap-[1px] opacity-35"
                        >
                          {voiceWaveformMap[cue.id].map((amp, barIdx) => (
                            <span
                              key={barIdx}
                              className={`flex-1 rounded-full ${
                                isMic ? 'bg-amber-300' : 'bg-emerald-300'
                              }`}
                              style={{ height: `${Math.max(18, Math.round(amp * 88))}%` }}
                            />
                          ))}
                        </span>
                      )}
                      <Mic className="relative z-10 w-2.5 h-2.5 shrink-0" />
                      <span className="relative z-10 text-[10px] truncate drop-shadow">
                        {cue.source === 'upload'
                          ? cue.clonedVoiceName || '导入音频'
                          : isMic
                            ? '真人'
                            : cue.voiceName}{' '}
                        · {cue.text}
                      </span>
                    </button>
                    {onRemoveVoiceoverCue && (
                      <button
                        type="button"
                        aria-label={`删除配音：${cue.text}`}
                        title="删除该段配音"
                        onMouseDown={(e) => e.stopPropagation()}
                        onClick={(e) => {
                          e.stopPropagation();
                          setVoiceoverContextMenu(null);
                          onRemoveVoiceoverCue(cue.id);
                        }}
                        className={`h-full px-1 shrink-0 flex items-center justify-center transition-opacity ${
                          isSelected
                            ? 'opacity-90 hover:opacity-100'
                            : 'opacity-0 group-hover:opacity-90 focus:opacity-100'
                        } hover:bg-red-600/80 hover:text-white`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Beat Grid + Micro SFX Track */}
            <div
              title="配乐与音效轨（右键可上传本地音乐或切换内置配乐；音效标签支持拖动对拍）"
              className={`h-[52px] relative flex items-center cursor-pointer transition-opacity ${
                bgmMuted ? 'opacity-45' : 'opacity-100'
              }`}
              onClick={(e) => {
                if (e.target === e.currentTarget) handleRulerSeek(e.clientX);
              }}
              onContextMenu={(e) => {
                if (!audio || !onUpdateAudio || !onUploadAudio) return;
                e.preventDefault();
                e.stopPropagation();
                setVoiceoverContextMenu(null);
                setSubtitleContextMenu(null);
                setSubtitleEmptyMenu(null);
                setSfxContextMenu(null);
                setBgmContextMenu({ x: e.clientX, y: e.clientY });
              }}
            >
              {/* BPM-Synced BGM Waveform Visualization + Fade In/Out Ramp Indicators */}
              {(bgmPreset !== 'none' || Boolean(audio?.customAudioUrl)) && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-1.5 left-0 flex items-end gap-[2px] opacity-30"
                  style={{ width: `${Math.max(80, rawTotalDuration * pxPerSecond)}px` }}
                >
                  {bgmWaveformBars.map((amp, i) => (
                    <span
                      key={`bgm-wf-${i}`}
                      className="flex-1 rounded-t-sm bg-rose-400/75"
                      style={{ height: `${Math.max(14, Math.round(amp * 82))}%` }}
                    />
                  ))}
                  {(audio?.bgmFadeInSec ?? 0) > 0.05 && (
                    <div
                      title={`BGM 淡入 ${(audio?.bgmFadeInSec ?? 0).toFixed(1)}s`}
                      style={{
                        width: `${Math.min(rawTotalDuration * pxPerSecond * 0.5, (audio?.bgmFadeInSec ?? 0) * pxPerSecond)}px`,
                        clipPath: 'polygon(0 100%, 100% 0, 100% 100%)',
                      }}
                      className="absolute left-0 inset-y-0 bg-gradient-to-r from-cyan-400/45 to-transparent"
                    />
                  )}
                  {(audio?.bgmFadeOutSec ?? 0) > 0.05 && (
                    <div
                      title={`BGM 淡出 ${(audio?.bgmFadeOutSec ?? 0).toFixed(1)}s`}
                      style={{
                        width: `${Math.min(rawTotalDuration * pxPerSecond * 0.5, (audio?.bgmFadeOutSec ?? 0) * pxPerSecond)}px`,
                        clipPath: 'polygon(0 0, 100% 100%, 0 100%)',
                      }}
                      className="absolute right-0 inset-y-0 bg-gradient-to-l from-cyan-400/45 to-transparent"
                    />
                  )}
                </div>
              )}

              {visibleBeats.map((beat) => {
                const isSnappedHere =
                  activeSnapGuide?.snapped && activeSnapGuide.beatIndex === beat.index;
                return (
                  <div
                    key={`beat-tick-${beat.index}`}
                    className="absolute bottom-1.5 flex flex-col items-center pointer-events-none"
                    style={{ left: `${beat.timeSec * pxPerSecond}px` }}
                  >
                    <div
                      className={`rounded-full transition-colors ${
                        isSnappedHere
                          ? 'w-[3px] h-6 bg-amber-300'
                          : beat.level === 'strong'
                            ? 'w-[2px] h-4 bg-amber-400/75'
                            : beat.level === 'medium'
                              ? 'w-[2px] h-3 bg-rose-500/50'
                              : 'w-[1.5px] h-2 bg-zinc-700/80'
                      }`}
                    />
                  </div>
                );
              })}

              {sfxEvents.map((ev) => {
                const isDraggingSfx = sfxDragState?.eventId === ev.id && sfxDragState.didDrag;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    title={`${ev.name} (${ev.time.toFixed(2)}s)${ev.reason ? ` · ${ev.reason}` : ''}（左键试听 · 左右拖动对拍 · 右键更换或删除）`}
                    onMouseDown={(e) => {
                      if (e.button !== 0 || !onUpdateSfxEvent) return;
                      e.stopPropagation();
                      setSfxDragState({
                        eventId: ev.id,
                        startX: e.clientX,
                        origTime: ev.time,
                        didDrag: false,
                        liveTime: ev.time,
                      });
                    }}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (sfxDragSuppressClickRef.current) return;
                      onSeek(ev.time);
                      onPreviewSfx?.(ev.type, ev.volume);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      setSfxDragState(null);
                      setVoiceoverContextMenu(null);
                      setSubtitleContextMenu(null);
                      setSubtitleEmptyMenu(null);
                      setBgmContextMenu(null);
                      setSfxContextMenu({
                        eventId: ev.id,
                        x: e.clientX,
                        y: e.clientY,
                      });
                    }}
                    style={{ left: `${ev.time * pxPerSecond}px` }}
                    className={`absolute top-1.5 h-5 max-w-[116px] px-1.5 rounded border text-[10px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap select-none ${
                      isDraggingSfx
                        ? 'border-cyan-300 bg-cyan-800/95 text-white ring-1 ring-cyan-300/60 z-30 cursor-grabbing'
                        : 'border-cyan-500/50 bg-cyan-950/80 hover:bg-cyan-900/90 text-cyan-200 z-10 cursor-grab'
                    }`}
                  >
                    {isDraggingSfx && (
                      <span className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 px-1.5 py-0.5 rounded bg-cyan-400 text-zinc-950 text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-lg">
                        {sfxDragState.liveTime.toFixed(2)}s
                      </span>
                    )}
                    <Volume2 className="w-2.5 h-2.5 text-cyan-300 shrink-0" />
                    <span className="truncate">{ev.name}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Magnetic Snap Vertical Guide Beam */}
            {activeSnapGuide?.snapped && (
              <div
                aria-hidden="true"
                className={`absolute top-0 bottom-0 w-[2px] pointer-events-none z-30 ${
                  activeSnapGuide.targetKind === 'strong-beat'
                    ? 'bg-amber-400'
                    : activeSnapGuide.targetKind === 'playhead'
                      ? 'bg-cyan-400'
                      : 'bg-rose-400'
                }`}
                style={{ left: `${activeSnapGuide.timeSec * pxPerSecond}px` }}
              >
                {!sliceToolActive && (
                  <div
                    className={`absolute top-0.5 left-1.5 px-1.5 py-0.5 rounded text-[9px] font-mono-nums font-semibold whitespace-nowrap shadow-lg ${
                      activeSnapGuide.targetKind === 'strong-beat'
                        ? 'bg-amber-400 text-zinc-950'
                        : activeSnapGuide.targetKind === 'playhead'
                          ? 'bg-cyan-400 text-zinc-950'
                          : 'bg-rose-500 text-white'
                    }`}
                  >
                    {formatSnapBadgeLabel(activeSnapGuide)}
                  </div>
                )}
              </div>
            )}

            {/* Playhead Cursor */}
            <div
              className="absolute top-0 bottom-0 w-[2px] bg-rose-500 pointer-events-none z-20"
              style={{ left: `${currentTime * pxPerSecond}px` }}
            >
              <div className="w-2.5 h-2.5 -translate-x-[4px] bg-rose-500 rotate-45 rounded-[1px]" />
            </div>
          </div>
        </div>
      </div>

      {/* Hidden audio file picker for replacing a specific voiceover cue */}
      <input
        ref={voiceoverReplaceInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          handleVoiceoverAudioFileSelected(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {subtitleEmptyMenu && (() => {
        const { timeSec, x, y } = subtitleEmptyMenu;
        const menuW = 216;
        const menuH = 92;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const left = Math.min(Math.max(12, x), Math.max(12, vw - menuW - 12));
        const top = Math.min(
          Math.max(12, y + menuH + 12 > vh ? y - menuH - 6 : y),
          Math.max(12, vh - menuH - 12)
        );
        return (
          <div
            ref={subtitleEmptyMenuRef}
            role="menu"
            aria-label="字幕轨空白处菜单"
            style={{ left: `${left}px`, top: `${top}px`, width: `${menuW}px` }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/70 p-2 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
              <span className="text-[11px] font-semibold text-zinc-100 flex items-center gap-1.5">
                <Type className="w-3 h-3 text-amber-400" />
                字幕轨 · <span className="font-mono-nums text-amber-300">{formatEditSeconds(timeSec)}s</span>
              </span>
              <button
                type="button"
                onClick={() => setSubtitleEmptyMenu(null)}
                aria-label="关闭菜单"
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setSubtitleEmptyMenu(null);
                onSeek(timeSec);
                if (onAddSubtitleAt) {
                  const created = onAddSubtitleAt(timeSec);
                  if (created) {
                    setInlineEditingSubId(created.id);
                    setInlineEditingSubText(created.text);
                  }
                } else {
                  onAddSubtitle();
                }
              }}
              className="w-full px-2.5 py-1.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-[11px] font-medium text-amber-100 flex items-center gap-2 transition-colors"
            >
              <Plus className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span>在此处新增字幕并编辑</span>
            </button>
          </div>
        );
      })()}

      {voiceoverContextMenu && (() => {
        const { cue, x, y } = voiceoverContextMenu;
        const menuW = 224;
        const menuH = voiceoverCues.length > 1 ? 196 : 162;
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const left = Math.min(Math.max(12, x), Math.max(12, vw - menuW - 12));
        const top = Math.min(
          Math.max(12, y + menuH + 12 > vh ? y - menuH - 6 : y),
          Math.max(12, vh - menuH - 12)
        );
        const sourceLabel =
          cue.source === 'mic-record'
            ? '真人录音'
            : cue.source === 'upload'
              ? '导入音频'
              : `AI 配音 · ${cue.voiceName}`;
        return (
          <div
            ref={voiceoverMenuRef}
            role="menu"
            aria-label="配音片段操作菜单"
            style={{ left: `${left}px`, top: `${top}px`, width: `${menuW}px` }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-50 rounded-xl border border-zinc-700/90 bg-[#121620] shadow-2xl shadow-black/70 p-2 space-y-1.5"
          >
            <div className="flex items-start justify-between gap-2 pb-1.5 border-b border-zinc-800/90">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-zinc-100 truncate flex items-center gap-1">
                  <Mic className="w-3 h-3 text-amber-400 shrink-0" />
                  <span className="truncate">{sourceLabel}</span>
                </p>
                <p className="text-[10px] text-zinc-400 truncate mt-0.5 font-mono-nums">
                  {formatEditSeconds(cue.startTime)}s – {formatEditSeconds(cue.startTime + cue.duration)}s · {cue.text}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setVoiceoverContextMenu(null)}
                aria-label="关闭菜单"
                className="p-0.5 rounded hover:bg-zinc-800 text-zinc-400 hover:text-zinc-100 shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {onPreviewVoiceoverCue && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onSeek(cue.startTime);
                  onPreviewVoiceoverCue(cue);
                  setVoiceoverContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-md bg-zinc-800/70 hover:bg-zinc-700 text-[11px] font-medium text-zinc-200 flex items-center gap-2 transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>试听该段配音</span>
              </button>
            )}

            {onUpdateVoiceoverCue && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  pendingVoiceoverReplaceCueIdRef.current = cue.id;
                  setVoiceoverContextMenu(null);
                  voiceoverReplaceInputRef.current?.click();
                }}
                className="w-full px-2.5 py-1.5 rounded-md bg-emerald-950/50 hover:bg-emerald-900/70 border border-emerald-500/35 text-[11px] font-medium text-emerald-100 flex items-center gap-2 transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>上传本地音频替换</span>
              </button>
            )}

            {onRemoveVoiceoverCue && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onRemoveVoiceoverCue(cue.id);
                  setVoiceoverContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-md bg-red-950/45 hover:bg-red-900/70 border border-red-500/35 text-[11px] font-medium text-red-200 flex items-center gap-2 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 text-red-400 shrink-0" />
                <span>删除该段配音</span>
              </button>
            )}

            {voiceoverCues.length > 1 && onClearVoiceoverCues && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onClearVoiceoverCues();
                  setVoiceoverContextMenu(null);
                }}
                className="w-full px-2.5 py-1.5 rounded-md hover:bg-red-950/60 text-[11px] font-medium text-zinc-400 hover:text-red-200 flex items-center gap-2 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>清空全部配音轨 ({voiceoverCues.length})</span>
              </button>
            )}
          </div>
        );
      })()}

      {subtitleContextMenu &&
        onUpdateSubtitle &&
        onDeleteSubtitle &&
        (() => {
          const targetSub = subtitles.find((s) => s.id === subtitleContextMenu.subtitleId);
          if (!targetSub) return null;
          return (
            <SubtitleContextMenu
              subtitle={targetSub}
              x={subtitleContextMenu.x}
              y={subtitleContextMenu.y}
              onUpdateSubtitle={onUpdateSubtitle}
              onDeleteSubtitle={onDeleteSubtitle}
              onClose={() => setSubtitleContextMenu(null)}
            />
          );
        })()}

      {bgmContextMenu && audio && onUpdateAudio && onUploadAudio && (
        <BgmTrackContextMenu
          audio={audio}
          bgmMuted={bgmMuted}
          x={bgmContextMenu.x}
          y={bgmContextMenu.y}
          onUpdateAudio={onUpdateAudio}
          onUploadAudio={onUploadAudio}
          onToggleBgmMute={onToggleBgmMute}
          onPreviewBgm={onPreviewBgm}
          onClose={() => setBgmContextMenu(null)}
        />
      )}

      {sfxContextMenu &&
        (() => {
          const targetSfx = sfxEvents.find((ev) => ev.id === sfxContextMenu.eventId);
          if (!targetSfx) return null;
          return (
            <SfxContextMenu
              event={targetSfx}
              x={sfxContextMenu.x}
              y={sfxContextMenu.y}
              onPreviewSfx={onPreviewSfx}
              onUpdateSfxEvent={onUpdateSfxEvent}
              onRemoveSfxEvent={onRemoveSfxEvent}
              onClose={() => setSfxContextMenu(null)}
            />
          );
        })()}
    </section>
  );
}

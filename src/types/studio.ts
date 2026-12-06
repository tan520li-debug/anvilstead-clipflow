export type UiLanguage = 'zh-CN' | 'en';

export type ContentLanguage = 'zh-CN' | 'en';

export type PlatformGroup = 'domestic' | 'global';

export type PlatformId = 'douyin' | 'xiaohongshu' | 'tiktok' | 'instagram' | 'facebook';

export type AspectRatio = '9:16' | '16:9' | '3:4' | '4:5' | '1:1';

export type SpeedCurvePreset =
  | 'none'
  | 'montage'
  | 'hero'
  | 'bullet'
  | 'jump-cut'
  | 'flash-in'
  | 'flash-out';

export interface ClipKeyframe {
  id: string;
  /** Normalized time within the clip (0..1). */
  timeRatio: number;
  scale: number;
  /** Horizontal offset as percentage of canvas width (-40..40). */
  offsetX: number;
  /** Vertical offset as percentage of canvas height (-40..40). */
  offsetY: number;
  opacity: number;
  rotation?: number;
}

export interface ChromaKeyConfig {
  enabled: boolean;
  /** Target key color hex, e.g. '#00b140' (green screen) or '#0047bb' (blue screen). */
  color: string;
  /** Color similarity tolerance (0.05..0.6). */
  similarity: number;
  /** Edge feather smoothness (0.02..0.35). */
  smoothness: number;
  replaceBgMode?: 'gradient' | 'solid' | 'transparent';
  replaceBgColor?: string;
}

export interface PortraitBeautyConfig {
  enabled: boolean;
  /** Skin smoothing glow intensity (0..1). */
  smooth: number;
  /** Brightness / skin brightening (0..1). */
  brighten: number;
  /** Subtle warm rosy tint (0..1). */
  rosy: number;
}

export type OverlayKind = 'sticker' | 'fancy-text' | 'pip';

export type FancyTextStyle =
  | 'neon-pink'
  | 'gold-3d'
  | 'comic-pop'
  | 'glass-card'
  | 'red-stamp';

export type OverlayAnimation = 'none' | 'pop' | 'bounce' | 'fade' | 'slide-up' | 'float';

export type PipMaskShape = 'rect' | 'rounded' | 'circle' | 'pill';

export interface OverlayItem {
  id: string;
  kind: OverlayKind;
  label: string;
  startTime: number;
  duration: number;
  /** Center X percentage (5..95). */
  x: number;
  /** Center Y percentage (5..95). */
  y: number;
  /** Relative scale (0.3..2.5). */
  scale: number;
  rotation?: number;
  opacity?: number;
  animation?: OverlayAnimation;
  /** For sticker or fancy-text overlays. */
  text?: string;
  fancyStyle?: FancyTextStyle;
  /** For PiP / watermark image or video overlays. */
  assetId?: string;
  maskShape?: PipMaskShape;
  borderWidth?: number;
}

export type SubtitleAnimation = 'pop' | 'bounce' | 'typewriter' | 'slide-up' | 'fade';

export type TransitionType =
  | 'cut'
  | 'crossfade'
  | 'whip-pan'
  | 'zoom-punch'
  | 'spin-switch'
  | 'flash'
  | 'blur-dissolve'
  | 'push-pull'
  | 'page-flip'
  | 'iris-wipe'
  | 'curtain-split'
  | 'glitch-slice'
  | 'light-leak'
  | 'shake-impact'
  | 'rgb-split'
  | 'film-burn'
  | 'shutter-wipe'
  | 'diagonal-slice'
  | 'zoom-out-drop'
  | 'ink-fade'
  | 'motion-blur-whip'
  | 'fast-stretch'
  | 'glitch-dissolve'
  | 'split-wipe';

export type VisualEffectType =
  | 'none'
  | 'beat-pulse'
  | 'film-grain'
  | 'vhs-retro'
  | 'light-leak-glow'
  | 'dreamy-bloom'
  | 'kinetic-shake'
  | 'sparkle-dust'
  | 'vignette-cinema'
  | 'chromatic-edge';

export type ViralPluginBundleId =
  | 'none'
  | 'douyin-viral'
  | 'xhs-vlog'
  | 'cinema-film'
  | 'retro-dv';

export interface ViralPluginsConfig {
  /** Top or bottom completion progress bar (高完播进度条) */
  progressBar?: {
    enabled: boolean;
    position: 'top' | 'bottom';
    color: 'rose' | 'amber' | 'cyan' | 'white';
  };
  /** Top viral hook title banner (爆款吸睛钩子条) */
  hookBanner?: {
    enabled: boolean;
    text?: string;
    style: 'douyin-hot' | 'xhs-card' | 'cinema-minimal';
    /** 0 means full video; >0 means show only during opening N seconds */
    durationSec?: number;
  };
  /** Retro DV / Cinema camera REC viewfinder + live timecode (REC 取景框) */
  recViewfinder?: {
    enabled: boolean;
    style: 'dv-rec' | 'cinema-cam';
  };
  /** 2.35:1 cinema letterbox or film frame border (电影宽银幕/胶片框) */
  cinemaLetterbox?: {
    enabled: boolean;
    ratio: '2.35:1' | 'film-frame';
  };
  /** Live BPM / voice-reactive audio spectrum visualizer (动态声波律动条) */
  audioVisualizer?: {
    enabled: boolean;
    position: 'bottom' | 'top';
  };
  /** Dynamic clip chapter counter badge `01 / 06 · 镜头名` (动态章节角标) */
  chapterBadge?: {
    enabled: boolean;
  };
  /** Ending 2.5s interactive CTA follow/save card (结尾三连引导卡) */
  ctaEndCard?: {
    enabled: boolean;
    text?: string;
  };
}

export interface TransitionSuggestion {
  recommendedTransition: TransitionType;
  transitionName: string;
  reason: string;
  visualBridgeNote: string;
}

export interface TransitionSequenceStep {
  clipId: string;
  clipIndex: number;
  clipLabel: string;
  positionRole: string;
  recommendedTransition: TransitionType;
  transitionName: string;
  retentionReason: string;
}

export interface TransitionSequenceSuggestion {
  timelineVisualOverview: string;
  retentionStrategy: string;
  currentPositionSummary: string;
  currentRecommendedTransition: TransitionType;
  steps: TransitionSequenceStep[];
}

export type MotionType = 'ken-burns-in' | 'ken-burns-out' | 'pan-left' | 'pan-right' | 'static';

export type ColorFilter = 'natural' | 'cinematic' | 'vibrant' | 'warm-film' | 'cool-clean';

export type SubtitleStyle =
  | 'douyin-yellow'
  | 'xiaohongshu-card'
  | 'tiktok-pill'
  | 'instagram-bold'
  | 'facebook-cinema'
  | 'minimal-clean';

export type EditingStyle = 'auto' | 'beat-sync' | 'talking-head' | 'cinematic-story' | 'product-showcase';

export type NarrativeRhythmPreset = 'tense' | 'soothing' | 'narrative' | 'carnival';

export type BgmPreset =
  | 'upbeat-128'
  | 'runway-fashion-122'
  | 'tech-118'
  | 'retro-disco-116'
  | 'fresh-112'
  | 'epic-cinema-110'
  | 'french-chic-106'
  | 'suspense-104'
  | 'guofeng-100'
  | 'lofi-95'
  | 'narrative-92'
  | 'piano-warm-88'
  | 'none';

export interface BgmSuggestion {
  recommendedPreset: BgmPreset;
  moodLabel: string;
  presetName: string;
  recommendedBpm: number;
  recommendedVolume: number;
  reason: string;
  soundDesignNote: string;
}

export interface CopyrightAlternativeTrack {
  title: string;
  artistOrSource: string;
  licenseType: string;
  moodAndBpm: string;
  recommendedPreset: BgmPreset;
  recommendedBpm: number;
  reason: string;
  referenceUrl?: string;
}

export interface CopyrightGroundingSource {
  title: string;
  uri: string;
}

export interface AudioCopyrightScanResult {
  overallRisk: 'low' | 'medium' | 'high';
  riskHeadline: string;
  bgmAssessment: {
    trackName: string;
    sourceKind: 'builtin-synth' | 'custom-upload' | 'muted';
    riskLevel: 'low' | 'medium' | 'high';
    platformWarnings: string[];
    analysisNote: string;
  };
  sfxAssessment: {
    count: number;
    riskLevel: 'low' | 'medium' | 'high';
    note: string;
  };
  alternatives: CopyrightAlternativeTrack[];
  groundingSources: CopyrightGroundingSource[];
  scannedAt: string;
}

export type WorkspaceView = 'editor' | 'matrix' | 'media';

export interface MediaAiTags {
  subjects: string[];
  visuals: string[];
  sceneSummary?: string;
}

export interface AudioSilenceTrimSegment {
  startSec: number;
  endSec: number;
}

export interface AudioSilenceTrimRange {
  /** Offset from start of source media where active audio begins (seconds). */
  trimStart: number;
  /** End timestamp of the final active audio segment (seconds). */
  trimEnd: number;
  /** Combined duration of all active non-silent segments (seconds). */
  activeDuration: number;
  /** Non-silent speech/audio segments with leading, internal, and trailing silence excluded. */
  segments: AudioSilenceTrimSegment[];
  /** Total seconds of silence removed across the source video. */
  trimmedSilenceSec: number;
  /** Linear RMS threshold (0..1) applied during audio track analysis. */
  threshold: number;
}

export interface MediaAsset {
  id: string;
  name: string;
  type: 'image' | 'video';
  url: string;
  duration: number; // natural duration in seconds (for images, default 5s)
  width: number;
  height: number;
  source: 'builtin' | 'upload';
  fileSizeLabel?: string;
  aiTags?: MediaAiTags;
  audioSilenceTrim?: AudioSilenceTrimRange;
}

export interface ColorAdjustments {
  contrast: number;
  saturation: number;
  brightness: number;
  colorTempLabel?: string;
  analysisNote?: string;
}

export type DigitalHumanPipPosition = 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';

export type DigitalHumanFrameShape = 'circle' | 'rounded-card' | 'portrait-badge';

export type DigitalHumanClipMode = 'pip-overlay' | 'full-scene';

export type DigitalHumanActionId =
  | 'explain'
  | 'point'
  | 'wave'
  | 'amaze'
  | 'nod'
  | 'thumbs-up';

export type DigitalHumanEmotionId =
  | 'neutral'
  | 'excited'
  | 'serious'
  | 'suspense'
  | 'warm';

export type DigitalHumanCameraPresetId =
  | 'none'
  | 'push-in'
  | 'pull-out'
  | 'pan-sweep'
  | 'handheld-shake'
  | 'dolly-zoom';

export interface DigitalHumanCameraMotion {
  enabled: boolean;
  preset: DigitalHumanCameraPresetId;
  dollyAmount: number; // -0.25 to 0.35
  panSpeed: number; // -1.0 to 1.0
  shakeIntensity: number; // 0.0 to 1.0
  shakeFrequency: number; // 0.5 to 3.0
}

export interface DigitalHumanFacialMuscles {
  jawOpenness: number; // 0.5 to 1.6
  browLift: number; // -1.0 to 1.0
  eyeSquint: number; // 0.0 to 1.0
  smileCurve: number; // -0.6 to 1.0
  headTension: number; // 0.4 to 1.5
  lipSyncSharpness: number; // 0.6 to 1.6
}

export interface DigitalHumanEmotionAnalysis {
  emotion: DigitalHumanEmotionId;
  emotionLabel: string;
  confidence: number;
  toneSummary: string;
  prosodyMetrics?: {
    energyRms: number;
    pitchVariance: number;
    tempoBurstRate: number;
    pauseRatio: number;
  };
  muscles: DigitalHumanFacialMuscles;
  analyzedAt: string;
}

export interface DigitalHumanClipActionSuggestion {
  clipId: string;
  clipLabel: string;
  contextStage: string;
  recommendedAction: DigitalHumanActionId;
  recommendedIntensity: number;
  reason: string;
}

export interface DigitalHumanActionRecommendation {
  primaryAction: DigitalHumanActionId;
  secondaryAction?: DigitalHumanActionId;
  contextStage: string;
  confidence: number;
  reason: string;
  clipSuggestions: DigitalHumanClipActionSuggestion[];
  source: 'ai' | 'heuristic';
  analyzedAt: string;
}

export type DigitalHumanTargetLanguage =
  | 'zh-CN'
  | 'en-US'
  | 'ja-JP'
  | 'ko-KR'
  | 'es-ES'
  | 'fr-FR'
  | 'de-DE'
  | 'pt-BR'
  | 'ar-SA';

export type DigitalHumanVisemeClass =
  | 'sil'
  | 'aa'
  | 'eh'
  | 'iy'
  | 'oh'
  | 'oo'
  | 'fv'
  | 'sz';

export interface DigitalHumanPhonemeFrame {
  t: number; // keyframe timestamp (seconds) after anticipatory & global micro-offset
  viseme: DigitalHumanVisemeClass;
  jawOpen: number; // 0.0 to 1.0 calibrated mouth vertical opening
  mouthWidth: number; // 0.65 to 1.35 lateral lip spread/roundness
  pucker: number; // 0.0 to 1.0 lip rounding
  keyframeOffsetMs: number; // applied keyframe offset at this frame (-65 to +65 ms)
}

export interface DigitalHumanPhonemeAlignmentProfile {
  enabled: boolean;
  fps: number; // ~30 fps mel-spectral frame rate
  melBands: number; // 24 triangular mel filterbank bands
  keyframeOffsetMs: number; // user-tunable lip-sync keyframe timing offset (-45 to +45 ms)
  onsetAdvanceMs: number; // anticipatory co-articulation lead before vowel/plosive burst (0 to 35 ms)
  dominantVisemes: DigitalHumanVisemeClass[];
  spectralSummary: string;
  formantCentroidHz: number;
  frames: DigitalHumanPhonemeFrame[];
  analyzedAt: string;
}

export interface DigitalHumanMultilingualResult {
  sourceScript: string;
  translatedScript: string;
  targetLanguage: DigitalHumanTargetLanguage;
  targetLanguageLabel: string;
  voiceCloneSummary: string;
  baseVoice: VoiceoverVoice;
  clonedStylePrompt: string;
  audioBase64: string;
  mimeType: string;
  audioDurationSec: number;
  modelUsed?: string;
  phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
}

export interface DigitalHumanFaceRig {
  leftEye: { x: number; y: number }; // normalized 0..1 relative to image width/height (viewer's left)
  rightEye: { x: number; y: number }; // normalized 0..1 relative to image width/height (viewer's right)
  mouth: { x: number; y: number }; // normalized 0..1 center of mouth line
  mouthWidth: number; // normalized 0.05..0.32 relative to image width
  chinY: number; // normalized 0.35..0.95 bottom of chin
  faceWidth: number; // normalized 0.16..0.72 approximate cheek-to-cheek width
  source?: 'preset' | 'ai' | 'manual' | 'default';
}

export interface DigitalHumanProfile {
  id: string;
  name: string;
  createdAt: string;
  avatarAssetId?: string;
  avatarUrl: string;
  avatarMediaType: 'image' | 'video';
  personaSummary: string;
  anchorStyleTags: string[];
  baseVoice: VoiceoverVoice;
  voiceDesignPrompt: string;
  clonedVoiceId?: string;
  sampleAudioBase64?: string;
  sampleAudioMimeType?: string;
  sampleAudioDurationSec?: number;
  accentColor?: string;
  faceRig?: DigitalHumanFaceRig;
  defaultAction?: DigitalHumanActionId;
  defaultActionBlendDuration?: number; // seconds (0 to 1.5)
  defaultEmotion?: DigitalHumanEmotionId;
  defaultFacialMuscles?: DigitalHumanFacialMuscles;
  defaultCameraMotion?: DigitalHumanCameraMotion;
  defaultPhonemeAlignmentEnabled?: boolean;
  defaultPhonemeOffsetMs?: number;
}

export interface DigitalHumanClipConfig {
  profileId: string;
  profileName: string;
  avatarAssetId?: string;
  avatarUrl: string;
  avatarMediaType: 'image' | 'video';
  mode: DigitalHumanClipMode;
  pipPosition: DigitalHumanPipPosition;
  pipScale: number; // 0.22 to 0.44
  frameShape: DigitalHumanFrameShape;
  speechIntensity: number; // 0.4 to 1.5
  showLiveWaveRing: boolean;
  action?: DigitalHumanActionId;
  actionIntensity?: number; // 0.5 to 1.5
  actionBlendDuration?: number; // seconds (0 to 1.5), auto-interpolates from consecutive previous action
  blendFromAction?: DigitalHumanActionId;
  emotionMatchEnabled?: boolean;
  emotion?: DigitalHumanEmotionId;
  facialMuscles?: DigitalHumanFacialMuscles;
  emotionSummary?: string;
  cameraMotion?: DigitalHumanCameraMotion;
  phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
  faceRig?: DigitalHumanFaceRig;
  spokenScript?: string;
  targetLanguage?: DigitalHumanTargetLanguage;
  translatedScript?: string;
  linkedCueId?: string;
  accentColor?: string;
}

export type FrameExpandMode = 'mirror-extend' | 'smart-blur' | 'ambient-gradient';

export interface FrameExpandConfig {
  enabled: boolean;
  mode: FrameExpandMode;
  /** Backdrop blur radius in px (14–48, default 26). */
  blurPx?: number;
  /** Soft edge feather percentage between original photo and extended backdrop (0.04–0.24). */
  featherPct?: number;
  /** Backdrop brightness multiplier (0.55–1.12, default 0.82). */
  brightness?: number;
  /** AI-analyzed hex color matched to top/left photo edge. */
  topColor?: string;
  /** AI-analyzed hex color matched to bottom/right photo edge. */
  bottomColor?: string;
  /** AI-analyzed subtle accent ambient glow hex. */
  accentGlow?: string;
  /** Concise Simplified Chinese rationale returned by AI. */
  reason?: string;
  /** Whether AI has analyzed this clip's current media to pick its mode & colors. */
  aiAnalyzed?: boolean;
}

export interface TimelineClip {
  id: string;
  assetId: string;
  label: string;
  trimStart: number; // start offset inside source video (seconds)
  duration: number; // playback duration on timeline (seconds)
  transition: TransitionType;
  motion: MotionType;
  filter: ColorFilter;
  speed: number;
  hookTag?: string;
  motionSmoothing?: boolean;
  transitionMotionBlur?: boolean;
  transitionBlurIntensity?: number;
  colorAdjustments?: ColorAdjustments;
  digitalHuman?: DigitalHumanClipConfig;
  flipH?: boolean;
  rotation?: number; // degrees: 0 | 90 | 180 | 270
  scale?: number; // 0.6 to 2.0 (default 1)
  opacity?: number; // 0.1 to 1.0 (default 1)
  frozen?: boolean;
  frameExpand?: FrameExpandConfig;
  visualEffect?: VisualEffectType;
  visualEffectIntensity?: number; // 0.2 to 1.0 (default 0.7)
  /** CapCut/Jianying-style curve speed ramp preset. */
  speedCurve?: SpeedCurvePreset;
  /** Reverse video playback direction within this clip. */
  reversed?: boolean;
  /** Reference shot chosen after the edit. It does not replace the timeline asset. */
  libraryShot?: {
    id: string;
    source: string;
    tStart: number;
    tEnd: number;
    description: string;
  };
  /** Mute or detach the clip's original video audio track. */
  audioMuted?: boolean;
  audioDetached?: boolean;
  /** Time-based transform keyframes (0..1 normalized clip progress). */
  keyframes?: ClipKeyframe[];
  /** Chroma key (green/blue screen) background removal. */
  chromaKey?: ChromaKeyConfig;
  /** Portrait skin smoothing / brightening / rosy beauty filter. */
  beauty?: PortraitBeautyConfig;
}

export interface SubtitleSegment {
  id: string;
  startTime: number;
  duration: number;
  text: string;
  /** Optional bilingual secondary line rendered neatly beneath primary subtitle. */
  secondaryText?: string;
  style: SubtitleStyle;
  position: 'bottom' | 'center' | 'upper';
  /** Fine-tuned vertical center position as percentage of video height (10–90). */
  posY?: number;
  /** Fine-tuned horizontal center position as percentage of video width (15–85). */
  posX?: number;
  /** Font size multiplier relative to default subtitle size (0.7–1.6). */
  fontScale?: number;
  /** Word-by-word karaoke highlight synced to subtitle progress. */
  karaokeHighlight?: boolean;
  /** Subtitle entrance animation style. */
  animation?: SubtitleAnimation;
}

export interface PlatformCopy {
  platform: PlatformId;
  title: string;
  caption: string;
  hashtags: string[];
  hookOpening: string;
  ctaText: string;
}

export type VoiceoverVoice = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';
export type VoiceoverNaturalMode = 'expressive' | 'standard';
export type VoiceBreathPacing = 'tight' | 'natural' | 'relaxed';

export interface VoicePresetOption {
  id: string;
  language: ContentLanguage;
  baseVoice: VoiceoverVoice;
  labelZh: string;
  labelEn: string;
  styleTagZh: string;
  styleTagEn: string;
  personaHint: string;
}

export interface ClonedVoiceProfile {
  id: string;
  name: string;
  createdAt: string;
  sampleDurationSec: number;
  baseVoice: VoiceoverVoice;
  voiceDesignPrompt: string;
  timbreSummary: string;
  speakingPace: string;
  vocalTags: string[];
  playbackRate: number;
  eqLowGainDb: number;
  eqMidGainDb?: number;
  eqHighGainDb: number;
  expressiveness?: number; // 0.2 to 1.0
  samplePreviewBase64?: string;
  samplePreviewMimeType?: string;
}

export interface VoiceoverCue {
  id: string;
  subtitleId?: string;
  startTime: number;
  duration: number;
  text: string;
  audioBase64: string;
  mimeType: string;
  voiceName: VoiceoverVoice;
  source?: 'ai-tts' | 'mic-record' | 'upload';
  clonedVoiceId?: string;
  clonedVoiceName?: string;
  playbackRate?: number;
  eqLowGainDb?: number;
  eqMidGainDb?: number;
  eqHighGainDb?: number;
  audioDurationSec?: number;
  phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
}

export type VoiceDenoisePresetId =
  | 'balanced'
  | 'studio-gentle'
  | 'podcast-warm'
  | 'room-ac-hum'
  | 'outdoor-wind'
  | 'ai-calibrated'
  | 'custom';

export interface VoiceDenoiseProfile {
  ambientNoiseLevelDb: number;
  snrDb: number;
  clarityScoreBefore: number;
  clarityScoreAfter: number;
  detectedNoiseTypes: string[];
  highpassHz: number;
  lowpassHz: number;
  noiseGateDb: number;
  presenceBoostDb: number;
  recommendedStrength: number;
  summary: string;
  analyzedAt?: string;
}

export type MasterEqBandId = 'sub' | 'lowMid' | 'mid' | 'presence' | 'air';

export type MasterEqBands = Record<MasterEqBandId, number>;

export type MasterEqPresetId =
  | 'optimal-default'
  | 'vocal-focus'
  | 'cinema-bass'
  | 'crisp-bright'
  | 'flat'
  | 'custom';

export interface AudioConfig {
  bgmPreset: BgmPreset;
  bpm: number;
  volume: number; // 0 to 1
  customAudioUrl?: string;
  customAudioName?: string;
  voiceoverEnabled: boolean;
  voiceoverVoice?: VoiceoverVoice;
  voiceoverPresetId?: string;
  voiceoverVolume?: number; // 0 to 1
  bgmAutoDucking?: boolean;
  naturalMode?: VoiceoverNaturalMode;
  voicePersonaPrompt?: string;
  activeClonedVoiceId?: string;
  voiceDenoiseEnabled?: boolean;
  voiceDenoiseStrength?: number; // 0.1 to 1.0
  voiceDenoisePresetId?: VoiceDenoisePresetId;
  voiceDenoiseThresholdDb?: number; // -60 to -20 dB noise suppression gate threshold
  voiceDenoiseHighpassHz?: number; // 60 to 220 Hz low-cut rumble filter
  voiceDenoisePresenceBoostDb?: number; // 0 to 4.5 dB vocal clarity boost
  voiceDenoiseProfile?: VoiceDenoiseProfile;
  voiceBreathPacing?: VoiceBreathPacing; // 'tight' | 'natural' | 'relaxed'
  /** Whole-film speaking rate from the locked main line. One value for every line. */
  voicePlaybackRate?: number;
  voiceBeatSnap?: boolean; // gently align sentence onset to nearest BGM beat/half-beat
  /** Overall video master output volume multiplier (0.0 to 1.5, default 1.0 = 100%). */
  masterVolume?: number;
  /** Built-in 5-band master equalizer toggle (defaults ON with optimal broadcast curve). */
  masterEqEnabled?: boolean;
  /** Active master equalizer preset id. */
  masterEqPresetId?: MasterEqPresetId;
  /** Fine-tuned 5-band equalizer gains in dB (-12 to +12). */
  masterEqBands?: MasterEqBands;
  /** BGM fade-in duration at timeline start (seconds, 0..4). */
  bgmFadeInSec?: number;
  /** BGM fade-out duration at timeline end (seconds, 0..5). */
  bgmFadeOutSec?: number;
}

export type SfxType =
  | 'whoosh'
  | 'ding'
  | 'click'
  | 'pop'
  | 'swoosh-impact'
  | 'shimmer'
  | 'camera-shutter'
  | 'glitch-zap'
  | 'bass-drop'
  | 'riser-swell'
  | 'tape-rewind'
  | 'coin-chime'
  | 'typewriter'
  | 'drum-roll'
  | 'applause-cheer'
  | 'vinyl-scratch'
  | 'page-turn'
  | 'heartbeat-thump';

export type SfxTriggerCategory = 'transition' | 'action' | 'subtitle' | 'hook';

export interface SfxEvent {
  id: string;
  type: SfxType;
  name: string;
  time: number;
  duration: number;
  volume: number;
  category: SfxTriggerCategory;
  reason?: string;
  linkedClipId?: string;
}

export interface SfxLibrarySuggestion {
  librarySummary: string;
  events: SfxEvent[];
}

export interface PlatformProjectState {
  platform: PlatformId;
  aspectRatio: AspectRatio;
  clips: TimelineClip[];
  subtitles: SubtitleSegment[];
  copy: PlatformCopy;
  audio: AudioConfig;
  sfxEvents?: SfxEvent[];
  voiceoverCues?: VoiceoverCue[];
  /** When enabled, photos whose aspect ratio differs from the project ratio get smart background expansion instead of cropping or black bars. */
  autoFrameExpand?: boolean;
  /** Real-time short-video viral packaging plugins rendered in preview and burned into exports. */
  viralPlugins?: ViralPluginsConfig;
  /** Stickers, fancy titles, and custom PiP/watermark overlays rendered on top of video. */
  overlays?: OverlayItem[];
  /** Whole-film length the user set. Voice alignment must not move the clip total off this number. */
  lockedDurationSec?: number;
  /** Edit grammar for this film. Voice alignment biases shot length with it, and does not change the locked total. */
  editingSkeleton?: 'decrescendo' | 'ellipsis' | 'crescendo' | 'suspense' | 'linear' | 'fragment';
}

export interface DigitalHumanDriveFrameKeyframe {
  frameIndex: number;
  timeSec: number;
  jawOpen: number;
  mouthWidth: number;
  pucker: number;
  viseme: DigitalHumanVisemeClass;
  headTiltRad: number;
  poseId: DigitalHumanActionId;
  emotionId: DigitalHumanEmotionId;
}

export interface DigitalHumanDriveResponse {
  audioBase64: string;
  mimeType: string;
  voiceName: VoiceoverVoice;
  audioDurationSec: number;
  estimatedDurationSec: number;
  segmentCount: number;
  modelUsed?: string;
  phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile;
  driveFrameSequence: DigitalHumanDriveFrameKeyframe[];
  driveFrameCount: number;
  cacheHit: boolean;
  previewCachePath: string;
  cachedAt: string;
}

export interface AutoEditApiRequest {
  brief: string;
  style: EditingStyle;
  targetPlatforms: PlatformId[];
  bpm: number;
  durationTarget: number;
  contentLanguage?: ContentLanguage;
  uiLanguage?: UiLanguage;
  mediaSummary: Array<{
    index: number;
    name: string;
    type: 'image' | 'video';
    duration: number;
  }>;
}

export type ScriptVisualSourceMode = 'auto' | 'library-only' | 'ai-visual';

export type EmotionVisualKey =
  | 'warm-healing'
  | 'energetic-hype'
  | 'calm-minimal'
  | 'melancholy-cool'
  | 'luxury-cinematic'
  | 'playful-bright';

export type EmotionSceneMotif =
  | 'sunlight-bokeh'
  | 'rain-window'
  | 'neon-pulse'
  | 'horizon-mist'
  | 'aurora-flow'
  | 'warm-glow';

export interface EmotionScenePalette {
  bgTop: string;
  bgBottom: string;
  accent: string;
  glow: string;
}

export interface ScriptIntentAnalysis {
  primaryIntent: string;
  coreEmotion: string;
  emotionArc: string[];
  visualToneDirective: string;
  rewrittenScript: string;
  rewriteHighlights: string;
  matchedLibraryCount?: number;
  generatedSceneCount?: number;
  shotMatches?: Array<{
    label: string;
    emotion: string;
    visualSource: 'library' | 'ai-scene';
    matchReason: string;
  }>;
}

export type VideoRemixGoal =
  | 'auto'
  | 'highlight-remix'
  | 'viral-hook'
  | 'story-reframe'
  | 'aesthetic-grade'
  | 'fast-recap';

export type VideoToVideoMode = 'multi-remix' | 'reference-clone';

export interface VideoToVideoAnalysis {
  mode?: VideoToVideoMode;
  sourceVideoName: string;
  sourceVideoCount?: number;
  brollAssetCount?: number;
  referenceVideoName?: string;
  referencePacingTemplate?: string;
  sourceDurationSec: number;
  targetDurationSec: number;
  detectedSceneOverview: string;
  hookStrategy: string;
  droppedSegmentsNote: string;
  visualStyleApplied: string;
  highlights: Array<{
    label: string;
    sourceAssetName?: string;
    sourceAssetType?: 'video' | 'image';
    sourceStartSec: number;
    sourceEndSec: number;
    speed: number;
    score: number;
    reason: string;
  }>;
}

export interface DirectorToolAppliedRecord {
  name: string;
  summary: string;
}

export interface AutoEditApiPlatformPlan {
  platform: PlatformId;
  aspectRatio?: AspectRatio;
  bgmFadeInSec?: number;
  bgmFadeOutSec?: number;
  overlays?: OverlayItem[];
  title: string;
  caption: string;
  hashtags: string[];
  hookOpening: string;
  ctaText: string;
  clips: Array<{
    assetIndex: number;
    label: string;
    trimStart: number;
    duration: number;
    speed?: number;
    speedCurve?: SpeedCurvePreset;
    reversed?: boolean;
    keyframes?: ClipKeyframe[];
    chromaKey?: ChromaKeyConfig;
    beauty?: PortraitBeautyConfig;
    transition: TransitionType;
    motion: MotionType;
    filter: ColorFilter;
    visualEffect?: VisualEffectType;
    visualEffectIntensity?: number;
    hookTag?: string;
    emotion?: string;
    emotionKey?: EmotionVisualKey;
    libraryShot?: {
      id: string;
      source: string;
      tStart: number;
      tEnd: number;
      description: string;
    };
    visualSource?: 'library' | 'ai-scene';
    matchReason?: string;
    sceneHeadline?: string;
    sceneMotif?: EmotionSceneMotif;
    scenePalette?: EmotionScenePalette;
    scenePrompt?: string;
    sceneSearchQuery?: string;
    generatedImageDataUrl?: string;
    colorAdjustments?: {
      contrast?: number;
      saturation?: number;
      brightness?: number;
      colorTempLabel?: string;
    };
  }>;
  subtitles: Array<{
    startTime: number;
    duration: number;
    text: string;
    secondaryText?: string;
    position: 'bottom' | 'center' | 'upper';
    karaokeHighlight?: boolean;
    animation?: SubtitleAnimation;
  }>;
}

export type VoiceGender = 'female' | 'male' | 'neutral';

export interface BriefVoiceGenderAnalysis {
  recommendedGender: VoiceGender;
  recommendedVoice: VoiceoverVoice;
  confidence: number;
  toneProfile: string;
  reasoning: string;
}

export interface AutoEditApiResponse {
  projectTitle: string;
  recommendedBpm: number;
  recommendedStyle?: Exclude<EditingStyle, 'auto'>;
  recommendedBgmPreset?: BgmPreset;
  recommendedVoice?: VoiceoverVoice;
  recommendedVoiceMode?: VoiceoverNaturalMode;
  speechRate?: number;
  speechIntonation?: 'low-warm' | 'forward-bright';
  speechIntonationPrompt?: string;
  recommendedColorSummary?: string;
  recommendedViralBundle?: ViralPluginBundleId;
  aiMatchSummary?: string;
  directorToolsApplied?: DirectorToolAppliedRecord[];
  voiceGenderAnalysis?: BriefVoiceGenderAnalysis;
  intentAnalysis?: ScriptIntentAnalysis;
  videoRemixAnalysis?: VideoToVideoAnalysis;
  /** Set only when the request carried a user length. Absent for text-to-video and the 16s fallback. */
  userDurationSec?: number;
  /** Whole-film edit grammar. Timeline apply keeps this punctuation instead of swapping repeats. */
  editingSkeleton?: 'decrescendo' | 'ellipsis' | 'crescendo' | 'suspense' | 'linear' | 'fragment';
  /** Where this cut's pictures came from, based on the model the visitor added. */
  pictureRoute?: 'video-model' | 'user-images' | 'still-frames' | 'sample-images';
  platforms: AutoEditApiPlatformPlan[];
}

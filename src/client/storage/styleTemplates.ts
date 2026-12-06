import type {
  BgmPreset,
  ColorFilter,
  MasterEqPresetId,
  MotionType,
  PlatformProjectState,
  SubtitleSegment,
  SubtitleStyle,
  TransitionType,
  ViralPluginsConfig,
  VisualEffectType,
  VoiceoverVoice,
} from '../../types/studio';

export const STYLE_TEMPLATES_STORAGE_KEY = 'clipflow_brand_style_templates_v1';
const MAX_CUSTOM_TEMPLATES = 24;

export interface BrandStyleTemplate {
  id: string;
  name: string;
  description: string;
  source: 'builtin' | 'custom';
  createdAtMs: number;
  filter: ColorFilter;
  motion: MotionType;
  transition: TransitionType;
  visualEffect: VisualEffectType;
  visualEffectIntensity: number;
  subtitleStyle: SubtitleStyle;
  subtitlePosition: SubtitleSegment['position'];
  subtitleFontScale: number;
  bgmPreset: BgmPreset;
  bgmVolume: number;
  bpm: number;
  voiceoverVoice?: VoiceoverVoice;
  masterEqPresetId?: MasterEqPresetId;
  autoFrameExpand: boolean;
  viralPlugins?: ViralPluginsConfig;
}

export const BUILTIN_STYLE_TEMPLATES: BrandStyleTemplate[] = [
  {
    id: 'tpl-douyin-viral',
    name: '爆款高燃卡点',
    description: '高饱和鲜明色调 + 强缩放转场 + 抖音黄字 + 进度条与声波律动',
    source: 'builtin',
    createdAtMs: 0,
    filter: 'vibrant',
    motion: 'ken-burns-in',
    transition: 'zoom-punch',
    visualEffect: 'beat-pulse',
    visualEffectIntensity: 0.65,
    subtitleStyle: 'douyin-yellow',
    subtitlePosition: 'bottom',
    subtitleFontScale: 1.08,
    bgmPreset: 'upbeat-128',
    bgmVolume: 0.62,
    bpm: 128,
    voiceoverVoice: 'Puck',
    masterEqPresetId: 'crisp-bright',
    autoFrameExpand: true,
    viralPlugins: {
      progressBar: { enabled: true, position: 'top', color: 'rose' },
      audioVisualizer: { enabled: true, position: 'bottom' },
      chapterBadge: { enabled: true },
    },
  },
  {
    id: 'tpl-xhs-aesthetic',
    name: '质感种草笔记',
    description: '暖胶片色调 + 柔光溶解 + 小红书卡片字幕 + 轻快 Lo-Fi 节奏',
    source: 'builtin',
    createdAtMs: 0,
    filter: 'warm-film',
    motion: 'ken-burns-out',
    transition: 'light-leak',
    visualEffect: 'dreamy-bloom',
    visualEffectIntensity: 0.45,
    subtitleStyle: 'xiaohongshu-card',
    subtitlePosition: 'bottom',
    subtitleFontScale: 1.0,
    bgmPreset: 'french-chic-106',
    bgmVolume: 0.55,
    bpm: 106,
    voiceoverVoice: 'Kore',
    masterEqPresetId: 'vocal-focus',
    autoFrameExpand: true,
    viralPlugins: {
      progressBar: { enabled: true, position: 'top', color: 'amber' },
      chapterBadge: { enabled: false },
    },
  },
  {
    id: 'tpl-cinema-story',
    name: '电影叙事大片',
    description: '电影青橙调色 + 2.35:1 宽银幕黑边 + 暗角颗粒 + 宏大配乐',
    source: 'builtin',
    createdAtMs: 0,
    filter: 'cinematic',
    motion: 'pan-right',
    transition: 'blur-dissolve',
    visualEffect: 'vignette-cinema',
    visualEffectIntensity: 0.6,
    subtitleStyle: 'facebook-cinema',
    subtitlePosition: 'bottom',
    subtitleFontScale: 0.94,
    bgmPreset: 'epic-cinema-110',
    bgmVolume: 0.58,
    bpm: 110,
    voiceoverVoice: 'Charon',
    masterEqPresetId: 'cinema-bass',
    autoFrameExpand: true,
    viralPlugins: {
      cinemaLetterbox: { enabled: true, ratio: '2.35:1' },
      progressBar: { enabled: false, position: 'top', color: 'white' },
    },
  },
  {
    id: 'tpl-clean-tutorial',
    name: '极简干货教程',
    description: '清爽通透画质 + 利落切换 + 极简白字 + 清晰人声均衡器',
    source: 'builtin',
    createdAtMs: 0,
    filter: 'cool-clean',
    motion: 'static',
    transition: 'crossfade',
    visualEffect: 'none',
    visualEffectIntensity: 0.5,
    subtitleStyle: 'minimal-clean',
    subtitlePosition: 'bottom',
    subtitleFontScale: 1.0,
    bgmPreset: 'fresh-112',
    bgmVolume: 0.45,
    bpm: 112,
    voiceoverVoice: 'Zephyr',
    masterEqPresetId: 'vocal-focus',
    autoFrameExpand: true,
    viralPlugins: {
      progressBar: { enabled: true, position: 'bottom', color: 'cyan' },
      chapterBadge: { enabled: true },
    },
  },
];

export function extractStyleTemplateFromProject(
  project: PlatformProjectState,
  name: string,
  description?: string
): BrandStyleTemplate {
  const sampleClip = project.clips[1] ?? project.clips[0];
  const sampleSub = project.subtitles[0];

  return {
    id: `tpl_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim().slice(0, 48) || '我的专属风格',
    description:
      description?.trim().slice(0, 120) ||
      `来自当前工程：${sampleClip?.filter ?? 'cinematic'} 调色 · ${project.audio.bpm} BPM`,
    source: 'custom',
    createdAtMs: Date.now(),
    filter: sampleClip?.filter ?? 'cinematic',
    motion: sampleClip?.motion ?? 'ken-burns-in',
    transition: sampleClip?.transition && sampleClip.transition !== 'cut' ? sampleClip.transition : 'zoom-punch',
    visualEffect: sampleClip?.visualEffect ?? 'none',
    visualEffectIntensity: sampleClip?.visualEffectIntensity ?? 0.65,
    subtitleStyle: sampleSub?.style ?? 'douyin-yellow',
    subtitlePosition: sampleSub?.position ?? 'bottom',
    subtitleFontScale: sampleSub?.fontScale ?? 1.0,
    bgmPreset: project.audio.bgmPreset,
    bgmVolume: project.audio.volume,
    bpm: project.audio.bpm,
    voiceoverVoice: project.audio.voiceoverVoice,
    masterEqPresetId: project.audio.masterEqPresetId,
    autoFrameExpand: project.autoFrameExpand ?? true,
    viralPlugins: project.viralPlugins ? JSON.parse(JSON.stringify(project.viralPlugins)) : undefined,
  };
}

export function applyStyleTemplateToProject(
  project: PlatformProjectState,
  template: BrandStyleTemplate
): PlatformProjectState {
  return {
    ...project,
    autoFrameExpand: template.autoFrameExpand,
    viralPlugins: template.viralPlugins
      ? JSON.parse(JSON.stringify(template.viralPlugins))
      : project.viralPlugins,
    clips: project.clips.map((clip, idx) => ({
      ...clip,
      filter: template.filter,
      motion: template.motion,
      transition: idx === 0 ? 'cut' : template.transition,
      visualEffect: template.visualEffect,
      visualEffectIntensity: template.visualEffectIntensity,
    })),
    subtitles: project.subtitles.map((sub) => ({
      ...sub,
      style: template.subtitleStyle,
      position: template.subtitlePosition,
      fontScale: template.subtitleFontScale,
    })),
    audio: {
      ...project.audio,
      bgmPreset: template.bgmPreset,
      volume: template.bgmVolume,
      bpm: template.bpm,
      ...(template.voiceoverVoice ? { voiceoverVoice: template.voiceoverVoice } : {}),
      ...(template.masterEqPresetId ? { masterEqPresetId: template.masterEqPresetId } : {}),
    },
  };
}

export function loadCustomStyleTemplates(): BrandStyleTemplate[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STYLE_TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is BrandStyleTemplate => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'))
      .slice(0, MAX_CUSTOM_TEMPLATES);
  } catch {
    return [];
  }
}

export function saveCustomStyleTemplates(templates: BrandStyleTemplate[]): void {
  if (typeof window === 'undefined') return;
  try {
    const customOnly = templates.filter((t) => t.source === 'custom').slice(0, MAX_CUSTOM_TEMPLATES);
    window.localStorage.setItem(STYLE_TEMPLATES_STORAGE_KEY, JSON.stringify(customOnly));
  } catch {
    // ignore storage quota restrictions
  }
}

export function renameCustomStyleTemplate(
  templates: BrandStyleTemplate[],
  id: string,
  nextName: string
): BrandStyleTemplate[] {
  const trimmed = nextName.trim().slice(0, 48);
  if (!trimmed) return templates;
  return templates.map((tpl) =>
    tpl.id === id && tpl.source === 'custom' ? { ...tpl, name: trimmed } : tpl
  );
}

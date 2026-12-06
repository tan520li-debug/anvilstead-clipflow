import type {
  AutoEditApiPlatformPlan,
  AutoEditApiResponse,
  BgmPreset,
  ColorFilter,
  ContentLanguage,
  EditingStyle,
  EmotionVisualKey,
  MediaAsset,
  MotionType,
  NarrativeRhythmPreset,
  PlatformGroup,
  PlatformId,
  PlatformProjectState,
  SfxEvent,
  SfxType,
  SubtitleSegment,
  SubtitleStyle,
  TimelineClip,
  TransitionType,
  UiLanguage,
  ViralPluginBundleId,
  VisualEffectType,
  VoiceBreathPacing,
  VoiceoverCue,
  VoiceoverNaturalMode,
  VoiceoverVoice,
  VoicePresetOption,
} from '../types/studio';
import { apiFetch } from '../client/api/http';
import {
  ALL_TRANSITION_IDS,
  ALL_VISUAL_EFFECT_IDS,
  getViralPluginBundleConfig,
  isValidViralPluginBundle,
} from './effectsCatalog';
import { boundsForClips, placeSuggestedSfxEvents } from '../domain/timeline/placeSfx';
import { VALID_BGM_PRESETS } from './audioCatalog';
import { ensureAutoEditPlatforms } from './ensureAutoEditPlatforms';
import {
  coreEmotionTurn,
  fitDurationsToTarget,
  skeletonShapeWeight,
  stagesOnSpokenOrder,
  type FilmSkeleton,
} from './timelineFit';
import { extractVideoKeyframes } from './videoFrameExtractor';
import { selectVoicePersonaForContext } from './voicePersonaCatalog';

export const ALL_PLATFORM_IDS: PlatformId[] = [
  'douyin',
  'xiaohongshu',
  'tiktok',
  'instagram',
  'facebook',
];

export const PLATFORM_GROUPS: Array<{
  id: PlatformGroup;
  platforms: PlatformId[];
}> = [
  { id: 'domestic', platforms: ['douyin', 'xiaohongshu'] },
  { id: 'global', platforms: ['tiktok', 'instagram', 'facebook'] },
];

export const VOICE_PRESET_CATALOG: VoicePresetOption[] = [
  // Chinese (Mandarin) Voices
  {
    id: 'zh-kore',
    language: 'zh-CN',
    baseVoice: 'Kore',
    labelZh: '星澜 · 温润知性女声',
    labelEn: 'Xinglan · Warm Female Studio',
    styleTagZh: '好物科普 / 温柔穿透',
    styleTagEn: 'Mandarin · Warm & Clear',
    personaHint: 'Speak in natural, warm, articulate Mandarin Chinese with conversational studio clarity.',
  },
  {
    id: 'zh-zephyr',
    language: 'zh-CN',
    baseVoice: 'Zephyr',
    labelZh: '清风 · 轻快种草青年',
    labelEn: 'Qingfeng · Bright Youth',
    styleTagZh: '小红书 / 日常分享',
    styleTagEn: 'Mandarin · Crisp & Light',
    personaHint: 'Speak in upbeat, light, approachable Mandarin Chinese suited for lifestyle and product notes.',
  },
  {
    id: 'zh-puck',
    language: 'zh-CN',
    baseVoice: 'Puck',
    labelZh: '元气阿橘 · 高燃钩子音',
    labelEn: 'Aju · Energetic Hook',
    styleTagZh: '抖音爆款 / 前3秒抓耳',
    styleTagEn: 'Mandarin · Punchy Hook',
    personaHint: 'Speak in lively, expressive Mandarin Chinese with energetic 3-second short-video hook cadence.',
  },
  {
    id: 'zh-charon',
    language: 'zh-CN',
    baseVoice: 'Charon',
    labelZh: '阿澈 · 沉稳科技男声',
    labelEn: 'Ache · Calm Tech Host',
    styleTagZh: '数码评测 / 深度拆解',
    styleTagEn: 'Mandarin · Steady Baritone',
    personaHint: 'Speak in calm, authoritative, well-paced Mandarin Chinese suited for tech reviews and insights.',
  },
  {
    id: 'zh-fenrir',
    language: 'zh-CN',
    baseVoice: 'Fenrir',
    labelZh: '墨沉 · 电影磁性旁白',
    labelEn: 'Mochen · Cinema Narrator',
    styleTagZh: '故事叙事 / 高级质感',
    styleTagEn: 'Mandarin · Deep Cinema',
    personaHint: 'Speak in deep, resonant, cinematic Mandarin Chinese with deliberate storytelling pauses.',
  },
  // English Voices
  {
    id: 'en-kore',
    language: 'en',
    baseVoice: 'Kore',
    labelZh: 'Claire · 美式亲和女声',
    labelEn: 'Claire · Warm Studio Host',
    styleTagZh: 'Reels 分享 / 自然清楚',
    styleTagEn: 'English · Warm & Conversational',
    personaHint: 'Speak in fluent, warm American English with crisp modern creator pacing.',
  },
  {
    id: 'en-zephyr',
    language: 'en',
    baseVoice: 'Zephyr',
    labelZh: 'Skyler · 明快生活方式音',
    labelEn: 'Skyler · Bright Creator',
    styleTagZh: 'TikTok Vlog / 清爽节奏',
    styleTagEn: 'English · Upbeat & Airy',
    personaHint: 'Speak in bright, natural English with effortless lifestyle vlog rhythm.',
  },
  {
    id: 'en-puck',
    language: 'en',
    baseVoice: 'Puck',
    labelZh: 'Leo · 高能爆款开场音',
    labelEn: 'Leo · Snappy Hook Narrator',
    styleTagZh: 'TikTok 快切 / 强吸睛',
    styleTagEn: 'English · Punchy & Energetic',
    personaHint: 'Speak in dynamic, high-retention American English designed for snappy TikTok hooks.',
  },
  {
    id: 'en-charon',
    language: 'en',
    baseVoice: 'Charon',
    labelZh: 'Marcus · 理性科技解说音',
    labelEn: 'Marcus · Tech Documentary',
    styleTagZh: '评测对比 / 沉稳可信',
    styleTagEn: 'English · Measured & Credible',
    personaHint: 'Speak in composed, articulate English with trustworthy product-review authority.',
  },
  {
    id: 'en-fenrir',
    language: 'en',
    baseVoice: 'Fenrir',
    labelZh: 'Julian · 电影深沉低音',
    labelEn: 'Julian · Deep Cinema Baritone',
    styleTagZh: '剧情旁白 / 电影感',
    styleTagEn: 'English · Cinematic Baritone',
    personaHint: 'Speak in rich, cinematic English baritone with dramatic emphasis and studio poise.',
  },
];

export function getVoicePresetById(id?: string): VoicePresetOption | undefined {
  if (!id) return undefined;
  return VOICE_PRESET_CATALOG.find((v) => v.id === id);
}

export function resolveVoicePresetForSelection(
  voice: VoicePresetOption['baseVoice'] | undefined,
  contentLang: ContentLanguage,
  presetId?: string
): VoicePresetOption {
  const exact = getVoicePresetById(presetId);
  if (exact) return exact;
  const matched = VOICE_PRESET_CATALOG.find(
    (v) => v.language === contentLang && v.baseVoice === (voice ?? 'Kore')
  );
  return matched ?? VOICE_PRESET_CATALOG[0];
}

export const BUILTIN_MEDIA_ASSETS: MediaAsset[] = [
  {
    id: 'asset-beans',
    name: '晨光现磨咖啡豆.jpg',
    type: 'image',
    url: '/assets/samples/clip_coffee_beans_1794793909771.jpg',
    duration: 5,
    width: 1080,
    height: 1920,
    source: 'builtin',
    aiTags: {
      subjects: ['美食', '产品'],
      visuals: ['暖色', '低调'],
      sceneSummary: '烘焙咖啡豆落入磨豆机特写',
    },
  },
  {
    id: 'asset-pourover',
    name: '手冲V60蒸汽特写.jpg',
    type: 'image',
    url: '/assets/samples/clip_pourover_steam_1794793908801.jpg',
    duration: 5,
    width: 1080,
    height: 1920,
    source: 'builtin',
    aiTags: {
      subjects: ['美食', '人物'],
      visuals: ['暖色', '低调'],
      sceneSummary: '手冲壶注水与蒸汽升腾',
    },
  },
  {
    id: 'asset-swirl',
    name: '浓缩燕麦拿铁融合.jpg',
    type: 'image',
    url: '/assets/samples/clip_espresso_swirl_1794793910971.jpg',
    duration: 5,
    width: 1080,
    height: 1920,
    source: 'builtin',
    aiTags: {
      subjects: ['美食', '产品'],
      visuals: ['暖色', '高调'],
      sceneSummary: '浓缩咖啡注入冰燕麦奶',
    },
  },
  {
    id: 'asset-desk',
    name: '窗边极简创作桌面.jpg',
    type: 'image',
    url: '/assets/samples/clip_creator_desk_1794793911719.jpg',
    duration: 5,
    width: 1080,
    height: 1920,
    source: 'builtin',
    aiTags: {
      subjects: ['风景', '产品'],
      visuals: ['高调', '冷色'],
      sceneSummary: '明亮窗景与极简工作桌面',
    },
  },
];

export const PLATFORM_META: Record<
  PlatformId,
  {
    id: PlatformId;
    group: PlatformGroup;
    label: string;
    labelEn: string;
    shortLabel: string;
    shortLabelEn: string;
    defaultSubtitleStyle: SubtitleStyle;
    defaultBgm: BgmPreset;
    defaultBpm: number;
    specSummary: string;
    specSummaryEn: string;
    estimatedCampaignValueUsd: number;
  }
> = {
  douyin: {
    id: 'douyin',
    group: 'domestic',
    label: '抖音 Douyin',
    labelEn: 'Douyin (抖音)',
    shortLabel: '抖音',
    shortLabelEn: 'Douyin',
    defaultSubtitleStyle: 'douyin-yellow',
    defaultBgm: 'upbeat-128',
    defaultBpm: 128,
    specSummary: '9:16 竖屏 · 黄金前3秒强钩子 · 中文黄字黑边动效字幕',
    specSummaryEn: '9:16 Vertical · 3s Golden Hook · Classic Yellow-Outline Captions',
    estimatedCampaignValueUsd: 185,
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    group: 'domestic',
    label: '小红书',
    labelEn: 'Xiaohongshu (RED)',
    shortLabel: '小红书',
    shortLabelEn: 'RED / XHS',
    defaultSubtitleStyle: 'xiaohongshu-card',
    defaultBgm: 'fresh-112',
    defaultBpm: 112,
    specSummary: '9:16 竖屏 · 质感种草氛围感 · 奶油卡片高亮字幕',
    specSummaryEn: '9:16 Vertical · Aesthetic Lifestyle Notes · Cream Card Captions',
    estimatedCampaignValueUsd: 160,
  },
  tiktok: {
    id: 'tiktok',
    group: 'global',
    label: 'TikTok',
    labelEn: 'TikTok',
    shortLabel: 'TikTok',
    shortLabelEn: 'TikTok',
    defaultSubtitleStyle: 'tiktok-pill',
    defaultBgm: 'tech-118',
    defaultBpm: 118,
    specSummary: '9:16 竖屏 · 快节奏卡点 · 原生白底胶囊字幕',
    specSummaryEn: '9:16 Vertical · Fast Beat Cuts · Native White Pill Captions',
    estimatedCampaignValueUsd: 240,
  },
  instagram: {
    id: 'instagram',
    group: 'global',
    label: 'Instagram Reels',
    labelEn: 'Instagram Reels',
    shortLabel: 'Instagram',
    shortLabelEn: 'Instagram',
    defaultSubtitleStyle: 'instagram-bold',
    defaultBgm: 'fresh-112',
    defaultBpm: 114,
    specSummary: '9:16 竖屏 · 审美构图与节奏留存 · IG 粗体杂志字幕',
    specSummaryEn: '9:16 Vertical · Aesthetic Story Flow · Bold Editorial Captions',
    estimatedCampaignValueUsd: 265,
  },
  facebook: {
    id: 'facebook',
    group: 'global',
    label: 'Facebook Reels',
    labelEn: 'Facebook Reels',
    shortLabel: 'Facebook',
    shortLabelEn: 'Facebook',
    defaultSubtitleStyle: 'facebook-cinema',
    defaultBgm: 'lofi-95',
    defaultBpm: 95,
    specSummary: '4:5 信息流 · 叙事完播曲线 · 影院级半透明底字幕',
    specSummaryEn: '4:5 Feed · Story Retention Arc · Editorial Lower Captions',
    estimatedCampaignValueUsd: 195,
  },
};

export function getPlatformLabel(pid: PlatformId, uiLang: UiLanguage, short = false): string {
  const meta = PLATFORM_META[pid];
  if (!meta) return pid;
  if (uiLang === 'zh-CN') return short ? meta.shortLabel : meta.label;
  return short ? meta.shortLabelEn : meta.labelEn;
}

/** One Chinese cut and one English cut. The same file can be posted to any platform. */
export const EDITION_IDS: readonly PlatformId[] = ['douyin', 'tiktok'];

export function editionLabel(id: PlatformId, uiLang: UiLanguage = 'zh-CN'): string {
  if (id === 'douyin') return uiLang === 'en' ? 'Chinese cut' : '中文版';
  if (id === 'tiktok') return uiLang === 'en' ? 'English cut' : '英文版';
  return getPlatformLabel(id, uiLang, true);
}

export function resolveGenerationAssets(
  assets: MediaAsset[],
  selectedAssetIds: string[]
): MediaAsset[] {
  const stills = assets.filter((asset) => asset.type !== 'video');
  const fallback = BUILTIN_MEDIA_ASSETS.filter((asset) => asset.type !== 'video');
  if (selectedAssetIds.length > 0) {
    const selectedSet = new Set(selectedAssetIds);
    const chosen = stills.filter((asset) => selectedSet.has(asset.id));
    if (chosen.length > 0) return chosen;
  }
  const uploaded = stills.filter((asset) => asset.source === 'upload');
  if (uploaded.length > 0) return uploaded;
  return stills.length > 0 ? stills : fallback;
}

export function createEmptyPlatformProjects(): Record<PlatformId, PlatformProjectState> {
  const base = createInitialPlatformProjects();
  const empty = {} as Record<PlatformId, PlatformProjectState>;
  for (const pid of ALL_PLATFORM_IDS) {
    const template = base[pid];
    empty[pid] = {
      ...template,
      clips: [],
      subtitles: [],
      voiceoverCues: [],
      sfxEvents: [],
      copy: {
        platform: pid,
        title: '',
        caption: '',
        hashtags: [],
        hookOpening: '',
        ctaText: '',
      },
      audio: {
        ...template.audio,
        voiceoverEnabled: false,
        customAudioUrl: undefined,
      },
    };
  }
  return empty;
}

export function createInitialPlatformProjects(): Record<PlatformId, PlatformProjectState> {
  return {
    douyin: {
      platform: 'douyin',
      aspectRatio: '9:16',
      autoFrameExpand: true,
      clips: [
        {
          id: 'dy-c1',
          assetId: 'asset-beans',
          label: '开场黄金钩子 · 落豆特写',
          trimStart: 0,
          duration: 2.2,
          transition: 'cut',
          motion: 'ken-burns-in',
          filter: 'warm-film',
          speed: 1,
          hookTag: '前3秒吸睛',
        },
        {
          id: 'dy-c2',
          assetId: 'asset-pourover',
          label: '中段节奏 · 手冲注水升腾',
          trimStart: 0,
          duration: 2.6,
          transition: 'zoom-punch',
          motion: 'pan-left',
          filter: 'cinematic',
          speed: 1,
        },
        {
          id: 'dy-c3',
          assetId: 'asset-swirl',
          label: '高潮卡点 · 浓缩奶咖融合',
          trimStart: 0,
          duration: 2.6,
          transition: 'whip-pan',
          motion: 'ken-burns-out',
          filter: 'vibrant',
          speed: 1,
        },
        {
          id: 'dy-c4',
          assetId: 'asset-desk',
          label: '结尾引导 · 晨间工作桌面',
          trimStart: 0,
          duration: 2.6,
          transition: 'crossfade',
          motion: 'ken-burns-in',
          filter: 'warm-film',
          speed: 1,
        },
      ],
      subtitles: [
        {
          id: 'dy-s1',
          startTime: 0.1,
          duration: 2.0,
          text: '早上3分钟，复刻咖啡店高级感',
          style: 'douyin-yellow',
          position: 'bottom',
        },
        {
          id: 'dy-s2',
          startTime: 2.2,
          duration: 2.5,
          text: '92度水温细水流画圈焖蒸',
          style: 'douyin-yellow',
          position: 'bottom',
        },
        {
          id: 'dy-s3',
          startTime: 4.8,
          duration: 2.5,
          text: '浓缩液缓缓沉入冰燕麦奶',
          style: 'douyin-yellow',
          position: 'bottom',
        },
        {
          id: 'dy-s4',
          startTime: 7.4,
          duration: 2.4,
          text: '点个收藏，明早跟着试一杯',
          style: 'douyin-yellow',
          position: 'bottom',
        },
      ],
      copy: {
        platform: 'douyin',
        title: '早八人3分钟居家手冲，丝滑拿铁一口唤醒状态',
        caption: '不用排队买35块的咖啡，在家用15克豆子就能做出绵密油脂与干净风味。评论区扣“参数”领冲煮比例表。',
        hashtags: ['手冲咖啡', '居家咖啡馆', '早八人日常', '生活仪式感', '好物分享'],
        hookOpening: '早上3分钟，复刻咖啡店高级感',
        ctaText: '点赞收藏，明早跟着做',
      },
      audio: {
        bgmPreset: 'upbeat-128',
        bpm: 128,
        volume: 0.65,
        voiceoverEnabled: false,
        voiceoverVoice: 'Kore',
        voiceoverPresetId: 'zh-kore',
        voiceoverVolume: 0.95,
        bgmAutoDucking: true,
        naturalMode: 'expressive',
      },
      sfxEvents: [],
      voiceoverCues: [],
    },
    xiaohongshu: {
      platform: 'xiaohongshu',
      aspectRatio: '9:16',
      autoFrameExpand: true,
      clips: [
        {
          id: 'xhs-c1',
          assetId: 'asset-desk',
          label: '氛围开场 · 晨光窗边桌面',
          trimStart: 0,
          duration: 2.4,
          transition: 'cut',
          motion: 'ken-burns-in',
          filter: 'warm-film',
          speed: 1,
          hookTag: '封面质感定调',
        },
        {
          id: 'xhs-c2',
          assetId: 'asset-beans',
          label: '细节特写 · 现磨烘豆质感',
          trimStart: 0,
          duration: 2.4,
          transition: 'crossfade',
          motion: 'pan-right',
          filter: 'natural',
          speed: 1,
        },
        {
          id: 'xhs-c3',
          assetId: 'asset-pourover',
          label: '治愈瞬间 · 92°C 蒸汽注水',
          trimStart: 0,
          duration: 2.6,
          transition: 'blur-dissolve',
          motion: 'ken-burns-out',
          filter: 'warm-film',
          speed: 1,
        },
        {
          id: 'xhs-c4',
          assetId: 'asset-swirl',
          label: '高光特写 · 燕麦拿铁云朵融合',
          trimStart: 0,
          duration: 2.6,
          transition: 'crossfade',
          motion: 'ken-burns-in',
          filter: 'vibrant',
          speed: 1,
        },
      ],
      subtitles: [
        {
          id: 'xhs-s1',
          startTime: 0.1,
          duration: 2.2,
          text: '把咖啡馆搬进清晨 7 点的书桌',
          style: 'xiaohongshu-card',
          position: 'bottom',
        },
        {
          id: 'xhs-s2',
          startTime: 2.4,
          duration: 2.3,
          text: '中浅烘豆子研磨出柑橘花香',
          style: 'xiaohongshu-card',
          position: 'bottom',
        },
        {
          id: 'xhs-s3',
          startTime: 4.8,
          duration: 2.5,
          text: '注水闷蒸的那 30 秒最治愈',
          style: 'xiaohongshu-card',
          position: 'bottom',
        },
        {
          id: 'xhs-s4',
          startTime: 7.4,
          duration: 2.4,
          text: '配方放评论区啦，姐妹们快码住',
          style: 'xiaohongshu-card',
          position: 'bottom',
        },
      ],
      copy: {
        platform: 'xiaohongshu',
        title: '独居晨间仪式感｜3 分钟复刻好喝到尖叫的居家冰燕麦拿铁',
        caption: '早起不用赶着去买咖啡啦！15g 豆子 + 225ml 水温 92°C，倒入冰燕麦奶的一瞬间真的太治愈了。你们早八都喝什么提神？',
        hashtags: ['居家咖啡角', '晨间仪式感', '小红书vlog', '手冲咖啡分享', '治愈系日常'],
        hookOpening: '把咖啡馆搬进清晨 7 点的书桌',
        ctaText: '喜欢这篇记得点赞收藏防走丢',
      },
      audio: {
        bgmPreset: 'fresh-112',
        bpm: 112,
        volume: 0.62,
        voiceoverEnabled: false,
        voiceoverVoice: 'Zephyr',
        voiceoverPresetId: 'zh-zephyr',
        voiceoverVolume: 0.95,
        bgmAutoDucking: true,
        naturalMode: 'expressive',
      },
      sfxEvents: [],
      voiceoverCues: [],
    },
    tiktok: {
      platform: 'tiktok',
      aspectRatio: '9:16',
      autoFrameExpand: true,
      clips: [
        {
          id: 'tk-c1',
          assetId: 'asset-swirl',
          label: 'Hook · Espresso Swirl Macro',
          trimStart: 0,
          duration: 2.0,
          transition: 'cut',
          motion: 'ken-burns-in',
          filter: 'vibrant',
          speed: 1,
          hookTag: 'Visual Hook',
        },
        {
          id: 'tk-c2',
          assetId: 'asset-beans',
          label: 'Beat 2 · Fresh Bean Grind',
          trimStart: 0,
          duration: 2.0,
          transition: 'flash',
          motion: 'pan-right',
          filter: 'warm-film',
          speed: 1,
        },
        {
          id: 'tk-c3',
          assetId: 'asset-pourover',
          label: 'Beat 3 · Steady Pour Steam',
          trimStart: 0,
          duration: 2.4,
          transition: 'whip-pan',
          motion: 'ken-burns-out',
          filter: 'cinematic',
          speed: 1,
        },
        {
          id: 'tk-c4',
          assetId: 'asset-desk',
          label: 'Outro · Morning Desk Setup',
          trimStart: 0,
          duration: 2.4,
          transition: 'zoom-punch',
          motion: 'ken-burns-in',
          filter: 'natural',
          speed: 1,
        },
      ],
      subtitles: [
        {
          id: 'tk-s1',
          startTime: 0.1,
          duration: 1.8,
          text: 'Stop buying $7 iced lattes',
          style: 'tiktok-pill',
          position: 'center',
        },
        {
          id: 'tk-s2',
          startTime: 2.0,
          duration: 1.9,
          text: 'Fresh medium-roast grind',
          style: 'tiktok-pill',
          position: 'bottom',
        },
        {
          id: 'tk-s3',
          startTime: 4.0,
          duration: 2.3,
          text: 'Slow bloom unlocks sweet aroma',
          style: 'tiktok-pill',
          position: 'bottom',
        },
        {
          id: 'tk-s4',
          startTime: 6.4,
          duration: 2.3,
          text: 'Save this 3-minute ritual',
          style: 'tiktok-pill',
          position: 'bottom',
        },
      ],
      copy: {
        platform: 'tiktok',
        title: '3-Minute Morning Pour-Over & Iced Oat Latte Ritual',
        caption: 'The easiest café-level morning workflow right from your desk. No fancy espresso machine needed—just fresh beans and steady water flow.',
        hashtags: ['coffeetok', 'morningritual', 'pourovercoffee', 'aestheticdesk', 'baristahome'],
        hookOpening: 'Stop buying $7 iced lattes',
        ctaText: 'Save for tomorrow morning',
      },
      audio: {
        bgmPreset: 'tech-118',
        bpm: 118,
        volume: 0.65,
        voiceoverEnabled: false,
        voiceoverVoice: 'Puck',
        voiceoverPresetId: 'en-puck',
        voiceoverVolume: 0.95,
        bgmAutoDucking: true,
        naturalMode: 'expressive',
      },
      sfxEvents: [],
      voiceoverCues: [],
    },
    instagram: {
      platform: 'instagram',
      aspectRatio: '9:16',
      autoFrameExpand: true,
      clips: [
        {
          id: 'ig-c1',
          assetId: 'asset-pourover',
          label: 'Reels Opener · Warm Pour Steam',
          trimStart: 0,
          duration: 2.4,
          transition: 'cut',
          motion: 'ken-burns-in',
          filter: 'warm-film',
          speed: 1,
          hookTag: 'Aesthetic Hook',
        },
        {
          id: 'ig-c2',
          assetId: 'asset-beans',
          label: 'Macro Cut · Roasted Beans',
          trimStart: 0,
          duration: 2.2,
          transition: 'crossfade',
          motion: 'pan-left',
          filter: 'cinematic',
          speed: 1,
        },
        {
          id: 'ig-c3',
          assetId: 'asset-swirl',
          label: 'Hero Reveal · Iced Oat Swirl',
          trimStart: 0,
          duration: 2.6,
          transition: 'zoom-punch',
          motion: 'ken-burns-out',
          filter: 'vibrant',
          speed: 1,
        },
        {
          id: 'ig-c4',
          assetId: 'asset-desk',
          label: 'Final Frame · Creator Desk',
          trimStart: 0,
          duration: 2.6,
          transition: 'crossfade',
          motion: 'ken-burns-in',
          filter: 'natural',
          speed: 1,
        },
      ],
      subtitles: [
        {
          id: 'ig-s1',
          startTime: 0.1,
          duration: 2.2,
          text: 'MY 3-MINUTE STUDIO COFFEE RITUAL',
          style: 'instagram-bold',
          position: 'bottom',
        },
        {
          id: 'ig-s2',
          startTime: 2.4,
          duration: 2.1,
          text: 'FRESH BEANS · STEADY BLOOMING',
          style: 'instagram-bold',
          position: 'bottom',
        },
        {
          id: 'ig-s3',
          startTime: 4.6,
          duration: 2.5,
          text: 'VELVET OAT MILK POUR OVER ICE',
          style: 'instagram-bold',
          position: 'bottom',
        },
        {
          id: 'ig-s4',
          startTime: 7.2,
          duration: 2.4,
          text: 'SEND THIS TO YOUR COFFEE BUDDY',
          style: 'instagram-bold',
          position: 'bottom',
        },
      ],
      copy: {
        platform: 'instagram',
        title: 'Quiet Desk Mornings & Café-Grade Iced Oat Latte in 3 Minutes',
        caption: 'Proof that you do not need an expensive café bar for a clean, velvety morning brew. Tap Save so you can recreate the exact pour ratio tomorrow.',
        hashtags: ['reelsaesthetic', 'morningcoffee', 'homecafe', 'creatordesk', 'oatlatte'],
        hookOpening: 'MY 3-MINUTE STUDIO COFFEE RITUAL',
        ctaText: 'Save & share with your morning coffee partner',
      },
      audio: {
        bgmPreset: 'fresh-112',
        bpm: 114,
        volume: 0.62,
        voiceoverEnabled: false,
        voiceoverVoice: 'Kore',
        voiceoverPresetId: 'en-kore',
        voiceoverVolume: 0.95,
        bgmAutoDucking: true,
        naturalMode: 'expressive',
      },
      sfxEvents: [],
      voiceoverCues: [],
    },
    facebook: {
      platform: 'facebook',
      aspectRatio: '4:5',
      autoFrameExpand: true,
      clips: [
        {
          id: 'fb-c1',
          assetId: 'asset-desk',
          label: 'Opening · Calm Studio Morning',
          trimStart: 0,
          duration: 2.8,
          transition: 'cut',
          motion: 'ken-burns-in',
          filter: 'natural',
          speed: 1,
          hookTag: 'Story Intro',
        },
        {
          id: 'fb-c2',
          assetId: 'asset-beans',
          label: 'Step 1 · Selecting Whole Beans',
          trimStart: 0,
          duration: 2.6,
          transition: 'crossfade',
          motion: 'ken-burns-out',
          filter: 'warm-film',
          speed: 1,
        },
        {
          id: 'fb-c3',
          assetId: 'asset-pourover',
          label: 'Step 2 · Controlled Extraction',
          trimStart: 0,
          duration: 2.8,
          transition: 'crossfade',
          motion: 'pan-left',
          filter: 'cinematic',
          speed: 1,
        },
        {
          id: 'fb-c4',
          assetId: 'asset-swirl',
          label: 'Finish · Velvet Oat Finish',
          trimStart: 0,
          duration: 2.8,
          transition: 'crossfade',
          motion: 'ken-burns-in',
          filter: 'vibrant',
          speed: 1,
        },
      ],
      subtitles: [
        {
          id: 'fb-s1',
          startTime: 0.1,
          duration: 2.6,
          text: 'How a slow 3-minute coffee ritual changes your focus',
          style: 'facebook-cinema',
          position: 'bottom',
        },
        {
          id: 'fb-s2',
          startTime: 2.8,
          duration: 2.5,
          text: 'Step 1: Grind fresh beans right before brewing',
          style: 'facebook-cinema',
          position: 'bottom',
        },
        {
          id: 'fb-s3',
          startTime: 5.4,
          duration: 2.7,
          text: 'Step 2: Pour gently in concentric circles for clarity',
          style: 'facebook-cinema',
          position: 'bottom',
        },
        {
          id: 'fb-s4',
          startTime: 8.2,
          duration: 2.6,
          text: 'Share this with a friend who loves quiet mornings',
          style: 'facebook-cinema',
          position: 'bottom',
        },
      ],
      copy: {
        platform: 'facebook',
        title: 'Why Creators Are Switching to This 3-Minute Morning Coffee Workflow',
        caption: 'Before opening emails or timelines, taking three mindful minutes to brew fresh coffee sets the tone for deep work. Which step is your favorite?',
        hashtags: ['MorningRoutine', 'CoffeeLovers', 'CreatorWorkspace', 'ReelsTips'],
        hookOpening: 'How a slow 3-minute coffee ritual changes your focus',
        ctaText: 'Share with someone who needs a calm morning',
      },
      audio: {
        bgmPreset: 'lofi-95',
        bpm: 95,
        volume: 0.6,
        voiceoverEnabled: false,
        voiceoverVoice: 'Charon',
        voiceoverPresetId: 'en-charon',
        voiceoverVolume: 0.95,
        bgmAutoDucking: true,
        naturalMode: 'expressive',
      },
      sfxEvents: [],
      voiceoverCues: [],
    },
  };
}

const VALID_TRANSITIONS: TransitionType[] = ALL_TRANSITION_IDS;
const VALID_VISUAL_EFFECTS: VisualEffectType[] = ALL_VISUAL_EFFECT_IDS;
const VALID_MOTIONS: MotionType[] = ['ken-burns-in', 'ken-burns-out', 'pan-left', 'pan-right', 'static'];
const VALID_FILTERS: ColorFilter[] = ['natural', 'cinematic', 'vibrant', 'warm-film', 'cool-clean'];

const VALID_VOICES: VoiceoverVoice[] = ['Kore', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];
const VALID_VOICE_MODES: VoiceoverNaturalMode[] = ['expressive', 'standard'];

export type NarrativeStage = 'hook' | 'setup' | 'build' | 'climax' | 'resolution';

export type EmotionArchetype =
  | 'energetic-hype'
  | 'suspense-tense'
  | 'playful-bright'
  | 'warm-healing'
  | 'melancholy-cool'
  | 'luxury-cinematic'
  | 'calm-minimal';

export interface NarrativePacingClipInput {
  label?: string;
  duration?: number;
  speed?: number;
  hookTag?: string;
  emotion?: string;
  emotionKey?: EmotionVisualKey;
  transition?: TransitionType;
  visualEffect?: VisualEffectType;
  visualEffectIntensity?: number;
}

export interface NarrativePacingClipAssessment {
  clipIndex: number;
  stage: NarrativeStage;
  emotionArchetype: EmotionArchetype;
  emotionLabel: string;
  energyScore: number;
  recommendedTransition: TransitionType;
  recommendedVisualEffect: VisualEffectType;
  recommendedVfxIntensity: number;
  recommendedMotionBlur: boolean;
  recommendedBlurIntensity: number;
  targetDurationWeight: number;
}

export interface NarrativePacingAssessment {
  dominantArchetype: EmotionArchetype;
  dominantEmotionLabel: string;
  pacingCurveLabel: string;
  averageEnergy: number;
  recommendedViralBundle: ViralPluginBundleId;
  clips: NarrativePacingClipAssessment[];
}

interface EmotionPacingProfile {
  labelZh: string;
  pacingCurveLabel: string;
  baseEnergy: number;
  baseVfxIntensity: number;
  vfxRange: [number, number];
  recommendedViralBundle: ViralPluginBundleId;
  stageTransitions: Record<NarrativeStage, TransitionType[]>;
  stageVfx: Record<NarrativeStage, VisualEffectType>;
  stageDurationWeights: Record<NarrativeStage, number>;
  motionBlurStages: NarrativeStage[];
  baseBlurPx: number;
  climaxBlurPx: number;
  jarringTransitions: TransitionType[];
  passiveTransitionsToUpgrade: TransitionType[];
}

const EMOTION_PACING_PROFILES: Record<EmotionArchetype, EmotionPacingProfile> = {
  'energetic-hype': {
    labelZh: '高燃兴奋',
    pacingCurveLabel: '高燃快切递增曲线',
    baseEnergy: 0.84,
    baseVfxIntensity: 0.76,
    vfxRange: [0.6, 0.94],
    recommendedViralBundle: 'douyin-viral',
    stageTransitions: {
      hook: ['cut'],
      setup: ['motion-blur-whip', 'fast-stretch', 'zoom-punch'],
      build: ['fast-stretch', 'motion-blur-whip', 'zoom-punch', 'whip-pan'],
      climax: ['shake-impact', 'flash', 'rgb-split', 'fast-stretch'],
      resolution: ['zoom-out-drop', 'motion-blur-whip', 'whip-pan'],
    },
    stageVfx: {
      hook: 'beat-pulse',
      setup: 'beat-pulse',
      build: 'kinetic-shake',
      climax: 'kinetic-shake',
      resolution: 'beat-pulse',
    },
    stageDurationWeights: {
      hook: 0.78,
      setup: 0.92,
      build: 0.88,
      climax: 0.82,
      resolution: 1.08,
    },
    motionBlurStages: ['setup', 'build', 'climax', 'resolution'],
    baseBlurPx: 9,
    climaxBlurPx: 14,
    jarringTransitions: ['ink-fade'],
    passiveTransitionsToUpgrade: ['crossfade', 'blur-dissolve'],
  },
  'suspense-tense': {
    labelZh: '悬念紧张',
    pacingCurveLabel: '悬念递进反转节奏',
    baseEnergy: 0.74,
    baseVfxIntensity: 0.7,
    vfxRange: [0.54, 0.9],
    recommendedViralBundle: 'douyin-viral',
    stageTransitions: {
      hook: ['cut'],
      setup: ['glitch-dissolve', 'push-pull', 'ink-fade'],
      build: ['glitch-dissolve', 'split-wipe', 'push-pull', 'motion-blur-whip'],
      climax: ['glitch-slice', 'shake-impact', 'rgb-split', 'glitch-dissolve'],
      resolution: ['ink-fade', 'blur-dissolve', 'zoom-out-drop'],
    },
    stageVfx: {
      hook: 'vignette-cinema',
      setup: 'vignette-cinema',
      build: 'chromatic-edge',
      climax: 'kinetic-shake',
      resolution: 'vignette-cinema',
    },
    stageDurationWeights: {
      hook: 0.86,
      setup: 1.04,
      build: 0.92,
      climax: 0.84,
      resolution: 1.15,
    },
    motionBlurStages: ['build', 'climax'],
    baseBlurPx: 7,
    climaxBlurPx: 12,
    jarringTransitions: ['iris-wipe', 'light-leak'],
    passiveTransitionsToUpgrade: ['crossfade'],
  },
  'playful-bright': {
    labelZh: '俏皮种草',
    pacingCurveLabel: '轻快种草跳跃节奏',
    baseEnergy: 0.68,
    baseVfxIntensity: 0.58,
    vfxRange: [0.44, 0.76],
    recommendedViralBundle: 'xhs-vlog',
    stageTransitions: {
      hook: ['cut'],
      setup: ['split-wipe', 'page-flip', 'fast-stretch'],
      build: ['split-wipe', 'diagonal-slice', 'fast-stretch', 'motion-blur-whip'],
      climax: ['zoom-punch', 'light-leak', 'shutter-wipe', 'split-wipe'],
      resolution: ['iris-wipe', 'light-leak', 'crossfade'],
    },
    stageVfx: {
      hook: 'sparkle-dust',
      setup: 'light-leak-glow',
      build: 'sparkle-dust',
      climax: 'beat-pulse',
      resolution: 'light-leak-glow',
    },
    stageDurationWeights: {
      hook: 0.84,
      setup: 0.96,
      build: 0.92,
      climax: 1.02,
      resolution: 1.08,
    },
    motionBlurStages: ['build', 'climax'],
    baseBlurPx: 6,
    climaxBlurPx: 10,
    jarringTransitions: ['glitch-slice', 'shake-impact', 'rgb-split'],
    passiveTransitionsToUpgrade: ['crossfade'],
  },
  'warm-healing': {
    labelZh: '温暖治愈',
    pacingCurveLabel: '温暖治愈舒缓弧线',
    baseEnergy: 0.44,
    baseVfxIntensity: 0.52,
    vfxRange: [0.38, 0.68],
    recommendedViralBundle: 'xhs-vlog',
    stageTransitions: {
      hook: ['cut'],
      setup: ['light-leak', 'crossfade', 'blur-dissolve'],
      build: ['light-leak', 'blur-dissolve', 'curtain-split', 'crossfade'],
      climax: ['film-burn', 'light-leak', 'iris-wipe'],
      resolution: ['crossfade', 'blur-dissolve', 'ink-fade'],
    },
    stageVfx: {
      hook: 'light-leak-glow',
      setup: 'dreamy-bloom',
      build: 'light-leak-glow',
      climax: 'dreamy-bloom',
      resolution: 'film-grain',
    },
    stageDurationWeights: {
      hook: 0.95,
      setup: 1.06,
      build: 1.04,
      climax: 1.16,
      resolution: 1.18,
    },
    motionBlurStages: [],
    baseBlurPx: 0,
    climaxBlurPx: 4,
    jarringTransitions: [
      'glitch-slice',
      'glitch-dissolve',
      'rgb-split',
      'shake-impact',
      'spin-switch',
      'flash',
      'fast-stretch',
    ],
    passiveTransitionsToUpgrade: [],
  },
  'melancholy-cool': {
    labelZh: '伤感深沉',
    pacingCurveLabel: '深沉克制留白叙事',
    baseEnergy: 0.36,
    baseVfxIntensity: 0.58,
    vfxRange: [0.44, 0.74],
    recommendedViralBundle: 'cinema-film',
    stageTransitions: {
      hook: ['cut'],
      setup: ['blur-dissolve', 'ink-fade', 'crossfade'],
      build: ['blur-dissolve', 'ink-fade', 'push-pull'],
      climax: ['film-burn', 'blur-dissolve', 'ink-fade'],
      resolution: ['ink-fade', 'crossfade', 'blur-dissolve'],
    },
    stageVfx: {
      hook: 'vignette-cinema',
      setup: 'film-grain',
      build: 'vignette-cinema',
      climax: 'vignette-cinema',
      resolution: 'film-grain',
    },
    stageDurationWeights: {
      hook: 1.0,
      setup: 1.12,
      build: 1.08,
      climax: 1.22,
      resolution: 1.25,
    },
    motionBlurStages: [],
    baseBlurPx: 0,
    climaxBlurPx: 0,
    jarringTransitions: [
      'glitch-slice',
      'glitch-dissolve',
      'rgb-split',
      'shake-impact',
      'spin-switch',
      'flash',
      'zoom-punch',
      'fast-stretch',
      'whip-pan',
      'motion-blur-whip',
    ],
    passiveTransitionsToUpgrade: [],
  },
  'luxury-cinematic': {
    labelZh: '轻奢电影',
    pacingCurveLabel: '轻奢电影呼吸感曲线',
    baseEnergy: 0.54,
    baseVfxIntensity: 0.5,
    vfxRange: [0.36, 0.66],
    recommendedViralBundle: 'cinema-film',
    stageTransitions: {
      hook: ['cut'],
      setup: ['curtain-split', 'blur-dissolve', 'motion-blur-whip'],
      build: ['motion-blur-whip', 'shutter-wipe', 'curtain-split', 'light-leak'],
      climax: ['film-burn', 'light-leak', 'motion-blur-whip'],
      resolution: ['ink-fade', 'blur-dissolve', 'crossfade'],
    },
    stageVfx: {
      hook: 'film-grain',
      setup: 'film-grain',
      build: 'light-leak-glow',
      climax: 'vignette-cinema',
      resolution: 'film-grain',
    },
    stageDurationWeights: {
      hook: 0.92,
      setup: 1.04,
      build: 1.0,
      climax: 1.15,
      resolution: 1.16,
    },
    motionBlurStages: ['build', 'climax'],
    baseBlurPx: 5,
    climaxBlurPx: 8,
    jarringTransitions: ['glitch-slice', 'rgb-split', 'shake-impact', 'spin-switch'],
    passiveTransitionsToUpgrade: [],
  },
  'calm-minimal': {
    labelZh: '冷静克制',
    pacingCurveLabel: '理性清晰干货节奏',
    baseEnergy: 0.32,
    baseVfxIntensity: 0.34,
    vfxRange: [0.24, 0.46],
    recommendedViralBundle: 'none',
    stageTransitions: {
      hook: ['cut'],
      setup: ['cut', 'crossfade', 'page-flip'],
      build: ['split-wipe', 'page-flip', 'push-pull', 'crossfade'],
      climax: ['split-wipe', 'zoom-punch', 'blur-dissolve'],
      resolution: ['crossfade', 'cut'],
    },
    stageVfx: {
      hook: 'none',
      setup: 'none',
      build: 'none',
      climax: 'vignette-cinema',
      resolution: 'none',
    },
    stageDurationWeights: {
      hook: 0.9,
      setup: 1.02,
      build: 1.0,
      climax: 1.08,
      resolution: 1.04,
    },
    motionBlurStages: [],
    baseBlurPx: 0,
    climaxBlurPx: 0,
    jarringTransitions: [
      'glitch-slice',
      'glitch-dissolve',
      'rgb-split',
      'shake-impact',
      'spin-switch',
      'flash',
      'fast-stretch',
      'motion-blur-whip',
    ],
    passiveTransitionsToUpgrade: [],
  },
};

const KINETIC_BLUR_COMPATIBLE_TRANSITIONS = new Set<TransitionType>([
  'motion-blur-whip',
  'fast-stretch',
  'whip-pan',
  'zoom-punch',
  'zoom-out-drop',
  'spin-switch',
  'shake-impact',
  'curtain-split',
  'flash',
  'split-wipe',
  'diagonal-slice',
  'shutter-wipe',
  'push-pull',
  'rgb-split',
  'glitch-dissolve',
  'glitch-slice',
]);

const STAGE_ENERGY_DELTA: Record<NarrativeStage, number> = {
  hook: 0.1,
  setup: -0.04,
  build: 0.06,
  climax: 0.18,
  resolution: -0.14,
};

const STAGE_VFX_INTENSITY_DELTA: Record<NarrativeStage, number> = {
  hook: 0.04,
  setup: -0.06,
  build: 0.04,
  climax: 0.16,
  resolution: -0.12,
};

function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function matchEmotionFromText(rawText?: string): EmotionArchetype | null {
  const text = (rawText ?? '').trim();
  if (!text) return null;
  if (/悬念|紧张|反转|惊悚|神秘|揭秘|暗黑|危机|痛点|冲突|suspense|tense|thriller|mystery|dramatic|twist/i.test(text)) {
    return 'suspense-tense';
  }
  if (/兴奋|高燃|热血|燃情|炸裂|震撼|爆发|活力|动感|潮流|街拍|电音|卡点|冲刺|激动|超燃|狂欢|燃爆|hype|energetic|excited|action|pump/i.test(text)) {
    return 'energetic-hype';
  }
  if (/悲伤|伤感|孤独|忧郁|遗憾|失落|深沉|思念|泪目|破碎|emo|寂寞|怀念|凄美|压抑|深情|执念|离别|无常|疲惫|释然|放下|难渡|告别|sad|melancholy|lonely|moody|sorrow/i.test(text)) {
    return 'melancholy-cool';
  }
  if (/幽默|搞笑|俏皮|惊喜|种草|甜美|欢快|轻松|可爱|元气|安利|趣味|开心|快乐|爆笑|playful|funny|humor|bright|cheerful|fun|cute/i.test(text)) {
    return 'playful-bright';
  }
  if (/温暖|治愈|温柔|浪漫|松弛|惬意|怀旧|复古|温馨|感动|慢生活|午后|阳光|暖心|暖调|warm|healing|cozy|gentle|romantic|comfort|nostalgic/i.test(text)) {
    return 'warm-healing';
  }
  if (/高级|轻奢|电影|质感|时尚|法式|氛围|大片|优雅|艺术|史诗|美学|luxury|cinematic|chic|editorial|fashion|elegant/i.test(text)) {
    return 'luxury-cinematic';
  }
  if (/冷静|理性|科普|干货|极简|专业|教程|评测|拆解|深度|客观|克制|商务|知识|calm|minimal|neutral|rational|tutorial|review/i.test(text)) {
    return 'calm-minimal';
  }
  return null;
}

function isRetroEmotionText(rawText?: string): boolean {
  return Boolean(rawText && /复古|怀旧|胶片|探店|dv|vhs|retro|vintage/i.test(rawText));
}

/**
 * Maps explicit emotion keys, Chinese/English emotion tags, and contextual hints
 * into a structured EmotionArchetype for pacing, transition, and VFX calibration.
 */
export function resolveEmotionArchetype(params: {
  emotionKey?: EmotionVisualKey;
  emotionTag?: string;
  fallbackText?: string;
  style?: EditingStyle;
  bpm?: number;
}): EmotionArchetype {
  const fromExplicitTag = matchEmotionFromText(params.emotionTag);
  if (fromExplicitTag === 'suspense-tense') {
    return 'suspense-tense';
  }
  if (params.emotionKey && params.emotionKey in EMOTION_PACING_PROFILES) {
    return params.emotionKey;
  }
  if (fromExplicitTag) {
    return fromExplicitTag;
  }
  const fromFallback = matchEmotionFromText(params.fallbackText);
  if (fromFallback) {
    return fromFallback;
  }

  const bpm = Number(params.bpm) || 112;
  if (params.style === 'beat-sync' || bpm >= 126) return 'energetic-hype';
  if (params.style === 'product-showcase') return 'playful-bright';
  if (params.style === 'talking-head') return 'calm-minimal';
  if (params.style === 'cinematic-story') {
    return bpm <= 98 ? 'warm-healing' : 'luxury-cinematic';
  }
  if (bpm <= 92) return 'warm-healing';
  return 'calm-minimal';
}

/**
 * Classifies each clip's narrative role along a short-video retention arc:
 * hook (0s grab) -> setup -> build (rising tension) -> climax (60-85% peak) -> resolution (landing/CTA).
 */
export function resolveNarrativeStage(
  clipIndex: number,
  totalClips: number,
  clipHint?: string
): NarrativeStage {
  if (clipIndex <= 0 || totalClips <= 1) return 'hook';
  const hint = (clipHint ?? '').trim();

  if (totalClips === 2) {
    return /结尾|收尾|总结|关注|cta|outro|ending/i.test(hint) ? 'resolution' : 'climax';
  }

  if (clipIndex === totalClips - 1) {
    return /高潮|反转|巅峰|爆点|climax|peak/i.test(hint) ? 'climax' : 'resolution';
  }

  if (/高潮|反转|巅峰|揭晓|爆点|震撼|climax|peak|reveal/i.test(hint)) {
    return 'climax';
  }
  if (
    clipIndex >= totalClips - 2 &&
    /结尾|收尾|总结|关注|cta|outro|ending/i.test(hint)
  ) {
    return 'resolution';
  }

  if (totalClips === 3) {
    return 'climax';
  }
  if (totalClips === 4) {
    return clipIndex === 1 ? 'build' : 'climax';
  }

  const progress = clipIndex / (totalClips - 1);
  if (progress >= 0.62) return 'climax';
  if (progress >= 0.34) return 'build';
  return 'setup';
}

function pickNonRepeatingTransition(
  candidates: TransitionType[],
  clipIndex: number,
  previousTransition?: TransitionType
): TransitionType {
  if (clipIndex === 0 || candidates.length === 0) return 'cut';
  const startIdx = (clipIndex - 1) % candidates.length;
  for (let offset = 0; offset < candidates.length; offset++) {
    const candidate = candidates[(startIdx + offset) % candidates.length];
    if (candidate !== previousTransition) {
      return candidate;
    }
  }
  return candidates[0];
}

/**
 * Evaluates narrative pacing for one locked main line.
 * The film's emotion tag picks the archetype. Shot emotion words stay on the label.
 * Transitions, effects, and duration weights follow that archetype, with stage only
 * changing how heavy the same edit is. Hook stays the first shot.
 */
export function evaluateNarrativePacing(params: {
  clips: NarrativePacingClipInput[];
  emotionTag?: string;
  emotionArc?: string[];
  fallbackText?: string;
  style?: EditingStyle;
  bpm?: number;
  platform?: PlatformId;
}): NarrativePacingAssessment {
  const bpm = clampNumber(Math.round(params.bpm || 115), 70, 160);
  const totalClips = params.clips.length;
  const dominantArchetype = resolveEmotionArchetype({
    emotionTag: params.emotionTag,
    fallbackText: params.fallbackText,
    style: params.style,
    bpm,
  });
  const dominantProfile = EMOTION_PACING_PROFILES[dominantArchetype];

  const retroRequested =
    isRetroEmotionText(params.emotionTag) || isRetroEmotionText(params.fallbackText);

  const bpmFactor = ((bpm - 108) / 52) * 0.08;
  const platformEnergyBias =
    params.platform === 'douyin' || params.platform === 'tiktok'
      ? 0.04
      : params.platform === 'facebook'
        ? -0.04
        : 0;

  let prevTransition: TransitionType | undefined;
  const plotStages = coreEmotionTurn(params.emotionTag ?? '')
    ? stagesOnSpokenOrder(
        params.clips.map((item) => ({ emotion: item.emotion, text: item.label })),
        params.emotionTag ?? ''
      )
    : null;
  const clipAssessments: NarrativePacingClipAssessment[] = params.clips.map((clip, idx) => {
    const arcTag = params.emotionArc?.[idx];
    const clipHint = [clip.hookTag, clip.label]
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .join(' ');

    const archetype = dominantArchetype;
    const profile = dominantProfile;
    const stage = plotStages?.[idx] ?? resolveNarrativeStage(idx, totalClips, clipHint);

    const dur = Number(clip.duration) || 2.5;
    const speed = Number(clip.speed) || 1;
    const densityFactor = dur <= 1.8 ? 0.06 : dur >= 4.2 ? -0.05 : 0;
    const speedFactor = speed >= 1.25 ? 0.06 : speed <= 0.8 ? -0.05 : 0;

    const energyScore = Number(
      clampNumber(
        profile.baseEnergy +
          STAGE_ENERGY_DELTA[stage] +
          bpmFactor +
          platformEnergyBias +
          densityFactor +
          speedFactor,
        0.12,
        0.98
      ).toFixed(2)
    );

    const recommendedTransition = pickNonRepeatingTransition(
      profile.stageTransitions[stage],
      idx,
      prevTransition
    );
    prevTransition = recommendedTransition;

    const recommendedVisualEffect: VisualEffectType =
      retroRequested && (archetype === 'warm-healing' || archetype === 'luxury-cinematic')
        ? stage === 'climax'
          ? 'vhs-retro'
          : 'film-grain'
        : profile.stageVfx[stage];

    const rawVfxIntensity =
      profile.baseVfxIntensity +
      STAGE_VFX_INTENSITY_DELTA[stage] +
      (energyScore - profile.baseEnergy) * 0.42;
    const recommendedVfxIntensity = Number(
      clampNumber(rawVfxIntensity, profile.vfxRange[0], profile.vfxRange[1]).toFixed(2)
    );

    const motionBlurEnabled =
      idx > 0 &&
      profile.motionBlurStages.includes(stage) &&
      KINETIC_BLUR_COMPATIBLE_TRANSITIONS.has(recommendedTransition);
    const recommendedBlurIntensity = motionBlurEnabled
      ? stage === 'climax'
        ? profile.climaxBlurPx
        : profile.baseBlurPx
      : 0;

    return {
      clipIndex: idx,
      stage,
      emotionArchetype: archetype,
      emotionLabel: clip.emotion?.trim() || arcTag?.trim() || profile.labelZh,
      energyScore,
      recommendedTransition,
      recommendedVisualEffect,
      recommendedVfxIntensity,
      recommendedMotionBlur: motionBlurEnabled,
      recommendedBlurIntensity,
      targetDurationWeight: profile.stageDurationWeights[stage],
    };
  });

  const averageEnergy =
    clipAssessments.length > 0
      ? Number(
          (
            clipAssessments.reduce((sum, item) => sum + item.energyScore, 0) /
            clipAssessments.length
          ).toFixed(2)
        )
      : dominantProfile.baseEnergy;

  const recommendedViralBundle: ViralPluginBundleId = retroRequested
    ? 'retro-dv'
    : dominantProfile.recommendedViralBundle;

  return {
    dominantArchetype,
    dominantEmotionLabel: params.emotionTag?.trim() || dominantProfile.labelZh,
    pacingCurveLabel: dominantProfile.pacingCurveLabel,
    averageEnergy,
    recommendedViralBundle,
    clips: clipAssessments,
  };
}

export type PacingCadenceTier =
  | 'rapid-punchy'
  | 'tense-accelerating'
  | 'brisk-playful'
  | 'balanced-steady'
  | 'slow-contemplative';

export interface NarrativePacingClipScore {
  clipIndex: number;
  stage: NarrativeStage;
  emotionArchetype: EmotionArchetype;
  originalDurationSec: number;
  recommendedDurationSec: number;
  durationScale: number;
  recommendedCutCount: number;
  shotPacingScore: number;
}

export interface NarrativePacingScoreReport {
  emotionTag: string;
  emotionArchetype: EmotionArchetype;
  cadenceTier: PacingCadenceTier;
  cadenceLabelZh: string;
  overallScore: number;
  tempoAlignmentScore: number;
  rhythmContrastScore: number;
  cutFrequencyScore: number;
  rawCutFrequencyPerMin: number;
  targetCutFrequencyPerMin: number;
  rawAvgShotDurationSec: number;
  targetAvgShotDurationSec: number;
  recommendedBpmRange: [number, number];
  clips: NarrativePacingClipScore[];
}

interface EmotionCadenceSpec {
  cadenceTier: PacingCadenceTier;
  cadenceLabelZh: string;
  targetCutsPerMin: number;
  shotDurationRange: [number, number];
  durationMultiplier: number;
  splitThresholdSec: number;
  beatSyncCutCountRange: [number, number];
  recommendedBpmRange: [number, number];
}

const EMOTION_CADENCE_SPECS: Record<EmotionArchetype, EmotionCadenceSpec> = {
  'energetic-hype': {
    cadenceTier: 'rapid-punchy',
    cadenceLabelZh: '高频快切 · 高燃冲刺节奏',
    targetCutsPerMin: 40,
    shotDurationRange: [1.1, 2.2],
    durationMultiplier: 0.72,
    splitThresholdSec: 3.0,
    beatSyncCutCountRange: [7, 10],
    recommendedBpmRange: [124, 150],
  },
  'suspense-tense': {
    cadenceTier: 'tense-accelerating',
    cadenceLabelZh: '前稳后快 · 悬念递进节奏',
    targetCutsPerMin: 33,
    shotDurationRange: [1.25, 2.75],
    durationMultiplier: 0.85,
    splitThresholdSec: 3.4,
    beatSyncCutCountRange: [6, 8],
    recommendedBpmRange: [112, 136],
  },
  'playful-bright': {
    cadenceTier: 'brisk-playful',
    cadenceLabelZh: '轻快跳跃 · 幽默抖包袱节奏',
    targetCutsPerMin: 32,
    shotDurationRange: [1.3, 2.6],
    durationMultiplier: 0.84,
    splitThresholdSec: 3.6,
    beatSyncCutCountRange: [6, 9],
    recommendedBpmRange: [114, 134],
  },
  'calm-minimal': {
    cadenceTier: 'balanced-steady',
    cadenceLabelZh: '平稳清晰 · 冷静理性节奏',
    targetCutsPerMin: 22,
    shotDurationRange: [2.1, 3.8],
    durationMultiplier: 1.08,
    splitThresholdSec: 6.0,
    beatSyncCutCountRange: [4, 6],
    recommendedBpmRange: [92, 112],
  },
  'luxury-cinematic': {
    cadenceTier: 'balanced-steady',
    cadenceLabelZh: '呼吸运镜 · 电影感叙事节奏',
    targetCutsPerMin: 20,
    shotDurationRange: [2.2, 4.2],
    durationMultiplier: 1.14,
    splitThresholdSec: 6.2,
    beatSyncCutCountRange: [4, 6],
    recommendedBpmRange: [96, 114],
  },
  'warm-healing': {
    cadenceTier: 'slow-contemplative',
    cadenceLabelZh: '舒缓留白 · 温暖治愈节奏',
    targetCutsPerMin: 16,
    shotDurationRange: [2.6, 4.8],
    durationMultiplier: 1.28,
    splitThresholdSec: 7.0,
    beatSyncCutCountRange: [3, 5],
    recommendedBpmRange: [78, 98],
  },
  'melancholy-cool': {
    cadenceTier: 'slow-contemplative',
    cadenceLabelZh: '长镜头沉浸 · 深沉慢板节奏',
    targetCutsPerMin: 14,
    shotDurationRange: [2.9, 5.4],
    durationMultiplier: 1.38,
    splitThresholdSec: 7.5,
    beatSyncCutCountRange: [3, 4],
    recommendedBpmRange: [72, 92],
  },
};

export interface NarrativeRhythmConfig {
  id: NarrativeRhythmPreset;
  labelZh: string;
  labelEn: string;
  shortDescZh: string;
  shortDescEn: string;
  emotionHint: string;
  /** 0..1 beat-alignment sensitivity: higher = wider beat capture window & stronger snap lock */
  beatSensitivity: number;
  maxStrongSnapBeats: number;
  maxMediumSnapBeats: number;
  maxWeakSnapBeats: number;
  stretchMinRatio: number;
  stretchMaxRatio: number;
  /** Multiplier applied to cut frequency (cuts/min) */
  cutFrequencyMultiplier: number;
  /** Multiplier applied to per-shot duration */
  durationMultiplier: number;
  /** Multiplier applied to long-clip subdivision threshold (lower = splits sooner) */
  splitThresholdMultiplier: number;
  maxSubdivisionsPerClip: number;
  beatSyncCutCountRange: [number, number];
  smartRemixBeatScale: number;
  breathPacing: VoiceBreathPacing;
  targetCutsPerMinHint: number;
}

export const NARRATIVE_RHYTHM_PRESETS: Record<NarrativeRhythmPreset, NarrativeRhythmConfig> = {
  tense: {
    id: 'tense',
    labelZh: '紧张',
    labelEn: 'Tense',
    shortDescZh: '高敏强拍 · 紧迫快切',
    shortDescEn: 'Tight downbeats, urgent cuts',
    emotionHint: '紧张悬疑压迫',
    beatSensitivity: 0.86,
    maxStrongSnapBeats: 1.45,
    maxMediumSnapBeats: 0.85,
    maxWeakSnapBeats: 0.45,
    stretchMinRatio: 0.62,
    stretchMaxRatio: 1.44,
    cutFrequencyMultiplier: 1.28,
    durationMultiplier: 0.78,
    splitThresholdMultiplier: 0.76,
    maxSubdivisionsPerClip: 3,
    beatSyncCutCountRange: [6, 9],
    smartRemixBeatScale: 0.8,
    breathPacing: 'tight',
    targetCutsPerMinHint: 36,
  },
  soothing: {
    id: 'soothing',
    labelZh: '舒缓',
    labelEn: 'Soothing',
    shortDescZh: '柔敏跟拍 · 长镜留白',
    shortDescEn: 'Soft follow, longer holds',
    emotionHint: '温暖舒缓治愈',
    beatSensitivity: 0.36,
    maxStrongSnapBeats: 0.55,
    maxMediumSnapBeats: 0.3,
    maxWeakSnapBeats: 0,
    stretchMinRatio: 0.84,
    stretchMaxRatio: 1.18,
    cutFrequencyMultiplier: 0.68,
    durationMultiplier: 1.38,
    splitThresholdMultiplier: 1.38,
    maxSubdivisionsPerClip: 2,
    beatSyncCutCountRange: [3, 4],
    smartRemixBeatScale: 1.45,
    breathPacing: 'relaxed',
    targetCutsPerMinHint: 15,
  },
  narrative: {
    id: 'narrative',
    labelZh: '叙述',
    labelEn: 'Narrative',
    shortDescZh: '均衡节拍 · 稳健叙事',
    shortDescEn: 'Even beats, steady story',
    emotionHint: '电影感叙事讲述',
    beatSensitivity: 0.62,
    maxStrongSnapBeats: 1.05,
    maxMediumSnapBeats: 0.55,
    maxWeakSnapBeats: 0.25,
    stretchMinRatio: 0.74,
    stretchMaxRatio: 1.32,
    cutFrequencyMultiplier: 1.0,
    durationMultiplier: 1.0,
    splitThresholdMultiplier: 1.0,
    maxSubdivisionsPerClip: 2,
    beatSyncCutCountRange: [4, 6],
    smartRemixBeatScale: 1.0,
    breathPacing: 'natural',
    targetCutsPerMinHint: 23,
  },
  carnival: {
    id: 'carnival',
    labelZh: '狂欢',
    labelEn: 'Carnival',
    shortDescZh: '极敏卡点 · 密集爆切',
    shortDescEn: 'Hair-trigger hits, rapid cuts',
    emotionHint: '狂欢高燃兴奋炸场',
    beatSensitivity: 0.98,
    maxStrongSnapBeats: 1.75,
    maxMediumSnapBeats: 1.15,
    maxWeakSnapBeats: 0.65,
    stretchMinRatio: 0.54,
    stretchMaxRatio: 1.56,
    cutFrequencyMultiplier: 1.52,
    durationMultiplier: 0.64,
    splitThresholdMultiplier: 0.62,
    maxSubdivisionsPerClip: 4,
    beatSyncCutCountRange: [7, 10],
    smartRemixBeatScale: 0.65,
    breathPacing: 'tight',
    targetCutsPerMinHint: 44,
  },
};

export const NARRATIVE_RHYTHM_OPTIONS: NarrativeRhythmConfig[] = [
  NARRATIVE_RHYTHM_PRESETS.tense,
  NARRATIVE_RHYTHM_PRESETS.soothing,
  NARRATIVE_RHYTHM_PRESETS.narrative,
  NARRATIVE_RHYTHM_PRESETS.carnival,
];

export function getNarrativeRhythmConfig(
  preset?: NarrativeRhythmPreset
): NarrativeRhythmConfig {
  if (preset && preset in NARRATIVE_RHYTHM_PRESETS) {
    return NARRATIVE_RHYTHM_PRESETS[preset];
  }
  return NARRATIVE_RHYTHM_PRESETS.narrative;
}

/**
 * Narrative Pacing Scoring Module:
 * Scores a clip sequence against the user's emotion tag (e.g. 兴奋 / 悲伤 / 幽默 / 冷静)
 * and optional narrative rhythm preset (紧张 / 舒缓 / 叙述 / 狂欢) to dynamically calibrate
 * shot durations and cut frequencies.
 */
export function scoreNarrativePacing(params: {
  clips: NarrativePacingClipInput[];
  emotionTag?: string;
  emotionArc?: string[];
  fallbackText?: string;
  style?: EditingStyle;
  bpm?: number;
  platform?: PlatformId;
  rhythmPreset?: NarrativeRhythmPreset;
}): NarrativePacingScoreReport {
  const rhythmCfg = params.rhythmPreset ? getNarrativeRhythmConfig(params.rhythmPreset) : undefined;
  const effectiveEmotionTag = params.emotionTag?.trim() || rhythmCfg?.emotionHint;
  const pacing = evaluateNarrativePacing({
    ...params,
    emotionTag: effectiveEmotionTag,
  });
  const dominantSpec = EMOTION_CADENCE_SPECS[pacing.dominantArchetype];

  const cutFreqMult = rhythmCfg ? rhythmCfg.cutFrequencyMultiplier : 1;
  const durMult = rhythmCfg ? rhythmCfg.durationMultiplier : 1;
  const splitThresholdMult = rhythmCfg ? rhythmCfg.splitThresholdMultiplier : 1;
  const maxSubdivisions = rhythmCfg ? rhythmCfg.maxSubdivisionsPerClip : 3;

  const clipScores: NarrativePacingClipScore[] = pacing.clips.map((assessment, idx) => {
    const rawClip = params.clips[idx];
    const spec = EMOTION_CADENCE_SPECS[assessment.emotionArchetype];
    const originalDurationSec = Number(
      clampNumber(Number(rawClip?.duration) || 2.5, 0.8, 15).toFixed(2)
    );

    const effectiveTargetCutsPerMin = spec.targetCutsPerMin * cutFreqMult;
    const idealBaseShotSec = 60 / Math.max(8, effectiveTargetCutsPerMin);
    const idealStageShotSec = idealBaseShotSec * assessment.targetDurationWeight;

    const effectiveSplitThreshold = spec.splitThresholdSec * splitThresholdMult;
    const shouldSubdivide = originalDurationSec >= effectiveSplitThreshold;
    const recommendedCutCount = shouldSubdivide
      ? Math.round(
          clampNumber(
            originalDurationSec / Math.max(0.95, idealStageShotSec),
            2,
            maxSubdivisions
          )
        )
      : 1;

    const rawUnitSec = originalDurationSec / recommendedCutCount;
    const effectiveDurMult = spec.durationMultiplier * durMult;
    const blendedDurationSec = shouldSubdivide
      ? rawUnitSec * 0.45 + idealStageShotSec * 0.55
      : rawUnitSec * effectiveDurMult * assessment.targetDurationWeight * 0.52 +
        idealStageShotSec * 0.48;

    const minShotSec = clampNumber(spec.shotDurationRange[0] * durMult, 0.85, 4.5);
    const maxShotSec = clampNumber(
      spec.shotDurationRange[1] * durMult,
      minShotSec + 0.5,
      7.5
    );
    const recommendedDurationSec = Number(
      clampNumber(blendedDurationSec, minShotSec, maxShotSec).toFixed(2)
    );

    const durationScale = Number(
      clampNumber(
        (recommendedDurationSec * recommendedCutCount) / Math.max(0.5, originalDurationSec),
        0.4,
        2.4
      ).toFixed(2)
    );

    const relativeDrift =
      Math.abs(originalDurationSec - idealStageShotSec) / Math.max(0.8, idealStageShotSec);
    const shotPacingScore = Math.round(clampNumber(100 - relativeDrift * 55, 25, 100));

    return {
      clipIndex: idx,
      stage: assessment.stage,
      emotionArchetype: assessment.emotionArchetype,
      originalDurationSec,
      recommendedDurationSec,
      durationScale,
      recommendedCutCount,
      shotPacingScore,
    };
  });

  const rawTotalDur = clipScores.reduce((sum, c) => sum + c.originalDurationSec, 0);
  const rawClipCount = Math.max(1, clipScores.length);
  const rawAvgShotDurationSec = Number((rawTotalDur / rawClipCount).toFixed(2));
  const rawCutFrequencyPerMin =
    rawTotalDur > 0 ? Number(((rawClipCount / rawTotalDur) * 60).toFixed(1)) : dominantSpec.targetCutsPerMin;

  const targetTotalCuts = clipScores.reduce((sum, c) => sum + c.recommendedCutCount, 0);
  const targetTotalDur = clipScores.reduce(
    (sum, c) => sum + c.recommendedDurationSec * c.recommendedCutCount,
    0
  );
  const targetAvgShotDurationSec =
    targetTotalCuts > 0
      ? Number((targetTotalDur / targetTotalCuts).toFixed(2))
      : Number((60 / dominantSpec.targetCutsPerMin).toFixed(2));
  const targetCutFrequencyPerMin =
    targetTotalDur > 0
      ? Number(((targetTotalCuts / targetTotalDur) * 60).toFixed(1))
      : dominantSpec.targetCutsPerMin;

  const tempoAlignmentScore =
    clipScores.length > 0
      ? Math.round(
          clipScores.reduce((sum, c) => sum + c.shotPacingScore, 0) / clipScores.length
        )
      : 80;

  const cutFrequencyScore = Math.round(
    clampNumber(100 - Math.abs(rawCutFrequencyPerMin - targetCutFrequencyPerMin) * 2.1, 20, 100)
  );

  // Measure duration contrast across the calibrated arc (reward organic pacing variation)
  const targetDurations = clipScores.map((c) => c.recommendedDurationSec);
  const meanDur =
    targetDurations.length > 0
      ? targetDurations.reduce((a, b) => a + b, 0) / targetDurations.length
      : targetAvgShotDurationSec;
  const variance =
    targetDurations.length > 1
      ? targetDurations.reduce((sum, d) => sum + (d - meanDur) ** 2, 0) / targetDurations.length
      : 0;
  const coeffOfVariation = meanDur > 0 ? Math.sqrt(variance) / meanDur : 0;
  const rhythmContrastScore =
    targetDurations.length <= 1
      ? 78
      : Math.round(clampNumber(68 + Math.min(0.28, coeffOfVariation) * 115, 60, 100));

  const overallScore = Math.round(
    clampNumber(
      tempoAlignmentScore * 0.45 + cutFrequencyScore * 0.35 + rhythmContrastScore * 0.2,
      0,
      100
    )
  );

  return {
    emotionTag: pacing.dominantEmotionLabel,
    emotionArchetype: pacing.dominantArchetype,
    cadenceTier: dominantSpec.cadenceTier,
    cadenceLabelZh: dominantSpec.cadenceLabelZh,
    overallScore,
    tempoAlignmentScore,
    rhythmContrastScore,
    cutFrequencyScore,
    rawCutFrequencyPerMin,
    targetCutFrequencyPerMin,
    rawAvgShotDurationSec,
    targetAvgShotDurationSec,
    recommendedBpmRange: dominantSpec.recommendedBpmRange,
    clips: clipScores,
  };
}

/**
 * Applies a NarrativePacingScoreReport directly onto TimelineClips, dynamically adjusting
 * shot durations and (when enabled) subdividing overly long shots to raise cut frequency
 * for energetic/humorous/suspenseful pacing.
 */
export function applyNarrativePacingToClips(
  clips: TimelineClip[],
  scoreReport: NarrativePacingScoreReport,
  options?: {
    assets?: MediaAsset[];
    enableSubdivision?: boolean;
    keepOriginalDuration?: boolean;
  }
): {
  clips: TimelineClip[];
  originalTotalDuration: number;
  totalDuration: number;
  scaleFactor: number;
  effectiveCutFrequencyPerMin: number;
} {
  const assetById = new Map<string, MediaAsset>((options?.assets ?? []).map((a) => [a.id, a]));
  const enableSubdivision = options?.enableSubdivision !== false;
  const motionCycle: MotionType[] = ['ken-burns-in', 'pan-left', 'ken-burns-out', 'pan-right'];
  const originalTotalDuration = clips.reduce((sum, clip) => sum + clip.duration, 0);

  const nextClips: TimelineClip[] = [];
  let prevTransition: TransitionType | undefined;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const clipScore = scoreReport.clips[i];
    if (!clipScore) {
      nextClips.push(clip);
      prevTransition = clip.transition;
      continue;
    }

    const cutCount =
      options?.keepOriginalDuration || !enableSubdivision
        ? 1
        : Math.max(1, clipScore.recommendedCutCount);
    const subDuration = options?.keepOriginalDuration ? clip.duration : clipScore.recommendedDurationSec;
    const asset = assetById.get(clip.assetId);
    const profile = EMOTION_PACING_PROFILES[clipScore.emotionArchetype];

    if (cutCount === 1) {
      const durationCeiling = options?.keepOriginalDuration ? 180 : 12;
      const clampedDuration = Number(clampNumber(subDuration, 1.0, durationCeiling).toFixed(2));
      const adjustedTrimStart =
        asset && asset.type === 'video'
          ? Number(
              clampNumber(
                clip.trimStart,
                0,
                Math.max(0, asset.duration - Math.min(clampedDuration, asset.duration))
              ).toFixed(2)
            )
          : clip.trimStart;

      nextClips.push({
        ...clip,
        trimStart: adjustedTrimStart,
        duration: clampedDuration,
      });
      prevTransition = clip.transition;
      continue;
    }

    // Subdivide overly long shot into rapid consecutive cuts to elevate cut frequency
    const baseMotionIdx = Math.max(0, motionCycle.indexOf(clip.motion));
    for (let part = 0; part < cutCount; part++) {
      const partDuration = Number(
        clampNumber(
          part === cutCount - 1 ? subDuration * 1.04 : subDuration * 0.98,
          1.0,
          12
        ).toFixed(2)
      );

      let partTrimStart = clip.trimStart;
      if (asset && asset.type === 'video' && asset.duration > partDuration) {
        const maxTrim = Math.max(0, asset.duration - partDuration);
        partTrimStart = Number(
          clampNumber(clip.trimStart + part * partDuration, 0, maxTrim).toFixed(2)
        );
      }

      const partTransition: TransitionType =
        nextClips.length === 0
          ? 'cut'
          : part === 0
            ? clip.transition
            : pickNonRepeatingTransition(
                profile.stageTransitions[clipScore.stage],
                nextClips.length,
                prevTransition
              );

      const useMotionBlur =
        nextClips.length > 0 &&
        profile.motionBlurStages.includes(clipScore.stage) &&
        KINETIC_BLUR_COMPATIBLE_TRANSITIONS.has(partTransition);

      nextClips.push({
        ...clip,
        id: part === 0 ? clip.id : `${clip.id}-cut${part + 1}`,
        label: part === 0 ? clip.label : `${clip.label} · 切镜${part + 1}`,
        trimStart: partTrimStart,
        duration: partDuration,
        transition: partTransition,
        motion: motionCycle[(baseMotionIdx + part) % motionCycle.length],
        hookTag: part === 0 ? clip.hookTag : undefined,
        transitionMotionBlur: useMotionBlur ? true : clip.transitionMotionBlur,
        transitionBlurIntensity: useMotionBlur
          ? clipScore.stage === 'climax'
            ? profile.climaxBlurPx
            : profile.baseBlurPx
          : clip.transitionBlurIntensity,
      });
      prevTransition = partTransition;
    }
  }

  const totalDuration = Number(
    nextClips.reduce((sum, clip) => sum + clip.duration, 0).toFixed(2)
  );
  const scaleFactor =
    originalTotalDuration > 0 ? totalDuration / originalTotalDuration : 1;
  const effectiveCutFrequencyPerMin =
    totalDuration > 0 ? Number(((nextClips.length / totalDuration) * 60).toFixed(1)) : 0;

  return {
    clips: nextClips,
    originalTotalDuration: Number(originalTotalDuration.toFixed(2)),
    totalDuration,
    scaleFactor,
    effectiveCutFrequencyPerMin,
  };
}

// ============================================================================
// Strong / Weak Beat Detection & Downbeat-Priority Cut/Breath Alignment
// ============================================================================

export type BeatStrengthLevel = 'strong' | 'medium' | 'weak';

export interface DetectedBeatMarker {
  index: number;
  barIndex: number;
  beatInBar: number;
  timeSec: number;
  strength: number;
  level: BeatStrengthLevel;
  energyRms?: number;
  source: 'audio-pcm' | 'bpm-meter';
}

export interface BeatStrengthGrid {
  bpm: number;
  beatsPerBar: number;
  beatIntervalSec: number;
  phaseOffsetSec: number;
  source: 'audio-pcm' | 'bpm-meter';
  beats: DetectedBeatMarker[];
  strongBeatTimes: number[];
  mediumBeatTimes: number[];
}

export interface AlignedCutMarker {
  clipIndex: number;
  cutTimeSec: number;
  beatLevel: BeatStrengthLevel;
  beatIndex: number;
  shiftedBySec: number;
}

export interface StrongBeatCutAlignmentResult {
  clips: TimelineClip[];
  alignedCutMarkers: AlignedCutMarker[];
  strongCutCount: number;
  mediumCutCount: number;
  totalCutCount: number;
  originalTotalDuration: number;
  totalDuration: number;
  scaleFactor: number;
  beatSensitivity: number;
  rhythmPreset?: NarrativeRhythmPreset;
}

function resolveBeatsPerBarForPreset(bgmPreset?: BgmPreset, explicitBeatsPerBar?: number): number {
  void bgmPreset;
  if (explicitBeatsPerBar === 3 || explicitBeatsPerBar === 4 || explicitBeatsPerBar === 6) {
    return explicitBeatsPerBar;
  }
  return 4;
}

/**
 * Analyzes raw mono PCM audio samples to detect beat phase, downbeat (Bar Beat 1) rotation,
 * and per-beat strong / medium / weak strength levels using low-frequency + broadband onset flux.
 */
export function detectStrongWeakBeatsFromAudioSamples(params: {
  samples: ArrayLike<number>;
  sampleRate: number;
  bpm: number;
  beatsPerBar?: number;
  targetDurationSec?: number;
}): BeatStrengthGrid {
  const safeBpm = clampNumber(Math.round(params.bpm || 120), 60, 200);
  const beatsPerBar = resolveBeatsPerBarForPreset(undefined, params.beatsPerBar);
  const beatIntervalSec = 60 / safeBpm;
  const sampleRate = Math.max(1000, Math.round(params.sampleRate || 44100));
  const totalSamples = params.samples.length;
  const audioDurationSec = totalSamples / sampleRate;

  if (totalSamples < Math.floor(sampleRate * beatIntervalSec)) {
    return detectStrongWeakBeats({
      durationSec: Math.max(params.targetDurationSec ?? 0, audioDurationSec, beatIntervalSec * beatsPerBar),
      bpm: safeBpm,
      beatsPerBar,
    });
  }

  // Build 10ms energy frames with both full-band RMS and 1-pole low-pass (<~180Hz) RMS for kick/downbeat tracking
  const frameStepSec = 0.01;
  const frameSamples = Math.max(1, Math.round(sampleRate * frameStepSec));
  const frameCount = Math.max(1, Math.floor(totalSamples / frameSamples));
  const frameEnergy = new Float32Array(frameCount);

  const cutoffHz = 180;
  const dt = 1 / sampleRate;
  const rc = 1 / (2 * Math.PI * cutoffHz);
  const lowPassAlpha = dt / (rc + dt);
  let lowState = 0;

  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSamples;
    const end = Math.min(totalSamples, start + frameSamples);
    let fullSumSq = 0;
    let lowSumSq = 0;
    const count = Math.max(1, end - start);
    for (let i = start; i < end; i++) {
      const s = Number(params.samples[i]) || 0;
      lowState += lowPassAlpha * (s - lowState);
      fullSumSq += s * s;
      lowSumSq += lowState * lowState;
    }
    const fullRms = Math.sqrt(fullSumSq / count);
    const lowRms = Math.sqrt(lowSumSq / count);
    frameEnergy[f] = 0.65 * lowRms + 0.35 * fullRms;
  }

  // Measure causal beat onset energy + positive onset flux right at timestamp t (0..+20ms vs -50ms..-10ms)
  const measureBeatOnset = (timeSec: number): { onsetScore: number; rms: number } => {
    const centerFrame = Math.round(timeSec / frameStepSec);
    if (centerFrame < 0 || centerFrame >= frameCount) {
      return { onsetScore: 0, rms: 0 };
    }
    const f0 = frameEnergy[centerFrame];
    const f1 = frameEnergy[Math.min(frameCount - 1, centerFrame + 1)];
    const f2 = frameEnergy[Math.min(frameCount - 1, centerFrame + 2)];
    const attackImmediate = 0.62 * f0 + 0.38 * f1;
    const attackPeak = Math.max(f0, f1, f2);
    const attackMean = (f0 + f1 + f2) / 3;

    const preStart = Math.max(0, centerFrame - 5);
    const preEnd = centerFrame;
    let preSum = 0;
    let preCount = 0;
    for (let f = preStart; f < preEnd; f++) {
      preSum += frameEnergy[f];
      preCount++;
    }
    const preMean = preCount > 0 ? preSum / preCount : 0;
    const flux = Math.max(0, attackImmediate - preMean);
    const onsetScore = 0.45 * attackImmediate + 0.25 * attackPeak + 0.3 * flux;
    return { onsetScore, rms: attackMean };
  };

  // Coarse + fine phase offset search across one beat interval to lock onto exact beat transients
  const coarseSteps = 25;
  let bestSubPhase = 0;
  let bestPhaseScore = -1;

  for (let step = 0; step < coarseSteps; step++) {
    const candidatePhase = (step / coarseSteps) * beatIntervalSec;
    let totalScore = 0;
    let beatCount = 0;
    for (let t = candidatePhase; t < audioDurationSec - 0.02; t += beatIntervalSec) {
      totalScore += measureBeatOnset(t).onsetScore;
      beatCount++;
    }
    const avgScore = beatCount > 0 ? totalScore / beatCount : 0;
    if (avgScore > bestPhaseScore + 1e-6) {
      bestPhaseScore = avgScore;
      bestSubPhase = candidatePhase;
    }
  }

  // Fine local refinement around bestSubPhase (±0.02s)
  const fineRadius = Math.min(0.025, beatIntervalSec / (coarseSteps * 1.2));
  let refinedSubPhase = bestSubPhase;
  let refinedScore = bestPhaseScore;
  for (let k = -4; k <= 4; k++) {
    const candidatePhase = clampNumber(
      bestSubPhase + (k / 4) * fineRadius,
      0,
      Math.max(0, beatIntervalSec - 0.005)
    );
    let totalScore = 0;
    let beatCount = 0;
    for (let t = candidatePhase; t < audioDurationSec - 0.02; t += beatIntervalSec) {
      totalScore += measureBeatOnset(t).onsetScore;
      beatCount++;
    }
    const avgScore = beatCount > 0 ? totalScore / beatCount : 0;
    if (avgScore > refinedScore + 1e-6) {
      refinedScore = avgScore;
      refinedSubPhase = candidatePhase;
    }
  }

  // Measure every beat in the PCM buffer
  const rawBeats: Array<{ timeSec: number; onsetScore: number; rms: number }> = [];
  for (let t = refinedSubPhase; t < audioDurationSec - 0.02; t += beatIntervalSec) {
    const { onsetScore, rms } = measureBeatOnset(t);
    rawBeats.push({ timeSec: t, onsetScore, rms });
  }

  if (rawBeats.length === 0) {
    return detectStrongWeakBeats({
      durationSec: Math.max(params.targetDurationSec ?? 0, audioDurationSec, beatIntervalSec * beatsPerBar),
      bpm: safeBpm,
      beatsPerBar,
    });
  }

  // Determine which beat position in the bar (0..beatsPerBar-1) carries the strongest downbeat energy
  const slotTotals = new Array<number>(beatsPerBar).fill(0);
  const slotCounts = new Array<number>(beatsPerBar).fill(0);
  rawBeats.forEach((b, idx) => {
    const slot = idx % beatsPerBar;
    slotTotals[slot] += b.onsetScore;
    slotCounts[slot] += 1;
  });

  let downbeatSlot = 0;
  let bestSlotAvg = -1;
  for (let slot = 0; slot < beatsPerBar; slot++) {
    const avg = slotCounts[slot] > 0 ? slotTotals[slot] / slotCounts[slot] : 0;
    if (avg > bestSlotAvg + 1e-6) {
      bestSlotAvg = avg;
      downbeatSlot = slot;
    }
  }

  // Normalize energies using robust 95th percentile so a single spike doesn't flatten other strong beats
  const sortedScores = rawBeats.map((b) => b.onsetScore).sort((a, b) => a - b);
  const minScore = sortedScores[0] ?? 0;
  const p95Score =
    sortedScores[Math.min(sortedScores.length - 1, Math.floor(sortedScores.length * 0.95))] ?? 1;
  const scoreRange = Math.max(1e-5, p95Score - minScore);

  const beats: DetectedBeatMarker[] = [];
  const targetDurationSec = Math.max(audioDurationSec, params.targetDurationSec ?? audioDurationSec);

  rawBeats.forEach((raw, idx) => {
    const shiftedIdx = idx - downbeatSlot;
    const beatInBar = ((shiftedIdx % beatsPerBar) + beatsPerBar) % beatsPerBar;
    const barIndex = Math.floor(shiftedIdx / beatsPerBar);
    const normEnergy = clampNumber((raw.onsetScore - minScore) / scoreRange, 0, 1);

    const metricPrior =
      beatInBar === 0
        ? 1.0
        : beatsPerBar === 4 && beatInBar === 2
          ? 0.66
          : 0.32;

    const hasMeaningfulContrast = p95Score > minScore * 1.15 + 1e-4;
    const combinedStrength = hasMeaningfulContrast
      ? clampNumber(normEnergy * 0.72 + metricPrior * 0.28, 0.1, 1)
      : metricPrior;

    let level: BeatStrengthLevel;
    if (
      (beatInBar === 0 && (!hasMeaningfulContrast || normEnergy >= 0.42)) ||
      (hasMeaningfulContrast && normEnergy >= 0.88 && combinedStrength >= 0.74)
    ) {
      level = 'strong';
    } else if (
      (beatsPerBar === 4 && beatInBar === 2) ||
      (hasMeaningfulContrast && combinedStrength >= 0.56)
    ) {
      level = 'medium';
    } else {
      level = 'weak';
    }

    beats.push({
      index: idx,
      barIndex: Math.max(0, barIndex),
      beatInBar,
      timeSec: Number(raw.timeSec.toFixed(3)),
      strength: Number(combinedStrength.toFixed(3)),
      level,
      energyRms: Number(raw.rms.toFixed(4)),
      source: 'audio-pcm',
    });
  });

  // If the requested timeline is longer than the analyzed audio buffer (e.g. looped BGM), extrapolate cleanly
  let nextIdx = beats.length;
  let nextTime = refinedSubPhase + nextIdx * beatIntervalSec;
  while (nextTime <= targetDurationSec + beatIntervalSec * 0.5) {
    const shiftedIdx = nextIdx - downbeatSlot;
    const beatInBar = ((shiftedIdx % beatsPerBar) + beatsPerBar) % beatsPerBar;
    const barIndex = Math.max(0, Math.floor(shiftedIdx / beatsPerBar));
    const level: BeatStrengthLevel =
      beatInBar === 0 ? 'strong' : beatsPerBar === 4 && beatInBar === 2 ? 'medium' : 'weak';
    const strength = level === 'strong' ? 0.96 : level === 'medium' ? 0.66 : 0.34;
    beats.push({
      index: nextIdx,
      barIndex,
      beatInBar,
      timeSec: Number(nextTime.toFixed(3)),
      strength,
      level,
      source: 'audio-pcm',
    });
    nextIdx++;
    nextTime = refinedSubPhase + nextIdx * beatIntervalSec;
  }

  const firstStrong = beats.find((b) => b.level === 'strong');
  const phaseOffsetSec = firstStrong ? firstStrong.timeSec : Number(refinedSubPhase.toFixed(3));

  return {
    bpm: safeBpm,
    beatsPerBar,
    beatIntervalSec: Number(beatIntervalSec.toFixed(4)),
    phaseOffsetSec,
    source: 'audio-pcm',
    beats,
    strongBeatTimes: beats.filter((b) => b.level === 'strong').map((b) => b.timeSec),
    mediumBeatTimes: beats.filter((b) => b.level === 'medium').map((b) => b.timeSec),
  };
}

/**
 * Unified Strong/Weak Beat Detector:
 * - Uses real PCM waveform analysis when `audioSamples` & `audioSampleRate` are provided
 * - Otherwise synthesizes a musical bar-accented strong/medium/weak beat grid from BPM & meter
 */
export function detectStrongWeakBeats(params: {
  durationSec: number;
  bpm: number;
  beatsPerBar?: number;
  bgmPreset?: BgmPreset;
  phaseOffsetSec?: number;
  audioSamples?: ArrayLike<number>;
  audioSampleRate?: number;
}): BeatStrengthGrid {
  const safeBpm = clampNumber(Math.round(params.bpm || 120), 60, 200);
  const beatsPerBar = resolveBeatsPerBarForPreset(params.bgmPreset, params.beatsPerBar);
  const beatIntervalSec = 60 / safeBpm;
  const safeDuration = Math.max(beatIntervalSec * beatsPerBar, Number(params.durationSec) || 12);

  if (
    params.audioSamples &&
    params.audioSampleRate &&
    params.audioSampleRate >= 1000 &&
    params.audioSamples.length >= Math.floor(params.audioSampleRate * beatIntervalSec)
  ) {
    return detectStrongWeakBeatsFromAudioSamples({
      samples: params.audioSamples,
      sampleRate: params.audioSampleRate,
      bpm: safeBpm,
      beatsPerBar,
      targetDurationSec: safeDuration,
    });
  }

  const phaseOffsetSec = Math.max(0, Number(params.phaseOffsetSec) || 0);
  const beats: DetectedBeatMarker[] = [];

  for (let idx = 0; ; idx++) {
    const timeSec = phaseOffsetSec + idx * beatIntervalSec;
    if (timeSec > safeDuration + beatIntervalSec * 0.5) break;
    const beatInBar = idx % beatsPerBar;
    const barIndex = Math.floor(idx / beatsPerBar);
    const level: BeatStrengthLevel =
      beatInBar === 0
        ? 'strong'
        : beatsPerBar === 4 && beatInBar === 2
          ? 'medium'
          : 'weak';
    const strength =
      level === 'strong'
        ? 1.0
        : level === 'medium'
          ? 0.66
          : beatInBar === beatsPerBar - 1
            ? 0.38
            : 0.32;

    beats.push({
      index: idx,
      barIndex,
      beatInBar,
      timeSec: Number(timeSec.toFixed(3)),
      strength,
      level,
      source: 'bpm-meter',
    });
  }

  return {
    bpm: safeBpm,
    beatsPerBar,
    beatIntervalSec: Number(beatIntervalSec.toFixed(4)),
    phaseOffsetSec: Number(phaseOffsetSec.toFixed(3)),
    source: 'bpm-meter',
    beats,
    strongBeatTimes: beats.filter((b) => b.level === 'strong').map((b) => b.timeSec),
    mediumBeatTimes: beats.filter((b) => b.level === 'medium').map((b) => b.timeSec),
  };
}

/**
 * Forward-only speech onset alignment that prefers strong downbeats first, then medium accents,
 * then gentle half-beats — NEVER compressing natural breathing pauses between sentences.
 */
export function snapSpeechOnsetToStrongBeat(
  candidateStartSec: number,
  beatGrid: BeatStrengthGrid,
  options?: {
    maxStrongShiftSec?: number;
    maxMediumShiftSec?: number;
    maxWeakHalfBeatShiftSec?: number;
  }
): number {
  const safeStart = Math.max(0, candidateStartSec);
  const maxStrongShift = options?.maxStrongShiftSec ?? 0.26;
  const maxMediumShift = options?.maxMediumShiftSec ?? 0.18;
  const maxWeakShift = options?.maxWeakHalfBeatShiftSec ?? 0.14;

  // 1. Prefer nearest upcoming strong downbeat within maxStrongShift
  let bestStrong: number | null = null;
  for (const t of beatGrid.strongBeatTimes) {
    if (t + 0.005 < safeStart) continue;
    const delta = Math.max(0, t - safeStart);
    if (delta <= maxStrongShift) {
      bestStrong = t;
    }
    break;
  }
  if (bestStrong !== null) {
    return Number(Math.max(safeStart, bestStrong).toFixed(2));
  }

  // 2. Fall back to nearest upcoming medium accent beat within maxMediumShift
  let bestMedium: number | null = null;
  for (const t of beatGrid.mediumBeatTimes) {
    if (t + 0.005 < safeStart) continue;
    const delta = Math.max(0, t - safeStart);
    if (delta <= maxMediumShift) {
      bestMedium = t;
    }
    break;
  }
  if (bestMedium !== null) {
    return Number(Math.max(safeStart, bestMedium).toFixed(2));
  }

  // 3. Gentle half-beat fallback
  return snapSpeechOnsetToGentleBeat(safeStart, beatGrid.bpm, maxWeakShift);
}

/**
 * Aligns inter-clip cut/transition boundaries preferentially onto detected STRONG downbeats first,
 * falling back to MEDIUM accents before weak beats, while respecting video source bounds and
 * preserving emotional pacing contrast.
 */
export function alignCutsToStrongBeats(params: {
  clips: TimelineClip[];
  beatGrid: BeatStrengthGrid;
  assets?: MediaAsset[];
  minClipDurationSec?: number;
  maxStrongSnapBeats?: number;
  maxMediumSnapBeats?: number;
  rhythmPreset?: NarrativeRhythmPreset;
  beatSensitivity?: number;
}): StrongBeatCutAlignmentResult {
  const { clips, beatGrid } = params;
  const rhythmCfg = params.rhythmPreset ? getNarrativeRhythmConfig(params.rhythmPreset) : undefined;
  const effectiveBeatSensitivity = Number(
    clampNumber(
      params.beatSensitivity ?? rhythmCfg?.beatSensitivity ?? 0.72,
      0.1,
      1.0
    ).toFixed(2)
  );

  if (clips.length === 0) {
    return {
      clips: [],
      alignedCutMarkers: [],
      strongCutCount: 0,
      mediumCutCount: 0,
      totalCutCount: 0,
      originalTotalDuration: 0,
      totalDuration: 0,
      scaleFactor: 1,
      beatSensitivity: effectiveBeatSensitivity,
      rhythmPreset: params.rhythmPreset,
    };
  }

  const originalTotalDuration = Number(
    clips.reduce((acc, clip) => acc + clip.duration, 0).toFixed(2)
  );

  if (clips.length === 1 || beatGrid.beats.length === 0) {
    return {
      clips: clips.map((c) => ({ ...c })),
      alignedCutMarkers: [],
      strongCutCount: 0,
      mediumCutCount: 0,
      totalCutCount: 0,
      originalTotalDuration,
      totalDuration: originalTotalDuration,
      scaleFactor: 1,
      beatSensitivity: effectiveBeatSensitivity,
      rhythmPreset: params.rhythmPreset,
    };
  }

  const assetById = new Map<string, MediaAsset>();
  (params.assets ?? []).forEach((a) => assetById.set(a.id, a));

  const minClipDuration = params.minClipDurationSec ?? (rhythmCfg && rhythmCfg.id === 'carnival' ? 0.85 : 1.0);
  const sensitivityScale =
    params.beatSensitivity !== undefined && !rhythmCfg
      ? clampNumber(effectiveBeatSensitivity / 0.72, 0.35, 1.45)
      : 1;
  const maxStrongSnapBeats =
    params.maxStrongSnapBeats ??
    (rhythmCfg ? rhythmCfg.maxStrongSnapBeats : 1.25 * sensitivityScale);
  const maxMediumSnapBeats =
    params.maxMediumSnapBeats ??
    (rhythmCfg ? rhythmCfg.maxMediumSnapBeats : 0.68 * sensitivityScale);
  const maxWeakSnapBeats = rhythmCfg
    ? rhythmCfg.maxWeakSnapBeats
    : effectiveBeatSensitivity < 0.42
      ? 0
      : 0.38 * sensitivityScale;
  const stretchMinRatio = rhythmCfg
    ? rhythmCfg.stretchMinRatio
    : clampNumber(0.68 + (0.72 - effectiveBeatSensitivity) * 0.28, 0.52, 0.88);
  const stretchMaxRatio = rhythmCfg
    ? rhythmCfg.stretchMaxRatio
    : clampNumber(1.38 + (effectiveBeatSensitivity - 0.72) * 0.35, 1.12, 1.58);

  const alignedClips: TimelineClip[] = [];
  const alignedCutMarkers: AlignedCutMarker[] = [];
  let cursor = 0;

  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    if (i === clips.length - 1) {
      alignedClips.push({ ...clip });
      cursor = Number((cursor + clip.duration).toFixed(2));
      continue;
    }

    const rawCut = cursor + clip.duration;
    const speed = clip.speed && clip.speed > 0 ? clip.speed : 1;
    const asset = assetById.get(clip.assetId);

    const minDur = Math.max(minClipDuration, Number((clip.duration * stretchMinRatio).toFixed(2)));
    const maxDurByPacing = Number(Math.min(12, clip.duration * stretchMaxRatio).toFixed(2));
    const maxDurByAsset =
      asset && asset.type === 'video' && asset.duration > 0
        ? Math.max(clip.duration, (asset.duration - clip.trimStart) / speed)
        : 12;
    const maxDur = Math.min(maxDurByPacing, maxDurByAsset);

    const minCutTime = cursor + minDur;
    const maxCutTime = cursor + maxDur;

    const strongClipCap = Math.max(
      0.24 + effectiveBeatSensitivity * 0.32,
      clip.duration * (0.2 + effectiveBeatSensitivity * 0.28)
    );
    const mediumClipCap = Math.max(
      0.16 + effectiveBeatSensitivity * 0.24,
      clip.duration * (0.14 + effectiveBeatSensitivity * 0.22)
    );
    const weakClipCap = Math.max(
      0.1 + effectiveBeatSensitivity * 0.16,
      clip.duration * (0.08 + effectiveBeatSensitivity * 0.16)
    );

    const strongRadius = Math.min(beatGrid.beatIntervalSec * maxStrongSnapBeats, strongClipCap);
    const mediumRadius = Math.min(beatGrid.beatIntervalSec * maxMediumSnapBeats, mediumClipCap);
    const weakRadius =
      maxWeakSnapBeats > 0
        ? Math.min(beatGrid.beatIntervalSec * maxWeakSnapBeats, weakClipCap)
        : 0;

    const findBestBeatInWindow = (
      targetLevel: BeatStrengthLevel,
      radius: number
    ): DetectedBeatMarker | null => {
      if (radius <= 0.005) return null;
      let best: DetectedBeatMarker | null = null;
      let bestScore = Infinity;
      for (const b of beatGrid.beats) {
        if (b.level !== targetLevel) continue;
        if (b.timeSec < minCutTime - 0.005 || b.timeSec > maxCutTime + 0.005) continue;
        const delta = b.timeSec - rawCut;
        const absDelta = Math.abs(delta);
        if (absDelta > radius + 0.005) continue;
        // Slight preference for higher strength and gentle forward breathing over abrupt early cuts
        const score = absDelta - (delta >= 0 ? 0.015 : 0) - b.strength * 0.02;
        if (score < bestScore) {
          bestScore = score;
          best = b;
        }
      }
      return best;
    };

    const chosenBeat =
      findBestBeatInWindow('strong', strongRadius) ??
      findBestBeatInWindow('medium', mediumRadius) ??
      findBestBeatInWindow('weak', weakRadius);

    if (chosenBeat) {
      const snappedCut = Number(clampNumber(chosenBeat.timeSec, minCutTime, maxCutTime).toFixed(2));
      const nextDuration = Number(Math.max(minClipDuration, snappedCut - cursor).toFixed(2));
      const actualCut = Number((cursor + nextDuration).toFixed(2));
      alignedClips.push({
        ...clip,
        duration: nextDuration,
      });
      alignedCutMarkers.push({
        clipIndex: i,
        cutTimeSec: actualCut,
        beatLevel: chosenBeat.level,
        beatIndex: chosenBeat.index,
        shiftedBySec: Number((actualCut - rawCut).toFixed(2)),
      });
      cursor = actualCut;
    } else {
      const fallbackCut = Number(rawCut.toFixed(2));
      alignedClips.push({ ...clip });
      alignedCutMarkers.push({
        clipIndex: i,
        cutTimeSec: fallbackCut,
        beatLevel: 'weak',
        beatIndex: -1,
        shiftedBySec: 0,
      });
      cursor = fallbackCut;
    }
  }

  const totalDuration = Number(
    alignedClips.reduce((acc, clip) => acc + clip.duration, 0).toFixed(2)
  );
  const scaleFactor =
    originalTotalDuration > 0 ? totalDuration / originalTotalDuration : 1;

  return {
    clips: alignedClips,
    alignedCutMarkers,
    strongCutCount: alignedCutMarkers.filter((m) => m.beatLevel === 'strong').length,
    mediumCutCount: alignedCutMarkers.filter((m) => m.beatLevel === 'medium').length,
    totalCutCount: alignedCutMarkers.length,
    originalTotalDuration,
    totalDuration,
    scaleFactor,
    beatSensitivity: effectiveBeatSensitivity,
    rhythmPreset: params.rhythmPreset,
  };
}

/**
 * Prevents consecutive subtitles from connecting too abruptly across cuts by enforcing
 * punctuation- and emotion-aware breathing pauses and anchoring post-cut sentence entries
 * cleanly onto upcoming strong/medium beats.
 */
export function alignSubtitlesToStrongBeatsAndBreath(params: {
  subtitles: SubtitleSegment[];
  clips: TimelineClip[];
  beatGrid: BeatStrengthGrid;
  emotionTag?: string;
  breathPacing?: VoiceBreathPacing;
}): SubtitleSegment[] {
  const { subtitles, clips, beatGrid, emotionTag, breathPacing } = params;
  if (subtitles.length <= 1) return subtitles;

  const totalDur = clips.reduce((acc, c) => acc + c.duration, 0);
  const cutTimes: number[] = [];
  let clipCursor = 0;
  for (let i = 0; i < clips.length - 1; i++) {
    clipCursor += clips[i].duration;
    cutTimes.push(Number(clipCursor.toFixed(2)));
  }

  const sorted = [...subtitles]
    .sort((a, b) => a.startTime - b.startTime)
    .map((s) => ({ ...s }));

  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const prevEnd = Number((prev.startTime + prev.duration).toFixed(2));

    // Check whether a visual cut lies between prev.startTime and curr.startTime + 0.35s
    const nearbyCut = cutTimes.find(
      (ct) => ct > prev.startTime + 0.45 && ct <= Math.max(prevEnd, curr.startTime) + 0.35
    );
    const crossesClipBoundary = nearbyCut !== undefined;

    const minBreath = computeNaturalSpeechGapSec({
      prevText: prev.text,
      crossesClipBoundary,
      emotionTag,
      breathPacing: breathPacing ?? 'natural',
      bpm: beatGrid.bpm,
    });

    const currentGap = curr.startTime - prevEnd;
    if (currentGap < minBreath - 0.01) {
      // If prev subtitle spills just past a cut boundary, trim a tiny tail (max 0.22s) so the breath sits cleanly before the cut
      let effectivePrevEnd = prevEnd;
      if (nearbyCut !== undefined && prevEnd > nearbyCut - 0.08 && prev.duration > 1.1) {
        const trimAmount = Math.min(0.22, prev.duration - 0.9);
        prev.duration = Number((prev.duration - trimAmount).toFixed(2));
        effectivePrevEnd = Number((prev.startTime + prev.duration).toFixed(2));
      }

      const minStart = effectivePrevEnd + minBreath;
      // Anchor after the strong-beat cut when the cut sits right in the breath window
      const cutAnchoredStart =
        nearbyCut !== undefined && nearbyCut >= effectivePrevEnd + 0.12 && nearbyCut <= minStart + 0.22
          ? Math.max(minStart, nearbyCut + 0.05)
          : minStart;

      const snappedStart = snapSpeechOnsetToStrongBeat(cutAnchoredStart, beatGrid, {
        maxStrongShiftSec: 0.24,
        maxMediumShiftSec: 0.16,
        maxWeakHalfBeatShiftSec: 0.12,
      });

      // Only push forward if there is still room before the timeline ends
      const maxAllowedStart = Math.max(minStart, totalDur - 0.85);
      if (totalDur > 0 && snappedStart <= maxAllowedStart) {
        curr.startTime = Number(snappedStart.toFixed(2));
      } else if (totalDur > 0) {
        curr.startTime = Number(Math.min(maxAllowedStart, minStart).toFixed(2));
      } else {
        curr.startTime = Number(snappedStart.toFixed(2));
      }

      // If pushing curr forward made it run past totalDur, gently trim curr.duration (min 0.8s)
      if (totalDur > 0 && curr.startTime + curr.duration > totalDur) {
        curr.duration = Number(Math.max(0.8, totalDur - curr.startTime).toFixed(2));
      }
    }
  }

  return sorted;
}

export function applyAiPlanToProjects(
  plan: AutoEditApiResponse,
  assets: MediaAsset[],
  prevProjects: Record<PlatformId, PlatformProjectState>,
  options?: {
    autoBgm?: boolean;
    autoVoice?: boolean;
    emotionTag?: string;
    rhythmPreset?: NarrativeRhythmPreset;
    beatGrid?: BeatStrengthGrid;
    audioSamples?: ArrayLike<number>;
    audioSampleRate?: number;
    enableStrongBeatAlignment?: boolean;
    defaultMotionSmoothing?: boolean;
    /** Spoken slots already match the line. Keep their count and duration for the voice pass. */
    preserveSpokenDurations?: boolean;
    /** New voiceover replaces the source video's own soundtrack. */
    muteSourceVideoAudio?: boolean;
  }
): Record<PlatformId, PlatformProjectState> {
  const normalized = ensureAutoEditPlatforms(plan);
  plan.platforms = normalized.platforms;
  if (plan.platforms.length === 0) {
    throw new Error('这次没有生成镜头。照片较多时模型容易把剪辑表写坏，请少选几张再试一次。');
  }
  const next = { ...prevProjects };
  const safeAssets = assets.length > 0 ? assets : BUILTIN_MEDIA_ASSETS;
  const recommendedBpm = Math.max(70, Math.min(160, Math.round(plan.recommendedBpm || 120)));
  const autoBgm = options?.autoBgm !== false;
  const autoVoice = options?.autoVoice !== false;
  const enableStrongBeatAlignment = options?.enableStrongBeatAlignment !== false;
  const rhythmCfg = options?.rhythmPreset
    ? getNarrativeRhythmConfig(options.rhythmPreset)
    : undefined;
  const validRecommendedBgm =
    plan.recommendedBgmPreset &&
    VALID_BGM_PRESETS.includes(plan.recommendedBgmPreset as Exclude<BgmPreset, 'none'>)
      ? plan.recommendedBgmPreset
      : undefined;
  const validRecommendedVoice =
    plan.recommendedVoice && VALID_VOICES.includes(plan.recommendedVoice)
      ? plan.recommendedVoice
      : undefined;
  const validRecommendedVoiceMode =
    plan.recommendedVoiceMode && VALID_VOICE_MODES.includes(plan.recommendedVoiceMode)
      ? plan.recommendedVoiceMode
      : undefined;

  const planEmotionTag =
    options?.emotionTag?.trim() ||
    plan.intentAnalysis?.coreEmotion?.trim() ||
    rhythmCfg?.emotionHint ||
    undefined;
  const planFallbackText = [
    plan.projectTitle,
    plan.recommendedColorSummary,
    plan.aiMatchSummary,
    plan.intentAnalysis?.visualToneDirective,
    plan.videoRemixAnalysis?.visualStyleApplied,
    plan.videoRemixAnalysis?.hookStrategy,
  ]
    .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    .join(' ');

  for (const pPlan of plan.platforms as AutoEditApiPlatformPlan[]) {
    const pid = pPlan.platform;
    if (!ALL_PLATFORM_IDS.includes(pid)) continue;

    const existing = next[pid];
    const subtitleStyle = PLATFORM_META[pid].defaultSubtitleStyle;
    const rawClips = pPlan.clips || [];

    const pacing = evaluateNarrativePacing({
      clips: rawClips,
      emotionTag: planEmotionTag,
      emotionArc: plan.intentAnalysis?.emotionArc,
      fallbackText: [planFallbackText, pPlan.title, pPlan.hookOpening].filter(Boolean).join(' '),
      style: plan.recommendedStyle,
      bpm: recommendedBpm,
      platform: pid,
    });

    const pacingScore = scoreNarrativePacing({
      clips: rawClips,
      emotionTag: planEmotionTag,
      emotionArc: plan.intentAnalysis?.emotionArc,
      fallbackText: [planFallbackText, pPlan.title, pPlan.hookOpening].filter(Boolean).join(' '),
      style: plan.recommendedStyle,
      bpm: recommendedBpm,
      platform: pid,
      rhythmPreset: options?.rhythmPreset,
    });

    const hasExplicitEmotionSignal = Boolean(
      planEmotionTag ||
        rhythmCfg ||
        rawClips.some((c) => Boolean(c.emotion || c.emotionKey))
    );

    const nonZeroClips = rawClips.slice(1);
    const genericCrossfadeRatio =
      nonZeroClips.length > 0
        ? nonZeroClips.filter((c) => c.transition === 'crossfade').length / nonZeroClips.length
        : 0;

    let prevAppliedTransition: TransitionType | undefined;

    const baseClips: TimelineClip[] = rawClips.map((c, idx) => {
      const safeIndex = Math.max(0, Math.min(safeAssets.length - 1, Math.floor(c.assetIndex || 0)));
      const asset = safeAssets[safeIndex];
      const maxTrim = asset.type === 'video' ? Math.max(0, asset.duration - 0.8) : 0;
      const trimStart = asset.type === 'video' ? Math.max(0, Math.min(maxTrim, Number(c.trimStart) || 0)) : 0;
      const durationCeiling = options?.preserveSpokenDurations ? 180 : 20;
      const duration = Math.max(0.4, Math.min(durationCeiling, Number(c.duration) || 2.5));
      const speed =
        typeof c.speed === 'number' && Number.isFinite(c.speed)
          ? Number(Math.max(0.5, Math.min(2.0, c.speed)).toFixed(2))
          : 1;

      const clipPacing = pacing.clips[idx];
      const clipProfile = EMOTION_PACING_PROFILES[clipPacing.emotionArchetype];

      let transition: TransitionType;
      if (idx === 0) {
        transition = 'cut';
      } else if (plan.editingSkeleton && VALID_TRANSITIONS.includes(c.transition)) {
        transition = c.transition;
      } else if (!VALID_TRANSITIONS.includes(c.transition)) {
        transition = clipPacing.recommendedTransition;
      } else {
        const isJarringForEmotion = clipProfile.jarringTransitions.includes(c.transition);
        const isGenericPassiveTransition =
          clipProfile.passiveTransitionsToUpgrade.includes(c.transition) &&
          (clipPacing.stage === 'build' ||
            clipPacing.stage === 'climax' ||
            genericCrossfadeRatio >= 0.65);
        const isMonotonousRepeat =
          idx >= 2 && c.transition === prevAppliedTransition && c.transition !== 'cut';

        if (isJarringForEmotion || isGenericPassiveTransition || isMonotonousRepeat) {
          transition = pickNonRepeatingTransition(
            clipProfile.stageTransitions[clipPacing.stage],
            idx,
            prevAppliedTransition
          );
        } else {
          transition = c.transition;
        }
      }
      prevAppliedTransition = transition;

      const motion = VALID_MOTIONS.includes(c.motion) ? c.motion : 'ken-burns-in';
      const filter = VALID_FILTERS.includes(c.filter) ? c.filter : 'cinematic';
      const rawAdj = c.colorAdjustments;
      const colorAdjustments =
        rawAdj &&
        (typeof rawAdj.contrast === 'number' ||
          typeof rawAdj.saturation === 'number' ||
          typeof rawAdj.brightness === 'number')
          ? {
              contrast: Math.max(0.88, Math.min(1.32, Number(rawAdj.contrast) || 1)),
              saturation: Math.max(0.82, Math.min(1.42, Number(rawAdj.saturation) || 1)),
              brightness: Math.max(0.88, Math.min(1.18, Number(rawAdj.brightness) || 1)),
              colorTempLabel:
                typeof rawAdj.colorTempLabel === 'string' && rawAdj.colorTempLabel.trim()
                  ? rawAdj.colorTempLabel.trim()
                  : plan.recommendedColorSummary || 'AI 看图统一调色',
              aiMatched: true,
            }
          : undefined;

      const hasExplicitValidVfx = Boolean(
        c.visualEffect && VALID_VISUAL_EFFECTS.includes(c.visualEffect)
      );
      const visualEffect: VisualEffectType | undefined = hasExplicitValidVfx
        ? c.visualEffect
        : clipPacing.recommendedVisualEffect !== 'none'
          ? clipPacing.recommendedVisualEffect
          : undefined;

      const hasExplicitIntensity =
        typeof c.visualEffectIntensity === 'number' &&
        Number.isFinite(c.visualEffectIntensity) &&
        c.visualEffectIntensity > 0;
      const visualEffectIntensity =
        visualEffect && visualEffect !== 'none'
          ? hasExplicitIntensity
            ? Number(clampNumber(c.visualEffectIntensity as number, 0.2, 1).toFixed(2))
            : clipPacing.recommendedVfxIntensity
          : undefined;

      const applyMotionBlur =
        idx > 0 &&
        clipPacing.recommendedMotionBlur &&
        KINETIC_BLUR_COMPATIBLE_TRANSITIONS.has(transition);

      return {
        id: `${pid}-ai-clip-${Date.now()}-${idx}`,
        assetId: asset.id,
        label: c.label || asset.name,
        trimStart,
        duration,
        transition,
        motion,
        filter,
        speed,
        hookTag: c.hookTag || undefined,
        motionSmoothing: options?.defaultMotionSmoothing ? true : undefined,
        transitionMotionBlur: applyMotionBlur ? true : undefined,
        transitionBlurIntensity: applyMotionBlur ? clipPacing.recommendedBlurIntensity : undefined,
        colorAdjustments,
        visualEffect,
        visualEffectIntensity,
        speedCurve: c.speedCurve && c.speedCurve !== 'none' ? c.speedCurve : undefined,
        libraryShot: c.libraryShot,
        reversed: c.reversed ? true : undefined,
        keyframes: Array.isArray(c.keyframes) && c.keyframes.length > 0 ? c.keyframes : undefined,
        audioMuted: options?.muteSourceVideoAudio && asset.type === 'video' ? true : undefined,
        beauty: c.beauty?.enabled ? c.beauty : undefined,
        chromaKey: c.chromaKey?.enabled ? c.chromaKey : undefined,
      };
    });

    const pacedResult = hasExplicitEmotionSignal
      ? applyNarrativePacingToClips(baseClips, pacingScore, {
          assets: safeAssets,
          enableSubdivision: !options?.preserveSpokenDurations,
          keepOriginalDuration: options?.preserveSpokenDurations,
        })
      : {
          clips: baseClips,
          originalTotalDuration: baseClips.reduce((acc, item) => acc + item.duration, 0),
          totalDuration: baseClips.reduce((acc, item) => acc + item.duration, 0),
          scaleFactor: 1,
          effectiveCutFrequencyPerMin: 0,
        };

    const effectiveBpm =
      autoBgm &&
      !existing.audio.customAudioUrl &&
      (Boolean(validRecommendedBgm) ||
        (typeof plan.recommendedBpm === 'number' && Number.isFinite(plan.recommendedBpm)))
        ? recommendedBpm
        : existing.audio.bpm || recommendedBpm;

    const beatGrid =
      options?.beatGrid ??
      detectStrongWeakBeats({
        durationSec: Math.max(12, pacedResult.totalDuration + 8),
        bpm: effectiveBpm,
        bgmPreset: validRecommendedBgm ?? existing.audio.bgmPreset,
        audioSamples: options?.audioSamples,
        audioSampleRate: options?.audioSampleRate,
      });

    const userDurationSec =
      typeof plan.userDurationSec === 'number' &&
      Number.isFinite(plan.userDurationSec) &&
      plan.userDurationSec > 0
        ? Number(plan.userDurationSec.toFixed(2))
        : undefined;
    const beatAligned =
      enableStrongBeatAlignment && pacedResult.clips.length >= 2 && !userDurationSec
        ? alignCutsToStrongBeats({
            clips: pacedResult.clips,
            beatGrid,
            assets: safeAssets,
            rhythmPreset: options?.rhythmPreset,
          })
        : {
            clips: pacedResult.clips,
            totalDuration: pacedResult.totalDuration,
            scaleFactor: 1,
          };

    const fittedDurations = userDurationSec
      ? fitDurationsToTarget(
          beatAligned.clips.map((clip) => clip.duration),
          userDurationSec
        )
      : undefined;
    const clips = fittedDurations
      ? beatAligned.clips.map((clip, index) => ({
          ...clip,
          duration: fittedDurations[index] ?? clip.duration,
        }))
      : beatAligned.clips;
    const totalDur = fittedDurations
      ? Number(fittedDurations.reduce((sum, item) => sum + item, 0).toFixed(2))
      : beatAligned.totalDuration;
    const subtitleScale = userDurationSec ? 1 : pacedResult.scaleFactor * beatAligned.scaleFactor;

    const rawSubtitles: SubtitleSegment[] = (pPlan.subtitles || [])
      .filter((s) => s.text && s.text.trim().length > 0)
      .map((s, idx) => {
        const scaledStart = (Number(s.startTime) || 0) * subtitleScale;
        const scaledDur = (Number(s.duration) || 2.0) * subtitleScale;
        const startTime = Number(
          Math.max(0, Math.min(Math.max(0, totalDur - 0.8), scaledStart)).toFixed(2)
        );
        const duration = Number(Math.max(0.8, Math.min(6, scaledDur)).toFixed(2));
        const pos = s.position === 'center' || s.position === 'upper' ? s.position : 'bottom';
        return {
          id: `${pid}-ai-sub-${Date.now()}-${idx}`,
          startTime,
          duration,
          text: s.text.trim(),
          secondaryText:
            typeof s.secondaryText === 'string' && s.secondaryText.trim()
              ? s.secondaryText.trim()
              : undefined,
          style: subtitleStyle,
          position: pos,
          karaokeHighlight:
            typeof s.karaokeHighlight === 'boolean' ? s.karaokeHighlight : undefined,
          animation: s.animation,
        };
      });

    const subtitles = enableStrongBeatAlignment
      ? alignSubtitlesToStrongBeatsAndBreath({
          subtitles: rawSubtitles,
          clips,
          beatGrid,
          emotionTag: planEmotionTag,
          breathPacing: rhythmCfg?.breathPacing ?? existing.audio.voiceBreathPacing ?? 'natural',
        })
      : rawSubtitles;

    const shouldApplyAutoBgm = autoBgm && !existing.audio.customAudioUrl && Boolean(validRecommendedBgm);
    const shouldApplyAutoVoice = autoVoice && !existing.audio.activeClonedVoiceId && Boolean(validRecommendedVoice);

    const resolvedViralPlugins =
      plan.recommendedViralBundle && isValidViralPluginBundle(plan.recommendedViralBundle)
        ? plan.recommendedViralBundle === 'none'
          ? getViralPluginBundleConfig('none')
          : getViralPluginBundleConfig(plan.recommendedViralBundle)
        : !existing.viralPlugins &&
            hasExplicitEmotionSignal &&
            pacing.recommendedViralBundle !== 'none'
          ? getViralPluginBundleConfig(pacing.recommendedViralBundle)
          : existing.viralPlugins;

    const resolvedOverlays = Array.isArray(pPlan.overlays)
      ? pPlan.overlays.map((ov, idx) => {
          const scaledStart = Number(
            Math.max(0, Math.min(Math.max(0, totalDur - 0.6), ov.startTime * subtitleScale)).toFixed(2)
          );
          const scaledDur = Number(
            Math.max(
              0.7,
              Math.min(Math.max(0.7, totalDur - scaledStart), ov.duration * subtitleScale)
            ).toFixed(2)
          );
          return {
            ...ov,
            id: ov.id || `${pid}-ai-ov-${Date.now()}-${idx}`,
            startTime: scaledStart,
            duration: scaledDur,
          };
        })
      : [];

    const validPlanRatio =
      pPlan.aspectRatio &&
      (['9:16', '16:9', '3:4', '4:5', '1:1'] as const).includes(pPlan.aspectRatio)
        ? pPlan.aspectRatio
        : existing.aspectRatio;

    next[pid] = {
      ...existing,
      aspectRatio: validPlanRatio,
      autoFrameExpand: existing.autoFrameExpand ?? true,
      clips: clips.length > 0 ? clips : existing.clips,
      subtitles: subtitles.length > 0 ? subtitles : existing.subtitles,
      overlays: resolvedOverlays,
      voiceoverCues: [],
      sfxEvents: [],
      copy: {
        platform: pid,
        title: pPlan.title || existing.copy.title,
        caption: pPlan.caption || existing.copy.caption,
        hashtags: Array.isArray(pPlan.hashtags)
          ? pPlan.hashtags.map((h) => h.replace(/^#/, '').trim()).filter(Boolean)
          : existing.copy.hashtags,
        hookOpening: pPlan.hookOpening || existing.copy.hookOpening,
        ctaText: pPlan.ctaText || existing.copy.ctaText,
      },
      audio: {
        ...existing.audio,
        bgmPreset: shouldApplyAutoBgm && validRecommendedBgm ? validRecommendedBgm : existing.audio.bgmPreset,
        bpm: shouldApplyAutoBgm ? recommendedBpm : existing.audio.bpm,
        bgmFadeInSec:
          typeof pPlan.bgmFadeInSec === 'number' && Number.isFinite(pPlan.bgmFadeInSec)
            ? pPlan.bgmFadeInSec
            : existing.audio.bgmFadeInSec,
        bgmFadeOutSec:
          typeof pPlan.bgmFadeOutSec === 'number' && Number.isFinite(pPlan.bgmFadeOutSec)
            ? pPlan.bgmFadeOutSec
            : existing.audio.bgmFadeOutSec,
        voiceoverVoice:
          shouldApplyAutoVoice && validRecommendedVoice
            ? validRecommendedVoice
            : existing.audio.voiceoverVoice,
        voicePersonaPrompt:
          shouldApplyAutoVoice && validRecommendedVoice
            ? [
                selectVoicePersonaForContext({
                  voice: validRecommendedVoice,
                  emotionTag: planEmotionTag,
                  toneProfile: plan.voiceGenderAnalysis?.toneProfile,
                  style: plan.recommendedStyle,
                  contextText: [
                    plan.aiMatchSummary,
                    pPlan.title,
                    pPlan.caption,
                    ...subtitles.map((s) => s.text),
                  ]
                    .filter(Boolean)
                    .join(' '),
                }).prompt,
                plan.speechIntonationPrompt,
              ]
                .filter(Boolean)
                .join(' ')
            : existing.audio.voicePersonaPrompt,
        voicePlaybackRate:
          typeof plan.speechRate === 'number' && plan.speechRate > 0
            ? plan.speechRate
            : existing.audio.voicePlaybackRate,
        naturalMode:
          shouldApplyAutoVoice && validRecommendedVoiceMode
            ? validRecommendedVoiceMode
            : existing.audio.naturalMode,
        voiceoverEnabled: false,
      },
      viralPlugins: resolvedViralPlugins,
      lockedDurationSec: userDurationSec,
      editingSkeleton: plan.editingSkeleton,
    };
  }

  return next;
}

/**
 * Deterministic local Beat-Sync Auto-Cut algorithm with Narrative Pacing Scoring:
 * Dynamically adjusts both shot duration and cut frequency based on the user's emotion tag
 * (e.g. 兴奋 / 悲伤 / 幽默 / 冷静) across the hook -> setup -> build -> climax -> resolution arc.
 */
export function buildLocalBeatSyncTimeline(
  platform: PlatformId,
  assets: MediaAsset[],
  bpm: number,
  existingSubtitles: SubtitleSegment[],
  contentLang: ContentLanguage = 'zh-CN',
  emotionTag?: string,
  options?: {
    rhythmPreset?: NarrativeRhythmPreset;
    beatGrid?: BeatStrengthGrid;
    audioSamples?: ArrayLike<number>;
    audioSampleRate?: number;
    enableStrongBeatAlignment?: boolean;
  }
): { clips: TimelineClip[]; subtitles: SubtitleSegment[] } {
  const safeAssets = assets.length > 0 ? assets : BUILTIN_MEDIA_ASSETS;
  const rhythmCfg = options?.rhythmPreset
    ? getNarrativeRhythmConfig(options.rhythmPreset)
    : undefined;
  const effectiveEmotionTag = emotionTag?.trim() || rhythmCfg?.emotionHint;
  const beatsPerCut = bpm >= 120 ? 4 : 3;
  const beatUnit = (60 / Math.max(70, bpm)) * beatsPerCut;
  const baseCutDuration = Number(Math.max(1.4, Math.min(3.4, beatUnit)).toFixed(2));

  const motions: MotionType[] = ['ken-burns-in', 'pan-left', 'ken-burns-out', 'pan-right'];
  const filters: ColorFilter[] =
    platform === 'douyin' || platform === 'xiaohongshu'
      ? ['vibrant', 'warm-film', 'cinematic', 'vibrant']
      : platform === 'tiktok' || platform === 'instagram'
        ? ['cinematic', 'vibrant', 'cool-clean', 'natural']
        : ['natural', 'warm-film', 'cinematic', 'natural'];

  const subtitleContext = existingSubtitles.map((s) => s.text).join(' ');
  const assetContext = safeAssets
    .map((a) => `${a.name} ${a.aiTags?.sceneSummary ?? ''}`)
    .join(' ');
  const fallbackContext = `${subtitleContext} ${assetContext}`.trim();
  const inferredStyle: EditingStyle | undefined =
    platform === 'douyin' || platform === 'tiktok'
      ? 'beat-sync'
      : platform === 'facebook'
        ? 'cinematic-story'
        : undefined;

  const dominantArchetype = resolveEmotionArchetype({
    emotionTag: effectiveEmotionTag,
    fallbackText: fallbackContext,
    style: inferredStyle,
    bpm,
  });
  const cadenceSpec = EMOTION_CADENCE_SPECS[dominantArchetype];

  // Dynamically determine shot count (cut frequency) based on emotion cadence tier + narrative rhythm preset
  const [minCuts, maxCuts] = rhythmCfg
    ? rhythmCfg.beatSyncCutCountRange
    : cadenceSpec.beatSyncCutCountRange;
  const effectiveTargetCutsPerMin =
    cadenceSpec.targetCutsPerMin * (rhythmCfg ? rhythmCfg.cutFrequencyMultiplier : 1);
  const assetScaledCuts = Math.round(
    safeAssets.length * (effectiveTargetCutsPerMin / 22)
  );
  const targetCuts = Math.round(clampNumber(assetScaledCuts, minCuts, maxCuts));

  const seedInputs: NarrativePacingClipInput[] = Array.from({ length: targetCuts }, (_, i) => {
    const asset = safeAssets[i % safeAssets.length];
    return {
      label: asset.name.replace(/\.[^.]+$/, ''),
      duration: baseCutDuration,
      speed: 1,
      emotion: effectiveEmotionTag,
    };
  });

  const pacing = evaluateNarrativePacing({
    clips: seedInputs,
    emotionTag: effectiveEmotionTag,
    fallbackText: fallbackContext,
    style: inferredStyle,
    bpm,
    platform,
  });

  const pacingScore = scoreNarrativePacing({
    clips: seedInputs,
    emotionTag: effectiveEmotionTag,
    fallbackText: fallbackContext,
    style: inferredStyle,
    bpm,
    platform,
    rhythmPreset: options?.rhythmPreset,
  });

  const rawClips: TimelineClip[] = [];

  for (let i = 0; i < targetCuts; i++) {
    const asset = safeAssets[i % safeAssets.length];
    const pass = Math.floor(i / safeAssets.length);
    const assessment = pacing.clips[i];
    const score = pacingScore.clips[i];
    const cutDuration = score
      ? score.recommendedDurationSec
      : Number(clampNumber(baseCutDuration * assessment.targetDurationWeight, 1.1, 5.4).toFixed(2));

    let trimStart = 0;
    if (asset.type === 'video' && asset.duration > cutDuration + 0.5) {
      const maxStart = asset.duration - cutDuration;
      trimStart = Number(((pass * cutDuration * 1.3 + i * 0.6) % maxStart).toFixed(2));
    }

    const baseName = asset.name.replace(/\.[^.]+$/, '');
    const visualEffect =
      assessment.recommendedVisualEffect !== 'none'
        ? assessment.recommendedVisualEffect
        : undefined;

    rawClips.push({
      id: `${platform}-beat-${Date.now()}-${i}`,
      assetId: asset.id,
      label:
        contentLang === 'en'
          ? `Beat Cut ${i + 1} · ${baseName}`
          : `卡点片段 ${i + 1} · ${baseName}`,
      trimStart,
      duration: cutDuration,
      transition: i === 0 ? 'cut' : assessment.recommendedTransition,
      motion: motions[i % motions.length],
      filter: filters[i % filters.length],
      speed: 1,
      hookTag: i === 0 ? (contentLang === 'en' ? 'Beat 01 Hook' : '前3秒卡点钩子') : undefined,
      transitionMotionBlur: assessment.recommendedMotionBlur ? true : undefined,
      transitionBlurIntensity: assessment.recommendedMotionBlur
        ? assessment.recommendedBlurIntensity
        : undefined,
      visualEffect,
      visualEffectIntensity: visualEffect ? assessment.recommendedVfxIntensity : undefined,
    });
  }

  const rawTotalDuration = rawClips.reduce((acc, c) => acc + c.duration, 0);
  const enableStrongBeatAlignment = options?.enableStrongBeatAlignment !== false;
  const beatGrid =
    options?.beatGrid ??
    detectStrongWeakBeats({
      durationSec: Math.max(12, rawTotalDuration + 8),
      bpm,
      audioSamples: options?.audioSamples,
      audioSampleRate: options?.audioSampleRate,
    });

  const clips =
    enableStrongBeatAlignment && rawClips.length >= 2
      ? alignCutsToStrongBeats({
          clips: rawClips,
          beatGrid,
          assets: safeAssets,
          rhythmPreset: options?.rhythmPreset,
        }).clips
      : rawClips;

  // Re-align existing subtitles with natural breathing pauses & strong-beat onsets across the new timeline
  const totalDuration = clips.reduce((acc, c) => acc + c.duration, 0);
  const subCount = Math.max(1, existingSubtitles.length);
  const subSlice = Number((totalDuration / subCount).toFixed(2));
  const resolvedBreathPacing = rhythmCfg?.breathPacing ?? 'natural';
  const subtitleBreathGap = computeNaturalSpeechGapSec({
    prevText: existingSubtitles[0]?.text,
    emotionTag: effectiveEmotionTag,
    breathPacing: resolvedBreathPacing,
    bpm,
  });
  const effectiveSubGap = Math.min(subtitleBreathGap, Math.max(0.18, subSlice * 0.22));
  const baseSubtitles = existingSubtitles.map((s, idx) => ({
    ...s,
    startTime: Number((idx * subSlice + 0.08).toFixed(2)),
    duration: Number(Math.max(0.85, subSlice - effectiveSubGap).toFixed(2)),
  }));

  const subtitles = enableStrongBeatAlignment
    ? alignSubtitlesToStrongBeatsAndBreath({
        subtitles: baseSubtitles,
        clips,
        beatGrid,
        emotionTag: effectiveEmotionTag,
        breathPacing: resolvedBreathPacing,
      })
    : baseSubtitles;

  return { clips, subtitles };
}

export interface MotionFrameSample {
  timeSec: number;
  motion: number;
  sharpness?: number;
  brightness?: number;
}

export interface ActionClimaxPoint {
  assetId: string;
  assetName: string;
  peakTimeSec: number;
  climaxScore: number;
  motionIntensity: number;
  leadInSec: number;
  source: 'frame-analysis' | 'heuristic';
}

export interface BeatAlignedClimaxMarker {
  clipId: string;
  clipIndex: number;
  assetId: string;
  sourcePeakTimeSec: number;
  timelineBeatTimeSec: number;
  beatIndex: number;
  beatErrorMs: number;
  climaxScore: number;
  sfxTriggered: SfxType;
}

export interface SmartRemixResult {
  clips: TimelineClip[];
  subtitles: SubtitleSegment[];
  sfxEvents: SfxEvent[];
  climaxPoints: ActionClimaxPoint[];
  beatAlignments: BeatAlignedClimaxMarker[];
  bpm: number;
  beatIntervalSec: number;
  totalDuration: number;
  summaryText: string;
}

/**
 * Detects high-impact action climax timestamps in a media asset.
 * Uses real frame-to-frame motion acceleration + sharpness + luminance-spike analysis when
 * frame samples are available, and falls back to narrative golden-ratio anchors otherwise.
 */
export function detectVideoActionClimaxPoints(
  asset: MediaAsset,
  samples?: MotionFrameSample[],
  options?: {
    maxPeaks?: number;
    minPeakGapSec?: number;
  }
): ActionClimaxPoint[] {
  const maxPeaks = Math.max(1, Math.min(6, Math.round(options?.maxPeaks ?? 3)));
  const safeDuration = Number.isFinite(asset.duration) && asset.duration > 0 ? asset.duration : 5;

  if (asset.type !== 'video') {
    return [
      {
        assetId: asset.id,
        assetName: asset.name,
        peakTimeSec: 0,
        climaxScore: 62,
        motionIntensity: 48,
        leadInSec: 0,
        source: 'heuristic',
      },
    ];
  }

  const minGap =
    options?.minPeakGapSec ?? Number(clampNumber(safeDuration / (maxPeaks + 1.4), 1.0, 2.8).toFixed(2));

  if (samples && samples.length >= 2) {
    const sorted = [...samples]
      .filter((s) => Number.isFinite(s.timeSec) && Number.isFinite(s.motion))
      .sort((a, b) => a.timeSec - b.timeSec);

    if (sorted.length >= 2) {
      const scored = sorted.map((sample, idx) => {
        const prev = idx > 0 ? sorted[idx - 1] : sample;
        const motion = clampNumber(sample.motion, 0, 100);
        const motionDelta = Math.max(0, motion - clampNumber(prev.motion, 0, 100));
        const sharpness = clampNumber(sample.sharpness ?? 60, 0, 100);
        const lumaSpike = Math.abs(
          clampNumber(sample.brightness ?? 50, 0, 100) -
            clampNumber(prev.brightness ?? 50, 0, 100)
        );

        const climaxScore = Math.round(
          clampNumber(
            motion * 0.62 + motionDelta * 0.36 + lumaSpike * 0.14 + sharpness * 0.18,
            1,
            100
          )
        );
        const leadInSec = Number(
          clampNumber(motionDelta >= 22 ? 0.5 : 0.85, 0.35, 1.1).toFixed(2)
        );

        return {
          timeSec: Number(clampNumber(sample.timeSec, 0, Math.max(0, safeDuration - 0.15)).toFixed(3)),
          climaxScore,
          motionIntensity: Math.round(motion),
          leadInSec,
        };
      });

      // Rank local peaks first, then apply non-maximum suppression by minGap
      const ranked = [...scored].sort((a, b) => b.climaxScore - a.climaxScore);
      const selected: ActionClimaxPoint[] = [];

      for (const candidate of ranked) {
        if (selected.length >= maxPeaks) break;
        const tooClose = selected.some(
          (existing) => Math.abs(existing.peakTimeSec - candidate.timeSec) < minGap
        );
        if (tooClose) continue;
        selected.push({
          assetId: asset.id,
          assetName: asset.name,
          peakTimeSec: candidate.timeSec,
          climaxScore: candidate.climaxScore,
          motionIntensity: candidate.motionIntensity,
          leadInSec: candidate.leadInSec,
          source: 'frame-analysis',
        });
      }

      if (selected.length > 0) {
        return selected.sort((a, b) => a.peakTimeSec - b.peakTimeSec);
      }
    }
  }

  // Deterministic heuristic fallback when decoded frame telemetry is unavailable
  const ratios =
    safeDuration <= 3.5
      ? [0.45]
      : safeDuration <= 7
        ? [0.3, 0.72]
        : [0.24, 0.56, 0.82];

  const hasDynamicTag = Boolean(
    asset.aiTags &&
      /动作|奔跑|跳跃|街拍|车|运动|舞|转场|爆发|高燃|action|dance|run/i.test(
        `${asset.name} ${asset.aiTags.sceneSummary ?? ''} ${asset.aiTags.subjects.join(' ')}`
      )
  );

  return ratios.slice(0, maxPeaks).map((ratio, idx) => ({
    assetId: asset.id,
    assetName: asset.name,
    peakTimeSec: Number(clampNumber(safeDuration * ratio, 0.25, Math.max(0.25, safeDuration - 0.35)).toFixed(3)),
    climaxScore: Math.min(94, (idx === 1 ? 82 : 74) + (hasDynamicTag ? 8 : 0)),
    motionIntensity: idx === 1 ? 76 : 64,
    leadInSec: 0.65,
    source: 'heuristic',
  }));
}

function chooseBeatsPerClipForSmartRemix(
  archetype: EmotionArchetype,
  stage: NarrativeStage,
  climaxScore: number,
  rhythmPreset?: NarrativeRhythmPreset
): number {
  let baseBeats: number;
  if (archetype === 'energetic-hype') {
    if (stage === 'climax') baseBeats = climaxScore >= 80 ? 2 : 3;
    else if (stage === 'build') baseBeats = 2;
    else if (stage === 'hook') baseBeats = 3;
    else baseBeats = 4;
  } else if (archetype === 'suspense-tense' || archetype === 'playful-bright') {
    if (stage === 'climax') baseBeats = 2;
    else if (stage === 'build') baseBeats = 3;
    else baseBeats = 4;
  } else if (archetype === 'melancholy-cool' || archetype === 'warm-healing') {
    baseBeats = stage === 'climax' ? 4 : 6;
  } else {
    baseBeats = stage === 'climax' ? 3 : 4;
  }

  if (!rhythmPreset) return baseBeats;
  const rhythmCfg = getNarrativeRhythmConfig(rhythmPreset);
  return Math.max(2, Math.min(8, Math.round(baseBeats * rhythmCfg.smartRemixBeatScale)));
}

const SMART_REMIX_HIGH_IMPACT_TRANSITIONS: TransitionType[] = [
  'shake-impact',
  'motion-blur-whip',
  'fast-stretch',
  'flash',
  'rgb-split',
  'glitch-dissolve',
  'zoom-punch',
];

/**
 * Smart Remix (智能混剪):
 * Identifies action climax points across source video/media assets and forcibly locks every
 * climax moment and cut boundary onto exact integer BPM beats of the background music,
 * pairing beat-locked impact transitions, VFX, and synchronized SFX for maximum visual punch.
 */
export function buildSmartRemixTimeline(params: {
  platform: PlatformId;
  assets: MediaAsset[];
  bpm: number;
  existingSubtitles?: SubtitleSegment[];
  contentLang?: ContentLanguage;
  emotionTag?: string;
  rhythmPreset?: NarrativeRhythmPreset;
  motionSamplesByAssetId?: Record<string, MotionFrameSample[]>;
  maxClips?: number;
}): SmartRemixResult {
  const safeAssets = params.assets.length > 0 ? params.assets : BUILTIN_MEDIA_ASSETS;
  const bpm = clampNumber(Math.round(params.bpm || 124), 70, 180);
  const beatIntervalSec = 60 / bpm;
  const contentLang = params.contentLang ?? 'zh-CN';
  const existingSubtitles = params.existingSubtitles ?? [];
  const rhythmCfg = params.rhythmPreset
    ? getNarrativeRhythmConfig(params.rhythmPreset)
    : undefined;
  const effectiveEmotionTag = params.emotionTag?.trim() || rhythmCfg?.emotionHint;

  const assetById = new Map<string, MediaAsset>(safeAssets.map((a) => [a.id, a]));
  const dominantArchetype = resolveEmotionArchetype({
    emotionTag: effectiveEmotionTag,
    fallbackText: safeAssets
      .map((a) => `${a.name} ${a.aiTags?.sceneSummary ?? ''}`)
      .join(' '),
    style: 'beat-sync',
    bpm,
  });
  const cadenceSpec = EMOTION_CADENCE_SPECS[dominantArchetype];
  const dominantProfile = EMOTION_PACING_PROFILES[dominantArchetype];

  const [minCuts, maxCuts] = rhythmCfg
    ? rhythmCfg.beatSyncCutCountRange
    : cadenceSpec.beatSyncCutCountRange;
  const desiredClipCount = Math.round(
    clampNumber(
      params.maxClips ?? Math.max(minCuts, Math.min(maxCuts, safeAssets.length * 2 + 2)),
      3,
      12
    )
  );

  // 1. Detect action climax points across all provided assets
  const perAssetClimaxQueues = safeAssets.map((asset) =>
    detectVideoActionClimaxPoints(asset, params.motionSamplesByAssetId?.[asset.id], {
      maxPeaks: Math.max(2, Math.ceil(desiredClipCount / Math.max(1, safeAssets.length)) + 1),
    })
  );
  const allClimaxPoints = perAssetClimaxQueues.flat();

  // 2. Interleave climaxes across different source videos so consecutive cuts alternate scenes dynamically
  const interleavedClimaxes: ActionClimaxPoint[] = [];
  const maxQueueLen = Math.max(1, ...perAssetClimaxQueues.map((q) => q.length));
  for (let round = 0; round < maxQueueLen && interleavedClimaxes.length < desiredClipCount; round++) {
    for (const queue of perAssetClimaxQueues) {
      if (queue[round] && interleavedClimaxes.length < desiredClipCount) {
        interleavedClimaxes.push(queue[round]);
      }
    }
  }

  // Ensure the strongest detected climax anchors the narrative climax slot (~65% through the edit)
  if (interleavedClimaxes.length >= 3) {
    let bestIdx = 0;
    for (let i = 1; i < interleavedClimaxes.length; i++) {
      if (interleavedClimaxes[i].climaxScore > interleavedClimaxes[bestIdx].climaxScore) {
        bestIdx = i;
      }
    }
    const targetClimaxSlot = Math.max(1, Math.min(interleavedClimaxes.length - 2, Math.round((interleavedClimaxes.length - 1) * 0.67)));
    if (bestIdx !== targetClimaxSlot) {
      const [strongest] = interleavedClimaxes.splice(bestIdx, 1);
      interleavedClimaxes.splice(targetClimaxSlot, 0, strongest);
    }
  }

  const seedInputs: NarrativePacingClipInput[] = interleavedClimaxes.map((cp) => ({
    label: cp.assetName.replace(/\.[^.]+$/, ''),
    duration: Number((beatIntervalSec * 3).toFixed(2)),
    speed: 1,
    emotion: effectiveEmotionTag,
  }));

  const pacing = evaluateNarrativePacing({
    clips: seedInputs,
    emotionTag: effectiveEmotionTag,
    style: 'beat-sync',
    bpm,
    platform: params.platform,
  });

  const motions: MotionType[] = ['ken-burns-in', 'pan-left', 'ken-burns-out', 'pan-right'];
  const filters: ColorFilter[] =
    params.platform === 'douyin' || params.platform === 'xiaohongshu'
      ? ['vibrant', 'cinematic', 'warm-film', 'vibrant']
      : ['cinematic', 'vibrant', 'cool-clean', 'natural'];

  const clips: TimelineClip[] = [];
  const beatAlignments: BeatAlignedClimaxMarker[] = [];
  const sfxEvents: SfxEvent[] = [];
  const stamp = Date.now();
  let cursorBeats = 0;
  let prevTransition: TransitionType | undefined;

  for (let i = 0; i < interleavedClimaxes.length; i++) {
    const climax = interleavedClimaxes[i];
    const asset = assetById.get(climax.assetId) ?? safeAssets[i % safeAssets.length];
    const assessment = pacing.clips[i];
    const desiredBeats = chooseBeatsPerClipForSmartRemix(
      assessment.emotionArchetype,
      assessment.stage,
      climax.climaxScore,
      params.rhythmPreset
    );

    const clipStartSec = cursorBeats * beatIntervalSec;
    const speed = 1;
    let actualBeats = desiredBeats;
    let peakBeatOffset = 0;
    let trimStart = 0;

    if (asset.type === 'video' && asset.duration > 0.3) {
      const preferredLeadBeats = Math.max(
        1,
        Math.round(climax.leadInSec / beatIntervalSec)
      );
      const maxPrecedingBeats = Math.floor(climax.peakTimeSec / (beatIntervalSec * speed));
      peakBeatOffset = Math.min(
        preferredLeadBeats,
        Math.max(0, desiredBeats - 1),
        Math.max(0, maxPrecedingBeats)
      );

      // Force trimStart so (peakTimeSec - trimStart) === peakBeatOffset * beatIntervalSec
      trimStart = Number(
        Math.max(0, climax.peakTimeSec - peakBeatOffset * beatIntervalSec * speed).toFixed(3)
      );

      const availableAfterTrim = Math.max(beatIntervalSec, asset.duration - trimStart);
      const maxFitBeats = Math.max(1, Math.floor(availableAfterTrim / (beatIntervalSec * speed)));

      if (maxFitBeats < peakBeatOffset + 1) {
        // Re-solve with a shorter pre-climax lead so the climax still lands on an exact integer beat
        peakBeatOffset = Math.max(0, Math.min(maxFitBeats - 1, maxPrecedingBeats));
        trimStart = Number(
          Math.max(0, climax.peakTimeSec - peakBeatOffset * beatIntervalSec * speed).toFixed(3)
        );
        const refreshedRemain = Math.max(beatIntervalSec, asset.duration - trimStart);
        actualBeats = Math.max(
          1,
          Math.min(desiredBeats, Math.floor(refreshedRemain / (beatIntervalSec * speed)))
        );
      } else {
        actualBeats = Math.max(peakBeatOffset + 1, Math.min(desiredBeats, maxFitBeats));
      }
    }

    const clipEndSec = (cursorBeats + actualBeats) * beatIntervalSec;
    const clipDuration = Number(Math.max(0.4, clipEndSec - clipStartSec).toFixed(3));

    const actualTimelinePeakSec =
      asset.type === 'video'
        ? clipStartSec + (climax.peakTimeSec - trimStart) / speed
        : clipStartSec;
    const beatIndex = cursorBeats + (asset.type === 'video' ? peakBeatOffset : 0);
    const exactTargetBeatSec = beatIndex * beatIntervalSec;
    const beatErrorMs = Math.round(Math.abs(actualTimelinePeakSec - exactTargetBeatSec) * 1000);

    // Choose high-impact viral transition for high climax scores while honoring gentle emotions
    const isGentleEmotion =
      assessment.emotionArchetype === 'melancholy-cool' ||
      assessment.emotionArchetype === 'warm-healing';
    let transition: TransitionType = 'cut';
    if (i > 0) {
      if (!isGentleEmotion && (climax.climaxScore >= 75 || assessment.stage === 'climax')) {
        transition = pickNonRepeatingTransition(
          SMART_REMIX_HIGH_IMPACT_TRANSITIONS,
          i,
          prevTransition
        );
      } else {
        transition = pickNonRepeatingTransition(
          dominantProfile.stageTransitions[assessment.stage],
          i,
          prevTransition
        );
      }
    }
    prevTransition = transition;

    const climaxBoost = climax.climaxScore >= 80 ? 0.12 : climax.climaxScore >= 68 ? 0.06 : 0;
    const visualEffect: VisualEffectType | undefined =
      !isGentleEmotion && climax.climaxScore >= 78
        ? assessment.stage === 'climax'
          ? 'kinetic-shake'
          : 'beat-pulse'
        : assessment.recommendedVisualEffect !== 'none'
          ? assessment.recommendedVisualEffect
          : undefined;
    const visualEffectIntensity = visualEffect
      ? Number(clampNumber(assessment.recommendedVfxIntensity + climaxBoost, 0.3, 0.96).toFixed(2))
      : undefined;

    const enableMotionBlur =
      i > 0 && !isGentleEmotion && KINETIC_BLUR_COMPATIBLE_TRANSITIONS.has(transition);
    const blurIntensity = enableMotionBlur
      ? climax.climaxScore >= 80
        ? 14
        : 10
      : undefined;

    const clipId = `${params.platform}-smart-remix-${stamp}-${i}`;
    const baseName = asset.name.replace(/\.[^.]+$/, '');
    const sfxTriggered: SfxType =
      isGentleEmotion
        ? 'shimmer'
        : climax.climaxScore >= 82 || assessment.stage === 'climax'
          ? 'bass-drop'
          : i === 0
            ? 'swoosh-impact'
            : 'whoosh';

    clips.push({
      id: clipId,
      assetId: asset.id,
      label:
        contentLang === 'en'
          ? `Climax Beat ${beatIndex} · ${baseName}`
          : `高潮卡点 B${beatIndex} · ${baseName}`,
      trimStart,
      duration: clipDuration,
      transition,
      motion: motions[i % motions.length],
      filter: filters[i % filters.length],
      speed,
      hookTag:
        i === 0
          ? contentLang === 'en'
            ? 'Climax Beat Hook'
            : '动作高潮强卡点'
          : assessment.stage === 'climax'
            ? contentLang === 'en'
              ? 'Peak Drop'
              : '爆点落拍'
            : undefined,
      transitionMotionBlur: enableMotionBlur ? true : undefined,
      transitionBlurIntensity: blurIntensity,
      visualEffect,
      visualEffectIntensity,
    });

    beatAlignments.push({
      clipId,
      clipIndex: i,
      assetId: asset.id,
      sourcePeakTimeSec: climax.peakTimeSec,
      timelineBeatTimeSec: Number(exactTargetBeatSec.toFixed(3)),
      beatIndex,
      beatErrorMs,
      climaxScore: climax.climaxScore,
      sfxTriggered,
    });

    sfxEvents.push({
      id: `${params.platform}-remix-sfx-${stamp}-${i}`,
      type: sfxTriggered,
      name:
        sfxTriggered === 'bass-drop'
          ? '高潮重低音落拍'
          : sfxTriggered === 'swoosh-impact'
            ? '开场强冲击'
            : sfxTriggered === 'shimmer'
              ? '氛围高光泛音'
              : '卡点切换风声',
      time: Number(exactTargetBeatSec.toFixed(3)),
      duration: sfxTriggered === 'bass-drop' ? 0.55 : 0.35,
      volume: sfxTriggered === 'bass-drop' ? 0.85 : 0.68,
      category: assessment.stage === 'climax' || i === 0 ? 'hook' : 'transition',
      reason: `动作高潮点 ${climax.peakTimeSec.toFixed(2)}s 强制对齐第 ${beatIndex} 拍 (${bpm} BPM)`,
      linkedClipId: clipId,
    });

    cursorBeats += actualBeats;
  }

  const totalDuration = Number(
    clips.reduce((acc, item) => acc + item.duration, 0).toFixed(3)
  );

  // Re-align subtitles cleanly with natural breathing pauses across the beat-locked timeline
  const subCount = Math.max(1, existingSubtitles.length);
  const subSlice = Number((totalDuration / subCount).toFixed(2));
  const remixSubGap = Math.min(
    computeNaturalSpeechGapSec({
      prevText: existingSubtitles[0]?.text,
      emotionTag: params.emotionTag,
      breathPacing: 'natural',
    }),
    Math.max(0.2, subSlice * 0.24)
  );
  const subtitles = existingSubtitles.map((s, idx) => ({
    ...s,
    startTime: Number((idx * subSlice + 0.08).toFixed(2)),
    duration: Number(Math.max(0.8, subSlice - remixSubGap).toFixed(2)),
  }));

  const frameAnalyzedCount = allClimaxPoints.filter((p) => p.source === 'frame-analysis').length;
  const summaryText =
    contentLang === 'en'
      ? `Smart Remix locked ${beatAlignments.length} action climaxes to ${bpm} BPM beats (${Math.round(beatIntervalSec * 1000)}ms grid).`
      : `智能混剪已识别 ${allClimaxPoints.length} 个动作高潮点${frameAnalyzedCount > 0 ? '（实测帧运动峰值）' : ''}，并将 ${beatAlignments.length} 处高潮强制对齐 ${bpm} BPM 节拍点。`;

  return {
    clips,
    subtitles,
    sfxEvents,
    climaxPoints: allClimaxPoints,
    beatAlignments,
    bpm,
    beatIntervalSec: Number(beatIntervalSec.toFixed(4)),
    totalDuration,
    summaryText,
  };
}

/**
 * Browser-ready async Smart Remix runner:
 * Samples real video frames via extractVideoKeyframes to detect motion-peak action climaxes,
 * then builds a forced BPM beat-aligned remix timeline.
 */
export async function runSmartRemixForAssets(params: {
  platform: PlatformId;
  assets: MediaAsset[];
  bpm: number;
  existingSubtitles?: SubtitleSegment[];
  contentLang?: ContentLanguage;
  emotionTag?: string;
  rhythmPreset?: NarrativeRhythmPreset;
  samplesPerVideo?: number;
  maxClips?: number;
}): Promise<SmartRemixResult> {
  const safeAssets = params.assets.length > 0 ? params.assets : BUILTIN_MEDIA_ASSETS;
  const samplesPerVideo = Math.max(4, Math.min(16, Math.round(params.samplesPerVideo ?? 12)));
  const motionSamplesByAssetId: Record<string, MotionFrameSample[]> = {};
  const hydratedAssets: MediaAsset[] = [];

  for (const asset of safeAssets) {
    if (asset.type === 'video' && typeof document !== 'undefined') {
      try {
        const extracted = await extractVideoKeyframes(asset.url, asset.duration, samplesPerVideo);
        const effectiveAsset: MediaAsset =
          extracted.durationSec > 0 && Math.abs(extracted.durationSec - asset.duration) > 0.25
            ? { ...asset, duration: extracted.durationSec }
            : asset;
        hydratedAssets.push(effectiveAsset);
        const motionSamples: MotionFrameSample[] = extracted.keyframes
          .filter((kf) => Boolean(kf.metrics))
          .map((kf) => ({
            timeSec: kf.timeSec,
            motion: kf.metrics!.motion,
            sharpness: kf.metrics!.sharpness,
            brightness: kf.metrics!.brightness,
          }));
        if (motionSamples.length >= 2) {
          motionSamplesByAssetId[effectiveAsset.id] = motionSamples;
        }
      } catch {
        hydratedAssets.push(asset);
      }
    } else {
      hydratedAssets.push(asset);
    }
  }

  return buildSmartRemixTimeline({
    platform: params.platform,
    assets: hydratedAssets,
    bpm: params.bpm,
    existingSubtitles: params.existingSubtitles,
    contentLang: params.contentLang,
    emotionTag: params.emotionTag,
    rhythmPreset: params.rhythmPreset,
    motionSamplesByAssetId,
    maxClips: params.maxClips,
  });
}

export function getTotalDuration(clips: TimelineClip[]): number {
  return clips.reduce((sum, clip) => sum + clip.duration, 0);
}

export function formatTimecode(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const tenths = Math.floor((clamped % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function toSrtTimestamp(seconds: number): string {
  const msTotal = Math.max(0, Math.round(seconds * 1000));
  const hours = Math.floor(msTotal / 3600000);
  const mins = Math.floor((msTotal % 3600000) / 60000);
  const secs = Math.floor((msTotal % 60000) / 1000);
  const ms = msTotal % 1000;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function exportSrtSubtitles(subtitles: SubtitleSegment[]): string {
  const sorted = [...subtitles].sort((a, b) => a.startTime - b.startTime);
  return sorted
    .map((s, idx) => {
      const start = toSrtTimestamp(s.startTime);
      const end = toSrtTimestamp(s.startTime + s.duration);
      const secondary = s.secondaryText?.trim();
      const body = secondary ? `${s.text}\n${secondary}` : s.text;
      return `${idx + 1}\n${start} --> ${end}\n${body}\n`;
    })
    .join('\n');
}

const EMOTION_BREATH_MULTIPLIER: Record<EmotionArchetype, number> = {
  'energetic-hype': 0.8,
  'suspense-tense': 1.08,
  'playful-bright': 0.9,
  'calm-minimal': 1.05,
  'luxury-cinematic': 1.15,
  'warm-healing': 1.24,
  'melancholy-cool': 1.34,
};

const BREATH_PACING_MULTIPLIER: Record<VoiceBreathPacing, number> = {
  tight: 0.7,
  natural: 1.0,
  relaxed: 1.38,
};

/**
 * Computes a natural human breathing pause between two consecutive spoken lines
 * based on punctuation, whether the next line crosses a video cut boundary,
 * emotion tone, and user breath pacing preference.
 */
export function computeNaturalSpeechGapSec(params: {
  prevText?: string;
  crossesClipBoundary?: boolean;
  emotionTag?: string;
  breathPacing?: VoiceBreathPacing;
  bpm?: number;
}): number {
  const trimmed = (params.prevText ?? '').trim();
  const cleanLen = trimmed.replace(/[\s，。！？、；：,.!?;:'"“”‘’()（）【】[\]—…-]/g, '').length;
  let baseGap = cleanLen > 0 && cleanLen <= 8 ? 0.14 : 0.22;

  if (/(?:…|\.{3}|——|—)\s*$/.test(trimmed)) {
    // Emotional leave-space / dramatic turn: keep a deliberate longer pause
    baseGap = 0.52;
  } else if (/[？?]\s*$/.test(trimmed)) {
    // Question hook: let the audience reflect briefly
    baseGap = 0.36;
  } else if (/[！!]\s*$/.test(trimmed)) {
    // Short punchy exclamation stays snappier than a longer dramatic exclamation
    baseGap = cleanLen > 0 && cleanLen <= 6 ? 0.24 : 0.32;
  } else if (/[。.]\s*$/.test(trimmed)) {
    // Standard sentence end: clean natural breath
    baseGap = 0.25;
  } else if (/[；;：:]\s*$/.test(trimmed)) {
    baseGap = 0.19;
  } else if (/[，,、]\s*$/.test(trimmed)) {
    // Continuation clause: tight crisp breath so short phrases connect fluidly
    baseGap = 0.12;
  }

  const cutBreathBonus = params.crossesClipBoundary ? 0.06 : 0;
  const archetype = resolveEmotionArchetype({
    emotionTag: params.emotionTag,
    bpm: params.bpm,
  });
  const emotionMult = params.emotionTag?.trim()
    ? EMOTION_BREATH_MULTIPLIER[archetype]
    : 1.0;
  const pacingMult = BREATH_PACING_MULTIPLIER[params.breathPacing ?? 'natural'];

  return Number(clampNumber((baseGap + cutBreathBonus) * emotionMult * pacingMult, 0.08, 0.85).toFixed(2));
}

/**
 * Gently aligns a voiceover sentence onset to the nearest upcoming BGM half-beat/beat
 * without EVER shortening the natural breath pause (forward-only, capped at maxForwardShiftSec).
 */
export function snapSpeechOnsetToGentleBeat(
  candidateStartSec: number,
  bpm: number,
  maxForwardShiftSec = 0.16
): number {
  const safeStart = Math.max(0, candidateStartSec);
  const safeBpm = clampNumber(Math.round(bpm || 115), 70, 180);
  const halfBeatSec = 60 / safeBpm / 2;
  const snapped = Math.ceil((safeStart - 0.001) / halfBeatSec) * halfBeatSec;
  const forwardDelta = snapped - safeStart;
  if (forwardDelta >= 0 && forwardDelta <= maxForwardShiftSec) {
    return Number(snapped.toFixed(2));
  }
  return Number(safeStart.toFixed(2));
}

/**
 * Checks each voiceover cue against its corresponding video clip duration:
 * - Inserts natural punctuation-, cut-, and emotion-aware breathing pauses between sentences
 * - Gently snaps sentence onsets to the nearest upcoming BGM half-beat so speech flows with music
 * - Dynamically expands clips when speech + breath buffer exceeds clip length, shifting subsequent events
 * - Keeps subtitles locked 1:1 with the exact spoken startTime & duration
 * - When the project carries a user length, clip durations stay put so that length survives
 */
function readLockedFilmDuration(value: number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined;
  return Number(value.toFixed(2));
}

function biasVoiceDurationsToSkeleton(
  clips: TimelineClip[],
  spokenFloors: number[],
  skeleton: FilmSkeleton
): TimelineClip[] {
  const weights = clips.map((_, index) => skeletonShapeWeight(skeleton, index, clips.length));
  const mean = weights.reduce((sum, weight) => sum + weight, 0) / clips.length;
  return clips.map((clip, index) => {
    const spoken = spokenFloors[index] ?? 0;
    const factor = weights[index] / mean;
    return {
      ...clip,
      duration: Number(Math.max(spoken, clip.duration * factor).toFixed(2)),
    };
  });
}

export function alignProjectTimelineToVoiceover(
  project: PlatformProjectState,
  rawCues: VoiceoverCue[],
  options?: {
    breathPacing?: VoiceBreathPacing;
    beatSnap?: boolean;
    emotionTag?: string;
    recomputeSpacing?: boolean;
    beatGrid?: BeatStrengthGrid;
    audioSamples?: ArrayLike<number>;
    audioSampleRate?: number;
    /** Keep the clip total on this length. Words, speech rate, and core emotion stay as they are. */
    lockTotalDurationSec?: number;
  }
): PlatformProjectState {
  if (!rawCues || rawCues.length === 0) {
    return { ...project, voiceoverCues: [] };
  }

  const sortedCues = [...rawCues].sort((a, b) => a.startTime - b.startTime);
  const breathPacing: VoiceBreathPacing =
    options?.breathPacing ?? project.audio.voiceBreathPacing ?? 'natural';
  const beatSnap = options?.beatSnap ?? project.audio.voiceBeatSnap !== false;
  const bpm = clampNumber(Math.round(project.audio.bpm || 115), 70, 180);
  const emotionTag = options?.emotionTag;
  const recomputeSpacing = Boolean(options?.recomputeSpacing);
  const durationLock = readLockedFilmDuration(
    options?.lockTotalDurationSec ?? project.lockedDurationSec
  );
  if (durationLock && project.clips.length > 0 && Math.abs(getTotalDuration(project.clips) - durationLock) > 0.05) {
    const fitted = fitDurationsToTarget(
      project.clips.map((clip) => clip.duration),
      durationLock
    );
    project = {
      ...project,
      clips: project.clips.map((clip, index) => ({
        ...clip,
        duration: fitted[index] ?? clip.duration,
      })),
    };
  }

  const estimatedSpanSec = Math.max(
    16,
    getTotalDuration(project.clips) + sortedCues.reduce((acc, c) => acc + (c.duration || 2), 0) + 10
  );
  const beatGrid =
    options?.beatGrid ??
    detectStrongWeakBeats({
      durationSec: estimatedSpanSec,
      bpm,
      bgmPreset: project.audio.bgmPreset,
      audioSamples: options?.audioSamples,
      audioSampleRate: options?.audioSampleRate,
    });

  // Fallback when project has no clips
  if (project.clips.length === 0) {
    let prevEnd = 0;
    let prevText = '';
    const alignedCues = sortedCues.map((cue, idx) => {
      const rate = cue.playbackRate && cue.playbackRate > 0 ? cue.playbackRate : 1.0;
      const baseAudioSec =
        typeof cue.audioDurationSec === 'number' && cue.audioDurationSec > 0
          ? cue.audioDurationSec
          : cue.duration * rate;
      const spokenDuration = Number(Math.max(0.6, baseAudioSec / rate).toFixed(2));

      let startTime: number;
      if (idx === 0) {
        startTime = Number(Math.max(0.08, recomputeSpacing ? 0.1 : cue.startTime).toFixed(2));
      } else {
        const naturalGap = computeNaturalSpeechGapSec({
          prevText,
          crossesClipBoundary: false,
          emotionTag,
          breathPacing,
          bpm,
        });
        const minNaturalStart = prevEnd + naturalGap;
        const candidate = recomputeSpacing
          ? minNaturalStart
          : Math.min(Math.max(cue.startTime, minNaturalStart), minNaturalStart + 0.14);
        startTime = beatSnap
          ? snapSpeechOnsetToStrongBeat(candidate, beatGrid, {
              maxStrongShiftSec: 0.12,
              maxMediumShiftSec: 0.08,
              maxWeakHalfBeatShiftSec: 0.04,
            })
          : Number(candidate.toFixed(2));
      }

      prevEnd = startTime + spokenDuration;
      prevText = cue.text;
      return {
        ...cue,
        startTime,
        duration: spokenDuration,
        audioDurationSec: Number(baseAudioSec.toFixed(2)),
      };
    });
    return { ...project, voiceoverCues: alignedCues };
  }

  // 1. Compute original clip [start, end) ranges
  const origClipBounds: Array<{ start: number; end: number }> = [];
  let origCursor = 0;
  for (const clip of project.clips) {
    origClipBounds.push({ start: origCursor, end: origCursor + clip.duration });
    origCursor += clip.duration;
  }

  // 2. Map each cue to its corresponding video clip index
  const cuesByClipIdx: Array<Array<{ cue: VoiceoverCue; spokenDur: number; baseAudioSec: number }>> =
    project.clips.map(() => []);

  sortedCues.forEach((cue, idx) => {
    const rate = cue.playbackRate && cue.playbackRate > 0 ? cue.playbackRate : 1.0;
    const baseAudioSec =
      typeof cue.audioDurationSec === 'number' && cue.audioDurationSec > 0
        ? cue.audioDurationSec
        : cue.duration * rate;
    const spokenDur = Number(Math.max(0.6, baseAudioSec / rate).toFixed(2));

    let clipIdx = origClipBounds.findIndex(
      (b) => cue.startTime + 0.05 >= b.start && cue.startTime + 0.05 < b.end
    );
    if (clipIdx === -1) {
      if (project.clips.length === sortedCues.length) {
        clipIdx = idx;
      } else {
        clipIdx = cue.startTime >= origCursor ? project.clips.length - 1 : 0;
      }
    }
    cuesByClipIdx[clipIdx].push({ cue, spokenDur, baseAudioSec });
  });

  // 3. Walk clips sequentially: insert natural breath pauses + strong-beat onset snap, expand clips as needed
  let shiftOffset = 0;
  let newClipStart = 0;
  let prevCueEnd = 0;
  let prevCueText = '';
  let prevCueClipIdx = -1;
  const alignedClips: TimelineClip[] = [];
  const alignedCues: VoiceoverCue[] = [];
  const newClipBounds: Array<{ start: number; end: number }> = [];
  const spokenFloors: number[] = [];
  const cueIndexesByClip: number[][] = project.clips.map(() => []);

  for (let i = 0; i < project.clips.length; i++) {
    const clip = project.clips[i];
    const origStart = origClipBounds[i].start;
    const origEnd = origClipBounds[i].end;
    const assigned = cuesByClipIdx[i];

    let maxRequiredEnd = newClipStart;
    let clipCueEnd = prevCueEnd;

    for (const item of assigned) {
      const shiftedOrigStart = item.cue.startTime + shiftOffset;
      const crossesClipBoundary = prevCueClipIdx >= 0 && prevCueClipIdx !== i;

      let startTime: number;
      if (clipCueEnd <= 0) {
        startTime = Number(
          Math.max(newClipStart + 0.08, recomputeSpacing ? newClipStart + 0.08 : shiftedOrigStart).toFixed(2)
        );
      } else {
        const naturalGap = computeNaturalSpeechGapSec({
          prevText: prevCueText,
          crossesClipBoundary,
          emotionTag,
          breathPacing,
          bpm,
        });
        const minBreathStart = clipCueEnd + naturalGap;
        const boundedOrigStart = Math.min(shiftedOrigStart, minBreathStart + 0.12);
        const candidateStart = recomputeSpacing
          ? Math.max(newClipStart + 0.06, minBreathStart)
          : Math.max(newClipStart + 0.06, minBreathStart, boundedOrigStart);
        startTime = beatSnap
          ? snapSpeechOnsetToStrongBeat(candidateStart, beatGrid, {
              maxStrongShiftSec: 0.12,
              maxMediumShiftSec: 0.08,
              maxWeakHalfBeatShiftSec: 0.04,
            })
          : Number(candidateStart.toFixed(2));
      }

      const cueEnd = startTime + item.spokenDur;
      clipCueEnd = cueEnd;
      prevCueEnd = cueEnd;
      prevCueText = item.cue.text;
      prevCueClipIdx = i;

      const tailBuffer =
        i === project.clips.length - 1
          ? 0.28
          : breathPacing === 'relaxed'
            ? 0.22
            : breathPacing === 'tight'
              ? 0.08
              : 0.14;
      if (cueEnd + tailBuffer > maxRequiredEnd) {
        maxRequiredEnd = cueEnd + tailBuffer;
      }

      alignedCues.push({
        ...item.cue,
        startTime,
        duration: item.spokenDur,
        audioDurationSec: Number(item.baseAudioSec.toFixed(2)),
      });
      cueIndexesByClip[i].push(alignedCues.length - 1);
    }

    // Trim excessive trailing dead silence on voiced non-final clips so the next sentence
    // doesn't wait 1.5s+ in awkward silence when speech finishes well before the clip ends.
    const lastCueEndInClip = assigned.length > 0 ? clipCueEnd : 0;
    const trailingDeadAir =
      assigned.length > 0 && i < project.clips.length - 1
        ? newClipStart + clip.duration - lastCueEndInClip
        : 0;
    const shouldTrimDeadAir =
      recomputeSpacing || (assigned.length > 0 && trailingDeadAir > 0.72);
    const trimmedTargetDuration =
      assigned.length > 0
        ? Math.max(1.2, lastCueEndInClip + (breathPacing === 'relaxed' ? 0.3 : 0.16) - newClipStart)
        : clip.duration;

    const speechSpan =
      assigned.length > 0 ? Math.max(0, maxRequiredEnd - newClipStart) : clip.duration;
    spokenFloors.push(Number(speechSpan.toFixed(2)));
    const voiceDuration = Number(
      (shouldTrimDeadAir
        ? Math.max(speechSpan, Math.min(clip.duration, trimmedTargetDuration))
        : Math.max(clip.duration, speechSpan)
      ).toFixed(2)
    );
    const updatedDuration = durationLock ? clip.duration : voiceDuration;
    const delta = updatedDuration - clip.duration;
    shiftOffset += delta;

    const clipEnd = Number((newClipStart + updatedDuration).toFixed(2));
    newClipBounds.push({ start: newClipStart, end: clipEnd });
    alignedClips.push({
      ...clip,
      duration: updatedDuration,
    });

    // Advance next clip's start time smoothly after the expanded clip
    newClipStart = clipEnd;
    void origStart;
    void origEnd;
  }

  if (project.editingSkeleton && !durationLock && alignedClips.length > 1) {
    const previousDurations = alignedClips.map((clip) => clip.duration);
    const biased = biasVoiceDurationsToSkeleton(alignedClips, spokenFloors, project.editingSkeleton);
    let carried = 0;
    for (let i = 0; i < biased.length; i++) {
      for (const cueIndex of cueIndexesByClip[i]) {
        const cue = alignedCues[cueIndex];
        alignedCues[cueIndex] = {
          ...cue,
          startTime: Number((cue.startTime + carried).toFixed(2)),
        };
      }
      carried = Number((carried + biased[i].duration - previousDurations[i]).toFixed(2));
      alignedClips[i] = biased[i];
    }
    let cursor = 0;
    for (let i = 0; i < alignedClips.length; i++) {
      const start = cursor;
      cursor = Number((cursor + alignedClips[i].duration).toFixed(2));
      newClipBounds[i] = { start, end: cursor };
    }
  }

  // 4. Sync subtitles to match the exact startTime & duration of their voiceover cues
  const cueBySubId = new Map<string, VoiceoverCue>();
  alignedCues.forEach((c) => {
    if (c.subtitleId) cueBySubId.set(c.subtitleId, c);
  });

  const sortedSubs = [...project.subtitles].sort((a, b) => a.startTime - b.startTime);
  const alignedSubtitles: SubtitleSegment[] = sortedSubs.map((sub, idx) => {
    const matched =
      cueBySubId.get(sub.id) ??
      (sortedSubs.length === alignedCues.length ? alignedCues[idx] : undefined);
    if (matched) {
      return {
        ...sub,
        startTime: matched.startTime,
        duration: matched.duration,
      };
    }
    // Shift unvoiced subtitles proportionally to their clip's new start
    const origIdx = origClipBounds.findIndex(
      (b) => sub.startTime + 0.05 >= b.start && sub.startTime + 0.05 < b.end
    );
    if (origIdx >= 0) {
      const localOffset = sub.startTime - origClipBounds[origIdx].start;
      return {
        ...sub,
        startTime: Number((newClipBounds[origIdx].start + localOffset).toFixed(2)),
      };
    }
    return sub;
  });

  // 5. Shift SFX events so cut/transition SFX stay aligned to the shifted clip boundaries
  const newTotal = getTotalDuration(alignedClips);
  const shiftedSfx = (project.sfxEvents ?? []).map((ev) => {
    const origIdx = origClipBounds.findIndex(
      (b) => ev.time >= b.start - 0.05 && ev.time <= b.end + 0.05
    );
    if (origIdx >= 0) {
      const origB = origClipBounds[origIdx];
      const newB = newClipBounds[origIdx];
      // If SFX was near a clip end/cut, anchor it to the new clip end
      if (origB.end - ev.time < 0.25) {
        const distFromEnd = Math.max(0, origB.end - ev.time);
        return {
          ...ev,
          time: Number(Math.max(0, Math.min(newTotal - 0.05, newB.end - distFromEnd)).toFixed(2)),
        };
      }
      const localOffset = Math.max(0, ev.time - origB.start);
      return {
        ...ev,
        time: Number(Math.min(newTotal - 0.05, newB.start + localOffset).toFixed(2)),
      };
    }
    return ev;
  });
  const alignedSfx = placeSuggestedSfxEvents(shiftedSfx, {
    totalDuration: newTotal,
    clips: boundsForClips(alignedClips),
    subtitles: alignedSubtitles,
  });

  const alignedOverlays = (project.overlays ?? []).map((overlay) => {
    const origIdx = origClipBounds.findIndex(
      (bound) => overlay.startTime + 0.05 >= bound.start && overlay.startTime + 0.05 < bound.end
    );
    if (origIdx < 0) return overlay;
    const localOffset = Math.max(0, overlay.startTime - origClipBounds[origIdx].start);
    const nextBound = newClipBounds[origIdx];
    const nextSpan = Math.max(0.7, nextBound.end - nextBound.start);
    const startTime = Number(Math.min(nextBound.end - 0.4, nextBound.start + localOffset).toFixed(2));
    const duration = Number(Math.min(overlay.duration, Math.max(0.7, nextSpan - localOffset)).toFixed(2));
    return { ...overlay, startTime, duration };
  });

  return {
    ...project,
    clips: alignedClips,
    subtitles: alignedSubtitles,
    overlays: alignedOverlays,
    voiceoverCues: alignedCues,
    sfxEvents: alignedSfx,
  };
}

/**
 * Order the full media library for script-to-video visual matching:
 * prioritize user-uploaded assets first so visual snapshot slots cover uploads first,
 * followed by built-in library assets.
 */
const COFFEE_OR_DESK_MATCH_RE =
  /咖啡|手冲|拿铁|美式|浓缩|拉花|磨豆|咖啡馆|咖啡店|下午茶|提神|办公桌|书桌|工位|桌面|coffee|espresso|latte|cafe|desk/i;

export function orderLibraryAssetsForScriptMatching(
  assets: MediaAsset[],
  maxItems = 30,
  options?: {
    selectedAssetIds?: string[];
    scriptText?: string;
  }
): MediaAsset[] {
  const source = assets.length > 0 ? assets : BUILTIN_MEDIA_ASSETS;
  const pool = source.filter((asset) => asset.type !== 'video');
  const selectedIds = Array.isArray(options?.selectedAssetIds) ? options.selectedAssetIds : [];
  const selectedSet = new Set(selectedIds);
  const hasScriptContext = typeof options?.scriptText === 'string' && options.scriptText.trim().length > 0;
  const scriptMentionsCoffee = hasScriptContext && COFFEE_OR_DESK_MATCH_RE.test(options!.scriptText!);

  // 1. Honor explicitly selected assets first (preserving selection order)
  const selectedAssets: MediaAsset[] = [];
  for (const id of selectedIds) {
    const found = pool.find((a) => a.id === id);
    if (found) selectedAssets.push(found);
  }

  // 2. Remaining user-uploaded assets next
  const remainingUploads = pool.filter((a) => a.source === 'upload' && !selectedSet.has(a.id));

  // 3. When scriptText is provided and the user has uploaded/selected media,
  //    exclude unselected builtin coffee/desk demos unless the script is about coffee/desk.
  const hasUserMedia = selectedAssets.length > 0 || remainingUploads.length > 0;
  const shouldIncludeUnselectedBuiltins = !hasScriptContext || !hasUserMedia || scriptMentionsCoffee;
  const remainingBuiltins = shouldIncludeUnselectedBuiltins
    ? pool.filter((a) => a.source !== 'upload' && !selectedSet.has(a.id))
    : [];

  return [...selectedAssets, ...remainingUploads, ...remainingBuiltins].slice(
    0,
    Math.max(1, maxItems)
  );
}

/**
 * Estimate spoken narration duration in seconds for Chinese + English mixed text.
 */
export function estimateScriptDurationSeconds(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  const cjkChars = (cleaned.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const nonCjkWords = cleaned
    .replace(/[\u4e00-\u9fff]/g, ' ')
    .split(/\s+/)
    .filter((w) => /[a-zA-Z0-9]/.test(w)).length;
  const est = cjkChars / 4.2 + nonCjkWords / 2.5;
  return Math.max(2, Math.round(est));
}

/**
 * Analyze the creator's text for intent & emotion via server-side Gemini
 * and return the detected emotion label (e.g. 兴奋、悲伤、幽默、冷静、温暖治愈).
 */
export async function analyzeScriptEmotion(text: string): Promise<string> {
  const trimmed = text.trim();
  if (!trimmed) {
    throw new Error('请输入要分析情绪的文本内容。');
  }

  const res = await apiFetch('/api/analyze-script-emotion', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text: trimmed }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    emotion?: string;
    error?: string;
  };

  if (!res.ok || typeof data.emotion !== 'string' || !data.emotion.trim()) {
    throw new Error(data.error || 'AI 文本情绪分析失败，请稍后重试。');
  }

  return data.emotion.trim();
}



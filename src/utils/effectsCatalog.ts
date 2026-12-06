import type {
  TransitionType,
  UiLanguage,
  ViralPluginBundleId,
  ViralPluginsConfig,
  VisualEffectType,
} from '../types/studio';

export type TransitionCategory = 'viral' | 'basic' | 'rhythm' | 'film-light' | 'creative-mask';

export interface TransitionCatalogItem {
  id: TransitionType;
  label: string;
  shortLabel: string;
  category: Exclude<TransitionCategory, 'viral'>;
  featured?: boolean;
  viral?: boolean;
  viralBadge?: string;
  hint: string;
}

export interface ViralTransitionPack {
  id: string;
  label: string;
  desc: string;
  sequence: TransitionType[];
}

export const TRANSITION_CATEGORY_LABELS: Record<TransitionCategory, string> = {
  viral: '爆款精选',
  rhythm: '节奏卡点',
  'film-light': '光影故障',
  'creative-mask': '分屏遮罩',
  basic: '基础衔接',
};

export const TRANSITION_CATALOG: TransitionCatalogItem[] = [
  // 爆款核心 4 款（置顶展示）
  {
    id: 'motion-blur-whip',
    label: '运镜模糊',
    shortLabel: '运镜糊',
    category: 'rhythm',
    featured: true,
    viral: true,
    viralBadge: '爆款',
    hint: '高速甩镜运动模糊无缝丝滑衔接',
  },
  {
    id: 'fast-stretch',
    label: '快速拉伸',
    shortLabel: '快拉伸',
    category: 'rhythm',
    featured: true,
    viral: true,
    viralBadge: '爆款',
    hint: '弹性极速拉伸回弹，抖音踩点神技',
  },
  {
    id: 'glitch-dissolve',
    label: '故障叠化',
    shortLabel: '故障叠',
    category: 'film-light',
    featured: true,
    viral: true,
    viralBadge: '爆款',
    hint: 'RGB 信号错位叠化，吸睛防划走',
  },
  {
    id: 'split-wipe',
    label: '分屏擦除',
    shortLabel: '分屏擦',
    category: 'creative-mask',
    featured: true,
    viral: true,
    viralBadge: '爆款',
    hint: '双屏反向划开揭幕，变装对比必备',
  },

  // 基础衔接
  { id: 'cut', label: '硬切', shortLabel: '硬切', category: 'basic', featured: true, hint: '干脆利落直切' },
  { id: 'crossfade', label: '淡入淡出', shortLabel: '叠化', category: 'basic', featured: true, hint: '柔和自然叠化' },
  { id: 'blur-dissolve', label: '模糊渐变', shortLabel: '模糊', category: 'basic', hint: '景深失焦过渡' },
  { id: 'ink-fade', label: '黑场呼吸', shortLabel: '黑场', category: 'basic', hint: '电影级黑幕停顿' },

  // 节奏卡点
  { id: 'zoom-punch', label: '缩放冲击', shortLabel: '冲击', category: 'rhythm', viral: true, viralBadge: '热门', hint: '鼓点瞬间推进' },
  { id: 'whip-pan', label: '横甩转场', shortLabel: '横甩', category: 'rhythm', viral: true, hint: '高速运镜甩镜' },
  { id: 'shake-impact', label: '震动卡点', shortLabel: '震动', category: 'rhythm', viral: true, viralBadge: '热门', hint: '重低音强震切入' },
  { id: 'spin-switch', label: '旋转切换', shortLabel: '旋转', category: 'rhythm', hint: '动感旋拧转场' },
  { id: 'push-pull', label: '纵深推拉', shortLabel: '推拉', category: 'rhythm', hint: '上下滑屏推入' },
  { id: 'zoom-out-drop', label: '拉远坠落', shortLabel: '拉远', category: 'rhythm', hint: '弹跳拉远落位' },

  // 光影胶片
  { id: 'flash', label: '闪白节奏切', shortLabel: '闪白', category: 'film-light', viral: true, hint: '高燃瞬间闪光' },
  { id: 'light-leak', label: '漏光炫彩', shortLabel: '漏光', category: 'film-light', viral: true, viralBadge: '热门', hint: '暖金胶片光晕扫过' },
  { id: 'film-burn', label: '胶片灼烧', shortLabel: '灼烧', category: 'film-light', viral: true, hint: '复古过曝橘红熔切' },
  { id: 'rgb-split', label: 'RGB 色散', shortLabel: '色散', category: 'film-light', viral: true, hint: '潮流三色错位冲击' },
  { id: 'glitch-slice', label: '故障切片', shortLabel: '故障', category: 'film-light', hint: '赛博信号错切' },

  // 创意遮罩
  { id: 'diagonal-slice', label: '斜切扫屏', shortLabel: '斜切', category: 'creative-mask', viral: true, hint: '利落对角线揭幕' },
  { id: 'shutter-wipe', label: '百叶窗切', shortLabel: '百叶', category: 'creative-mask', hint: '时尚多条百叶翻开' },
  { id: 'page-flip', label: '翻页切换', shortLabel: '翻页', category: 'creative-mask', hint: '杂志感 3D 翻折' },
  { id: 'iris-wipe', label: '圆形光圈', shortLabel: '光圈', category: 'creative-mask', hint: '聚焦中心展开' },
  { id: 'curtain-split', label: '双开门帘', shortLabel: '开屏', category: 'creative-mask', hint: '仪式感居中拉开' },
];

export const ALL_TRANSITION_IDS: TransitionType[] = TRANSITION_CATALOG.map((item) => item.id);

export const VIRAL_TRANSITION_PRESETS: TransitionCatalogItem[] = TRANSITION_CATALOG.filter(
  (item) => item.viral
);

export const VIRAL_TRANSITION_PACKS: ViralTransitionPack[] = [
  {
    id: 'viral-kinetic',
    label: '爆款运镜卡点',
    desc: '运镜模糊 + 快速拉伸 + 震动卡点',
    sequence: ['motion-blur-whip', 'fast-stretch', 'shake-impact', 'zoom-punch', 'split-wipe'],
  },
  {
    id: 'viral-glitch-cyber',
    label: '潮流故障炫酷',
    desc: '故障叠化 + RGB色散 + 快速拉伸',
    sequence: ['glitch-dissolve', 'rgb-split', 'fast-stretch', 'flash', 'glitch-slice'],
  },
  {
    id: 'viral-split-reveal',
    label: '分屏变装种草',
    desc: '分屏擦除 + 斜切扫屏 + 运镜模糊',
    sequence: ['split-wipe', 'motion-blur-whip', 'diagonal-slice', 'light-leak', 'fast-stretch'],
  },
  {
    id: 'viral-film-glow',
    label: '氛围胶片漏光',
    desc: '漏光炫彩 + 运镜模糊 + 胶片灼烧',
    sequence: ['light-leak', 'motion-blur-whip', 'film-burn', 'blur-dissolve', 'crossfade'],
  },
];

export const FEATURED_TRANSITIONS: TransitionType[] = TRANSITION_CATALOG.filter((t) => t.featured).map(
  (t) => t.id
);

export const EXTENDED_TRANSITIONS: TransitionType[] = TRANSITION_CATALOG.filter((t) => !t.featured).map(
  (t) => t.id
);

export const TRANSITION_DISPLAY_NAMES: Record<TransitionType, string> = Object.fromEntries(
  TRANSITION_CATALOG.map((item) => [item.id, item.label])
) as Record<TransitionType, string>;

const TRANSITION_EN: Record<TransitionType, string> = {
  'motion-blur-whip': 'Motion blur',
  'fast-stretch': 'Fast stretch',
  'glitch-dissolve': 'Glitch dissolve',
  'split-wipe': 'Split wipe',
  cut: 'Hard cut',
  crossfade: 'Crossfade',
  'blur-dissolve': 'Blur dissolve',
  'ink-fade': 'Fade to black',
  'zoom-punch': 'Zoom punch',
  'whip-pan': 'Whip pan',
  'shake-impact': 'Shake hit',
  'spin-switch': 'Spin switch',
  'push-pull': 'Push pull',
  'zoom-out-drop': 'Zoom-out drop',
  flash: 'Flash cut',
  'light-leak': 'Light leak',
  'film-burn': 'Film burn',
  'rgb-split': 'RGB split',
  'glitch-slice': 'Glitch slice',
  'diagonal-slice': 'Diagonal wipe',
  'shutter-wipe': 'Shutter wipe',
  'page-flip': 'Page flip',
  'iris-wipe': 'Iris',
  'curtain-split': 'Curtain split',
};

const TRANSITION_EN_SHORT: Record<TransitionType, string> = {
  'motion-blur-whip': 'Blur',
  'fast-stretch': 'Stretch',
  'glitch-dissolve': 'Glitch',
  'split-wipe': 'Split',
  cut: 'Cut',
  crossfade: 'Fade',
  'blur-dissolve': 'Blur',
  'ink-fade': 'Black',
  'zoom-punch': 'Punch',
  'whip-pan': 'Whip',
  'shake-impact': 'Shake',
  'spin-switch': 'Spin',
  'push-pull': 'Push',
  'zoom-out-drop': 'Drop',
  flash: 'Flash',
  'light-leak': 'Leak',
  'film-burn': 'Burn',
  'rgb-split': 'RGB',
  'glitch-slice': 'Slice',
  'diagonal-slice': 'Diagonal',
  'shutter-wipe': 'Shutter',
  'page-flip': 'Flip',
  'iris-wipe': 'Iris',
  'curtain-split': 'Curtain',
};

const CATEGORY_EN: Record<TransitionCategory, string> = {
  viral: 'Featured',
  rhythm: 'Rhythm',
  'film-light': 'Light',
  'creative-mask': 'Masks',
  basic: 'Basic',
};

export function transitionName(id: TransitionType, lang: UiLanguage, short = false): string {
  if (lang === 'en') return short ? TRANSITION_EN_SHORT[id] : TRANSITION_EN[id];
  return short ? TRANSITION_SHORT_LABELS[id] : TRANSITION_DISPLAY_NAMES[id];
}

export function transitionCategoryName(category: TransitionCategory, lang: UiLanguage): string {
  return lang === 'en' ? CATEGORY_EN[category] : TRANSITION_CATEGORY_LABELS[category];
}

export const TRANSITION_SHORT_LABELS: Record<TransitionType, string> = Object.fromEntries(
  TRANSITION_CATALOG.map((item) => [item.id, item.shortLabel])
) as Record<TransitionType, string>;

export interface VisualEffectCatalogItem {
  id: VisualEffectType;
  label: string;
  hint: string;
  accentGradient: string;
}

export const VISUAL_EFFECT_CATALOG: VisualEffectCatalogItem[] = [
  {
    id: 'none',
    label: '无特效',
    hint: '原片纯净画面',
    accentGradient: 'from-zinc-800 to-zinc-900',
  },
  {
    id: 'beat-pulse',
    label: '节拍闪动',
    hint: '随 BPM 节拍微震高亮',
    accentGradient: 'from-rose-600/75 via-amber-500/60 to-zinc-900',
  },
  {
    id: 'film-grain',
    label: '复古胶片',
    hint: '胶片细颗粒与暖暗角',
    accentGradient: 'from-amber-700/75 via-stone-700/70 to-zinc-900',
  },
  {
    id: 'vhs-retro',
    label: '千禧 DV',
    hint: '怀旧扫描线与磁带噪点',
    accentGradient: 'from-cyan-700/70 via-indigo-800/70 to-zinc-900',
  },
  {
    id: 'light-leak-glow',
    label: '暖阳漏光',
    hint: '侧边流光溢彩氛围感',
    accentGradient: 'from-orange-500/80 via-rose-500/50 to-zinc-900',
  },
  {
    id: 'dreamy-bloom',
    label: '柔焦梦幻',
    hint: '奶油柔光高光晕染',
    accentGradient: 'from-pink-400/70 via-violet-500/55 to-zinc-900',
  },
  {
    id: 'kinetic-shake',
    label: '手持微震',
    hint: '实拍 Vlog 临场呼吸感',
    accentGradient: 'from-emerald-600/70 via-teal-700/60 to-zinc-900',
  },
  {
    id: 'sparkle-dust',
    label: '星芒光斑',
    hint: '唯美漂浮星点与散景',
    accentGradient: 'from-amber-400/75 via-yellow-600/50 to-zinc-900',
  },
  {
    id: 'vignette-cinema',
    label: '影院暗角',
    hint: '聚焦主体的电影暗压边',
    accentGradient: 'from-zinc-600/75 via-zinc-900 to-black',
  },
  {
    id: 'chromatic-edge',
    label: '赛博色散',
    hint: '边缘红蓝霓虹分光质感',
    accentGradient: 'from-cyan-500/75 via-fuchsia-600/60 to-zinc-900',
  },
];

export const ALL_VISUAL_EFFECT_IDS: VisualEffectType[] = VISUAL_EFFECT_CATALOG.map((e) => e.id);

export const VISUAL_EFFECT_LABELS: Record<VisualEffectType, string> = Object.fromEntries(
  VISUAL_EFFECT_CATALOG.map((item) => [item.id, item.label])
) as Record<VisualEffectType, string>;

const VISUAL_EFFECT_EN: Record<VisualEffectType, string> = {
  none: 'None',
  'beat-pulse': 'Beat pulse',
  'film-grain': 'Film grain',
  'vhs-retro': 'VHS',
  'light-leak-glow': 'Light leak',
  'dreamy-bloom': 'Soft bloom',
  'kinetic-shake': 'Handheld',
  'sparkle-dust': 'Sparkle',
  'vignette-cinema': 'Vignette',
  'chromatic-edge': 'Chromatic edge',
};

export function visualEffectName(id: VisualEffectType, lang: UiLanguage): string {
  return lang === 'en' ? VISUAL_EFFECT_EN[id] : VISUAL_EFFECT_LABELS[id];
}

export interface ViralPluginBundlePreset {
  id: ViralPluginBundleId;
  label: string;
  desc: string;
  config: ViralPluginsConfig;
}

export const VIRAL_PLUGIN_BUNDLES: ViralPluginBundlePreset[] = [
  {
    id: 'douyin-viral',
    label: '抖音高完播套装',
    desc: '完播进度条 + 吸睛钩子条 + 律动声波 + 结尾引导',
    config: {
      progressBar: { enabled: true, position: 'top', color: 'rose' },
      hookBanner: { enabled: true, style: 'douyin-hot', durationSec: 3.5 },
      recViewfinder: { enabled: false, style: 'dv-rec' },
      cinemaLetterbox: { enabled: false, ratio: '2.35:1' },
      audioVisualizer: { enabled: true, position: 'bottom' },
      chapterBadge: { enabled: true },
      ctaEndCard: { enabled: true },
    },
  },
  {
    id: 'xhs-vlog',
    label: '小红书氛围套装',
    desc: '奶油标题卡 + 章节进度角标 + 优雅底进度条',
    config: {
      progressBar: { enabled: true, position: 'bottom', color: 'amber' },
      hookBanner: { enabled: true, style: 'xhs-card', durationSec: 0 },
      recViewfinder: { enabled: false, style: 'dv-rec' },
      cinemaLetterbox: { enabled: false, ratio: 'film-frame' },
      audioVisualizer: { enabled: false, position: 'bottom' },
      chapterBadge: { enabled: true },
      ctaEndCard: { enabled: true, text: '收藏这篇灵感 · 点赞关注不迷路' },
    },
  },
  {
    id: 'cinema-film',
    label: '电影大片套装',
    desc: '2.35:1 宽银幕黑边 + 极简片名条 + 电影机角标',
    config: {
      progressBar: { enabled: false, position: 'bottom', color: 'white' },
      hookBanner: { enabled: true, style: 'cinema-minimal', durationSec: 4 },
      recViewfinder: { enabled: true, style: 'cinema-cam' },
      cinemaLetterbox: { enabled: true, ratio: '2.35:1' },
      audioVisualizer: { enabled: false, position: 'bottom' },
      chapterBadge: { enabled: false },
      ctaEndCard: { enabled: false },
    },
  },
  {
    id: 'retro-dv',
    label: '复古 DV 探店套装',
    desc: 'REC 实时取景时间码 + 胶片框 + 章节角标',
    config: {
      progressBar: { enabled: true, position: 'top', color: 'amber' },
      hookBanner: { enabled: false, style: 'xhs-card', durationSec: 3.5 },
      recViewfinder: { enabled: true, style: 'dv-rec' },
      cinemaLetterbox: { enabled: true, ratio: 'film-frame' },
      audioVisualizer: { enabled: true, position: 'bottom' },
      chapterBadge: { enabled: true },
      ctaEndCard: { enabled: false },
    },
  },
  {
    id: 'none',
    label: '纯净无插件',
    desc: '关闭全部爆款贴片插件',
    config: {
      progressBar: { enabled: false, position: 'top', color: 'rose' },
      hookBanner: { enabled: false, style: 'douyin-hot', durationSec: 3.5 },
      recViewfinder: { enabled: false, style: 'dv-rec' },
      cinemaLetterbox: { enabled: false, ratio: '2.35:1' },
      audioVisualizer: { enabled: false, position: 'bottom' },
      chapterBadge: { enabled: false },
      ctaEndCard: { enabled: false },
    },
  },
];

export function getViralPluginBundleConfig(bundleId: ViralPluginBundleId): ViralPluginsConfig {
  const found = VIRAL_PLUGIN_BUNDLES.find((b) => b.id === bundleId);
  return found ? structuredClone(found.config) : structuredClone(VIRAL_PLUGIN_BUNDLES[VIRAL_PLUGIN_BUNDLES.length - 1].config);
}

export function countEnabledViralPlugins(config?: ViralPluginsConfig): number {
  if (!config) return 0;
  let count = 0;
  if (config.progressBar?.enabled) count++;
  if (config.hookBanner?.enabled) count++;
  if (config.recViewfinder?.enabled) count++;
  if (config.cinemaLetterbox?.enabled) count++;
  if (config.audioVisualizer?.enabled) count++;
  if (config.chapterBadge?.enabled) count++;
  if (config.ctaEndCard?.enabled) count++;
  return count;
}

export function isValidTransition(value: unknown): value is TransitionType {
  return typeof value === 'string' && ALL_TRANSITION_IDS.includes(value as TransitionType);
}

export function isValidVisualEffect(value: unknown): value is VisualEffectType {
  return typeof value === 'string' && ALL_VISUAL_EFFECT_IDS.includes(value as VisualEffectType);
}

export function isValidViralPluginBundle(value: unknown): value is ViralPluginBundleId {
  return (
    typeof value === 'string' &&
    VIRAL_PLUGIN_BUNDLES.some((b) => b.id === value)
  );
}

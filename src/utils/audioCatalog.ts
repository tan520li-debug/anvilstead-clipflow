import type { BgmPreset, SfxTriggerCategory, SfxType } from '../types/studio';

export interface BgmCatalogItem {
  id: Exclude<BgmPreset, 'none'>;
  label: string;
  moodTag: string;
  bpm: number;
  descriptionEn: string;
}

export const BGM_CATALOG: BgmCatalogItem[] = [
  {
    id: 'upbeat-128',
    label: '律动感 · 高燃电音鼓点 (128 BPM)',
    moodTag: '律动高燃',
    bpm: 128,
    descriptionEn: 'Upbeat Electronic Pop / Energetic Dance Beat ~128 BPM',
  },
  {
    id: 'runway-fashion-122',
    label: '时尚穿搭 · 秀场电子律动 (122 BPM)',
    moodTag: '时尚秀场',
    bpm: 122,
    descriptionEn: 'Stylish Deep House / Runway Fashion Groove ~122 BPM',
  },
  {
    id: 'tech-118',
    label: '科技感 · 都市律动节拍 (118 BPM)',
    moodTag: '科技都市',
    bpm: 118,
    descriptionEn: 'Modern Tech / Urban Future Bass Arpeggio ~118 BPM',
  },
  {
    id: 'retro-disco-116',
    label: '复古摩登 · City-Pop 迪斯科 (116 BPM)',
    moodTag: '复古摩登',
    bpm: 116,
    descriptionEn: 'Retro City-Pop / Funky Nu-Disco Synth Bass ~116 BPM',
  },
  {
    id: 'fresh-112',
    label: '清新感 · 明快轻拨弦律 (112 BPM)',
    moodTag: '清新日常',
    bpm: 112,
    descriptionEn: 'Fresh Acoustic Pluck / Cheerful Lifestyle Indie ~112 BPM',
  },
  {
    id: 'epic-cinema-110',
    label: '史诗大片 · 电影铜管弦乐 (110 BPM)',
    moodTag: '大片史诗',
    bpm: 110,
    descriptionEn: 'Epic Cinematic Trailer / Heroic Brass & Percussion ~110 BPM',
  },
  {
    id: 'french-chic-106',
    label: '法式轻奢 · 慵懒浪漫旋律 (106 BPM)',
    moodTag: '法式轻奢',
    bpm: 106,
    descriptionEn: 'French Chic / Parisian Café Rhodes & Acoustic Bounce ~106 BPM',
  },
  {
    id: 'suspense-104',
    label: '悬疑感 · 深沉脉冲张力 (104 BPM)',
    moodTag: '悬疑张力',
    bpm: 104,
    descriptionEn: 'Cinematic Suspense / Deep Pulse Tension ~104 BPM',
  },
  {
    id: 'guofeng-100',
    label: '国风雅韵 · 五声古筝清音 (100 BPM)',
    moodTag: '国风雅韵',
    bpm: 100,
    descriptionEn: 'Modern Chinese Pentatonic Guzheng & Soft Percussion ~100 BPM',
  },
  {
    id: 'lofi-95',
    label: '松弛感 · Lo-Fi 暖调和弦 (95 BPM)',
    moodTag: '松弛治愈',
    bpm: 95,
    descriptionEn: 'Warm Lo-Fi Chillhop / Relaxed Study Beats ~95 BPM',
  },
  {
    id: 'narrative-92',
    label: '叙事感 · 电影钢琴弦乐 (92 BPM)',
    moodTag: '故事叙事',
    bpm: 92,
    descriptionEn: 'Emotional Cinematic Piano & Strings ~92 BPM',
  },
  {
    id: 'piano-warm-88',
    label: '治愈独白 · 温柔钢琴琶音 (88 BPM)',
    moodTag: '温柔治愈',
    bpm: 88,
    descriptionEn: 'Gentle Solo Piano Arpeggio / Warm Emotional Vlog ~88 BPM',
  },
];

export const VALID_BGM_PRESETS: Array<Exclude<BgmPreset, 'none'>> = BGM_CATALOG.map((item) => item.id);

export const BGM_PRESET_BPM: Record<BgmPreset, number> = {
  'upbeat-128': 128,
  'runway-fashion-122': 122,
  'tech-118': 118,
  'retro-disco-116': 116,
  'fresh-112': 112,
  'epic-cinema-110': 110,
  'french-chic-106': 106,
  'suspense-104': 104,
  'guofeng-100': 100,
  'lofi-95': 95,
  'narrative-92': 92,
  'piano-warm-88': 88,
  none: 120,
};

export interface SfxCatalogItem {
  type: SfxType;
  label: string;
  shortTag: string;
  defaultCategory: SfxTriggerCategory;
  duration: number;
  descriptionEn: string;
}

export const SFX_CATALOG: SfxCatalogItem[] = [
  { type: 'whoosh', label: '咻声转场', shortTag: '咻 Whoosh', defaultCategory: 'transition', duration: 0.25, descriptionEn: 'fast air sweep for whip-pan, spin, or fast motion cuts' },
  { type: 'swoosh-impact', label: '重击扫响', shortTag: '爆点 Hit', defaultCategory: 'transition', duration: 0.35, descriptionEn: 'whoosh into punch impact for zoom-punch, flash drops, or climax beats' },
  { type: 'glitch-zap', label: '故障电流', shortTag: '故障 Glitch', defaultCategory: 'transition', duration: 0.24, descriptionEn: 'digital glitch zap for glitch-slice cuts or tech reveals' },
  { type: 'tape-rewind', label: '磁带倒带', shortTag: '倒带 Rewind', defaultCategory: 'transition', duration: 0.32, descriptionEn: 'retro tape rewind sweep for flashback or twist transitions' },
  { type: 'vinyl-scratch', label: '黑胶搓盘', shortTag: '搓盘 Scratch', defaultCategory: 'transition', duration: 0.26, descriptionEn: 'DJ vinyl record scratch for comedic twist or street-style cut' },
  { type: 'page-turn', label: '翻页纸声', shortTag: '翻页 Page', defaultCategory: 'transition', duration: 0.28, descriptionEn: 'crisp paper page flip for page-flip transition or chapter change' },
  { type: 'ding', label: '叮声高亮', shortTag: '叮 Ding', defaultCategory: 'subtitle', duration: 0.42, descriptionEn: 'bright bell chime for key highlight captions, tips, or CTA points' },
  { type: 'pop', label: '气泡弹出', shortTag: '啵 Pop', defaultCategory: 'subtitle', duration: 0.12, descriptionEn: 'playful bubble pop for caption pop-ins or cute highlights' },
  { type: 'typewriter', label: '打字机声', shortTag: '打字 Type', defaultCategory: 'subtitle', duration: 0.36, descriptionEn: 'rapid mechanical typewriter clicks for text reveal or storytelling captions' },
  { type: 'coin-chime', label: '金币叮当', shortTag: '金币 Coin', defaultCategory: 'subtitle', duration: 0.34, descriptionEn: 'bright dual-tone reward chime for price reveals, deals, or achievements' },
  { type: 'click', label: '咔哒点击', shortTag: '咔哒 Click', defaultCategory: 'action', duration: 0.08, descriptionEn: 'crisp tactile click for hard cuts, UI taps, or step switches' },
  { type: 'camera-shutter', label: '相机快门', shortTag: '快门 Shutter', defaultCategory: 'action', duration: 0.18, descriptionEn: 'DSLR camera shutter snap for outfit poses, freeze frames, or photo reveals' },
  { type: 'drum-roll', label: '小鼓滚奏', shortTag: '鼓点 Roll', defaultCategory: 'action', duration: 0.55, descriptionEn: 'short snare build-up roll before a big reveal or transformation' },
  { type: 'applause-cheer', label: '掌声欢呼', shortTag: '掌声 Clap', defaultCategory: 'action', duration: 0.65, descriptionEn: 'warm burst of clapping and shimmer for finale or big success moment' },
  { type: 'shimmer', label: '星芒闪烁', shortTag: '星芒 Shimmer', defaultCategory: 'hook', duration: 0.45, descriptionEn: 'airy sparkle swell for glow-up reveals, beauty/fashion highlights, or warm endings' },
  { type: 'bass-drop', label: '重低音落', shortTag: '重低音 Drop', defaultCategory: 'hook', duration: 0.48, descriptionEn: 'cinematic sub-bass drop for dramatic hook opening or beat drop climax' },
  { type: 'riser-swell', label: '升调蓄力', shortTag: '蓄力 Riser', defaultCategory: 'hook', duration: 0.52, descriptionEn: 'upward tension riser leading into a big reveal or beat cut' },
  { type: 'heartbeat-thump', label: '心跳重拍', shortTag: '心跳 Pulse', defaultCategory: 'hook', duration: 0.44, descriptionEn: 'deep double heartbeat pulse for suspense hook or dramatic pause' },
];

export const VALID_SFX_TYPES: SfxType[] = SFX_CATALOG.map((item) => item.type);

export const SFX_DURATION_MAP: Record<SfxType, number> = SFX_CATALOG.reduce(
  (acc, item) => {
    acc[item.type] = item.duration;
    return acc;
  },
  {} as Record<SfxType, number>
);

export const SFX_CATEGORY_LABELS: Record<SfxTriggerCategory, string> = {
  transition: '转场',
  action: '动作',
  subtitle: '字幕',
  hook: '钩子',
};

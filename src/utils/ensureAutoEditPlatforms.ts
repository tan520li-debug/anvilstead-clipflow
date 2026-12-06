import type {
  AutoEditApiPlatformPlan,
  AutoEditApiResponse,
  ColorFilter,
  PlatformId,
} from '../types/studio';

const PLATFORM_IDS: PlatformId[] = ['douyin', 'xiaohongshu', 'tiktok', 'instagram', 'facebook'];

type LooseClip = {
  assetIndex?: number;
  label?: string;
  trimStart?: number;
  duration?: number;
  transition?: string;
  motion?: string;
  filter?: string;
  visualEffect?: string;
  subtitle?: string;
  subtitlePosition?: string;
  colorAdjustments?: AutoEditApiPlatformPlan['clips'][number]['colorAdjustments'];
};

type LooseCopy = {
  title?: string;
  hook?: string;
  subtitle?: string;
  body?: string;
  cta?: string;
  hashtags?: string[];
};

type LoosePlan = AutoEditApiResponse & {
  platform?: string;
  clips?: LooseClip[];
  timeline?: LooseClip[];
  subtitles?: AutoEditApiPlatformPlan['subtitles'];
  platformCopy?: LooseCopy;
  copy?: LooseCopy;
  unifiedColorGrading?: { filter?: string };
};

function asPlatformId(value: unknown): PlatformId {
  return PLATFORM_IDS.includes(value as PlatformId) ? (value as PlatformId) : 'douyin';
}

function asFilter(value: unknown): ColorFilter {
  return value === 'natural' ||
    value === 'cinematic' ||
    value === 'vibrant' ||
    value === 'warm-film' ||
    value === 'cool-clean'
    ? value
    : 'cinematic';
}

/** A model that drops the platforms array still returns one film. Lift that film back into the array. */
export function ensureAutoEditPlatforms(plan: AutoEditApiResponse): AutoEditApiResponse {
  if (Array.isArray(plan.platforms) && plan.platforms.length > 0) return plan;
  const loose = plan as LoosePlan;
  const source = Array.isArray(loose.clips)
    ? loose.clips
    : Array.isArray(loose.timeline)
      ? loose.timeline
      : [];
  if (source.length === 0) {
    return { ...plan, platforms: [] };
  }
  const copy = loose.platformCopy ?? loose.copy ?? {};
  const filter = asFilter(loose.unifiedColorGrading?.filter);
  let cursor = 0;
  const clips = source.map((clip, index) => {
    const duration = Number(clip.duration) > 0 ? Number(clip.duration) : 2.2;
    const text = typeof clip.subtitle === 'string' ? clip.subtitle.trim() : '';
    return {
      assetIndex: Number.isFinite(Number(clip.assetIndex)) ? Number(clip.assetIndex) : index,
      label: clip.label?.trim() || text || `镜头 ${index + 1}`,
      trimStart: Number(clip.trimStart) > 0 ? Number(clip.trimStart) : 0,
      duration,
      transition: (clip.transition || 'cut') as AutoEditApiPlatformPlan['clips'][number]['transition'],
      motion: (clip.motion || 'ken-burns-in') as AutoEditApiPlatformPlan['clips'][number]['motion'],
      filter: asFilter(clip.filter ?? filter),
      ...(clip.visualEffect ? { visualEffect: clip.visualEffect as AutoEditApiPlatformPlan['clips'][number]['visualEffect'] } : {}),
      ...(clip.colorAdjustments ? { colorAdjustments: clip.colorAdjustments } : {}),
      spokenText: text,
    };
  });
  const givenSubtitles = Array.isArray(loose.subtitles) ? loose.subtitles : [];
  const subtitles =
    givenSubtitles.length > 0
      ? givenSubtitles
      : clips.flatMap((clip) => {
          if (!clip.spokenText) {
            cursor += clip.duration;
            return [];
          }
          const startTime = Number(cursor.toFixed(2));
          cursor += clip.duration;
          return [
            {
              startTime,
              duration: clip.duration,
              text: clip.spokenText,
              position: 'bottom' as const,
            },
          ];
        });
  const platform: AutoEditApiPlatformPlan = {
    platform: asPlatformId(loose.platform),
    title: copy.title?.trim() || plan.projectTitle || '自动成片',
    caption: (copy.subtitle || copy.body || '').trim(),
    hashtags: Array.isArray(copy.hashtags) ? copy.hashtags.filter((tag) => typeof tag === 'string') : [],
    hookOpening: copy.hook?.trim() || subtitles[0]?.text || '',
    ctaText: copy.cta?.trim() || '',
    clips: clips.map(({ spokenText: _spoken, ...clip }) => clip),
    subtitles,
  };
  return { ...plan, platforms: [platform] };
}

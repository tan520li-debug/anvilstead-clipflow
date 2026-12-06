import type {
  EmotionSceneMotif,
  EmotionScenePalette,
  EmotionVisualKey,
  MediaAsset,
} from '../types/studio';

import sceneWarmHealingUrl from '../assets/images/scene_warm_healing_1796345328177.jpg';
import sceneRainyNightUrl from '../assets/images/scene_rainy_night_1796345330247.jpg';
import sceneNeonStreetUrl from '../assets/images/scene_neon_street_1796345331300.jpg';
import sceneMorningMistUrl from '../assets/images/scene_morning_mist_1796345331903.jpg';
import sceneCoastalBreezeUrl from '../assets/images/scene_coastal_breeze_1796345333560.jpg';
import sceneLuxuryGoldUrl from '../assets/images/scene_luxury_gold_1796345333858.jpg';
import clipCoffeeBeansUrl from '../assets/images/clip_coffee_beans_1794793909771.jpg';
import clipPouroverSteamUrl from '../assets/images/clip_pourover_steam_1794793908801.jpg';
import clipEspressoSwirlUrl from '../assets/images/clip_espresso_swirl_1794793910971.jpg';
import clipCreatorDeskUrl from '../assets/images/clip_creator_desk_1794793911719.jpg';

export interface EmotionSceneRenderSpec {
  idSuffix: string;
  label: string;
  emotion: string;
  emotionKey: EmotionVisualKey;
  sceneHeadline: string;
  sceneMotif: EmotionSceneMotif;
  scenePalette?: EmotionScenePalette;
  scenePrompt?: string;
  generatedImageDataUrl?: string;
  showTitleOverlay?: boolean;
  variantSeed?: number;
}

export interface CuratedSceneStyleOption {
  label: string;
  emotion: string;
  emotionKey: EmotionVisualKey;
  sceneMotif: EmotionSceneMotif;
  previewUrl: string;
  swatch: string;
}

export const CURATED_EMOTION_SCENE_STYLES: CuratedSceneStyleOption[] = [
  {
    label: '暖光治愈',
    emotion: '温暖治愈',
    emotionKey: 'warm-healing',
    sceneMotif: 'sunlight-bokeh',
    previewUrl: sceneWarmHealingUrl,
    swatch: 'from-amber-700 to-orange-400',
  },
  {
    label: '雨夜冷调',
    emotion: '深沉共鸣',
    emotionKey: 'melancholy-cool',
    sceneMotif: 'rain-window',
    previewUrl: sceneRainyNightUrl,
    swatch: 'from-slate-800 to-sky-500',
  },
  {
    label: '高燃霓虹',
    emotion: '兴奋高燃',
    emotionKey: 'energetic-hype',
    sceneMotif: 'neon-pulse',
    previewUrl: sceneNeonStreetUrl,
    swatch: 'from-purple-800 to-rose-500',
  },
  {
    label: '清晨薄雾',
    emotion: '冷静克制',
    emotionKey: 'calm-minimal',
    sceneMotif: 'horizon-mist',
    previewUrl: sceneMorningMistUrl,
    swatch: 'from-slate-800 to-slate-400',
  },
  {
    label: '夏日海风',
    emotion: '幽默轻快',
    emotionKey: 'playful-bright',
    sceneMotif: 'aurora-flow',
    previewUrl: sceneCoastalBreezeUrl,
    swatch: 'from-sky-600 to-emerald-400',
  },
  {
    label: '电影暖金',
    emotion: '高级质感',
    emotionKey: 'luxury-cinematic',
    sceneMotif: 'warm-glow',
    previewUrl: sceneLuxuryGoldUrl,
    swatch: 'from-stone-800 to-amber-500',
  },
];

const BACKDROP_BY_EMOTION: Record<EmotionVisualKey, string> = {
  'warm-healing': sceneWarmHealingUrl,
  'melancholy-cool': sceneRainyNightUrl,
  'energetic-hype': sceneNeonStreetUrl,
  'calm-minimal': sceneMorningMistUrl,
  'playful-bright': sceneCoastalBreezeUrl,
  'luxury-cinematic': sceneLuxuryGoldUrl,
};

const BACKDROP_BY_MOTIF: Record<EmotionSceneMotif, string> = {
  'sunlight-bokeh': sceneWarmHealingUrl,
  'rain-window': sceneRainyNightUrl,
  'neon-pulse': sceneNeonStreetUrl,
  'horizon-mist': sceneMorningMistUrl,
  'aurora-flow': sceneCoastalBreezeUrl,
  'warm-glow': sceneLuxuryGoldUrl,
};

const FALLBACK_PALETTES: Record<EmotionVisualKey, EmotionScenePalette> = {
  'warm-healing': { bgTop: '#2B1810', bgBottom: '#6B341C', accent: '#F6AD55', glow: '#FDE68A' },
  'energetic-hype': { bgTop: '#1A0B2E', bgBottom: '#5B1136', accent: '#FB7185', glow: '#F43F5E' },
  'calm-minimal': { bgTop: '#0F172A', bgBottom: '#1E293B', accent: '#94A3B8', glow: '#E2E8F0' },
  'melancholy-cool': { bgTop: '#0B132B', bgBottom: '#1C2541', accent: '#38BDF8', glow: '#7DD3FC' },
  'luxury-cinematic': { bgTop: '#12100E', bgBottom: '#2B2118', accent: '#D4AF37', glow: '#F5DEB3' },
  'playful-bright': { bgTop: '#172554', bgBottom: '#0F766E', accent: '#34D399', glow: '#A7F3D0' },
};

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function seededRandom(seed: number): () => number {
  let state = (seed % 2147483647) || 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16) || 0;
  const g = parseInt(full.slice(2, 4), 16) || 0;
  const b = parseInt(full.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Pick the closest high-resolution 9:16 photographic backdrop using script semantics + mood.
 */
export function resolveCuratedSceneBackdrop(spec: Pick<
  EmotionSceneRenderSpec,
  'emotionKey' | 'sceneMotif' | 'scenePrompt' | 'label' | 'sceneHeadline' | 'emotion' | 'variantSeed'
>): string {
  const text = `${spec.scenePrompt ?? ''} ${spec.label ?? ''} ${spec.sceneHeadline ?? ''} ${spec.emotion ?? ''}`
    .toLowerCase()
    .trim();

  if (text) {
    if (/(手冲|蒸汽|pour.?over|drip coffee|滤杯)/i.test(text)) {
      return clipPouroverSteamUrl;
    }
    if (/(拿铁|燕麦奶|浓缩|espresso|latte|奶咖)/i.test(text)) {
      return clipEspressoSwirlUrl;
    }
    if (/(咖啡豆|磨豆|coffee bean|roast|grinder)/i.test(text)) {
      return clipCoffeeBeansUrl;
    }
    if (/(办公|书桌|桌面|工位|电脑|学习|效率|workspace|desk|laptop|study)/i.test(text)) {
      return clipCreatorDeskUrl;
    }
    if (/(雨|雨夜|泪|深夜|孤独|失落|难过|情绪低落|rain|night window|melancholy|lonely|storm)/i.test(text)) {
      return sceneRainyNightUrl;
    }
    if (/(霓虹|夜市|街头|车流|高燃|赛博|爆发|冲刺|运动|健身|科技|neon|city night|cyber|traffic|hype|energy|street)/i.test(text)) {
      return sceneNeonStreetUrl;
    }
    if (/(海|海边|沙滩|夏天|夏日|度假|旅行|海风|蓝天|轻快|自由|ocean|beach|coast|summer|sea|vacation|tropical)/i.test(text)) {
      return sceneCoastalBreezeUrl;
    }
    if (/(山|湖|薄雾|清晨|森林|独处|平静|冷静|克制|思考|冥想|mist|lake|mountain|dawn|forest|zen|calm|minimal)/i.test(text)) {
      return sceneMorningMistUrl;
    }
    if (/(高级|轻奢|暗金|质感|奢华|商业|产品|礼盒|香水|时尚|luxury|gold|editorial|chiaroscuro|perfume|fashion|studio)/i.test(text)) {
      return sceneLuxuryGoldUrl;
    }
    if (/(暖阳|窗帘|窗边|治愈|温暖|早安|茶|居家|午后|阳光|热汤|晚餐|回家|sunlight|curtain|cozy|healing|morning sun|warm|home|dinner)/i.test(text)) {
      const warmPool = [sceneWarmHealingUrl, sceneLuxuryGoldUrl, sceneCoastalBreezeUrl, sceneMorningMistUrl];
      return warmPool[Math.abs(spec.variantSeed ?? 0) % warmPool.length];
    }
  }

  const baseBackdrop =
    BACKDROP_BY_EMOTION[spec.emotionKey] ??
    BACKDROP_BY_MOTIF[spec.sceneMotif] ??
    sceneWarmHealingUrl;
  const seed = Math.abs(spec.variantSeed ?? 0);
  if (seed === 0) return baseBackdrop;

  const diversePool = [
    baseBackdrop,
    sceneWarmHealingUrl,
    sceneMorningMistUrl,
    sceneCoastalBreezeUrl,
    sceneLuxuryGoldUrl,
    sceneRainyNightUrl,
    sceneNeonStreetUrl,
  ].filter((url, index, arr) => arr.indexOf(url) === index);

  return diversePool[seed % diversePool.length];
}

const loadedBackdropCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadBackdropImage(url: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return Promise.resolve(null);
  const cached = loadedBackdropCache.get(url);
  if (cached) return cached;

  const pending = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => {
      loadedBackdropCache.delete(url);
      resolve(null);
    };
    img.src = url;
  });
  loadedBackdropCache.set(url, pending);
  return pending;
}

function drawEditorialTitleOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: EmotionSceneRenderSpec,
  palette: EmotionScenePalette
): void {
  const headline = (spec.sceneHeadline || '').trim().slice(0, 14);
  if (!headline) return;

  ctx.save();
  const centerY = height * 0.24;

  // Subtle top glass pill kicker + refined editorial title positioned in upper third (away from subtitles)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const kicker = spec.emotion?.trim();
  if (kicker) {
    ctx.font = '500 28px "PingFang SC", "Noto Sans SC", "Inter", system-ui, sans-serif';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = hexToRgba(palette.glow, 0.92);
    ctx.fillText(kicker, width * 0.5, centerY - 52);
  }

  const headlineSize = headline.length > 8 ? 64 : 78;
  ctx.font = `700 ${headlineSize}px "PingFang SC", "Noto Sans SC", "Inter", system-ui, sans-serif`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 24;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
  ctx.fillText(headline, width * 0.5, centerY + 14);
  ctx.restore();
}

/**
 * Draw a vertical 9:16 (1080x1920) cinematic photo-backed scene onto a Canvas 2D context.
 * Uses real high-resolution editorial photography + subtle filmic color grading and lens vignette.
 */
export function drawEmotionSceneToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  spec: EmotionSceneRenderSpec,
  backdropImage?: HTMLImageElement | null
): void {
  const palette = spec.scenePalette ?? FALLBACK_PALETTES[spec.emotionKey] ?? FALLBACK_PALETTES['warm-healing'];
  const seed = hashSeed(
    `${spec.idSuffix}-${spec.label}-${spec.emotion}-${spec.sceneHeadline}-${spec.sceneMotif}-${spec.variantSeed ?? 0}`
  );
  const rand = seededRandom(seed);

  if (backdropImage && backdropImage.naturalWidth > 0 && backdropImage.naturalHeight > 0) {
    // 1. Draw full-bleed high-resolution photography with gentle per-shot framing variation
    const iw = backdropImage.naturalWidth;
    const ih = backdropImage.naturalHeight;
    const baseScale = Math.max(width / iw, height / ih);
    const zoomFactor = 1.03 + rand() * 0.09; // subtle 3%–12% focal crop so consecutive shots vary naturally
    const drawW = iw * baseScale * zoomFactor;
    const drawH = ih * baseScale * zoomFactor;
    const maxShiftX = Math.max(0, (drawW - width) * 0.5);
    const maxShiftY = Math.max(0, (drawH - height) * 0.5);
    const offsetX = (width - drawW) * 0.5 + (rand() * 2 - 1) * maxShiftX * 0.65;
    const offsetY = (height - drawH) * 0.5 + (rand() * 2 - 1) * maxShiftY * 0.55;
    const mirrorHorizontal = (spec.variantSeed ?? 0) % 2 === 1;

    ctx.save();
    if (mirrorHorizontal) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(backdropImage, offsetX, offsetY, drawW, drawH);
    ctx.restore();

    // 2. Subtle filmic color grade wash (gentle atmospheric unity without muddying details)
    ctx.save();
    const gradeGrad = ctx.createLinearGradient(0, 0, width * 0.3, height);
    gradeGrad.addColorStop(0, hexToRgba(palette.glow, 0.1));
    gradeGrad.addColorStop(0.5, hexToRgba(palette.accent, 0.05));
    gradeGrad.addColorStop(1, hexToRgba(palette.bgTop, 0.24));
    ctx.fillStyle = gradeGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle organic light leak kiss in an upper corner
    const leakX = rand() > 0.5 ? width * 0.12 : width * 0.88;
    const leak = ctx.createRadialGradient(leakX, height * 0.14, 0, leakX, height * 0.14, width * 0.72);
    leak.addColorStop(0, hexToRgba(palette.glow, 0.14));
    leak.addColorStop(0.55, hexToRgba(palette.accent, 0.04));
    leak.addColorStop(1, hexToRgba(palette.accent, 0));
    ctx.fillStyle = leak;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  } else {
    // Graceful atmospheric fallback only when running without DOM image loading
    const baseGrad = ctx.createLinearGradient(0, 0, width * 0.25, height);
    baseGrad.addColorStop(0, palette.bgTop);
    baseGrad.addColorStop(0.55, palette.bgBottom);
    baseGrad.addColorStop(1, '#090B10');
    ctx.fillStyle = baseGrad;
    ctx.fillRect(0, 0, width, height);

    const glow = ctx.createRadialGradient(
      width * 0.5,
      height * 0.32,
      0,
      width * 0.5,
      height * 0.32,
      width * 0.85
    );
    glow.addColorStop(0, hexToRgba(palette.glow, 0.28));
    glow.addColorStop(0.6, hexToRgba(palette.accent, 0.12));
    glow.addColorStop(1, hexToRgba(palette.accent, 0));
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Soft cinematic edge vignette + bottom subtitle-readability scrim
  const bottomScrim = ctx.createLinearGradient(0, height * 0.62, 0, height);
  bottomScrim.addColorStop(0, 'rgba(6, 8, 12, 0)');
  bottomScrim.addColorStop(1, 'rgba(6, 8, 12, 0.44)');
  ctx.fillStyle = bottomScrim;
  ctx.fillRect(0, 0, width, height);

  const vignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.46,
    width * 0.34,
    width * 0.5,
    height * 0.5,
    height * 0.78
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(5, 7, 12, 0.38)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);

  // 4. Optional editorial title overlay (disabled by default so video subtitles stay clean & uncluttered)
  if (spec.showTitleOverlay) {
    drawEditorialTitleOverlay(ctx, width, height, spec, palette);
  }
}

/**
 * Materialize an emotion-directed AI scene spec into a real JPEG Blob + MediaAsset
 * ready for the timeline, preview canvas, IndexedDB persistence, and video export.
 * Priority 1: External/paid AI image data URL when provided.
 * Priority 2: Curated high-resolution 9:16 cinematic photography + filmic grading (100% free & instant).
 */
export async function createEmotionSceneAsset(
  spec: EmotionSceneRenderSpec
): Promise<{ asset: MediaAsset; blob: Blob } | null> {
  const assetId = `ai-scene-${Date.now()}-${spec.idSuffix}`;
  const cleanName = `电影情绪配图 · ${spec.emotion} · ${spec.sceneHeadline || spec.label}.jpg`;

  // Priority 1: If an external/paid image provider supplied a real data URL, use it directly
  if (spec.generatedImageDataUrl && spec.generatedImageDataUrl.startsWith('data:image/')) {
    try {
      const response = await fetch(spec.generatedImageDataUrl);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const asset: MediaAsset = {
        id: assetId,
        name: cleanName,
        type: 'image',
        url,
        duration: 5,
        width: 1080,
        height: 1920,
        source: 'upload',
        fileSizeLabel: `${Math.max(0.1, blob.size / (1024 * 1024)).toFixed(1)}MB`,
        aiTags: {
          subjects: ['氛围', '情绪'],
          visuals: [spec.emotion],
          sceneSummary: spec.scenePrompt || `${spec.emotion} · ${spec.sceneHeadline}`,
        },
      };
      return { asset, blob };
    } catch {
      // Fall through to free curated cinematic photography renderer
    }
  }

  if (typeof document === 'undefined') return null;

  const backdropUrl = resolveCuratedSceneBackdrop(spec);
  const backdropImage = await loadBackdropImage(backdropUrl);

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  drawEmotionSceneToCanvas(ctx, canvas.width, canvas.height, spec, backdropImage);

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92);
  });
  if (!blob) return null;

  const url = URL.createObjectURL(blob);
  const asset: MediaAsset = {
    id: assetId,
    name: cleanName,
    type: 'image',
    url,
    duration: 5,
    width: 1080,
    height: 1920,
    source: 'upload',
    fileSizeLabel: `${Math.max(0.1, blob.size / (1024 * 1024)).toFixed(1)}MB`,
    aiTags: {
      subjects: ['电影氛围', '情绪配图'],
      visuals: [spec.emotion],
      sceneSummary: spec.scenePrompt || `${spec.emotion} · ${spec.sceneHeadline}`,
    },
  };

  return { asset, blob };
}

import type {
  ColorAdjustments,
  ColorFilter,
  DigitalHumanActionId,
  DigitalHumanCameraMotion,
  DigitalHumanClipConfig,
  DigitalHumanEmotionId,
  DigitalHumanFaceRig,
  DigitalHumanFacialMuscles,
  DigitalHumanPhonemeAlignmentProfile,
  FrameExpandConfig,
  MediaAsset,
  MotionType,
  OverlayItem,
  PlatformCopy,
  SubtitleSegment,
  TimelineClip,
  ViralPluginsConfig,
  VoiceoverCue,
} from '../types/studio';
import {
  computeEntranceAnimation,
  computeKaraokeHighlightCount,
  interpolateClipKeyframes,
} from './jianyingProEngine';
import {
  applyChromaKeyPass,
  applyPortraitBeautyPass,
  drawOverlays,
} from './overlayRenderer';
import {
  computeVisualEffectTransform,
  drawClipVisualEffect,
  drawViralPluginsOverlay,
} from './viralPluginsRenderer';
import {
  clampFacialMuscles,
  computeDigitalHumanCameraTransform,
  getDigitalHumanActionTemplate,
  getDigitalHumanCameraPreset,
  getDigitalHumanEmotionPreset,
  getVisemeDisplayMeta,
  getVoiceActivityAtTime,
  type SampledPhonemeLipState,
  samplePhonemeAlignmentAtTime,
} from './digitalHumanAssets';
import {
  blendOrganicPoseKinematics,
  computeExpressionState,
  computeOrganicPoseKinematics,
  drawLifelikeFaceAnimation,
  normalizeFaceRig,
} from './digitalHumanRig';

export type LoadedMediaElement = HTMLImageElement | HTMLVideoElement;

export function isDrawableMedia(el: LoadedMediaElement | null | undefined): el is LoadedMediaElement {
  if (!el) return false;
  if (el instanceof HTMLVideoElement) {
    return el.readyState >= 2 && el.videoWidth > 0 && el.videoHeight > 0;
  }
  return el.complete && el.naturalWidth > 0 && el.naturalHeight > 0;
}

const digitalHumanElementCache = new Map<string, HTMLImageElement>();

function resolveDigitalHumanElement(
  dh: DigitalHumanClipConfig,
  mediaCache: Map<string, LoadedMediaElement>
): LoadedMediaElement | null {
  if (dh.avatarAssetId) {
    const cached = mediaCache.get(dh.avatarAssetId);
    if (cached) return cached;
  }
  if (!dh.avatarUrl) return null;
  let img = digitalHumanElementCache.get(dh.avatarUrl);
  if (!img) {
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = dh.avatarUrl;
    digitalHumanElementCache.set(dh.avatarUrl, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

interface TemporalFrameBuffer {
  prevCanvas: HTMLCanvasElement;
  currCanvas: HTMLCanvasElement;
  lastMediaTime: number;
  lastUpdatePerf: number;
  initialized: boolean;
}

const opticalFlowBuffers = new Map<string, TemporalFrameBuffer>();

function getCanvasFilterString(filter: ColorFilter, adj?: ColorAdjustments): string {
  let contrast = 1;
  let saturate = 1;
  let brightness = 1;
  let sepia = 0;
  let hueDeg = 0;

  switch (filter) {
    case 'cinematic':
      contrast = 1.12;
      saturate = 0.92;
      brightness = 0.96;
      break;
    case 'vibrant':
      contrast = 1.08;
      saturate = 1.28;
      brightness = 1.03;
      break;
    case 'warm-film':
      contrast = 1.06;
      sepia = 0.18;
      saturate = 1.12;
      brightness = 1.01;
      break;
    case 'cool-clean':
      contrast = 1.05;
      saturate = 0.95;
      hueDeg = -6;
      brightness = 1.04;
      break;
    case 'natural':
    default:
      break;
  }

  if (adj) {
    contrast *= adj.contrast;
    saturate *= adj.saturation;
    brightness *= adj.brightness;
  }

  const parts: string[] = [];
  if (Math.abs(contrast - 1) > 0.01) parts.push(`contrast(${contrast.toFixed(2)})`);
  if (Math.abs(saturate - 1) > 0.01) parts.push(`saturate(${saturate.toFixed(2)})`);
  if (Math.abs(brightness - 1) > 0.01) parts.push(`brightness(${brightness.toFixed(2)})`);
  if (sepia > 0.01) parts.push(`sepia(${sepia.toFixed(2)})`);
  if (Math.abs(hueDeg) > 0.1) parts.push(`hue-rotate(${hueDeg}deg)`);

  return parts.length > 0 ? parts.join(' ') : 'none';
}

export function isAspectRatioMismatched(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  tolerance = 0.1
): boolean {
  if (!sourceWidth || !sourceHeight || !targetWidth || !targetHeight) return false;
  const srcRatio = sourceWidth / sourceHeight;
  const dstRatio = targetWidth / targetHeight;
  return Math.abs(srcRatio / dstRatio - 1) > tolerance;
}

export function describeAspectRatioLabel(width: number, height: number): string {
  if (!width || !height) return '未知';
  const r = width / height;
  const known: Array<{ label: string; ratio: number }> = [
    { label: '9:16', ratio: 9 / 16 },
    { label: '16:9', ratio: 16 / 9 },
    { label: '3:4', ratio: 3 / 4 },
    { label: '4:3', ratio: 4 / 3 },
    { label: '4:5', ratio: 4 / 5 },
    { label: '5:4', ratio: 5 / 4 },
    { label: '1:1', ratio: 1 },
    { label: '2:3', ratio: 2 / 3 },
    { label: '3:2', ratio: 3 / 2 },
  ];
  let best = known[0];
  let bestDiff = Math.abs(r - best.ratio);
  for (const item of known) {
    const diff = Math.abs(r - item.ratio);
    if (diff < bestDiff) {
      best = item;
      bestDiff = diff;
    }
  }
  if (bestDiff <= 0.08) return best.label;
  return `${r.toFixed(2)}:1`;
}

function hexToRgba(hex: string | undefined, alpha: number, fallback = '16, 18, 24'): string {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    return `rgba(${fallback}, ${alpha})`;
  }
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function drawCoverMedia(
  ctx: CanvasRenderingContext2D,
  el: LoadedMediaElement,
  width: number,
  height: number,
  motion: MotionType,
  progress: number,
  filter: ColorFilter,
  extraScale = 1,
  offsetX = 0,
  alpha = 1,
  rotationRad = 0,
  offsetY = 0,
  scaleX = 1,
  extraBlurPx = 0,
  colorAdj?: ColorAdjustments,
  frameExpand?: FrameExpandConfig
) {
  if (!isDrawableMedia(el)) return;
  const naturalW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const naturalH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;

  if (!naturalW || !naturalH) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const baseFilter = getCanvasFilterString(filter, colorAdj);
  const combinedFilter =
    extraBlurPx > 0.2
      ? `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${extraBlurPx.toFixed(1)}px)`.trim()
      : baseFilter;

  // Base cover scale
  const coverScale = Math.max(width / naturalW, height / naturalH);

  let zoom = 1;
  let panX = 0;
  let panY = 0;

  switch (motion) {
    case 'ken-burns-in':
      zoom = 1 + 0.08 * progress;
      break;
    case 'ken-burns-out':
      zoom = 1.09 - 0.08 * progress;
      break;
    case 'pan-left':
      zoom = 1.08;
      panX = (0.5 - progress) * width * 0.05;
      break;
    case 'pan-right':
      zoom = 1.08;
      panX = (progress - 0.5) * width * 0.05;
      break;
    case 'static':
    default:
      zoom = 1.01;
      break;
  }

  const shouldExpand =
    Boolean(frameExpand?.enabled) && isAspectRatioMismatched(naturalW, naturalH, width, height);

  ctx.translate(width / 2 + panX + offsetX, height / 2 + panY + offsetY);
  if (rotationRad !== 0) {
    ctx.rotate(rotationRad);
  }
  if (scaleX !== 1) {
    ctx.scale(scaleX, 1);
  }

  if (shouldExpand && frameExpand) {
    const mode = frameExpand.mode ?? 'mirror-extend';
    const blurPx = Math.max(12, Math.min(48, frameExpand.blurPx ?? 26));
    const featherPct = Math.max(0.04, Math.min(0.24, frameExpand.featherPct ?? 0.12));
    const bgBrightness = Math.max(0.55, Math.min(1.12, frameExpand.brightness ?? 0.84));
    const topColor = frameExpand.topColor;
    const bottomColor = frameExpand.bottomColor;
    const accentGlow = frameExpand.accentGlow;

    const containScale = Math.min(width / naturalW, height / naturalH);
    const fgScale = containScale * (1 + (zoom - 1) * 0.65) * extraScale;
    const fgW = naturalW * fgScale;
    const fgH = naturalH * fgScale;

    const bgScale = coverScale * 1.18 * zoom * extraScale;
    const bgW = naturalW * bgScale;
    const bgH = naturalH * bgScale;
    const padSpan = Math.max(width, height) * 1.4;
    const isLetterboxVertical = naturalW / naturalH > width / height;

    // 1. Extended background layer (zero black bars)
    ctx.save();
    if (mode === 'ambient-gradient') {
      const grad = isLetterboxVertical
        ? ctx.createLinearGradient(0, -padSpan / 2, 0, padSpan / 2)
        : ctx.createLinearGradient(-padSpan / 2, 0, padSpan / 2, 0);
      grad.addColorStop(0, topColor ?? '#1E2430');
      grad.addColorStop(1, bottomColor ?? '#0E1117');
      ctx.fillStyle = grad;
      ctx.fillRect(-padSpan / 2, -padSpan / 2, padSpan, padSpan);

      if (accentGlow) {
        const radial = ctx.createRadialGradient(0, 0, 10, 0, 0, padSpan * 0.55);
        radial.addColorStop(0, hexToRgba(accentGlow, 0.34));
        radial.addColorStop(1, hexToRgba(accentGlow, 0));
        ctx.fillStyle = radial;
        ctx.fillRect(-padSpan / 2, -padSpan / 2, padSpan, padSpan);
      }

      ctx.globalAlpha = alpha * 0.32;
      ctx.filter = `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${Math.round(blurPx * 1.15)}px) brightness(${bgBrightness.toFixed(2)})`.trim();
      ctx.drawImage(el, -bgW / 2, -bgH / 2, bgW, bgH);
    } else {
      ctx.filter = `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${Math.round(blurPx + extraBlurPx)}px) brightness(${bgBrightness.toFixed(2)})`.trim();
      ctx.drawImage(el, -bgW / 2, -bgH / 2, bgW, bgH);

      if (mode === 'mirror-extend') {
        const edgeBlur = Math.max(10, Math.round(blurPx * 0.62 + extraBlurPx));
        ctx.filter = `${baseFilter === 'none' ? '' : `${baseFilter} `}blur(${edgeBlur}px) brightness(${Math.min(1.06, bgBrightness + 0.08).toFixed(2)})`.trim();
        if (isLetterboxVertical) {
          ctx.save();
          ctx.translate(0, -fgH);
          ctx.scale(1, -1);
          ctx.drawImage(el, -fgW / 2, -fgH / 2, fgW, fgH);
          ctx.restore();
          ctx.save();
          ctx.translate(0, fgH);
          ctx.scale(1, -1);
          ctx.drawImage(el, -fgW / 2, -fgH / 2, fgW, fgH);
          ctx.restore();
        } else {
          ctx.save();
          ctx.translate(-fgW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(el, -fgW / 2, -fgH / 2, fgW, fgH);
          ctx.restore();
          ctx.save();
          ctx.translate(fgW, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(el, -fgW / 2, -fgH / 2, fgW, fgH);
          ctx.restore();
        }
      }

      if (topColor || bottomColor) {
        ctx.filter = 'none';
        const tint = isLetterboxVertical
          ? ctx.createLinearGradient(0, -height / 2, 0, height / 2)
          : ctx.createLinearGradient(-width / 2, 0, width / 2, 0);
        tint.addColorStop(0, hexToRgba(topColor, 0.28));
        tint.addColorStop(0.5, 'rgba(0,0,0,0)');
        tint.addColorStop(1, hexToRgba(bottomColor, 0.3));
        ctx.fillStyle = tint;
        ctx.fillRect(-padSpan / 2, -padSpan / 2, padSpan, padSpan);
      }
    }
    ctx.restore();

    // 2. Uncropped crisp foreground photo
    ctx.save();
    ctx.filter = combinedFilter;
    ctx.drawImage(el, -fgW / 2, -fgH / 2, fgW, fgH);
    ctx.restore();

    // 3. Soft feathered seam blending along joined borders
    ctx.save();
    ctx.filter = 'none';
    if (isLetterboxVertical) {
      const featherH = Math.max(12, fgH * featherPct);
      const topSeam = ctx.createLinearGradient(0, -fgH / 2 - featherH * 0.4, 0, -fgH / 2 + featherH);
      topSeam.addColorStop(0, hexToRgba(topColor, 0.36));
      topSeam.addColorStop(0.45, hexToRgba(topColor, 0.14));
      topSeam.addColorStop(1, hexToRgba(topColor, 0));
      ctx.fillStyle = topSeam;
      ctx.fillRect(-fgW / 2 - 2, -fgH / 2 - featherH * 0.4, fgW + 4, featherH * 1.4);

      const botSeam = ctx.createLinearGradient(0, fgH / 2 + featherH * 0.4, 0, fgH / 2 - featherH);
      botSeam.addColorStop(0, hexToRgba(bottomColor, 0.36));
      botSeam.addColorStop(0.45, hexToRgba(bottomColor, 0.14));
      botSeam.addColorStop(1, hexToRgba(bottomColor, 0));
      ctx.fillStyle = botSeam;
      ctx.fillRect(-fgW / 2 - 2, fgH / 2 - featherH, fgW + 4, featherH * 1.4);
    } else {
      const featherW = Math.max(12, fgW * featherPct);
      const leftSeam = ctx.createLinearGradient(-fgW / 2 - featherW * 0.4, 0, -fgW / 2 + featherW, 0);
      leftSeam.addColorStop(0, hexToRgba(topColor, 0.36));
      leftSeam.addColorStop(0.45, hexToRgba(topColor, 0.14));
      leftSeam.addColorStop(1, hexToRgba(topColor, 0));
      ctx.fillStyle = leftSeam;
      ctx.fillRect(-fgW / 2 - featherW * 0.4, -fgH / 2 - 2, featherW * 1.4, fgH + 4);

      const rightSeam = ctx.createLinearGradient(fgW / 2 + featherW * 0.4, 0, fgW / 2 - featherW, 0);
      rightSeam.addColorStop(0, hexToRgba(bottomColor, 0.36));
      rightSeam.addColorStop(0.45, hexToRgba(bottomColor, 0.14));
      rightSeam.addColorStop(1, hexToRgba(bottomColor, 0));
      ctx.fillStyle = rightSeam;
      ctx.fillRect(fgW / 2 - featherW, -fgH / 2 - 2, featherW * 1.4, fgH + 4);
    }
    ctx.restore();

    ctx.restore();
    return;
  }

  ctx.filter = combinedFilter;
  const finalScale = coverScale * zoom * extraScale;
  const drawW = naturalW * finalScale;
  const drawH = naturalH * finalScale;
  ctx.drawImage(el, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();
}

function drawWithOpticalFlowSmoothing(
  ctx: CanvasRenderingContext2D,
  clip: TimelineClip,
  el: LoadedMediaElement,
  width: number,
  height: number,
  progress: number,
  resolvedFrameExpand?: FrameExpandConfig
) {
  const key = `${clip.id}_${width}x${height}`;
  let buf = opticalFlowBuffers.get(key);
  if (!buf) {
    const prevCanvas = document.createElement('canvas');
    prevCanvas.width = width;
    prevCanvas.height = height;
    const currCanvas = document.createElement('canvas');
    currCanvas.width = width;
    currCanvas.height = height;
    buf = {
      prevCanvas,
      currCanvas,
      lastMediaTime: -1,
      lastUpdatePerf: performance.now(),
      initialized: false,
    };
    opticalFlowBuffers.set(key, buf);
  }

  const prevCtx = buf.prevCanvas.getContext('2d');
  const currCtx = buf.currCanvas.getContext('2d');
  if (!prevCtx || !currCtx) {
    drawCoverMedia(ctx, el, width, height, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments, resolvedFrameExpand);
    return;
  }

  const mediaTime = el instanceof HTMLVideoElement ? el.currentTime : progress * clip.duration;
  const nowPerf = performance.now();

  const clipScale = clip.scale ?? 1;
  const clipRotRad = ((clip.rotation ?? 0) * Math.PI) / 180;
  const clipFlipX = clip.flipH ? -1 : 1;
  const clipAlpha = clip.opacity ?? 1;
  const effMotion: MotionType = clip.frozen ? 'static' : clip.motion;
  const effProgress = clip.frozen ? 0 : progress;

  if (!buf.initialized) {
    currCtx.clearRect(0, 0, width, height);
    drawCoverMedia(currCtx, el, width, height, effMotion, effProgress, clip.filter, clipScale, 0, clipAlpha, clipRotRad, 0, clipFlipX, 0, clip.colorAdjustments, resolvedFrameExpand);
    prevCtx.clearRect(0, 0, width, height);
    prevCtx.drawImage(buf.currCanvas, 0, 0);
    buf.lastMediaTime = mediaTime;
    buf.lastUpdatePerf = nowPerf;
    buf.initialized = true;
    ctx.drawImage(buf.currCanvas, 0, 0);
    return;
  }

  // Detect new source frame from low-fps video or significant progress jump
  const timeDelta = Math.abs(mediaTime - buf.lastMediaTime);
  if (timeDelta > 0.018) {
    prevCtx.clearRect(0, 0, width, height);
    prevCtx.drawImage(buf.currCanvas, 0, 0);
    currCtx.clearRect(0, 0, width, height);
    drawCoverMedia(currCtx, el, width, height, effMotion, effProgress, clip.filter, clipScale, 0, clipAlpha, clipRotRad, 0, clipFlipX, 0, clip.colorAdjustments, resolvedFrameExpand);
    buf.lastMediaTime = mediaTime;
    buf.lastUpdatePerf = nowPerf;
  } else if (!(el instanceof HTMLVideoElement)) {
    // Smooth sub-pixel update for image clips
    currCtx.clearRect(0, 0, width, height);
    drawCoverMedia(currCtx, el, width, height, effMotion, effProgress, clip.filter, clipScale, 0, clipAlpha, clipRotRad, 0, clipFlipX, 0, clip.colorAdjustments, resolvedFrameExpand);
  }

  // Simulated optical-flow temporal interpolation over ~55ms sub-frame window
  const elapsedMs = nowPerf - buf.lastUpdatePerf;
  const blend = Math.min(1, Math.max(0.32, elapsedMs / 65));
  const microShift = (1 - blend) * 1.8;

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.drawImage(buf.prevCanvas, -microShift, 0, width, height);
  ctx.globalAlpha = blend;
  ctx.drawImage(buf.currCanvas, microShift * 0.5, 0, width, height);
  ctx.restore();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let current = '';

  for (const ch of chars) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      // Avoid breaking inside ASCII words if possible
      const lastSpace = current.lastIndexOf(' ');
      if (lastSpace > current.length * 0.5 && ch !== ' ') {
        lines.push(current.slice(0, lastSpace));
        current = current.slice(lastSpace + 1) + ch;
      } else {
        lines.push(current);
        current = ch;
      }
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawKaraokeTextLine(
  ctx: CanvasRenderingContext2D,
  line: string,
  y: number,
  highlightedCharsInLine: number,
  highlightColor: string,
  normalColor: string,
  strokeStyle?: string,
  strokeWidth?: number
) {
  const chars = Array.from(line);
  if (chars.length === 0) return;
  const totalW = ctx.measureText(line).width;
  let cursorX = -totalW / 2;
  ctx.save();
  ctx.textAlign = 'left';
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const chW = ctx.measureText(ch).width;
    const isLit = i < highlightedCharsInLine;
    if (strokeStyle && strokeWidth) {
      ctx.lineWidth = strokeWidth;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = strokeStyle;
      ctx.strokeText(ch, cursorX, y);
    }
    ctx.fillStyle = isLit ? highlightColor : normalColor;
    ctx.fillText(ch, cursorX, y);
    cursorX += chW;
  }
  ctx.restore();
}

function drawSubtitle(
  ctx: CanvasRenderingContext2D,
  sub: SubtitleSegment,
  width: number,
  height: number,
  elapsedInSub: number
) {
  const anim = computeEntranceAnimation(sub.animation ?? 'pop', elapsedInSub, sub.duration);

  ctx.save();
  ctx.globalAlpha = anim.alpha;

  const fontScale =
    typeof sub.fontScale === 'number' && Number.isFinite(sub.fontScale)
      ? Math.max(0.7, Math.min(1.6, sub.fontScale))
      : 1;
  const minSide = Math.min(width, height);
  const baseFontSize = Math.round(minSide * 0.052 * fontScale);
  ctx.font = `700 ${baseFontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const fullChars = Array.from(sub.text);
  const visibleText =
    anim.revealRatio < 0.999
      ? fullChars.slice(0, Math.max(1, Math.ceil(fullChars.length * anim.revealRatio))).join('')
      : sub.text;

  const maxWidth = width * 0.82;
  const lines = wrapTextLines(ctx, visibleText, maxWidth);
  const lineHeight = baseFontSize * 1.32;
  const totalBlockH = lines.length * lineHeight;

  const karaokeTotalLit = sub.karaokeHighlight
    ? computeKaraokeHighlightCount(visibleText, elapsedInSub, sub.duration)
    : -1;

  let defaultYPercent = 73;
  if (sub.position === 'center') defaultYPercent = 52;
  if (sub.position === 'upper') defaultYPercent = 24;
  const yPercent =
    typeof sub.posY === 'number' && Number.isFinite(sub.posY)
      ? Math.max(10, Math.min(90, sub.posY))
      : defaultYPercent;
  const xPercent =
    typeof sub.posX === 'number' && Number.isFinite(sub.posX)
      ? Math.max(15, Math.min(85, sub.posX))
      : 50;

  const centerX = width * (xPercent / 100);
  const centerY = height * (yPercent / 100 + anim.offsetYRatio);

  ctx.translate(centerX, centerY);
  ctx.scale(anim.scale, anim.scale);

  let consumedChars = 0;

  if (sub.style === 'douyin-yellow') {
    lines.forEach((line, idx) => {
      const y = (idx - (lines.length - 1) / 2) * lineHeight;
      const strokeW = Math.max(5, baseFontSize * 0.2);
      if (karaokeTotalLit >= 0) {
        const litInLine = Math.max(0, karaokeTotalLit - consumedChars);
        drawKaraokeTextLine(ctx, line, y, litInLine, '#FACC15', '#FFFFFF', 'rgba(10, 10, 12, 0.94)', strokeW);
      } else {
        ctx.lineWidth = strokeW;
        ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(10, 10, 12, 0.94)';
        ctx.strokeText(line, 0, y);
        ctx.fillStyle = idx === 0 ? '#FACC15' : '#FFFFFF';
        ctx.fillText(line, 0, y);
      }
      consumedChars += Array.from(line).length;
    });
  } else if (sub.style === 'tiktok-pill') {
    const padX = baseFontSize * 0.7;
    const padY = baseFontSize * 0.36;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = maxLineW + padX * 2;
    const boxH = totalBlockH + padY * 1.6;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.96)';
    drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, Math.round(baseFontSize * 0.35));
    ctx.fill();

    lines.forEach((line, idx) => {
      const y = (idx - (lines.length - 1) / 2) * lineHeight;
      if (karaokeTotalLit >= 0) {
        const litInLine = Math.max(0, karaokeTotalLit - consumedChars);
        drawKaraokeTextLine(ctx, line, y, litInLine, '#E11D48', '#18181B');
      } else {
        ctx.fillStyle = '#09090B';
        ctx.fillText(line, 0, y);
      }
      consumedChars += Array.from(line).length;
    });
  } else if (sub.style === 'facebook-cinema') {
    const padX = baseFontSize * 0.65;
    const padY = baseFontSize * 0.35;
    const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
    const boxW = maxLineW + padX * 2;
    const boxH = totalBlockH + padY * 1.5;
    ctx.fillStyle = 'rgba(9, 11, 15, 0.76)';
    drawRoundedRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, 10);
    ctx.fill();

    lines.forEach((line, idx) => {
      const y = (idx - (lines.length - 1) / 2) * lineHeight;
      if (karaokeTotalLit >= 0) {
        const litInLine = Math.max(0, karaokeTotalLit - consumedChars);
        drawKaraokeTextLine(ctx, line, y, litInLine, '#FDE047', '#E4E4E7');
      } else {
        ctx.fillStyle = '#F4F4F5';
        ctx.fillText(line, 0, y);
      }
      consumedChars += Array.from(line).length;
    });
  } else {
    lines.forEach((line, idx) => {
      const y = (idx - (lines.length - 1) / 2) * lineHeight;
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = 10;
      if (karaokeTotalLit >= 0) {
        const litInLine = Math.max(0, karaokeTotalLit - consumedChars);
        drawKaraokeTextLine(ctx, line, y, litInLine, '#FACC15', '#FFFFFF');
      } else {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(line, 0, y);
      }
      consumedChars += Array.from(line).length;
    });
  }

  // Optional Bilingual Secondary Subtitle Line
  const secondary = sub.secondaryText?.trim();
  if (secondary) {
    const secFontSize = Math.max(12, Math.round(baseFontSize * 0.62));
    ctx.font = `600 ${secFontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
    const secY = totalBlockH / 2 + secFontSize * 0.95;
    ctx.lineWidth = Math.max(3, secFontSize * 0.18);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(8, 10, 14, 0.9)';
    ctx.strokeText(secondary, 0, secY);
    ctx.fillStyle = '#E4E4E7';
    ctx.fillText(secondary, 0, secY);
  }

  ctx.restore();
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  clips: TimelineClip[];
  subtitles: SubtitleSegment[];
  assetsMap: Map<string, MediaAsset>;
  mediaCache: Map<string, LoadedMediaElement>;
  applyTransitionBlurToCanvas?: boolean;
  voiceoverCues?: VoiceoverCue[];
  voiceoverEnabled?: boolean;
  voiceActivityOverride?: number;
  showAiWatermark?: boolean;
  aiWatermarkText?: string;
  hideSubtitles?: boolean;
  autoFrameExpand?: boolean;
  bpm?: number;
  copy?: PlatformCopy;
  viralPlugins?: ViralPluginsConfig;
  overlays?: OverlayItem[];
}

export function findClipAtTime(clips: TimelineClip[], timeSec: number) {
  let cursor = 0;
  for (let i = 0; i < clips.length; i++) {
    const clip = clips[i];
    const start = cursor;
    const end = cursor + clip.duration;
    if (timeSec >= start && (timeSec < end || i === clips.length - 1)) {
      return {
        index: i,
        clip,
        prevClip: i > 0 ? clips[i - 1] : null,
        clipStart: start,
        localTime: Math.max(0, Math.min(clip.duration, timeSec - start)),
      };
    }
    cursor = end;
  }
  return null;
}

export function computeTransitionBlurPx(clips: TimelineClip[], timeSec: number): number {
  const found = findClipAtTime(clips, timeSec);
  if (!found) return 0;
  const { clip, prevClip, localTime } = found;
  const transWindow = 0.28;
  if (!prevClip || !clip.transitionMotionBlur || clip.transition === 'cut' || localTime >= transWindow) {
    return 0;
  }
  const tRatio = Math.max(0, Math.min(1, localTime / transWindow));
  const intensity = Math.max(0, Math.min(24, clip.transitionBlurIntensity ?? 8));
  return Number((intensity * Math.sin(tRatio * Math.PI)).toFixed(2));
}

export function renderTimelineFrame({
  ctx,
  width,
  height,
  timeSec,
  clips,
  subtitles,
  mediaCache,
  applyTransitionBlurToCanvas = false,
  voiceoverCues,
  voiceoverEnabled = true,
  voiceActivityOverride,
  showAiWatermark = false,
  aiWatermarkText = 'AI 生成',
  hideSubtitles = false,
  autoFrameExpand = false,
  bpm = 120,
  copy,
  viralPlugins,
  overlays,
}: RenderFrameParams): { activeClipId: string | null } {
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#090B0E';
  ctx.fillRect(0, 0, width, height);

  if (clips.length === 0) {
    return { activeClipId: null };
  }

  const found = findClipAtTime(clips, timeSec);
  if (!found) {
    return { activeClipId: null };
  }

  const { index: clipIndex, clip, prevClip, localTime } = found;
  const totalDuration = clips.reduce((sum, item) => sum + item.duration, 0);
  const vfxIntensity = clip.visualEffectIntensity ?? 0.7;
  const vfxTransform = computeVisualEffectTransform(
    clip.visualEffect,
    vfxIntensity,
    timeSec,
    bpm,
    width,
    height
  );
  const progress = clip.duration > 0 ? localTime / clip.duration : 0;
  const el = mediaCache.get(clip.assetId);
  const prevEl = prevClip ? mediaCache.get(prevClip.assetId) : undefined;
  const voiceActivity =
    typeof voiceActivityOverride === 'number'
      ? Math.max(0, Math.min(1, voiceActivityOverride))
      : getVoiceActivityAtTime(voiceoverCues, timeSec, voiceoverEnabled);

  const transWindow = 0.28;
  const inTransition = prevClip && clip.transition !== 'cut' && localTime < transWindow;
  const tRatio = inTransition ? localTime / transWindow : 1;
  const canvasExtraBlur = applyTransitionBlurToCanvas ? computeTransitionBlurPx(clips, timeSec) : 0;

  const blendState = clip.digitalHuman
    ? computeClipPoseBlendState(clip, prevClip, localTime)
    : undefined;
  const clipStartSec = timeSec - localTime;
  const phonemeState = clip.digitalHuman
    ? resolveClipPhonemeLipState(
        clip.digitalHuman,
        voiceoverCues,
        timeSec,
        clipStartSec,
        voiceActivity,
        voiceoverEnabled
      )
    : undefined;

  if (clip.digitalHuman?.mode === 'full-scene') {
    drawDigitalHumanFullScene(
      ctx,
      clip.digitalHuman,
      resolveDigitalHumanElement(clip.digitalHuman, mediaCache) ?? el ?? null,
      width,
      height,
      timeSec,
      progress,
      clip.filter,
      voiceActivity,
      clip.colorAdjustments,
      blendState,
      phonemeState
    );
    if (inTransition && clip.transition === 'flash') {
      ctx.save();
      ctx.fillStyle = `rgba(255, 255, 255, ${(1 - tRatio) * 0.72})`;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
  } else if (el) {
    const resolveClipExpand = (c?: TimelineClip | null): FrameExpandConfig | undefined => {
      if (c?.frameExpand) {
        return c.frameExpand.enabled ? c.frameExpand : undefined;
      }
      if (autoFrameExpand) {
        return { enabled: true, mode: 'mirror-extend', blurPx: 26, featherPct: 0.12, brightness: 0.84 };
      }
      return undefined;
    };

    const drawLayer = (
      targetEl: LoadedMediaElement,
      motion: MotionType,
      prog: number,
      filter: ColorFilter,
      extraScale = 1,
      offsetX = 0,
      alpha = 1,
      rotationRad = 0,
      offsetY = 0,
      scaleX = 1,
      extraBlurPx = 0,
      colorAdj?: ColorAdjustments,
      sourceClip?: TimelineClip | null
    ) => {
      const c = sourceClip ?? (targetEl === prevEl ? prevClip : clip);
      const kf = interpolateClipKeyframes(c?.keyframes, c?.frozen ? 0 : prog);
      const userScale = kf ? kf.scale : (c?.scale ?? 1);
      const userRotRad = (((c?.rotation ?? 0) * Math.PI) / 180) + (kf ? kf.rotationRad : 0);
      const userFlipX = c?.flipH ? -1 : 1;
      const userAlpha = kf ? kf.opacity : (c?.opacity ?? 1);
      const kfOffsetX = kf ? kf.offsetXRatio * width : 0;
      const kfOffsetY = kf ? kf.offsetYRatio * height : 0;
      const effMotion: MotionType = c?.frozen ? 'static' : motion;
      const effProg = c?.frozen ? 0 : prog;
      return drawCoverMedia(
        ctx,
        targetEl,
        width,
        height,
        effMotion,
        effProg,
        filter,
        extraScale * userScale,
        offsetX + kfOffsetX,
        alpha * userAlpha,
        rotationRad + userRotRad,
        offsetY + kfOffsetY,
        scaleX * userFlipX,
        extraBlurPx + canvasExtraBlur,
        colorAdj,
        resolveClipExpand(c)
      );
    };

    if (inTransition && prevEl && clip.transition === 'crossfade') {
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1 - tRatio, 0, 0, 1, 0, prevClip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, tRatio, 0, 0, 1, 0, clip.colorAdjustments);
    } else if (inTransition && prevEl && clip.transition === 'whip-pan') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, -width * ease, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1, width * (1 - ease), 1, 0, 0, 1, 0, clip.colorAdjustments);
    } else if (inTransition && clip.transition === 'zoom-punch') {
      const punch = 1 + (1 - tRatio) * 0.16;
      drawLayer(el, clip.motion, progress, clip.filter, punch, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
    } else if (inTransition && prevEl && clip.transition === 'spin-switch') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(
        prevEl,
        prevClip.motion,
        1,
        prevClip.filter,
        1 + ease * 0.22,
        0,
        1 - ease,
        -ease * 0.38,
        0,
        1,
        0,
        prevClip.colorAdjustments
      );
      drawLayer(
        el,
        clip.motion,
        progress,
        clip.filter,
        1.26 - ease * 0.26,
        0,
        ease,
        (1 - ease) * 0.38,
        0,
        1,
        0,
        clip.colorAdjustments
      );
    } else if (inTransition && prevEl && clip.transition === 'blur-dissolve') {
      const ease = 1 - Math.pow(1 - tRatio, 2);
      drawLayer(
        prevEl,
        prevClip.motion,
        1,
        prevClip.filter,
        1 + ease * 0.04,
        0,
        1 - ease,
        0,
        0,
        1,
        ease * 12,
        prevClip.colorAdjustments
      );
      drawLayer(
        el,
        clip.motion,
        progress,
        clip.filter,
        1.04 - ease * 0.04,
        0,
        ease,
        0,
        0,
        1,
        (1 - ease) * 12,
        clip.colorAdjustments
      );
    } else if (inTransition && prevEl && clip.transition === 'push-pull') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(
        prevEl,
        prevClip.motion,
        1,
        prevClip.filter,
        1 - ease * 0.08,
        0,
        1,
        0,
        -height * ease,
        1,
        0,
        prevClip.colorAdjustments
      );
      drawLayer(
        el,
        clip.motion,
        progress,
        clip.filter,
        1.08 - ease * 0.08,
        0,
        1,
        0,
        height * (1 - ease),
        1,
        0,
        clip.colorAdjustments
      );
    } else if (inTransition && prevEl && clip.transition === 'page-flip') {
      if (tRatio < 0.5) {
        const fold = 1 - tRatio * 2;
        drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1, 0, 0, Math.max(0.02, fold), 0, prevClip.colorAdjustments);
      } else {
        const unfold = (tRatio - 0.5) * 2;
        drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, Math.max(0.02, unfold), 0, clip.colorAdjustments);
      }
    } else if (inTransition && prevEl && clip.transition === 'iris-wipe') {
      const ease = 1 - Math.pow(1 - tRatio, 2);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      ctx.save();
      ctx.beginPath();
      const maxR = Math.hypot(width, height) * 0.55;
      ctx.arc(width / 2, height / 2, Math.max(2, maxR * ease), 0, Math.PI * 2);
      ctx.clip();
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'curtain-split') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      ctx.save();
      const openW = width * ease;
      ctx.beginPath();
      ctx.rect((width - openW) / 2, 0, openW, height);
      ctx.clip();
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.restore();
    } else if (inTransition && clip.transition === 'glitch-slice') {
      const jitter = (1 - tRatio) * 26 * (Math.sin(tRatio * 42) >= 0 ? 1 : -1);
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, height * 0.25, width, height * 0.16);
      ctx.rect(0, height * 0.62, width, height * 0.14);
      ctx.clip();
      drawLayer(el, clip.motion, progress, clip.filter, 1.03, jitter, 0.85, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'light-leak') {
      const ease = 1 - Math.pow(1 - tRatio, 2);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1 - ease, 0, 0, 1, 0, prevClip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1 + (1 - ease) * 0.04, 0, ease, 0, 0, 1, 0, clip.colorAdjustments);
      const peak = Math.sin(tRatio * Math.PI);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const sweepX = width * (0.1 + tRatio * 0.85);
      const grad = ctx.createRadialGradient(sweepX, height * 0.42, 0, sweepX, height * 0.42, width * 0.95);
      grad.addColorStop(0, `rgba(255, 224, 150, ${0.9 * peak})`);
      grad.addColorStop(0.45, `rgba(255, 118, 66, ${0.65 * peak})`);
      grad.addColorStop(1, 'rgba(255, 70, 90, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (inTransition && clip.transition === 'shake-impact') {
      const decay = 1 - tRatio;
      const sx = Math.sin(tRatio * 54) * width * 0.045 * decay;
      const sy = Math.cos(tRatio * 46) * height * 0.032 * decay;
      const rot = Math.sin(tRatio * 38) * 0.045 * decay;
      const punch = 1 + decay * 0.14;
      drawLayer(el, clip.motion, progress, clip.filter, punch, sx, 1, rot, sy, 1, decay * 4, clip.colorAdjustments);
    } else if (inTransition && clip.transition === 'rgb-split') {
      const decay = 1 - tRatio;
      const shift = width * 0.032 * decay;
      drawLayer(el, clip.motion, progress, clip.filter, 1 + decay * 0.06, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      drawLayer(el, clip.motion, progress, clip.filter, 1.04, -shift, 0.35 * decay, 0, 0, 1, 0, clip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1.04, shift, 0.35 * decay, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.fillStyle = `rgba(34, 211, 238, ${0.22 * decay})`;
      ctx.fillRect(0, 0, width * 0.5, height);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.22 * decay})`;
      ctx.fillRect(width * 0.5, 0, width * 0.5, height);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'film-burn') {
      const ease = tRatio < 0.5 ? tRatio * 2 : 1;
      if (tRatio < 0.5) {
        drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1 + ease * 0.05, 0, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      } else {
        drawLayer(el, clip.motion, progress, clip.filter, 1.05 - (tRatio - 0.5) * 0.1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      }
      const burn = Math.sin(tRatio * Math.PI);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const g = ctx.createRadialGradient(width * 0.5, height * 0.5, width * 0.05, width * 0.5, height * 0.5, Math.hypot(width, height) * 0.65);
      g.addColorStop(0, `rgba(255, 245, 195, ${0.95 * burn})`);
      g.addColorStop(0.5, `rgba(234, 88, 12, ${0.85 * burn})`);
      g.addColorStop(1, `rgba(127, 29, 29, ${0.55 * burn})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'shutter-wipe') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      const slats = 7;
      const slatH = height / slats;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < slats; i++) {
        ctx.rect(0, i * slatH, width, slatH * ease);
      }
      ctx.clip();
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'diagonal-slice') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      const sweep = (width + height) * ease;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(sweep, 0);
      ctx.lineTo(sweep - height * 0.55, height);
      ctx.lineTo(0, height);
      ctx.closePath();
      ctx.clip();
      drawLayer(el, clip.motion, progress, clip.filter, 1, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);
      ctx.restore();
    } else if (inTransition && clip.transition === 'zoom-out-drop') {
      const ease = 1 - Math.pow(1 - tRatio, 3);
      const scale = 1.38 - ease * 0.38;
      const dropY = (1 - ease) * -height * 0.08;
      drawLayer(el, clip.motion, progress, clip.filter, scale, 0, Math.min(1, tRatio * 2.2), 0, dropY, 1, (1 - ease) * 5, clip.colorAdjustments);
    } else if (inTransition && prevEl && clip.transition === 'ink-fade') {
      if (tRatio < 0.5) {
        drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1 - tRatio * 2, 0, 0, 1, 0, prevClip.colorAdjustments);
      } else {
        drawLayer(el, clip.motion, progress, clip.filter, 1, 0, (tRatio - 0.5) * 2, 0, 0, 1, 0, clip.colorAdjustments);
      }
    } else if (inTransition && prevEl && clip.transition === 'motion-blur-whip') {
      // High-speed directional camera whip with layered motion-blur ghost trails
      const ease =
        tRatio < 0.5 ? 4 * tRatio * tRatio * tRatio : 1 - Math.pow(-2 * tRatio + 2, 3) / 2;
      const peak = Math.sin(tRatio * Math.PI);
      const blurPx = peak * 18;
      const outX = -width * ease;
      const inX = width * (1 - ease);

      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1 + peak * 0.08, outX + width * 0.08 * peak, 0.35 * (1 - ease), 0, 0, 1 + peak * 0.14, blurPx, prevClip.colorAdjustments);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1 + peak * 0.06, outX, 1, 0, 0, 1 + peak * 0.1, blurPx * 0.75, prevClip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1 + peak * 0.08, inX - width * 0.08 * peak, 0.35 * ease, 0, 0, 1 + peak * 0.14, blurPx, clip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1 + peak * 0.06, inX, 1, 0, 0, 1 + peak * 0.1, blurPx * 0.75, clip.colorAdjustments);

      if (peak > 0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const streakGrad = ctx.createLinearGradient(0, 0, width, 0);
        streakGrad.addColorStop(0, 'rgba(255,255,255,0)');
        streakGrad.addColorStop(0.5, `rgba(255,255,255,${0.22 * peak})`);
        streakGrad.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = streakGrad;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    } else if (inTransition && prevEl && clip.transition === 'fast-stretch') {
      // Elastic fast horizontal stretch & snap-in bounce
      if (tRatio < 0.45) {
        const p = tRatio / 0.45;
        const accel = p * p;
        const stretchX = 1 + accel * 1.45;
        drawLayer(
          prevEl,
          prevClip.motion,
          1,
          prevClip.filter,
          1 + accel * 0.1,
          -width * 0.18 * accel,
          1,
          0,
          0,
          stretchX,
          accel * 11,
          prevClip.colorAdjustments
        );
      } else {
        const p = (tRatio - 0.45) / 0.55;
        const decel = 1 - Math.pow(1 - p, 3);
        const overshoot = p > 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) * 0.05 : 0;
        const stretchX = Math.max(0.95, 2.35 - decel * 1.35 - overshoot);
        drawLayer(
          el,
          clip.motion,
          progress,
          clip.filter,
          1.12 - decel * 0.12,
          width * 0.14 * (1 - decel),
          1,
          0,
          0,
          stretchX,
          (1 - decel) * 10,
          clip.colorAdjustments
        );
      }
    } else if (inTransition && prevEl && clip.transition === 'glitch-dissolve') {
      // RGB chromatic ghosting + horizontal glitch band dissolve between scenes
      const ease = 1 - Math.pow(1 - tRatio, 2);
      const peak = Math.sin(tRatio * Math.PI);
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, 0, 1 - ease, 0, 0, 1, 0, prevClip.colorAdjustments);
      drawLayer(el, clip.motion, progress, clip.filter, 1 + peak * 0.04, 0, ease, 0, 0, 1, 0, clip.colorAdjustments);

      const bands = [
        { y: 0.14, h: 0.13, dir: 1 },
        { y: 0.36, h: 0.16, dir: -1 },
        { y: 0.61, h: 0.12, dir: 1 },
        { y: 0.8, h: 0.1, dir: -1 },
      ];
      bands.forEach((b, idx) => {
        const jitter =
          peak * width * 0.06 * b.dir * (Math.sin(tRatio * 34 + idx * 2.3) >= 0 ? 1 : -0.65);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, height * b.y, width, height * b.h);
        ctx.clip();
        if (idx % 2 === 0) {
          drawLayer(el, clip.motion, progress, clip.filter, 1.03, jitter, Math.min(1, ease + 0.35), 0, 0, 1, 0, clip.colorAdjustments);
        } else {
          drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1.03, jitter, Math.max(0.2, 1 - ease + 0.25), 0, 0, 1, 0, prevClip.colorAdjustments);
        }
        ctx.restore();
      });

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = `rgba(34, 211, 238, ${0.26 * peak})`;
      ctx.fillRect(0, height * 0.34, width, height * 0.18);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.26 * peak})`;
      ctx.fillRect(0, height * 0.58, width, height * 0.14);
      ctx.restore();
    } else if (inTransition && prevEl && clip.transition === 'split-wipe') {
      // Opposing dual-pane split-screen wipe revealing the next shot crisply
      const ease = 1 - Math.pow(1 - tRatio, 3);
      drawLayer(el, clip.motion, progress, clip.filter, 1.06 - ease * 0.06, 0, 1, 0, 0, 1, 0, clip.colorAdjustments);

      const halfH = height / 2;
      const slideDist = width * ease;

      // Top pane slides left
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, Math.max(0, width - slideDist), halfH);
      ctx.clip();
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, -slideDist * 0.45, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      ctx.restore();

      // Bottom pane slides right
      ctx.save();
      ctx.beginPath();
      ctx.rect(slideDist, halfH, Math.max(0, width - slideDist), halfH);
      ctx.clip();
      drawLayer(prevEl, prevClip.motion, 1, prevClip.filter, 1, slideDist * 0.45, 1, 0, 0, 1, 0, prevClip.colorAdjustments);
      ctx.restore();

      // Subtle glowing divider edge along split seams
      const seamAlpha = Math.sin(tRatio * Math.PI) * 0.78;
      if (seamAlpha > 0.04) {
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${seamAlpha})`;
        ctx.fillRect(Math.max(0, width - slideDist - 2), 0, 2.5, halfH);
        ctx.fillRect(Math.min(width - 2, slideDist), halfH, 2.5, halfH);
        ctx.fillStyle = `rgba(244, 63, 94, ${seamAlpha * 0.65})`;
        ctx.fillRect(0, halfH - 1, width, 2);
        ctx.restore();
      }
    } else {
      if (clip.motionSmoothing && canvasExtraBlur <= 0.2 && vfxTransform.extraScale === 1 && vfxTransform.offsetX === 0) {
        drawWithOpticalFlowSmoothing(ctx, clip, el, width, height, progress, resolveClipExpand(clip));
      } else {
        drawLayer(
          el,
          clip.motion,
          progress,
          clip.filter,
          vfxTransform.extraScale,
          vfxTransform.offsetX,
          1,
          vfxTransform.rotationRad,
          vfxTransform.offsetY,
          1,
          0,
          clip.colorAdjustments
        );
      }
      if (inTransition && clip.transition === 'flash') {
        ctx.save();
        ctx.fillStyle = `rgba(255, 255, 255, ${(1 - tRatio) * 0.72})`;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();
      }
    }
  }

  // Real-time Chroma Key (green/blue screen removal) & Portrait Beauty pass
  if (clip.chromaKey?.enabled) {
    applyChromaKeyPass(ctx, width, height, clip.chromaKey);
  }
  if (clip.beauty?.enabled) {
    applyPortraitBeautyPass(ctx, width, height, clip.beauty);
  }

  // Per-clip atmospheric / stylistic visual effect overlay
  if (clip.visualEffect && clip.visualEffect !== 'none') {
    drawClipVisualEffect(ctx, clip.visualEffect, vfxIntensity, width, height, timeSec, bpm);
  }

  // Picture-in-Picture Digital Human Anchor Overlay on Real-Shot Clips
  if (clip.digitalHuman && clip.digitalHuman.mode === 'pip-overlay') {
    const dhEl = resolveDigitalHumanElement(clip.digitalHuman, mediaCache);
    drawDigitalHumanPipOverlay(
      ctx,
      clip.digitalHuman,
      dhEl,
      width,
      height,
      timeSec,
      voiceActivity,
      progress,
      blendState,
      phonemeState
    );
  }

  // Subtle bottom contrast gradient scrim so captions remain legible at 4.5:1+
  const scrim = ctx.createLinearGradient(0, height * 0.52, 0, height);
  scrim.addColorStop(0, 'rgba(0,0,0,0)');
  scrim.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  scrim.addColorStop(1, 'rgba(0,0,0,0.68)');
  ctx.fillStyle = scrim;
  ctx.fillRect(0, height * 0.52, width, height * 0.48);

  // Active subtitle
  if (!hideSubtitles) {
    const activeSub = subtitles.find(
      (s) => timeSec >= s.startTime && timeSec <= s.startTime + s.duration
    );
    if (activeSub) {
      drawSubtitle(ctx, activeSub, width, height, timeSec - activeSub.startTime);
    }
  }

  // Real-time Viral Short-Video Plugins (Progress bar, Hook Banner, REC HUD, Letterbox, Audio Visualizer, Chapter Badge, CTA End Card)
  if (viralPlugins) {
    drawViralPluginsOverlay({
      ctx,
      width,
      height,
      timeSec,
      totalDuration,
      clipIndex,
      clipCount: clips.length,
      clipLabel: clip.label,
      bpm,
      voiceActivity,
      copy,
      config: viralPlugins,
    });
  }

  // Stickers, Fancy Titles, and Custom PiP / Watermark Overlays
  if (overlays && overlays.length > 0) {
    drawOverlays({
      ctx,
      overlays,
      mediaCache,
      width,
      height,
      timeSec,
    });
  }

  // Optional "AI 生成" corner watermark burned cleanly into video frames
  if (showAiWatermark) {
    drawAiGeneratedWatermark(ctx, width, height, aiWatermarkText);
  }

  return { activeClipId: clip.id };
}

function drawAiGeneratedWatermark(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  label = 'AI 生成'
) {
  const cleanLabel = (label || 'AI 生成').trim() || 'AI 生成';
  ctx.save();
  const fontSize = Math.max(11, Math.round(width * 0.025));
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
  const textW = ctx.measureText(cleanLabel).width;
  const padX = Math.max(8, Math.round(fontSize * 0.65));
  const boxH = Math.round(fontSize * 1.68);
  const boxW = Math.round(textW + padX * 2);
  const marginX = Math.max(12, Math.round(width * 0.036));
  const marginY = Math.max(12, Math.round(height * 0.032));
  const x = width - boxW - marginX;
  const y = marginY;
  const radius = Math.max(5, Math.round(boxH * 0.28));

  ctx.fillStyle = 'rgba(10, 12, 18, 0.56)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = Math.max(1, width * 0.0014);
  drawRoundedRect(ctx, x, y, boxW, boxH, radius);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 4;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(cleanLabel, x + boxW / 2, y + boxH / 2 + 0.5);
  ctx.restore();
}


function resolveClipPhonemeLipState(
  dh: DigitalHumanClipConfig,
  cues: VoiceoverCue[] | undefined,
  timeSec: number,
  clipStartSec: number,
  fallbackActivity: number,
  voiceoverEnabled = true
): SampledPhonemeLipState {
  if (!voiceoverEnabled) {
    return samplePhonemeAlignmentAtTime(undefined, 0, 0, 1);
  }
  const matchingCue =
    cues?.find((c) => dh.linkedCueId && c.id === dh.linkedCueId) ??
    cues?.find((c) => {
      const rate = c.playbackRate && c.playbackRate > 0 ? c.playbackRate : 1;
      const dur = (c.audioDurationSec ?? c.duration) / rate;
      return timeSec >= c.startTime - 0.06 && timeSec <= c.startTime + dur + 0.06;
    });

  const profile = dh.phonemeAlignment ?? matchingCue?.phonemeAlignment;
  const localAudioTime = matchingCue
    ? Math.max(0, timeSec - matchingCue.startTime)
    : Math.max(0, timeSec - clipStartSec);

  return samplePhonemeAlignmentAtTime(
    profile,
    localAudioTime,
    fallbackActivity,
    matchingCue?.playbackRate ?? 1
  );
}

interface DigitalHumanPoseBlendState {
  blendFromAction?: DigitalHumanActionId;
  blendWeight: number;
}

function computeClipPoseBlendState(
  clip: TimelineClip,
  prevClip: TimelineClip | null,
  localTime: number
): DigitalHumanPoseBlendState {
  const dh = clip.digitalHuman;
  if (!dh) return { blendWeight: 1 };
  const targetAction: DigitalHumanActionId = dh.action ?? 'explain';
  const sourceAction = prevClip?.digitalHuman?.action ?? dh.blendFromAction;
  const rawDuration = Math.max(0, Math.min(1.5, dh.actionBlendDuration ?? 0.45));
  const effectiveDuration = Math.min(rawDuration, Math.max(0, clip.duration * 0.75));
  if (
    sourceAction &&
    sourceAction !== targetAction &&
    effectiveDuration > 0.02 &&
    localTime < effectiveDuration
  ) {
    const t = Math.max(0, Math.min(1, localTime / effectiveDuration));
    const smoothWeight = t * t * (3 - 2 * t);
    return { blendFromAction: sourceAction, blendWeight: smoothWeight };
  }
  return { blendWeight: 1 };
}

function drawAnchorPortraitCover(
  ctx: CanvasRenderingContext2D,
  el: LoadedMediaElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  speechPulse: number,
  timeSec: number,
  filter: ColorFilter,
  colorAdj?: ColorAdjustments,
  action: DigitalHumanActionId = 'explain',
  pointDir: -1 | 1 = 1,
  emotion: DigitalHumanEmotionId = 'neutral',
  muscles?: DigitalHumanFacialMuscles,
  cameraMotion?: DigitalHumanCameraMotion,
  progress = 0.5,
  blendFromAction?: DigitalHumanActionId,
  blendWeight = 1,
  phonemeState?: SampledPhonemeLipState,
  isSvgAvatar = false,
  faceRigInput?: DigitalHumanFaceRig,
  showRigGuides = false
) {
  if (!isDrawableMedia(el)) return;
  const natW = el instanceof HTMLVideoElement ? el.videoWidth : el.naturalWidth;
  const natH = el instanceof HTMLVideoElement ? el.videoHeight : el.naturalHeight;

  const m = muscles ? clampFacialMuscles(muscles) : getDigitalHumanEmotionPreset(emotion).muscles;
  const effectivePulse = phonemeState?.active
    ? Math.min(1.25, 0.32 * speechPulse + 0.78 * phonemeState.jawOpen)
    : speechPulse;
  const jawDrive = effectivePulse * m.jawOpenness * (0.7 + 0.3 * m.lipSyncSharpness);
  const tension = m.headTension;

  const rig = normalizeFaceRig(faceRigInput, isSvgAvatar);
  const expr = computeExpressionState(
    timeSec,
    action,
    emotion,
    m,
    speechPulse,
    phonemeState,
    pointDir
  );

  const baseFilter = getCanvasFilterString(filter, colorAdj);
  ctx.save();
  if (emotion === 'serious' || emotion === 'suspense') {
    const moodFilter =
      emotion === 'suspense'
        ? 'contrast(1.1) saturate(0.9) brightness(0.95)'
        : 'contrast(1.06) saturate(0.94)';
    ctx.filter = baseFilter === 'none' ? moodFilter : `${baseFilter} ${moodFilter}`;
  } else if (emotion === 'excited') {
    const moodFilter = 'contrast(1.05) saturate(1.1) brightness(1.03)';
    ctx.filter = baseFilter === 'none' ? moodFilter : `${baseFilter} ${moodFilter}`;
  } else {
    ctx.filter = baseFilter;
  }

  const coverScale = Math.max(dw / natW, dh / natH);
  let pose = computeOrganicPoseKinematics(
    action,
    timeSec,
    effectivePulse,
    jawDrive,
    tension,
    dw,
    dh,
    pointDir
  );

  if (blendFromAction && blendFromAction !== action && blendWeight < 1) {
    const fromPose = computeOrganicPoseKinematics(
      blendFromAction,
      timeSec,
      effectivePulse,
      jawDrive,
      tension,
      dw,
      dh,
      pointDir
    );
    pose = blendOrganicPoseKinematics(fromPose, pose, blendWeight);
  }

  // Subtle emotion micro-lift & zoom breathing
  const emotionLiftY = -m.browLift * (dh * 0.005);
  const emotionZoom = emotion === 'suspense' ? 1.015 + Math.sin(timeSec * 1.6) * 0.008 : 1;

  // Camera Motion Enhancement (Dolly push/pull, Pan sweep, Handheld shake)
  const cam = computeDigitalHumanCameraTransform(cameraMotion, timeSec, progress, dw, dh);

  const finalW = natW * coverScale * pose.headScale * pose.torsoScaleX * emotionZoom * cam.zoom;
  const finalH =
    natH * coverScale * pose.headScale * pose.headScaleY * pose.torsoScaleY * emotionZoom * cam.zoom;

  // Pivot around the anatomical neck/collar base (~0.64 of frame height) so head tilts & leans feel human
  const neckPivotRatio = Math.min(0.76, Math.max(0.56, rig.chinY + 0.1));
  const pivotScreenX = dx + dw / 2 + pose.headShiftX + cam.offsetX;
  const pivotScreenY =
    dy + dh * 0.44 + (neckPivotRatio - 0.42) * finalH + pose.headBobY + pose.torsoShiftY + emotionLiftY + cam.offsetY;

  ctx.translate(pivotScreenX, pivotScreenY);
  ctx.rotate(pose.headTiltRad + cam.rotationRad);
  // Subtle horizontal 2.5D head-turn shear anchored at the neck pivot (zero background seam!)
  const yawShear = Math.max(-0.026, Math.min(0.026, pose.headYawRatio * 0.032));
  ctx.transform(1, 0, yawShear, 1, 0, 0);

  const imgLeft = -finalW / 2;
  const imgTop = -finalH * neckPivotRatio;
  ctx.drawImage(el, imgLeft, imgTop, finalW, finalH);

  // Full lifelike facial animation (blinking, eye gaze, eyebrows, cheek smile, 8-viseme / real-photo jaw articulation)
  drawLifelikeFaceAnimation({
    ctx,
    el,
    imgLeft,
    imgTop,
    finalW,
    finalH,
    rig,
    expr,
    isSvgAvatar,
    showRigGuides,
  });

  ctx.restore();
}

function drawDigitalHumanFacialMuscleRig(
  ctx: CanvasRenderingContext2D,
  emotion: DigitalHumanEmotionId,
  muscles: DigitalHumanFacialMuscles,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  _timeSec: number,
  speechPulse: number,
  phonemeState?: SampledPhonemeLipState
) {
  const m = clampFacialMuscles(muscles);
  const unit = Math.min(dw, dh);
  const effectiveOpen = phonemeState?.active ? phonemeState.jawOpen : speechPulse;
  const jawOpen = Math.min(1, effectiveOpen * m.jawOpenness);

  ctx.save();

  // Subtle studio mood lighting only (all facial articulation happens directly on the face!)
  if (emotion === 'suspense' || m.eyeSquint >= 0.58) {
    const vig = ctx.createRadialGradient(
      dx + dw * 0.5,
      dy + dh * 0.36,
      unit * 0.18,
      dx + dw * 0.5,
      dy + dh * 0.44,
      Math.max(dw, dh) * 0.66
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(14, 8, 28, ${(0.28 + 0.1 * m.eyeSquint).toFixed(2)})`);
    ctx.fillStyle = vig;
    ctx.fillRect(dx, dy, dw, dh);
  } else if (emotion === 'serious' || m.browLift <= -0.25) {
    const topShade = ctx.createLinearGradient(dx, dy, dx, dy + dh * 0.38);
    topShade.addColorStop(0, 'rgba(10, 22, 38, 0.28)');
    topShade.addColorStop(1, 'rgba(10, 22, 38, 0)');
    ctx.fillStyle = topShade;
    ctx.fillRect(dx, dy, dw, dh * 0.38);
  } else if (emotion === 'excited' || m.smileCurve >= 0.48) {
    const glow = ctx.createRadialGradient(
      dx + dw * 0.5,
      dy + dh * 0.36,
      unit * 0.05,
      dx + dw * 0.5,
      dy + dh * 0.4,
      unit * 0.52
    );
    glow.addColorStop(0, `rgba(251, 191, 36, ${(0.05 + jawOpen * 0.09).toFixed(2)})`);
    glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(dx, dy, dw, dh);
  } else if (emotion === 'warm') {
    const warmFill = ctx.createRadialGradient(
      dx + dw * 0.45,
      dy + dh * 0.32,
      unit * 0.08,
      dx + dw * 0.5,
      dy + dh * 0.45,
      unit * 0.65
    );
    warmFill.addColorStop(0, 'rgba(255, 226, 196, 0.07)');
    warmFill.addColorStop(1, 'rgba(255, 226, 196, 0)');
    ctx.fillStyle = warmFill;
    ctx.fillRect(dx, dy, dw, dh);
  }

  ctx.restore();
}

function drawDigitalHumanPoseOverlay(
  ctx: CanvasRenderingContext2D,
  action: DigitalHumanActionId,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  timeSec: number,
  speechPulse: number,
  accentColor: string,
  pointDir: -1 | 1 = 1,
  alphaScale = 1
) {
  const tmpl = getDigitalHumanActionTemplate(action);
  const tone = tmpl.badgeColor || accentColor;
  const aScale = Math.max(0, Math.min(1, alphaScale));
  if (aScale <= 0.01) return;

  // Clean, photorealistic studio rim-light accents (no crude stick-figure limbs or cartoon stickers)
  ctx.save();
  const pulse = 0.45 + 0.55 * speechPulse;

  if (action === 'point') {
    // Directional rim-light gradient along the side the host is guiding attention toward
    const edgeX = pointDir > 0 ? dx + dw : dx;
    const innerX = pointDir > 0 ? dx + dw * 0.72 : dx + dw * 0.28;
    const grad = ctx.createLinearGradient(edgeX, dy + dh * 0.5, innerX, dy + dh * 0.5);
    const strength = (0.14 + 0.1 * (0.5 + 0.5 * Math.sin(timeSec * 3.8))) * aScale;
    grad.addColorStop(0, tone);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = strength;
    ctx.fillStyle = grad;
    ctx.fillRect(dx, dy, dw, dh);
  } else if (action === 'amaze') {
    // Crisp energetic studio key-light rim pulse around outer frame edges
    const flash = 0.5 + 0.5 * Math.sin(timeSec * 5.2);
    const rim = ctx.createRadialGradient(
      dx + dw * 0.5,
      dy + dh * 0.4,
      Math.min(dw, dh) * 0.32,
      dx + dw * 0.5,
      dy + dh * 0.42,
      Math.max(dw, dh) * 0.68
    );
    rim.addColorStop(0, 'rgba(0, 0, 0, 0)');
    rim.addColorStop(1, tone);
    ctx.globalAlpha = (0.08 + flash * 0.09) * aScale;
    ctx.fillStyle = rim;
    ctx.fillRect(dx, dy, dw, dh);
  } else if (action === 'wave' || action === 'thumbs-up') {
    // Soft warm top-corner studio fill sheen
    const sheen = ctx.createRadialGradient(
      dx + dw * 0.8,
      dy + dh * 0.16,
      0,
      dx + dw * 0.8,
      dy + dh * 0.16,
      Math.max(dw, dh) * 0.55
    );
    sheen.addColorStop(0, tone);
    sheen.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = (0.08 + pulse * 0.06) * aScale;
    ctx.fillStyle = sheen;
    ctx.fillRect(dx, dy, dw, dh);
  } else {
    // Subtle studio rim-light breath for explain & nod
    const rim = ctx.createLinearGradient(dx, dy, dx + dw, dy + dh * 0.35);
    rim.addColorStop(0, tone);
    rim.addColorStop(0.32, 'rgba(0, 0, 0, 0)');
    rim.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = (0.05 + pulse * 0.05) * aScale;
    ctx.fillStyle = rim;
    ctx.fillRect(dx, dy, dw, dh);
  }

  ctx.restore();
}

function drawBlendedDigitalHumanPoseOverlay(
  ctx: CanvasRenderingContext2D,
  action: DigitalHumanActionId,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  timeSec: number,
  speechPulse: number,
  accentColor: string,
  pointDir: -1 | 1 = 1,
  blendState?: DigitalHumanPoseBlendState
) {
  const fromAction = blendState?.blendFromAction;
  const weight = blendState?.blendWeight ?? 1;
  if (fromAction && fromAction !== action && weight < 1) {
    const w = Math.max(0, Math.min(1, weight));
    drawDigitalHumanPoseOverlay(
      ctx,
      fromAction,
      dx,
      dy,
      dw,
      dh,
      timeSec,
      speechPulse,
      accentColor,
      pointDir,
      1 - w
    );
    drawDigitalHumanPoseOverlay(
      ctx,
      action,
      dx,
      dy,
      dw,
      dh,
      timeSec,
      speechPulse,
      accentColor,
      pointDir,
      w
    );
    return;
  }
  drawDigitalHumanPoseOverlay(
    ctx,
    action,
    dx,
    dy,
    dw,
    dh,
    timeSec,
    speechPulse,
    accentColor,
    pointDir,
    1
  );
}

function drawVoiceWaveBars(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  barCount: number,
  maxH: number,
  barW: number,
  gap: number,
  color: string,
  speechPulse: number,
  timeSec: number
) {
  const totalW = barCount * barW + (barCount - 1) * gap;
  const startX = cx - totalW / 2;
  ctx.save();
  ctx.fillStyle = color;
  for (let i = 0; i < barCount; i++) {
    const wave =
      0.35 + 0.65 * Math.abs(Math.sin(timeSec * 14 + i * 1.15));
    const h = Math.max(3, maxH * (0.18 + speechPulse * 0.82 * wave));
    const x = startX + i * (barW + gap);
    drawRoundedRect(ctx, x, cy - h / 2, barW, h, barW / 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawDigitalHumanFullScene(
  ctx: CanvasRenderingContext2D,
  dh: DigitalHumanClipConfig,
  el: LoadedMediaElement | null,
  width: number,
  height: number,
  timeSec: number,
  progress: number,
  filter: ColorFilter,
  voiceActivity: number,
  colorAdj?: ColorAdjustments,
  blendState?: DigitalHumanPoseBlendState,
  phonemeState?: SampledPhonemeLipState
) {
  const accent = dh.accentColor || '#fb7185';
  const action = dh.action ?? 'explain';
  const actionTmpl = getDigitalHumanActionTemplate(action);
  const isBlendingPose = Boolean(
    blendState?.blendFromAction && blendState.blendFromAction !== action && blendState.blendWeight < 1
  );
  const fromActionTmpl = isBlendingPose && blendState?.blendFromAction
    ? getDigitalHumanActionTemplate(blendState.blendFromAction)
    : null;
  const emotionEnabled = dh.emotionMatchEnabled !== false;
  const emotion: DigitalHumanEmotionId = emotionEnabled ? dh.emotion ?? 'neutral' : 'neutral';
  const emotionPreset = getDigitalHumanEmotionPreset(emotion);
  const muscles = clampFacialMuscles(dh.facialMuscles ?? emotionPreset.muscles);

  const intensity = dh.actionIntensity ?? actionTmpl.recommendedIntensity ?? 1;
  const activeSignal = phonemeState?.active
    ? 0.35 * voiceActivity + 0.65 * phonemeState.jawOpen
    : voiceActivity;
  const speechPulse = Math.min(1, activeSignal * (dh.speechIntensity ?? 1) * intensity);

  // Studio Backdrop (subtle emotion mood tint)
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.32,
    width * 0.08,
    width * 0.5,
    height * 0.45,
    height * 0.78
  );
  bg.addColorStop(0, emotion === 'suspense' ? '#241736' : emotion === 'excited' ? '#2c2219' : '#1e2230');
  bg.addColorStop(0.58, '#10131c');
  bg.addColorStop(1, '#08090d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Studio Audio-Reactive Ambient Halo
  if (dh.showLiveWaveRing) {
    ctx.save();
    ctx.globalAlpha = 0.14 + speechPulse * 0.22;
    ctx.fillStyle = emotionEnabled && emotion !== 'neutral' ? emotionPreset.badgeColor : actionTmpl.badgeColor || accent;
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.34, width * (0.34 + speechPulse * 0.06), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Main Digital Human Portrait / Video with Pose + Facial Muscle Kinematics + Camera Motion + Phoneme Visemes
  const isSvgAvatar = Boolean(dh.avatarUrl?.startsWith('data:image/svg+xml'));
  if (el) {
    const baseZoom = dh.cameraMotion?.enabled ? 1 : 1 + 0.03 * progress;
    const padW = width * baseZoom;
    const padH = height * baseZoom;
    drawAnchorPortraitCover(
      ctx,
      el,
      (width - padW) / 2,
      (height - padH) / 2,
      padW,
      padH,
      speechPulse,
      timeSec,
      filter,
      colorAdj,
      action,
      1,
      emotion,
      muscles,
      dh.cameraMotion,
      progress,
      blendState?.blendFromAction,
      blendState?.blendWeight ?? 1,
      phonemeState,
      isSvgAvatar,
      dh.faceRig
    );
  }

  // Facial Muscle Expression & Lip-Sync Rig Overlay
  if (emotionEnabled || phonemeState?.active) {
    drawDigitalHumanFacialMuscleRig(
      ctx,
      emotion,
      muscles,
      0,
      0,
      width,
      height,
      timeSec,
      speechPulse,
      phonemeState
    );
  }

  // Pose-Driven Foreground Gesture Overlay (supports cross-fade blending between consecutive actions)
  drawBlendedDigitalHumanPoseOverlay(
    ctx,
    action,
    0,
    height * 0.08,
    width,
    height * 0.74,
    timeSec,
    speechPulse,
    accent,
    1,
    blendState
  );

  // Lower-third / Header Anchor Studio Badge (above safe bottom caption zone)
  const camActive = dh.cameraMotion?.enabled && dh.cameraMotion.preset !== 'none';
  const camPreset = camActive ? getDigitalHumanCameraPreset(dh.cameraMotion?.preset) : null;
  const phonemeTag = phonemeState?.active ? ` · 音素${getVisemeDisplayMeta(phonemeState.viseme).shortTag}` : '';
  const badgeW = Math.min(width * 0.88, camPreset || fromActionTmpl || phonemeTag ? 430 : 355);
  const badgeH = 34;
  const badgeX = width * 0.06;
  const badgeY = height * 0.12;
  ctx.save();
  ctx.fillStyle = 'rgba(11, 13, 18, 0.76)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 10);
  ctx.fill();
  ctx.stroke();

  // Live speaking pulse dot + name + active pose + emotion + camera + phoneme tag
  ctx.fillStyle = speechPulse > 0.12 ? emotionPreset.badgeColor || accent : '#34d399';
  ctx.beginPath();
  ctx.arc(badgeX + 14, badgeY + badgeH / 2, 4 + speechPulse * 1.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '600 12px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.fillStyle = '#F4F4F5';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const poseText = fromActionTmpl ? `${fromActionTmpl.label}→${actionTmpl.label}` : actionTmpl.label;
  const emotionTag = emotionEnabled && emotion !== 'neutral' ? ` · ${emotionPreset.label}` : '';
  const camTag = camPreset ? ` · ${camPreset.label}` : '';
  ctx.fillText(`虚拟主播 · ${dh.profileName} · ${poseText}${emotionTag}${camTag}${phonemeTag}`, badgeX + 26, badgeY + badgeH / 2);

  if (dh.showLiveWaveRing) {
    drawVoiceWaveBars(
      ctx,
      badgeX + badgeW - 24,
      badgeY + badgeH / 2,
      5,
      14,
      2.5,
      2,
      emotionEnabled && emotion !== 'neutral' ? emotionPreset.badgeColor : actionTmpl.badgeColor || accent,
      speechPulse * (0.85 + 0.25 * muscles.jawOpenness),
      timeSec
    );
  }
  ctx.restore();
}

export function drawDigitalHumanPipOverlay(
  ctx: CanvasRenderingContext2D,
  dh: DigitalHumanClipConfig,
  el: LoadedMediaElement | null,
  width: number,
  height: number,
  timeSec: number,
  voiceActivity: number,
  progress = 0.5,
  blendState?: DigitalHumanPoseBlendState,
  phonemeState?: SampledPhonemeLipState
) {
  const accent = dh.accentColor || '#fb7185';
  const action = dh.action ?? 'explain';
  const actionTmpl = getDigitalHumanActionTemplate(action);
  const isBlendingPose = Boolean(
    blendState?.blendFromAction && blendState.blendFromAction !== action && blendState.blendWeight < 1
  );
  const fromActionTmpl = isBlendingPose && blendState?.blendFromAction
    ? getDigitalHumanActionTemplate(blendState.blendFromAction)
    : null;
  const emotionEnabled = dh.emotionMatchEnabled !== false;
  const emotion: DigitalHumanEmotionId = emotionEnabled ? dh.emotion ?? 'neutral' : 'neutral';
  const emotionPreset = getDigitalHumanEmotionPreset(emotion);
  const muscles = clampFacialMuscles(dh.facialMuscles ?? emotionPreset.muscles);

  const intensity = dh.actionIntensity ?? actionTmpl.recommendedIntensity ?? 1;
  const activeSignal = phonemeState?.active
    ? 0.35 * voiceActivity + 0.65 * phonemeState.jawOpen
    : voiceActivity;
  const speechPulse = Math.min(1, activeSignal * (dh.speechIntensity ?? 1) * intensity);
  const pointDir: -1 | 1 = dh.pipPosition.includes('right') ? -1 : 1;

  const scale = Math.max(0.2, Math.min(0.45, dh.pipScale || 0.3));
  const pipW = Math.round(width * scale);
  const pipH =
    dh.frameShape === 'circle'
      ? pipW
      : dh.frameShape === 'portrait-badge'
        ? Math.round(pipW * 1.28)
        : Math.round(pipW * 1.15);

  const marginX = Math.round(width * 0.05);
  const marginTop = Math.round(height * 0.1);
  const marginBottom = Math.round(height * 0.14);

  let x = width - pipW - marginX;
  let y = height - pipH - marginBottom;
  if (dh.pipPosition === 'bottom-left') {
    x = marginX;
    y = height - pipH - marginBottom;
  } else if (dh.pipPosition === 'top-right') {
    x = width - pipW - marginX;
    y = marginTop;
  } else if (dh.pipPosition === 'top-left') {
    x = marginX;
    y = marginTop;
  }

  const radius = dh.frameShape === 'circle' ? pipW / 2 : 16;
  const activeBorderTone =
    emotionEnabled && emotion !== 'neutral'
      ? emotionPreset.badgeColor
      : actionTmpl.badgeColor || accent;

  ctx.save();

  // Outer speaking audio-reactive halo
  if (dh.showLiveWaveRing && speechPulse > 0.06) {
    ctx.save();
    ctx.strokeStyle = activeBorderTone;
    ctx.globalAlpha = 0.35 + speechPulse * 0.55;
    ctx.lineWidth = 2.5 + speechPulse * 3;
    const expand = 3 + speechPulse * 5;
    if (dh.frameShape === 'circle') {
      ctx.beginPath();
      ctx.arc(x + pipW / 2, y + pipH / 2, pipW / 2 + expand, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      drawRoundedRect(ctx, x - expand, y - expand, pipW + expand * 2, pipH + expand * 2, radius + 3);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Soft shadow behind PiP frame
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#12151E';
  if (dh.frameShape === 'circle') {
    ctx.beginPath();
    ctx.arc(x + pipW / 2, y + pipH / 2, pipW / 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawRoundedRect(ctx, x, y, pipW, pipH, radius);
    ctx.fill();
  }
  ctx.shadowColor = 'transparent';

  // Clip portrait inside shape
  ctx.save();
  if (dh.frameShape === 'circle') {
    ctx.beginPath();
    ctx.arc(x + pipW / 2, y + pipH / 2, pipW / 2, 0, Math.PI * 2);
    ctx.clip();
  } else {
    drawRoundedRect(ctx, x, y, pipW, pipH, radius);
    ctx.clip();
  }

  // Subtle dark studio gradient behind anchor
  const bg = ctx.createLinearGradient(x, y, x, y + pipH);
  bg.addColorStop(0, '#1e2433');
  bg.addColorStop(1, '#0b0e15');
  ctx.fillStyle = bg;
  ctx.fillRect(x, y, pipW, pipH);

  const isSvgAvatar = Boolean(dh.avatarUrl?.startsWith('data:image/svg+xml'));
  if (el) {
    drawAnchorPortraitCover(
      ctx,
      el,
      x,
      y,
      pipW,
      pipH,
      speechPulse,
      timeSec,
      'natural',
      undefined,
      action,
      pointDir,
      emotion,
      muscles,
      dh.cameraMotion,
      progress,
      blendState?.blendFromAction,
      blendState?.blendWeight ?? 1,
      phonemeState,
      isSvgAvatar,
      dh.faceRig
    );
  }

  if (emotionEnabled || phonemeState?.active) {
    drawDigitalHumanFacialMuscleRig(
      ctx,
      emotion,
      muscles,
      x,
      y,
      pipW,
      pipH - (dh.showLiveWaveRing ? 18 : 0),
      timeSec,
      speechPulse,
      phonemeState
    );
  }

  // Pose-driven foreground gesture overlay inside PiP (cross-fades when action blends)
  drawBlendedDigitalHumanPoseOverlay(
    ctx,
    action,
    x,
    y,
    pipW,
    pipH - (dh.showLiveWaveRing ? 18 : 0),
    timeSec,
    speechPulse,
    accent,
    pointDir,
    blendState
  );

  // Mini live wave bar strip inside bottom of PiP
  if (dh.showLiveWaveRing) {
    ctx.fillStyle = 'rgba(9, 11, 16, 0.68)';
    ctx.fillRect(x, y + pipH - 22, pipW, 22);
    drawVoiceWaveBars(
      ctx,
      x + pipW / 2,
      y + pipH - 11,
      7,
      12,
      2.5,
      2.5,
      activeBorderTone,
      speechPulse * (0.85 + 0.25 * muscles.jawOpenness),
      timeSec
    );
  }
  ctx.restore();

  // Crisp inner border
  ctx.strokeStyle = speechPulse > 0.15 ? activeBorderTone : 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  if (dh.frameShape === 'circle') {
    ctx.beginPath();
    ctx.arc(x + pipW / 2, y + pipH / 2, pipW / 2, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    drawRoundedRect(ctx, x, y, pipW, pipH, radius);
    ctx.stroke();
  }

  // Top action + emotion tag badge on PiP frame
  ctx.save();
  const poseTag = fromActionTmpl ? `${fromActionTmpl.label}→${actionTmpl.label}` : actionTmpl.label;
  const tagText =
    emotionEnabled && emotion !== 'neutral'
      ? `${poseTag}·${emotionPreset.label}`
      : poseTag;
  const pillW = Math.max(38, Math.round(tagText.length * 10 + 14));
  const pillH = 16;
  const pillX = dh.frameShape === 'circle' ? x + (pipW - pillW) / 2 : x + 8;
  const pillY = dh.frameShape === 'circle' ? y - 6 : y + 7;
  ctx.fillStyle = 'rgba(9, 11, 16, 0.84)';
  ctx.strokeStyle = activeBorderTone;
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f4f4f5';
  ctx.font = '700 9px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tagText, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
  ctx.restore();

  ctx.restore();
}

export function renderDigitalHumanMiniStage(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  avatarUrl: string,
  accentColor: string,
  timeSec: number,
  voiceActivity: number,
  action: DigitalHumanActionId = 'explain',
  emotion: DigitalHumanEmotionId = 'neutral',
  muscles?: DigitalHumanFacialMuscles,
  cameraMotion?: DigitalHumanCameraMotion,
  blendFromAction?: DigitalHumanActionId,
  blendWeight = 1,
  phonemeAlignment?: DigitalHumanPhonemeAlignmentProfile,
  phonemeSampleTimeSec?: number,
  faceRig?: DigitalHumanFaceRig,
  showRigGuides = false
) {
  const actionTmpl = getDigitalHumanActionTemplate(action);
  const isBlendingPose = Boolean(blendFromAction && blendFromAction !== action && blendWeight < 1);
  const fromActionTmpl = isBlendingPose && blendFromAction
    ? getDigitalHumanActionTemplate(blendFromAction)
    : null;
  const emotionPreset = getDigitalHumanEmotionPreset(emotion);
  const resolvedMuscles = clampFacialMuscles(muscles ?? emotionPreset.muscles);
  const activeTone =
    emotion !== 'neutral'
      ? emotionPreset.badgeColor
      : actionTmpl.badgeColor || accentColor;

  const maxPhonemeT =
    phonemeAlignment?.frames && phonemeAlignment.frames.length > 0
      ? Math.max(0.5, phonemeAlignment.frames[phonemeAlignment.frames.length - 1].t)
      : 3.2;
  const queryAudioTime =
    typeof phonemeSampleTimeSec === 'number'
      ? phonemeSampleTimeSec
      : timeSec % maxPhonemeT;
  const phonemeState = samplePhonemeAlignmentAtTime(
    phonemeAlignment,
    queryAudioTime,
    voiceActivity,
    1
  );
  const drivenActivity = phonemeState.active
    ? Math.min(1, 0.3 * voiceActivity + 0.75 * phonemeState.jawOpen)
    : voiceActivity;

  ctx.clearRect(0, 0, width, height);
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * 0.36,
    12,
    width * 0.5,
    height * 0.5,
    height * 0.72
  );
  bg.addColorStop(0, emotion === 'suspense' ? '#2a1a3d' : emotion === 'excited' ? '#332516' : '#222838');
  bg.addColorStop(1, '#0b0d12');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  const img = digitalHumanElementCache.get(avatarUrl) ?? (() => {
    const i = new Image();
    i.crossOrigin = 'anonymous';
    i.src = avatarUrl;
    digitalHumanElementCache.set(avatarUrl, i);
    return i;
  })();

  if (drivenActivity > 0.05) {
    ctx.save();
    ctx.globalAlpha = 0.18 + drivenActivity * 0.28;
    ctx.fillStyle = activeTone;
    ctx.beginPath();
    ctx.arc(width * 0.5, height * 0.42, width * (0.34 + drivenActivity * 0.07), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const isSvgAvatar = avatarUrl.startsWith('data:image/svg+xml');
  if (img.complete && img.naturalWidth > 0) {
    const loopProgress = (timeSec % 3.2) / 3.2;
    drawAnchorPortraitCover(
      ctx,
      img,
      0,
      0,
      width,
      height,
      drivenActivity,
      timeSec,
      'natural',
      undefined,
      action,
      1,
      emotion,
      resolvedMuscles,
      cameraMotion,
      loopProgress,
      blendFromAction,
      blendWeight,
      phonemeState,
      isSvgAvatar,
      faceRig,
      showRigGuides
    );
  }

  // Facial muscle & mood shading overlay + Phoneme Viseme Rig
  drawDigitalHumanFacialMuscleRig(
    ctx,
    emotion,
    resolvedMuscles,
    0,
    0,
    width,
    height - 24,
    timeSec,
    drivenActivity,
    phonemeState
  );

  // Live Pose Gesture Overlay on Mini Stage (with smooth Motion Blending cross-fade)
  drawBlendedDigitalHumanPoseOverlay(
    ctx,
    action,
    0,
    0,
    width,
    height - 24,
    timeSec,
    drivenActivity,
    activeTone,
    1,
    { blendFromAction, blendWeight }
  );

  // Action + Emotion pill badge top-left
  ctx.save();
  const poseLabel = fromActionTmpl ? `${fromActionTmpl.label}→${actionTmpl.label}` : actionTmpl.label;
  const label = emotion !== 'neutral' ? `${poseLabel}·${emotionPreset.label}` : poseLabel;
  const badgeW = Math.max(34, label.length * 9 + 12);
  ctx.fillStyle = 'rgba(9, 11, 16, 0.8)';
  ctx.strokeStyle = activeTone;
  ctx.lineWidth = 1;
  drawRoundedRect(ctx, 5, 5, badgeW, 15, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#f4f4f5';
  ctx.font = '700 8px "Plus Jakarta Sans", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 5 + badgeW / 2, 13);
  ctx.restore();

  // Voice wave strip at bottom
  ctx.save();
  ctx.fillStyle = 'rgba(9, 11, 15, 0.72)';
  ctx.fillRect(0, height - 24, width, 24);
  drawVoiceWaveBars(
    ctx,
    width / 2,
    height - 12,
    11,
    14,
    3,
    3,
    phonemeState.active ? getVisemeDisplayMeta(phonemeState.viseme).badgeColor : activeTone,
    drivenActivity * (0.85 + 0.25 * resolvedMuscles.jawOpenness),
    timeSec
  );
  ctx.restore();
}

export function captureClipSnapshotBase64(
  el: LoadedMediaElement | undefined,
  filter: ColorFilter,
  colorAdj?: ColorAdjustments
): string | null {
  if (!el) return null;
  try {
    const w = 270;
    const h = 480;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawCoverMedia(ctx, el, w, h, 'static', 0.5, filter, 1, 0, 1, 0, 0, 1, 0, colorAdj);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    const commaIdx = dataUrl.indexOf(',');
    return commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : null;
  } catch {
    return null;
  }
}

export function renderColorComparisonThumbnail(
  el: LoadedMediaElement | undefined,
  filter: ColorFilter,
  colorAdj?: ColorAdjustments
): string | null {
  if (!el) return null;
  try {
    const w = 180;
    const h = 240;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    drawCoverMedia(ctx, el, w, h, 'static', 0.5, filter, 1, 0, 1, 0, 0, 1, 0, colorAdj);
    return canvas.toDataURL('image/jpeg', 0.85);
  } catch {
    return null;
  }
}

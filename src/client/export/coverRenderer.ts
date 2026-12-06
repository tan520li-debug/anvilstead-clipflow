import type { MediaAsset, PlatformProjectState } from '../../types/studio';
import { renderTimelineFrame, type LoadedMediaElement } from '../../utils/canvasRenderer';

export type CoverAspectRatio = '9:16' | '3:4' | '4:5';
export type CoverLayoutPreset = 'viral-top' | 'magazine-center' | 'bottom-banner' | 'sticker-pop';

export interface CoverDesignConfig {
  aspectRatio: CoverAspectRatio;
  layout: CoverLayoutPreset;
  headline: string;
  badgeText: string;
  subline: string;
  accentColor: string;
  scrimOpacity: number; // 0..0.85
  frameTimeSec: number;
}

export function getCoverDimensions(
  aspectRatio: CoverAspectRatio,
  scale: 'preview' | 'export' = 'export'
): { width: number; height: number } {
  const width = scale === 'export' ? 1080 : 450;
  if (aspectRatio === '3:4') return { width, height: Math.round((width * 4) / 3) };
  if (aspectRatio === '4:5') return { width, height: Math.round((width * 5) / 4) };
  return { width, height: Math.round((width * 16) / 9) };
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 3): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const lines: string[] = [];
  let current = '';

  for (const char of trimmed) {
    if (char === '\n') {
      if (current) lines.push(current);
      current = '';
      if (lines.length >= maxLines) break;
      continue;
    }
    const candidate = current + char;
    if (ctx.measureText(candidate).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = char;
      if (lines.length >= maxLines) break;
    } else {
      current = candidate;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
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
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function renderCoverFrame(params: {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  project: PlatformProjectState;
  assetsMap: Map<string, MediaAsset>;
  mediaCache: Map<string, LoadedMediaElement>;
  config: CoverDesignConfig;
}): void {
  const { ctx, width, height, project, assetsMap, mediaCache, config } = params;

  // 1. Render base timeline frame cleanly without subtitles or viral UI clutter
  renderTimelineFrame({
    ctx,
    width,
    height,
    timeSec: config.frameTimeSec,
    clips: project.clips,
    subtitles: [],
    assetsMap,
    mediaCache,
    voiceoverCues: [],
    voiceoverEnabled: false,
    hideSubtitles: true,
    autoFrameExpand: project.autoFrameExpand ?? true,
    bpm: project.audio.bpm,
    copy: project.copy,
    viralPlugins: undefined,
  });

  const scrim = Math.max(0, Math.min(0.85, config.scrimOpacity));
  const padX = Math.round(width * 0.08);
  const headlineSize = Math.round(width * 0.095);
  const subSize = Math.round(width * 0.042);
  const badgeSize = Math.round(width * 0.036);
  const fontStack = '"PingFang SC", "Noto Sans SC", "Inter", system-ui, sans-serif';

  ctx.save();

  // 2. Layout-specific scrim gradient
  if (config.layout === 'viral-top') {
    const grad = ctx.createLinearGradient(0, 0, 0, height * 0.56);
    grad.addColorStop(0, `rgba(0,0,0,${Math.min(0.92, scrim + 0.2)})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height * 0.56);
  } else if (config.layout === 'bottom-banner') {
    const grad = ctx.createLinearGradient(0, height * 0.45, 0, height);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.92, scrim + 0.25)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, height * 0.45, width, height * 0.55);
  } else {
    ctx.fillStyle = `rgba(0,0,0,${scrim * 0.65})`;
    ctx.fillRect(0, 0, width, height);
  }

  // 3. Draw editorial typography
  const maxTextW = width - padX * 2;
  ctx.textBaseline = 'top';

  if (config.layout === 'viral-top') {
    let cursorY = Math.round(height * 0.1);
    if (config.badgeText.trim()) {
      ctx.font = `700 ${badgeSize}px ${fontStack}`;
      const badgeW = Math.min(maxTextW, ctx.measureText(config.badgeText.trim()).width + badgeSize * 1.4);
      const badgeH = Math.round(badgeSize * 1.65);
      const badgeX = (width - badgeW) / 2;
      ctx.fillStyle = config.accentColor;
      drawRoundedRect(ctx, badgeX, cursorY, badgeW, badgeH, badgeH * 0.22);
      ctx.fill();
      ctx.fillStyle = '#0B0D10';
      ctx.textAlign = 'center';
      ctx.fillText(config.badgeText.trim(), width / 2, cursorY + badgeSize * 0.32);
      cursorY += badgeH + Math.round(height * 0.022);
    }

    ctx.font = `900 ${headlineSize}px ${fontStack}`;
    ctx.textAlign = 'center';
    const lines = wrapLines(ctx, config.headline, maxTextW, 3);
    const lineH = Math.round(headlineSize * 1.2);
    for (const line of lines) {
      ctx.lineWidth = Math.max(4, Math.round(headlineSize * 0.12));
      ctx.strokeStyle = 'rgba(0,0,0,0.85)';
      ctx.lineJoin = 'round';
      ctx.strokeText(line, width / 2, cursorY);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, width / 2, cursorY);
      cursorY += lineH;
    }

    if (config.subline.trim()) {
      cursorY += Math.round(height * 0.012);
      ctx.font = `600 ${subSize}px ${fontStack}`;
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.fillText(config.subline.trim().slice(0, 32), width / 2, cursorY);
    }
  } else if (config.layout === 'magazine-center') {
    ctx.font = `900 ${Math.round(headlineSize * 1.06)}px ${fontStack}`;
    const lines = wrapLines(ctx, config.headline, maxTextW, 3);
    const lineH = Math.round(headlineSize * 1.24);
    const blockH = lines.length * lineH;
    const startY = Math.round((height - blockH) / 2);

    // Top rule
    ctx.strokeStyle = config.accentColor;
    ctx.lineWidth = Math.max(3, Math.round(width * 0.006));
    ctx.beginPath();
    ctx.moveTo(width * 0.36, startY - height * 0.045);
    ctx.lineTo(width * 0.64, startY - height * 0.045);
    ctx.stroke();

    if (config.badgeText.trim()) {
      ctx.font = `700 ${badgeSize}px ${fontStack}`;
      ctx.textAlign = 'center';
      ctx.fillStyle = config.accentColor;
      ctx.fillText(config.badgeText.trim(), width / 2, startY - height * 0.095);
    }

    ctx.font = `900 ${Math.round(headlineSize * 1.06)}px ${fontStack}`;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.75)';
    ctx.shadowBlur = Math.round(width * 0.03);
    lines.forEach((line, i) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, width / 2, startY + i * lineH);
    });
    ctx.shadowBlur = 0;

    if (config.subline.trim()) {
      ctx.font = `600 ${subSize}px ${fontStack}`;
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.fillText(config.subline.trim().slice(0, 32), width / 2, startY + blockH + height * 0.03);
    }
  } else if (config.layout === 'bottom-banner') {
    ctx.font = `900 ${headlineSize}px ${fontStack}`;
    const lines = wrapLines(ctx, config.headline, maxTextW, 3);
    const lineH = Math.round(headlineSize * 1.18);
    const bottomY = Math.round(height * 0.86);
    const startY = bottomY - lines.length * lineH - (config.subline.trim() ? subSize * 1.8 : 0);

    // Left accent vertical bar
    ctx.fillStyle = config.accentColor;
    ctx.fillRect(padX, startY, Math.max(6, Math.round(width * 0.012)), lines.length * lineH);

    if (config.badgeText.trim()) {
      ctx.font = `700 ${badgeSize}px ${fontStack}`;
      ctx.textAlign = 'left';
      ctx.fillStyle = config.accentColor;
      ctx.fillText(config.badgeText.trim(), padX, startY - badgeSize * 1.6);
    }

    ctx.font = `900 ${headlineSize}px ${fontStack}`;
    ctx.textAlign = 'left';
    const textX = padX + Math.round(width * 0.032);
    lines.forEach((line, i) => {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(line, textX, startY + i * lineH);
    });

    if (config.subline.trim()) {
      ctx.font = `500 ${subSize}px ${fontStack}`;
      ctx.fillStyle = 'rgba(255,255,255,0.82)';
      ctx.fillText(config.subline.trim().slice(0, 36), textX, startY + lines.length * lineH + subSize * 0.45);
    }
  } else {
    // sticker-pop
    ctx.font = `900 ${Math.round(headlineSize * 0.92)}px ${fontStack}`;
    const lines = wrapLines(ctx, config.headline, maxTextW * 0.9, 3);
    const lineH = Math.round(headlineSize * 1.15);
    let cursorY = Math.round(height * 0.58);

    if (config.badgeText.trim()) {
      ctx.font = `800 ${badgeSize}px ${fontStack}`;
      const bw = Math.min(maxTextW, ctx.measureText(config.badgeText.trim()).width + badgeSize * 1.2);
      const bh = Math.round(badgeSize * 1.6);
      ctx.fillStyle = '#11141B';
      drawRoundedRect(ctx, padX, cursorY - bh - 12, bw, bh, 12);
      ctx.fill();
      ctx.strokeStyle = config.accentColor;
      ctx.lineWidth = Math.max(2, Math.round(width * 0.004));
      ctx.stroke();
      ctx.fillStyle = config.accentColor;
      ctx.textAlign = 'left';
      ctx.fillText(config.badgeText.trim(), padX + badgeSize * 0.6, cursorY - bh - 12 + badgeSize * 0.3);
    }

    ctx.font = `900 ${Math.round(headlineSize * 0.92)}px ${fontStack}`;
    ctx.textAlign = 'left';
    lines.forEach((line, i) => {
      const w = Math.min(maxTextW, ctx.measureText(line).width + headlineSize * 0.6);
      const h = Math.round(headlineSize * 1.08);
      ctx.fillStyle = i === 0 ? config.accentColor : '#FFFFFF';
      drawRoundedRect(ctx, padX, cursorY, w, h, 14);
      ctx.fill();
      ctx.fillStyle = '#0B0D10';
      ctx.fillText(line, padX + headlineSize * 0.3, cursorY + headlineSize * 0.1);
      cursorY += lineH + 6;
    });
  }

  ctx.restore();
}

export async function renderCoverToPngBytes(params: {
  project: PlatformProjectState;
  assetsMap: Map<string, MediaAsset>;
  mediaCache: Map<string, LoadedMediaElement>;
  config: CoverDesignConfig;
}): Promise<Uint8Array> {
  const { width, height } = getCoverDimensions(params.config.aspectRatio, 'export');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8Array(0);

  renderCoverFrame({
    ctx,
    width,
    height,
    project: params.project,
    assetsMap: params.assetsMap,
    mediaCache: params.mediaCache,
    config: params.config,
  });

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), 'image/png')
  );
  if (!blob) return new Uint8Array(0);
  const buf = await blob.arrayBuffer();
  return new Uint8Array(buf);
}

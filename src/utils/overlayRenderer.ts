import type {
  ChromaKeyConfig,
  OverlayItem,
  PortraitBeautyConfig,
} from '../types/studio';
import type { LoadedMediaElement } from './canvasRenderer';
import { computeEntranceAnimation } from './jianyingProEngine';

let chromaCanvas: HTMLCanvasElement | null = null;
let chromaCtx: CanvasRenderingContext2D | null = null;

function ensureChromaScratch(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  const targetW = Math.max(64, Math.min(480, Math.round(w)));
  const targetH = Math.max(64, Math.min(480, Math.round(h)));
  if (!chromaCanvas) {
    chromaCanvas = document.createElement('canvas');
    chromaCtx = chromaCanvas.getContext('2d', { willReadFrequently: true });
  }
  if (!chromaCtx) return null;
  if (chromaCanvas.width !== targetW || chromaCanvas.height !== targetH) {
    chromaCanvas.width = targetW;
    chromaCanvas.height = targetH;
  }
  return { canvas: chromaCanvas, ctx: chromaCtx };
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return [0, 177, 64];
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * Applies real-time green/blue-screen chroma keying on the current canvas content
 * and composites a clean studio replacement background behind the keyed foreground.
 */
export function applyChromaKeyPass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: ChromaKeyConfig
) {
  if (!config.enabled) return;
  const scale = Math.min(1, 360 / Math.max(width, height));
  const sw = Math.max(64, Math.round(width * scale));
  const sh = Math.max(64, Math.round(height * scale));
  const scratch = ensureChromaScratch(sw, sh);
  if (!scratch) return;

  try {
    scratch.ctx.clearRect(0, 0, sw, sh);
    scratch.ctx.drawImage(ctx.canvas, 0, 0, width, height, 0, 0, sw, sh);
    const imgData = scratch.ctx.getImageData(0, 0, sw, sh);
    const data = imgData.data;

    const [kr, kg, kb] = parseHexRgb(config.color || '#00b140');
    const sim = Math.max(0.05, Math.min(0.65, config.similarity ?? 0.28)) * 442;
    const smooth = Math.max(0.02, Math.min(0.35, config.smoothness ?? 0.12)) * 442;

    for (let i = 0; i < data.length; i += 4) {
      const dr = data[i] - kr;
      const dg = data[i + 1] - kg;
      const db = data[i + 2] - kb;
      const dist = Math.sqrt(dr * dr + dg * dg + db * db);
      if (dist < sim) {
        data[i + 3] = 0;
      } else if (dist < sim + smooth) {
        const factor = (dist - sim) / smooth;
        data[i + 3] = Math.round(data[i + 3] * factor);
      }
    }
    scratch.ctx.putImageData(imgData, 0, 0);

    // Paint replacement background then composite keyed subject cleanly on top
    ctx.save();
    ctx.clearRect(0, 0, width, height);
    const mode = config.replaceBgMode ?? 'gradient';
    const bgHex = config.replaceBgColor || '#131926';
    if (mode === 'solid') {
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, width, height);
    } else if (mode === 'gradient') {
      const grad = ctx.createLinearGradient(0, 0, width, height);
      grad.addColorStop(0, bgHex);
      grad.addColorStop(0.55, '#1e1b4b');
      grad.addColorStop(1, '#090b10');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
    ctx.drawImage(scratch.canvas, 0, 0, sw, sh, 0, 0, width, height);
    ctx.restore();
  } catch {
    // Ignore CORS-tainted cross-origin images safely
  }
}

/**
 * Applies soft-glow skin smoothing, brightening, and warm rosy portrait beauty pass.
 */
export function applyPortraitBeautyPass(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  beauty: PortraitBeautyConfig
) {
  if (!beauty.enabled) return;
  const smooth = Math.max(0, Math.min(1, beauty.smooth ?? 0.5));
  const brighten = Math.max(0, Math.min(1, beauty.brighten ?? 0.35));
  const rosy = Math.max(0, Math.min(1, beauty.rosy ?? 0.25));

  if (smooth > 0.03) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = smooth * 0.24;
    ctx.filter = `blur(${(3 + smooth * 7).toFixed(1)}px) brightness(${(1 + brighten * 0.14).toFixed(2)})`;
    ctx.drawImage(ctx.canvas, 0, 0, width, height);
    ctx.restore();
  }

  if (brighten > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    ctx.fillStyle = `rgba(255, 250, 245, ${(brighten * 0.26).toFixed(3)})`;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  if (rosy > 0.02) {
    ctx.save();
    ctx.globalCompositeOperation = 'soft-light';
    const grad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      width * 0.08,
      width * 0.5,
      height * 0.45,
      Math.max(width, height) * 0.65
    );
    grad.addColorStop(0, `rgba(255, 168, 178, ${(rosy * 0.32).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(255, 168, 178, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Renders active stickers, fancy title cards, and custom PiP / Watermark overlays
 * identically in both live preview and exported video frames.
 */
export function drawOverlays(params: {
  ctx: CanvasRenderingContext2D;
  overlays: OverlayItem[] | undefined;
  mediaCache: Map<string, LoadedMediaElement>;
  width: number;
  height: number;
  timeSec: number;
}) {
  const { ctx, overlays, mediaCache, width, height, timeSec } = params;
  if (!overlays || overlays.length === 0) return;

  const minSide = Math.min(width, height);

  for (const item of overlays) {
    if (timeSec < item.startTime || timeSec > item.startTime + item.duration) continue;
    const elapsed = timeSec - item.startTime;
    const anim = computeEntranceAnimation(item.animation ?? 'pop', elapsed, item.duration);

    const cx = width * (Math.max(5, Math.min(95, item.x)) / 100);
    const cy = height * (Math.max(5, Math.min(95, item.y)) / 100 + anim.offsetYRatio);
    const scale = Math.max(0.25, Math.min(2.8, item.scale || 1)) * anim.scale;
    const rotRad = ((item.rotation ?? 0) * Math.PI) / 180;
    const baseOpacity = Math.max(0.05, Math.min(1, item.opacity ?? 1));

    ctx.save();
    ctx.globalAlpha = baseOpacity * anim.alpha;
    ctx.translate(cx, cy);
    if (rotRad !== 0) ctx.rotate(rotRad);
    ctx.scale(scale, scale);

    if (item.kind === 'pip' && item.assetId) {
      const el = mediaCache.get(item.assetId);
      const drawable =
        el instanceof HTMLVideoElement
          ? el.readyState >= 2 && el.videoWidth > 0
          : Boolean(el && el.complete && el.naturalWidth > 0);
      if (el && drawable) {
        const natW = el instanceof HTMLVideoElement ? el.videoWidth || 320 : el.naturalWidth || 320;
        const natH = el instanceof HTMLVideoElement ? el.videoHeight || 320 : el.naturalHeight || 320;
        const maxBox = minSide * 0.34;
        const aspect = natW / Math.max(1, natH);
        const boxW = aspect >= 1 ? maxBox : maxBox * aspect;
        const boxH = aspect >= 1 ? maxBox / aspect : maxBox;
        const mask = item.maskShape ?? 'rounded';

        ctx.save();
        if (mask === 'circle') {
          const r = Math.min(boxW, boxH) / 2;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.closePath();
        } else if (mask === 'pill') {
          drawRoundedRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, Math.min(boxW, boxH) / 2);
        } else if (mask === 'rounded') {
          drawRoundedRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, Math.round(minSide * 0.028));
        } else {
          ctx.beginPath();
          ctx.rect(-boxW / 2, -boxH / 2, boxW, boxH);
        }
        ctx.clip();
        ctx.drawImage(el, -boxW / 2, -boxH / 2, boxW, boxH);
        ctx.restore();

        const bw = item.borderWidth ?? 2;
        if (bw > 0) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
          ctx.lineWidth = Math.max(1, (bw * minSide) / 540);
          if (mask === 'circle') {
            ctx.beginPath();
            ctx.arc(0, 0, Math.min(boxW, boxH) / 2, 0, Math.PI * 2);
            ctx.stroke();
          } else {
            const rad =
              mask === 'pill'
                ? Math.min(boxW, boxH) / 2
                : mask === 'rounded'
                  ? Math.round(minSide * 0.028)
                  : 0;
            drawRoundedRectPath(ctx, -boxW / 2, -boxH / 2, boxW, boxH, rad);
            ctx.stroke();
          }
        }
      }
    } else if (item.kind === 'sticker') {
      const label = (item.text || item.label || '🔥').trim();
      const fontSize = Math.round(minSide * 0.054);
      ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tw = ctx.measureText(label).width;
      const padX = fontSize * 0.65;
      const padY = fontSize * 0.38;
      const bw = tw + padX * 2;
      const bh = fontSize + padY * 1.6;

      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(18, 22, 32, 0.86)';
      drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
      ctx.fill();

      ctx.lineWidth = Math.max(2, minSide * 0.004);
      ctx.strokeStyle = '#FB7185';
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, 0, 1);
    } else if (item.kind === 'fancy-text') {
      const fullText = (item.text || item.label || '爆款花字标题').trim();
      const chars = Array.from(fullText);
      const visibleCount = Math.max(1, Math.ceil(chars.length * anim.revealRatio));
      const text = chars.slice(0, visibleCount).join('');
      const fontSize = Math.round(minSide * 0.072);
      ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const style = item.fancyStyle ?? 'neon-pink';
      const tw = ctx.measureText(text).width;

      if (style === 'neon-pink') {
        ctx.shadowColor = '#EC4899';
        ctx.shadowBlur = Math.round(fontSize * 0.55);
        ctx.lineWidth = Math.max(4, fontSize * 0.14);
        ctx.lineJoin = 'round';
        ctx.strokeStyle = '#500724';
        ctx.strokeText(text, 0, 0);
        ctx.fillStyle = '#FDF2F8';
        ctx.fillText(text, 0, 0);
      } else if (style === 'gold-3d') {
        ctx.fillStyle = '#78350F';
        ctx.fillText(text, fontSize * 0.07, fontSize * 0.08);
        const grad = ctx.createLinearGradient(0, -fontSize / 2, 0, fontSize / 2);
        grad.addColorStop(0, '#FEF08A');
        grad.addColorStop(0.5, '#F59E0B');
        grad.addColorStop(1, '#B45309');
        ctx.lineWidth = Math.max(3, fontSize * 0.1);
        ctx.strokeStyle = '#18181B';
        ctx.strokeText(text, 0, 0);
        ctx.fillStyle = grad;
        ctx.fillText(text, 0, 0);
      } else if (style === 'comic-pop') {
        const padX = fontSize * 0.55;
        const padY = fontSize * 0.34;
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 1.8;
        ctx.fillStyle = '#09090B';
        drawRoundedRectPath(ctx, -bw / 2 + 5, -bh / 2 + 5, bw, bh, 12);
        ctx.fill();
        ctx.fillStyle = '#FACC15';
        ctx.strokeStyle = '#09090B';
        ctx.lineWidth = Math.max(3, fontSize * 0.09);
        drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 12);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#09090B';
        ctx.fillText(text, 0, 1);
      } else if (style === 'glass-card') {
        const padX = fontSize * 0.65;
        const padY = fontSize * 0.38;
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 1.8;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
        ctx.lineWidth = Math.max(1.5, fontSize * 0.04);
        drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 14);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#F8FAFC';
        ctx.fillText(text, 0, 1);
      } else {
        // red-stamp
        const padX = fontSize * 0.5;
        const padY = fontSize * 0.3;
        const bw = tw + padX * 2;
        const bh = fontSize + padY * 1.7;
        ctx.fillStyle = '#E11D48';
        ctx.strokeStyle = '#FFE4E6';
        ctx.lineWidth = Math.max(2.5, fontSize * 0.07);
        drawRoundedRectPath(ctx, -bw / 2, -bh / 2, bw, bh, 8);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(text, 0, 1);
      }
    }

    ctx.restore();
  }
}

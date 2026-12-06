import type {
  PlatformCopy,
  ViralPluginsConfig,
  VisualEffectType,
} from '../types/studio';

function drawRoundRect(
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

/**
 * Computes subtle extra scale / camera shake offsets for motion-based clip visual effects
 * (`beat-pulse` and `kinetic-shake`) before drawing the video/image frame.
 */
export function computeVisualEffectTransform(
  effect: VisualEffectType | undefined,
  intensity: number,
  timeSec: number,
  bpm: number,
  width: number,
  height: number
): { extraScale: number; offsetX: number; offsetY: number; rotationRad: number } {
  if (!effect || effect === 'none') {
    return { extraScale: 1, offsetX: 0, offsetY: 0, rotationRad: 0 };
  }
  const amp = Math.max(0.2, Math.min(1, intensity));
  const safeBpm = Math.max(70, Math.min(180, bpm || 120));

  if (effect === 'beat-pulse') {
    const beatPeriod = 60 / safeBpm;
    const phase = (timeSec % beatPeriod) / beatPeriod;
    const kick = Math.pow(Math.max(0, 1 - phase * 2.8), 2);
    return {
      extraScale: 1 + kick * 0.055 * amp,
      offsetX: 0,
      offsetY: 0,
      rotationRad: 0,
    };
  }

  if (effect === 'kinetic-shake') {
    const t = timeSec * 1.4;
    const dx =
      (Math.sin(t * 7.3) * 0.55 + Math.cos(t * 13.7) * 0.45) * width * 0.011 * amp;
    const dy =
      (Math.cos(t * 6.1) * 0.55 + Math.sin(t * 11.9) * 0.45) * height * 0.01 * amp;
    const rot = Math.sin(t * 4.7) * 0.012 * amp;
    return {
      extraScale: 1.045 + 0.02 * amp,
      offsetX: dx,
      offsetY: dy,
      rotationRad: rot,
    };
  }

  return { extraScale: 1, offsetX: 0, offsetY: 0, rotationRad: 0 };
}

/**
 * Renders per-clip atmospheric/stylistic visual effects directly on the 2D Canvas.
 */
export function drawClipVisualEffect(
  ctx: CanvasRenderingContext2D,
  effect: VisualEffectType | undefined,
  intensity: number,
  width: number,
  height: number,
  timeSec: number,
  bpm: number
) {
  if (!effect || effect === 'none') return;
  const amp = Math.max(0.2, Math.min(1, intensity));
  const safeBpm = Math.max(70, Math.min(180, bpm || 120));

  ctx.save();

  if (effect === 'beat-pulse') {
    const beatPeriod = 60 / safeBpm;
    const phase = (timeSec % beatPeriod) / beatPeriod;
    const flash = Math.pow(Math.max(0, 1 - phase * 3.2), 2);
    if (flash > 0.01) {
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.46,
        width * 0.1,
        width * 0.5,
        height * 0.5,
        Math.hypot(width, height) * 0.65
      );
      grad.addColorStop(0, `rgba(255, 245, 235, ${0.18 * flash * amp})`);
      grad.addColorStop(0.65, `rgba(244, 63, 94, ${0.1 * flash * amp})`);
      grad.addColorStop(1, `rgba(244, 63, 94, ${0.22 * flash * amp})`);
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }
  } else if (effect === 'film-grain') {
    // Warm vintage tint + organic cinema vignette + deterministic fine grain specks
    ctx.fillStyle = `rgba(255, 200, 130, ${0.07 * amp})`;
    ctx.fillRect(0, 0, width, height);

    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      Math.min(width, height) * 0.28,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.62
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, `rgba(18, 12, 8, ${0.44 * amp})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    const frameSeed = Math.floor(timeSec * 18);
    const speckCount = Math.round(110 * amp);
    for (let i = 0; i < speckCount; i++) {
      const h1 = Math.sin((i + 1) * 12.9898 + frameSeed * 78.233) * 43758.5453;
      const h2 = Math.sin((i + 1) * 93.989 + frameSeed * 37.719) * 24634.6345;
      const rx = h1 - Math.floor(h1);
      const ry = h2 - Math.floor(h2);
      const bright = i % 3 === 0;
      ctx.fillStyle = bright
        ? `rgba(255, 244, 224, ${0.11 * amp})`
        : `rgba(12, 10, 8, ${0.14 * amp})`;
      const sz = Math.max(1, width * 0.0022);
      ctx.fillRect(rx * width, ry * height, sz, sz);
    }

    // Subtle vertical hair scratch occasionally
    if (frameSeed % 5 === 0) {
      const sx = ((Math.sin(frameSeed * 19.7) * 0.5 + 0.5) * 0.8 + 0.1) * width;
      ctx.strokeStyle = `rgba(255, 240, 210, ${0.08 * amp})`;
      ctx.lineWidth = Math.max(1, width * 0.0012);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx + 2, height);
      ctx.stroke();
    }
  } else if (effect === 'vhs-retro') {
    // Horizontal scanlines
    const step = Math.max(3, Math.round(height / 150));
    ctx.fillStyle = `rgba(0, 0, 0, ${0.14 * amp})`;
    for (let y = 0; y < height; y += step * 2) {
      ctx.fillRect(0, y, width, Math.max(1, step * 0.55));
    }

    // Drifting tape tracking bar
    const trackY = ((timeSec * 0.19) % 1.2 - 0.1) * height;
    const barH = height * 0.055;
    const trackGrad = ctx.createLinearGradient(0, trackY, 0, trackY + barH);
    trackGrad.addColorStop(0, 'rgba(255,255,255,0)');
    trackGrad.addColorStop(0.5, `rgba(180, 235, 255, ${0.12 * amp})`);
    trackGrad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = trackGrad;
    ctx.fillRect(0, trackY, width, barH);

    // Subtle cyan/magenta edge color bleed
    ctx.globalCompositeOperation = 'screen';
    const edgeGrad = ctx.createLinearGradient(0, 0, width, 0);
    edgeGrad.addColorStop(0, `rgba(0, 220, 255, ${0.14 * amp})`);
    edgeGrad.addColorStop(0.12, 'rgba(0, 220, 255, 0)');
    edgeGrad.addColorStop(0.88, 'rgba(255, 40, 120, 0)');
    edgeGrad.addColorStop(1, `rgba(255, 40, 120, ${0.14 * amp})`);
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'light-leak-glow') {
    ctx.globalCompositeOperation = 'screen';
    const driftA = 0.12 + 0.18 * Math.sin(timeSec * 0.9);
    const driftB = 0.78 + 0.14 * Math.cos(timeSec * 0.7);
    const pulse = 0.75 + 0.25 * Math.sin(timeSec * 1.9);

    const g1 = ctx.createRadialGradient(
      width * driftA,
      height * 0.18,
      0,
      width * driftA,
      height * 0.18,
      width * 0.85
    );
    g1.addColorStop(0, `rgba(255, 165, 65, ${0.42 * amp * pulse})`);
    g1.addColorStop(0.45, `rgba(255, 92, 110, ${0.22 * amp * pulse})`);
    g1.addColorStop(1, 'rgba(255, 92, 110, 0)');
    ctx.fillStyle = g1;
    ctx.fillRect(0, 0, width, height);

    const g2 = ctx.createRadialGradient(
      width * driftB,
      height * 0.82,
      0,
      width * driftB,
      height * 0.82,
      width * 0.7
    );
    g2.addColorStop(0, `rgba(255, 220, 130, ${0.28 * amp})`);
    g2.addColorStop(0.5, `rgba(255, 130, 70, ${0.12 * amp})`);
    g2.addColorStop(1, 'rgba(255, 130, 70, 0)');
    ctx.fillStyle = g2;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'dreamy-bloom') {
    ctx.globalCompositeOperation = 'screen';
    const bloom = ctx.createRadialGradient(
      width * 0.5,
      height * 0.42,
      width * 0.05,
      width * 0.5,
      height * 0.45,
      Math.hypot(width, height) * 0.65
    );
    bloom.addColorStop(0, `rgba(255, 236, 248, ${0.2 * amp})`);
    bloom.addColorStop(0.5, `rgba(232, 200, 255, ${0.12 * amp})`);
    bloom.addColorStop(1, 'rgba(180, 140, 220, 0)');
    ctx.fillStyle = bloom;
    ctx.fillRect(0, 0, width, height);

    // Soft pastel mist border
    ctx.globalCompositeOperation = 'source-over';
    const mist = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.3,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.62
    );
    mist.addColorStop(0, 'rgba(255,255,255,0)');
    mist.addColorStop(1, `rgba(255, 238, 248, ${0.14 * amp})`);
    ctx.fillStyle = mist;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'sparkle-dust') {
    ctx.globalCompositeOperation = 'screen';
    const count = 20;
    for (let i = 0; i < count; i++) {
      const seed = i * 1.6180339;
      const baseX = (Math.sin(seed * 17.3) * 0.5 + 0.5) * width;
      const baseY = (((Math.cos(seed * 11.7) * 0.5 + 0.5) - timeSec * (0.04 + (i % 4) * 0.015)) % 1 + 1) % 1;
      const x = baseX + Math.sin(timeSec * 1.4 + i) * width * 0.025;
      const y = baseY * height;
      const twinkle = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * (2.6 + (i % 5) * 0.7) + i * 2.1), 2);
      const radius = (width * (0.005 + (i % 4) * 0.0038)) * (0.7 + 0.5 * twinkle);
      const alpha = twinkle * amp * 0.75;

      const grad = ctx.createRadialGradient(x, y, 0, x, y, radius * 2.4);
      grad.addColorStop(0, `rgba(255, 250, 220, ${alpha})`);
      grad.addColorStop(0.45, `rgba(255, 210, 140, ${alpha * 0.45})`);
      grad.addColorStop(1, 'rgba(255, 210, 140, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(x, y, radius * 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Tiny 4-point star cross on brighter sparkles
      if (i % 3 === 0 && twinkle > 0.65) {
        ctx.strokeStyle = `rgba(255, 255, 240, ${alpha * 0.8})`;
        ctx.lineWidth = Math.max(1, width * 0.0014);
        const arm = radius * 2.1;
        ctx.beginPath();
        ctx.moveTo(x - arm, y);
        ctx.lineTo(x + arm, y);
        ctx.moveTo(x, y - arm);
        ctx.lineTo(x, y + arm);
        ctx.stroke();
      }
    }
  } else if (effect === 'vignette-cinema') {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      Math.min(width, height) * 0.22,
      width * 0.5,
      height * 0.5,
      Math.hypot(width, height) * 0.6
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.65, `rgba(4, 6, 10, ${0.22 * amp})`);
    vig.addColorStop(1, `rgba(2, 3, 6, ${0.72 * amp})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  } else if (effect === 'chromatic-edge') {
    ctx.globalCompositeOperation = 'screen';
    const shimmer = 0.78 + 0.22 * Math.sin(timeSec * 5.2);
    const leftGrad = ctx.createLinearGradient(0, 0, width * 0.22, 0);
    leftGrad.addColorStop(0, `rgba(34, 211, 238, ${0.32 * amp * shimmer})`);
    leftGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(0, 0, width * 0.24, height);

    const rightGrad = ctx.createLinearGradient(width, 0, width * 0.78, 0);
    rightGrad.addColorStop(0, `rgba(244, 63, 94, ${0.32 * amp * shimmer})`);
    rightGrad.addColorStop(1, 'rgba(244, 63, 94, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(width * 0.76, 0, width * 0.24, height);
  }

  ctx.restore();
}

export interface ViralPluginsRenderContext {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  timeSec: number;
  totalDuration: number;
  clipIndex: number;
  clipCount: number;
  clipLabel: string;
  bpm: number;
  voiceActivity: number;
  copy?: PlatformCopy;
  config?: ViralPluginsConfig;
}

function formatRecTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const frames = Math.floor((safe % 1) * 30);
  return `00:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/**
 * Renders all enabled viral short-video plugins onto the active Canvas frame
 * (shared identically by Live Preview, Matrix View, and MP4/WebM Export).
 */
export function drawViralPluginsOverlay({
  ctx,
  width,
  height,
  timeSec,
  totalDuration,
  clipIndex,
  clipCount,
  clipLabel,
  bpm,
  voiceActivity,
  copy,
  config,
}: ViralPluginsRenderContext) {
  if (!config) return;
  const safeTotal = Math.max(0.5, totalDuration);
  const overallProgress = Math.max(0, Math.min(1, timeSec / safeTotal));
  const topLetterboxH = config.cinemaLetterbox?.enabled
    ? config.cinemaLetterbox.ratio === '2.35:1'
      ? Math.round(height * 0.088)
      : Math.round(height * 0.05)
    : 0;

  // 1. Cinema Letterbox or Retro Film Gate
  if (config.cinemaLetterbox?.enabled) {
    ctx.save();
    if (config.cinemaLetterbox.ratio === '2.35:1') {
      const barH = Math.round(height * 0.088);
      ctx.fillStyle = '#050608';
      ctx.fillRect(0, 0, width, barH);
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fillRect(0, barH, width, 1);
      ctx.fillRect(0, height - barH - 1, width, 1);
    } else {
      const railW = Math.max(12, Math.round(width * 0.038));
      const capH = Math.max(10, Math.round(height * 0.025));
      ctx.fillStyle = 'rgba(8, 9, 12, 0.92)';
      ctx.fillRect(0, 0, railW, height);
      ctx.fillRect(width - railW, 0, railW, height);
      ctx.fillRect(0, 0, width, capH);
      ctx.fillRect(0, height - capH, width, capH);

      // Sprocket holes along film rails
      const holeW = Math.max(5, Math.round(railW * 0.45));
      const holeH = Math.max(8, Math.round(holeW * 1.45));
      const gap = Math.round(holeH * 2.1);
      const scrollOffset = (timeSec * 36) % gap;
      ctx.fillStyle = 'rgba(255, 245, 225, 0.22)';
      for (let y = -gap + scrollOffset; y < height + gap; y += gap) {
        drawRoundRect(ctx, (railW - holeW) / 2, y, holeW, holeH, 2);
        ctx.fill();
        drawRoundRect(ctx, width - railW + (railW - holeW) / 2, y, holeW, holeH, 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  // 2. REC Viewfinder HUD
  if (config.recViewfinder?.enabled) {
    ctx.save();
    const isCinema = config.recViewfinder.style === 'cinema-cam';
    const marginX = Math.round(width * 0.055);
    const marginY = Math.round(Math.max(height * 0.042, topLetterboxH + height * 0.018));
    const bracketLen = Math.round(width * 0.052);
    const lineW = Math.max(1.5, width * 0.0026);

    ctx.strokeStyle = isCinema ? 'rgba(255, 255, 255, 0.58)' : 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = lineW;

    // 4 framing corner L-brackets
    const bx1 = marginX;
    const by1 = marginY;
    const bx2 = width - marginX;
    const by2 = height - marginY;

    ctx.beginPath();
    // TL
    ctx.moveTo(bx1, by1 + bracketLen);
    ctx.lineTo(bx1, by1);
    ctx.lineTo(bx1 + bracketLen, by1);
    // TR
    ctx.moveTo(bx2 - bracketLen, by1);
    ctx.lineTo(bx2, by1);
    ctx.lineTo(bx2, by1 + bracketLen);
    // BL
    ctx.moveTo(bx1, by2 - bracketLen);
    ctx.lineTo(bx1, by2);
    ctx.lineTo(bx1 + bracketLen, by2);
    // BR
    ctx.moveTo(bx2 - bracketLen, by2);
    ctx.lineTo(bx2, by2);
    ctx.lineTo(bx2, by2 - bracketLen);
    ctx.stroke();

    // Blinking REC dot & label
    const blink = Math.floor(timeSec * 2) % 2 === 0;
    const fontSize = Math.max(11, Math.round(width * 0.026));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const recX = bx1 + Math.round(width * 0.024);
    const recY = by1 + Math.round(fontSize * 0.95);
    ctx.fillStyle = blink ? '#EF4444' : 'rgba(239, 68, 68, 0.35)';
    ctx.beginPath();
    ctx.arc(recX, recY, Math.max(3.5, fontSize * 0.3), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.7)';
    ctx.shadowBlur = 4;
    ctx.fillText(isCinema ? 'REC  RAW 4K' : 'REC', recX + fontSize * 0.65, recY + 0.5);

    // Bottom-left live timecode
    ctx.font = `600 ${Math.round(fontSize * 0.92)}px "JetBrains Mono", monospace`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.84)';
    ctx.fillText(formatRecTimecode(timeSec), bx1 + width * 0.02, by2 - fontSize * 0.85);

    // Bottom-right spec tag
    ctx.textAlign = 'right';
    ctx.fillText(
      isCinema ? '24P · ISO 400' : 'DV · SP 60FPS',
      bx2 - width * 0.02,
      by2 - fontSize * 0.85
    );
    ctx.restore();
  }

  // 3. Top Viral Hook Title Banner
  if (config.hookBanner?.enabled) {
    const dur = config.hookBanner.durationSec ?? 3.5;
    const shouldShow = dur <= 0 || timeSec <= dur;
    if (shouldShow) {
      const rawText =
        config.hookBanner.text?.trim() ||
        copy?.hookOpening?.trim() ||
        copy?.title?.trim() ||
        clipLabel;
      if (rawText) {
        const displayText = rawText.length > 26 ? `${rawText.slice(0, 25)}…` : rawText;
        let alpha = 1;
        if (timeSec < 0.25) alpha = timeSec / 0.25;
        else if (dur > 0 && timeSec > dur - 0.35) alpha = Math.max(0, (dur - timeSec) / 0.35);

        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
        const style = config.hookBanner.style;
        const fontSize = Math.max(14, Math.round(width * 0.036));
        ctx.font = `800 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
        const textW = Math.min(width * 0.82, ctx.measureText(displayText).width);
        const padX = Math.round(fontSize * 0.9);
        const boxW = Math.min(width * 0.9, textW + padX * 2);
        const boxH = Math.round(fontSize * 2.05);
        const x = (width - boxW) / 2;
        const baseTop = config.recViewfinder?.enabled
          ? Math.max(height * 0.115, topLetterboxH + height * 0.08)
          : Math.max(height * 0.068, topLetterboxH + height * 0.032);
        const slideOffset = timeSec < 0.25 ? (1 - timeSec / 0.25) * -14 : 0;
        const y = baseTop + slideOffset;

        if (style === 'douyin-hot') {
          const grad = ctx.createLinearGradient(x, y, x + boxW, y + boxH);
          grad.addColorStop(0, 'rgba(225, 29, 72, 0.95)');
          grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.94)');
          grad.addColorStop(1, 'rgba(245, 158, 11, 0.94)');
          ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
          ctx.shadowBlur = 14;
          ctx.fillStyle = grad;
          drawRoundRect(ctx, x, y, boxW, boxH, Math.round(boxH * 0.3));
          ctx.fill();

          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = Math.max(1.2, width * 0.0022);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayText, width / 2, y + boxH / 2 + 1, boxW - padX * 1.1);
        } else if (style === 'xhs-card') {
          ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
          ctx.shadowBlur = 12;
          ctx.fillStyle = 'rgba(255, 251, 245, 0.94)';
          drawRoundRect(ctx, x, y, boxW, boxH, Math.round(boxH * 0.28));
          ctx.fill();

          ctx.shadowBlur = 0;
          ctx.strokeStyle = 'rgba(244, 63, 94, 0.38)';
          ctx.lineWidth = Math.max(1.2, width * 0.0022);
          ctx.stroke();

          // Left accent bar
          ctx.fillStyle = '#E11D48';
          drawRoundRect(ctx, x + 8, y + boxH * 0.24, Math.max(3, width * 0.006), boxH * 0.52, 2);
          ctx.fill();

          ctx.fillStyle = '#18181B';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayText, width / 2 + 4, y + boxH / 2 + 0.5, boxW - padX * 1.4);
        } else {
          // cinema-minimal
          ctx.fillStyle = 'rgba(9, 11, 16, 0.62)';
          drawRoundRect(ctx, x, y, boxW, boxH, 6);
          ctx.fill();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#F4F4F5';
          ctx.font = `600 ${Math.round(fontSize * 0.9)}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(displayText, width / 2, y + boxH / 2 + 0.5, boxW - padX * 1.2);
        }
        ctx.restore();
      }
    }
  }

  // 4. Dynamic Chapter Counter Badge (e.g. "02 / 06 · 镜头名称")
  if (config.chapterBadge?.enabled && clipCount > 0) {
    ctx.save();
    const numStr = `${String(clipIndex + 1).padStart(2, '0')} / ${String(clipCount).padStart(2, '0')}`;
    const shortName = clipLabel.length > 10 ? `${clipLabel.slice(0, 9)}…` : clipLabel;
    const text = `${numStr}  ${shortName}`;
    const fontSize = Math.max(11, Math.round(width * 0.024));
    ctx.font = `600 ${fontSize}px "JetBrains Mono", "Noto Sans SC", sans-serif`;
    const textW = ctx.measureText(text).width;
    const padX = Math.round(fontSize * 0.75);
    const boxH = Math.round(fontSize * 1.78);
    const boxW = Math.min(width * 0.62, textW + padX * 2 + fontSize * 0.6);
    const x = Math.round(width * 0.042);
    const y = config.recViewfinder?.enabled
      ? Math.round(Math.max(height * 0.095, topLetterboxH + height * 0.068))
      : Math.round(Math.max(height * 0.032, topLetterboxH + height * 0.016));

    ctx.fillStyle = 'rgba(11, 13, 18, 0.68)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1;
    drawRoundRect(ctx, x, y, boxW, boxH, Math.round(boxH * 0.3));
    ctx.fill();
    ctx.stroke();

    // Accent live indicator dot
    ctx.fillStyle = '#FB7185';
    ctx.beginPath();
    ctx.arc(x + padX * 0.85, y + boxH / 2, Math.max(2.5, fontSize * 0.22), 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + padX * 1.45, y + boxH / 2 + 0.5, boxW - padX * 2);
    ctx.restore();
  }

  // 5. BPM / Voice-Reactive Audio Visualizer Bars
  if (config.audioVisualizer?.enabled) {
    ctx.save();
    const bars = 20;
    const barW = Math.max(3, Math.round(width * 0.012));
    const gap = Math.max(3, Math.round(width * 0.012));
    const totalW = bars * barW + (bars - 1) * gap;
    const startX = (width - totalW) / 2;
    const maxBarH = Math.round(height * 0.042);
    const baseY =
      config.audioVisualizer.position === 'top'
        ? Math.round(Math.max(height * 0.048, topLetterboxH + height * 0.02)) + maxBarH
        : height - Math.round(Math.max(height * 0.042, topLetterboxH + height * 0.024));

    const safeBpm = Math.max(70, Math.min(180, bpm || 120));
    const beatHz = safeBpm / 60;
    const energy = 0.52 + 0.48 * Math.max(voiceActivity, 0.35 + 0.35 * Math.abs(Math.sin(timeSec * Math.PI * beatHz)));

    for (let i = 0; i < bars; i++) {
      const centerDist = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
      const wave =
        0.5 +
        0.5 *
          Math.sin(timeSec * (5.5 + (i % 5) * 1.4) + i * 0.85) *
          Math.cos(timeSec * 3.1 - i * 0.42);
      const h = Math.max(4, maxBarH * (0.2 + 0.8 * wave * (0.45 + 0.55 * centerDist)) * energy);
      const bx = startX + i * (barW + gap);
      const by = baseY - h;

      const grad = ctx.createLinearGradient(bx, by, bx, baseY);
      grad.addColorStop(0, 'rgba(251, 113, 133, 0.92)');
      grad.addColorStop(0.6, 'rgba(251, 191, 36, 0.85)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 0.72)');
      ctx.fillStyle = grad;
      drawRoundRect(ctx, bx, by, barW, h, barW / 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Ending Follow / Save CTA Card (final 2.6 seconds)
  if (config.ctaEndCard?.enabled) {
    const remaining = safeTotal - timeSec;
    const windowSec = Math.min(2.6, safeTotal * 0.35);
    if (remaining <= windowSec && remaining >= 0) {
      const elapsedInCard = windowSec - remaining;
      const alpha = Math.min(1, elapsedInCard / 0.28);
      const slideY = (1 - Math.min(1, elapsedInCard / 0.32)) * 18;
      const ctaText =
        config.ctaEndCard.text?.trim() ||
        copy?.ctaText?.trim() ||
        '点赞 · 收藏 · 关注不迷路';

      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      const fontSize = Math.max(13, Math.round(width * 0.032));
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Noto Sans SC", sans-serif`;
      const textW = Math.min(width * 0.74, ctx.measureText(ctaText).width);
      const padX = Math.round(fontSize * 1.05);
      const boxW = Math.min(width * 0.88, textW + padX * 2 + fontSize * 1.2);
      const boxH = Math.round(fontSize * 2.2);
      const x = (width - boxW) / 2;
      const y = height * 0.78 - boxH / 2 + slideY;

      ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
      ctx.shadowBlur = 16;
      ctx.fillStyle = 'rgba(14, 17, 24, 0.86)';
      drawRoundRect(ctx, x, y, boxW, boxH, Math.round(boxH * 0.35));
      ctx.fill();

      ctx.shadowBlur = 0;
      const borderGrad = ctx.createLinearGradient(x, y, x + boxW, y);
      borderGrad.addColorStop(0, 'rgba(244, 63, 94, 0.85)');
      borderGrad.addColorStop(1, 'rgba(251, 191, 36, 0.85)');
      ctx.strokeStyle = borderGrad;
      ctx.lineWidth = Math.max(1.5, width * 0.0028);
      ctx.stroke();

      // Pulsing heart/star dot on left
      const pulse = 1 + 0.16 * Math.sin(timeSec * 8);
      const dotX = x + padX * 0.85;
      const dotY = y + boxH / 2;
      ctx.fillStyle = '#F43F5E';
      ctx.beginPath();
      ctx.arc(dotX, dotY, Math.max(4, fontSize * 0.28) * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ctaText, width / 2 + fontSize * 0.4, y + boxH / 2 + 0.5, boxW - padX * 1.8);
      ctx.restore();
    }
  }

  // 7. Completion Progress Bar (top or bottom edge)
  if (config.progressBar?.enabled) {
    ctx.save();
    const barH = Math.max(4, Math.round(height * 0.0068));
    const y = config.progressBar.position === 'top' ? 0 : height - barH;
    const fillW = width * overallProgress;

    ctx.fillStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.fillRect(0, y, width, barH);

    const colorMap: Record<'rose' | 'amber' | 'cyan' | 'white', [string, string]> = {
      rose: ['#F43F5E', '#FB7185'],
      amber: ['#F59E0B', '#FDE047'],
      cyan: ['#06B6D4', '#67E8F9'],
      white: ['#E4E4E7', '#FFFFFF'],
    };
    const [c1, c2] = colorMap[config.progressBar.color] ?? colorMap.rose;
    const grad = ctx.createLinearGradient(0, y, Math.max(1, fillW), y);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, y, fillW, barH);

    // Bright leading tip dot
    if (fillW > 2) {
      ctx.fillStyle = '#FFFFFF';
      ctx.shadowColor = c2;
      ctx.shadowBlur = 8;
      ctx.beginPath();
      ctx.arc(fillW, y + barH / 2, barH * 0.72, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

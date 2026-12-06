import type {
  DigitalHumanActionId,
  DigitalHumanEmotionId,
  DigitalHumanFaceRig,
  DigitalHumanFacialMuscles,
  DigitalHumanVisemeClass,
} from '../types/studio';
import { clampFacialMuscles, getDigitalHumanEmotionPreset } from './digitalHumanAssets';

export interface SampledLipStateInput {
  active: boolean;
  viseme: DigitalHumanVisemeClass;
  jawOpen: number;
  mouthWidth: number;
  pucker: number;
}

export interface LifelikeExpressionState {
  blink: number; // 0 (open) .. 1 (closed)
  eyeSquint: number; // 0 .. 1
  eyeWiden: number; // 0 .. 0.45
  browLiftLeft: number; // -1 .. 1.2
  browLiftRight: number; // -1 .. 1.2
  smile: number; // -0.6 .. 1.0
  gazeX: number; // -1 .. 1
  gazeY: number; // -1 .. 1
  jawOpen: number; // 0 .. 1
  mouthWidth: number; // 0.68 .. 1.35
  pucker: number; // 0 .. 1
  viseme: DigitalHumanVisemeClass;
  breathPhase: number; // 0 .. 1
  speechEmphasis: number; // 0 .. 1
}

export interface OrganicPoseKinematics {
  torsoScaleX: number;
  torsoScaleY: number;
  torsoShiftY: number;
  headScale: number;
  headScaleY: number;
  headTiltRad: number;
  headShiftX: number;
  headBobY: number;
  headYawRatio: number; // -1 .. 1 subtle horizontal perspective parallax
}

export interface SampledFacePalette {
  upperLidSkin: string;
  lowerLidSkin: string;
  cheekSkin: string;
  skinShadow: string;
  lipTone: string;
  lipHighlight: string;
  browTone: string;
  hasGlasses: boolean;
}

export const DEFAULT_SVG_FACE_RIG: DigitalHumanFaceRig = {
  leftEye: { x: 0.422, y: 0.356 },
  rightEye: { x: 0.578, y: 0.356 },
  mouth: { x: 0.5, y: 0.458 },
  mouthWidth: 0.102,
  chinY: 0.544,
  faceWidth: 0.304,
  source: 'preset',
};

export const DEFAULT_PHOTO_FACE_RIG: DigitalHumanFaceRig = {
  leftEye: { x: 0.43, y: 0.345 },
  rightEye: { x: 0.57, y: 0.345 },
  mouth: { x: 0.5, y: 0.478 },
  mouthWidth: 0.132,
  chinY: 0.585,
  faceWidth: 0.35,
  source: 'default',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function normalizeFaceRig(
  rig: Partial<DigitalHumanFaceRig> | undefined,
  isSvgAvatar: boolean,
): DigitalHumanFaceRig {
  const base = isSvgAvatar ? DEFAULT_SVG_FACE_RIG : DEFAULT_PHOTO_FACE_RIG;
  if (!rig) return { ...base, leftEye: { ...base.leftEye }, rightEye: { ...base.rightEye }, mouth: { ...base.mouth } };

  const lx = clamp(Number(rig.leftEye?.x ?? base.leftEye.x), 0.12, 0.82);
  const ly = clamp(Number(rig.leftEye?.y ?? base.leftEye.y), 0.08, 0.72);
  const rx = clamp(Number(rig.rightEye?.x ?? base.rightEye.x), 0.18, 0.88);
  const ry = clamp(Number(rig.rightEye?.y ?? base.rightEye.y), 0.08, 0.72);
  const leftEye = lx <= rx ? { x: lx, y: ly } : { x: rx, y: ry };
  const rightEye = lx <= rx ? { x: rx, y: ry } : { x: lx, y: ly };

  const eyeDist = Math.max(0.06, Math.hypot(rightEye.x - leftEye.x, rightEye.y - leftEye.y));
  const avgEyeY = (leftEye.y + rightEye.y) * 0.5;
  const mx = clamp(Number(rig.mouth?.x ?? (leftEye.x + rightEye.x) * 0.5), 0.14, 0.86);
  const my = clamp(
    Number(rig.mouth?.y ?? avgEyeY + eyeDist * 0.82),
    Math.min(0.86, avgEyeY + eyeDist * 0.42),
    0.88,
  );
  const mouthWidth = clamp(Number(rig.mouthWidth ?? eyeDist * 0.78), 0.05, 0.34);
  const faceWidth = clamp(Number(rig.faceWidth ?? eyeDist * 2.1), 0.16, 0.74);
  const chinY = clamp(
    Number(rig.chinY ?? my + eyeDist * 0.58),
    Math.min(0.94, my + eyeDist * 0.32),
    0.96,
  );

  return {
    leftEye,
    rightEye,
    mouth: { x: mx, y: my },
    mouthWidth,
    chinY,
    faceWidth,
    source: rig.source ?? base.source,
  };
}

/**
 * Deterministic human-like irregular blink curve (0 = open, 1 = fully closed).
 * Uses varied 3.2s-4.6s intervals with occasional realistic double-blinks.
 */
export function computeNaturalBlink(
  timeSec: number,
  emotion: DigitalHumanEmotionId = 'neutral',
  action: DigitalHumanActionId = 'explain',
): number {
  const t = Math.max(0, timeSec);
  // Pseudo-irregular cycle spanning ~3.65s average
  const cycleIndex = Math.floor(t / 3.65);
  const cycleHash = Math.abs(Math.sin(cycleIndex * 12.9898 + 4.1414) * 43758.5453) % 1;
  const localT = t - cycleIndex * 3.65;
  const triggerAt = 1.6 + cycleHash * 1.45; // varies between 1.6s and 3.05s inside each block

  const evalSingleBlink = (dt: number): number => {
    if (dt < 0 || dt > 0.21) return 0;
    if (dt < 0.065) {
      // Fast natural eyelid close
      return smoothstep(0, 0.065, dt);
    }
    if (dt < 0.092) {
      // Brief closed apex
      return 1;
    }
    // Gentle smooth reopen
    return 1 - smoothstep(0.092, 0.21, dt);
  };

  let blink = evalSingleBlink(localT - triggerAt);

  // Occasional natural double-blink (~25% of cycles)
  if (cycleHash > 0.74) {
    blink = Math.max(blink, evalSingleBlink(localT - (triggerAt + 0.27)) * 0.92);
  }

  // Action/emotion modulation: amaze holds eyes wide; nod adds gentle blink comfort
  if (action === 'amaze') {
    blink *= 0.35;
  } else if (action === 'nod') {
    const nodCycle = Math.max(0, Math.sin(t * 4.4));
    if (nodCycle > 0.82) {
      blink = Math.max(blink, ((nodCycle - 0.82) / 0.18) * 0.32);
    }
  } else if (emotion === 'suspense') {
    blink *= 0.65;
  }

  return clamp(blink, 0, 1);
}

/**
 * Deterministic human eye saccade & conversational gaze target (-1..1).
 */
export function computeEyeGaze(
  timeSec: number,
  action: DigitalHumanActionId,
  pointDir: -1 | 1,
  speechPulse: number,
): { gazeX: number; gazeY: number } {
  const t = Math.max(0, timeSec);
  // Stepwise smooth hold-and-saccade micro-movements every ~1.8s
  const slot = Math.floor(t / 1.85);
  const slotFrac = (t - slot * 1.85) / 1.85;
  const sTransition = smoothstep(0, 0.09, slotFrac); // ~165ms smooth saccade

  const hash = (idx: number, seed: number) =>
    Math.sin(idx * 78.233 + seed * 37.719) * 0.5 + Math.cos(idx * 19.19 + seed * 11.3) * 0.5;

  const prevX = clamp(hash(slot - 1, 1) * 0.24, -0.26, 0.26);
  const nextX = clamp(hash(slot, 1) * 0.24, -0.26, 0.26);
  const prevY = clamp(hash(slot - 1, 2) * 0.16, -0.18, 0.18);
  const nextY = clamp(hash(slot, 2) * 0.16, -0.18, 0.18);

  let gazeX = lerp(prevX, nextX, sTransition);
  let gazeY = lerp(prevY, nextY, sTransition);

  // Subtle camera-lock bias during active speech
  const cameraFocus = 1 - speechPulse * 0.38;
  gazeX *= cameraFocus;
  gazeY *= cameraFocus;

  if (action === 'point') {
    // Glance meaningfully toward pointed side, periodically checking back at camera
    const glanceWave = smoothstep(0.15, 0.85, 0.5 + 0.5 * Math.sin(t * 2.1));
    gazeX = lerp(gazeX * 0.5, pointDir * 0.55, glanceWave);
    gazeY = lerp(gazeY, 0.08, glanceWave);
  } else if (action === 'amaze') {
    gazeX *= 0.35;
    gazeY = -0.12 + Math.sin(t * 5.2) * 0.04;
  } else if (action === 'nod') {
    gazeY += Math.max(0, Math.sin(t * 4.4)) * 0.16;
  } else if (action === 'wave') {
    gazeX += Math.sin(t * 3.1) * 0.14;
    gazeY -= 0.05;
  }

  return {
    gazeX: clamp(gazeX, -0.72, 0.72),
    gazeY: clamp(gazeY, -0.45, 0.45),
  };
}

export function computeExpressionState(
  timeSec: number,
  action: DigitalHumanActionId,
  emotion: DigitalHumanEmotionId,
  muscles: DigitalHumanFacialMuscles | undefined,
  speechPulse: number,
  phonemeState: SampledLipStateInput | undefined,
  pointDir: -1 | 1,
): LifelikeExpressionState {
  const m = muscles ? clampFacialMuscles(muscles) : getDigitalHumanEmotionPreset(emotion).muscles;
  const t = Math.max(0, timeSec);
  const breathPhase = 0.5 + 0.5 * Math.sin(t * 1.65);

  const hasPhoneme = Boolean(phonemeState?.active);
  const rawJaw = hasPhoneme
    ? phonemeState!.jawOpen
    : speechPulse > 0.04
      ? clamp(
          speechPulse *
            (0.66 + 0.24 * Math.sin(t * 13.4) + 0.14 * Math.cos(t * 21.2)),
          0,
          1,
        )
      : 0;

  const jawOpen = clamp(
    rawJaw * m.jawOpenness * (0.74 + 0.26 * m.lipSyncSharpness),
    0,
    1,
  );

  // Determine viseme even when phoneme keyframes aren't precomputed (e.g. instant preview)
  let viseme: DigitalHumanVisemeClass = phonemeState?.viseme ?? 'sil';
  let mouthWidth = phonemeState?.active ? phonemeState.mouthWidth : 1;
  let pucker = phonemeState?.active ? phonemeState.pucker : 0;

  if (!hasPhoneme) {
    if (jawOpen < 0.06) {
      viseme = 'sil';
      mouthWidth = 1;
      pucker = 0;
    } else {
      const syllMod = Math.sin(t * 7.8) * 0.5 + Math.cos(t * 12.6) * 0.5;
      if (jawOpen > 0.56) {
        viseme = syllMod > 0.25 ? 'oh' : 'aa';
        mouthWidth = viseme === 'oh' ? 0.86 : 1.08;
        pucker = viseme === 'oh' ? 0.52 : 0.08;
      } else if (syllMod < -0.35) {
        viseme = 'oo';
        mouthWidth = 0.8;
        pucker = 0.62;
      } else if (syllMod > 0.3) {
        viseme = 'iy';
        mouthWidth = 1.18;
        pucker = 0.02;
      } else {
        viseme = 'eh';
        mouthWidth = 1.04;
        pucker = 0.1;
      }
    }
  }

  const speechEmphasis = clamp(
    jawOpen * 0.65 + speechPulse * 0.45 + Math.max(0, Math.sin(t * 4.2)) * speechPulse * 0.2,
    0,
    1,
  );

  // Smile modulation from muscles + friendly actions
  let smile = m.smileCurve;
  if (action === 'wave' || action === 'thumbs-up') {
    smile = Math.min(1, smile + 0.22);
  } else if (action === 'nod') {
    smile = Math.min(1, smile + 0.1);
  } else if (action === 'amaze') {
    smile = lerp(smile, 0.15, 0.45);
  }
  // Slight smile softening when mouth is wide open in O/OO
  smile = clamp(smile * (1 - pucker * 0.42), -0.6, 1.0);

  // Brow articulation: reacts to emotion, speech pitch accents, and action
  const speechBrowBoost = speechEmphasis * 0.26 * (m.browLift >= -0.2 ? 1 : 0.4);
  let browBase = m.browLift + speechBrowBoost + (breathPhase - 0.5) * 0.06;
  let browAsym = 0;
  if (action === 'amaze') {
    browBase += 0.48 + 0.14 * Math.abs(Math.sin(t * 5.6));
  } else if (action === 'explain') {
    browAsym += Math.sin(t * 2.1) * 0.08;
  }
  if (emotion === 'suspense') {
    browAsym += 0.26; // classic inquisitive eyebrow arch
  }
  const browLiftLeft = clamp(browBase - browAsym * 0.5, -1, 1.2);
  const browLiftRight = clamp(browBase + browAsym * 0.5, -1, 1.2);

  // Eye squint & widen (Duchenne smile gently lifts lower eyelid)
  const smileSquint = Math.max(0, smile) * 0.32;
  const eyeSquint = clamp(m.eyeSquint * 0.72 + smileSquint, 0, 1);
  const eyeWiden = clamp(
    (action === 'amaze' ? 0.34 : 0) + Math.max(0, browBase - 0.45) * 0.22,
    0,
    0.45,
  );

  const blink = computeNaturalBlink(t, emotion, action);
  const { gazeX, gazeY } = computeEyeGaze(t, action, pointDir, speechPulse);

  return {
    blink,
    eyeSquint,
    eyeWiden,
    browLiftLeft,
    browLiftRight,
    smile,
    gazeX,
    gazeY,
    jawOpen,
    mouthWidth: clamp(mouthWidth, 0.68, 1.35),
    pucker: clamp(pucker, 0, 1),
    viseme,
    breathPhase,
    speechEmphasis,
  };
}

/**
 * Multi-layered organic head & breathing torso kinematics (replaces robotic cardboard wobble).
 */
export function computeOrganicPoseKinematics(
  action: DigitalHumanActionId,
  timeSec: number,
  speechPulse: number,
  jawDrive: number,
  tension: number,
  dw: number,
  dh: number,
  pointDir: -1 | 1,
): OrganicPoseKinematics {
  const t = Math.max(0, timeSec);
  const breath = Math.sin(t * 1.65); // ~0.26Hz natural breathing
  const organicSway = Math.sin(t * 1.35) * 0.6 + Math.sin(t * 2.31 + 1.1) * 0.4;
  const emphasisBeat = Math.pow(Math.max(0, Math.sin(t * (3.1 + tension * 0.55))), 1.8) * speechPulse;

  // Independent subtle torso breathing
  let torsoScaleX = 1 + breath * 0.0055;
  let torsoScaleY = 1 + breath * 0.0085;
  let torsoShiftY = -breath * (dh * 0.0032);

  // Head micro-kinematics
  let headScale = 1.01 + breath * 0.006 + emphasisBeat * 0.012;
  let headScaleY = 1 + jawDrive * 0.008;
  let headTiltRad = organicSway * (0.011 + speechPulse * 0.012) * tension;
  let headShiftX = Math.sin(t * 1.12) * (dw * 0.007) * tension;
  let headBobY = -breath * (dh * 0.004) + emphasisBeat * (dh * 0.009);
  let headYawRatio = Math.sin(t * 1.45) * 0.14 * tension;

  switch (action) {
    case 'point': {
      const lean = smoothstep(0.1, 0.9, 0.5 + 0.5 * Math.sin(t * 2.2));
      headScale = 1.022 + lean * 0.012 + emphasisBeat * 0.01;
      headShiftX = pointDir * dw * (0.012 + lean * 0.014);
      headTiltRad = pointDir * (0.022 + lean * 0.016) * (0.75 + 0.25 * tension);
      headBobY = -lean * (dh * 0.006) + emphasisBeat * (dh * 0.007);
      headYawRatio = pointDir * (0.28 + lean * 0.22);
      break;
    }
    case 'wave': {
      const greet = Math.sin(t * 3.6);
      headScale = 1.018 + Math.abs(greet) * 0.01 + emphasisBeat * 0.01;
      headTiltRad = greet * 0.032 * tension;
      headShiftX = Math.sin(t * 2.2) * (dw * 0.011);
      headBobY = -Math.abs(greet) * (dh * 0.01) - breath * (dh * 0.004);
      headYawRatio = greet * 0.24;
      torsoScaleY += 0.005;
      break;
    }
    case 'amaze': {
      const surprise = smoothstep(0, 1, 0.5 + 0.5 * Math.sin(t * 3.8));
      headScale = 1.038 + surprise * 0.024 + jawDrive * 0.012;
      headTiltRad = Math.sin(t * 5.2) * 0.016 * tension;
      headBobY = -(0.012 + surprise * 0.009) * dh;
      headYawRatio = Math.sin(t * 2.9) * 0.12;
      torsoScaleX += 0.006 * surprise;
      torsoScaleY += 0.008 * surprise;
      break;
    }
    case 'nod': {
      // Natural double-nod affirmative cadence
      const nodPrimary = Math.pow(Math.max(0, Math.sin(t * 4.4)), 2.2);
      const nodSecondary = Math.pow(Math.max(0, Math.sin(t * 4.4 - 0.85)), 2.8) * 0.55;
      const nod = Math.min(1, nodPrimary + nodSecondary);
      headScale = 1.012 + speechPulse * 0.008;
      headScaleY = 1 - nod * 0.018;
      headTiltRad = organicSway * 0.009 * tension;
      headBobY = nod * (dh * 0.024) - breath * (dh * 0.003);
      headYawRatio = organicSway * 0.08;
      break;
    }
    case 'thumbs-up': {
      const lift = 0.5 + 0.5 * Math.sin(t * 3.2);
      headScale = 1.024 + lift * 0.014 + emphasisBeat * 0.01;
      headTiltRad = (-0.016 + lift * 0.014) * tension;
      headBobY = -lift * (dh * 0.011) - breath * (dh * 0.003);
      headYawRatio = -0.12 + lift * 0.18;
      break;
    }
    case 'explain':
    default: {
      const cadence = Math.sin(t * (2.4 + tension * 0.55));
      headScale = 1.012 + breath * 0.006 + emphasisBeat * 0.014;
      headTiltRad = (cadence * 0.013 + organicSway * 0.008) * (0.75 + speechPulse * 0.55) * tension;
      headBobY = emphasisBeat * (dh * 0.011) - breath * (dh * 0.004);
      headShiftX = Math.sin(t * 1.25) * (dw * 0.008) * tension;
      headYawRatio = cadence * 0.16;
      break;
    }
  }

  return {
    torsoScaleX,
    torsoScaleY,
    torsoShiftY,
    headScale,
    headScaleY,
    headTiltRad,
    headShiftX,
    headBobY,
    headYawRatio,
  };
}

export function blendOrganicPoseKinematics(
  from: OrganicPoseKinematics,
  to: OrganicPoseKinematics,
  w: number,
): OrganicPoseKinematics {
  const t = clamp(w, 0, 1);
  return {
    torsoScaleX: lerp(from.torsoScaleX, to.torsoScaleX, t),
    torsoScaleY: lerp(from.torsoScaleY, to.torsoScaleY, t),
    torsoShiftY: lerp(from.torsoShiftY, to.torsoShiftY, t),
    headScale: lerp(from.headScale, to.headScale, t),
    headScaleY: lerp(from.headScaleY, to.headScaleY, t),
    headTiltRad: lerp(from.headTiltRad, to.headTiltRad, t),
    headShiftX: lerp(from.headShiftX, to.headShiftX, t),
    headBobY: lerp(from.headBobY, to.headBobY, t),
    headYawRatio: lerp(from.headYawRatio, to.headYawRatio, t),
  };
}

// Offscreen palette sampler cache keyed by image source + rig summary
const facePaletteCache = new Map<string, SampledFacePalette>();

const FALLBACK_PALETTE: SampledFacePalette = {
  upperLidSkin: 'rgb(228, 184, 160)',
  lowerLidSkin: 'rgb(234, 192, 169)',
  cheekSkin: 'rgb(232, 186, 162)',
  skinShadow: 'rgb(154, 108, 88)',
  lipTone: 'rgb(186, 98, 106)',
  lipHighlight: 'rgb(218, 134, 140)',
  browTone: 'rgb(44, 30, 34)',
  hasGlasses: false,
};

function rgbToString(r: number, g: number, b: number, alpha = 1): string {
  const cr = Math.round(clamp(r, 0, 255));
  const cg = Math.round(clamp(g, 0, 255));
  const cb = Math.round(clamp(b, 0, 255));
  return alpha < 0.999 ? `rgba(${cr}, ${cg}, ${cb}, ${alpha.toFixed(3)})` : `rgb(${cr}, ${cg}, ${cb})`;
}

function samplePatchRgb(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  nx: number,
  ny: number,
  radiusPx = 2,
): [number, number, number] {
  const cx = Math.round(clamp(nx, 0.02, 0.98) * (w - 1));
  const cy = Math.round(clamp(ny, 0.02, 0.98) * (h - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  let n = 0;
  for (let dy = -radiusPx; dy <= radiusPx; dy++) {
    for (let dx = -radiusPx; dx <= radiusPx; dx++) {
      const px = clamp(cx + dx, 0, w - 1);
      const py = clamp(cy + dy, 0, h - 1);
      const idx = (py * w + px) * 4;
      if (data[idx + 3] < 20) continue;
      r += data[idx];
      g += data[idx + 1];
      b += data[idx + 2];
      n++;
    }
  }
  if (n === 0) return [228, 184, 160];
  return [r / n, g / n, b / n];
}

export function sampleFacePalette(
  el: HTMLImageElement | HTMLVideoElement,
  rig: DigitalHumanFaceRig,
  isSvgAvatar: boolean,
): SampledFacePalette {
  const srcKey =
    el instanceof HTMLImageElement
      ? `${el.src.slice(0, 80)}_${el.naturalWidth}x${el.naturalHeight}`
      : `vid_${el.currentSrc?.slice(0, 60) || 'live'}`;
  const key = `${srcKey}_${rig.leftEye.y.toFixed(2)}_${rig.mouth.y.toFixed(2)}`;
  const cached = facePaletteCache.get(key);
  if (cached) return cached;

  if (typeof document === 'undefined') return FALLBACK_PALETTE;
  try {
    const sw = 120;
    const sh = 160;
    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return FALLBACK_PALETTE;
    ctx.drawImage(el, 0, 0, sw, sh);
    const imgData = ctx.getImageData(0, 0, sw, sh).data;

    const eyeDist = Math.max(0.08, rig.rightEye.x - rig.leftEye.x);
    const midEyeX = (rig.leftEye.x + rig.rightEye.x) * 0.5;
    const avgEyeY = (rig.leftEye.y + rig.rightEye.y) * 0.5;

    // Sample upper eyelid skin (slightly above eyes, between eye and brow)
    const lUp = samplePatchRgb(imgData, sw, sh, rig.leftEye.x, rig.leftEye.y - eyeDist * 0.14, 2);
    const rUp = samplePatchRgb(imgData, sw, sh, rig.rightEye.x, rig.rightEye.y - eyeDist * 0.14, 2);
    const bridge = samplePatchRgb(imgData, sw, sh, midEyeX, avgEyeY + eyeDist * 0.08, 2);
    const upperRgb: [number, number, number] = [
      (lUp[0] + rUp[0] + bridge[0]) / 3,
      (lUp[1] + rUp[1] + bridge[1]) / 3,
      (lUp[2] + rUp[2] + bridge[2]) / 3,
    ];

    // Sample under-eye / upper-cheek skin
    const lLow = samplePatchRgb(imgData, sw, sh, rig.leftEye.x, rig.leftEye.y + eyeDist * 0.22, 2);
    const rLow = samplePatchRgb(imgData, sw, sh, rig.rightEye.x, rig.rightEye.y + eyeDist * 0.22, 2);
    const lowerRgb: [number, number, number] = [
      (lLow[0] + rLow[0]) * 0.5,
      (lLow[1] + rLow[1]) * 0.5,
      (lLow[2] + rLow[2]) * 0.5,
    ];

    // Sample cheek skin
    const cheekL = samplePatchRgb(imgData, sw, sh, rig.leftEye.x - eyeDist * 0.12, (avgEyeY + rig.mouth.y) * 0.52, 3);
    const cheekR = samplePatchRgb(imgData, sw, sh, rig.rightEye.x + eyeDist * 0.12, (avgEyeY + rig.mouth.y) * 0.52, 3);
    const cheekRgb: [number, number, number] = [
      (cheekL[0] + cheekR[0]) * 0.5,
      (cheekL[1] + cheekR[1]) * 0.5,
      (cheekL[2] + cheekR[2]) * 0.5,
    ];

    // Sample lip tone
    const lipRgb = samplePatchRgb(imgData, sw, sh, rig.mouth.x, rig.mouth.y + eyeDist * 0.03, 2);

    // Sample brow tone (darkest around brow height)
    const browL = samplePatchRgb(imgData, sw, sh, rig.leftEye.x, rig.leftEye.y - eyeDist * 0.26, 2);
    const browR = samplePatchRgb(imgData, sw, sh, rig.rightEye.x, rig.rightEye.y - eyeDist * 0.26, 2);
    const browRgb: [number, number, number] = [
      Math.min(110, (browL[0] + browR[0]) * 0.45),
      Math.min(95, (browL[1] + browR[1]) * 0.45),
      Math.min(95, (browL[2] + browR[2]) * 0.45),
    ];

    // Detect if built-in SVG has cyan glasses bridge (阿澈 preset)
    const glassesBridge = samplePatchRgb(imgData, sw, sh, midEyeX, avgEyeY, 1);
    const hasGlasses = isSvgAvatar && glassesBridge[2] > glassesBridge[0] + 45;

    const palette: SampledFacePalette = {
      upperLidSkin: rgbToString(upperRgb[0], upperRgb[1], upperRgb[2]),
      lowerLidSkin: rgbToString(lowerRgb[0], lowerRgb[1], lowerRgb[2]),
      cheekSkin: rgbToString(cheekRgb[0], cheekRgb[1], cheekRgb[2]),
      skinShadow: rgbToString(upperRgb[0] * 0.64, upperRgb[1] * 0.58, upperRgb[2] * 0.56),
      lipTone: rgbToString(lipRgb[0], lipRgb[1], lipRgb[2]),
      lipHighlight: rgbToString(
        Math.min(255, lipRgb[0] * 1.12 + 12),
        Math.min(255, lipRgb[1] * 1.06 + 8),
        Math.min(255, lipRgb[2] * 1.06 + 8),
      ),
      browTone: rgbToString(browRgb[0], browRgb[1], browRgb[2]),
      hasGlasses,
    };

    if (facePaletteCache.size > 48) {
      const oldest = facePaletteCache.keys().next().value;
      if (oldest) facePaletteCache.delete(oldest);
    }
    facePaletteCache.set(key, palette);
    return palette;
  } catch {
    return FALLBACK_PALETTE;
  }
}

/**
 * Renders full lifelike facial expression, blinking, gaze, eyebrow motion,
 * cheek smile warmth, and 8-viseme mouth/jaw articulation directly in the
 * transformed portrait coordinate space where the image rect is [imgLeft, imgTop, finalW, finalH].
 */
export function drawLifelikeFaceAnimation(params: {
  ctx: CanvasRenderingContext2D;
  el: HTMLImageElement | HTMLVideoElement;
  imgLeft: number;
  imgTop: number;
  finalW: number;
  finalH: number;
  rig: DigitalHumanFaceRig;
  expr: LifelikeExpressionState;
  isSvgAvatar: boolean;
  showRigGuides?: boolean;
}): void {
  const { ctx, el, imgLeft, imgTop, finalW, finalH, rig, expr, isSvgAvatar, showRigGuides } = params;
  const natW = el instanceof HTMLVideoElement ? el.videoWidth || 540 : el.naturalWidth || 540;
  const natH = el instanceof HTMLVideoElement ? el.videoHeight || 720 : el.naturalHeight || 720;
  if (!natW || !natH || finalW < 18 || finalH < 18) return;

  const palette = sampleFacePalette(el, rig, isSvgAvatar);

  const lEyeX = imgLeft + rig.leftEye.x * finalW;
  const lEyeY = imgTop + rig.leftEye.y * finalH;
  const rEyeX = imgLeft + rig.rightEye.x * finalW;
  const rEyeY = imgTop + rig.rightEye.y * finalH;
  const eyeDist = Math.max(8, Math.hypot(rEyeX - lEyeX, rEyeY - lEyeY));
  const eyeAngle = Math.atan2(rEyeY - lEyeY, rEyeX - lEyeX);

  const mouthX = imgLeft + rig.mouth.x * finalW;
  const mouthY = imgTop + rig.mouth.y * finalH;
  const mouthBaseW = Math.max(8, rig.mouthWidth * finalW);
  const chinY = imgTop + rig.chinY * finalH;

  ctx.save();
  ctx.filter = 'none';

  if (isSvgAvatar) {
    drawStylizedAvatarFace({
      ctx,
      lEyeX,
      lEyeY,
      rEyeX,
      rEyeY,
      eyeDist,
      mouthX,
      mouthY,
      mouthBaseW,
      expr,
      palette,
    });
  } else {
    drawRealPhotoFace({
      ctx,
      el,
      natW,
      natH,
      imgLeft,
      imgTop,
      finalW,
      finalH,
      rig,
      lEyeX,
      lEyeY,
      rEyeX,
      rEyeY,
      eyeDist,
      eyeAngle,
      mouthX,
      mouthY,
      mouthBaseW,
      chinY,
      expr,
      palette,
    });
  }

  // Optional alignment guides (shown ONLY in Mini Stage while user is calibrating landmarks)
  if (showRigGuides) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
    ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
    ctx.lineWidth = Math.max(1, finalW * 0.008);
    const markR = Math.max(2.5, eyeDist * 0.14);
    for (const [ex, ey] of [
      [lEyeX, lEyeY],
      [rEyeX, rEyeY],
    ]) {
      ctx.beginPath();
      ctx.arc(ex, ey, markR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.95)';
    ctx.beginPath();
    ctx.moveTo(mouthX - mouthBaseW * 0.5, mouthY);
    ctx.lineTo(mouthX + mouthBaseW * 0.5, mouthY);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(mouthX, mouthY, Math.max(2, markR * 0.7), 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(251, 113, 133, 0.95)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
    ctx.setLineDash([2, 2]);
    ctx.beginPath();
    ctx.moveTo(mouthX - mouthBaseW * 0.45, chinY);
    ctx.lineTo(mouthX + mouthBaseW * 0.45, chinY);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

function drawStylizedAvatarFace(params: {
  ctx: CanvasRenderingContext2D;
  lEyeX: number;
  lEyeY: number;
  rEyeX: number;
  rEyeY: number;
  eyeDist: number;
  mouthX: number;
  mouthY: number;
  mouthBaseW: number;
  expr: LifelikeExpressionState;
  palette: SampledFacePalette;
}): void {
  const { ctx, lEyeX, lEyeY, rEyeX, rEyeY, eyeDist, mouthX, mouthY, mouthBaseW, expr, palette } = params;
  const eyeRx = eyeDist * 0.165;
  const eyeRy = eyeDist * 0.115 * (1 + expr.eyeWiden * 0.42);
  const effectiveOpen = clamp(1 - expr.blink * 0.96 - expr.eyeSquint * 0.28, 0.04, 1.25);

  // 1. Cover static SVG eye + brow zones smoothly with sampled face skin
  for (const side of [-1, 1] as const) {
    const ex = side < 0 ? lEyeX : rEyeX;
    const ey = side < 0 ? lEyeY : rEyeY;
    const browLift = side < 0 ? expr.browLiftLeft : expr.browLiftRight;

    // Soft face skin patch over static eyes & brows
    ctx.save();
    ctx.fillStyle = palette.upperLidSkin;
    ctx.beginPath();
    ctx.ellipse(ex, ey - eyeDist * 0.12, eyeRx * 1.48, eyeDist * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();

    // Animated Eyebrow
    const browY = ey - eyeDist * 0.27 - browLift * eyeDist * 0.075;
    const innerDrop = browLift < 0 ? Math.abs(browLift) * eyeDist * 0.06 : -browLift * eyeDist * 0.025;
    const outerLift = browLift > 0 ? browLift * eyeDist * 0.035 : 0;
    const innerX = ex - side * eyeRx * 0.95;
    const outerX = ex + side * eyeRx * 1.05;
    const archX = ex + side * eyeRx * 0.15;
    const archY = browY - eyeDist * (0.065 + Math.max(0, browLift) * 0.035);

    ctx.strokeStyle = palette.browTone;
    ctx.lineWidth = Math.max(1.8, eyeDist * 0.048);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(innerX, browY + innerDrop);
    ctx.quadraticCurveTo(archX, archY, outerX, browY - outerLift);
    ctx.stroke();

    // Animated Expressive Eye (with clipping for eyelid blink + Duchenne smile squint)
    const openRy = Math.max(0.8, eyeRy * effectiveOpen);
    const lowerSmileLift = Math.max(0, expr.smile) * eyeRy * 0.34;
    const eyeCenterY = ey + expr.blink * eyeRy * 0.22;

    if (expr.blink < 0.86) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, eyeCenterY, eyeRx, openRy, 0, 0, Math.PI * 2);
      ctx.clip();

      // Sclera with soft top shadow
      ctx.fillStyle = '#fcfbfd';
      ctx.fillRect(ex - eyeRx - 2, eyeCenterY - eyeRy - 2, eyeRx * 2 + 4, eyeRy * 2 + 4);

      const scleraShadow = ctx.createLinearGradient(0, eyeCenterY - openRy, 0, eyeCenterY + openRy * 0.4);
      scleraShadow.addColorStop(0, 'rgba(70, 52, 68, 0.26)');
      scleraShadow.addColorStop(1, 'rgba(70, 52, 68, 0)');
      ctx.fillStyle = scleraShadow;
      ctx.fillRect(ex - eyeRx - 2, eyeCenterY - openRy - 2, eyeRx * 2 + 4, openRy * 1.5);

      // Gaze-tracked iris & pupil
      const irisR = eyeRx * 0.56;
      const irisX = ex + expr.gazeX * eyeRx * 0.36;
      const irisY = eyeCenterY + expr.gazeY * eyeRy * 0.3;

      const irisGrad = ctx.createRadialGradient(
        irisX - irisR * 0.15,
        irisY + irisR * 0.15,
        irisR * 0.1,
        irisX,
        irisY,
        irisR,
      );
      irisGrad.addColorStop(0, '#4a353c');
      irisGrad.addColorStop(0.68, '#231820');
      irisGrad.addColorStop(1, '#120d11');
      ctx.fillStyle = irisGrad;
      ctx.beginPath();
      ctx.arc(irisX, irisY, irisR, 0, Math.PI * 2);
      ctx.fill();

      // Pupil
      ctx.fillStyle = '#0c090d';
      ctx.beginPath();
      ctx.arc(irisX, irisY, irisR * 0.48, 0, Math.PI * 2);
      ctx.fill();

      // Dual specular catchlights
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.beginPath();
      ctx.arc(irisX + irisR * 0.28, irisY - irisR * 0.28, Math.max(1.1, irisR * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.beginPath();
      ctx.arc(irisX - irisR * 0.25, irisY + irisR * 0.25, Math.max(0.7, irisR * 0.12), 0, Math.PI * 2);
      ctx.fill();

      // Duchenne lower-lid lift when smiling
      if (lowerSmileLift > 0.6) {
        ctx.fillStyle = palette.lowerLidSkin;
        ctx.beginPath();
        ctx.ellipse(ex, eyeCenterY + openRy + eyeRy * 0.42 - lowerSmileLift, eyeRx * 1.18, eyeRy * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Upper lash line
      ctx.strokeStyle = '#1f151b';
      ctx.lineWidth = Math.max(1.4, eyeDist * 0.026);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - eyeRx * 1.04, eyeCenterY + openRy * 0.08);
      ctx.quadraticCurveTo(ex, eyeCenterY - openRy * 1.15, ex + eyeRx * 1.04, eyeCenterY + openRy * 0.08);
      ctx.stroke();

      // Subtle upper eyelid crease above lash
      ctx.strokeStyle = palette.skinShadow;
      ctx.globalAlpha = 0.38;
      ctx.lineWidth = Math.max(0.9, eyeDist * 0.012);
      ctx.beginPath();
      ctx.moveTo(ex - eyeRx * 0.8, eyeCenterY - openRy * 0.9 - eyeDist * 0.025);
      ctx.quadraticCurveTo(ex, eyeCenterY - openRy * 1.35 - eyeDist * 0.03, ex + eyeRx * 0.8, eyeCenterY - openRy * 0.9 - eyeDist * 0.025);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      // Closed natural curved blink line
      const closedY = ey + eyeRy * 0.22;
      const curveDir = expr.smile > 0.25 ? -eyeRy * 0.35 : eyeRy * 0.32;
      ctx.strokeStyle = '#1f151b';
      ctx.lineWidth = Math.max(1.6, eyeDist * 0.03);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ex - eyeRx * 0.98, closedY);
      ctx.quadraticCurveTo(ex, closedY + curveDir, ex + eyeRx * 0.98, closedY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Re-draw crisp studio glasses on top for 阿澈 preset so glasses frames remain razor sharp
  if (palette.hasGlasses) {
    ctx.save();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
    ctx.lineWidth = Math.max(1.5, eyeDist * 0.038);
    const lensW = eyeDist * 0.62;
    const lensH = eyeDist * 0.42;
    const rx = Math.max(3, eyeDist * 0.1);
    for (const [ex, ey] of [
      [lEyeX, lEyeY],
      [rEyeX, rEyeY],
    ]) {
      ctx.beginPath();
      ctx.roundRect(ex - lensW / 2, ey - lensH / 2, lensW, lensH, rx);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(lEyeX + lensW / 2, lEyeY - lensH * 0.05);
    ctx.lineTo(rEyeX - lensW / 2, rEyeY - lensH * 0.05);
    ctx.stroke();
    ctx.restore();
  }

  // 2. Subtle cheek blush warmth lift on smile
  if (expr.smile > 0.12) {
    const blushAlpha = clamp(expr.smile * 0.2, 0, 0.2);
    const blushY = (lEyeY + mouthY) * 0.56 - expr.smile * eyeDist * 0.03;
    for (const ex of [lEyeX - eyeDist * 0.12, rEyeX + eyeDist * 0.12]) {
      const grad = ctx.createRadialGradient(ex, blushY, 0, ex, blushY, eyeDist * 0.24);
      grad.addColorStop(0, `rgba(251, 113, 133, ${blushAlpha.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(251, 113, 133, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ex, blushY, eyeDist * 0.24, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Detailed 8-Viseme Anatomical Mouth
  const spanW = mouthBaseW * expr.mouthWidth * (1 - expr.pucker * 0.34);
  const openH = Math.max(0.8, eyeDist * (0.015 + expr.jawOpen * 0.26));
  const cornerLift = -expr.smile * Math.max(2.5, mouthBaseW * 0.14);

  ctx.save();
  // Cover static SVG smile cleanly
  ctx.fillStyle = palette.cheekSkin;
  ctx.beginPath();
  ctx.ellipse(mouthX, mouthY + openH * 0.08, mouthBaseW * 0.68, Math.max(mouthBaseW * 0.24, openH * 0.92), 0, 0, Math.PI * 2);
  ctx.fill();

  if (expr.jawOpen > 0.055) {
    // Inner oral cavity
    ctx.save();
    ctx.beginPath();
    if (expr.pucker > 0.42 || expr.viseme === 'oo' || expr.viseme === 'oh') {
      const rx = Math.max(2.6, spanW * (expr.viseme === 'oo' ? 0.32 : 0.4));
      const ry = Math.max(2.2, openH * (expr.viseme === 'oo' ? 0.54 : 0.68));
      ctx.ellipse(mouthX, mouthY + openH * 0.18, rx, ry, 0, 0, Math.PI * 2);
    } else {
      const halfW = spanW * 0.52;
      ctx.moveTo(mouthX - halfW, mouthY + cornerLift);
      ctx.quadraticCurveTo(mouthX, mouthY - openH * 0.22, mouthX + halfW, mouthY + cornerLift);
      ctx.quadraticCurveTo(mouthX, mouthY + openH * 1.08, mouthX - halfW, mouthY + cornerLift);
    }
    ctx.closePath();

    const cavityGrad = ctx.createLinearGradient(0, mouthY - openH * 0.2, 0, mouthY + openH);
    cavityGrad.addColorStop(0, '#2a0d13');
    cavityGrad.addColorStop(0.55, '#4d1a24');
    cavityGrad.addColorStop(1, '#39121a');
    ctx.fillStyle = cavityGrad;
    ctx.fill();

    // Clip inside mouth cavity for teeth + tongue
    ctx.clip();

    // Warm subtle tongue silhouette for open vowels (aa / eh / oh)
    if (expr.jawOpen > 0.26 && (expr.viseme === 'aa' || expr.viseme === 'eh' || expr.viseme === 'oh')) {
      ctx.fillStyle = 'rgba(176, 84, 96, 0.72)';
      ctx.beginPath();
      ctx.ellipse(mouthX, mouthY + openH * 0.95, spanW * 0.34, openH * 0.46, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Natural upper teeth row for aa / eh / iy / fv / sz
    if (
      expr.jawOpen > 0.14 &&
      (expr.viseme === 'aa' ||
        expr.viseme === 'eh' ||
        expr.viseme === 'iy' ||
        expr.viseme === 'fv' ||
        expr.viseme === 'sz')
    ) {
      const teethH = Math.max(1.4, openH * (expr.viseme === 'fv' || expr.viseme === 'sz' ? 0.44 : 0.28));
      ctx.fillStyle = 'rgba(252, 248, 244, 0.9)';
      ctx.beginPath();
      ctx.roundRect(mouthX - spanW * 0.36, mouthY - openH * 0.14, spanW * 0.72, teethH, teethH * 0.45);
      ctx.fill();
    }
    ctx.restore();

    // Upper lip cupid's bow & lower lip fullness
    ctx.strokeStyle = palette.lipTone;
    ctx.lineWidth = Math.max(1.4, mouthBaseW * 0.055);
    ctx.lineCap = 'round';
    if (expr.pucker > 0.42 || expr.viseme === 'oo' || expr.viseme === 'oh') {
      const rx = Math.max(2.6, spanW * (expr.viseme === 'oo' ? 0.34 : 0.42));
      const ry = Math.max(2.2, openH * (expr.viseme === 'oo' ? 0.56 : 0.7));
      ctx.beginPath();
      ctx.ellipse(mouthX, mouthY + openH * 0.18, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      const halfW = spanW * 0.52;
      // Upper lip
      ctx.beginPath();
      ctx.moveTo(mouthX - halfW, mouthY + cornerLift);
      ctx.quadraticCurveTo(mouthX, mouthY - openH * 0.24, mouthX + halfW, mouthY + cornerLift);
      ctx.stroke();
      // Lower lip
      ctx.strokeStyle = palette.lipHighlight;
      ctx.beginPath();
      ctx.moveTo(mouthX - halfW * 0.92, mouthY + cornerLift + openH * 0.08);
      ctx.quadraticCurveTo(mouthX, mouthY + openH * 1.06, mouthX + halfW * 0.92, mouthY + cornerLift + openH * 0.08);
      ctx.stroke();
    }
  } else {
    // Resting expressive closed smile / neutral / serious lip line
    const halfW = spanW * 0.48;
    ctx.strokeStyle = palette.lipTone;
    ctx.lineWidth = Math.max(1.6, mouthBaseW * 0.065);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mouthX - halfW, mouthY + cornerLift);
    ctx.quadraticCurveTo(mouthX, mouthY - cornerLift * 0.55 + mouthBaseW * 0.04, mouthX + halfW, mouthY + cornerLift);
    ctx.stroke();

    // Subtle soft lower-lip highlight
    ctx.strokeStyle = palette.lipHighlight;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(1, mouthBaseW * 0.036);
    ctx.beginPath();
    ctx.moveTo(mouthX - halfW * 0.55, mouthY + mouthBaseW * 0.08);
    ctx.quadraticCurveTo(mouthX, mouthY + mouthBaseW * 0.12 - cornerLift * 0.2, mouthX + halfW * 0.55, mouthY + mouthBaseW * 0.08);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawRealPhotoFace(params: {
  ctx: CanvasRenderingContext2D;
  el: HTMLImageElement | HTMLVideoElement;
  natW: number;
  natH: number;
  imgLeft: number;
  imgTop: number;
  finalW: number;
  finalH: number;
  rig: DigitalHumanFaceRig;
  lEyeX: number;
  lEyeY: number;
  rEyeX: number;
  rEyeY: number;
  eyeDist: number;
  eyeAngle: number;
  mouthX: number;
  mouthY: number;
  mouthBaseW: number;
  chinY: number;
  expr: LifelikeExpressionState;
  palette: SampledFacePalette;
}): void {
  const {
    ctx,
    el,
    natW,
    natH,
    imgLeft,
    imgTop,
    finalW,
    finalH,
    rig,
    lEyeX,
    lEyeY,
    rEyeX,
    rEyeY,
    eyeDist,
    eyeAngle,
    mouthX,
    mouthY,
    mouthBaseW,
    chinY,
    expr,
    palette,
  } = params;

  const eyeRx = eyeDist * 0.2;
  const eyeRy = eyeDist * 0.108;

  // 1. Real-Photo Eyebrow Strip Displacement (moves the person's actual photographed eyebrows!)
  for (const side of [-1, 1] as const) {
    const ex = side < 0 ? lEyeX : rEyeX;
    const ey = side < 0 ? lEyeY : rEyeY;
    const browLift = side < 0 ? expr.browLiftLeft : expr.browLiftRight;
    if (Math.abs(browLift) < 0.06) continue;

    const browNormX = side < 0 ? rig.leftEye.x : rig.rightEye.x;
    const browNormY = (side < 0 ? rig.leftEye.y : rig.rightEye.y) - (eyeDist / finalH) * 0.24;
    const patchW = eyeDist * 0.54;
    const patchH = eyeDist * 0.2;
    const shiftY = -browLift * eyeDist * 0.065;
    const tilt = side * (browLift < 0 ? -browLift * 0.09 : browLift * 0.04);

    const sx = clamp((browNormX - (patchW / finalW) * 0.5) * natW, 0, natW - 2);
    const sy = clamp((browNormY - (patchH / finalH) * 0.5) * natH, 0, natH - 2);
    const sw = clamp((patchW / finalW) * natW, 2, natW - sx);
    const sh = clamp((patchH / finalH) * natH, 2, natH - sy);

    const bx = ex;
    const by = ey - eyeDist * 0.24;

    ctx.save();
    ctx.translate(bx, by + shiftY);
    ctx.rotate(eyeAngle + tilt);
    ctx.beginPath();
    ctx.ellipse(0, 0, patchW * 0.48, patchH * 0.48, 0, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = clamp(Math.abs(browLift) * 0.85, 0.2, 0.85);
    ctx.drawImage(el, sx, sy, sw, sh, -patchW * 0.5, -patchH * 0.5, patchW, patchH);
    ctx.restore();
  }

  // 2. Real-Photo Natural Eyelid Blinks, Smile Squint & Live Specular Catchlights
  for (const side of [-1, 1] as const) {
    const ex = side < 0 ? lEyeX : rEyeX;
    const ey = side < 0 ? lEyeY : rEyeY;

    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(eyeAngle);

    // Subtle moving specular eye catchlight when eyes are open
    if (expr.blink < 0.55) {
      const glintAlpha = (1 - expr.blink * 1.4) * 0.32;
      if (glintAlpha > 0.04) {
        const gx = expr.gazeX * eyeRx * 0.38 + eyeRx * 0.14;
        const gy = expr.gazeY * eyeRy * 0.35 - eyeRy * 0.18;
        ctx.fillStyle = `rgba(255, 255, 255, ${glintAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(gx, gy, Math.max(1, eyeRx * 0.13), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Upper eyelid closing on blink + gentle squint
    const upperCover = clamp(expr.blink + expr.eyeSquint * 0.18, 0, 1);
    if (upperCover > 0.03) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeRx * 1.18, eyeRy * 1.25, 0, 0, Math.PI * 2);
      ctx.clip();

      const lidBottomY = lerp(-eyeRy * 1.15, eyeRy * 1.05, upperCover);
      const lidGrad = ctx.createLinearGradient(0, -eyeRy * 1.3, 0, lidBottomY + eyeRy * 0.25);
      lidGrad.addColorStop(0, palette.upperLidSkin);
      lidGrad.addColorStop(0.75, palette.upperLidSkin);
      lidGrad.addColorStop(1, palette.skinShadow);

      ctx.globalAlpha = clamp(0.55 + upperCover * 0.45, 0, 0.98);
      ctx.fillStyle = lidGrad;
      ctx.beginPath();
      ctx.moveTo(-eyeRx * 1.3, -eyeRy * 1.4);
      ctx.lineTo(eyeRx * 1.3, -eyeRy * 1.4);
      ctx.lineTo(eyeRx * 1.3, lidBottomY);
      ctx.quadraticCurveTo(0, lidBottomY + eyeRy * (0.35 - upperCover * 0.12), -eyeRx * 1.3, lidBottomY);
      ctx.closePath();
      ctx.fill();

      // Delicate upper eyelash contour sweeping smoothly down
      ctx.strokeStyle = 'rgba(28, 19, 20, 0.72)';
      ctx.lineWidth = Math.max(1.1, eyeDist * 0.018);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-eyeRx * 0.95, lidBottomY - eyeRy * 0.05);
      ctx.quadraticCurveTo(0, lidBottomY + eyeRy * (0.28 - upperCover * 0.06), eyeRx * 0.95, lidBottomY - eyeRy * 0.05);
      ctx.stroke();
      ctx.restore();
    }

    // Lower eyelid Duchenne smile lift (genuine "smiling eyes")
    const lowerSquint = clamp(Math.max(0, expr.smile) * 0.42 + expr.eyeSquint * 0.22, 0, 0.65);
    if (lowerSquint > 0.08 && expr.blink < 0.75) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, 0, eyeRx * 1.12, eyeRy * 1.15, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = clamp(lowerSquint * 0.75, 0, 0.62);
      ctx.fillStyle = palette.lowerLidSkin;
      const liftY = lerp(eyeRy * 1.3, eyeRy * 0.42, lowerSquint);
      ctx.beginPath();
      ctx.ellipse(0, liftY + eyeRy * 0.55, eyeRx * 1.15, eyeRy * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();
  }

  // 3. Real-Photo Articulated Jaw & Lower-Lip Strip Warping!
  const jawHeightAvail = Math.max(mouthBaseW * 0.55, chinY - mouthY);
  const maxJawDrop = Math.min(jawHeightAvail * 0.42, mouthBaseW * 0.34);
  const jawDrop = expr.jawOpen * maxJawDrop;
  const mouthScaleX = clamp(
    1 + (expr.mouthWidth - 1) * 0.22 - expr.pucker * 0.16 + expr.smile * 0.06,
    0.82,
    1.16,
  );
  const cornerLift = -expr.smile * Math.max(1.5, mouthBaseW * 0.075);

  if (jawDrop > 0.65 || Math.abs(mouthScaleX - 1) > 0.03) {
    const patchW = Math.max(mouthBaseW * 1.95, rig.faceWidth * finalW * 0.72);
    const patchTopY = mouthY - Math.max(1.5, mouthBaseW * 0.04);
    const patchBottomY = chinY + jawHeightAvail * 0.32;
    const patchH = Math.max(12, patchBottomY - patchTopY);

    // Step A: Shaded Anatomical Oral Cavity revealed between upper lip & displaced real lower lip
    if (jawDrop > 0.7) {
      const openW = mouthBaseW * 0.48 * mouthScaleX * (expr.pucker > 0.45 ? 0.72 : 1);
      const openH = Math.max(1.8, jawDrop * 1.08);

      ctx.save();
      ctx.beginPath();
      if (expr.pucker > 0.45 || expr.viseme === 'oo' || expr.viseme === 'oh') {
        ctx.ellipse(mouthX, mouthY + openH * 0.45, Math.max(2.5, openW * 0.72), Math.max(2, openH * 0.68), 0, 0, Math.PI * 2);
      } else {
        ctx.moveTo(mouthX - openW, mouthY + cornerLift * 0.5);
        ctx.quadraticCurveTo(mouthX, mouthY - openH * 0.12, mouthX + openW, mouthY + cornerLift * 0.5);
        ctx.quadraticCurveTo(mouthX, mouthY + openH * 1.18, mouthX - openW, mouthY + cornerLift * 0.5);
      }
      ctx.closePath();

      // Deep realistic oral cavity gradient (warm dark interior, never flat black)
      const cavGrad = ctx.createLinearGradient(0, mouthY - openH * 0.1, 0, mouthY + openH * 1.1);
      cavGrad.addColorStop(0, '#1c080c');
      cavGrad.addColorStop(0.45, '#3b131b');
      cavGrad.addColorStop(1, '#260b10');
      ctx.fillStyle = cavGrad;
      ctx.fill();

      ctx.clip();

      // Subtle recessed upper-teeth highlight for open/dental visemes
      if (
        expr.jawOpen > 0.18 &&
        (expr.viseme === 'aa' ||
          expr.viseme === 'eh' ||
          expr.viseme === 'iy' ||
          expr.viseme === 'fv' ||
          expr.viseme === 'sz')
      ) {
        const teethH = Math.max(1.2, openH * (expr.viseme === 'fv' || expr.viseme === 'sz' ? 0.42 : 0.28));
        const teethGrad = ctx.createLinearGradient(0, mouthY, 0, mouthY + teethH);
        teethGrad.addColorStop(0, 'rgba(210, 198, 190, 0.58)');
        teethGrad.addColorStop(0.55, 'rgba(244, 238, 232, 0.72)');
        teethGrad.addColorStop(1, 'rgba(225, 214, 206, 0.52)');
        ctx.fillStyle = teethGrad;
        ctx.beginPath();
        ctx.roundRect(mouthX - openW * 0.72, mouthY - openH * 0.05, openW * 1.44, teethH, teethH * 0.45);
        ctx.fill();
      }

      // Soft recessed tongue depth on wide vowels
      if (expr.jawOpen > 0.34 && (expr.viseme === 'aa' || expr.viseme === 'oh')) {
        ctx.fillStyle = 'rgba(130, 56, 66, 0.48)';
        ctx.beginPath();
        ctx.ellipse(mouthX, mouthY + openH * 0.95, openW * 0.56, openH * 0.38, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Step B: Displace the real photographed lower lip + chin downward cleanly
    const srcX = clamp(((mouthX - patchW * 0.5 - imgLeft) / finalW) * natW, 0, natW - 2);
    const srcY = clamp(((patchTopY - imgTop) / finalH) * natH, 0, natH - 2);
    const srcW = clamp((patchW / finalW) * natW, 2, natW - srcX);
    const srcH = clamp((patchH / finalH) * natH, 2, natH - srcY);

    ctx.save();
    // Smooth anatomical jaw-mask clip: arched at the upper lip parting line, curved around the chin
    const halfMaskW = patchW * 0.5;
    ctx.beginPath();
    ctx.moveTo(mouthX - halfMaskW, mouthY + jawDrop * 0.32 + cornerLift * 0.35);
    ctx.quadraticCurveTo(mouthX, mouthY + jawDrop * 0.92, mouthX + halfMaskW, mouthY + jawDrop * 0.32 + cornerLift * 0.35);
    ctx.quadraticCurveTo(mouthX + halfMaskW * 0.92, patchBottomY + jawDrop * 0.65, mouthX, patchBottomY + jawDrop * 0.92);
    ctx.quadraticCurveTo(mouthX - halfMaskW * 0.92, patchBottomY + jawDrop * 0.65, mouthX - halfMaskW, mouthY + jawDrop * 0.32 + cornerLift * 0.35);
    ctx.closePath();
    ctx.clip();

    // Draw the real photo's lower lip & chin shifted down and gently horizontally sculpted
    const scaledPatchW = patchW * lerp(1, mouthScaleX, 0.55);
    ctx.drawImage(
      el,
      srcX,
      srcY,
      srcW,
      srcH,
      mouthX - scaledPatchW * 0.5,
      patchTopY + jawDrop * 0.88,
      scaledPatchW,
      patchH,
    );

    // Subtle soft shadow under displaced chin to blend seamlessly into the neck
    const chinShade = ctx.createLinearGradient(0, chinY + jawDrop * 0.5, 0, patchBottomY + jawDrop);
    chinShade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    chinShade.addColorStop(1, 'rgba(12, 8, 10, 0.28)');
    ctx.fillStyle = chinShade;
    ctx.fillRect(mouthX - halfMaskW, chinY + jawDrop * 0.5, patchW, patchBottomY - chinY + jawDrop);
    ctx.restore();

    // Step C: Soft subtle upper-lip edge shade so cavity transitions cleanly into upper lip
    if (jawDrop > 1.2) {
      const lipW = mouthBaseW * 0.46 * mouthScaleX * (expr.pucker > 0.45 ? 0.74 : 1);
      ctx.save();
      ctx.strokeStyle = 'rgba(38, 12, 16, 0.38)';
      ctx.lineWidth = Math.max(1, mouthBaseW * 0.032);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(mouthX - lipW, mouthY + cornerLift * 0.4);
      ctx.quadraticCurveTo(mouthX, mouthY - jawDrop * 0.06, mouthX + lipW, mouthY + cornerLift * 0.4);
      ctx.stroke();
      ctx.restore();
    }
  }

  // 4. Subtle Cheek Warmth / Dimple Lift when smiling
  if (expr.smile > 0.25) {
    const blushA = clamp((expr.smile - 0.2) * 0.14, 0, 0.12);
    const cheekY = (lEyeY + mouthY) * 0.56;
    for (const cx of [lEyeX - eyeDist * 0.16, rEyeX + eyeDist * 0.16]) {
      const grad = ctx.createRadialGradient(cx, cheekY, 0, cx, cheekY, eyeDist * 0.28);
      grad.addColorStop(0, `rgba(244, 120, 130, ${blushA.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(244, 120, 130, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cheekY, eyeDist * 0.28, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

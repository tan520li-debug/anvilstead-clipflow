import { describe, expect, it } from 'vitest';
import {
  blendOrganicPoseKinematics,
  computeExpressionState,
  computeEyeGaze,
  computeNaturalBlink,
  computeOrganicPoseKinematics,
  DEFAULT_PHOTO_FACE_RIG,
  DEFAULT_SVG_FACE_RIG,
  normalizeFaceRig,
} from './digitalHumanRig';

describe('digitalHumanRig', () => {
  it('normalizes and orders swapped or out-of-range face landmarks cleanly', () => {
    const normalized = normalizeFaceRig(
      {
        leftEye: { x: 0.62, y: 0.34 },
        rightEye: { x: 0.38, y: 0.35 },
        mouth: { x: 0.5, y: 0.2 }, // impossibly above eyes -> clamped below eyes
        mouthWidth: 0.9, // clamped
        chinY: 0.3, // clamped below mouth
        faceWidth: 0.05, // clamped up
        source: 'ai',
      },
      false,
    );

    expect(normalized.leftEye.x).toBeLessThan(normalized.rightEye.x);
    expect(normalized.mouth.y).toBeGreaterThan(normalized.leftEye.y);
    expect(normalized.chinY).toBeGreaterThan(normalized.mouth.y);
    expect(normalized.mouthWidth).toBeLessThanOrEqual(0.34);
    expect(normalized.faceWidth).toBeGreaterThanOrEqual(0.16);
    expect(normalized.source).toBe('ai');
  });

  it('returns distinct defaults for SVG avatars vs real photos', () => {
    const svgRig = normalizeFaceRig(undefined, true);
    const photoRig = normalizeFaceRig(undefined, false);
    expect(svgRig.mouth.y).toBe(DEFAULT_SVG_FACE_RIG.mouth.y);
    expect(photoRig.mouth.y).toBe(DEFAULT_PHOTO_FACE_RIG.mouth.y);
    expect(svgRig.source).toBe('preset');
    expect(photoRig.source).toBe('default');
  });

  it('produces natural human blink pulses over a 10-second timeline and suppresses during amaze', () => {
    let maxNormalBlink = 0;
    let minNormalBlink = 1;
    let maxAmazeBlink = 0;

    for (let ms = 0; ms <= 10_000; ms += 25) {
      const t = ms / 1000;
      const b = computeNaturalBlink(t, 'neutral', 'explain');
      const bAmaze = computeNaturalBlink(t, 'excited', 'amaze');
      expect(b).toBeGreaterThanOrEqual(0);
      expect(b).toBeLessThanOrEqual(1);
      if (b > maxNormalBlink) maxNormalBlink = b;
      if (b < minNormalBlink) minNormalBlink = b;
      if (bAmaze > maxAmazeBlink) maxAmazeBlink = bAmaze;
    }

    expect(minNormalBlink).toBe(0);
    expect(maxNormalBlink).toBeGreaterThan(0.9);
    expect(maxAmazeBlink).toBeLessThan(0.5);
  });

  it('glances toward the pointed side during point action', () => {
    let maxRight = -1;
    let minLeft = 1;
    for (let t = 0; t < 4; t += 0.1) {
      const right = computeEyeGaze(t, 'point', 1, 0.5);
      const left = computeEyeGaze(t, 'point', -1, 0.5);
      if (right.gazeX > maxRight) maxRight = right.gazeX;
      if (left.gazeX < minLeft) minLeft = left.gazeX;
    }
    expect(maxRight).toBeGreaterThan(0.35);
    expect(minLeft).toBeLessThan(-0.35);
  });

  it('drives asymmetric suspense eyebrows, smile-coupled eye squint, and phoneme visemes', () => {
    const suspenseExpr = computeExpressionState(
      1.2,
      'explain',
      'suspense',
      undefined,
      0.6,
      { active: true, viseme: 'oo', jawOpen: 0.55, mouthWidth: 0.78, pucker: 0.72 },
      1,
    );
    expect(Math.abs(suspenseExpr.browLiftRight - suspenseExpr.browLiftLeft)).toBeGreaterThan(0.15);
    expect(suspenseExpr.viseme).toBe('oo');
    expect(suspenseExpr.pucker).toBeGreaterThan(0.6);

    const warmExpr = computeExpressionState(
      1.2,
      'thumbs-up',
      'excited',
      undefined,
      0.7,
      { active: true, viseme: 'aa', jawOpen: 0.8, mouthWidth: 1.15, pucker: 0.05 },
      1,
    );
    expect(warmExpr.smile).toBeGreaterThan(0.6);
    expect(warmExpr.eyeSquint).toBeGreaterThan(0.3);
    expect(warmExpr.jawOpen).toBeGreaterThan(0.7);
  });

  it('blends organic pose kinematics smoothly across actions', () => {
    const pointPose = computeOrganicPoseKinematics('point', 1.5, 0.6, 0.5, 1.0, 540, 960, 1);
    const nodPose = computeOrganicPoseKinematics('nod', 1.5, 0.6, 0.5, 1.0, 540, 960, 1);
    const mid = blendOrganicPoseKinematics(pointPose, nodPose, 0.5);

    expect(mid.headShiftX).toBeCloseTo((pointPose.headShiftX + nodPose.headShiftX) / 2, 5);
    expect(mid.headTiltRad).toBeCloseTo((pointPose.headTiltRad + nodPose.headTiltRad) / 2, 5);
    expect(mid.torsoScaleY).toBeCloseTo((pointPose.torsoScaleY + nodPose.torsoScaleY) / 2, 5);
  });
});

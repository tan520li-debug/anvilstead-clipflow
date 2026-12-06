import { describe, expect, it } from 'vitest';
import { describeAspectRatioLabel, isAspectRatioMismatched } from './canvasRenderer';

describe('canvasRenderer aspect ratio detection', () => {
  it('detects mismatched ratios between uploaded photos and project aspect ratio', () => {
    // 16:9 landscape photo inside 9:16 portrait project -> mismatched
    expect(isAspectRatioMismatched(1920, 1080, 540, 960)).toBe(true);
    // 1:1 square photo inside 9:16 portrait project -> mismatched
    expect(isAspectRatioMismatched(1080, 1080, 540, 960)).toBe(true);
    // 4:3 photo inside 9:16 portrait project -> mismatched
    expect(isAspectRatioMismatched(1600, 1200, 540, 960)).toBe(true);
    // 9:16 portrait photo inside 9:16 portrait project -> matched
    expect(isAspectRatioMismatched(1080, 1920, 540, 960)).toBe(false);
    // Slightly off portrait photo within 10% tolerance -> matched
    expect(isAspectRatioMismatched(1080, 1850, 540, 960)).toBe(false);
  });

  it('formats common aspect ratio labels cleanly', () => {
    expect(describeAspectRatioLabel(1080, 1920)).toBe('9:16');
    expect(describeAspectRatioLabel(1920, 1080)).toBe('16:9');
    expect(describeAspectRatioLabel(1080, 1080)).toBe('1:1');
    expect(describeAspectRatioLabel(1600, 1200)).toBe('4:3');
    expect(describeAspectRatioLabel(1080, 1350)).toBe('4:5');
  });
});

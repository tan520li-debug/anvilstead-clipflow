import { describe, expect, it } from 'vitest';
import { estimateSpeechDurationSec, splitSpeechScriptIntoSegments } from './script';

describe('splitSpeechScriptIntoSegments', () => {
  it('returns no segments for blank text', () => {
    expect(splitSpeechScriptIntoSegments('   ')).toEqual([]);
  });

  it('keeps each sentence inside the character budget', () => {
    const sentence = `${'甲'.repeat(50)}。`;
    const parts = splitSpeechScriptIntoSegments(sentence.repeat(5), 80);
    expect(parts.length).toBe(5);
    expect(parts.every((part) => part.length <= 80)).toBe(true);
  });
});

describe('estimateSpeechDurationSec', () => {
  it('returns zero when there is nothing to speak', () => {
    expect(estimateSpeechDurationSec('')).toBe(0);
  });

  it('estimates a positive duration for a Chinese line', () => {
    expect(estimateSpeechDurationSec('今天把冰拿铁的注水步骤讲清楚')).toBeGreaterThan(1);
  });
});

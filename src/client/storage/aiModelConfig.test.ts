import { describe, expect, it } from 'vitest';
import { validateAiModelInput } from './aiModelConfig';

describe('aiModelConfig', () => {
  it('allows empty model input to use server default and validates custom model IDs', () => {
    expect(validateAiModelInput('auto', '')).toEqual({ valid: true, model: '' });
    expect(validateAiModelInput('openai-compatible', 'Qwen/Qwen2.5-VL-72B-Instruct')).toEqual({
      valid: true,
      model: 'Qwen/Qwen2.5-VL-72B-Instruct',
    });
    expect(validateAiModelInput('anthropic', 'claude-sonnet-4-20250514')).toEqual({
      valid: true,
      model: 'claude-sonnet-4-20250514',
    });
    expect(validateAiModelInput('gemini', 'gemini-4-hydrogen')).toEqual({
      valid: true,
      model: 'gemini-4-hydrogen',
    });
  });

  it('rejects deprecated Gemini models and invalid model characters', () => {
    expect(validateAiModelInput('gemini', 'gemini-2.0-flash').valid).toBe(false);
    expect(validateAiModelInput('gemini', 'gpt-4o-mini').valid).toBe(false);
    expect(validateAiModelInput('openai-compatible', 'bad model name!').valid).toBe(false);
  });
});

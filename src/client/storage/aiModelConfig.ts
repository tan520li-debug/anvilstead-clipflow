import { inferOpenAiCompatibleBase, sanitizeVisitorApiKey } from '../../contracts/http';

export type AiProviderOption = 'auto' | 'gemini' | 'openai-compatible' | 'anthropic';

export interface AiModelConfig {
  provider: AiProviderOption;
  model: string;
  apiKey: string;
  baseUrl: string;
}

export const AI_MODEL_CONFIG_STORAGE_KEY = 'clipflow_ai_model_config_v1';

const DEFAULT_AI_MODEL_CONFIG: AiModelConfig = {
  provider: 'auto',
  model: '',
  apiKey: '',
  baseUrl: '',
};

const VALID_PROVIDERS = new Set<AiProviderOption>([
  'auto',
  'gemini',
  'openai-compatible',
  'anthropic',
]);

const MODEL_ID_PATTERN = /^[A-Za-z0-9._:/-]{2,80}$/;

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export type AiModelInputError = 'charset' | 'deprecated-gemini' | 'gemini-prefix';

export function validateAiModelInput(
  provider: AiProviderOption,
  rawModel: string
): { valid: true; model: string } | { valid: false; error: AiModelInputError } {
  const trimmed = rawModel.trim();
  if (!trimmed) {
    return { valid: true, model: '' };
  }
  if (!MODEL_ID_PATTERN.test(trimmed)) {
    return { valid: false, error: 'charset' };
  }
  if (provider === 'gemini') {
    const lower = trimmed.toLowerCase();
    if (DEPRECATED_GEMINI_MODELS.has(lower)) {
      return { valid: false, error: 'deprecated-gemini' };
    }
    if (!lower.startsWith('gemini-')) {
      return { valid: false, error: 'gemini-prefix' };
    }
  }
  return { valid: true, model: trimmed };
}

export function loadAiModelConfig(): AiModelConfig {
  if (typeof window === 'undefined') return { ...DEFAULT_AI_MODEL_CONFIG };
  try {
    const raw = window.localStorage.getItem(AI_MODEL_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_AI_MODEL_CONFIG };
    const parsed = JSON.parse(raw) as Partial<AiModelConfig>;
    const provider = VALID_PROVIDERS.has(parsed.provider as AiProviderOption)
      ? (parsed.provider as AiProviderOption)
      : 'auto';
    const rawModel = typeof parsed.model === 'string' ? parsed.model.trim() : '';
    const check = validateAiModelInput(provider, rawModel);
    const legacyKey =
      typeof (parsed as { deepseekApiKey?: unknown }).deepseekApiKey === 'string'
        ? (parsed as { deepseekApiKey: string }).deepseekApiKey
        : '';
    return normalizeVisitorConfig(
      provider,
      check.valid ? check.model : '',
      sanitizeVisitorApiKey(typeof parsed.apiKey === 'string' ? parsed.apiKey : '') ??
        sanitizeVisitorApiKey(legacyKey) ??
        '',
      typeof parsed.baseUrl === 'string' ? parsed.baseUrl.trim() : '',
      !parsed.apiKey && Boolean(legacyKey)
    );
  } catch {
    return { ...DEFAULT_AI_MODEL_CONFIG };
  }
}

export function saveAiModelConfig(config: AiModelConfig): AiModelConfig {
  const provider = VALID_PROVIDERS.has(config.provider) ? config.provider : 'auto';
  const check = validateAiModelInput(provider, config.model);
  const sanitized = normalizeVisitorConfig(
    provider,
    check.valid ? check.model : '',
    sanitizeVisitorApiKey(config.apiKey) ?? '',
    config.baseUrl,
    false
  );
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AI_MODEL_CONFIG_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // ignore storage quota errors
    }
  }
  return sanitized;
}

export function resetAiModelConfig(): AiModelConfig {
  return saveAiModelConfig(DEFAULT_AI_MODEL_CONFIG);
}

function normalizeVisitorConfig(
  provider: AiProviderOption,
  model: string,
  apiKey: string,
  baseUrl: string,
  legacyDeepSeekKey: boolean
): AiModelConfig {
  const trimmedBase = baseUrl.trim().replace(/\/+$/, '');
  if (!apiKey) return { provider, model, apiKey: '', baseUrl: '' };
  if (legacyDeepSeekKey) {
    const nextModel = model.toLowerCase().startsWith('deepseek-') ? model : 'deepseek-chat';
    return {
      provider: 'openai-compatible',
      model: nextModel,
      apiKey,
      baseUrl: trimmedBase || 'https://api.deepseek.com/v1',
    };
  }
  const nextBase =
    provider === 'openai-compatible' || provider === 'auto'
      ? trimmedBase || inferOpenAiCompatibleBase(model) || ''
      : '';
  return { provider, model, apiKey, baseUrl: nextBase };
}

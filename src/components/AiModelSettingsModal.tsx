import { useState } from 'react';
import { AlertCircle, Check, Cpu, RotateCcw, X } from 'lucide-react';
import { VISITOR_API_BASES, sanitizeVisitorApiKey } from '../contracts/http';
import { useUiText } from '../utils/i18n';
import {
  type AiModelConfig,
  type AiModelInputError,
  type AiProviderOption,
  validateAiModelInput,
} from '../client/storage/aiModelConfig';

interface AiModelSettingsModalProps {
  config: AiModelConfig;
  onSave: (next: AiModelConfig) => void;
  onReset: () => void;
  onClose: () => void;
}

const PROVIDER_CARDS: Array<{
  id: AiProviderOption;
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  placeholderZh: string;
  placeholderEn: string;
}> = [
  {
    id: 'auto',
    titleZh: '自动选择（推荐）',
    titleEn: 'Auto (recommended)',
    subtitleZh: '优先使用默认 Gemini，配额不足时自动切换服务端已配置的备用模型',
    subtitleEn: 'Use Gemini first, then a configured backup when the quota runs out',
    placeholderZh: '留空用服务端默认，或自己填模型名',
    placeholderEn: 'Leave blank for the server default, or type the model name',
  },
  {
    id: 'gemini',
    titleZh: 'Google Gemini',
    titleEn: 'Google Gemini',
    subtitleZh: '完整支持视频拆解、风格模板、字幕与配音',
    subtitleEn: 'Video breakdown, style templates, captions, and voice',
    placeholderZh: '填写这家服务商给你的模型名',
    placeholderEn: 'Type the model name from this provider',
  },
  {
    id: 'openai-compatible',
    titleZh: 'OpenAI 兼容接口',
    titleEn: 'OpenAI-compatible',
    subtitleZh: '支持 OpenAI、DeepSeek、通义千问、豆包/火山方舟、Kimi、智谱、OpenRouter 及自部署模型',
    subtitleEn: 'OpenAI, DeepSeek, Qwen, Doubao, Kimi, Zhipu, OpenRouter, or your own host',
    placeholderZh: '填写这家服务商给你的模型名',
    placeholderEn: 'Type the model name from this provider',
  },
  {
    id: 'anthropic',
    titleZh: 'Anthropic Claude',
    titleEn: 'Anthropic Claude',
    subtitleZh: '高质量多模态视觉拆解与中文脚本生成',
    subtitleEn: 'Multimodal breakdown and script writing',
    placeholderZh: '填写这家服务商给你的模型名',
    placeholderEn: 'Type the model name from this provider',
  },
];

function capabilityNote(tx: (zh: string, en: string) => string): string {
  return tx(
    '填写你自己的模型名称和 API Key。生成在 https://anvilstead.com 的服务器上完成。',
    'Type your own model name and API key. Generation runs on https://anvilstead.com.'
  );
}

export function AiModelSettingsModal({
  config,
  onSave,
  onReset,
  onClose,
}: AiModelSettingsModalProps) {
  const { uiLang, tx } = useUiText();
  const [provider, setProvider] = useState<AiProviderOption>(config.provider);
  const [model, setModel] = useState(config.model);
  const [apiKey, setApiKey] = useState(config.apiKey);
  const [baseUrl, setBaseUrl] = useState(config.baseUrl);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const activeMeta =
    PROVIDER_CARDS.find((card) => card.id === provider) ?? PROVIDER_CARDS[0];

  const modelErrorText = (code: AiModelInputError) => {
    if (code === 'charset') {
      return tx(
        '模型名只用字母、数字和 . _ : / -，长度 2 到 80。',
        'Use letters, numbers, and . _ : / - only, 2 to 80 characters.'
      );
    }
    if (code === 'deprecated-gemini') {
      return tx(
        '这个旧版 Gemini 模型已停用。请填一个仍在用的 gemini- 模型名。',
        'That older Gemini model is retired. Type a current model name that starts with gemini-.'
      );
    }
    return tx(
      '选 Google Gemini 时，模型名要以 gemini- 开头。其他模型请换到对应的服务商。',
      'Gemini model names start with gemini-. For any other model, choose that provider.'
    );
  };

  const handleProviderChange = (nextProvider: AiProviderOption) => {
    setProvider(nextProvider);
    setError(null);
    const currentCheck = validateAiModelInput(nextProvider, model);
    if (!currentCheck.valid) setModel('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateAiModelInput(provider, model);
    if (!check.valid) {
      setError(modelErrorText(check.error));
      return;
    }
    setError(null);
    const trimmedKey = apiKey.trim();
    const visitorKey = trimmedKey ? sanitizeVisitorApiKey(trimmedKey) : '';
    if (trimmedKey && !visitorKey) {
      setError(tx('API Key 只保留密钥本身，8 到 256 位，不要带空格或说明文字。', 'Paste the key only, 8 to 256 characters, with no spaces.'));
      return;
    }
    const trimmedBase = baseUrl.trim();
    if (trimmedBase && !VISITOR_API_BASES.some((item) => item.url === trimmedBase.replace(/\/+$/, ''))) {
      try {
        const parsed = new URL(trimmedBase);
        if (parsed.protocol !== 'https:') {
          setError(tx('接口地址需要以 https:// 开头。', 'The API base must start with https://.'));
          return;
        }
      } catch {
        setError(tx('接口地址格式不对。选上面的服务，或填完整的 https 地址。', 'That API base is not a valid https URL.'));
        return;
      }
    }
    onSave({
      provider,
      model: check.model,
      apiKey: visitorKey ?? '',
      baseUrl: provider === 'gemini' || provider === 'anthropic' ? '' : trimmedBase,
    });
    setSaved(true);
    window.setTimeout(() => {
      setSaved(false);
      onClose();
    }, 380);
  };

  const handleReset = () => {
    setProvider('auto');
    setModel('');
    setApiKey('');
    setBaseUrl('');
    setError(null);
    onReset();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] bg-[#11141B] border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
              <Cpu className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-zinc-100">{tx('AI 模型设置', 'AI model')}</h2>
              <p className="text-[11px] text-zinc-400">
                {tx(
                  '填你自己的 Key。Gemini、Claude、OpenAI、DeepSeek、通义、Kimi、智谱都可以。',
                  'Use your own key. Gemini, Claude, OpenAI, DeepSeek, Qwen, Kimi, and Zhipu all work.'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tx('关闭 AI 模型设置', 'Close AI model settings')}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Provider Selection */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-zinc-200">{tx('1. 选择模型服务商', '1. Choose a provider')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PROVIDER_CARDS.map((card) => {
                const selected = provider === card.id;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => handleProviderChange(card.id)}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'border-rose-500/80 bg-rose-500/10 text-zinc-50'
                        : 'border-zinc-800 bg-[#151923]/75 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold">{tx(card.titleZh, card.titleEn)}</span>
                      {selected && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                    </div>
                    <p className="mt-1 text-[11px] text-zinc-400 leading-relaxed">{tx(card.subtitleZh, card.subtitleEn)}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Model ID Input & Quick Presets */}
          <div className="space-y-2.5">
            <label htmlFor="ai-model-id-input" className="block text-xs font-semibold text-zinc-200">
              {tx('2. 填写 AI 模型名称', '2. Model name')}
            </label>
            <input
              id="ai-model-id-input"
              type="text"
              value={model}
              onChange={(e) => {
                setModel(e.target.value);
                if (error) setError(null);
              }}
              maxLength={80}
              placeholder={uiLang === 'en' ? activeMeta.placeholderEn : activeMeta.placeholderZh}
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#0D1016] border border-zinc-700/90 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />

            <p
              className="rounded-lg border border-zinc-800 bg-[#0B0D10] px-3 py-2 text-[11px] text-zinc-300 leading-relaxed"
              role="status"
            >
              {capabilityNote(tx)}
            </p>
          </div>

          {error && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-2">
            <label htmlFor="visitor-api-key" className="block text-xs font-semibold text-zinc-200">
              {tx('3. 你的 API Key', '3. Your API key')}
            </label>
            <input
              id="visitor-api-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              value={apiKey}
              onChange={(e) => {
                setApiKey(e.target.value);
                if (error) setError(null);
              }}
              placeholder={
                provider === 'gemini'
                  ? tx('AIza 开头，从 aistudio.google.com 复制', 'Starts with AIza, from aistudio.google.com')
                  : provider === 'anthropic'
                    ? tx('sk-ant- 开头，从 console.anthropic.com 复制', 'Starts with sk-ant-, from console.anthropic.com')
                    : tx('这家服务商给你的 Key，整段粘贴', 'Paste the key from this provider')
              }
              className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#0D1016] border border-zinc-700/90 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
            />
            {provider !== 'gemini' && provider !== 'anthropic' && (
              <div className="space-y-1.5">
                <label htmlFor="visitor-api-base" className="block text-[11px] text-zinc-400">
                  {tx(
                    '接口地址。模型名能认出时可以留空，比如 deepseek-chat、gpt-4o-mini、qwen-vl-max。',
                    'API base. Leave blank when the model name is enough, such as gpt-4o-mini or qwen-vl-max.'
                  )}
                </label>
                <select
                  id="visitor-api-base"
                  value={
                    !baseUrl
                      ? ''
                      : VISITOR_API_BASES.some((item) => item.url === baseUrl)
                        ? baseUrl
                        : 'custom'
                  }
                  onChange={(e) => {
                    const next = e.target.value;
                    setBaseUrl(next === 'custom' ? 'https://' : next);
                    if (error) setError(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-xs bg-[#0D1016] border border-zinc-700/90 rounded-lg text-zinc-100 focus:outline-none focus:border-rose-500"
                >
                  <option value="">{tx('按模型名自动选择', 'Infer from the model name')}</option>
                  {VISITOR_API_BASES.map((item) => (
                    <option key={item.id} value={item.url}>
                      {tx(
                        item.label,
                        item.id === 'dashscope'
                          ? 'Qwen'
                          : item.id === 'volces'
                            ? 'Volcengine'
                            : item.id === 'zhipu'
                              ? 'Zhipu'
                              : item.label
                      )}
                    </option>
                  ))}
                  <option value="custom">{tx('自定义 https 地址', 'Custom https URL')}</option>
                </select>
                {baseUrl && !VISITOR_API_BASES.some((item) => item.url === baseUrl) && (
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(e) => {
                      setBaseUrl(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="https://api.example.com/v1"
                    className="w-full px-3.5 py-2.5 text-xs font-mono bg-[#0D1016] border border-zinc-700/90 rounded-lg text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-rose-500"
                  />
                )}
              </div>
            )}
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {tx('密钥只留在这台浏览器里，和上面这个模型名一起用。', 'The key stays in this browser and is used with the model name above.')}
            </p>
          </div>

          <div className="pt-1 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 rounded-lg border border-zinc-700/80 text-xs text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 flex items-center gap-1.5 transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{tx('恢复默认', 'Reset')}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-xs text-zinc-300 hover:text-zinc-100 hover:bg-zinc-800 transition-colors"
              >
                {tx('取消', 'Cancel')}
              </button>
              <button
                type="submit"
                className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                  saved
                    ? 'bg-emerald-600 text-white'
                    : 'bg-rose-600 hover:bg-rose-500 text-white'
                }`}
              >
                {saved ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{tx('已保存', 'Saved')}</span>
                  </>
                ) : (
                  <span>{tx('保存模型设置', 'Save')}</span>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export const ADMIN_TOKEN_HEADER = 'x-clipflow-token';

export const MISSING_ADMIN_TOKEN_MESSAGE = '请先点击右上角「登录账号」后再使用 AI 功能。';

export const JOB_STILL_RUNNING_MESSAGE =
  '任务仍在处理。再次用相同内容操作会继续等待这一次，不会另开一单。';

export const UI_LANG_HEADER = 'x-clipflow-lang';

export const AI_PROVIDER_HEADER = 'x-clipflow-ai-provider';

export const AI_MODEL_HEADER = 'x-clipflow-ai-model';

/** Per-request DeepSeek key. Stays in the browser and is not written to the server. */
export const AI_DEEPSEEK_KEY_HEADER = 'x-clipflow-deepseek-key';

/** Visitor key for whichever provider they picked. Stays in the browser. */
export const AI_VISITOR_KEY_HEADER = 'x-clipflow-ai-key';

/** OpenAI-compatible base URL chosen by the visitor. HTTPS only. */
export const AI_VISITOR_BASE_HEADER = 'x-clipflow-ai-base';

export const VISITOR_API_BASES = [
  { id: 'openai', label: 'OpenAI', url: 'https://api.openai.com/v1' },
  { id: 'deepseek', label: 'DeepSeek', url: 'https://api.deepseek.com/v1' },
  { id: 'dashscope', label: '通义千问', url: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  { id: 'volces', label: '火山方舟', url: 'https://ark.cn-beijing.volces.com/api/v3' },
  { id: 'moonshot', label: 'Kimi', url: 'https://api.moonshot.cn/v1' },
  { id: 'zhipu', label: '智谱', url: 'https://open.bigmodel.cn/api/paas/v4' },
  { id: 'openrouter', label: 'OpenRouter', url: 'https://openrouter.ai/api/v1' },
] as const;

export function inferOpenAiCompatibleBase(model: string | undefined): string | undefined {
  const name = (model || '').trim().toLowerCase();
  if (name.startsWith('deepseek-')) return 'https://api.deepseek.com/v1';
  if (name.startsWith('gpt-') || /^(o1|o3|o4)/.test(name)) return 'https://api.openai.com/v1';
  if (name.startsWith('qwen')) return 'https://dashscope.aliyuncs.com/compatible-mode/v1';
  if (name.startsWith('doubao')) return 'https://ark.cn-beijing.volces.com/api/v3';
  if (name.startsWith('moonshot') || name.startsWith('kimi')) return 'https://api.moonshot.cn/v1';
  if (name.startsWith('glm')) return 'https://open.bigmodel.cn/api/paas/v4';
  return undefined;
}

/** This browser may call the studio without a login: this machine, or another device on the same private network. */
export function isTrialStudioHost(hostname: string | undefined): boolean {
  const host = (hostname || '').trim().toLowerCase().replace(/^::ffff:/, '').replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;
  const parts = ipv4.slice(1).map((part) => Number(part));
  if (parts.some((part) => part > 255)) return false;
  const [a, b] = parts;
  if (a === 10 || (a === 192 && b === 168)) return true;
  return a === 172 && b >= 16 && b <= 31;
}

export function sanitizeDeepSeekApiKey(raw: string | undefined): string | undefined {
  const trimmed = (raw || '').trim();
  if (!/^sk-[A-Za-z0-9_-]{20,180}$/.test(trimmed)) return undefined;
  return trimmed;
}

/** Accepts Gemini, Claude, OpenAI, DeepSeek and other vendor keys. Rejects sentences and header breaks. */
export function sanitizeVisitorApiKey(raw: string | undefined): string | undefined {
  const trimmed = (raw || '').trim();
  if (!/^[A-Za-z0-9._~+/-]{8,256}$/.test(trimmed)) return undefined;
  return trimmed;
}

/** Default server job deadline, measured from when that job starts running. */
export const JOB_DEADLINE_MS = 15 * 60 * 1000;

/** Default queue cap, including the one job that is running. */
export const JOB_QUEUE_MAX = 8;

export interface ApiErrorBody {
  error: string;
}

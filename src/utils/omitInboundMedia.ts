const MEDIA_REF_PREFIX = 'clipflow-media:';
const LARGE_CHARS = 4096;
const MEDIA_KEYS = new Set([
  'sampleFramesBase64',
  'base64',
  'imageBase64',
  'audioBase64',
  'keyframes',
]);

function isInboundMediaString(value: string): boolean {
  if (value.startsWith(MEDIA_REF_PREFIX)) return true;
  if (value.startsWith('data:') && value.includes(';base64,')) {
    const comma = value.indexOf(',');
    return comma >= 0 && value.length - comma > LARGE_CHARS;
  }
  if (value.length < LARGE_CHARS) return false;
  const compact = value.replace(/\s/g, '');
  if (compact.length % 4 !== 0) return false;
  return /^[A-Za-z0-9+/=]+$/.test(compact);
}

/** Drop pixels, audio, and stored file refs before a request is sent or handled. */
export function omitInboundMedia<T>(value: T): T {
  if (typeof value === 'string') {
    return (isInboundMediaString(value) ? '' : value) as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => omitInboundMedia(item)) as T;
  }
  if (!value || typeof value !== 'object') return value;
  const next: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (MEDIA_KEYS.has(key)) {
      next[key] = Array.isArray(item) ? [] : '';
      continue;
    }
    next[key] = omitInboundMedia(item);
  }
  return next as T;
}

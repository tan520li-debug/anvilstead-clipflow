/** A picture the visitor uploaded. Samples and generated mood stills do not count. */
export function isUserUploadedPicture(item: {
  source?: string;
  type?: string;
  name?: string;
  id?: string;
}): boolean {
  if (item.type === 'video' || item.source !== 'upload') return false;
  if (typeof item.id === 'string' && item.id.startsWith('ai-scene-')) return false;
  if (typeof item.name === 'string' && item.name.startsWith('电影情绪配图')) return false;
  return true;
}

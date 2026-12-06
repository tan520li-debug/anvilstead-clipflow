import { omitInboundMedia } from '../../utils/omitInboundMedia';

export async function externalizeJsonBody(body: string, _headers: Headers): Promise<string> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return body;
  }
  return JSON.stringify(omitInboundMedia(parsed));
}

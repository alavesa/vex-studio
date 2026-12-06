/** Client for the optional self-hosted relay (see relay/). Never required by the core app. */

export interface RelayUploadResult {
  url: string;
  sha256?: string;
  id?: string;
}

export async function uploadToRelay(relayUrl: string, token: string, filename: string, bytes: Uint8Array): Promise<RelayUploadResult> {
  const base = relayUrl.trim().replace(/\/+$/, '');
  const headers: Record<string, string> = { 'content-type': 'application/zip', 'x-filename': filename };
  if (token.trim()) headers.authorization = `Bearer ${token.trim()}`;
  const res = await fetch(`${base}/upload`, { method: 'POST', headers, body: bytes as unknown as BodyInit });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as RelayUploadResult;
  if (!json.url) throw new Error('Relay did not return a url');
  return json;
}

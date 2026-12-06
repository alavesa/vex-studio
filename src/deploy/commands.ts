/**
 * Server command generation for the three delivery modes.
 *
 *   URL:    /vex apply https://host/bundle.zip sha256:<hex>
 *   File:   /vex apply file:<bundle-name>.zip
 *   Inline: /vex chunk 1/3 <base64url(deflateRaw(zip))>  … then  /vex apply chunks sha256:<hex>
 */
import { deflateRaw, inflateRaw } from 'pako';
import { base64UrlDecode, base64UrlEncode } from './hash';
import { pluginSafeName, type Project } from '../model/project';

export interface CommandLimit {
  id: string;
  label: string;
  limit: number;
}

export const COMMAND_LIMITS: CommandLimit[] = [
  { id: 'chat', label: 'In-game chat (256 characters)', limit: 256 },
  { id: 'command_block', label: 'Command block (32 500 characters)', limit: 32500 },
  { id: 'console', label: 'Console / RCON (32 767 characters)', limit: 32767 },
];

export const CHUNK_WARN_COUNT = 40;

export function bundleFileName(project: Project, version: number): string {
  return `${pluginSafeName(project.meta.name)}-v${version}.vex.zip`;
}

export function urlCommand(url: string, sha256: string): string {
  return `/vex apply ${url.trim()} sha256:${sha256}`;
}

export function fileCommand(bundleName: string): string {
  return `/vex apply file:${bundleName}`;
}

export interface InlineCommands {
  chunks: string[];
  finish: string;
  /** Length of the longest single command. */
  maxLength: number;
  /** Sum of all command lengths. */
  totalLength: number;
  encodedLength: number;
  warnings: string[];
}

export function encodeInline(bundle: Uint8Array): string {
  return base64UrlEncode(deflateRaw(bundle, { level: 9 }));
}

export function inlineCommands(bundle: Uint8Array, sha256: string, limit: number): InlineCommands {
  const data = encodeInline(bundle);
  const finish = `/vex apply chunks sha256:${sha256}`;
  const warnings: string[] = [];
  if (limit < 40) throw new Error('Command limit too small');

  // Header length depends on the digit count of n; iterate until stable.
  let n = Math.max(1, Math.ceil(data.length / (limit - 20)));
  let payload = 1;
  for (let i = 0; i < 6; i++) {
    const header = `/vex chunk ${n}/${n} `.length;
    payload = Math.max(1, limit - header);
    const next = Math.max(1, Math.ceil(data.length / payload));
    if (next === n) break;
    n = next;
  }
  const chunks: string[] = [];
  for (let i = 0; i < n; i++) {
    chunks.push(`/vex chunk ${i + 1}/${n} ${data.slice(i * payload, (i + 1) * payload)}`);
  }
  const maxLength = Math.max(finish.length, ...chunks.map((c) => c.length));
  const totalLength = chunks.reduce((a, c) => a + c.length, 0) + finish.length;
  if (maxLength > limit) warnings.push(`A command exceeds the ${limit}-character limit.`);
  if (n > CHUNK_WARN_COUNT) warnings.push(`${n} chunks are needed at this limit. Use URL or File mode, or run the commands from the console (32 767 characters).`);
  return { chunks, finish, maxLength, totalLength, encodedLength: data.length, warnings };
}

/** Reassemble chunk commands back into the bundle bytes (mirrors what the plugin does). */
export function decodeInline(chunkCommands: string[]): Uint8Array {
  const parts: { i: number; data: string }[] = [];
  for (const cmd of chunkCommands) {
    const m = /^\/vex chunk (\d+)\/(\d+) (\S+)$/.exec(cmd.trim());
    if (!m) throw new Error(`Not a chunk command: ${cmd.slice(0, 40)}`);
    parts.push({ i: Number(m[1]), data: m[3] });
  }
  parts.sort((a, b) => a.i - b.i);
  const joined = parts.map((p) => p.data).join('');
  return inflateRaw(base64UrlDecode(joined));
}

export function commandForMode(mode: 'url' | 'file' | 'inline', opts: { url?: string; bundleName: string; sha256: string }): string {
  if (mode === 'url') return urlCommand(opts.url ?? 'https://example.com/bundle.zip', opts.sha256);
  if (mode === 'file') return fileCommand(opts.bundleName);
  return `/vex apply chunks sha256:${opts.sha256}`;
}

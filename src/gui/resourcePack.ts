/**
 * CONTRACT STUB (Phase 4 replaces the implementation; keep the exported signatures).
 */
import type { Project } from '../model/project';

export interface ResourcePackResult {
  zip: Uint8Array;
  sha1: string;
  /** Human-readable compatibility notes. */
  notes: string[];
  packFormat: number;
}

/** Returns null when the project has no resource-pack content (no background images). */
export async function buildResourcePack(_project: Project): Promise<ResourcePackResult | null> {
  return null;
}

/** pack_format for a Minecraft version label like "1.21.4". */
export function packFormatFor(version: string): number {
  const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(version);
  if (!m) return 46;
  const major = Number(m[1]), minor = Number(m[2]), patch = Number(m[3] ?? 0);
  if (major >= 26) return 97;
  if (minor >= 21) return patch >= 4 ? 46 : 34;
  if (minor === 20) return patch >= 5 ? 32 : patch >= 3 ? 22 : patch >= 2 ? 18 : 15;
  return 15;
}

/** Keeps generated bundle bytes (per project + version) in memory and IndexedDB so history rows can re-download. */
import { get, set, del } from 'idb-keyval';

const mem = new Map<string, Uint8Array>();
const keyFor = (projectId: string, version: number) => `vex-studio:bundle:${projectId}:${version}`;

export async function storeBundle(projectId: string, version: number, bytes: Uint8Array): Promise<void> {
  mem.set(keyFor(projectId, version), bytes);
  try {
    await set(keyFor(projectId, version), bytes);
  } catch {
    /* storage unavailable — memory copy still works for this session */
  }
}

export async function loadBundle(projectId: string, version: number): Promise<Uint8Array | null> {
  const k = keyFor(projectId, version);
  const m = mem.get(k);
  if (m) return m;
  try {
    const v = await get<Uint8Array>(k);
    if (v) mem.set(k, v);
    return v ?? null;
  } catch {
    return null;
  }
}

export async function deleteBundle(projectId: string, version: number): Promise<void> {
  mem.delete(keyFor(projectId, version));
  try {
    await del(keyFor(projectId, version));
  } catch {
    /* ignore */
  }
}

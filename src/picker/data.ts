/**
 * CONTRACT STUB (Phase 2 replaces the implementation; keep the exported signatures).
 */
export type McKind = 'item' | 'block' | 'material' | 'entity' | 'effect' | 'sound' | 'enchantment' | 'particle';

export interface McEntry {
  /** namespaced id without prefix, e.g. "diamond_sword" */
  id: string;
  displayName: string;
  /** optional category / tab */
  category?: string;
}

export interface McData {
  version: string;
  items: McEntry[];
  blocks: McEntry[];
  entities: McEntry[];
  effects: McEntry[];
  sounds: McEntry[];
  enchantments: McEntry[];
  particles: McEntry[];
}

export const SUPPORTED_VERSIONS: string[] = ['1.21.4'];

export async function loadMcData(_version: string): Promise<McData> {
  return { version: _version, items: [], blocks: [], entities: [], effects: [], sounds: [], enchantments: [], particles: [] };
}

/** "minecraft:diamond_sword" | "diamond sword" → "DIAMOND_SWORD" */
export function toBukkit(id: string): string {
  return id.trim().replace(/^minecraft:/i, '').replace(/[\s.\-]+/g, '_').toUpperCase();
}

/** "DIAMOND_SWORD" → "minecraft:diamond_sword" */
export function toNamespaced(id: string): string {
  return 'minecraft:' + id.trim().replace(/^minecraft:/i, '').toLowerCase();
}

import { type SerializedWorkspace, emptyWorkspace } from '../compiler/serialized';

export interface PluginMeta {
  name: string;
  version: string;
  author: string;
  description: string;
  /** Bukkit api-version, e.g. "1.21" */
  apiVersion: string;
}

export interface ProjectSettings {
  sourceComments: boolean;
  /** Target Minecraft version label, e.g. "1.21.4". Used by the picker (Phase 2) and pack format (Phase 4). */
  minecraftVersion: string;
}

export interface Project {
  schemaVersion: 1;
  id: string;
  meta: PluginMeta;
  workspace: SerializedWorkspace;
  settings: ProjectSettings;
  createdAt: string;
  updatedAt: string;
}

export function newProjectId(): string {
  const rnd = globalThis.crypto?.randomUUID?.();
  return rnd ?? `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createProject(name = 'My Plugin'): Project {
  const now = new Date().toISOString();
  return {
    schemaVersion: 1,
    id: newProjectId(),
    meta: { name, version: '1.0.0', author: '', description: '', apiVersion: '1.21' },
    workspace: emptyWorkspace(),
    settings: { sourceComments: true, minecraftVersion: '1.21.4' },
    createdAt: now,
    updatedAt: now,
  };
}

/** plugin.yml-safe name: letters, digits, underscores. */
export function pluginSafeName(name: string): string {
  const s = name.replace(/[^A-Za-z0-9_]+/g, '').replace(/^[0-9]+/, '');
  return s || 'VexPlugin';
}

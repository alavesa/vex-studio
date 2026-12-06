import { type SerializedWorkspace, emptyWorkspace } from '../compiler/serialized';
import type { GuiMenu, ProjectAsset } from './gui';
import { type DeploySettings, defaultDeploySettings } from './bundle';

export interface PluginCommand {
  name: string;
  description?: string;
  usage?: string;
  permission?: string;
  aliases?: string[];
}

export interface PluginPermission {
  name: string;
  description?: string;
  default: 'op' | 'true' | 'false' | 'not op';
}

export interface PluginMeta {
  name: string;
  version: string;
  author: string;
  description: string;
  /** Bukkit api-version, e.g. "1.21" */
  apiVersion: string;
  /** Extra commands (block-defined commands are merged in at export). */
  commands: PluginCommand[];
  permissions: PluginPermission[];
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
  menus: GuiMenu[];
  assets: ProjectAsset[];
  deploy: DeploySettings;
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
    meta: { name, version: '1.0.0', author: '', description: '', apiVersion: '1.21', commands: [], permissions: [] },
    workspace: emptyWorkspace(),
    menus: [],
    assets: [],
    deploy: defaultDeploySettings(),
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

/** Fill in fields missing from older / partial project objects (schema migration for v1). */
export function normalizeProject(p: Partial<Project> & { meta?: Partial<PluginMeta> }): Project {
  const base = createProject(p.meta?.name ?? 'My Plugin');
  return {
    ...base,
    ...p,
    schemaVersion: 1,
    meta: { ...base.meta, ...(p.meta ?? {}), commands: p.meta?.commands ?? [], permissions: p.meta?.permissions ?? [] },
    workspace: p.workspace ?? base.workspace,
    menus: p.menus ?? [],
    assets: p.assets ?? [],
    deploy: { ...base.deploy, ...(p.deploy ?? {}) },
    settings: { ...base.settings, ...(p.settings ?? {}) },
  };
}

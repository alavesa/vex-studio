/**
 * Import an existing Bukkit plugin.yml to prefill metadata, commands and permissions.
 */
import * as yaml from 'js-yaml';
import type { PluginCommand, PluginMeta, PluginPermission } from '../model/project';

export interface PluginYmlImport {
  meta: Partial<PluginMeta>;
  commands: PluginCommand[];
  permissions: PluginPermission[];
  warnings: string[];
}

export function importPluginYml(text: string): PluginYmlImport {
  const doc = yaml.load(text, { schema: yaml.CORE_SCHEMA }) as Record<string, unknown> | null;
  if (!doc || typeof doc !== 'object') throw new Error('plugin.yml is empty or not a mapping');
  const warnings: string[] = [];
  const meta: Partial<PluginMeta> = {};
  if (typeof doc.name === 'string') meta.name = doc.name;
  if (doc.version !== undefined) meta.version = String(doc.version);
  if (typeof doc.description === 'string') meta.description = doc.description;
  if (doc['api-version'] !== undefined) meta.apiVersion = String(doc['api-version']);
  if (typeof doc.author === 'string') meta.author = doc.author;
  else if (Array.isArray(doc.authors)) meta.author = doc.authors.map(String).join(', ');
  if (doc.main && doc.main !== 'dev.vexstudio.loader.VexLoaderPlugin') {
    warnings.push(`main class "${String(doc.main)}" is ignored: Vex plugins always use the Vex loader`);
  }

  const commands: PluginCommand[] = [];
  if (doc.commands && typeof doc.commands === 'object') {
    for (const [name, v] of Object.entries(doc.commands as Record<string, unknown>)) {
      const c = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
      if (name === 'vex') continue;
      commands.push({
        name,
        description: c.description !== undefined ? String(c.description) : undefined,
        usage: c.usage !== undefined ? String(c.usage) : undefined,
        permission: c.permission !== undefined ? String(c.permission) : undefined,
        aliases: Array.isArray(c.aliases) ? c.aliases.map(String) : typeof c.aliases === 'string' ? [c.aliases] : undefined,
      });
    }
  }

  const permissions: PluginPermission[] = [];
  if (doc.permissions && typeof doc.permissions === 'object') {
    for (const [name, v] of Object.entries(doc.permissions as Record<string, unknown>)) {
      const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
      if (name === 'vex.admin') continue;
      const def = p.default === undefined ? 'op' : String(p.default);
      const allowed = ['op', 'true', 'false', 'not op'];
      if (!allowed.includes(def)) warnings.push(`permission ${name}: default "${def}" replaced with "op"`);
      if (p.children) warnings.push(`permission ${name}: children are not supported and were dropped`);
      permissions.push({ name, description: p.description !== undefined ? String(p.description) : undefined, default: (allowed.includes(def) ? def : 'op') as PluginPermission['default'] });
    }
  }
  return { meta, commands, permissions, warnings };
}

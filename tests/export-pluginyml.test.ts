import { describe, it, expect } from 'vitest';
import { load } from 'js-yaml';
import { generatePluginYml, buildPluginYmlDoc, isValidVersion, LOADER_MAIN_CLASS } from '../src/export/pluginYml';
import { createProject } from '../src/model/project';

describe('plugin.yml', () => {
  it('generates a document Bukkit accepts and round-trips through YAML', () => {
    const p = createProject('Welcome Plugin');
    p.meta.version = '1.2.3';
    p.meta.author = 'Piia';
    p.meta.description = 'Greets players: "nice"';
    p.meta.apiVersion = '1.21';
    p.meta.commands = [{ name: '/Heal', description: 'Heals you', usage: '/heal [player]', permission: 'welcome.heal', aliases: ['h', ' H2 '] }];
    p.meta.permissions = [{ name: 'welcome.heal', description: 'Use /heal', default: 'true' }];
    const { yaml, warnings } = generatePluginYml(p, ['shop', 'heal']);
    expect(warnings).toEqual([]);
    const doc = load(yaml) as Record<string, unknown>;
    expect(doc.name).toBe('WelcomePlugin');
    expect(doc.version).toBe('1.2.3');
    expect(doc.main).toBe(LOADER_MAIN_CLASS);
    expect(doc['api-version']).toBe('1.21');
    expect(doc.author).toBe('Piia');
    expect(doc.description).toBe('Greets players: "nice"');
    const commands = doc.commands as Record<string, Record<string, unknown>>;
    expect(Object.keys(commands).sort()).toEqual(['heal', 'shop', 'vex']);
    expect(commands.heal).toEqual({ description: 'Heals you', usage: '/heal [player]', permission: 'welcome.heal', aliases: ['h', 'h2'] });
    expect(commands.shop.usage).toBe('/shop');
    expect(commands.vex.permission).toBe('vex.admin');
    const perms = doc.permissions as Record<string, Record<string, unknown>>;
    expect(perms['welcome.heal']).toEqual({ description: 'Use /heal', default: true });
    expect(perms['vex.admin'].default).toBe('op');
  });

  it('uses authors for several comma-separated names and skips a user "vex" command', () => {
    const p = createProject('X');
    p.meta.author = 'A, B';
    p.meta.commands = [{ name: 'vex' }];
    const { doc, warnings } = buildPluginYmlDoc(p, []);
    expect(doc.authors).toEqual(['A', 'B']);
    expect(doc.author).toBeUndefined();
    expect(warnings.some((w) => /reserved/.test(w))).toBe(true);
    expect(Object.keys(doc.commands)).toEqual(['vex']);
  });

  it('validates versions', () => {
    expect(isValidVersion('1.0.0')).toBe(true);
    expect(isValidVersion('2.1')).toBe(true);
    expect(isValidVersion('1.0.0-beta.1')).toBe(true);
    expect(isValidVersion('v1')).toBe(false);
    expect(isValidVersion('')).toBe(false);
  });
});

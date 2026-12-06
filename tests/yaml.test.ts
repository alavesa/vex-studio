import { describe, it, expect } from 'vitest';
import { projectToYaml, yamlToProject, ProjectYamlError, locateLine, importPluginYml, migrate } from '../src/yaml';
import { exampleProject } from '../src/model/examples';
import { createProject } from '../src/model/project';
import { createMenu, defaultBehavior } from '../src/model/gui';

describe('project.yml round trip', () => {
  it('reproduces the example project exactly', () => {
    const p = exampleProject();
    const text = projectToYaml(p);
    expect(text.startsWith('# Vex Studio project file')).toBe(true);
    expect(yamlToProject(text)).toEqual(p);
  });

  it('round-trips menus, assets, deploy settings and tricky strings', () => {
    const p = createProject('Tricky: "name" #1');
    p.meta.description = 'multi\nline\n  with: colons and  # hashes';
    p.meta.commands = [{ name: 'shop', description: 'Open the shop', aliases: ['s'] }];
    p.meta.permissions = [{ name: 'shop.use', default: 'true' }];
    const m = createMenu('Main');
    m.elements.push({ kind: 'slot', id: 'e1', name: 'Diamond', locked: false, hidden: false, slot: 13, item: { material: 'DIAMOND', amount: 1, name: '&bShiny', lore: ['a', '1.0', 'yes', 'null'] }, behavior: defaultBehavior() });
    p.menus.push(m);
    p.assets.push({ id: 'a1', name: 'logo.png', mime: 'image/png', dataUrl: 'data:image/png;base64,iVBORw0KGgo=', width: 2, height: 2 });
    p.deploy.version = 3;
    p.deploy.history.push({ version: 3, createdAt: '2026-12-06T10:00:00.000Z', mode: 'url', command: '/vex apply https://x/y.zip sha256:ab', sha256: 'ab', size: 12, delta: false, fileHashes: { 'scripts/main.js': 'ab' } });
    p.workspace = { blocks: { languageVersion: 0, blocks: [{ type: 'text', id: 'b1', fields: { TEXT: '007' } }] }, variables: [{ id: 'v1', name: 'score' }] };
    const back = yamlToProject(projectToYaml(p));
    expect(back).toEqual(p);
    // Strings that look like numbers/booleans stay strings.
    expect((back.workspace.blocks!.blocks[0].fields as { TEXT: string }).TEXT).toBe('007');
    expect(back.menus[0].elements[0].kind === 'slot' && back.menus[0].elements[0].item.lore).toEqual(['a', '1.0', 'yes', 'null']);
  });
});

describe('project.yml validation', () => {
  it('reports YAML syntax errors with a line number', () => {
    expect(() => yamlToProject('vex: [\nproject: 1')).toThrow(ProjectYamlError);
    try {
      yamlToProject('vex:\n  format: 1\nproject: {id: x\nplugin:\n  name: a');
    } catch (e) {
      const err = e as ProjectYamlError;
      expect(err.problems[0].line).toBeGreaterThan(0);
    }
  });

  it('reports schema problems with paths and line numbers', () => {
    const text = `vex:
  format: 1
project:
  id: p1
plugin:
  name: My Plugin
  version: 1.0.0
menus:
  - id: m1
    name: Main
    type: chest
    rows: 9
  - id: m2
    name: Other
    type: barrel
`;
    try {
      yamlToProject(text);
      throw new Error('should have thrown');
    } catch (e) {
      const err = e as ProjectYamlError;
      expect(err).toBeInstanceOf(ProjectYamlError);
      const byPath = Object.fromEntries(err.problems.map((p) => [p.path, p]));
      expect(byPath['menus[0].rows'].message).toMatch(/at most 6/);
      expect(byPath['menus[0].rows'].line).toBe(12);
      expect(byPath['menus[1].type'].message).toMatch(/one of chest/);
      expect(byPath['menus[1].type'].line).toBe(15);
    }
  });

  it('rejects unknown top-level keys and missing required keys', () => {
    expect(() => yamlToProject('vex:\n  format: 1\nproject:\n  id: x\nplugin:\n  version: 1\nbanana: 1\n')).toThrow(/2 problems/);
  });

  it('migrates format 0 files and raw project JSON', () => {
    const old = migrate({ vex: { format: 0 }, project: { id: 'x' }, metadata: { name: 'Old', version: '1' }, blocks: { languageVersion: 0, blocks: [] } });
    expect(old.plugin).toEqual({ name: 'Old', version: '1' });
    expect((old.workspace as { blocks: unknown }).blocks).toBeDefined();
    expect((old.vex as { format: number }).format).toBe(1);
    const p = createProject('Json');
    const viaJson = yamlToProject(JSON.stringify(p));
    expect(viaJson).toEqual(p);
  });
});

describe('locateLine', () => {
  const text = `a:\n  b:\n    - x: 1\n    - x: 2\n      y: 3\nc: 4\n`;
  it('finds nested keys and list items', () => {
    expect(locateLine(text, 'a.b[1].y')).toBe(5);
    expect(locateLine(text, 'a.b[0]')).toBe(3);
    expect(locateLine(text, 'c')).toBe(6);
    expect(locateLine(text, 'zzz')).toBeUndefined();
  });
});

describe('plugin.yml import', () => {
  it('prefills metadata, commands and permissions', () => {
    const r = importPluginYml(`name: Shop
version: 2.1
main: com.example.Shop
api-version: '1.21'
authors: [Alice, Bob]
description: A shop
commands:
  shop:
    description: Open the shop
    usage: /shop
    permission: shop.use
    aliases: [s, sh]
  vex: {}
permissions:
  shop.use:
    default: true
  shop.admin:
    default: nope
    children: { shop.use: true }
`);
    expect(r.meta).toEqual({ name: 'Shop', version: '2.1', description: 'A shop', apiVersion: '1.21', author: 'Alice, Bob' });
    expect(r.commands).toEqual([{ name: 'shop', description: 'Open the shop', usage: '/shop', permission: 'shop.use', aliases: ['s', 'sh'] }]);
    expect(r.permissions).toEqual([{ name: 'shop.use', description: undefined, default: 'true' }, { name: 'shop.admin', description: undefined, default: 'op' }]);
    expect(r.warnings.length).toBe(3);
  });
});

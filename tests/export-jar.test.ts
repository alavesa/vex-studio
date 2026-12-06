import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { load } from 'js-yaml';
import { buildJar } from '../src/export/buildJar';
import { createProject } from '../src/model/project';
import { compileProject } from '../src/compiler/compile';
import { b, sh } from '../src/blocks/define';
import { sha256Hex } from '../src/deploy/hash';

async function syntheticLoader(): Promise<Uint8Array> {
  const zip = new JSZip();
  zip.file('META-INF/MANIFEST.MF', 'Manifest-Version: 1.0\n');
  zip.file('dev/vexstudio/loader/VexLoaderPlugin.class', new Uint8Array([0xca, 0xfe, 0xba, 0xbe]));
  zip.file('plugin.yml', 'name: VexLoader\nversion: 0.0.0\nmain: dev.vexstudio.loader.VexLoaderPlugin\n');
  zip.file('scripts/default.js', '// default script from the loader');
  return zip.generateAsync({ type: 'uint8array' });
}

describe('buildJar', () => {
  it('injects plugin.yml, scripts, gui, manifest and README into the loader jar', async () => {
    const project = createProject('Jar Test');
    project.meta.version = '2.0.0';
    project.workspace = {
      variables: [],
      blocks: { languageVersion: 0, blocks: [b('vex_event_command', { NAME: 'hello' }, { DO: b('vex_reply', {}, { TEXT: sh.text('hi') }) })] },
    };
    project.menus = [{ id: 'm', name: 'Shop Menu', type: 'hopper', rows: 1, title: 'Shop', elements: [] }];
    const compiled = await compileProject(project);
    const r = await buildJar({ project, compiled, loaderBytes: await syntheticLoader(), version: 1, createdAt: '2026-01-01T00:00:00.000Z' });

    expect(r.jarName).toBe('JarTest-2.0.0.jar');
    expect(r.entries).toEqual([
      'META-INF/MANIFEST.MF',
      'README.md',
      'dev/vexstudio/loader/VexLoaderPlugin.class',
      'gui/Shop_Menu.json',
      'plugin.yml',
      'scripts/main.js',
      'vex-manifest.json',
    ]);
    // The loader's own defaults were replaced, the class file was kept.
    expect(r.entries).not.toContain('scripts/default.js');

    const zip = await JSZip.loadAsync(r.jar);
    expect(r.jar[0]).toBe(0x50);
    const yml = load(await zip.file('plugin.yml')!.async('string')) as Record<string, unknown>;
    expect(yml.name).toBe('JarTest');
    expect(yml.version).toBe('2.0.0');
    expect(Object.keys(yml.commands as object).sort()).toEqual(['hello', 'vex']);

    const manifest = JSON.parse(await zip.file('vex-manifest.json')!.async('string'));
    expect(manifest.version).toBe(1);
    expect(manifest.plugin.name).toBe('JarTest');
    expect(Object.keys(manifest.files).sort()).toEqual(['gui/Shop_Menu.json', 'scripts/main.js']);
    for (const [path, info] of Object.entries<{ sha256: string; size: number }>(manifest.files)) {
      const bytes = await zip.file(path)!.async('uint8array');
      expect(await sha256Hex(bytes)).toBe(info.sha256);
      expect(bytes.length).toBe(info.size);
    }
    expect(await zip.file('scripts/main.js')!.async('string')).toContain('vex.command("hello"');
    expect(await zip.file('README.md')!.async('string')).toContain('/vex status');
    expect(r.sizes['plugin.yml']).toBeGreaterThan(10);
    expect(r.pack).toBeNull();
  });
});

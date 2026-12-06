import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import JSZip from 'jszip';
import { exampleProject } from '../src/model/examples';
import { compileProject } from '../src/compiler/compile';
import { buildJar } from '../src/export/buildJar';

const jarPath = new URL('../public/vex-loader.jar', import.meta.url).pathname;

describe.skipIf(!existsSync(jarPath))('export against the real loader jar', () => {
  it('injects project files into the prebuilt loader and keeps it a valid jar', async () => {
    const project = exampleProject();
    const compiled = await compileProject(project);
    expect(compiled.ok).toBe(true);
    const loader = new Uint8Array(readFileSync(jarPath));
    const result = await buildJar({ project, compiled, loaderBytes: loader });
    const zip = await JSZip.loadAsync(result.jar);
    const names = Object.keys(zip.files);
    expect(names).toContain('plugin.yml');
    expect(names).toContain('scripts/main.js');
    expect(names).toContain('vex-manifest.json');
    expect(names).toContain('README.md');
    expect(names.some((n) => n.startsWith('dev/vexstudio/loader/VexLoaderPlugin'))).toBe(true);
    const yml = await zip.file('plugin.yml')!.async('string');
    expect(yml).toContain('name: WelcomePlugin');
    expect(yml).toContain('main: dev.vexstudio.loader.VexLoaderPlugin');
    expect(yml).toMatch(/heal:/);
    const manifest = JSON.parse(await zip.file('vex-manifest.json')!.async('string'));
    expect(manifest.files['scripts/main.js'].sha256).toMatch(/^[0-9a-f]{64}$/);
  }, 60_000);
});

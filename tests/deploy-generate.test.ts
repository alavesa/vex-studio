import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { createProject } from '../src/model/project';
import { compileProject } from '../src/compiler/compile';
import { generateDeployment, recordDeployment } from '../src/deploy/generate';
import { generateSigningKey } from '../src/deploy/keys';
import { verifyManifest } from '../src/deploy/bundle';
import { decodeInline } from '../src/deploy/commands';
import { b, sh } from '../src/blocks/define';

async function project(text = 'hi') {
  const p = createProject('Gen Test');
  p.workspace = { variables: [], blocks: { languageVersion: 0, blocks: [b('vex_event_join', {}, { DO: b('vex_broadcast', {}, { TEXT: sh.text(text) }, { id: 'bc' }) }, { id: 'hat' })] } };
  p.menus = [{ id: 'm1', name: 'Main', type: 'chest', rows: 3, title: 'Main', elements: [] }];
  return p;
}

describe('generateDeployment', () => {
  it('first deployment is full, bumps the version and records hashes', async () => {
    const p = await project();
    const compiled = await compileProject(p);
    const g = await generateDeployment(p, compiled, { mode: 'url', delta: true, signingKey: null, inlineLimit: 256, url: 'https://h.example/b.zip' });
    expect(g.version).toBe(1);
    expect(g.record.delta).toBe(false); // no history → full even though delta requested
    expect(g.summary.firstDeploy).toBe(true);
    expect(g.summary.blocksAdded).toBe(2);
    expect(g.command).toBe(`/vex apply https://h.example/b.zip sha256:${g.sha256}`);
    expect(g.bundleName).toBe('GenTest-v1.vex.zip');
    expect(Object.keys(g.record.fileHashes).sort()).toEqual(['gui/Main.json', 'scripts/main.js']);
    expect(Object.keys(g.record.blockHashes!).sort()).toEqual(['bc', 'hat']);
    const p2 = recordDeployment(p, g);
    expect(p2.deploy.version).toBe(1);
    expect(p2.deploy.history[0].version).toBe(1);
  });

  it('second deployment as delta ships only changed files and summarises block changes', async () => {
    const p = await project('one');
    let compiled = await compileProject(p);
    const g1 = await generateDeployment(p, compiled, { mode: 'file', delta: false, signingKey: null, inlineLimit: 256 });
    const p2 = recordDeployment(p, g1);
    // change the broadcast text, add a block, remove the menu
    p2.workspace.blocks!.blocks[0].inputs!.DO.block!.inputs!.TEXT.block!.fields!.TEXT = 'two';
    p2.workspace.blocks!.blocks[0].inputs!.DO.block!.next = { block: b('vex_console_log', {}, { TEXT: sh.text('x') }, { id: 'log' }) };
    p2.menus = [];
    compiled = await compileProject(p2);
    const g2 = await generateDeployment(p2, compiled, { mode: 'file', delta: true, signingKey: null, inlineLimit: 256 });
    expect(g2.version).toBe(2);
    expect(g2.record.delta).toBe(true);
    expect(g2.manifest.delta).toEqual({ baseVersion: 1, removed: ['gui/Main.json'] });
    expect(Object.keys(g2.manifest.files)).toEqual(['scripts/main.js']);
    expect(g2.summary.blocksAdded).toBe(1);
    expect(g2.summary.blocksChanged).toBe(2); // bc changed, hat contains bc
    expect(g2.summary.blocksRemoved).toBe(0);
    expect(g2.summary.scriptsChanged).toBe(true);
    expect(g2.summary.menusChanged).toEqual(['Main']);
    expect(g2.summary.files.find((f) => f.path === 'gui/Main.json')?.status).toBe('removed');
    expect(g2.command).toBe('/vex apply file:GenTest-v2.vex.zip');
    const zip = await JSZip.loadAsync(g2.bytes);
    expect(Object.keys(zip.files).sort()).toEqual(['scripts/main.js', 'vex-manifest.json']);
  });

  it('signs when a key is given and inline mode yields decodable chunks', async () => {
    const p = await project();
    const compiled = await compileProject(p);
    const key = await generateSigningKey();
    const g = await generateDeployment(p, compiled, { mode: 'inline', delta: false, signingKey: key, inlineLimit: 256 });
    expect(await verifyManifest(g.manifest, key.publicKeyBase64)).toBe(true);
    expect(g.inline).not.toBeNull();
    expect(g.command).toBe(`/vex apply chunks sha256:${g.sha256}`);
    const bytes = decodeInline(g.inline!.chunks);
    expect([...bytes]).toEqual([...g.bytes]);
  });

  it('refuses when the project has compile errors', async () => {
    const p = createProject('Bad');
    p.workspace = { variables: [], blocks: { languageVersion: 0, blocks: [b('vex_event_join', {}, { DO: b('vex_broadcast') })] } };
    const compiled = await compileProject(p);
    await expect(generateDeployment(p, compiled, { mode: 'url', delta: false, signingKey: null, inlineLimit: 256 })).rejects.toThrow(/block errors/);
  });
});

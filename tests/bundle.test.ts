import { describe, it, expect } from 'vitest';
import { createProject } from '../src/model/project';
import { compileProject } from '../src/compiler/compile';
import { canonicalJson, type DeployRecord } from '../src/model/bundle';
import {
  buildProjectFiles, hashFiles, computeDelta, buildManifest, buildBundleZip, signManifest, verifyManifest, signingPayload, blockFingerprints,
} from '../src/deploy/bundle';
import { generateSigningKey, importSigningKey, importPublicKey } from '../src/deploy/keys';
import { sha256Hex, base64UrlEncode, base64UrlDecode, base64Encode, base64Decode } from '../src/deploy/hash';
import { b, sh } from '../src/blocks/define';
import JSZip from 'jszip';

async function sampleProject() {
  const p = createProject('Bundle Test');
  p.workspace = {
    variables: [],
    blocks: { languageVersion: 0, blocks: [b('vex_event_join', {}, { DO: b('vex_broadcast', {}, { TEXT: sh.text('hi') }, { id: 'bc' }) }, { id: 'hat', x: 1, y: 2 })] },
  };
  p.menus = [{ id: 'm1', name: 'Main', type: 'chest', rows: 3, title: '&8Main', elements: [] }];
  const compiled = await compileProject(p);
  expect(compiled.ok).toBe(true);
  return { p, compiled };
}

describe('hash helpers', () => {
  it('sha256 matches a known vector', async () => {
    expect(await sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
  it('base64url round-trips without padding', () => {
    const bytes = new Uint8Array([0, 1, 2, 250, 251, 252, 253, 254, 255]);
    const enc = base64UrlEncode(bytes);
    expect(enc).not.toMatch(/[+/=]/);
    expect([...base64UrlDecode(enc)]).toEqual([...bytes]);
    expect([...base64Decode(base64Encode(bytes))]).toEqual([...bytes]);
  });
});

describe('canonicalJson', () => {
  it('sorts keys recursively and keeps arrays in order', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: 2 } })).toBe('{"a":{"c":2,"d":[3,{"y":2,"z":1}]},"b":1}');
  });
});

describe('bundle builder', () => {
  it('collects scripts and menu files and hashes them', async () => {
    const { p, compiled } = await sampleProject();
    const files = await buildProjectFiles(p, compiled);
    expect(Object.keys(files.files).sort()).toEqual(['gui/Main.json', 'scripts/main.js']);
    const hashes = await hashFiles(files.files);
    expect(hashes['scripts/main.js'].sha256).toBe(await sha256Hex(compiled.files['scripts/main.js']));
    expect(hashes['scripts/main.js'].size).toBeGreaterThan(50);
  });

  it('computes deltas (added / changed / removed / unchanged)', () => {
    const d = computeDelta({ a: '1', b: '2', c: '3' }, { a: '1', b: 'x', d: '4' });
    expect(d).toEqual({ added: ['c'], changed: ['b'], removed: ['d'], unchanged: ['a'] });
  });

  it('builds a full manifest with plugin info and the vex command', async () => {
    const { p, compiled } = await sampleProject();
    p.meta.commands = [{ name: 'shop' }];
    p.meta.permissions = [{ name: 'shop.use', default: 'true' }];
    const files = await buildProjectFiles(p, compiled);
    const hashes = await hashFiles(files.files);
    const { manifest, includedPaths, delta } = buildManifest({ project: p, compiled, hashes, version: 3, createdAt: '2026-01-01T00:00:00.000Z' });
    expect(delta).toBeNull();
    expect(includedPaths).toEqual(['gui/Main.json', 'scripts/main.js']);
    expect(manifest.version).toBe(3);
    expect(manifest.plugin.name).toBe('BundleTest');
    expect(manifest.plugin.commands).toEqual(['shop', 'vex']);
    expect(manifest.plugin.permissions).toEqual([{ name: 'shop.use', default: 'true' }, { name: 'vex.admin', default: 'op' }]);
    expect(manifest.delta).toBeUndefined();
    expect(manifest.pack).toBeUndefined();
  });

  it('builds a delta manifest containing only changed/added files and listing removed ones', async () => {
    const { p, compiled } = await sampleProject();
    const files = await buildProjectFiles(p, compiled);
    const hashes = await hashFiles(files.files);
    const base: DeployRecord = {
      version: 1, createdAt: '', mode: 'url', command: '', sha256: '', size: 0, delta: false,
      fileHashes: { 'scripts/main.js': 'old', 'gui/Main.json': hashes['gui/Main.json'].sha256, 'gui/Old.json': 'gone' },
    };
    const { manifest, includedPaths, delta } = buildManifest({ project: p, compiled, hashes, version: 2, deltaBase: base });
    expect(includedPaths).toEqual(['scripts/main.js']);
    expect(Object.keys(manifest.files)).toEqual(['scripts/main.js']);
    expect(manifest.delta).toEqual({ baseVersion: 1, removed: ['gui/Old.json'] });
    expect(delta?.unchanged).toEqual(['gui/Main.json']);
  });

  it('produces a deterministic zip with the manifest first', async () => {
    const { p, compiled } = await sampleProject();
    const files = await buildProjectFiles(p, compiled);
    const hashes = await hashFiles(files.files);
    const { manifest } = buildManifest({ project: p, compiled, hashes, version: 1, createdAt: '2026-01-01T00:00:00.000Z' });
    const a = await buildBundleZip(files.files, manifest);
    const b2 = await buildBundleZip(files.files, manifest);
    expect(a.sha256).toBe(b2.sha256);
    expect(a.entries[0]).toBe('vex-manifest.json');
    const zip = await JSZip.loadAsync(a.bytes);
    const names = Object.keys(zip.files).sort();
    expect(names).toEqual(['gui/Main.json', 'scripts/main.js', 'vex-manifest.json']);
    const m = JSON.parse(await zip.file('vex-manifest.json')!.async('string'));
    expect(m.files['scripts/main.js'].sha256).toBe(hashes['scripts/main.js'].sha256);
    expect(await sha256Hex(await zip.file('scripts/main.js')!.async('uint8array'))).toBe(hashes['scripts/main.js'].sha256);
  });

  it('refuses to zip a delta that references a missing file', async () => {
    const { p, compiled } = await sampleProject();
    const files = await buildProjectFiles(p, compiled);
    const hashes = await hashFiles(files.files);
    const { manifest } = buildManifest({ project: p, compiled, hashes, version: 1 });
    await expect(buildBundleZip({}, manifest, ['scripts/main.js'])).rejects.toThrow(/missing file/);
  });

  it('fingerprints blocks ignoring their position', async () => {
    const { p } = await sampleProject();
    const f1 = await blockFingerprints(p);
    expect(Object.keys(f1).sort()).toEqual(['bc', 'hat']);
    p.workspace.blocks!.blocks[0].x = 500;
    const f2 = await blockFingerprints(p);
    expect(f2).toEqual(f1);
    p.workspace.blocks!.blocks[0].inputs!.DO.block!.inputs!.TEXT.block!.fields!.TEXT = 'changed';
    const f3 = await blockFingerprints(p);
    expect(f3.bc).not.toBe(f1.bc);
    expect(f3.hat).not.toBe(f1.hat); // parent contains the child
  });
});

describe('signing', () => {
  it('signs the canonical manifest and verifies with the raw public key', async () => {
    const { p, compiled } = await sampleProject();
    const files = await buildProjectFiles(p, compiled);
    const hashes = await hashFiles(files.files);
    const { manifest } = buildManifest({ project: p, compiled, hashes, version: 1, createdAt: '2026-01-01T00:00:00.000Z' });
    const key = await generateSigningKey();
    const signed = await signManifest(manifest, key.privateKey, key.publicKeyBase64);
    expect(signed.signature?.alg).toBe('ed25519');
    expect(base64Decode(signed.signature!.publicKey).length).toBe(32);
    expect(await verifyManifest(signed)).toBe(true);
    expect(await verifyManifest(signed, key.publicKeyBase64)).toBe(true);
    // Signature payload excludes the signature itself
    expect(new TextDecoder().decode(signingPayload(signed))).not.toContain('"signature"');
    // Tampering breaks verification
    const tampered = { ...signed, version: 99 };
    expect(await verifyManifest(tampered)).toBe(false);
    // A different key is rejected
    const other = await generateSigningKey();
    expect(await verifyManifest(signed, other.publicKeyBase64)).toBe(false);
    // Manual verify with raw import (what the plugin does)
    const pub = await importPublicKey(key.publicKeyBase64);
    const ok = await crypto.subtle.verify({ name: 'Ed25519' }, pub, base64Decode(signed.signature!.value) as unknown as ArrayBuffer, signingPayload(signed) as unknown as ArrayBuffer);
    expect(ok).toBe(true);
  });

  it('backup JSON round-trips to the same public key', async () => {
    const key = await generateSigningKey();
    const again = await importSigningKey(key.backupJson);
    expect(again.publicKeyBase64).toBe(key.publicKeyBase64);
  });
});

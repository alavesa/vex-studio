import { describe, it, expect } from 'vitest';
import { urlCommand, fileCommand, inlineCommands, decodeInline, bundleFileName, COMMAND_LIMITS, CHUNK_WARN_COUNT } from '../src/deploy/commands';
import { createProject } from '../src/model/project';

const sha = 'a'.repeat(64);

describe('deploy commands', () => {
  it('formats URL and file commands', () => {
    expect(urlCommand(' https://h.example/b.zip ', sha)).toBe(`/vex apply https://h.example/b.zip sha256:${sha}`);
    expect(fileCommand('MyPlugin-v3.vex.zip')).toBe('/vex apply file:MyPlugin-v3.vex.zip');
    expect(bundleFileName(createProject('My Plugin!'), 3)).toBe('MyPlugin-v3.vex.zip');
  });

  it('splits inline data into chunks that respect the limit and round-trip', () => {
    const bytes = new Uint8Array(5000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = (i * 7919) % 256;
    for (const { limit } of COMMAND_LIMITS) {
      const r = inlineCommands(bytes, sha, limit);
      expect(r.maxLength).toBeLessThanOrEqual(limit);
      expect(r.finish).toBe(`/vex apply chunks sha256:${sha}`);
      for (const c of r.chunks) expect(c).toMatch(/^\/vex chunk \d+\/\d+ [A-Za-z0-9_-]+$/);
      expect(r.chunks.every((c) => c.length <= limit)).toBe(true);
      expect([...decodeInline(r.chunks)]).toEqual([...bytes]);
      expect(r.totalLength).toBe(r.chunks.reduce((a, c) => a + c.length, 0) + r.finish.length);
    }
  });

  it('reassembles chunks given out of order', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(1200));
    const r = inlineCommands(bytes, sha, 256);
    expect(r.chunks.length).toBeGreaterThan(1);
    const shuffled = [...r.chunks].reverse();
    expect([...decodeInline(shuffled)]).toEqual([...bytes]);
  });

  it('warns when the chat limit forces too many chunks', () => {
    const bytes = crypto.getRandomValues(new Uint8Array(40000));
    const r = inlineCommands(bytes, sha, 256);
    expect(r.chunks.length).toBeGreaterThan(CHUNK_WARN_COUNT);
    expect(r.warnings.some((w) => /chunks are needed/.test(w))).toBe(true);
    const big = inlineCommands(bytes, sha, 32767);
    expect(big.chunks.length).toBeLessThan(5);
    expect(big.warnings).toEqual([]);
  });

  it('compresses: encoded length is smaller than raw base64 for compressible data', () => {
    const bytes = new TextEncoder().encode('x'.repeat(10000));
    const r = inlineCommands(bytes, sha, 32767);
    expect(r.encodedLength).toBeLessThan(200);
    expect(r.chunks.length).toBe(1);
  });
});

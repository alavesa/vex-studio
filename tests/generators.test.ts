import { describe, it, expect } from 'vitest';
import { ensureBlocksRegistered } from '../src/blocks';
import { allBlockSpecs, requiredInputsOf } from '../src/compiler/registry';
import { compileFragment, normalizeCode } from '../src/compiler/testing';
import { formatJs } from '../src/compiler/format';

ensureBlocksRegistered();
const specs = allBlockSpecs();

describe('block registry', () => {
  it('registers a healthy number of blocks', () => {
    expect(specs.length).toBeGreaterThan(90);
  });

  it('every block has at least one example', () => {
    const missing = specs.filter((s) => s.examples.length === 0).map((s) => s.type);
    expect(missing).toEqual([]);
  });

  it('custom blocks have a Blockly definition, built-ins do not', () => {
    for (const s of specs) {
      if (s.type.startsWith('vex_')) expect(s.definition, s.type).toBeDefined();
      else expect(s.definition, s.type).toBeUndefined();
    }
  });

  it('shadows reference required inputs or known optional ones', () => {
    for (const s of specs) {
      if (!s.definition || !s.shadows) continue;
      const required = requiredInputsOf(s);
      for (const name of Object.keys(s.shadows)) expect(required, `${s.type}.${name}`).toContain(name);
    }
  });
});

describe('block generators (one test per example)', () => {
  for (const spec of specs) {
    for (const example of spec.examples) {
      it(`${spec.type}: ${example.name}`, async () => {
        const { code, diagnostics } = compileFragment(example.block, example.scope ?? []);
        const errors = diagnostics.filter((d) => d.severity === 'error');
        expect(errors, JSON.stringify(errors)).toEqual([]);
        // The fragment must be syntactically valid JS (wrap expressions / awaits in an async fn).
        const wrapped = spec.kind === 'reporter' ? `async function f(){ return (${code}); }` : `async function f(){ ${code} }`;
        const formatted = await formatJs(wrapped);
        const norm = normalizeCode(formatted);
        for (const exp of example.expect) {
          expect(norm, `expected «${exp}» in:\n${formatted}`).toContain(normalizeCode(exp));
        }
      });
    }
  }
});

/**
 * Helpers for unit-testing block generators without a browser or Blockly instance.
 */
import { DiagnosticSink, type Diagnostic } from './diagnostics';
import { NameTable } from './names';
import { Generator, Scope } from './context';
import { emitExpression, emitStatements } from './emit';
import { declare, id, member, type Stmt } from './ast';
import type { SerializedBlock, SerializedVariable } from './serialized';
import { getBlockSpec } from './registry';
import { ensureBlocksRegistered } from '../blocks';

export interface FragmentResult {
  code: string;
  diagnostics: Diagnostic[];
}

/** Generate code for a single block (and anything connected to it). */
export function compileFragment(block: SerializedBlock, scopeNames: string[] = [], variables: SerializedVariable[] = []): FragmentResult {
  ensureBlocksRegistered();
  const sink = new DiagnosticSink();
  const names = new NameTable();
  for (const v of variables) names.get(v.id, v.name);
  const gen = new Generator(sink, names, { sourceComments: false });
  const spec = getBlockSpec(block.type);
  if (!spec) return { code: '', diagnostics: [{ severity: 'error', message: `Unknown block ${block.type}` }] };

  const scope = new Scope('handler');
  scope.bind('event', id('event'));
  for (const n of scopeNames) scope.bind(n, id(n), declare(n, member(id('event'), n), true));

  let code: string;
  if (spec.kind === 'hat') {
    const stmt = gen.hat(block);
    code = stmt ? emitStatements([stmt]) : '';
  } else if (spec.kind === 'reporter') {
    code = emitExpression(gen.expression(block, scope));
  } else {
    const stmts: Stmt[] = gen.statements(block, scope);
    code = emitStatements(stmts);
  }
  return { code, diagnostics: sink.items };
}

/** Collapse whitespace so tests can compare formatted and unformatted code loosely. */
export function normalizeCode(s: string): string {
  return s.replace(/\s+/g, ' ').replace(/\s*([(){}[\],;.])\s*/g, '$1').trim();
}

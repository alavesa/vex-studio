import type { Expr, Stmt } from './ast';
import type { SerializedBlock } from './serialized';
import type { GenContext } from './context';

export type CategoryId =
  | 'events' | 'player' | 'world' | 'blocks' | 'items' | 'entities' | 'commands'
  | 'messages' | 'gui' | 'control' | 'variables' | 'functions' | 'math' | 'text' | 'lists';

export type BlockKind = 'hat' | 'statement' | 'reporter';

/** One worked example per block, used both as documentation and as a unit test. */
export interface BlockExample {
  name: string;
  block: SerializedBlock;
  /**
   * Substrings that must appear in the generated code (whitespace-normalized).
   * For hats the whole handler is generated; for statements/reporters only the fragment.
   */
  expect: string[];
  /** Context names available to the example (e.g. ['player']). */
  scope?: string[];
}

export interface BlockSpec {
  type: string;
  kind: BlockKind;
  category: CategoryId;
  /** Short human label used in source comments and the problems list. */
  label: string;
  /** Blockly JSON definition. Omitted for Blockly's built-in blocks. */
  definition?: Record<string, unknown>;
  /** Default shadow blocks for value inputs when shown in the palette. */
  shadows?: Record<string, SerializedBlock>;
  /** Value inputs that must be connected. Defaults to all `input_value` args of `definition`. */
  requiredInputs?: string[];
  /** For hats: which context names the handler body may use. */
  provides?: string[];
  /** Whether to list the block in the toolbox. Default true. */
  inToolbox?: boolean;
  /**
   * Generate AST. Reporters return an Expr; statements return a Stmt or Stmt[];
   * hats return the registration Stmt (e.g. `vex.on(...)`).
   */
  toAst: (ctx: GenContext) => Expr | Stmt | Stmt[];
  examples: BlockExample[];
  help?: string;
}

const specs = new Map<string, BlockSpec>();

export function registerBlock(spec: BlockSpec): BlockSpec {
  if (specs.has(spec.type)) throw new Error(`Block type already registered: ${spec.type}`);
  specs.set(spec.type, spec);
  return spec;
}

export function registerBlocks(list: BlockSpec[]): void {
  for (const s of list) registerBlock(s);
}

export function getBlockSpec(type: string): BlockSpec | undefined {
  return specs.get(type);
}

export function allBlockSpecs(): BlockSpec[] {
  return [...specs.values()];
}

export function requiredInputsOf(spec: BlockSpec): string[] {
  if (spec.requiredInputs) return spec.requiredInputs;
  const def = spec.definition;
  if (!def) return [];
  const out: string[] = [];
  for (let i = 0; i < 10; i++) {
    const args = def[`args${i}`] as Array<{ type: string; name?: string }> | undefined;
    if (!args) continue;
    for (const a of args) if (a.type === 'input_value' && a.name) out.push(a.name);
  }
  return out;
}

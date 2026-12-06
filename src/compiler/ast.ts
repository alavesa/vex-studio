/**
 * Typed AST for generated plugin scripts.
 *
 * Block generators produce these nodes; `emit.ts` turns them into JavaScript.
 * Keeping a small, explicit node set means every block maps to the same
 * handful of constructs, and the emitter is the only place that knows JS syntax.
 */

export type BinaryOp =
  | '+' | '-' | '*' | '/' | '%' | '**'
  | '===' | '!==' | '==' | '!=' | '<' | '<=' | '>' | '>=' | '??'
  | '&&' | '||';

export type Expr =
  | { kind: 'literal'; value: string | number | boolean | null }
  | { kind: 'id'; name: string }
  | { kind: 'member'; object: Expr; property: string }
  | { kind: 'index'; object: Expr; index: Expr }
  | { kind: 'call'; callee: Expr; args: Expr[]; await?: boolean }
  | { kind: 'binary'; op: BinaryOp; left: Expr; right: Expr }
  | { kind: 'unary'; op: '!' | '-'; operand: Expr }
  | { kind: 'array'; elements: Expr[] }
  | { kind: 'object'; props: { key: string; value: Expr }[] }
  | { kind: 'template'; parts: (string | Expr)[] }
  | { kind: 'arrow'; params: string[]; body: Stmt[]; async?: boolean }
  | { kind: 'raw'; code: string };

export interface StmtMeta {
  /** Blockly block id this statement came from (for source comments). */
  blockId?: string;
  /** Human-readable label of the block (for source comments). */
  blockLabel?: string;
  /** User-written block comment, emitted above the statement. */
  comment?: string;
}

export type StmtBody =
  | { kind: 'expr'; expr: Expr }
  | { kind: 'if'; branches: { test: Expr; body: Stmt[] }[]; otherwise?: Stmt[] }
  | { kind: 'for-count'; times: Expr; body: Stmt[] }
  | { kind: 'while'; test: Expr; body: Stmt[] }
  | { kind: 'for-each'; name: string; iterable: Expr; body: Stmt[]; declare?: boolean }
  | { kind: 'declare'; name: string; init?: Expr; constant?: boolean }
  | { kind: 'assign'; target: Expr; value: Expr; op?: '=' | '+=' | '-=' }
  | { kind: 'return'; value?: Expr }
  | { kind: 'break' }
  | { kind: 'continue' }
  | { kind: 'comment'; text: string }
  | { kind: 'function'; name: string; params: string[]; body: Stmt[]; async?: boolean };

export type Stmt = StmtBody & StmtMeta;

export interface Program {
  /** Comment lines placed at the top of the file. */
  header: string[];
  /** Global variable declarations. */
  globals: Stmt[];
  /** Custom function declarations. */
  functions: Stmt[];
  /** Event / command / scheduler registrations. */
  handlers: Stmt[];
}

/* ------------------------------------------------------------------ */
/* Builders — terse helpers used by block generators                    */
/* ------------------------------------------------------------------ */

export const lit = (value: string | number | boolean | null): Expr => ({ kind: 'literal', value });
export const id = (name: string): Expr => ({ kind: 'id', name });
export const member = (object: Expr, property: string): Expr => ({ kind: 'member', object, property });
export const index = (object: Expr, idx: Expr): Expr => ({ kind: 'index', object, index: idx });
export const call = (callee: Expr, ...args: Expr[]): Expr => ({ kind: 'call', callee, args });
export const awaitCall = (callee: Expr, ...args: Expr[]): Expr => ({ kind: 'call', callee, args, await: true });
export const binary = (op: BinaryOp, left: Expr, right: Expr): Expr => ({ kind: 'binary', op, left, right });
export const not = (operand: Expr): Expr => ({ kind: 'unary', op: '!', operand });
export const neg = (operand: Expr): Expr => ({ kind: 'unary', op: '-', operand });
export const array = (...elements: Expr[]): Expr => ({ kind: 'array', elements });
export const object = (props: Record<string, Expr>): Expr => ({
  kind: 'object',
  props: Object.entries(props).map(([key, value]) => ({ key, value })),
});
export const template = (...parts: (string | Expr)[]): Expr => ({ kind: 'template', parts });
export const raw = (code: string): Expr => ({ kind: 'raw', code });
export const arrow = (params: string[], body: Stmt[], async = false): Expr => ({ kind: 'arrow', params, body, async });

/** `vex.<path>` — the runtime API root exposed by the loader plugin. */
export const vex = (...path: string[]): Expr => path.reduce<Expr>((acc, p) => member(acc, p), id('vex'));
/** `vex.<method>(...args)` */
export const vexCall = (method: string, ...args: Expr[]): Expr => call(vex(method), ...args);
/** `<object>.<method>(...args)` */
export const method = (obj: Expr, name: string, ...args: Expr[]): Expr => call(member(obj, name), ...args);

export const exprStmt = (expr: Expr): Stmt => ({ kind: 'expr', expr });
export const declare = (name: string, init?: Expr, constant = false): Stmt => ({ kind: 'declare', name, init, constant });
export const assign = (target: Expr, value: Expr, op: '=' | '+=' | '-=' = '='): Stmt => ({ kind: 'assign', target, value, op });
export const ret = (value?: Expr): Stmt => ({ kind: 'return', value });
export const comment = (text: string): Stmt => ({ kind: 'comment', text });

export function isLiteral(e: Expr, type?: 'string' | 'number' | 'boolean'): e is { kind: 'literal'; value: string | number | boolean | null } {
  return e.kind === 'literal' && (type === undefined || typeof e.value === type);
}

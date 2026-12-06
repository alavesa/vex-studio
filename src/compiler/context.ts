import {
  type Expr, type Stmt, declare, exprStmt, id, isLiteral, lit, member, raw, vexCall, arrow, call,
} from './ast';
import { type SerializedBlock, type SerializedVariableField, inputBlock, chain, isDisabled } from './serialized';
import type { Diagnostic, DiagnosticSink, Severity } from './diagnostics';
import type { NameTable } from './names';
import { getBlockSpec, type BlockSpec } from './registry';

/** Names available inside a handler/function body, mapped to the expression that yields them. */
export class Scope {
  private bindings = new Map<string, { expr: Expr; declare?: Stmt }>();
  private used: string[] = [];

  constructor(public readonly kind: 'handler' | 'function' | 'top') {}

  bind(name: string, expr: Expr, declaration?: Stmt): this {
    this.bindings.set(name, { expr, declare: declaration });
    return this;
  }

  has(name: string): boolean {
    return this.bindings.has(name);
  }

  use(name: string): Expr | undefined {
    const b = this.bindings.get(name);
    if (!b) return undefined;
    if (!this.used.includes(name)) this.used.push(name);
    return b.expr;
  }

  /** Declarations (`const player = event.player;`) for the bindings that were actually used. */
  declarations(): Stmt[] {
    const out: Stmt[] = [];
    for (const name of this.used) {
      const d = this.bindings.get(name)?.declare;
      if (d) out.push(d);
    }
    return out;
  }
}

/** Facts collected during generation that other exporters need (plugin.yml, GUI linking…). */
export interface GenMeta {
  commands: Map<string, string>; // command name → block id
  menus: Set<string>;
}

export interface GeneratorOptions {
  sourceComments?: boolean;
}

/** Walks serialized blocks, dispatching to the registered spec of each block type. */
export class Generator {
  readonly meta: GenMeta = { commands: new Map(), menus: new Set() };

  constructor(
    readonly sink: DiagnosticSink,
    readonly names: NameTable,
    readonly opts: GeneratorOptions = {},
  ) {}

  spec(block: SerializedBlock): BlockSpec | undefined {
    const spec = getBlockSpec(block.type);
    if (!spec) {
      this.sink.report({ severity: 'error', message: `Unknown block type "${block.type}"`, blockId: block.id, blockType: block.type });
    }
    return spec;
  }

  /** Generate a whole statement chain starting at `first`. */
  statements(first: SerializedBlock | undefined, scope: Scope): Stmt[] {
    const out: Stmt[] = [];
    for (const block of chain(first)) {
      if (isDisabled(block)) continue;
      out.push(...this.statement(block, scope));
    }
    return out;
  }

  statement(block: SerializedBlock, scope: Scope): Stmt[] {
    const spec = this.spec(block);
    if (!spec) return [];
    const ctx = new GenContext(this, block, spec, scope);
    if (spec.kind === 'hat') {
      ctx.report('An event block cannot be placed inside another stack', 'error');
      return [];
    }
    const result = spec.toAst(ctx);
    const stmts: Stmt[] = Array.isArray(result)
      ? result
      : isExpr(result)
        ? [exprStmt(result)]
        : [result];
    if (stmts.length) ctx.attachMeta(stmts[0]);
    return stmts;
  }

  expression(block: SerializedBlock, scope: Scope): Expr {
    const spec = this.spec(block);
    if (!spec) return raw('undefined /* unknown block */');
    const ctx = new GenContext(this, block, spec, scope);
    if (spec.kind !== 'reporter') {
      ctx.report(`"${spec.label}" cannot be used as a value`, 'error');
      return raw('undefined');
    }
    const result = spec.toAst(ctx);
    if (!isExpr(result)) {
      ctx.report(`"${spec.label}" did not produce a value`, 'error');
      return raw('undefined');
    }
    return result;
  }

  /** Generate a top-level hat block into its registration statement. */
  hat(block: SerializedBlock): Stmt | undefined {
    const spec = this.spec(block);
    if (!spec || spec.kind !== 'hat') return undefined;
    const ctx = new GenContext(this, block, spec, new Scope('top'));
    const result = spec.toAst(ctx);
    const stmt = Array.isArray(result) ? result[0] : isExpr(result) ? exprStmt(result) : result;
    if (stmt) ctx.attachMeta(stmt);
    return stmt;
  }
}

function isExpr(x: Expr | Stmt | Stmt[]): x is Expr {
  if (Array.isArray(x)) return false;
  const k = (x as { kind: string }).kind;
  return ['literal', 'id', 'member', 'index', 'call', 'binary', 'unary', 'array', 'object', 'template', 'arrow', 'raw'].includes(k);
}

/** Per-block view handed to a spec's `toAst`. */
export class GenContext {
  constructor(
    readonly gen: Generator,
    readonly block: SerializedBlock,
    readonly spec: BlockSpec,
    readonly scope: Scope,
  ) {}

  get blockId(): string | undefined {
    return this.block.id;
  }

  get extraState(): Record<string, unknown> {
    return (this.block.extraState as Record<string, unknown>) ?? {};
  }

  /* ---- diagnostics ---- */

  report(message: string, severity: Severity = 'error'): void {
    const d: Diagnostic = { severity, message, blockId: this.block.id, blockType: this.block.type, blockLabel: this.spec.label };
    this.gen.sink.report(d);
  }

  /** Attach block id / label / user comment to a statement for source comments. */
  attachMeta(stmt: Stmt): void {
    stmt.blockId = this.block.id;
    stmt.blockLabel = this.spec.label;
    const c = this.block.icons?.comment?.text?.trim();
    // Blockly pre-fills procedure comments with a placeholder; don't emit it.
    if (c && c !== 'Describe this function...') stmt.comment = c;
  }

  /* ---- fields ---- */

  field(name: string, fallback = ''): string {
    const v = this.block.fields?.[name];
    if (v === undefined || v === null) return fallback;
    if (typeof v === 'object') return String((v as SerializedVariableField).name ?? fallback);
    return String(v);
  }

  fieldNumber(name: string, fallback = 0): number {
    const n = Number(this.field(name, String(fallback)));
    return Number.isFinite(n) ? n : fallback;
  }

  /** Identifier for a variable field (`{id, name}`). */
  variable(fieldName: string): string {
    const v = this.block.fields?.[fieldName] as SerializedVariableField | string | undefined;
    if (!v) {
      this.report(`Missing variable in "${this.spec.label}"`);
      return 'undefinedVariable';
    }
    if (typeof v === 'string') return this.gen.names.get(v, v);
    return this.gen.names.get(v.id, v.name);
  }

  /* ---- inputs ---- */

  hasValue(name: string): boolean {
    return inputBlock(this.block, name) !== undefined;
  }

  value(name: string): Expr {
    const b = inputBlock(this.block, name);
    if (!b) {
      this.report(`"${this.spec.label}" is missing the "${prettyInput(name)}" input`);
      return raw(`undefined /* missing ${name} */`);
    }
    if (isDisabled(b)) return raw('undefined /* disabled block */');
    return this.gen.expression(b, this.scope);
  }

  valueOr(name: string, fallback: Expr): Expr {
    const b = inputBlock(this.block, name);
    if (!b) return fallback;
    return this.gen.expression(b, this.scope);
  }

  statements(name: string): Stmt[] {
    const b = inputBlock(this.block, name);
    return this.gen.statements(b, this.scope);
  }

  /** Resolve a context name (player, block, message…) or report that it is unavailable here. */
  context(name: string, hint?: string): Expr {
    const e = this.scope.use(name);
    if (e) return e;
    const where = this.scope.kind === 'function'
      ? `Inside a custom function, add a parameter named "${name}" and pass it in`
      : hint ?? `Use this block inside an event that provides a "${name}"`;
    this.report(`"${this.spec.label}" needs a ${name}. ${where}.`);
    return id(name);
  }

  /**
   * Minecraft identifier (material, entity type, sound…) from a value input.
   * Literals are normalized at compile time to the Bukkit enum form (DIAMOND_SWORD);
   * dynamic values are normalized at runtime by `vex.id()`.
   */
  mcId(inputName: string): Expr {
    const e = this.value(inputName);
    if (isLiteral(e, 'string')) return lit(normalizeMcId(e.value as string));
    if (e.kind === 'raw') return e;
    return vexCall('id', e);
  }

  /* ---- hats ---- */

  /**
   * Build `register(...leading, async (event) => { const player = event.player; ...body })`.
   * `provides` lists the context names the body may use; only used ones are declared.
   */
  handler(register: Expr, leading: Expr[], provides: string[], bodyInput = 'DO', paramName: string | null = 'event'): Stmt {
    const scope = new Scope('handler');
    if (paramName) {
      scope.bind(paramName, id(paramName));
      for (const name of provides) {
        if (name === paramName) continue;
        scope.bind(name, id(name), declare(name, member(id(paramName), name), true));
      }
    }
    const body = this.gen.statements(inputBlock(this.block, bodyInput), scope);
    if (body.length === 0) this.report(`"${this.spec.label}" has no blocks inside it`, 'info');
    const full = [...scope.declarations(), ...body];
    return exprStmt(call(register, ...leading, arrow(paramName ? [paramName] : [], full, true)));
  }

  /** Statements of an input generated in a different scope (used by function definitions). */
  statementsWith(name: string, scope: Scope): Stmt[] {
    return this.gen.statements(inputBlock(this.block, name), scope);
  }
}

export function normalizeMcId(s: string): string {
  return s.trim().replace(/^minecraft:/i, '').replace(/[\s.\-]+/g, '_').toUpperCase();
}

function prettyInput(name: string): string {
  return name.toLowerCase().replace(/_/g, ' ');
}

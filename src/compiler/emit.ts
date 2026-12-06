import type { Expr, Program, Stmt } from './ast';

export interface EmitOptions {
  /** Emit `// label (block id)` comments above statements. Default true. */
  sourceComments?: boolean;
}

/**
 * Turn a Program into (unformatted but valid) JavaScript.
 * Parentheses are used generously; Prettier removes the redundant ones.
 */
export function emitProgram(program: Program, opts: EmitOptions = {}): string {
  const e = new Emitter(opts);
  return e.program(program);
}

export function emitStatements(stmts: Stmt[], opts: EmitOptions = {}): string {
  const e = new Emitter(opts);
  return e.stmts(stmts, 0).join('\n');
}

export function emitExpression(expr: Expr): string {
  return new Emitter({}).expr(expr);
}

class Emitter {
  private loopDepth = 0;
  constructor(private opts: EmitOptions) {}

  program(p: Program): string {
    const out: string[] = [];
    for (const line of p.header) out.push(`// ${line}`);
    if (p.header.length) out.push('');
    if (p.globals.length) {
      out.push(...this.stmts(p.globals, 0), '');
    }
    if (p.functions.length) {
      out.push(...this.stmts(p.functions, 0), '');
    }
    out.push(...this.stmts(p.handlers, 0));
    return out.join('\n') + '\n';
  }

  stmts(stmts: Stmt[], level: number): string[] {
    const out: string[] = [];
    for (const s of stmts) out.push(...this.stmt(s, level));
    return out;
  }

  private pad(level: number): string {
    return '  '.repeat(level);
  }

  stmt(s: Stmt, level: number): string[] {
    const p = this.pad(level);
    const out: string[] = [];
    if (s.comment) {
      for (const line of s.comment.split(/\r?\n/)) out.push(`${p}// ${line}`);
    }
    if (this.opts.sourceComments !== false && s.blockLabel && s.kind !== 'comment') {
      out.push(`${p}// ${s.blockLabel}${s.blockId ? `  [${s.blockId}]` : ''}`);
    }
    switch (s.kind) {
      case 'expr':
        out.push(`${p}${this.expr(s.expr)};`);
        break;
      case 'comment':
        for (const line of s.text.split(/\r?\n/)) out.push(`${p}// ${line}`);
        break;
      case 'declare':
        out.push(`${p}${s.constant ? 'const' : 'let'} ${s.name}${s.init ? ` = ${this.expr(s.init)}` : ''};`);
        break;
      case 'assign':
        out.push(`${p}${this.expr(s.target)} ${s.op ?? '='} ${this.expr(s.value)};`);
        break;
      case 'return':
        out.push(`${p}return${s.value ? ` ${this.expr(s.value)}` : ''};`);
        break;
      case 'break':
        out.push(`${p}break;`);
        break;
      case 'continue':
        out.push(`${p}continue;`);
        break;
      case 'if': {
        s.branches.forEach((b, i) => {
          out.push(`${p}${i === 0 ? 'if' : '} else if'} (${this.expr(b.test)}) {`);
          out.push(...this.stmts(b.body, level + 1));
        });
        if (s.otherwise && s.otherwise.length) {
          out.push(`${p}} else {`);
          out.push(...this.stmts(s.otherwise, level + 1));
        }
        out.push(`${p}}`);
        break;
      }
      case 'for-count': {
        const i = `i${this.loopDepth || ''}`;
        this.loopDepth++;
        out.push(`${p}for (let ${i} = 0; ${i} < ${this.expr(s.times)}; ${i}++) {`);
        out.push(...this.stmts(s.body, level + 1));
        out.push(`${p}}`);
        this.loopDepth--;
        break;
      }
      case 'while':
        out.push(`${p}while (${this.expr(s.test)}) {`);
        out.push(...this.stmts(s.body, level + 1));
        out.push(`${p}}`);
        break;
      case 'for-each':
        out.push(`${p}for (${s.declare === false ? '' : 'const '}${s.name} of ${this.expr(s.iterable)}) {`);
        out.push(...this.stmts(s.body, level + 1));
        out.push(`${p}}`);
        break;
      case 'function':
        out.push(`${p}${s.async ? 'async ' : ''}function ${s.name}(${s.params.join(', ')}) {`);
        out.push(...this.stmts(s.body, level + 1));
        out.push(`${p}}`);
        break;
    }
    return out;
  }

  expr(e: Expr): string {
    switch (e.kind) {
      case 'literal':
        if (typeof e.value === 'string') return JSON.stringify(e.value);
        if (e.value === null) return 'null';
        if (typeof e.value === 'number') {
          if (Number.isNaN(e.value)) return 'NaN';
          return e.value < 0 ? `(${e.value})` : String(e.value);
        }
        return String(e.value);
      case 'id':
        return e.name;
      case 'member':
        return `${this.operand(e.object)}.${e.property}`;
      case 'index':
        return `${this.operand(e.object)}[${this.expr(e.index)}]`;
      case 'call': {
        const c = `${this.operand(e.callee)}(${e.args.map((a) => this.expr(a)).join(', ')})`;
        return e.await ? `(await ${c})` : c;
      }
      case 'binary':
        return `(${this.expr(e.left)} ${e.op} ${this.expr(e.right)})`;
      case 'unary':
        return `${e.op}${this.operand(e.operand)}`;
      case 'array':
        return `[${e.elements.map((x) => this.expr(x)).join(', ')}]`;
      case 'object':
        return `{ ${e.props.map((p) => `${JSON.stringify(p.key)}: ${this.expr(p.value)}`).join(', ')} }`;
      case 'template': {
        const parts = e.parts.map((part) =>
          typeof part === 'string' ? part.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') : `\${${this.expr(part)}}`,
        );
        return `\`${parts.join('')}\``;
      }
      case 'arrow': {
        const body = this.stmts(e.body, 1);
        return `${e.async ? 'async ' : ''}(${e.params.join(', ')}) => {\n${body.join('\n')}\n}`;
      }
      case 'raw':
        return e.code;
    }
  }

  /** Wrap in parens when used as the object of a member/call/unary and it is a compound expression. */
  private operand(e: Expr): string {
    const s = this.expr(e);
    if (e.kind === 'literal' && typeof e.value === 'number') return `(${s})`;
    if (e.kind === 'arrow' || e.kind === 'object' || e.kind === 'raw') return `(${s})`;
    return s;
  }
}

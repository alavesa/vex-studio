/**
 * Maps user-facing names (variables, functions) to safe, unique JS identifiers.
 */

const RESERVED = new Set([
  // JS keywords & literals
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do', 'else',
  'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'import', 'in', 'instanceof',
  'new', 'null', 'return', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void',
  'while', 'with', 'yield', 'let', 'static', 'implements', 'interface', 'package', 'private', 'protected',
  'public', 'await', 'async', 'undefined', 'NaN', 'Infinity', 'arguments', 'eval',
  // Globals we rely on
  'vex', 'Math', 'String', 'Number', 'Boolean', 'Array', 'Object', 'JSON', 'console',
  // Runtime context names injected into handlers
  'event', 'player', 'block', 'message', 'sender', 'args', 'menu', 'slot', 'item', 'entity', 'killer',
]);

export function sanitizeIdentifier(name: string): string {
  let s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_$]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) s = 'v';
  if (/^[0-9]/.test(s)) s = '_' + s;
  if (RESERVED.has(s)) s = s + '_';
  return s;
}

export class NameTable {
  private used = new Set<string>(RESERVED);
  private byKey = new Map<string, string>();

  /** Get (or allocate) the identifier for `key` (e.g. a variable id) with display `name`. */
  get(key: string, name: string): string {
    const existing = this.byKey.get(key);
    if (existing) return existing;
    const base = sanitizeIdentifier(name);
    let candidate = base;
    let n = 2;
    while (this.used.has(candidate)) candidate = `${base}_${n++}`;
    this.used.add(candidate);
    this.byKey.set(key, candidate);
    return candidate;
  }

  /** Allocate a fresh identifier not tied to a key (e.g. loop counters). */
  fresh(base: string): string {
    let candidate = base;
    let n = 2;
    while (this.used.has(candidate)) candidate = `${base}${n++}`;
    this.used.add(candidate);
    return candidate;
  }
}

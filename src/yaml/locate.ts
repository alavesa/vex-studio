/**
 * Best-effort mapping from a JSON path (e.g. "menus[2].rows") to a 1-based line number in YAML text.
 * Walks the document by indentation; good enough for friendly error messages, not a YAML parser.
 */

export type PathSegment = string | number;

export function parsePath(path: string): PathSegment[] {
  const out: PathSegment[] = [];
  for (const m of path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)) {
    if (m[1] !== undefined) out.push(m[1]);
    else out.push(Number(m[2]));
  }
  return out;
}

interface Line {
  no: number; // 1-based
  indent: number;
  text: string; // trimmed
}

function lines(yaml: string): Line[] {
  return yaml.split(/\r?\n/).map((raw, i) => {
    const text = raw.replace(/\s+$/, '');
    const indent = text.length - text.trimStart().length;
    return { no: i + 1, indent, text: text.trim() };
  }).filter((l) => l.text !== '' && !l.text.startsWith('#'));
}

/** Returns the line number of the deepest segment found, or undefined when nothing matches. */
export function locateLine(yaml: string, path: string | PathSegment[]): number | undefined {
  const segs = typeof path === 'string' ? parsePath(path) : path;
  const ls = lines(yaml);
  let start = 0;
  let end = ls.length;
  let parentIndent = -1;
  let found: number | undefined;

  for (const seg of segs) {
    let hit = -1;
    if (typeof seg === 'number') {
      // n-th "- " item directly under the parent.
      let idx = -1;
      let itemIndent = -1;
      for (let i = start; i < end; i++) {
        const l = ls[i];
        if (l.indent <= parentIndent) break;
        if (l.text.startsWith('- ') || l.text === '-') {
          if (itemIndent === -1) itemIndent = l.indent;
          if (l.indent === itemIndent) {
            idx++;
            if (idx === seg) { hit = i; break; }
          }
        }
      }
      if (hit === -1) break;
      found = ls[hit].no;
      // Children of a list item: the item's own line content (after "- ") or deeper lines.
      parentIndent = ls[hit].indent;
      start = hit;
      end = blockEnd(ls, hit, parentIndent);
      // Allow "- key: value" on the same line: treat the item line as a candidate too.
      continue;
    }
    const key = String(seg);
    for (let i = start; i < end; i++) {
      const l = ls[i];
      if (i !== start && l.indent <= parentIndent) break;
      const t = l.text.startsWith('- ') ? l.text.slice(2) : l.text;
      if (t === `${key}:` || t.startsWith(`${key}: `) || t.startsWith(`"${key}":`) || t.startsWith(`'${key}':`)) {
        hit = i;
        break;
      }
    }
    if (hit === -1) break;
    found = ls[hit].no;
    parentIndent = ls[hit].text.startsWith('- ') ? ls[hit].indent + 2 : ls[hit].indent;
    start = hit + 1;
    end = blockEnd(ls, hit, parentIndent);
  }
  return found;
}

function blockEnd(ls: Line[], from: number, indent: number): number {
  for (let i = from + 1; i < ls.length; i++) {
    if (ls[i].indent <= indent && !(ls[i].indent === indent && ls[i].text.startsWith('- '))) return i;
  }
  return ls.length;
}

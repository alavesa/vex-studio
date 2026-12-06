/**
 * Minecraft legacy text (& / § colour and format codes) → styled segments, for previews.
 */

export const MC_COLORS: Record<string, { name: string; hex: string }> = {
  '0': { name: 'black', hex: '#000000' },
  '1': { name: 'dark_blue', hex: '#0000AA' },
  '2': { name: 'dark_green', hex: '#00AA00' },
  '3': { name: 'dark_aqua', hex: '#00AAAA' },
  '4': { name: 'dark_red', hex: '#AA0000' },
  '5': { name: 'dark_purple', hex: '#AA00AA' },
  '6': { name: 'gold', hex: '#FFAA00' },
  '7': { name: 'gray', hex: '#AAAAAA' },
  '8': { name: 'dark_gray', hex: '#555555' },
  '9': { name: 'blue', hex: '#5555FF' },
  a: { name: 'green', hex: '#55FF55' },
  b: { name: 'aqua', hex: '#55FFFF' },
  c: { name: 'red', hex: '#FF5555' },
  d: { name: 'light_purple', hex: '#FF55FF' },
  e: { name: 'yellow', hex: '#FFFF55' },
  f: { name: 'white', hex: '#FFFFFF' },
};

export interface TextSegment {
  text: string;
  color: string; // hex
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  obfuscated: boolean;
}

export function parseMcText(input: string, defaultColor = '#FFFFFF'): TextSegment[] {
  const segs: TextSegment[] = [];
  let cur: TextSegment = { text: '', color: defaultColor, bold: false, italic: false, underline: false, strike: false, obfuscated: false };
  const push = () => {
    if (cur.text) segs.push({ ...cur });
    cur = { ...cur, text: '' };
  };
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if ((ch === '&' || ch === '§') && i + 1 < input.length) {
      const code = input[i + 1].toLowerCase();
      if (MC_COLORS[code]) {
        push();
        cur = { text: '', color: MC_COLORS[code].hex, bold: false, italic: false, underline: false, strike: false, obfuscated: false };
        i++;
        continue;
      }
      if ('lonmkr'.includes(code)) {
        push();
        if (code === 'l') cur.bold = true;
        else if (code === 'o') cur.italic = true;
        else if (code === 'n') cur.underline = true;
        else if (code === 'm') cur.strike = true;
        else if (code === 'k') cur.obfuscated = true;
        else cur = { text: '', color: defaultColor, bold: false, italic: false, underline: false, strike: false, obfuscated: false };
        i++;
        continue;
      }
      if (code === '#' && /^[0-9a-f]{6}$/i.test(input.slice(i + 2, i + 8))) {
        push();
        cur = { ...cur, color: '#' + input.slice(i + 2, i + 8).toUpperCase() };
        i += 7;
        continue;
      }
    }
    cur.text += ch;
  }
  push();
  return segs;
}

export function stripMcCodes(input: string): string {
  return parseMcText(input).map((s) => s.text).join('');
}

/** Visible length in characters. */
export function visibleLength(input: string): number {
  return stripMcCodes(input).length;
}

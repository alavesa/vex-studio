/**
 * Generated placeholder thumbnails: deterministic colour from the id plus two-letter initials.
 * No network, works offline.
 */
export interface Thumb {
  bg: string;
  fg: string;
  initials: string;
}

export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

const HINTS: [RegExp, number][] = [
  [/diamond/, 185],
  [/emerald|slime|lime|green|leaf|leaves|grass|moss|cactus|melon|kelp/, 120],
  [/gold|yellow|honey|sponge|hay|glowstone|sun/, 48],
  [/red|tnt|nether|magma|lava|fire|blaze|apple|beet/, 5],
  [/water|ice|blue|lapis|prismarine|conduit/, 210],
  [/purple|amethyst|chorus|ender|obsidian|crying|shulker/, 275],
  [/pink|cherry|brain_coral|peony/, 330],
  [/orange|copper|pumpkin|carrot|acacia|terracotta/, 25],
  [/wood|oak|log|plank|spruce|jungle|birch|dark/, 32],
  [/iron|anvil|chain|stone|andesite|gravel|cobble|rail|white|snow|quartz|bone|wool|calcite|diorite/, 0],
  [/black|coal|basalt|blackstone|wither|sculk/, 240],
];

export function thumbFor(id: string, displayName: string): Thumb {
  const key = id.toLowerCase();
  const hint = HINTS.find(([re]) => re.test(key));
  const h = hashString(key);
  const hue = hint ? hint[1] : h % 360;
  const grey = /white|snow|quartz|bone|wool|calcite|diorite|stone|iron|anvil|chain|andesite|gravel|cobble|rail/.test(key);
  const sat = grey ? 8 : 55 + (h % 25);
  const light = /black|coal|basalt|blackstone|wither|sculk|obsidian/.test(key) ? 22 : /white|snow|quartz|bone|calcite|diorite/.test(key) ? 86 : 42 + ((h >>> 8) % 18);
  const words = displayName.split(/\s+/).filter(Boolean);
  const initials = (words.length >= 2 ? words[0][0] + words[1][0] : displayName.slice(0, 2)).toUpperCase();
  return { bg: `hsl(${hue} ${sat}% ${light}%)`, fg: light > 60 ? '#1f2330' : '#ffffff', initials };
}

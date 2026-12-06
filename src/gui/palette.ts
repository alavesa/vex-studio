/**
 * Minecraft colour families: the 16 dye colours as rendered by each block family,
 * plus helpers to snap an arbitrary colour to the nearest item and to colour any material
 * for the designer canvas.
 */
import type { ColorFamily } from '../model/gui';

export const DYES = [
  'white', 'orange', 'magenta', 'light_blue', 'yellow', 'lime', 'pink', 'gray',
  'light_gray', 'cyan', 'purple', 'blue', 'brown', 'green', 'red', 'black',
] as const;
export type Dye = (typeof DYES)[number];

export const FAMILIES: { id: ColorFamily; label: string; suffix: string }[] = [
  { id: 'stained_glass_pane', label: 'Stained glass pane', suffix: 'STAINED_GLASS_PANE' },
  { id: 'wool', label: 'Wool', suffix: 'WOOL' },
  { id: 'concrete', label: 'Concrete', suffix: 'CONCRETE' },
  { id: 'terracotta', label: 'Terracotta', suffix: 'TERRACOTTA' },
  { id: 'stained_glass', label: 'Stained glass', suffix: 'STAINED_GLASS' },
  { id: 'concrete_powder', label: 'Concrete powder', suffix: 'CONCRETE_POWDER' },
];

const hexTable = (hexes: string[]): Record<Dye, string> => Object.fromEntries(DYES.map((d, i) => [d, hexes[i]])) as Record<Dye, string>;

/** Approximate average texture colour per dye, per family. */
export const FAMILY_COLORS: Record<ColorFamily, Record<Dye, string>> = {
  wool: hexTable(['#E9ECEC', '#F07613', '#BD44B3', '#3AAFD9', '#F8C627', '#70B919', '#ED8DAC', '#3E4447', '#8E8E86', '#158991', '#792AAC', '#35399D', '#724728', '#546D1B', '#A12722', '#141519']),
  concrete: hexTable(['#CFD5D6', '#E06101', '#A9309F', '#2489C7', '#F1AF15', '#5EA918', '#D5658F', '#373A3E', '#7D7D73', '#157788', '#64209C', '#2D2F8F', '#603C20', '#495B24', '#8E2121', '#080A0F']),
  terracotta: hexTable(['#D1B2A1', '#A05325', '#95586C', '#716C89', '#BA8523', '#677535', '#A04E4E', '#392A23', '#876B61', '#565B5B', '#764656', '#4A3B5B', '#4D3323', '#4C532A', '#8F3D2E', '#251610']),
  stained_glass: hexTable(['#FFFFFF', '#D87F33', '#B24CD8', '#6699D8', '#E5E533', '#7FCC19', '#F27FA5', '#4C4C4C', '#999999', '#4C7F99', '#7F3FB2', '#334CB2', '#664C33', '#667F33', '#993333', '#191919']),
  stained_glass_pane: hexTable(['#FFFFFF', '#D87F33', '#B24CD8', '#6699D8', '#E5E533', '#7FCC19', '#F27FA5', '#4C4C4C', '#999999', '#4C7F99', '#7F3FB2', '#334CB2', '#664C33', '#667F33', '#993333', '#191919']),
  concrete_powder: hexTable(['#E1E3E3', '#E3841F', '#C154B9', '#4AB5D5', '#E8C736', '#7EBD2A', '#E59AB5', '#4C5054', '#9A9A94', '#24939D', '#8438B2', '#4649A7', '#7E5536', '#61772D', '#A83633', '#1A1C20']),
};

export interface RGB { r: number; g: number; b: number }

export function hexToRgb(hex: string): RGB {
  let h = hex.trim().replace(/^#/, '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (Number.isNaN(n)) return { r: 0, g: 0, b: 0 };
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rgbToHex({ r, g, b }: RGB): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`.toUpperCase();
}

/** Perceptual-ish distance ("redmean"). */
export function colorDistance(a: RGB, b: RGB): number {
  const rm = (a.r + b.r) / 2;
  const dr = a.r - b.r, dg = a.g - b.g, db = a.b - b.b;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

export function mix(a: RGB, b: RGB, t: number): RGB {
  return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t };
}

export function materialFor(dye: Dye, family: ColorFamily): string {
  const suffix = FAMILIES.find((f) => f.id === family)!.suffix;
  return `${dye.toUpperCase()}_${suffix}`;
}

export interface Snap { dye: Dye; material: string; hex: string; distance: number }

/** Nearest dye of a family for a colour. */
export function nearestDye(color: string | RGB, family: ColorFamily): Snap {
  const rgb = typeof color === 'string' ? hexToRgb(color) : color;
  let best: Snap | null = null;
  for (const dye of DYES) {
    const hex = FAMILY_COLORS[family][dye];
    const d = colorDistance(rgb, hexToRgb(hex));
    if (!best || d < best.distance) best = { dye, material: materialFor(dye, family), hex, distance: d };
  }
  return best!;
}

/** Inventory background greys used for opacity blending. */
export const INVENTORY_BG = { light: '#C6C6C6', dark: '#8B8B8B' };

const KNOWN_MATERIAL_COLORS: Record<string, string> = {
  BARRIER: '#D7322E', ARROW: '#8E8E86', SPECTRAL_ARROW: '#E8C736', PLAYER_HEAD: '#B98C62', PAPER: '#ECECEC',
  BOOK: '#8C5A2B', WRITABLE_BOOK: '#8C5A2B', ENCHANTED_BOOK: '#C9A227', DIAMOND: '#5FE3E0', DIAMOND_SWORD: '#5FE3E0',
  EMERALD: '#17DD62', GOLD_INGOT: '#F8C627', IRON_INGOT: '#D8D8D8', NETHER_STAR: '#F3F3F3', CHEST: '#A0692B',
  ENDER_CHEST: '#163F3A', COMPASS: '#4E4E4E', CLOCK: '#C9A227', NAME_TAG: '#C9A26E', BREAD: '#B37A3A', APPLE: '#D3271F',
  GOLDEN_APPLE: '#F8C627', STONE: '#7E7E7E', DIRT: '#8B5A2B', GRASS_BLOCK: '#5E9A3A', OAK_PLANKS: '#B08A55', GLASS: '#DDEFF3',
  GLASS_PANE: '#DDEFF3', LIME_DYE: '#7FCC19', RED_DYE: '#B02E26', GREEN_DYE: '#5E7C16', TNT: '#D2402C', REDSTONE: '#C01E12',
  LEVER: '#8C8C8C', STONE_BUTTON: '#8E8E8E', OAK_SIGN: '#B08A55', TORCH: '#F0B13D',
};

/** A representative colour for any material (dye families exact, a few common items, otherwise a stable hash). */
export function materialColor(material: string): string {
  const m = material.toUpperCase();
  if (KNOWN_MATERIAL_COLORS[m]) return KNOWN_MATERIAL_COLORS[m];
  for (const f of FAMILIES) {
    if (m.endsWith('_' + f.suffix)) {
      const dye = m.slice(0, -(f.suffix.length + 1)).toLowerCase() as Dye;
      if (FAMILY_COLORS[f.id][dye]) return FAMILY_COLORS[f.id][dye];
    }
  }
  let h = 0;
  for (let i = 0; i < m.length; i++) h = (h * 31 + m.charCodeAt(i)) >>> 0;
  return hslToHex(h % 360, 0.45, 0.55);
}

export function hslToHex(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return rgbToHex({ r: 255 * f(0), g: 255 * f(8), b: 255 * f(4) });
}

/** Short label for a material tile, e.g. RED_STAINED_GLASS_PANE → "RSG". */
export function materialAbbrev(material: string): string {
  const parts = material.toUpperCase().split('_').filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2);
  return parts.slice(0, 3).map((p) => p[0]).join('');
}

/** Is the colour dark (for choosing label contrast)? */
export function isDark(hex: string): boolean {
  const { r, g, b } = hexToRgb(hex);
  return 0.299 * r + 0.587 * g + 0.114 * b < 128;
}

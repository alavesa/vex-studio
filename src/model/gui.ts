/**
 * GUI / menu model.
 *
 * Two layers:
 *  - GuiMenu (designer document): layered elements (slots, shapes, images, groups…) edited in the
 *    GUI designer. Stored in the project.
 *  - ExportedMenu (runtime document): a flat per-slot map produced by `src/gui/rasterize.ts`.
 *    This is what goes into the jar / bundle as gui/<name>.json and what the Java loader reads.
 */

export type MenuType = 'chest' | 'hopper' | 'dispenser' | 'dropper' | 'anvil';

export const MENU_COLUMNS: Record<MenuType, number> = { chest: 9, hopper: 5, dispenser: 3, dropper: 3, anvil: 3 };
export const MENU_ROWS: Record<MenuType, number> = { chest: 6, hopper: 1, dispenser: 3, dropper: 3, anvil: 1 };

export function menuSlotCount(type: MenuType, rows: number): number {
  if (type === 'chest') return 9 * Math.min(6, Math.max(1, rows));
  if (type === 'anvil') return 3;
  return MENU_COLUMNS[type] * MENU_ROWS[type];
}

/** Item shown in a slot. Material is in Bukkit enum form (DIAMOND_SWORD). */
export interface SlotItem {
  material: string;
  amount: number;
  /** Display name with & colour codes. */
  name?: string;
  /** Lore lines with & colour codes. */
  lore?: string[];
  glow?: boolean;
  customModelData?: number;
  hideTooltip?: boolean;
  /**
   * Dynamic content resolved by the loader when the menu opens:
   *  - playerHead: the viewing player's head (or a named player's)
   *  - variable: a script variable's value shown in the name/lore via {value}
   */
  dynamic?: { source: 'playerHead'; player?: string } | { source: 'variable'; variable: string };
}

export type ClickAction =
  | { type: 'none' }
  /** Fire the "when a slot is clicked" block event (default for clickable slots). */
  | { type: 'event' }
  | { type: 'command'; command: string; asConsole: boolean }
  | { type: 'close' }
  | { type: 'open'; menu: string }
  | { type: 'page'; direction: 'next' | 'prev' }
  /** Toggle between two items; the state is per player. */
  | { type: 'toggle' };

export interface SlotBehavior {
  /** Locked slots cannot be taken; clicks still fire actions. */
  locked: boolean;
  left: ClickAction;
  right: ClickAction;
  shiftLeft: ClickAction;
  shiftRight: ClickAction;
}

export const defaultBehavior = (): SlotBehavior => ({
  locked: true,
  left: { type: 'event' },
  right: { type: 'event' },
  shiftLeft: { type: 'event' },
  shiftRight: { type: 'event' },
});

/* ---------------- designer elements (layers) ---------------- */

export interface ElementBase {
  id: string;
  /** Layer name shown in the layers panel. */
  name: string;
  locked: boolean;
  hidden: boolean;
  /** Parent group id, if grouped. */
  groupId?: string;
}

export type SpecialRole = 'filler' | 'border' | 'back' | 'close' | 'next' | 'prev' | 'toggle' | 'placeholder';

/** One item in one slot. */
export interface SlotElement extends ElementBase {
  kind: 'slot';
  slot: number;
  item: SlotItem;
  behavior: SlotBehavior;
  /** For toggle buttons: the alternate item. */
  altItem?: SlotItem;
  role?: SpecialRole;
}

/** A vector shape rasterized into slots. Coordinates are in slot units (0..cols, 0..rows), fractional allowed. */
export interface ShapeElement extends ElementBase {
  kind: 'shape';
  shape: 'rect' | 'circle' | 'line' | 'polygon';
  /** rect/circle bounding box; line uses (x,y)-(x2,y2); polygon uses points. */
  x: number;
  y: number;
  w: number;
  h: number;
  x2?: number;
  y2?: number;
  points?: { x: number; y: number }[];
  filled: boolean;
  /** Chosen colour (hex) and the item family it snaps to. */
  color: string;
  family: ColorFamily;
  /** 0..1, simulated by shade blending / dithering. */
  opacity: number;
  dither: boolean;
  behavior: SlotBehavior;
}

export type ColorFamily = 'stained_glass_pane' | 'wool' | 'concrete' | 'terracotta' | 'stained_glass' | 'concrete_powder';

/** An imported image rendered as slot pixel art (or as a resource-pack background). */
export interface ImageElement extends ElementBase {
  kind: 'image';
  assetId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dither: number; // 0..1
  contrast: number; // -1..1
  family: ColorFamily;
  /** 'slots' = pixel art in slots; 'background' = custom font glyph in the title (resource pack). */
  mode: 'slots' | 'background';
  behavior: SlotBehavior;
  /** Pre-quantized pixel art (row-major, w*h materials, null = transparent). Computed by the designer. */
  cells?: (string | null)[];
}

export interface GroupElement extends ElementBase {
  kind: 'group';
  children: string[];
}

export type GuiElement = SlotElement | ShapeElement | ImageElement | GroupElement;

export interface GuiMenu {
  id: string;
  /** Name used by blocks (`open menu "Main"`). Unique per project. */
  name: string;
  type: MenuType;
  /** Rows for chest menus (1–6). Ignored for other types. */
  rows: number;
  /** Title with & colour codes. May contain background glyphs in resource-pack mode. */
  title: string;
  /** Layers, bottom to top. */
  elements: GuiElement[];
  /** Pagination: number of pages (1 = none). Pages share the layout; dynamic content differs. */
  pages?: number;
}

/* ---------------- runtime (exported) document ---------------- */

export interface ExportedSlot {
  item: SlotItem;
  altItem?: SlotItem;
  behavior: SlotBehavior;
  role?: SpecialRole;
}

export interface ExportedMenu {
  format: 1;
  name: string;
  type: MenuType;
  rows: number;
  title: string;
  /** Slot index → content. Empty slots are absent. */
  slots: Record<number, ExportedSlot>;
  /** Resource-pack background, when used. */
  background?: { font: string; glyph: string; offset: number };
  pages?: number;
}

export function createMenu(name = 'Main'): GuiMenu {
  return {
    id: `menu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    type: 'chest',
    rows: 3,
    title: `&8${name}`,
    elements: [],
  };
}

/** Project asset (image) stored as a data URL; referenced by ImageElement.assetId. */
export interface ProjectAsset {
  id: string;
  name: string;
  mime: string;
  /** base64 data URL. */
  dataUrl: string;
  width: number;
  height: number;
}

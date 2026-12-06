/**
 * Pixel layout of Minecraft container screens (in GUI pixels, 1 slot = 18 px, scaled by the canvas).
 */
import type { MenuType } from '../model/gui';
import { MENU_COLUMNS, menuSlotCount } from '../model/gui';

export const SLOT = 18;

export interface GuiLayout {
  width: number;
  height: number;
  /** Top-left of every container slot, by index. */
  slots: { x: number; y: number }[];
  /** Player inventory (27) then hotbar (9). */
  player: { x: number; y: number }[];
  title: { x: number; y: number };
  playerTitle: { x: number; y: number };
  cols: number;
  rows: number;
}

export function layoutFor(type: MenuType, rows: number): GuiLayout {
  const cols = MENU_COLUMNS[type];
  const count = menuSlotCount(type, rows);
  const r = count / cols;
  const slots: { x: number; y: number }[] = [];
  let playerTop: number;
  const width = 176;

  if (type === 'chest') {
    for (let i = 0; i < count; i++) slots.push({ x: 8 + (i % 9) * SLOT, y: 18 + Math.floor(i / 9) * SLOT });
    playerTop = 18 + r * SLOT + 14;
  } else if (type === 'hopper') {
    for (let i = 0; i < 5; i++) slots.push({ x: 44 + i * SLOT, y: 20 });
    playerTop = 51;
  } else if (type === 'anvil') {
    slots.push({ x: 27, y: 47 }, { x: 76, y: 47 }, { x: 134, y: 47 });
    playerTop = 84;
  } else {
    // dispenser / dropper 3×3
    for (let i = 0; i < 9; i++) slots.push({ x: 62 + (i % 3) * SLOT, y: 17 + Math.floor(i / 3) * SLOT });
    playerTop = 84;
  }
  const player: { x: number; y: number }[] = [];
  for (let i = 0; i < 27; i++) player.push({ x: 8 + (i % 9) * SLOT, y: playerTop + Math.floor(i / 9) * SLOT });
  for (let i = 0; i < 9; i++) player.push({ x: 8 + i * SLOT, y: playerTop + 3 * SLOT + 4 });
  const height = playerTop + 3 * SLOT + 4 + SLOT + 7;
  return {
    width,
    height,
    slots,
    player,
    title: { x: 8, y: 6 },
    playerTitle: { x: 8, y: playerTop - 12 },
    cols,
    rows: r,
  };
}

/** Slot index at a GUI-pixel point, or -1. */
export function slotAt(layout: GuiLayout, px: number, py: number): number {
  for (let i = 0; i < layout.slots.length; i++) {
    const s = layout.slots[i];
    if (px >= s.x && px < s.x + SLOT && py >= s.y && py < s.y + SLOT) return i;
  }
  return -1;
}

/** Fractional cell coordinates for a GUI-pixel point (chest-style grids only; others map through slot centres). */
export function cellAt(layout: GuiLayout, px: number, py: number): { cx: number; cy: number } {
  const origin = layout.slots[0] ?? { x: 8, y: 18 };
  return { cx: (px - origin.x) / SLOT, cy: (py - origin.y) / SLOT };
}

export function cellToPixel(layout: GuiLayout, cx: number, cy: number): { x: number; y: number } {
  const origin = layout.slots[0] ?? { x: 8, y: 18 };
  return { x: origin.x + cx * SLOT, y: origin.y + cy * SLOT };
}

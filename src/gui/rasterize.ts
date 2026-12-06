/**
 * Pure rasterization: designer elements → slot contents.
 * Coordinates are in slot units; cell (cx, cy) covers [cx, cx+1) × [cy, cy+1).
 */
import type { ExportedSlot, GuiElement, GuiMenu, ImageElement, ShapeElement, SlotItem } from '../model/gui';
import { MENU_COLUMNS, menuSlotCount } from '../model/gui';
import { INVENTORY_BG, hexToRgb, mix, nearestDye, rgbToHex } from './palette';

export interface Grid { cols: number; rows: number }

export function gridOf(menu: Pick<GuiMenu, 'type' | 'rows'>): Grid {
  const cols = MENU_COLUMNS[menu.type];
  return { cols, rows: menuSlotCount(menu.type, menu.rows) / cols };
}

const idx = (cx: number, cy: number, g: Grid) => cy * g.cols + cx;
const inGrid = (cx: number, cy: number, g: Grid) => cx >= 0 && cy >= 0 && cx < g.cols && cy < g.rows;

function dedupe(cells: number[]): number[] {
  return [...new Set(cells)].sort((a, b) => a - b);
}

/** Cells whose centre lies inside the axis-aligned box. */
export function rectCells(x: number, y: number, w: number, h: number, filled: boolean, g: Grid): number[] {
  const x0 = Math.round(x), y0 = Math.round(y);
  const x1 = Math.round(x + w) - 1, y1 = Math.round(y + h) - 1;
  const out: number[] = [];
  for (let cy = y0; cy <= y1; cy++) {
    for (let cx = x0; cx <= x1; cx++) {
      if (!inGrid(cx, cy, g)) continue;
      const edge = cx === x0 || cx === x1 || cy === y0 || cy === y1;
      if (filled || edge) out.push(idx(cx, cy, g));
    }
  }
  return dedupe(out);
}

/** Ellipse inscribed in the box (x, y, w, h). Outline = inside cells with an outside 4-neighbour. */
export function circleCells(x: number, y: number, w: number, h: number, filled: boolean, g: Grid): number[] {
  const cx0 = x + w / 2, cy0 = y + h / 2;
  const rx = Math.max(0.5, w / 2), ry = Math.max(0.5, h / 2);
  const inside = (cx: number, cy: number) => {
    const dx = (cx + 0.5 - cx0) / rx, dy = (cy + 0.5 - cy0) / ry;
    return dx * dx + dy * dy <= 1.0001;
  };
  const out: number[] = [];
  const xs = Math.floor(x) - 1, xe = Math.ceil(x + w) + 1, ys = Math.floor(y) - 1, ye = Math.ceil(y + h) + 1;
  for (let cy = ys; cy <= ye; cy++) {
    for (let cx = xs; cx <= xe; cx++) {
      if (!inside(cx, cy)) continue;
      if (!filled) {
        const edge = !inside(cx - 1, cy) || !inside(cx + 1, cy) || !inside(cx, cy - 1) || !inside(cx, cy + 1);
        if (!edge) continue;
      }
      if (inGrid(cx, cy, g)) out.push(idx(cx, cy, g));
    }
  }
  return dedupe(out);
}

/** Bresenham line between the cells containing the two points. */
export function lineCells(x1: number, y1: number, x2: number, y2: number, g: Grid): number[] {
  let cx = Math.floor(x1), cy = Math.floor(y1);
  const ex = Math.floor(x2), ey = Math.floor(y2);
  const dx = Math.abs(ex - cx), dy = -Math.abs(ey - cy);
  const sx = cx < ex ? 1 : -1, sy = cy < ey ? 1 : -1;
  let err = dx + dy;
  const out: number[] = [];
  for (let guard = 0; guard < 10000; guard++) {
    if (inGrid(cx, cy, g)) out.push(idx(cx, cy, g));
    if (cx === ex && cy === ey) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; cx += sx; }
    if (e2 <= dx) { err += dx; cy += sy; }
  }
  return dedupe(out);
}

/** Polygon: outline via lines; fill via even-odd scanline test on cell centres. */
export function polygonCells(points: { x: number; y: number }[], filled: boolean, g: Grid): number[] {
  if (points.length < 2) return [];
  const out: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if (points.length === 2 && i === 1) break;
    out.push(...lineCells(a.x, a.y, b.x, b.y, g));
  }
  if (filled && points.length >= 3) {
    for (let cy = 0; cy < g.rows; cy++) {
      for (let cx = 0; cx < g.cols; cx++) {
        const px = cx + 0.5, py = cy + 0.5;
        let inside = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const xi = points[i].x, yi = points[i].y, xj = points[j].x, yj = points[j].y;
          if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) out.push(idx(cx, cy, g));
      }
    }
  }
  return dedupe(out);
}

export function shapeCells(s: ShapeElement, g: Grid): number[] {
  switch (s.shape) {
    case 'rect': return rectCells(s.x, s.y, s.w, s.h, s.filled, g);
    case 'circle': return circleCells(s.x, s.y, s.w, s.h, s.filled, g);
    case 'line': return lineCells(s.x, s.y, s.x2 ?? s.x + s.w, s.y2 ?? s.y + s.h, g);
    case 'polygon': return polygonCells(s.points ?? [], s.filled, g);
  }
}

/** 4×4 Bayer matrix thresholds in (0,1). */
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/**
 * Simulate opacity. With dithering, cells are dropped by an ordered pattern (holes show the
 * inventory background); without, every cell is kept but its colour is blended toward the background.
 */
export function applyOpacity(cells: number[], opacity: number, dither: boolean, g: Grid): number[] {
  if (opacity >= 1 || !dither) return cells;
  return cells.filter((i) => {
    const cx = i % g.cols, cy = Math.floor(i / g.cols);
    return opacity > BAYER4[(cy % 4) * 4 + (cx % 4)];
  });
}

export interface ShapeFill { material: string; hex: string; dye: string }

/** Resolve the item a shape paints with, taking opacity blending into account. */
export function shapeFill(s: Pick<ShapeElement, 'color' | 'family' | 'opacity' | 'dither'>, darkBg = false): ShapeFill {
  let rgb = hexToRgb(s.color);
  if (s.opacity < 1 && !s.dither) rgb = mix(rgb, hexToRgb(darkBg ? INVENTORY_BG.dark : INVENTORY_BG.light), 1 - s.opacity);
  const snap = nearestDye(rgb, s.family);
  return { material: snap.material, hex: snap.hex, dye: snap.dye };
}

export function shapeSlots(s: ShapeElement, g: Grid, darkBg = false): Map<number, ExportedSlot> {
  const fill = shapeFill(s, darkBg);
  const cells = applyOpacity(shapeCells(s, g), s.opacity, s.dither, g);
  const out = new Map<number, ExportedSlot>();
  const item: SlotItem = { material: fill.material, amount: 1, name: '&r', hideTooltip: true };
  for (const c of cells) out.set(c, { item: { ...item }, behavior: { ...s.behavior } });
  return out;
}

/** Image elements carry pre-quantized `cells` (row-major materials, null = transparent). */
export function imageSlots(el: ImageElement, g: Grid): Map<number, ExportedSlot> {
  const out = new Map<number, ExportedSlot>();
  const cells = el.cells;
  if (!cells || el.mode !== 'slots') return out;
  const w = Math.max(1, Math.round(el.w)), h = Math.max(1, Math.round(el.h));
  const ox = Math.round(el.x), oy = Math.round(el.y);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const m = cells[j * w + i];
      if (!m) continue;
      const cx = ox + i, cy = oy + j;
      if (!inGrid(cx, cy, g)) continue;
      out.set(idx(cx, cy, g), { item: { material: m, amount: 1, name: '&r', hideTooltip: true }, behavior: { ...el.behavior } });
    }
  }
  return out;
}

export interface RasterResult {
  slots: Record<number, ExportedSlot>;
  /** element id → slots it occupies (after layering; only the visible winner). */
  owners: Record<number, string>;
  warnings: string[];
}

/** Rasterize a menu: elements bottom → top, later ones win; hidden elements and groups are skipped. */
export function rasterizeMenu(menu: GuiMenu, darkBg = false): RasterResult {
  const g = gridOf(menu);
  const slots: Record<number, ExportedSlot> = {};
  const owners: Record<number, string> = {};
  const warnings: string[] = [];
  const total = g.cols * g.rows;
  let backgrounds = 0;

  const place = (el: GuiElement, map: Map<number, ExportedSlot>) => {
    for (const [i, slot] of map) {
      if (i < 0 || i >= total) continue;
      slots[i] = slot;
      owners[i] = el.id;
    }
  };

  for (const el of menu.elements) {
    if (el.hidden) continue;
    switch (el.kind) {
      case 'group':
        break;
      case 'slot': {
        if (el.slot < 0 || el.slot >= total) {
          warnings.push(`"${el.name}" is outside the ${g.cols}×${g.rows} grid and was dropped.`);
          break;
        }
        if (el.item.amount > 64 || el.item.amount < 1) warnings.push(`"${el.name}": stack size ${el.item.amount} is not between 1 and 64.`);
        const slot: ExportedSlot = { item: { ...el.item }, behavior: { ...el.behavior } };
        if (el.altItem) slot.altItem = { ...el.altItem };
        if (el.role) slot.role = el.role;
        place(el, new Map([[el.slot, slot]]));
        break;
      }
      case 'shape': {
        if (el.opacity < 1 && el.opacity > 0) warnings.push(`"${el.name}": true transparency is not possible in vanilla inventories; opacity ${Math.round(el.opacity * 100)}% is simulated by ${el.dither ? 'dithering' : 'shade blending'}.`);
        const frac = [el.x, el.y, el.w, el.h].some((v) => Math.abs(v - Math.round(v)) > 0.01);
        if (frac && el.shape !== 'line' && el.shape !== 'polygon') warnings.push(`"${el.name}" is not aligned to the slot grid; it was snapped.`);
        place(el, shapeSlots(el, g, darkBg));
        break;
      }
      case 'image': {
        if (el.mode === 'background') {
          backgrounds++;
          break;
        }
        if (!el.cells) warnings.push(`"${el.name}" has not been converted to slot pixel art yet.`);
        place(el, imageSlots(el, g));
        break;
      }
    }
  }
  if (backgrounds > 1) warnings.push('Only one background image can be shown per menu; the first one is used.');
  const hasPages = (menu.pages ?? 1) > 1;
  if (hasPages) {
    const roles = new Set(Object.values(slots).map((s) => s.role));
    if (!roles.has('next') && !roles.has('prev')) warnings.push('This menu has several pages but no next/previous page buttons.');
  }
  return { slots, owners, warnings };
}

/** Hex colour to show for a slot on the canvas (shape fills use their snapped colour). */
export function previewHex(material: string, fallback: (m: string) => string): string {
  return fallback(material);
}

export { rgbToHex };

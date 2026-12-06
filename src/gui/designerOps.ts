/**
 * Pure operations on menus used by the designer (selection, presets, align/distribute, mirror…).
 */
import {
  type GuiElement, type GuiMenu, type SlotElement, type SlotItem, type ShapeElement, type ImageElement, type GroupElement,
  type SpecialRole, defaultBehavior, menuSlotCount, MENU_COLUMNS,
} from '../model/gui';
import { gridOf, rasterizeMenu, shapeCells, imageSlots } from './rasterize';

export const newId = (prefix = 'el'): string => `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function replaceMenu(menus: GuiMenu[], menu: GuiMenu): GuiMenu[] {
  return menus.map((m) => (m.id === menu.id ? menu : m));
}

export function uniqueMenuName(menus: GuiMenu[], base: string, exceptId?: string): string {
  const taken = new Set(menus.filter((m) => m.id !== exceptId).map((m) => m.name));
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function elementById(menu: GuiMenu, id: string): GuiElement | undefined {
  return menu.elements.find((e) => e.id === id);
}

/** Expand a selection to whole groups (selecting a grouped child selects its siblings). */
export function expandSelection(menu: GuiMenu, ids: Iterable<string>): string[] {
  const out = new Set<string>();
  for (const id of ids) {
    const el = elementById(menu, id);
    if (!el) continue;
    if (el.kind === 'group') {
      out.add(el.id);
      for (const c of el.children) out.add(c);
    } else if (el.groupId) {
      const g = elementById(menu, el.groupId) as GroupElement | undefined;
      if (g) {
        out.add(g.id);
        for (const c of g.children) out.add(c);
      } else out.add(el.id);
    } else out.add(el.id);
  }
  return [...out];
}

/** Cells (slot indices) an element currently occupies, ignoring layering. */
export function elementCells(menu: GuiMenu, el: GuiElement): number[] {
  const g = gridOf(menu);
  switch (el.kind) {
    case 'slot': return [el.slot];
    case 'shape': return shapeCells(el, g);
    case 'image': {
      if (el.mode === 'background') return [];
      return [...imageSlots(el, g).keys()];
    }
    case 'group': return el.children.flatMap((c) => { const child = elementById(menu, c); return child ? elementCells(menu, child) : []; });
  }
}

export function moveElement(menu: GuiMenu, el: GuiElement, dx: number, dy: number): GuiElement {
  const g = gridOf(menu);
  switch (el.kind) {
    case 'slot': {
      const cx = (el.slot % g.cols) + dx, cy = Math.floor(el.slot / g.cols) + dy;
      if (cx < 0 || cy < 0 || cx >= g.cols || cy >= g.rows) return el;
      return { ...el, slot: cy * g.cols + cx };
    }
    case 'shape':
      return {
        ...el, x: el.x + dx, y: el.y + dy,
        x2: el.x2 !== undefined ? el.x2 + dx : undefined, y2: el.y2 !== undefined ? el.y2 + dy : undefined,
        points: el.points?.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      };
    case 'image':
      return { ...el, x: el.x + dx, y: el.y + dy };
    case 'group':
      return el;
  }
}

export function moveElements(menu: GuiMenu, ids: string[], dx: number, dy: number): GuiMenu {
  const set = new Set(expandSelection(menu, ids));
  return { ...menu, elements: menu.elements.map((e) => (set.has(e.id) ? moveElement(menu, e, dx, dy) : e)) };
}

/** Bounding box (cells) of an element. */
export function elementBox(menu: GuiMenu, el: GuiElement): { x: number; y: number; w: number; h: number } | null {
  const cells = elementCells(menu, el);
  if (el.kind === 'shape') {
    if (el.shape === 'line') {
      const x2 = el.x2 ?? el.x + el.w, y2 = el.y2 ?? el.y + el.h;
      return { x: Math.min(el.x, x2), y: Math.min(el.y, y2), w: Math.abs(x2 - el.x) + 1, h: Math.abs(y2 - el.y) + 1 };
    }
    if (el.shape === 'polygon' && el.points?.length) {
      const xs = el.points.map((p) => p.x), ys = el.points.map((p) => p.y);
      return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
    }
    return { x: el.x, y: el.y, w: el.w, h: el.h };
  }
  if (el.kind === 'image') return { x: el.x, y: el.y, w: el.w, h: el.h };
  if (cells.length === 0) return null;
  const g = gridOf(menu);
  const xs = cells.map((c) => c % g.cols), ys = cells.map((c) => Math.floor(c / g.cols));
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs) + 1, h: Math.max(...ys) - Math.min(...ys) + 1 };
}

export type AlignMode = 'left' | 'right' | 'top' | 'bottom' | 'centerX' | 'centerY';

export function alignElements(menu: GuiMenu, ids: string[], mode: AlignMode): GuiMenu {
  const g = gridOf(menu);
  const targets = ids.map((id) => elementById(menu, id)).filter((e): e is GuiElement => !!e && e.kind !== 'group');
  if (targets.length === 0) return menu;
  const boxes = targets.map((e) => ({ e, b: elementBox(menu, e)! })).filter((x) => x.b);
  // Align to the selection bounds when several are selected, otherwise to the grid.
  const multi = boxes.length > 1;
  const minX = multi ? Math.min(...boxes.map((x) => x.b.x)) : 0;
  const maxX = multi ? Math.max(...boxes.map((x) => x.b.x + x.b.w)) : g.cols;
  const minY = multi ? Math.min(...boxes.map((x) => x.b.y)) : 0;
  const maxY = multi ? Math.max(...boxes.map((x) => x.b.y + x.b.h)) : g.rows;
  let out = menu;
  for (const { e, b } of boxes) {
    let dx = 0, dy = 0;
    if (mode === 'left') dx = minX - b.x;
    if (mode === 'right') dx = maxX - (b.x + b.w);
    if (mode === 'centerX') dx = Math.round((minX + maxX) / 2 - (b.x + b.w / 2));
    if (mode === 'top') dy = minY - b.y;
    if (mode === 'bottom') dy = maxY - (b.y + b.h);
    if (mode === 'centerY') dy = Math.round((minY + maxY) / 2 - (b.y + b.h / 2));
    if (dx || dy) out = { ...out, elements: out.elements.map((x) => (x.id === e.id ? moveElement(out, x, dx, dy) : x)) };
  }
  return out;
}

export function distributeElements(menu: GuiMenu, ids: string[], axis: 'x' | 'y'): GuiMenu {
  const targets = ids.map((id) => elementById(menu, id)).filter((e): e is GuiElement => !!e && e.kind !== 'group');
  const boxes = targets.map((e) => ({ e, b: elementBox(menu, e)! })).filter((x) => x.b);
  if (boxes.length < 3) return menu;
  boxes.sort((a, b) => (axis === 'x' ? a.b.x - b.b.x : a.b.y - b.b.y));
  const first = boxes[0].b, last = boxes[boxes.length - 1].b;
  const start = axis === 'x' ? first.x : first.y;
  const end = axis === 'x' ? last.x + last.w : last.y + last.h;
  const total = boxes.reduce((s, x) => s + (axis === 'x' ? x.b.w : x.b.h), 0);
  const gap = (end - start - total) / (boxes.length - 1);
  let cursor = start;
  let out = menu;
  for (const { e, b } of boxes) {
    const target = Math.round(cursor);
    const d = target - (axis === 'x' ? b.x : b.y);
    if (d) out = { ...out, elements: out.elements.map((x) => (x.id === e.id ? moveElement(out, x, axis === 'x' ? d : 0, axis === 'y' ? d : 0) : x)) };
    cursor += (axis === 'x' ? b.w : b.h) + gap;
  }
  return out;
}

/** Mirror the selected elements across the vertical (flip horizontal) or horizontal axis of the grid. */
export function mirrorElements(menu: GuiMenu, ids: string[], axis: 'horizontal' | 'vertical'): GuiMenu {
  const g = gridOf(menu);
  const set = new Set(expandSelection(menu, ids));
  const fx = (x: number, w = 1) => (axis === 'horizontal' ? g.cols - x - w : x);
  const fy = (y: number, h = 1) => (axis === 'vertical' ? g.rows - y - h : y);
  return {
    ...menu,
    elements: menu.elements.map((e) => {
      if (!set.has(e.id)) return e;
      switch (e.kind) {
        case 'slot': {
          const cx = e.slot % g.cols, cy = Math.floor(e.slot / g.cols);
          return { ...e, slot: fy(cy) * g.cols + fx(cx) };
        }
        case 'shape': {
          if (e.shape === 'line') {
            const x2 = e.x2 ?? e.x + e.w, y2 = e.y2 ?? e.y + e.h;
            return { ...e, x: fx(e.x), y: fy(e.y), x2: fx(x2), y2: fy(y2) };
          }
          if (e.shape === 'polygon') return { ...e, points: e.points?.map((p) => ({ x: fx(p.x), y: fy(p.y) })) };
          return { ...e, x: fx(e.x, e.w), y: fy(e.y, e.h) };
        }
        case 'image':
          return { ...e, x: fx(e.x, e.w), y: fy(e.y, e.h), cells: e.cells ? mirrorCells(e.cells, Math.round(e.w), Math.round(e.h), axis) : undefined };
        default:
          return e;
      }
    }),
  };
}

function mirrorCells(cells: (string | null)[], w: number, h: number, axis: 'horizontal' | 'vertical'): (string | null)[] {
  const out = new Array(w * h).fill(null);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const si = axis === 'horizontal' ? w - 1 - i : i, sj = axis === 'vertical' ? h - 1 - j : j;
    out[j * w + i] = cells[sj * w + si] ?? null;
  }
  return out;
}

/* ---------------- presets ---------------- */

export const PRESET_ITEMS: Record<SpecialRole, { label: string; item: SlotItem; altItem?: SlotItem }> = {
  filler: { label: 'Filler', item: { material: 'GRAY_STAINED_GLASS_PANE', amount: 1, name: '&r', hideTooltip: true } },
  border: { label: 'Border', item: { material: 'BLACK_STAINED_GLASS_PANE', amount: 1, name: '&r', hideTooltip: true } },
  back: { label: 'Back', item: { material: 'ARROW', amount: 1, name: '&e← Back', lore: ['&7Return to the previous menu'] } },
  close: { label: 'Close', item: { material: 'BARRIER', amount: 1, name: '&c✖ Close', lore: ['&7Close this menu'] } },
  next: { label: 'Next page', item: { material: 'ARROW', amount: 1, name: '&eNext page →' } },
  prev: { label: 'Previous page', item: { material: 'ARROW', amount: 1, name: '&e← Previous page' } },
  toggle: { label: 'Toggle', item: { material: 'LIME_DYE', amount: 1, name: '&aEnabled', lore: ['&7Click to disable'] }, altItem: { material: 'GRAY_DYE', amount: 1, name: '&cDisabled', lore: ['&7Click to enable'] } },
  placeholder: { label: 'Player head', item: { material: 'PLAYER_HEAD', amount: 1, name: '&b{player}', lore: ['&7Your profile'], dynamic: { source: 'playerHead' } } },
};

export function presetSlot(_menu: GuiMenu, role: SpecialRole, slot: number, otherMenu?: string): SlotElement {
  const p = PRESET_ITEMS[role];
  const behavior = defaultBehavior();
  const action = role === 'back' ? ({ type: 'open', menu: otherMenu ?? '' } as const)
    : role === 'close' ? ({ type: 'close' } as const)
    : role === 'next' ? ({ type: 'page', direction: 'next' } as const)
    : role === 'prev' ? ({ type: 'page', direction: 'prev' } as const)
    : role === 'toggle' ? ({ type: 'toggle' } as const)
    : role === 'filler' || role === 'border' ? ({ type: 'none' } as const)
    : ({ type: 'event' } as const);
  behavior.left = action;
  behavior.right = action;
  behavior.shiftLeft = action;
  behavior.shiftRight = action;
  return { id: newId('slot'), name: p.label, kind: 'slot', slot, item: { ...p.item }, altItem: p.altItem ? { ...p.altItem } : undefined, behavior, role, locked: false, hidden: false };
}

/** A border/filler shape covering the grid (outline = border, filled = filler). */
export function presetShape(menu: GuiMenu, role: 'border' | 'filler'): ShapeElement {
  const g = gridOf(menu);
  void menu;
  const behavior = defaultBehavior();
  behavior.left = behavior.right = behavior.shiftLeft = behavior.shiftRight = { type: 'none' };
  return {
    id: newId('shape'), name: role === 'border' ? 'Border' : 'Filler', kind: 'shape', shape: 'rect',
    x: 0, y: 0, w: g.cols, h: g.rows, filled: role === 'filler',
    color: role === 'border' ? '#191919' : '#4C4C4C', family: 'stained_glass_pane', opacity: 1, dither: false,
    behavior, locked: false, hidden: false,
  };
}

export function defaultSlotForRole(menu: GuiMenu, role: SpecialRole): number {
  const g = gridOf(menu);
  const last = g.rows - 1;
  const col = role === 'back' ? 0 : role === 'prev' ? 3 : role === 'close' ? Math.floor(g.cols / 2) : role === 'next' ? g.cols - 4 : role === 'toggle' ? g.cols - 1 : role === 'placeholder' ? 1 : Math.floor(g.cols / 2);
  return Math.min(menuSlotCount(menu.type, menu.rows) - 1, last * g.cols + Math.max(0, Math.min(g.cols - 1, col)));
}

export function newSlotElement(slot: number, item: SlotItem, name?: string): SlotElement {
  return { id: newId('slot'), name: name ?? prettyMaterial(item.material), kind: 'slot', slot, item: { ...item }, behavior: defaultBehavior(), locked: false, hidden: false };
}

export function newShapeElement(shape: ShapeElement['shape'], geom: Partial<ShapeElement>, color: string, family: ShapeElement['family']): ShapeElement {
  return {
    id: newId('shape'), name: shape[0].toUpperCase() + shape.slice(1), kind: 'shape', shape,
    x: 0, y: 0, w: 1, h: 1, filled: true, color, family, opacity: 1, dither: false,
    behavior: { ...defaultBehavior(), left: { type: 'none' }, right: { type: 'none' }, shiftLeft: { type: 'none' }, shiftRight: { type: 'none' } },
    locked: false, hidden: false, ...geom,
  };
}

export function newImageElement(assetId: string, name: string, w: number, h: number): ImageElement {
  return {
    id: newId('img'), name, kind: 'image', assetId, x: 0, y: 0, w, h, dither: 0.5, contrast: 0, family: 'concrete', mode: 'slots',
    behavior: { ...defaultBehavior(), left: { type: 'none' }, right: { type: 'none' }, shiftLeft: { type: 'none' }, shiftRight: { type: 'none' } },
    locked: false, hidden: false,
  };
}

export function prettyMaterial(material: string): string {
  return material.toLowerCase().split('_').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ');
}

/** Fill the given slots with an item: replaces slot elements already at those slots, adds new ones. */
export function fillSlots(menu: GuiMenu, slots: number[], item: SlotItem): GuiMenu {
  const total = menuSlotCount(menu.type, menu.rows);
  const wanted = new Set(slots.filter((s) => s >= 0 && s < total));
  const elements = menu.elements.map((e) => (e.kind === 'slot' && wanted.has(e.slot) ? { ...e, item: { ...item } } : e));
  const existing = new Set(menu.elements.filter((e): e is SlotElement => e.kind === 'slot').map((e) => e.slot));
  for (const s of wanted) if (!existing.has(s)) elements.push(newSlotElement(s, item));
  return { ...menu, elements };
}

export function groupElements(menu: GuiMenu, ids: string[]): GuiMenu {
  const members = menu.elements.filter((e) => ids.includes(e.id) && e.kind !== 'group' && !e.groupId);
  if (members.length < 2) return menu;
  const group: GroupElement = { id: newId('group'), name: 'Group', kind: 'group', children: members.map((m) => m.id), locked: false, hidden: false };
  const memberIds = new Set(members.map((m) => m.id));
  const elements = menu.elements.map((e) => (memberIds.has(e.id) ? { ...e, groupId: group.id } : e));
  // Insert the group just above its topmost member.
  const topIndex = Math.max(...members.map((m) => menu.elements.findIndex((e) => e.id === m.id)));
  elements.splice(topIndex + 1, 0, group);
  return { ...menu, elements };
}

export function ungroupElements(menu: GuiMenu, ids: string[]): GuiMenu {
  const groupIds = new Set(menu.elements.filter((e) => e.kind === 'group' && (ids.includes(e.id) || ids.some((id) => (elementById(menu, id) as { groupId?: string } | undefined)?.groupId === e.id))).map((e) => e.id));
  if (groupIds.size === 0) return menu;
  return {
    ...menu,
    elements: menu.elements
      .filter((e) => !groupIds.has(e.id))
      .map((e) => (e.kind !== 'group' && e.groupId && groupIds.has(e.groupId) ? { ...e, groupId: undefined } : e)),
  };
}

export function deleteElements(menu: GuiMenu, ids: string[]): GuiMenu {
  const set = new Set(expandSelection(menu, ids));
  return { ...menu, elements: menu.elements.filter((e) => !set.has(e.id)).map((e) => (e.kind === 'group' ? { ...e, children: e.children.filter((c) => !set.has(c)) } : e)) };
}

/** Deep-copy elements with fresh ids (groups keep their structure). */
export function duplicateElements(menu: GuiMenu, ids: string[], offset = 1): { menu: GuiMenu; newIds: string[] } {
  const set = expandSelection(menu, ids);
  const idMap = new Map<string, string>();
  for (const id of set) idMap.set(id, newId());
  const copies: GuiElement[] = [];
  for (const el of menu.elements) {
    if (!idMap.has(el.id)) continue;
    let copy: GuiElement = { ...el, id: idMap.get(el.id)!, name: el.name + ' copy' };
    if (copy.kind === 'group') copy = { ...copy, children: copy.children.map((c) => idMap.get(c) ?? c) };
    else if (copy.groupId) copy = { ...copy, groupId: idMap.get(copy.groupId) ?? copy.groupId };
    copies.push(copy);
  }
  const g = gridOf(menu);
  const shifted = { ...menu, elements: copies };
  const moved = copies.map((c) => {
    const cells = elementCells(shifted, c);
    const fits = cells.every((i) => (i % g.cols) + offset < g.cols);
    return moveElement(shifted, c, fits ? offset : 0, fits ? 0 : offset);
  });
  return { menu: { ...menu, elements: [...menu.elements, ...moved] }, newIds: moved.map((m) => m.id) };
}

/** Which element is visible (topmost) at each slot. */
export function ownersOf(menu: GuiMenu): Record<number, string> {
  return rasterizeMenu(menu).owners;
}

export const COLS = MENU_COLUMNS;

/**
 * Turns the project's designed menus into runtime JSON files for the jar / bundle.
 */
import type { Project } from '../model/project';
import type { ExportedMenu, GuiMenu, ImageElement } from '../model/gui';
import { GUI_DIR } from '../model/bundle';
import { rasterizeMenu } from './rasterize';
import { visibleLength } from './mcText';

export interface MenuExportResult {
  /** path (gui/<name>.json) → JSON text */
  files: Record<string, string>;
  menus: ExportedMenu[];
  warnings: string[];
}

export const BACKGROUND_FONT = 'vexstudio:gui';
/** Private-use glyph for the n-th background texture. */
export const backgroundGlyph = (n: number): string => String.fromCharCode(0xe000 + n);
/** Negative advance that moves the cursor from the title start to the GUI's left edge. */
export const BACKGROUND_OFFSET = -8;

export function safeMenuFileName(name: string): string {
  const s = name.trim().replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '');
  return s || 'menu';
}

/** Menus that have a background image (in project order) and that image. */
export function backgroundImages(project: Project): { menu: GuiMenu; image: ImageElement; index: number }[] {
  const out: { menu: GuiMenu; image: ImageElement; index: number }[] = [];
  for (const menu of project.menus) {
    const img = menu.elements.find((e): e is ImageElement => e.kind === 'image' && e.mode === 'background' && !e.hidden);
    if (img) out.push({ menu, image: img, index: out.length });
  }
  return out;
}

export function exportMenu(menu: GuiMenu, backgroundIndex: number | null): { menu: ExportedMenu; warnings: string[] } {
  const r = rasterizeMenu(menu);
  const warnings = r.warnings.map((w) => `${menu.name}: ${w}`);
  if (visibleLength(menu.title) > 32) warnings.push(`${menu.name}: the title is longer than 32 characters and may be cut off.`);
  const exported: ExportedMenu = {
    format: 1,
    name: menu.name,
    type: menu.type,
    rows: menu.type === 'chest' ? Math.min(6, Math.max(1, menu.rows)) : 1,
    title: menu.title,
    slots: r.slots,
  };
  if (backgroundIndex !== null) exported.background = { font: BACKGROUND_FONT, glyph: backgroundGlyph(backgroundIndex), offset: BACKGROUND_OFFSET };
  if (menu.pages && menu.pages > 1) exported.pages = menu.pages;
  return { menu: exported, warnings };
}

export function exportMenus(project: Project): MenuExportResult {
  const files: Record<string, string> = {};
  const menus: ExportedMenu[] = [];
  const warnings: string[] = [];
  const backgrounds = backgroundImages(project);
  const seenNames = new Set<string>();
  const seenFiles = new Set<string>();
  for (const m of project.menus) {
    if (seenNames.has(m.name)) warnings.push(`Two menus are called "${m.name}"; only the first is exported.`);
    if (seenNames.has(m.name)) continue;
    seenNames.add(m.name);
    const bg = backgrounds.find((b) => b.menu.id === m.id);
    const { menu, warnings: w } = exportMenu(m, bg ? bg.index : null);
    warnings.push(...w);
    let file = `${GUI_DIR}${safeMenuFileName(m.name)}.json`;
    let n = 2;
    while (seenFiles.has(file)) file = `${GUI_DIR}${safeMenuFileName(m.name)}_${n++}.json`;
    seenFiles.add(file);
    files[file] = JSON.stringify(menu, null, 2);
    menus.push(menu);
  }
  return { files, menus, warnings };
}

/** A commented JavaScript snippet showing how scripts talk to the exported menus. */
export function menuJsHelpers(menus: Pick<ExportedMenu, 'name' | 'slots'>[]): string {
  const lines: string[] = ['// Menus designed in Vex Studio. The loader reads gui/*.json; scripts use vex.gui.*', ''];
  for (const m of menus) {
    const slots = Object.keys(m.slots).map(Number).sort((a, b) => a - b);
    lines.push(`// Menu "${m.name}" (${slots.length} filled slot${slots.length === 1 ? '' : 's'})`);
    lines.push(`function open${toIdent(m.name)}(player) {`);
    lines.push(`  vex.gui.open(${JSON.stringify(m.name)}, player);`);
    lines.push('}');
    lines.push(`vex.gui.onClick(${JSON.stringify(m.name)}, async (event) => {`);
    lines.push('  // event.player, event.slot, event.item, event.clickType');
    const named = slots.filter((s) => m.slots[s].item.name).slice(0, 6);
    for (const s of named) lines.push(`  // slot ${s}: ${JSON.stringify(m.slots[s].item.name)}`);
    lines.push('});', '');
  }
  return lines.join('\n');
}

function toIdent(name: string): string {
  const s = name.replace(/[^A-Za-z0-9]+/g, ' ').trim().split(' ').map((w) => w[0].toUpperCase() + w.slice(1)).join('');
  return /^[0-9]/.test(s) ? `Menu${s}` : s || 'Menu';
}

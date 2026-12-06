import { describe, it, expect } from 'vitest';
import JSZip from 'jszip';
import { createProject } from '../src/model/project';
import { createMenu, defaultBehavior, type ImageElement, type SlotElement } from '../src/model/gui';
import { exportMenus, menuJsHelpers, safeMenuFileName } from '../src/gui/export';
import { buildResourcePack, packFormatFor, dataUrlBytes } from '../src/gui/resourcePack';

// 1×1 red PNG
const PNG_DATA_URL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

function sampleProject() {
  const p = createProject('Shop Plugin');
  const main = createMenu('Main Menu');
  const slot: SlotElement = { id: 's1', name: 'Sword', kind: 'slot', slot: 4, item: { material: 'DIAMOND_SWORD', amount: 1, name: '&bSword', lore: ['&7Sharp'] }, behavior: { ...defaultBehavior(), right: { type: 'open', menu: 'Shop/Armor' } }, role: 'toggle', altItem: { material: 'WOODEN_SWORD', amount: 1 }, locked: false, hidden: false };
  const hidden: SlotElement = { ...slot, id: 's2', name: 'Hidden', slot: 5, hidden: true };
  const over: SlotElement = { ...slot, id: 's3', name: 'Over', slot: 4, item: { material: 'EMERALD', amount: 3 }, role: undefined, altItem: undefined };
  main.elements = [slot, hidden, over];
  const armor = createMenu('Shop/Armor');
  armor.type = 'hopper';
  p.menus = [main, armor];
  return p;
}

describe('exportMenus', () => {
  it('produces one JSON per menu with safe names, overrides and preserved behaviours', () => {
    const r = exportMenus(sampleProject());
    expect(Object.keys(r.files).sort()).toEqual(['gui/Main_Menu.json', 'gui/Shop_Armor.json']);
    const main = JSON.parse(r.files['gui/Main_Menu.json']);
    expect(main.format).toBe(1);
    expect(main.slots['4'].item.material).toBe('EMERALD'); // later element wins
    expect(main.slots['4'].behavior.right).toEqual({ type: 'open', menu: 'Shop/Armor' });
    expect(main.slots['5']).toBeUndefined(); // hidden
    expect(main.background).toBeUndefined();
    const armor = r.menus.find((m) => m.name === 'Shop/Armor')!;
    expect(armor.type).toBe('hopper');
    expect(armor.rows).toBe(1);
    expect(r.warnings).toEqual([]);
  });
  it('keeps roles and alt items when not overridden', () => {
    const p = sampleProject();
    p.menus[0].elements = [p.menus[0].elements[0]];
    const r = exportMenus(p);
    const main = r.menus[0];
    expect(main.slots[4].role).toBe('toggle');
    expect(main.slots[4].altItem?.material).toBe('WOODEN_SWORD');
  });
  it('de-duplicates menu names and file names', () => {
    const p = sampleProject();
    p.menus[1].name = 'Main Menu';
    const r = exportMenus(p);
    expect(Object.keys(r.files)).toEqual(['gui/Main_Menu.json']);
    expect(r.warnings[0]).toMatch(/Two menus/);
    expect(safeMenuFileName('  weird name!! ')).toBe('weird_name');
    expect(safeMenuFileName('!!!')).toBe('menu');
  });
  it('generates helper snippet', () => {
    const r = exportMenus(sampleProject());
    const js = menuJsHelpers(r.menus);
    expect(js).toContain('function openMainMenu(player)');
    expect(js).toContain('vex.gui.onClick("Shop/Armor"');
  });
});

describe('buildResourcePack', () => {
  it('returns null without backgrounds', async () => {
    expect(await buildResourcePack(sampleProject())).toBeNull();
  });
  it('builds a deterministic pack with font, texture and mcmeta', async () => {
    const p = sampleProject();
    p.assets = [{ id: 'a1', name: 'bg.png', mime: 'image/png', dataUrl: PNG_DATA_URL, width: 1, height: 1 }];
    const bg: ImageElement = { id: 'img', name: 'Background', kind: 'image', assetId: 'a1', x: 0, y: 0, w: 9, h: 3, dither: 0, contrast: 0, family: 'wool', mode: 'background', locked: false, hidden: false, behavior: defaultBehavior() };
    p.menus[0].elements.push(bg);
    const a = await buildResourcePack(p);
    const b = await buildResourcePack(p);
    expect(a).not.toBeNull();
    expect(a!.sha1).toBe(b!.sha1);
    expect(a!.sha1).toMatch(/^[0-9a-f]{40}$/);
    expect(a!.entries).toEqual(['assets/vexstudio/font/gui.json', 'assets/vexstudio/textures/font/Main_Menu.png', 'pack.mcmeta']);
    const zip = await JSZip.loadAsync(a!.zip);
    const mcmeta = JSON.parse(await zip.file('pack.mcmeta')!.async('string'));
    expect(mcmeta.pack.pack_format).toBe(packFormatFor(p.settings.minecraftVersion));
    const font = JSON.parse(await zip.file('assets/vexstudio/font/gui.json')!.async('string'));
    expect(font.providers[0].type).toBe('space');
    expect(font.providers[1]).toMatchObject({ type: 'bitmap', file: 'vexstudio:font/Main_Menu.png', chars: [''] });
    const png = await zip.file('assets/vexstudio/textures/font/Main_Menu.png')!.async('uint8array');
    expect(png.length).toBe(dataUrlBytes(PNG_DATA_URL)!.bytes.length);
    expect(a!.notes.length).toBeGreaterThan(2);
    // exported menu references the glyph
    const ex = exportMenus(p);
    expect(ex.menus[0].background).toEqual({ font: 'vexstudio:gui', glyph: '', offset: -8 });
  });
  it('maps versions to pack formats', () => {
    expect(packFormatFor('1.20.1')).toBe(15);
    expect(packFormatFor('1.20.4')).toBe(22);
    expect(packFormatFor('1.21')).toBe(34);
    expect(packFormatFor('1.21.4')).toBe(46);
    expect(packFormatFor('26.1')).toBe(97);
    expect(packFormatFor('garbage')).toBe(46);
  });
});

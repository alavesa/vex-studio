import { describe, it, expect } from 'vitest';
import { rectCells, circleCells, lineCells, polygonCells, applyOpacity, rasterizeMenu, shapeFill, gridOf } from '../src/gui/rasterize';
import { nearestDye, materialColor, materialFor, hexToRgb, rgbToHex } from '../src/gui/palette';
import { quantizeImage, downsample } from '../src/gui/quantize';
import { parseMcText, stripMcCodes } from '../src/gui/mcText';
import { createMenu, defaultBehavior, type ShapeElement, type SlotElement, type ImageElement } from '../src/model/gui';

const G = { cols: 9, rows: 3 };

describe('rasterize primitives', () => {
  it('filled rect covers its cells and clips to the grid', () => {
    expect(rectCells(0, 0, 2, 2, true, G)).toEqual([0, 1, 9, 10]);
    expect(rectCells(7, 1, 5, 5, true, G)).toEqual([16, 17, 25, 26]);
  });
  it('outline rect only has the border', () => {
    expect(rectCells(0, 0, 3, 3, false, G)).toEqual([0, 1, 2, 9, 11, 18, 19, 20]);
  });
  it('circle outline and fill', () => {
    const G2 = { cols: 9, rows: 6 };
    const fill = circleCells(0, 0, 5, 5, true, G2);
    expect(fill).toContain(20); // centre
    expect(fill).not.toContain(0); // corner outside
    const outline = circleCells(0, 0, 5, 5, false, G2);
    expect(outline).not.toContain(20);
    expect(outline.length).toBeGreaterThan(0);
  });
  it('line uses Bresenham', () => {
    expect(lineCells(0, 0, 3, 0, G)).toEqual([0, 1, 2, 3]);
    expect(lineCells(0, 0, 2, 2, G)).toEqual([0, 10, 20]);
    expect(lineCells(0, 0, 0, 10, G)).toEqual([0, 9, 18]);
  });
  it('polygon fill via scanline', () => {
    const tri = polygonCells([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }], true, G);
    expect(tri).toContain(0);
    expect(tri).toContain(9);
    expect(tri).not.toContain(26);
    const outline = polygonCells([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 0, y: 3 }], false, G);
    expect(outline.length).toBeLessThan(tri.length);
  });
  it('opacity dithering drops cells, blending keeps them', () => {
    const all = rectCells(0, 0, 9, 3, true, G);
    const half = applyOpacity(all, 0.5, true, G);
    expect(half.length).toBeGreaterThan(8);
    expect(half.length).toBeLessThan(20);
    expect(applyOpacity(all, 0.5, false, G)).toEqual(all);
    expect(applyOpacity(all, 1, true, G)).toEqual(all);
  });
});

describe('palette', () => {
  it('snaps known colours to the expected dye', () => {
    expect(nearestDye('#FF0000', 'wool').dye).toBe('red');
    expect(nearestDye('#FFFFFF', 'concrete').dye).toBe('white');
    expect(nearestDye('#0000FF', 'stained_glass_pane').dye).toBe('blue');
    expect(nearestDye('#000000', 'terracotta').material).toBe('BLACK_TERRACOTTA');
    expect(materialFor('light_blue', 'stained_glass_pane')).toBe('LIGHT_BLUE_STAINED_GLASS_PANE');
  });
  it('colours any material deterministically', () => {
    expect(materialColor('RED_WOOL')).toBe('#A12722');
    expect(materialColor('BARRIER')).toBe('#D7322E');
    expect(materialColor('SOME_WEIRD_THING')).toBe(materialColor('some_weird_thing'));
    expect(rgbToHex(hexToRgb('#abc'))).toBe('#AABBCC');
  });
  it('shape fill blends opacity toward the inventory background when not dithering', () => {
    const solid = shapeFill({ color: '#FF0000', family: 'wool', opacity: 1, dither: false });
    const faded = shapeFill({ color: '#FF0000', family: 'wool', opacity: 0.2, dither: false });
    expect(solid.dye).toBe('red');
    expect(faded.dye).not.toBe('red');
  });
});

describe('quantize', () => {
  it('downsamples and snaps a synthetic image, honouring alpha', () => {
    // 4x2 image: left half red opaque, right half transparent
    const w = 4, h = 2;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = (y * w + x) * 4;
      rgba[p] = 255; rgba[p + 1] = 0; rgba[p + 2] = 0; rgba[p + 3] = x < 2 ? 255 : 0;
    }
    const small = downsample(rgba, w, h, 2, 1);
    expect(small[3]).toBe(255);
    expect(small[7]).toBe(0);
    const r = quantizeImage(rgba, w, h, { w: 2, h: 1, contrast: 0, dither: 0, family: 'wool' });
    expect(r.cells).toEqual(['RED_WOOL', null]);
    const d = quantizeImage(rgba, w, h, { w: 2, h: 1, contrast: 0.5, dither: 1, family: 'wool' });
    expect(d.cells[0]).toBe('RED_WOOL');
    expect(d.colors[0]).toBe('#A12722');
  });
});

describe('mcText', () => {
  it('parses colour and format codes', () => {
    const segs = parseMcText('&aHi &c&lthere&r!');
    expect(segs.map((s) => s.text)).toEqual(['Hi ', 'there', '!']);
    expect(segs[0].color).toBe('#55FF55');
    expect(segs[1].bold).toBe(true);
    expect(segs[1].color).toBe('#FF5555');
    expect(stripMcCodes('&6Gold &#12AB34hex')).toBe('Gold hex');
  });
});

describe('rasterizeMenu', () => {
  it('layers elements bottom to top, skips hidden, keeps behaviours and roles', () => {
    const menu = createMenu('Shop');
    menu.rows = 3;
    const border: ShapeElement = { id: 'b', name: 'border', kind: 'shape', shape: 'rect', x: 0, y: 0, w: 9, h: 3, filled: false, color: '#000000', family: 'stained_glass_pane', opacity: 1, dither: false, locked: false, hidden: false, behavior: defaultBehavior() };
    const item: SlotElement = { id: 's', name: 'sword', kind: 'slot', slot: 0, item: { material: 'DIAMOND_SWORD', amount: 1, name: '&bSword' }, behavior: { ...defaultBehavior(), left: { type: 'command', command: 'buy sword', asConsole: false } }, role: 'back', locked: false, hidden: false };
    const hidden: SlotElement = { ...item, id: 'h', name: 'hidden', slot: 13, hidden: true };
    const img: ImageElement = { id: 'i', name: 'img', kind: 'image', assetId: 'a', x: 6, y: 1, w: 2, h: 1, dither: 0, contrast: 0, family: 'wool', mode: 'slots', cells: ['RED_WOOL', null], locked: false, hidden: false, behavior: defaultBehavior() };
    menu.elements = [border, item, hidden, img];
    const r = rasterizeMenu(menu);
    expect(r.slots[0].item.material).toBe('DIAMOND_SWORD');
    expect(r.slots[0].role).toBe('back');
    expect(r.slots[0].behavior.left).toEqual({ type: 'command', command: 'buy sword', asConsole: false });
    expect(r.slots[1].item.material).toBe('BLACK_STAINED_GLASS_PANE');
    expect(r.slots[13]).toBeUndefined();
    expect(r.slots[10]).toBeUndefined(); // inside the border
    expect(r.slots[9 + 6].item.material).toBe('RED_WOOL');
    expect(r.slots[9 + 7]).toBeUndefined();
    expect(r.owners[0]).toBe('s');
    expect(gridOf(menu)).toEqual({ cols: 9, rows: 3 });
  });
  it('warns about things that cannot be represented', () => {
    const menu = createMenu('X');
    menu.pages = 3;
    const shape: ShapeElement = { id: 'b', name: 'glass', kind: 'shape', shape: 'rect', x: 0.5, y: 0, w: 2, h: 1, filled: true, color: '#00FF00', family: 'wool', opacity: 0.4, dither: true, locked: false, hidden: false, behavior: defaultBehavior() };
    const big: SlotElement = { id: 's', name: 'stack', kind: 'slot', slot: 99, item: { material: 'STONE', amount: 99 }, behavior: defaultBehavior(), locked: false, hidden: false };
    menu.elements = [shape, big];
    const r = rasterizeMenu(menu);
    expect(r.warnings.join('\n')).toMatch(/transparency/);
    expect(r.warnings.join('\n')).toMatch(/not aligned/);
    expect(r.warnings.join('\n')).toMatch(/outside/);
    expect(r.warnings.join('\n')).toMatch(/next\/previous/);
  });
});

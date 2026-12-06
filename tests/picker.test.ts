import { describe, it, expect } from 'vitest';
import {
  SUPPORTED_VERSIONS, loadMcData, getLoadedMcData, resolveVersion, toBukkit, toNamespaced, humanize,
  entriesFor, findEntry, displayNameOf, categoriesFor, scoreEntry, searchEntries, type McKind,
} from '../src/picker/data';
import { addRecent, toggleFavorite, readList, writeList } from '../src/picker/prefs';
import { thumbFor } from '../src/picker/thumb';

describe('minecraft data', () => {
  for (const v of SUPPORTED_VERSIONS) {
    it(`loads ${v} with every kind populated`, async () => {
      const d = await loadMcData(v);
      expect(d.version).toBe(v);
      expect(d.items.length).toBeGreaterThan(1000);
      expect(d.blocks.length).toBeGreaterThan(900);
      expect(d.entities.length).toBeGreaterThan(100);
      expect(d.effects.length).toBeGreaterThan(30);
      expect(d.sounds.length).toBeGreaterThan(1000);
      expect(d.enchantments.length).toBeGreaterThan(30);
      expect(d.particles.length).toBeGreaterThan(50);
      expect(getLoadedMcData(v)).toBe(d);
      for (const e of [...d.items, ...d.blocks, ...d.entities]) expect(e.id, e.displayName).toMatch(/^[a-z0-9_.]+$/);
    });
  }

  it('resolves unknown versions to the nearest lower supported one', () => {
    expect(resolveVersion('1.21.4')).toBe('1.21.4');
    expect(resolveVersion('1.21.7')).toBe('1.21.4');
    expect(resolveVersion('26.3')).toBe('26.1');
    expect(resolveVersion('1.19.2')).toBe('1.20.4');
    expect(resolveVersion('garbage')).toBe('1.21.4');
  });

  it('converts between id forms', () => {
    expect(toBukkit('minecraft:diamond_sword')).toBe('DIAMOND_SWORD');
    expect(toBukkit(' diamond sword ')).toBe('DIAMOND_SWORD');
    expect(toBukkit('entity.pig.ambient')).toBe('ENTITY_PIG_AMBIENT');
    expect(toNamespaced('DIAMOND_SWORD')).toBe('minecraft:diamond_sword');
    expect(toNamespaced('minecraft:stone')).toBe('minecraft:stone');
    expect(humanize('GRASS_BLOCK')).toBe('Grass Block');
  });

  it('finds entries and display names across kinds', async () => {
    const d = await loadMcData('1.21.4');
    expect(findEntry('material', 'DIAMOND_SWORD', d)?.displayName).toBe('Diamond Sword');
    expect(findEntry('block', 'GRASS_BLOCK', d)?.displayName).toBe('Grass Block');
    expect(findEntry('entity', 'ZOMBIE', d)?.displayName).toBe('Zombie');
    expect(findEntry('effect', 'INSTANT_HEALTH', d)?.displayName).toBe('Instant Health');
    expect(findEntry('sound', 'ENTITY_PIG_AMBIENT', d)?.id).toBe('entity.pig.ambient');
    expect(displayNameOf('material', 'NOT_A_THING', d)).toBe('Not A Thing');
    expect(displayNameOf('material', 'DIAMOND_SWORD')).toBe('Diamond Sword');
    // material merges items + blocks: pure blocks (no item form) are reachable
    const ids = new Set(entriesFor('material', d).map((e) => e.id));
    expect(ids.has('water')).toBe(true);
    expect(ids.has('diamond_sword')).toBe(true);
    expect(entriesFor('material', d).length).toBe(ids.size);
  });

  it('exposes categories per kind', async () => {
    const d = await loadMcData('1.21.4');
    expect(categoriesFor('item', d)).toContain('Tools & Weapons');
    expect(categoriesFor('entity', d)).toContain('Hostile mobs');
    expect(categoriesFor('sound', d)).toContain('Entity');
    const kinds: McKind[] = ['item', 'block', 'material', 'entity', 'effect', 'sound', 'enchantment', 'particle'];
    for (const k of kinds) expect(entriesFor(k, d).length, k).toBeGreaterThan(0);
  });
});

describe('search ranking', () => {
  it('ranks exact > prefix > word-start > substring > fuzzy', async () => {
    const d = await loadMcData('1.21.4');
    const items = entriesFor('item', d);
    const r = searchEntries(items, 'diamond').map((e) => e.id);
    expect(r[0]).toBe('diamond');
    expect(r.slice(0, 12)).toContain('diamond_sword');
    expect(r).not.toContain('stone');
    expect(searchEntries(items, 'sword').slice(0, 10).map((e) => e.id)).toContain('diamond_sword');
    expect(searchEntries(items, 'dsword').map((e) => e.id)).toContain('diamond_sword');
    expect(searchEntries(items, 'gold block')[0].id).toBe('gold_block');
    expect(searchEntries(items, 'zzzzqq')).toEqual([]);
    expect(searchEntries(items, '', 5).length).toBe(5);
  });
  it('scores consistently', () => {
    const e = { id: 'diamond_sword', displayName: 'Diamond Sword' };
    expect(scoreEntry(e, 'diamond sword')).toBe(0);
    expect(scoreEntry(e, 'Diamond')).toBe(1);
    expect(scoreEntry(e, 'sword')).toBe(3);
    expect(scoreEntry(e, 'mond')).toBe(4);
    expect(scoreEntry(e, 'nope')).toBe(-1);
  });
});

describe('recents and favorites', () => {
  it('keeps recents unique, newest first, capped', () => {
    let r: string[] = [];
    for (const id of ['A', 'B', 'C', 'A']) r = addRecent(r, id, 3);
    expect(r).toEqual(['A', 'C', 'B']);
    r = addRecent(r, 'D', 3);
    expect(r).toEqual(['D', 'A', 'C']);
  });
  it('toggles favorites', () => {
    expect(toggleFavorite([], 'X')).toEqual(['X']);
    expect(toggleFavorite(['X', 'Y'], 'X')).toEqual(['Y']);
  });
  it('storage helpers never throw without localStorage', () => {
    expect(readList('recents', 'item')).toEqual([]);
    expect(() => writeList('favorites', 'item', ['A'])).not.toThrow();
  });
});

describe('thumbnails', () => {
  it('are deterministic and give initials', () => {
    const a = thumbFor('diamond_sword', 'Diamond Sword');
    expect(a).toEqual(thumbFor('diamond_sword', 'Diamond Sword'));
    expect(a.initials).toBe('DS');
    expect(thumbFor('stone', 'Stone').initials).toBe('ST');
    expect(a.bg).toMatch(/^hsl\(/);
  });
});

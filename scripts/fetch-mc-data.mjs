#!/usr/bin/env node
/**
 * Downloads vanilla Java Edition ids from PrismarineJS/minecraft-data (GitHub) and writes
 * compact per-version JSON into src/picker/data/<version>.json.
 *
 *   node scripts/fetch-mc-data.mjs            # all SUPPORTED versions
 *   node scripts/fetch-mc-data.mjs 1.21.4     # one version
 *
 * Output shape: { version, items, blocks, entities, effects, sounds, enchantments, particles }
 * where every list entry is { id, displayName, category? } and `id` is the namespaced id
 * without the "minecraft:" prefix (e.g. "diamond_sword"). Bukkit enum form is derived at runtime.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = 'https://raw.githubusercontent.com/PrismarineJS/minecraft-data/master/data/';
const VERSIONS = ['1.20.4', '1.20.6', '1.21.4', '1.21.11', '26.1'];
const KINDS = ['items', 'blocks', 'entities', 'effects', 'sounds', 'enchantments', 'particles'];
const outDir = resolve(dirname(fileURLToPath(import.meta.url)), '../src/picker/data');

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

const humanize = (s) => s.replace(/[._]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
const camelToSnake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

const ITEM_RULES = [
  ['Spawn Eggs', /spawn_egg$/],
  ['Tools & Weapons', /(sword|_axe$|^axe$|pickaxe|shovel|hoe$|^bow$|crossbow|trident|shield|mace|fishing_rod|shears|flint_and_steel|brush|spyglass|compass|clock|lead|name_tag|saddle|arrow$)/],
  ['Armor', /(helmet|chestplate|leggings|boots|horse_armor|elytra|wolf_armor|turtle_scute|armor_trim)/],
  ['Food', /(apple|bread|beef|porkchop|chicken|mutton|^cod|salmon|tropical_fish|pufferfish|carrot|potato|beetroot|cake|cookie|stew|soup|melon_slice|berries|pie|dried_kelp|honey_bottle|rabbit$|milk_bucket|chorus_fruit|rotten_flesh|spider_eye$)/],
  ['Redstone', /(redstone|repeater|comparator|piston|observer|dispenser|dropper|hopper|lever|button|pressure_plate|tripwire|daylight_detector|rail$|minecart|tnt|note_block|target|lectern|jukebox|bell$|trapdoor|fence_gate|door$|sculk_sensor|calibrated|crafter)/],
  ['Potions & Brewing', /(potion|blaze_powder|brewing_stand|nether_wart|glistering|dragon_breath|phantom_membrane|fermented|magma_cream|ghast_tear|gunpowder|sugar$|rabbit_foot|glowstone_dust|turtle_helmet|ominous_bottle)/],
  ['Decoration', /(banner|bed$|carpet|candle|flower|tulip|orchid|dandelion|poppy|allium|daisy|cornflower|lily|sapling|glass_pane|stained_glass|wool$|terracotta|concrete|flower_pot|painting|item_frame|sign$|head$|skull|pottery|lantern|torch|chain$|bookshelf|barrel|chest$|anvil|bars$|wall$|stairs$|slab$|fence$|campfire|sherd|coral|leaves$|moss|vine|grass$|fern|bush|mushroom|lichen|froglight|amethyst|skeleton|decorated_pot|hanging)/],
  ['Transport & Misc', /(boat|raft|map$|book|bucket|totem|firework|elytra|ender_pearl|ender_eye|goat_horn|music_disc|disc_fragment|bundle|lodestone|recovery)/],
];

function itemCategory(name, blockNames) {
  for (const [cat, re] of ITEM_RULES) if (re.test(name)) return cat;
  if (blockNames.has(name)) return 'Blocks';
  if (/(ingot|nugget|dust|gem|diamond|emerald|coal$|stick|string|leather|paper|slime_ball|bone|feather|clay_ball|brick$|quartz$|scrap|shard|crystal|pearl|shell|scale|membrane|wax|honeycomb|raw_|flint$|charcoal|netherite|lapis|prismarine_crystals|seeds|wheat$|egg$|flesh|ink_sac|dye$|template)/.test(name)) return 'Materials';
  return 'Other';
}

function blockCategory(b) {
  const n = b.name;
  if (/(ore$|deepslate|stone|granite|diorite|andesite|tuff|basalt|blackstone|cobble|gravel|sand$|sandstone|dirt|grass_block|clay|obsidian|netherrack|end_stone|bedrock|calcite|dripstone|ice$|snow)/.test(n)) return 'Natural';
  if (/(log$|wood$|planks|leaves|sapling|stem$|hyphae|fence|door|trapdoor|stairs|slab|sign|button|pressure_plate|bamboo|cherry|mangrove)/.test(n)) return 'Wood & Building';
  if (/(wool|carpet|concrete|terracotta|glass|candle|banner|bed$|flower|tulip|lantern|torch|pot$|coral|moss|vine|lichen|froglight|amethyst|copper|sculk)/.test(n)) return 'Decoration';
  if (/(redstone|repeater|comparator|piston|observer|dispenser|dropper|hopper|lever|rail|tnt|note_block|target|lectern|daylight|detector|crafter|sensor)/.test(n)) return 'Redstone';
  if (/(table|furnace|smoker|anvil|grindstone|stonecutter|loom|cartography|fletching|smithing|brewing|cauldron|composter|barrel|chest|shulker|enchanting|beacon|conduit|bell|jukebox|bookshelf|campfire|hive|nest)/.test(n)) return 'Functional';
  if (b.material && /wool|sword|shears|hoe/.test(b.material)) return 'Soft';
  return 'Other';
}

async function build(version) {
  const paths = (await getJson(ROOT + 'dataPaths.json')).pc[version];
  if (!paths) throw new Error(`Unknown version ${version}`);
  const out = { version };
  const raw = {};
  for (const kind of KINDS) {
    if (!paths[kind]) { console.warn(`  ${version}: no ${kind} data, skipping`); raw[kind] = []; continue; }
    try {
      raw[kind] = await getJson(`${ROOT}${paths[kind]}/${kind}.json`);
    } catch (e) {
      console.warn(`  ${version}: ${kind} failed (${e.message}), using empty list`);
      raw[kind] = [];
    }
  }
  const blockNames = new Set(raw.blocks.map((b) => b.name));
  out.items = raw.items.map((i) => ({ id: i.name, displayName: i.displayName ?? humanize(i.name), category: itemCategory(i.name, blockNames) }));
  out.blocks = raw.blocks.filter((b) => b.name !== 'air').map((b) => ({ id: b.name, displayName: b.displayName ?? humanize(b.name), category: blockCategory(b) }));
  out.entities = raw.entities.map((e) => ({ id: e.name, displayName: e.displayName ?? humanize(e.name), category: e.category ?? humanize(e.type ?? 'Other') }));
  out.effects = raw.effects.map((e) => ({ id: camelToSnake(e.name), displayName: e.displayName ?? humanize(camelToSnake(e.name)), category: e.type === 'good' ? 'Beneficial' : e.type === 'bad' ? 'Harmful' : 'Other' }));
  out.sounds = raw.sounds.map((s) => ({ id: s.name, displayName: humanize(s.name), category: humanize(s.name.split('.')[0]) }));
  out.enchantments = raw.enchantments.map((e) => ({ id: e.name, displayName: e.displayName ?? humanize(e.name), category: humanize(e.category ?? 'Other') }));
  out.particles = raw.particles.map((p) => ({ id: p.name, displayName: humanize(p.name), category: 'Particles' }));
  return out;
}

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : VERSIONS;
await mkdir(outDir, { recursive: true });
for (const v of wanted) {
  console.log(`Fetching ${v}…`);
  const data = await build(v);
  const file = resolve(outDir, `${v}.json`);
  const text = JSON.stringify(data);
  await writeFile(file, text);
  console.log(`  wrote ${file} (${(text.length / 1024).toFixed(0)} KB; items ${data.items.length}, blocks ${data.blocks.length}, entities ${data.entities.length}, sounds ${data.sounds.length})`);
}

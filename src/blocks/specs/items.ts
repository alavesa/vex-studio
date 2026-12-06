import type { BlockSpec } from '../../compiler/registry';
import { member, vexCall, exprStmt, method, object } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'items' as const;

export const itemSpecs: BlockSpec[] = [
  {
    type: 'vex_item', kind: 'reporter', category: C, label: 'item',
    definition: def('reporter', C, 'item %1 × %2', [v('MATERIAL'), v('AMOUNT')], { output: 'Item' }),
    shadows: { MATERIAL: sh.material('DIAMOND'), AMOUNT: sh.num(1) },
    toAst: (ctx) => vexCall('item', ctx.mcId('MATERIAL'), ctx.value('AMOUNT')),
    examples: [ex('item', sh.item('diamond_sword', 1), ['vex.item("DIAMOND_SWORD", 1)'])],
  },
  {
    type: 'vex_item_named', kind: 'reporter', category: C, label: 'item with name and lore',
    definition: def('reporter', C, '%1 named %2 with lore %3', [v('ITEM', 'Item'), v('NAME'), v('LORE')], { output: 'Item', tooltip: 'Lore can be a text (one line) or a list of texts. Use & colour codes.' }),
    shadows: { ITEM: sh.item(), NAME: sh.text('&bMagic Sword'), LORE: sh.text('&7A fine blade') },
    toAst: (ctx) => vexCall('itemWith', ctx.value('ITEM'), object({ name: ctx.value('NAME'), lore: ctx.value('LORE') })),
    examples: [ex('named', b('vex_item_named', {}, { ITEM: sh.item('STICK', 1), NAME: sh.text('Wand'), LORE: sh.text('Poke') }), ['vex.itemWith(vex.item("STICK", 1), { name: "Wand", lore: "Poke" })'])],
  },
  {
    type: 'vex_item_glow', kind: 'reporter', category: C, label: 'item with enchant glow',
    definition: def('reporter', C, '%1 with enchant glow', [v('ITEM', 'Item')], { output: 'Item' }),
    shadows: { ITEM: sh.item() },
    toAst: (ctx) => vexCall('itemWith', ctx.value('ITEM'), object({ glow: { kind: 'literal', value: true } })),
    examples: [ex('glow', b('vex_item_glow', {}, { ITEM: sh.item('STICK', 1) }), ['vex.itemWith(vex.item("STICK", 1), { glow: true })'])],
  },
  {
    type: 'vex_item_custom_model', kind: 'reporter', category: C, label: 'item with custom model data',
    definition: def('reporter', C, '%1 with custom model data %2', [v('ITEM', 'Item'), v('CMD')], { output: 'Item' }),
    shadows: { ITEM: sh.item(), CMD: sh.num(1) },
    toAst: (ctx) => vexCall('itemWith', ctx.value('ITEM'), object({ customModelData: ctx.value('CMD') })),
    examples: [ex('cmd', b('vex_item_custom_model', {}, { ITEM: sh.item('PAPER', 1), CMD: sh.num(7) }), ['vex.itemWith(vex.item("PAPER", 1), { customModelData: 7 })'])],
  },
  {
    type: 'vex_give_item', kind: 'statement', category: C, label: 'give item',
    definition: def('statement', C, 'give %1 to %2', [v('ITEM', 'Item'), v('P', 'Player')]),
    shadows: { ITEM: sh.item(), P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'give', ctx.value('ITEM'))),
    examples: [ex('give', b('vex_give_item', {}, { ITEM: sh.item('DIAMOND', 3), P: sh.player() }), ['player.give(vex.item("DIAMOND", 3))'], ['player'])],
  },
  {
    type: 'vex_held_item', kind: 'reporter', category: C, label: 'item in hand',
    definition: def('reporter', C, 'item in %1 of %2', [{ type: 'field_dropdown', name: 'HAND', options: [['main hand', 'mainHand'], ['off hand', 'offHand'], ['helmet slot', 'helmet'], ['chestplate slot', 'chestplate'], ['leggings slot', 'leggings'], ['boots slot', 'boots']] }, v('P', 'Player')], { output: 'Item' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), ctx.field('HAND', 'mainHand')),
    examples: [ex('main hand', b('vex_held_item', { HAND: 'mainHand' }, { P: sh.player() }), ['player.mainHand'], ['player'])],
  },
  {
    type: 'vex_item_prop', kind: 'reporter', category: C, label: 'property of item',
    definition: def('reporter', C, '%1 of %2', [{ type: 'field_dropdown', name: 'WHAT', options: [['type', 'type'], ['amount', 'amount'], ['display name', 'name']] }, v('ITEM', 'Item')], { output: null }),
    shadows: { ITEM: b('vex_held_item', { HAND: 'mainHand' }, { P: sh.player() }) },
    toAst: (ctx) => member(ctx.value('ITEM'), ctx.field('WHAT', 'type')),
    examples: [ex('type', b('vex_item_prop', { WHAT: 'type' }, { ITEM: sh.item('APPLE', 1) }), ['vex.item("APPLE", 1).type'])],
  },
  {
    type: 'vex_player_has_item', kind: 'reporter', category: C, label: 'player has item',
    definition: def('reporter', C, '%1 has %2 × %3', [v('P', 'Player'), v('MATERIAL'), v('AMOUNT')], { output: 'Boolean' }),
    shadows: { P: sh.player(), MATERIAL: sh.material('DIAMOND'), AMOUNT: sh.num(1) },
    toAst: (ctx) => method(ctx.value('P'), 'hasItem', ctx.mcId('MATERIAL'), ctx.value('AMOUNT')),
    examples: [ex('has', b('vex_player_has_item', {}, { P: sh.player(), MATERIAL: sh.material('emerald'), AMOUNT: sh.num(5) }), ['player.hasItem("EMERALD", 5)'], ['player'])],
  },
  {
    type: 'vex_player_remove_item', kind: 'statement', category: C, label: 'take item from player',
    definition: def('statement', C, 'take %1 × %2 from %3', [v('MATERIAL'), v('AMOUNT'), v('P', 'Player')]),
    shadows: { MATERIAL: sh.material('DIAMOND'), AMOUNT: sh.num(1), P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'removeItem', ctx.mcId('MATERIAL'), ctx.value('AMOUNT'))),
    examples: [ex('take', b('vex_player_remove_item', {}, { MATERIAL: sh.material('emerald'), AMOUNT: sh.num(5), P: sh.player() }), ['player.removeItem("EMERALD", 5)'], ['player'])],
  },
  {
    type: 'vex_clear_inventory', kind: 'statement', category: C, label: 'clear inventory',
    definition: def('statement', C, 'clear inventory of %1', [v('P', 'Player')]),
    shadows: { P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'clearInventory')),
    examples: [ex('clear', b('vex_clear_inventory', {}, { P: sh.player() }), ['player.clearInventory()'], ['player'])],
  },
  {
    type: 'vex_drop_item', kind: 'statement', category: C, label: 'drop item',
    definition: def('statement', C, 'drop %1 at %2', [v('ITEM', 'Item'), v('LOC', 'Location')]),
    shadows: { ITEM: sh.item(), LOC: sh.playerLocation() },
    toAst: (ctx) => exprStmt(vexCall('dropItem', ctx.value('LOC'), ctx.value('ITEM'))),
    examples: [ex('drop', b('vex_drop_item', {}, { ITEM: sh.item('APPLE', 1), LOC: sh.playerLocation() }), ['vex.dropItem(player.location, vex.item("APPLE", 1))'], ['player'])],
  },
];

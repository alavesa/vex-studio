import type { BlockSpec } from '../../compiler/registry';
import { vexCall, lit, exprStmt, isLiteral, call, vex } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'gui' as const;
const inClick = 'Use this inside "when a slot is clicked in menu"';

function trackMenu(ctx: { gen: { meta: { menus: Set<string> } } }, e: ReturnType<typeof lit>) {
  if (isLiteral(e, 'string')) ctx.gen.meta.menus.add(e.value as string);
  return e;
}

export const guiSpecs: BlockSpec[] = [
  {
    type: 'vex_menu_name', kind: 'reporter', category: C, label: 'menu name',
    definition: def('reporter', C, 'menu %1', [{ type: 'field_vex_menu', name: 'MENU', text: 'Main' }], { output: 'String', tooltip: 'A menu designed in the Menus tab (or type any name)' }),
    toAst: (ctx) => lit(ctx.field('MENU', 'Main')),
    examples: [ex('menu', sh.menu('Shop'), ['"Shop"'])],
  },
  {
    type: 'vex_gui_open', kind: 'statement', category: C, label: 'open menu',
    definition: def('statement', C, 'open menu %1 for %2', [v('MENU'), v('P', 'Player')]),
    shadows: { MENU: sh.menu('Main'), P: sh.player() },
    toAst: (ctx) => exprStmt(call(vex('gui', 'open'), trackMenu(ctx, ctx.value('MENU')), ctx.value('P'))),
    examples: [ex('open', b('vex_gui_open', {}, { MENU: sh.menu('Main'), P: sh.player() }), ['vex.gui.open("Main", player)'], ['player'])],
  },
  {
    type: 'vex_gui_close', kind: 'statement', category: C, label: 'close menu',
    definition: def('statement', C, 'close menu for %1', [v('P', 'Player')]),
    shadows: { P: sh.player() },
    toAst: (ctx) => exprStmt(call(vex('gui', 'close'), ctx.value('P'))),
    examples: [ex('close', b('vex_gui_close', {}, { P: sh.player() }), ['vex.gui.close(player)'], ['player'])],
  },
  {
    type: 'vex_gui_set_slot', kind: 'statement', category: C, label: 'set menu slot',
    definition: def('statement', C, 'set slot %1 of menu %2 to %3', [v('SLOT'), v('MENU'), v('ITEM', 'Item')], { tooltip: 'Changes the menu for everyone who opens it (and anyone viewing it now)' }),
    shadows: { SLOT: sh.num(13), MENU: sh.menu('Main'), ITEM: sh.item() },
    toAst: (ctx) => exprStmt(call(vex('gui', 'setSlot'), trackMenu(ctx, ctx.value('MENU')), ctx.value('SLOT'), ctx.value('ITEM'))),
    examples: [ex('set slot', b('vex_gui_set_slot', {}, { SLOT: sh.num(13), MENU: sh.menu('Main'), ITEM: sh.item('DIAMOND', 1) }), ['vex.gui.setSlot("Main", 13, vex.item("DIAMOND", 1))'])],
  },
  {
    type: 'vex_gui_set_slot_for', kind: 'statement', category: C, label: 'set slot of open menu',
    definition: def('statement', C, "set slot %1 of %2 's open menu to %3", [v('SLOT'), v('P', 'Player'), v('ITEM', 'Item')], { tooltip: 'Changes only this player’s view of the menu' }),
    shadows: { SLOT: sh.num(13), P: sh.player(), ITEM: sh.item() },
    toAst: (ctx) => exprStmt(call(vex('gui', 'setSlotFor'), ctx.value('P'), ctx.value('SLOT'), ctx.value('ITEM'))),
    examples: [ex('set slot for', b('vex_gui_set_slot_for', {}, { SLOT: sh.num(0), P: sh.player(), ITEM: sh.item('STONE', 1) }), ['vex.gui.setSlotFor(player, 0, vex.item("STONE", 1))'], ['player'])],
  },
  {
    type: 'vex_gui_set_title_for', kind: 'statement', category: C, label: 'set open menu title',
    definition: def('statement', C, "set title of %1 's open menu to %2", [v('P', 'Player'), v('TITLE')]),
    shadows: { P: sh.player(), TITLE: sh.text('&8Shop — page 2') },
    toAst: (ctx) => exprStmt(call(vex('gui', 'setTitleFor'), ctx.value('P'), ctx.value('TITLE'))),
    examples: [ex('title', b('vex_gui_set_title_for', {}, { P: sh.player(), TITLE: sh.text('T') }), ['vex.gui.setTitleFor(player, "T")'], ['player'])],
  },
  {
    type: 'vex_gui_is_open', kind: 'reporter', category: C, label: 'player has menu open',
    definition: def('reporter', C, '%1 has menu %2 open', [v('P', 'Player'), v('MENU')], { output: 'Boolean' }),
    shadows: { P: sh.player(), MENU: sh.menu('Main') },
    toAst: (ctx) => call(vex('gui', 'isOpen'), ctx.value('P'), trackMenu(ctx, ctx.value('MENU'))),
    examples: [ex('is open', b('vex_gui_is_open', {}, { P: sh.player(), MENU: sh.menu('Main') }), ['vex.gui.isOpen(player, "Main")'], ['player'])],
  },
  {
    type: 'vex_ctx_slot', kind: 'reporter', category: C, label: 'clicked slot',
    definition: def('reporter', C, 'clicked slot', [], { output: 'Number' }),
    toAst: (ctx) => ctx.context('slot', inClick),
    examples: [ex('slot', b('vex_ctx_slot'), ['slot'], ['slot'])],
  },
  {
    type: 'vex_ctx_item', kind: 'reporter', category: C, label: 'clicked item',
    definition: def('reporter', C, 'clicked item', [], { output: 'Item' }),
    toAst: (ctx) => ctx.context('item', inClick),
    examples: [ex('item', b('vex_ctx_item'), ['item'], ['item'])],
  },
  {
    type: 'vex_ctx_menu', kind: 'reporter', category: C, label: 'menu name (event)',
    definition: def('reporter', C, 'name of this menu', [], { output: 'String' }),
    toAst: (ctx) => ctx.context('menu', 'Use this inside a menu event'),
    examples: [ex('menu', b('vex_ctx_menu'), ['menu'], ['menu'])],
  },
  {
    type: 'vex_ctx_click_type', kind: 'reporter', category: C, label: 'click type',
    definition: def('reporter', C, 'click type', [], { output: 'String', tooltip: 'LEFT, RIGHT, SHIFT_LEFT, SHIFT_RIGHT, MIDDLE, DOUBLE_CLICK, DROP, NUMBER_KEY' }),
    toAst: (ctx) => ctx.context('clickType', inClick),
    examples: [ex('click type', b('vex_ctx_click_type'), ['clickType'], ['clickType'])],
  },
  {
    type: 'vex_click_is', kind: 'reporter', category: C, label: 'click is type',
    definition: def('reporter', C, 'click was %1', [{ type: 'field_dropdown', name: 'TYPE', options: [['left click', 'LEFT'], ['right click', 'RIGHT'], ['shift + left click', 'SHIFT_LEFT'], ['shift + right click', 'SHIFT_RIGHT'], ['middle click', 'MIDDLE'], ['double click', 'DOUBLE_CLICK']] }], { output: 'Boolean' }),
    toAst: (ctx) => ({ kind: 'binary', op: '===', left: ctx.context('clickType', inClick), right: lit(ctx.field('TYPE', 'LEFT')) }),
    examples: [ex('left', b('vex_click_is', { TYPE: 'LEFT' }), ['clickType === "LEFT"'], ['clickType'])],
  },
  {
    type: 'vex_player_head', kind: 'reporter', category: C, label: 'player head item',
    definition: def('reporter', C, 'head of %1', [v('P', 'Player')], { output: 'Item', tooltip: 'A player-head item showing this player’s skin' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => vexCall('playerHead', ctx.value('P')),
    examples: [ex('head', b('vex_player_head', {}, { P: sh.player() }), ['vex.playerHead(player)'], ['player'])],
  },
];

import type { BlockSpec } from '../../compiler/registry';
import { lit, vex, binary, isLiteral, type Expr } from '../../compiler/ast';
import { def, txt, v, b, sh, ex, dd } from '../define';

const C = 'events' as const;

function eventHat(type: string, label: string, message: string, eventName: string, provides: string[], exampleBody: () => ReturnType<typeof b>, expectDecl: string): BlockSpec {
  return {
    type, kind: 'hat', category: C, label, provides,
    definition: def('hat', C, message, [], { tooltip: `Runs ${label.toLowerCase()}. Inside you can use: ${provides.join(', ')}.` }),
    toAst: (ctx) => ctx.handler(vex('on'), [lit(eventName)], [...provides, 'event']),
    examples: [
      ex(`${type} with body`, b(type, {}, { DO: exampleBody() }), [`vex.on("${eventName}", async (event) => {`, expectDecl]),
    ],
  };
}

const sendWelcome = () => b('vex_send_message', {}, { TEXT: sh.text('Welcome'), P: sh.player() });

export const eventSpecs: BlockSpec[] = [
  eventHat('vex_event_join', 'when player joins', 'when player joins', 'playerJoin', ['player'], sendWelcome, 'const player = event.player;'),
  eventHat('vex_event_quit', 'when player leaves', 'when player leaves', 'playerQuit', ['player'], sendWelcome, 'const player = event.player;'),
  eventHat('vex_event_block_break', 'when player breaks a block', 'when player breaks a block', 'blockBreak', ['player', 'block'],
    () => b('vex_send_message', {}, { TEXT: b('vex_block_type', {}, { BLOCK: sh.block() }), P: sh.player() }), 'const block = event.block;'),
  eventHat('vex_event_block_place', 'when player places a block', 'when player places a block', 'blockPlace', ['player', 'block'], sendWelcome, 'const player = event.player;'),
  eventHat('vex_event_interact', 'when player right-clicks a block', 'when player right-clicks a block', 'blockInteract', ['player', 'block'], sendWelcome, 'const player = event.player;'),
  eventHat('vex_event_chat', 'when player chats', 'when player chats', 'playerChat', ['player', 'message'],
    () => b('vex_broadcast', {}, { TEXT: b('vex_ctx_message') }), 'const message = event.message;'),
  eventHat('vex_event_death', 'when player dies', 'when player dies', 'playerDeath', ['player'], sendWelcome, 'const player = event.player;'),
  eventHat('vex_event_entity_death', 'when an entity dies', 'when an entity dies', 'entityDeath', ['entity', 'killer'],
    () => b('vex_broadcast', {}, { TEXT: b('vex_entity_type_of', {}, { E: sh.entity() }) }), 'const entity = event.entity;'),
  eventHat('vex_event_server_start', 'when the server starts', 'when the server starts (or scripts reload)', 'serverStart', [],
    () => b('vex_console_log', {}, { TEXT: sh.text('Plugin loaded') }), 'vex.log("Plugin loaded")'),

  {
    type: 'vex_event_command', kind: 'hat', category: C, label: 'when command runs', provides: ['sender', 'player', 'args'],
    definition: def('hat', C, 'when command / %1 runs', [txt('NAME', 'hello')], { tooltip: 'Registers a command. Inside you can use: sender, player (if run by a player), argument blocks.' }),
    toAst: (ctx) => {
      const name = ctx.field('NAME', '').trim().replace(/^\/+/, '').toLowerCase().replace(/[^a-z0-9_-]+/g, '');
      if (!name) ctx.report('Command needs a name');
      else if (ctx.gen.meta.commands.has(name)) ctx.report(`Command "/${name}" is defined more than once`);
      else ctx.gen.meta.commands.set(name, ctx.blockId ?? '');
      return ctx.handler(vex('command'), [lit(name)], ['sender', 'player', 'args', 'event']);
    },
    examples: [
      ex('command hello', b('vex_event_command', { NAME: '/Hello' }, { DO: b('vex_reply', {}, { TEXT: sh.text('Hi!') }) }),
        ['vex.command("hello", async (event) => {', 'const sender = event.sender;', 'sender.sendMessage("Hi!")']),
    ],
  },

  {
    type: 'vex_event_every', kind: 'hat', category: C, label: 'every N ticks/seconds', provides: [],
    definition: def('hat', C, 'every %1 %2', [v('N'), dd('UNIT', [['ticks', 'TICKS'], ['seconds', 'SECONDS']])], { tooltip: 'Repeats forever. 20 ticks = 1 second.' }),
    shadows: { N: sh.num(20) },
    toAst: (ctx) => {
      let n: Expr = ctx.value('N');
      if (ctx.field('UNIT', 'TICKS') === 'SECONDS') n = isLiteral(n, 'number') ? lit(Math.round((n.value as number) * 20)) : binary('*', n, lit(20));
      return ctx.handler(vex('every'), [n], [], 'DO', null);
    },
    examples: [
      ex('every 20 ticks', b('vex_event_every', { UNIT: 'TICKS' }, { N: sh.num(20), DO: b('vex_broadcast', {}, { TEXT: sh.text('tick') }) }), ['vex.every(20, async () => {', 'vex.broadcast("tick")']),
      ex('every 2 seconds', b('vex_event_every', { UNIT: 'SECONDS' }, { N: sh.num(2), DO: b('vex_broadcast', {}, { TEXT: sh.text('x') }) }), ['vex.every(40, async () => {']),
    ],
  },

  {
    type: 'vex_event_gui_click', kind: 'hat', category: C, label: 'when a menu slot is clicked', provides: ['player', 'menu', 'slot', 'item', 'clickType'],
    definition: def('hat', C, 'when a slot is clicked in menu %1', [v('MENU')], { tooltip: 'Inside you can use: player, clicked slot, clicked item, click type.' }),
    shadows: { MENU: sh.menu('Main') },
    toAst: (ctx) => {
      const menu = ctx.value('MENU');
      if (isLiteral(menu, 'string')) ctx.gen.meta.menus.add(menu.value as string);
      return ctx.handler(vex('gui', 'onClick'), [menu], ['player', 'menu', 'slot', 'item', 'clickType', 'event']);
    },
    examples: [
      ex('menu click', b('vex_event_gui_click', {}, { MENU: sh.menu('Shop'), DO: b('vex_send_message', {}, { TEXT: b('vex_ctx_slot'), P: sh.player() }) }),
        ['vex.gui.onClick("Shop", async (event) => {', 'const slot = event.slot;', 'player.sendMessage(slot)']),
    ],
  },
  {
    type: 'vex_event_gui_close', kind: 'hat', category: C, label: 'when a menu is closed', provides: ['player', 'menu'],
    definition: def('hat', C, 'when menu %1 is closed', [v('MENU')]),
    shadows: { MENU: sh.menu('Main') },
    toAst: (ctx) => {
      const menu = ctx.value('MENU');
      if (isLiteral(menu, 'string')) ctx.gen.meta.menus.add(menu.value as string);
      return ctx.handler(vex('gui', 'onClose'), [menu], ['player', 'menu', 'event']);
    },
    examples: [ex('menu close', b('vex_event_gui_close', {}, { MENU: sh.menu('Shop'), DO: sendWelcome() }), ['vex.gui.onClose("Shop", async (event) => {'])],
  },

  {
    type: 'vex_cancel_event', kind: 'statement', category: C, label: 'cancel this event',
    definition: def('statement', C, 'cancel this event', [], { tooltip: 'Stops the event from happening (block break, chat, menu click…).' }),
    toAst: (ctx) => ({ kind: 'expr', expr: { kind: 'call', callee: { kind: 'member', object: ctx.context('event', 'Use this block inside an event'), property: 'cancel' }, args: [] } }),
    examples: [ex('cancel', b('vex_cancel_event'), ['event.cancel()'], ['player'])],
  },
];

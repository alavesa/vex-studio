import type { BlockSpec } from '../../compiler/registry';
import { vexCall, lit, exprStmt, method, binary } from '../../compiler/ast';
import { def, v, b, sh, ex, dd } from '../define';

const C = 'messages' as const;

const COLORS: [string, string][] = [
  ['black', '&0'], ['dark blue', '&1'], ['dark green', '&2'], ['dark aqua', '&3'], ['dark red', '&4'], ['purple', '&5'],
  ['gold', '&6'], ['gray', '&7'], ['dark gray', '&8'], ['blue', '&9'], ['green', '&a'], ['aqua', '&b'], ['red', '&c'],
  ['pink', '&d'], ['yellow', '&e'], ['white', '&f'], ['bold', '&l'], ['italic', '&o'], ['underline', '&n'],
  ['strikethrough', '&m'], ['obfuscated', '&k'], ['reset', '&r'],
];

export const messageSpecs: BlockSpec[] = [
  {
    type: 'vex_send_message', kind: 'statement', category: C, label: 'send message',
    definition: def('statement', C, 'send %1 to %2', [v('TEXT'), v('P', 'Player')], { tooltip: 'Supports & colour codes, e.g. &aGreen' }),
    shadows: { TEXT: sh.text('&aHello!'), P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'sendMessage', ctx.value('TEXT'))),
    examples: [ex('send', b('vex_send_message', {}, { TEXT: sh.text('Hi'), P: sh.player() }), ['player.sendMessage("Hi")'], ['player'])],
  },
  {
    type: 'vex_broadcast', kind: 'statement', category: C, label: 'broadcast',
    definition: def('statement', C, 'broadcast %1', [v('TEXT')]),
    shadows: { TEXT: sh.text('&eAnnouncement') },
    toAst: (ctx) => exprStmt(vexCall('broadcast', ctx.value('TEXT'))),
    examples: [ex('broadcast', b('vex_broadcast', {}, { TEXT: sh.text('Hey') }), ['vex.broadcast("Hey")'])],
  },
  {
    type: 'vex_action_bar', kind: 'statement', category: C, label: 'action bar',
    definition: def('statement', C, 'show %1 in action bar of %2', [v('TEXT'), v('P', 'Player')]),
    shadows: { TEXT: sh.text('&6+10 coins'), P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'sendActionBar', ctx.value('TEXT'))),
    examples: [ex('action bar', b('vex_action_bar', {}, { TEXT: sh.text('x'), P: sh.player() }), ['player.sendActionBar("x")'], ['player'])],
  },
  {
    type: 'vex_title', kind: 'statement', category: C, label: 'show title',
    definition: def('statement', C, 'show title %1 subtitle %2 to %3', [v('TITLE'), v('SUB'), v('P', 'Player')]),
    shadows: { TITLE: sh.text('&6Welcome'), SUB: sh.text('&7to the server'), P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'sendTitle', ctx.value('TITLE'), ctx.value('SUB'))),
    examples: [ex('title', b('vex_title', {}, { TITLE: sh.text('A'), SUB: sh.text('B'), P: sh.player() }), ['player.sendTitle("A", "B")'], ['player'])],
  },
  {
    type: 'vex_console_log', kind: 'statement', category: C, label: 'log to console',
    definition: def('statement', C, 'log %1 to console', [v('TEXT')]),
    shadows: { TEXT: sh.text('debug') },
    toAst: (ctx) => exprStmt(vexCall('log', ctx.value('TEXT'))),
    examples: [ex('log', b('vex_console_log', {}, { TEXT: sh.text('dbg') }), ['vex.log("dbg")'])],
  },
  {
    type: 'vex_ctx_message', kind: 'reporter', category: C, label: 'chat message',
    definition: def('reporter', C, 'chat message', [], { output: 'String' }),
    toAst: (ctx) => ctx.context('message', 'Use this inside "when player chats"'),
    examples: [ex('message', b('vex_ctx_message'), ['message'], ['message'])],
  },
  {
    type: 'vex_color_code', kind: 'reporter', category: C, label: 'colour code',
    definition: def('reporter', C, 'colour %1', [dd('COLOR', COLORS)], { output: 'String', tooltip: 'A & colour/format code to join into text' }),
    toAst: (ctx) => lit(ctx.field('COLOR', '&f')),
    examples: [ex('red', b('vex_color_code', { COLOR: '&c' }), ['"&c"'])],
  },
  {
    type: 'vex_colored_text', kind: 'reporter', category: C, label: 'coloured text',
    definition: def('reporter', C, '%1 %2', [dd('COLOR', COLORS), v('TEXT')], { output: 'String' }),
    shadows: { TEXT: sh.text('text') },
    toAst: (ctx) => binary('+', lit(ctx.field('COLOR', '&f')), ctx.value('TEXT')),
    examples: [ex('green text', b('vex_colored_text', { COLOR: '&a' }, { TEXT: sh.text('ok') }), ['"&a" + "ok"'])],
  },
  {
    type: 'vex_strip_colors', kind: 'reporter', category: C, label: 'text without colours',
    definition: def('reporter', C, '%1 without colour codes', [v('TEXT')], { output: 'String' }),
    shadows: { TEXT: sh.text('&atext') },
    toAst: (ctx) => vexCall('stripColors', ctx.value('TEXT')),
    examples: [ex('strip', b('vex_strip_colors', {}, { TEXT: sh.text('&ax') }), ['vex.stripColors("&ax")'])],
  },
];

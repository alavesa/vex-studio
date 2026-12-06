import type { BlockSpec } from '../../compiler/registry';
import { member, vexCall, lit, exprStmt, method, index, binary, isLiteral } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'commands' as const;
const inCommand = 'Use this inside "when command runs"';

export const commandSpecs: BlockSpec[] = [
  {
    type: 'vex_ctx_sender', kind: 'reporter', category: C, label: 'command sender',
    definition: def('reporter', C, 'command sender', [], { output: null, tooltip: 'Whoever ran the command: a player, the console or a command block' }),
    toAst: (ctx) => ctx.context('sender', inCommand),
    examples: [ex('sender', b('vex_ctx_sender'), ['sender'], ['sender'])],
  },
  {
    type: 'vex_reply', kind: 'statement', category: C, label: 'reply to sender',
    definition: def('statement', C, 'reply %1', [v('TEXT')], { tooltip: 'Sends a message back to whoever ran the command' }),
    shadows: { TEXT: sh.text('&aDone!') },
    toAst: (ctx) => exprStmt(method(ctx.context('sender', inCommand), 'sendMessage', ctx.value('TEXT'))),
    examples: [ex('reply', b('vex_reply', {}, { TEXT: sh.text('ok') }), ['sender.sendMessage("ok")'], ['sender'])],
  },
  {
    type: 'vex_cmd_arg', kind: 'reporter', category: C, label: 'command argument',
    definition: def('reporter', C, 'argument # %1', [v('N')], { output: 'String', tooltip: 'Argument 1 is the first word after the command' }),
    shadows: { N: sh.num(1) },
    toAst: (ctx) => {
      const n = ctx.value('N');
      const args = ctx.context('args', inCommand);
      const idx = isLiteral(n, 'number') ? lit((n.value as number) - 1) : binary('-', n, lit(1));
      return binary('??', index(args, idx), lit(''));
    },
    examples: [ex('arg 1', b('vex_cmd_arg', {}, { N: sh.num(1) }), ['args[0] ?? ""'], ['args'])],
  },
  {
    type: 'vex_cmd_arg_count', kind: 'reporter', category: C, label: 'number of arguments',
    definition: def('reporter', C, 'number of arguments', [], { output: 'Number' }),
    toAst: (ctx) => member(ctx.context('args', inCommand), 'length'),
    examples: [ex('count', b('vex_cmd_arg_count'), ['args.length'], ['args'])],
  },
  {
    type: 'vex_cmd_args_joined', kind: 'reporter', category: C, label: 'all arguments as text',
    definition: def('reporter', C, 'all arguments as text', [], { output: 'String' }),
    toAst: (ctx) => method(ctx.context('args', inCommand), 'join', lit(' ')),
    examples: [ex('joined', b('vex_cmd_args_joined'), ['args.join(" ")'], ['args'])],
  },
  {
    type: 'vex_sender_is_player', kind: 'reporter', category: C, label: 'sender is a player',
    definition: def('reporter', C, 'sender is a player', [], { output: 'Boolean' }),
    toAst: (ctx) => member(ctx.context('sender', inCommand), 'isPlayer'),
    examples: [ex('is player', b('vex_sender_is_player'), ['sender.isPlayer'], ['sender'])],
  },
  {
    type: 'vex_run_console_command', kind: 'statement', category: C, label: 'run command as console',
    definition: def('statement', C, 'run command as console %1', [v('CMD')], { tooltip: 'Without the leading slash' }),
    shadows: { CMD: sh.text('say Hello') },
    toAst: (ctx) => exprStmt(vexCall('runCommand', ctx.value('CMD'))),
    examples: [ex('console cmd', b('vex_run_console_command', {}, { CMD: sh.text('say hi') }), ['vex.runCommand("say hi")'])],
  },
  {
    type: 'vex_player_run_command', kind: 'statement', category: C, label: 'make player run command',
    definition: def('statement', C, 'make %1 run command %2', [v('P', 'Player'), v('CMD')]),
    shadows: { P: sh.player(), CMD: sh.text('spawn') },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'runCommand', ctx.value('CMD'))),
    examples: [ex('player cmd', b('vex_player_run_command', {}, { P: sh.player(), CMD: sh.text('spawn') }), ['player.runCommand("spawn")'], ['player'])],
  },
];

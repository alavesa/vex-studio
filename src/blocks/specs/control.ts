import type { BlockSpec } from '../../compiler/registry';
import { not, vexCall, awaitCall, vex, lit, isLiteral, binary, type Stmt, type Expr } from '../../compiler/ast';
import { def, v, b, sh, ex, dd, next } from '../define';

const C = 'control' as const;

export const controlSpecs: BlockSpec[] = [
  {
    type: 'controls_if', kind: 'statement', category: C, label: 'if',
    shadows: {},
    requiredInputs: [],
    toAst: (ctx) => {
      const st = ctx.extraState as { elseIfCount?: number; hasElse?: boolean };
      const n = (st.elseIfCount ?? 0) + 1;
      const branches: { test: Expr; body: Stmt[] }[] = [];
      for (let i = 0; i < n; i++) branches.push({ test: ctx.value(`IF${i}`), body: ctx.statements(`DO${i}`) });
      const otherwise = st.hasElse ? ctx.statements('ELSE') : undefined;
      return { kind: 'if', branches, otherwise };
    },
    examples: [
      ex('if', b('controls_if', {}, { IF0: sh.bool(true), DO0: b('vex_broadcast', {}, { TEXT: sh.text('yes') }) }), ['if (true) {', 'vex.broadcast("yes")']),
      ex('if/else if/else', b('controls_if', {}, { IF0: sh.bool(false), DO0: b('vex_broadcast', {}, { TEXT: sh.text('a') }), IF1: sh.bool(true), DO1: b('vex_broadcast', {}, { TEXT: sh.text('b') }), ELSE: b('vex_broadcast', {}, { TEXT: sh.text('c') }) }, { extraState: { elseIfCount: 1, hasElse: true } }),
        ['if (false) {', '} else if (true) {', '} else {', 'vex.broadcast("c")']),
    ],
  },
  {
    type: 'controls_repeat_ext', kind: 'statement', category: C, label: 'repeat N times',
    shadows: { TIMES: sh.num(10) },
    requiredInputs: ['TIMES'],
    toAst: (ctx) => ({ kind: 'for-count', times: ctx.value('TIMES'), body: ctx.statements('DO') }),
    examples: [ex('repeat', b('controls_repeat_ext', {}, { TIMES: sh.num(3), DO: b('vex_broadcast', {}, { TEXT: sh.text('x') }) }), ['for (let i = 0; i < 3; i++) {', 'vex.broadcast("x")'])],
  },
  {
    type: 'controls_whileUntil', kind: 'statement', category: C, label: 'repeat while/until',
    shadows: {},
    requiredInputs: ['BOOL'],
    toAst: (ctx) => {
      const test = ctx.value('BOOL');
      return { kind: 'while', test: ctx.field('MODE', 'WHILE') === 'UNTIL' ? not(test) : test, body: ctx.statements('DO') };
    },
    examples: [
      ex('while', b('controls_whileUntil', { MODE: 'WHILE' }, { BOOL: sh.bool(true), DO: b('vex_wait', { UNIT: 'TICKS' }, { N: sh.num(1) }) }), ['while (true) {', 'await vex.waitTicks(1)']),
      ex('until', b('controls_whileUntil', { MODE: 'UNTIL' }, { BOOL: sh.bool(false), DO: b('vex_wait', { UNIT: 'TICKS' }, { N: sh.num(1) }) }), ['while (!false) {']),
    ],
  },
  {
    type: 'controls_forEach', kind: 'statement', category: C, label: 'for each item in list',
    shadows: {},
    requiredInputs: ['LIST'],
    toAst: (ctx) => ({ kind: 'for-each', name: ctx.variable('VAR'), iterable: ctx.value('LIST'), body: ctx.statements('DO'), declare: false }),
    examples: [ex('for each', b('controls_forEach', { VAR: { id: 'v1', name: 'p' } }, { LIST: b('vex_online_players'), DO: b('vex_send_message', {}, { TEXT: sh.text('hi'), P: b('variables_get', { VAR: { id: 'v1', name: 'p' } }) }) }),
      ['for (p of vex.onlinePlayers()) {', 'p.sendMessage("hi")'])],
  },
  {
    type: 'controls_flow_statements', kind: 'statement', category: C, label: 'break / continue',
    shadows: {},
    toAst: (ctx) => ({ kind: ctx.field('FLOW', 'BREAK') === 'CONTINUE' ? 'continue' : 'break' }),
    examples: [
      ex('break', b('controls_flow_statements', { FLOW: 'BREAK' }), ['break;']),
      ex('continue', b('controls_flow_statements', { FLOW: 'CONTINUE' }), ['continue;']),
    ],
  },
  {
    type: 'vex_wait', kind: 'statement', category: C, label: 'wait',
    definition: def('statement', C, 'wait %1 %2', [v('N'), dd('UNIT', [['seconds', 'SECONDS'], ['ticks', 'TICKS']])], { tooltip: 'Pauses this script without freezing the server' }),
    shadows: { N: sh.num(1) },
    toAst: (ctx) => {
      const n = ctx.value('N');
      const fn = ctx.field('UNIT', 'SECONDS') === 'TICKS' ? 'waitTicks' : 'wait';
      return { kind: 'expr', expr: awaitCall(vex(fn), n) };
    },
    examples: [
      ex('wait seconds', b('vex_wait', { UNIT: 'SECONDS' }, { N: sh.num(2) }), ['await vex.wait(2)']),
      ex('wait ticks', b('vex_wait', { UNIT: 'TICKS' }, { N: sh.num(5) }), ['await vex.waitTicks(5)']),
    ],
  },
  {
    type: 'vex_stop', kind: 'statement', category: C, label: 'stop this script',
    definition: def('statement', C, 'stop this script', [], { tooltip: 'Leaves the current event handler or function' }),
    toAst: () => ({ kind: 'return' }),
    examples: [ex('stop', b('vex_stop'), ['return;'])],
  },
  {
    type: 'vex_run_later', kind: 'statement', category: C, label: 'run later',
    definition: def('statement', C, 'after %1 seconds do %2', [v('N'), { type: 'input_statement', name: 'DO' }], { tooltip: 'Schedules the inner blocks without pausing this script' }),
    shadows: { N: sh.num(5) },
    toAst: (ctx) => ({
      kind: 'expr',
      expr: vexCall('later', ctx.value('N'), { kind: 'arrow', params: [], body: ctx.statements('DO'), async: true }),
    }),
    examples: [ex('later', b('vex_run_later', {}, { N: sh.num(5), DO: b('vex_broadcast', {}, { TEXT: sh.text('later') }) }), ['vex.later(5, async () => {', 'vex.broadcast("later")'])],
  },
  {
    type: 'vex_try', kind: 'statement', category: C, label: 'try / if error',
    definition: def('statement', C, 'try %1 if it fails %2', [{ type: 'input_statement', name: 'TRY' }, { type: 'input_statement', name: 'CATCH' }], { tooltip: 'Runs the first blocks; if they throw an error, runs the second blocks. Use "error message" inside.' }),
    toAst: (ctx) => {
      const tryBody = ctx.statements('TRY');
      const catchBody = ctx.statements('CATCH');
      return { kind: 'expr', expr: awaitCall(vex('attempt'), { kind: 'arrow', params: [], body: tryBody, async: true }, { kind: 'arrow', params: ['error'], body: catchBody, async: true }) };
    },
    examples: [ex('try', b('vex_try', {}, { TRY: b('vex_broadcast', {}, { TEXT: sh.text('a') }), CATCH: b('vex_console_log', {}, { TEXT: b('vex_error_message') }) }), ['await vex.attempt(async () => {', 'async (error) => {', 'vex.log(error)'])],
  },
  {
    type: 'vex_error_message', kind: 'reporter', category: C, label: 'error message',
    definition: def('reporter', C, 'error message', [], { output: 'String', tooltip: 'Inside "if it fails": what went wrong' }),
    toAst: () => ({ kind: 'id', name: 'error' }),
    examples: [ex('error', b('vex_error_message'), ['error'])],
  },

  // ---- logic (lives in Control, Scratch-style) ----
  {
    type: 'logic_compare', kind: 'reporter', category: C, label: 'compare',
    shadows: { A: sh.num(1), B: sh.num(1) },
    requiredInputs: ['A', 'B'],
    toAst: (ctx) => {
      const ops: Record<string, '==' | '!=' | '<' | '<=' | '>' | '>='> = { EQ: '==', NEQ: '!=', LT: '<', LTE: '<=', GT: '>', GTE: '>=' };
      return binary(ops[ctx.field('OP', 'EQ')] ?? '==', ctx.value('A'), ctx.value('B'));
    },
    examples: [
      ex('equals', b('logic_compare', { OP: 'EQ' }, { A: sh.num(1), B: sh.num(2) }), ['1 == 2']),
      ex('greater', b('logic_compare', { OP: 'GT' }, { A: sh.num(3), B: sh.num(2) }), ['3 > 2']),
    ],
  },
  {
    type: 'logic_operation', kind: 'reporter', category: C, label: 'and / or',
    shadows: {},
    requiredInputs: ['A', 'B'],
    toAst: (ctx) => binary(ctx.field('OP', 'AND') === 'OR' ? '||' : '&&', ctx.value('A'), ctx.value('B')),
    examples: [
      ex('and', b('logic_operation', { OP: 'AND' }, { A: sh.bool(true), B: sh.bool(false) }), ['true && false']),
      ex('or', b('logic_operation', { OP: 'OR' }, { A: sh.bool(true), B: sh.bool(false) }), ['true || false']),
    ],
  },
  {
    type: 'logic_negate', kind: 'reporter', category: C, label: 'not',
    shadows: {},
    requiredInputs: ['BOOL'],
    toAst: (ctx) => not(ctx.value('BOOL')),
    examples: [ex('not', b('logic_negate', {}, { BOOL: sh.bool(true) }), ['!true'])],
  },
  {
    type: 'logic_boolean', kind: 'reporter', category: C, label: 'true / false',
    shadows: {},
    toAst: (ctx) => lit(ctx.field('BOOL', 'TRUE') === 'TRUE'),
    examples: [ex('true', sh.bool(true), ['true']), ex('false', sh.bool(false), ['false'])],
  },
  {
    type: 'logic_ternary', kind: 'reporter', category: C, label: 'if then else (value)',
    shadows: {},
    requiredInputs: ['IF', 'THEN', 'ELSE'],
    toAst: (ctx) => vexCall('pick', ctx.value('IF'), ctx.value('THEN'), ctx.value('ELSE')),
    examples: [ex('ternary', b('logic_ternary', {}, { IF: sh.bool(true), THEN: sh.num(1), ELSE: sh.num(2) }), ['vex.pick(true, 1, 2)'])],
  },
  {
    type: 'vex_is_empty_value', kind: 'reporter', category: C, label: 'is nothing',
    definition: def('reporter', C, '%1 is nothing', [v('X')], { output: 'Boolean', tooltip: 'True when a value is missing (e.g. an offline player)' }),
    shadows: { X: b('vex_player_named', {}, { NAME: sh.text('Steve') }) },
    toAst: (ctx) => binary('==', ctx.value('X'), lit(null)),
    examples: [ex('nothing', b('vex_is_empty_value', {}, { X: b('vex_player_named', {}, { NAME: sh.text('S') }) }), ['vex.player("S") == null'])],
  },
];

// Keep `next` and `isLiteral` referenced for example authors.
void next;
void isLiteral;

import type { BlockSpec } from '../../compiler/registry';
import { lit, binary, call, id, member, vexCall, neg, type Expr } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'math' as const;
const M = (fn: string, ...args: Expr[]) => call(member(id('Math'), fn), ...args);

export const mathSpecs: BlockSpec[] = [
  {
    type: 'math_number', kind: 'reporter', category: C, label: 'number',
    toAst: (ctx) => lit(ctx.fieldNumber('NUM', 0)),
    examples: [ex('number', sh.num(42), ['42']), ex('negative', sh.num(-3), ['-3']), ex('float', sh.num(1.5), ['1.5'])],
  },
  {
    type: 'math_arithmetic', kind: 'reporter', category: C, label: 'arithmetic',
    shadows: { A: sh.num(1), B: sh.num(1) },
    requiredInputs: ['A', 'B'],
    toAst: (ctx) => {
      const op = ctx.field('OP', 'ADD');
      const a = ctx.value('A');
      const bb = ctx.value('B');
      if (op === 'POWER') return M('pow', a, bb);
      const ops: Record<string, '+' | '-' | '*' | '/'> = { ADD: '+', MINUS: '-', MULTIPLY: '*', DIVIDE: '/' };
      return binary(ops[op] ?? '+', a, bb);
    },
    examples: [
      ex('add', b('math_arithmetic', { OP: 'ADD' }, { A: sh.num(1), B: sh.num(2) }), ['1 + 2']),
      ex('power', b('math_arithmetic', { OP: 'POWER' }, { A: sh.num(2), B: sh.num(8) }), ['Math.pow(2, 8)']),
    ],
  },
  {
    type: 'math_single', kind: 'reporter', category: C, label: 'math function',
    shadows: { NUM: sh.num(9) },
    requiredInputs: ['NUM'],
    toAst: (ctx) => {
      const x = ctx.value('NUM');
      switch (ctx.field('OP', 'ROOT')) {
        case 'ABS': return M('abs', x);
        case 'NEG': return neg(x);
        case 'LN': return M('log', x);
        case 'LOG10': return M('log10', x);
        case 'EXP': return M('exp', x);
        case 'POW10': return M('pow', lit(10), x);
        default: return M('sqrt', x);
      }
    },
    examples: [
      ex('sqrt', b('math_single', { OP: 'ROOT' }, { NUM: sh.num(9) }), ['Math.sqrt(9)']),
      ex('abs', b('math_single', { OP: 'ABS' }, { NUM: sh.num(-9) }), ['Math.abs(-9)']),
    ],
  },
  {
    type: 'math_trig', kind: 'reporter', category: C, label: 'trigonometry',
    shadows: { NUM: sh.num(45) },
    requiredInputs: ['NUM'],
    toAst: (ctx) => vexCall('trig', lit(ctx.field('OP', 'SIN')), ctx.value('NUM')),
    examples: [ex('sin', b('math_trig', { OP: 'SIN' }, { NUM: sh.num(45) }), ['vex.trig("SIN", 45)'])],
  },
  {
    type: 'math_round', kind: 'reporter', category: C, label: 'round',
    shadows: { NUM: sh.num(3.1) },
    requiredInputs: ['NUM'],
    toAst: (ctx) => {
      const op = ctx.field('OP', 'ROUND');
      return M(op === 'ROUNDUP' ? 'ceil' : op === 'ROUNDDOWN' ? 'floor' : 'round', ctx.value('NUM'));
    },
    examples: [ex('round', b('math_round', { OP: 'ROUND' }, { NUM: sh.num(3.1) }), ['Math.round(3.1)']), ex('floor', b('math_round', { OP: 'ROUNDDOWN' }, { NUM: sh.num(3.9) }), ['Math.floor(3.9)'])],
  },
  {
    type: 'math_modulo', kind: 'reporter', category: C, label: 'remainder',
    shadows: { DIVIDEND: sh.num(64), DIVISOR: sh.num(10) },
    requiredInputs: ['DIVIDEND', 'DIVISOR'],
    toAst: (ctx) => binary('%', ctx.value('DIVIDEND'), ctx.value('DIVISOR')),
    examples: [ex('mod', b('math_modulo', {}, { DIVIDEND: sh.num(64), DIVISOR: sh.num(10) }), ['64 % 10'])],
  },
  {
    type: 'math_constrain', kind: 'reporter', category: C, label: 'constrain',
    shadows: { VALUE: sh.num(50), LOW: sh.num(1), HIGH: sh.num(100) },
    requiredInputs: ['VALUE', 'LOW', 'HIGH'],
    toAst: (ctx) => M('min', M('max', ctx.value('VALUE'), ctx.value('LOW')), ctx.value('HIGH')),
    examples: [ex('constrain', b('math_constrain', {}, { VALUE: sh.num(50), LOW: sh.num(1), HIGH: sh.num(100) }), ['Math.min(Math.max(50, 1), 100)'])],
  },
  {
    type: 'math_random_int', kind: 'reporter', category: C, label: 'random integer',
    shadows: { FROM: sh.num(1), TO: sh.num(10) },
    requiredInputs: ['FROM', 'TO'],
    toAst: (ctx) => vexCall('randomInt', ctx.value('FROM'), ctx.value('TO')),
    examples: [ex('random', b('math_random_int', {}, { FROM: sh.num(1), TO: sh.num(6) }), ['vex.randomInt(1, 6)'])],
  },
  {
    type: 'math_random_float', kind: 'reporter', category: C, label: 'random fraction',
    toAst: () => M('random'),
    examples: [ex('random float', b('math_random_float'), ['Math.random()'])],
  },
  {
    type: 'math_number_property', kind: 'reporter', category: C, label: 'number property',
    shadows: { NUMBER_TO_CHECK: sh.num(7) },
    requiredInputs: ['NUMBER_TO_CHECK'],
    toAst: (ctx) => {
      const prop = ctx.field('PROPERTY', 'EVEN');
      const args = [ctx.value('NUMBER_TO_CHECK')];
      if (prop === 'DIVISIBLE_BY') args.push(ctx.value('DIVISOR'));
      return vexCall('numberIs', lit(prop), ...args);
    },
    examples: [ex('even', b('math_number_property', { PROPERTY: 'EVEN' }, { NUMBER_TO_CHECK: sh.num(7) }), ['vex.numberIs("EVEN", 7)'])],
  },
  {
    type: 'vex_to_number', kind: 'reporter', category: C, label: 'convert to number',
    definition: def('reporter', C, '%1 as number', [v('X')], { output: 'Number', tooltip: 'Turns text like "12" into the number 12 (0 if not a number)' }),
    shadows: { X: sh.text('12') },
    toAst: (ctx) => vexCall('toNumber', ctx.value('X')),
    examples: [ex('to number', b('vex_to_number', {}, { X: sh.text('12') }), ['vex.toNumber("12")'])],
  },
];

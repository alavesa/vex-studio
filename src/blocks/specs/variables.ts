import type { BlockSpec } from '../../compiler/registry';
import { id, assign, call, binary } from '../../compiler/ast';
import { b, sh, ex } from '../define';

const C = 'variables' as const;
const VAR = { id: 'var_score', name: 'score' };
const VARS = [{ id: 'var_score', name: 'score' }];

export const variableSpecs: BlockSpec[] = [
  {
    type: 'variables_get', kind: 'reporter', category: C, label: 'variable',
    inToolbox: false,
    toAst: (ctx) => id(ctx.variable('VAR')),
    examples: [{ name: 'get', block: b('variables_get', { VAR }), expect: ['score'], scope: [] }],
  },
  {
    type: 'variables_set', kind: 'statement', category: C, label: 'set variable',
    inToolbox: false,
    requiredInputs: ['VALUE'],
    toAst: (ctx) => assign(id(ctx.variable('VAR')), ctx.value('VALUE')),
    examples: [ex('set', b('variables_set', { VAR }, { VALUE: sh.num(5) }), ['score = 5;'])],
  },
  {
    type: 'math_change', kind: 'statement', category: C, label: 'change variable by',
    inToolbox: false,
    requiredInputs: ['DELTA'],
    toAst: (ctx) => {
      const name = id(ctx.variable('VAR'));
      return assign(name, binary('+', call(id('Number'), name), ctx.value('DELTA')));
    },
    examples: [ex('change', b('math_change', { VAR }, { DELTA: sh.num(1) }), ['score = Number(score) + 1;'])],
  },
];

export const variableExampleVars = VARS;

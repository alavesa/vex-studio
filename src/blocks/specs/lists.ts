import type { BlockSpec } from '../../compiler/registry';
import { lit, binary, member, method, array, type Expr, call, vex } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'lists' as const;
const L = (fn: string, ...args: Expr[]) => call(vex('lists', fn), ...args);

export const listSpecs: BlockSpec[] = [
  {
    type: 'lists_create_with', kind: 'reporter', category: C, label: 'make a list',
    shadows: { ADD0: sh.text('a'), ADD1: sh.text('b') },
    requiredInputs: [],
    toAst: (ctx) => {
      const n = (ctx.extraState as { itemCount?: number }).itemCount ?? 2;
      const items: Expr[] = [];
      for (let i = 0; i < n; i++) items.push(ctx.valueOr(`ADD${i}`, lit(null)));
      return array(...items);
    },
    examples: [
      ex('list', b('lists_create_with', {}, { ADD0: sh.text('a'), ADD1: sh.num(2) }, { extraState: { itemCount: 2 } }), ['["a", 2]']),
      ex('empty list', b('lists_create_with', {}, {}, { extraState: { itemCount: 0 } }), ['[]']),
    ],
  },
  {
    type: 'lists_repeat', kind: 'reporter', category: C, label: 'list with item repeated',
    shadows: { ITEM: sh.text('x'), NUM: sh.num(3) },
    requiredInputs: ['ITEM', 'NUM'],
    toAst: (ctx) => L('repeat', ctx.value('ITEM'), ctx.value('NUM')),
    examples: [ex('repeat', b('lists_repeat', {}, { ITEM: sh.text('x'), NUM: sh.num(3) }), ['vex.lists.repeat("x", 3)'])],
  },
  {
    type: 'lists_length', kind: 'reporter', category: C, label: 'length of list',
    shadows: {},
    requiredInputs: ['VALUE'],
    toAst: (ctx) => member(ctx.value('VALUE'), 'length'),
    examples: [ex('length', b('lists_length', {}, { VALUE: b('vex_online_players') }), ['vex.onlinePlayers().length'])],
  },
  {
    type: 'lists_isEmpty', kind: 'reporter', category: C, label: 'list is empty',
    shadows: {},
    requiredInputs: ['VALUE'],
    toAst: (ctx) => binary('===', member(ctx.value('VALUE'), 'length'), lit(0)),
    examples: [ex('empty', b('lists_isEmpty', {}, { VALUE: b('vex_online_players') }), ['vex.onlinePlayers().length === 0'])],
  },
  {
    type: 'lists_indexOf', kind: 'reporter', category: C, label: 'find in list',
    shadows: { FIND: sh.text('x') },
    requiredInputs: ['VALUE', 'FIND'],
    toAst: (ctx) => binary('+', method(ctx.value('VALUE'), ctx.field('END', 'FIRST') === 'LAST' ? 'lastIndexOf' : 'indexOf', ctx.value('FIND')), lit(1)),
    examples: [ex('indexOf', b('lists_indexOf', { END: 'FIRST' }, { VALUE: b('variables_get', { VAR: { id: 'v1', name: 'items' } }), FIND: sh.text('x') }), ['items.indexOf("x") + 1'])],
  },
  {
    type: 'lists_getIndex', kind: 'reporter', category: C, label: 'get item from list',
    shadows: { AT: sh.num(1) },
    requiredInputs: ['VALUE'],
    toAst: (ctx) => {
      const where = ctx.field('WHERE', 'FROM_START');
      const needsAt = where === 'FROM_START' || where === 'FROM_END';
      return L('getIndex', ctx.value('VALUE'), lit(ctx.field('MODE', 'GET')), lit(where), needsAt ? ctx.value('AT') : lit(null));
    },
    examples: [
      ex('get #1', b('lists_getIndex', { MODE: 'GET', WHERE: 'FROM_START' }, { VALUE: b('variables_get', { VAR: { id: 'v1', name: 'items' } }), AT: sh.num(1) }), ['vex.lists.getIndex(items, "GET", "FROM_START", 1)']),
      ex('remove last', b('lists_getIndex', { MODE: 'REMOVE', WHERE: 'LAST' }, { VALUE: b('variables_get', { VAR: { id: 'v1', name: 'items' } }) }), ['vex.lists.getIndex(items, "REMOVE", "LAST", null)']),
    ],
  },
  {
    type: 'lists_setIndex', kind: 'statement', category: C, label: 'set item in list',
    shadows: { AT: sh.num(1), TO: sh.text('x') },
    requiredInputs: ['LIST', 'TO'],
    toAst: (ctx) => {
      const where = ctx.field('WHERE', 'FROM_START');
      const needsAt = where === 'FROM_START' || where === 'FROM_END';
      return { kind: 'expr', expr: L('setIndex', ctx.value('LIST'), lit(ctx.field('MODE', 'SET')), lit(where), needsAt ? ctx.value('AT') : lit(null), ctx.value('TO')) };
    },
    examples: [ex('set', b('lists_setIndex', { MODE: 'SET', WHERE: 'FROM_START' }, { LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }), AT: sh.num(2), TO: sh.text('x') }), ['vex.lists.setIndex(items, "SET", "FROM_START", 2, "x")'])],
  },
  {
    type: 'lists_sort', kind: 'reporter', category: C, label: 'sort list',
    shadows: {},
    requiredInputs: ['LIST'],
    toAst: (ctx) => L('sort', ctx.value('LIST'), lit(ctx.field('TYPE', 'NUMERIC')), lit(ctx.fieldNumber('DIRECTION', 1))),
    examples: [ex('sort', b('lists_sort', { TYPE: 'TEXT', DIRECTION: '-1' }, { LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }) }), ['vex.lists.sort(items, "TEXT", -1)'])],
  },
  {
    type: 'lists_reverse', kind: 'reporter', category: C, label: 'reverse list',
    shadows: {},
    requiredInputs: ['LIST'],
    toAst: (ctx) => method(method(ctx.value('LIST'), 'slice'), 'reverse'),
    examples: [ex('reverse', b('lists_reverse', {}, { LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }) }), ['items.slice().reverse()'])],
  },
  {
    type: 'vex_list_add', kind: 'statement', category: C, label: 'add to list',
    definition: def('statement', C, 'add %1 to list %2', [v('ITEM'), v('LIST', 'Array')]),
    shadows: { ITEM: sh.text('x') },
    toAst: (ctx) => ({ kind: 'expr', expr: method(ctx.value('LIST'), 'push', ctx.value('ITEM')) }),
    examples: [ex('add', b('vex_list_add', {}, { ITEM: sh.text('x'), LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }) }), ['items.push("x")'])],
  },
  {
    type: 'vex_list_contains', kind: 'reporter', category: C, label: 'list contains',
    definition: def('reporter', C, 'list %1 contains %2', [v('LIST', 'Array'), v('ITEM')], { output: 'Boolean' }),
    shadows: { ITEM: sh.text('x') },
    toAst: (ctx) => method(ctx.value('LIST'), 'includes', ctx.value('ITEM')),
    examples: [ex('contains', b('vex_list_contains', {}, { LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }), ITEM: sh.text('x') }), ['items.includes("x")'])],
  },
  {
    type: 'vex_list_join', kind: 'reporter', category: C, label: 'join list to text',
    definition: def('reporter', C, 'join list %1 with %2', [v('LIST', 'Array'), v('SEP')], { output: 'String' }),
    shadows: { SEP: sh.text(', ') },
    toAst: (ctx) => method(ctx.value('LIST'), 'join', ctx.value('SEP')),
    examples: [ex('join', b('vex_list_join', {}, { LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }), SEP: sh.text(', ') }), ['items.join(", ")'])],
  },
  {
    type: 'vex_list_random', kind: 'reporter', category: C, label: 'random item of list',
    definition: def('reporter', C, 'random item of %1', [v('LIST', 'Array')], { output: null }),
    shadows: {},
    toAst: (ctx) => L('random', ctx.value('LIST')),
    examples: [ex('random', b('vex_list_random', {}, { LIST: b('vex_online_players') }), ['vex.lists.random(vex.onlinePlayers())'])],
  },
  {
    type: 'vex_list_remove_value', kind: 'statement', category: C, label: 'remove value from list',
    definition: def('statement', C, 'remove all %1 from list %2', [v('ITEM'), v('LIST', 'Array')]),
    shadows: { ITEM: sh.text('x') },
    toAst: (ctx) => ({ kind: 'expr', expr: L('removeValue', ctx.value('LIST'), ctx.value('ITEM')) }),
    examples: [ex('remove value', b('vex_list_remove_value', {}, { ITEM: sh.text('x'), LIST: b('variables_get', { VAR: { id: 'v1', name: 'items' } }) }), ['vex.lists.removeValue(items, "x")'])],
  },
];

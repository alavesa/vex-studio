import type { BlockSpec } from '../../compiler/registry';
import { lit, binary, call, id, member, method, assign, vexCall, array, type Expr } from '../../compiler/ast';
import { def, v, b, sh, ex } from '../define';

const C = 'text' as const;
const S = (x: Expr) => call(id('String'), x);

export const textSpecs: BlockSpec[] = [
  {
    type: 'text', kind: 'reporter', category: C, label: 'text',
    toAst: (ctx) => lit(ctx.field('TEXT', '')),
    examples: [ex('text', sh.text('hello world'), ['"hello world"'])],
  },
  {
    type: 'text_join', kind: 'reporter', category: C, label: 'join text',
    shadows: { ADD0: sh.text('Hello '), ADD1: b('vex_player_name', {}, { P: sh.player() }) },
    requiredInputs: [],
    toAst: (ctx) => {
      const n = (ctx.extraState as { itemCount?: number }).itemCount ?? 2;
      const items: Expr[] = [];
      for (let i = 0; i < n; i++) items.push(ctx.valueOr(`ADD${i}`, lit('')));
      if (items.length === 0) return lit('');
      if (items.length === 1) return S(items[0]);
      return method(array(...items), 'join', lit(''));
    },
    examples: [
      ex('join 2', b('text_join', {}, { ADD0: sh.text('a'), ADD1: sh.num(1) }, { extraState: { itemCount: 2 } }), ['["a", 1].join("")']),
      ex('join 1', b('text_join', {}, { ADD0: sh.num(1) }, { extraState: { itemCount: 1 } }), ['String(1)']),
    ],
  },
  {
    type: 'text_append', kind: 'statement', category: C, label: 'append to variable',
    inToolbox: false,
    requiredInputs: ['TEXT'],
    toAst: (ctx) => {
      const name = id(ctx.variable('VAR'));
      return assign(name, binary('+', S(name), S(ctx.value('TEXT'))));
    },
    examples: [ex('append', b('text_append', { VAR: { id: 'v1', name: 'log' } }, { TEXT: sh.text('x') }), ['log = String(log) + String("x");'])],
  },
  {
    type: 'text_length', kind: 'reporter', category: C, label: 'length of text',
    shadows: { VALUE: sh.text('abc') },
    requiredInputs: ['VALUE'],
    toAst: (ctx) => member(S(ctx.value('VALUE')), 'length'),
    examples: [ex('length', b('text_length', {}, { VALUE: sh.text('abc') }), ['String("abc").length'])],
  },
  {
    type: 'text_isEmpty', kind: 'reporter', category: C, label: 'text is empty',
    shadows: { VALUE: sh.text('') },
    requiredInputs: ['VALUE'],
    toAst: (ctx) => binary('===', member(S(ctx.value('VALUE')), 'length'), lit(0)),
    examples: [ex('empty', b('text_isEmpty', {}, { VALUE: sh.text('') }), ['String("").length === 0'])],
  },
  {
    type: 'text_indexOf', kind: 'reporter', category: C, label: 'find in text',
    shadows: { VALUE: sh.text('hello'), FIND: sh.text('l') },
    requiredInputs: ['VALUE', 'FIND'],
    toAst: (ctx) => binary('+', method(S(ctx.value('VALUE')), ctx.field('END', 'FIRST') === 'LAST' ? 'lastIndexOf' : 'indexOf', ctx.value('FIND')), lit(1)),
    examples: [ex('indexOf', b('text_indexOf', { END: 'FIRST' }, { VALUE: sh.text('hello'), FIND: sh.text('l') }), ['String("hello").indexOf("l") + 1'])],
  },
  {
    type: 'text_changeCase', kind: 'reporter', category: C, label: 'change case',
    shadows: { TEXT: sh.text('abc') },
    requiredInputs: ['TEXT'],
    toAst: (ctx) => {
      const c = ctx.field('CASE', 'UPPERCASE');
      const t = S(ctx.value('TEXT'));
      if (c === 'TITLECASE') return vexCall('titleCase', t);
      return method(t, c === 'LOWERCASE' ? 'toLowerCase' : 'toUpperCase');
    },
    examples: [ex('upper', b('text_changeCase', { CASE: 'UPPERCASE' }, { TEXT: sh.text('abc') }), ['String("abc").toUpperCase()'])],
  },
  {
    type: 'text_trim', kind: 'reporter', category: C, label: 'trim spaces',
    shadows: { TEXT: sh.text(' abc ') },
    requiredInputs: ['TEXT'],
    toAst: (ctx) => {
      const m = ctx.field('MODE', 'BOTH');
      return method(S(ctx.value('TEXT')), m === 'LEFT' ? 'trimStart' : m === 'RIGHT' ? 'trimEnd' : 'trim');
    },
    examples: [ex('trim', b('text_trim', { MODE: 'BOTH' }, { TEXT: sh.text(' a ') }), ['String(" a ").trim()'])],
  },
  {
    type: 'text_replace', kind: 'reporter', category: C, label: 'replace in text',
    shadows: { FROM: sh.text('a'), TO: sh.text('b'), TEXT: sh.text('banana') },
    requiredInputs: ['FROM', 'TO', 'TEXT'],
    toAst: (ctx) => method(S(ctx.value('TEXT')), 'replaceAll', ctx.value('FROM'), ctx.value('TO')),
    examples: [ex('replace', b('text_replace', {}, { FROM: sh.text('a'), TO: sh.text('b'), TEXT: sh.text('banana') }), ['String("banana").replaceAll("a", "b")'])],
  },
  {
    type: 'text_reverse', kind: 'reporter', category: C, label: 'reverse text',
    shadows: { TEXT: sh.text('abc') },
    requiredInputs: ['TEXT'],
    toAst: (ctx) => method(method(method(S(ctx.value('TEXT')), 'split', lit('')), 'reverse'), 'join', lit('')),
    examples: [ex('reverse', b('text_reverse', {}, { TEXT: sh.text('abc') }), ['String("abc").split("").reverse().join("")'])],
  },
  {
    type: 'vex_text_contains', kind: 'reporter', category: C, label: 'text contains',
    definition: def('reporter', C, '%1 contains %2', [v('TEXT'), v('PART')], { output: 'Boolean' }),
    shadows: { TEXT: sh.text('hello world'), PART: sh.text('world') },
    toAst: (ctx) => method(S(ctx.value('TEXT')), 'includes', ctx.value('PART')),
    examples: [ex('contains', b('vex_text_contains', {}, { TEXT: sh.text('ab'), PART: sh.text('b') }), ['String("ab").includes("b")'])],
  },
  {
    type: 'vex_text_starts', kind: 'reporter', category: C, label: 'text starts/ends with',
    definition: def('reporter', C, '%1 %2 %3', [v('TEXT'), { type: 'field_dropdown', name: 'MODE', options: [['starts with', 'startsWith'], ['ends with', 'endsWith']] }, v('PART')], { output: 'Boolean' }),
    shadows: { TEXT: sh.text('!hello'), PART: sh.text('!') },
    toAst: (ctx) => method(S(ctx.value('TEXT')), ctx.field('MODE', 'startsWith'), ctx.value('PART')),
    examples: [ex('starts', b('vex_text_starts', { MODE: 'startsWith' }, { TEXT: sh.text('!a'), PART: sh.text('!') }), ['String("!a").startsWith("!")'])],
  },
  {
    type: 'vex_text_split', kind: 'reporter', category: C, label: 'split text',
    definition: def('reporter', C, 'split %1 by %2', [v('TEXT'), v('SEP')], { output: 'Array' }),
    shadows: { TEXT: sh.text('a,b,c'), SEP: sh.text(',') },
    toAst: (ctx) => method(S(ctx.value('TEXT')), 'split', ctx.value('SEP')),
    examples: [ex('split', b('vex_text_split', {}, { TEXT: sh.text('a,b'), SEP: sh.text(',') }), ['String("a,b").split(",")'])],
  },
  {
    type: 'vex_to_text', kind: 'reporter', category: C, label: 'convert to text',
    definition: def('reporter', C, '%1 as text', [v('X')], { output: 'String' }),
    shadows: { X: sh.num(5) },
    toAst: (ctx) => S(ctx.value('X')),
    examples: [ex('to text', b('vex_to_text', {}, { X: sh.num(5) }), ['String(5)'])],
  },
  {
    type: 'vex_substring', kind: 'reporter', category: C, label: 'part of text',
    definition: def('reporter', C, 'letters %1 to %2 of %3', [v('FROM'), v('TO'), v('TEXT')], { output: 'String', tooltip: 'Letter 1 is the first letter' }),
    shadows: { FROM: sh.num(1), TO: sh.num(3), TEXT: sh.text('hello') },
    toAst: (ctx) => vexCall('substring', ctx.value('TEXT'), ctx.value('FROM'), ctx.value('TO')),
    examples: [ex('substring', b('vex_substring', {}, { FROM: sh.num(1), TO: sh.num(3), TEXT: sh.text('hello') }), ['vex.substring("hello", 1, 3)'])],
  },
];

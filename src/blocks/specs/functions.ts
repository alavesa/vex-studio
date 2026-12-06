import type { BlockSpec } from '../../compiler/registry';
import { id, awaitCall, ret, type Stmt } from '../../compiler/ast';
import { Scope } from '../../compiler/context';
import { b, sh, ex } from '../define';

const C = 'functions' as const;

interface DefState { params?: { name: string; id: string }[]; hasStatements?: boolean }
interface CallState { name?: string; params?: string[] }

function functionName(ctx: { gen: { names: { get(k: string, n: string): string } } }, name: string): string {
  return ctx.gen.names.get(`proc:${name}`, name || 'myFunction');
}

function buildFunction(ctx: Parameters<BlockSpec['toAst']>[0], withReturn: boolean): Stmt {
  const st = ctx.extraState as DefState;
  const params = st.params ?? [];
  const scope = new Scope('function');
  const paramIds = params.map((p) => {
    const ident = ctx.gen.names.get(p.id, p.name);
    scope.bind(p.name, id(ident));
    // Context-style names (e.g. a parameter called "player") are usable by context blocks.
    scope.bind(p.name.trim().toLowerCase(), id(ident));
    return ident;
  });
  const body = ctx.statementsWith('STACK', scope);
  if (withReturn) {
    const input = ctx.block.inputs?.RETURN;
    const retBlock = input?.block ?? input?.shadow;
    if (retBlock) body.push(ret(ctx.gen.expression(retBlock, scope)));
  }
  return { kind: 'function', name: functionName(ctx, ctx.field('NAME', 'myFunction')), params: paramIds, body, async: true };
}

function callArgs(ctx: Parameters<BlockSpec['toAst']>[0]) {
  const st = ctx.extraState as CallState;
  const n = st.params?.length ?? 0;
  const args = [];
  for (let i = 0; i < n; i++) args.push(ctx.value(`ARG${i}`));
  return { name: functionName(ctx, st.name ?? 'myFunction'), args };
}

const P = { id: 'var_who', name: 'who' };

export const functionSpecs: BlockSpec[] = [
  {
    type: 'procedures_defnoreturn', kind: 'statement', category: C, label: 'define function',
    inToolbox: false,
    toAst: (ctx) => buildFunction(ctx, false),
    examples: [
      ex('define with param', b('procedures_defnoreturn', { NAME: 'greet player' }, { STACK: b('vex_send_message', {}, { TEXT: sh.text('hi'), P: b('variables_get', { VAR: P }) }) }, { extraState: { params: [P] } }),
        ['async function greet_player(who) {', 'who.sendMessage("hi")']),
      ex('param named player works with context blocks', b('procedures_defnoreturn', { NAME: 'hello' }, { STACK: b('vex_send_message', {}, { TEXT: sh.text('hi'), P: sh.player() }) }, { extraState: { params: [{ id: 'var_pl', name: 'player' }] } }),
        ['async function hello(player_) {', 'player_.sendMessage("hi")']),
    ],
  },
  {
    type: 'procedures_defreturn', kind: 'statement', category: C, label: 'define function with result',
    inToolbox: false,
    toAst: (ctx) => buildFunction(ctx, true),
    examples: [ex('define return', b('procedures_defreturn', { NAME: 'double' }, { RETURN: sh.num(2) }, { extraState: { params: [] } }), ['async function double() {', 'return 2;'])],
  },
  {
    type: 'procedures_callnoreturn', kind: 'statement', category: C, label: 'call function',
    inToolbox: false,
    toAst: (ctx) => {
      const { name, args } = callArgs(ctx);
      return { kind: 'expr', expr: awaitCall(id(name), ...args) };
    },
    examples: [ex('call', b('procedures_callnoreturn', {}, { ARG0: sh.player() }, { extraState: { name: 'greet player', params: ['who'] } }), ['await greet_player(player)'], ['player'])],
  },
  {
    type: 'procedures_callreturn', kind: 'reporter', category: C, label: 'call function (value)',
    inToolbox: false,
    toAst: (ctx) => {
      const { name, args } = callArgs(ctx);
      return awaitCall(id(name), ...args);
    },
    examples: [ex('call value', b('procedures_callreturn', {}, {}, { extraState: { name: 'double', params: [] } }), ['await double()'])],
  },
  {
    type: 'procedures_ifreturn', kind: 'statement', category: C, label: 'if return',
    inToolbox: false,
    requiredInputs: ['CONDITION'],
    toAst: (ctx) => {
      const st = ctx.extraState;
      const hasValue = typeof st === 'string' ? /value="1"/.test(st) : Boolean((st as { value?: number }).value) || ctx.hasValue('VALUE');
      return { kind: 'if', branches: [{ test: ctx.value('CONDITION'), body: [ret(hasValue ? ctx.value('VALUE') : undefined)] }] };
    },
    examples: [ex('if return', b('procedures_ifreturn', {}, { CONDITION: sh.bool(true), VALUE: sh.num(1) }, { extraState: { value: 1 } }), ['if (true) {', 'return 1;'])],
  },
];

import type { BlockSpec } from '../../compiler/registry';
import { member, vexCall, lit, exprStmt, binary } from '../../compiler/ast';
import { normalizeMcId } from '../../compiler/context';
import { def, v, b, sh, ex } from '../define';

const C = 'blocks' as const;

export const blockSpecs: BlockSpec[] = [
  {
    type: 'vex_material', kind: 'reporter', category: C, label: 'block / item type',
    definition: def('reporter', C, '%1', [{ type: 'field_input', name: 'MATERIAL', text: 'STONE' }], { output: 'String', tooltip: 'A block or item type, e.g. DIAMOND_SWORD (searchable picker arrives in Phase 2)' }),
    toAst: (ctx) => lit(normalizeMcId(ctx.field('MATERIAL', 'STONE'))),
    examples: [
      ex('normalizes id', sh.material('minecraft:diamond sword'), ['"DIAMOND_SWORD"']),
      ex('already enum', sh.material('GRASS_BLOCK'), ['"GRASS_BLOCK"']),
    ],
  },
  {
    type: 'vex_ctx_block', kind: 'reporter', category: C, label: 'block',
    definition: def('reporter', C, 'block', [], { output: 'Block', tooltip: 'The block of the current event (break, place, right-click)' }),
    toAst: (ctx) => ctx.context('block', 'Use this inside "when player breaks/places/right-clicks a block"'),
    examples: [ex('block', b('vex_ctx_block'), ['block'], ['block'])],
  },
  {
    type: 'vex_set_block', kind: 'statement', category: C, label: 'set block',
    definition: def('statement', C, 'set block at %1 to %2', [v('LOC', 'Location'), v('MATERIAL')]),
    shadows: { LOC: sh.location(), MATERIAL: sh.material('STONE') },
    toAst: (ctx) => exprStmt(vexCall('setBlock', ctx.value('LOC'), ctx.mcId('MATERIAL'))),
    examples: [
      ex('set block', b('vex_set_block', {}, { LOC: sh.location(1, 2, 3), MATERIAL: sh.material('gold_block') }), ['vex.setBlock(vex.loc("world", 1, 2, 3), "GOLD_BLOCK")']),
      ex('dynamic material', b('vex_set_block', {}, { LOC: sh.location(), MATERIAL: b('variables_get', { VAR: { id: 'v1', name: 'mat' } }) }), ['vex.setBlock(vex.loc("world", 0, 64, 0), vex.id(mat))']),
    ],
  },
  {
    type: 'vex_block_at', kind: 'reporter', category: C, label: 'block at location',
    definition: def('reporter', C, 'block at %1', [v('LOC', 'Location')], { output: 'Block' }),
    shadows: { LOC: sh.location() },
    toAst: (ctx) => vexCall('blockAt', ctx.value('LOC')),
    examples: [ex('block at', b('vex_block_at', {}, { LOC: sh.playerLocation() }), ['vex.blockAt(player.location)'], ['player'])],
  },
  {
    type: 'vex_block_type', kind: 'reporter', category: C, label: 'type of block',
    definition: def('reporter', C, 'type of %1', [v('BLOCK', 'Block')], { output: 'String' }),
    shadows: { BLOCK: sh.block() },
    toAst: (ctx) => member(ctx.value('BLOCK'), 'type'),
    examples: [ex('type', b('vex_block_type', {}, { BLOCK: sh.block() }), ['block.type'], ['block'])],
  },
  {
    type: 'vex_block_location', kind: 'reporter', category: C, label: 'location of block',
    definition: def('reporter', C, 'location of %1', [v('BLOCK', 'Block')], { output: 'Location' }),
    shadows: { BLOCK: sh.block() },
    toAst: (ctx) => member(ctx.value('BLOCK'), 'location'),
    examples: [ex('loc', b('vex_block_location', {}, { BLOCK: sh.block() }), ['block.location'], ['block'])],
  },
  {
    type: 'vex_block_is', kind: 'reporter', category: C, label: 'block is type',
    definition: def('reporter', C, '%1 is %2', [v('BLOCK', 'Block'), v('MATERIAL')], { output: 'Boolean' }),
    shadows: { BLOCK: sh.block(), MATERIAL: sh.material('DIAMOND_ORE') },
    toAst: (ctx) => binary('===', member(ctx.value('BLOCK'), 'type'), ctx.mcId('MATERIAL')),
    examples: [ex('is', b('vex_block_is', {}, { BLOCK: sh.block(), MATERIAL: sh.material('diamond_ore') }), ['block.type === "DIAMOND_ORE"'], ['block'])],
  },
  {
    type: 'vex_block_break_naturally', kind: 'statement', category: C, label: 'break block naturally',
    definition: def('statement', C, 'break %1 naturally (drops items)', [v('BLOCK', 'Block')]),
    shadows: { BLOCK: sh.block() },
    toAst: (ctx) => exprStmt({ kind: 'call', callee: member(ctx.value('BLOCK'), 'breakNaturally'), args: [] }),
    examples: [ex('break', b('vex_block_break_naturally', {}, { BLOCK: sh.block() }), ['block.breakNaturally()'], ['block'])],
  },
  {
    type: 'vex_fill', kind: 'statement', category: C, label: 'fill region',
    definition: def('statement', C, 'fill from %1 to %2 with %3', [v('A', 'Location'), v('B', 'Location'), v('MATERIAL')], { tooltip: 'Fills a box between two corners (max 32768 blocks)' }),
    shadows: { A: sh.location(0, 64, 0), B: sh.location(5, 68, 5), MATERIAL: sh.material('STONE') },
    toAst: (ctx) => exprStmt(vexCall('fill', ctx.value('A'), ctx.value('B'), ctx.mcId('MATERIAL'))),
    examples: [ex('fill', b('vex_fill', {}, { A: sh.location(0, 64, 0), B: sh.location(5, 68, 5), MATERIAL: sh.material('glass') }), ['vex.fill(vex.loc("world", 0, 64, 0), vex.loc("world", 5, 68, 5), "GLASS")'])],
  },
];

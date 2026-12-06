import type { BlockSpec } from '../../compiler/registry';
import { member, vexCall, lit, exprStmt, method } from '../../compiler/ast';
import { normalizeMcId } from '../../compiler/context';
import { def, v, b, sh, ex } from '../define';

const C = 'entities' as const;

export const entitySpecs: BlockSpec[] = [
  {
    type: 'vex_entity_type', kind: 'reporter', category: C, label: 'entity type',
    definition: def('reporter', C, 'entity type %1', [{ type: 'field_mc_id', name: 'ENTITY', kind: 'entity', value: 'ZOMBIE' }], { output: 'String', tooltip: 'An entity type. Click to search.' }),
    toAst: (ctx) => lit(normalizeMcId(ctx.field('ENTITY', 'ZOMBIE'))),
    examples: [ex('type', sh.entityType('minecraft:iron_golem'), ['"IRON_GOLEM"'])],
  },
  {
    type: 'vex_ctx_entity', kind: 'reporter', category: C, label: 'entity',
    definition: def('reporter', C, 'entity', [], { output: 'Entity', tooltip: 'The entity of the current event' }),
    toAst: (ctx) => ctx.context('entity', 'Use this inside "when an entity dies"'),
    examples: [ex('entity', b('vex_ctx_entity'), ['entity'], ['entity'])],
  },
  {
    type: 'vex_ctx_killer', kind: 'reporter', category: C, label: 'killer',
    definition: def('reporter', C, 'killer', [], { output: 'Player', tooltip: 'The player who killed the entity (or nothing)' }),
    toAst: (ctx) => ctx.context('killer', 'Use this inside "when an entity dies"'),
    examples: [ex('killer', b('vex_ctx_killer'), ['killer'], ['killer'])],
  },
  {
    type: 'vex_spawn_entity', kind: 'statement', category: C, label: 'spawn entity',
    definition: def('statement', C, 'spawn %1 at %2', [v('ENTITY'), v('LOC', 'Location')]),
    shadows: { ENTITY: sh.entityType('ZOMBIE'), LOC: sh.playerLocation() },
    toAst: (ctx) => exprStmt(vexCall('spawn', ctx.mcId('ENTITY'), ctx.value('LOC'))),
    examples: [ex('spawn', b('vex_spawn_entity', {}, { ENTITY: sh.entityType('zombie'), LOC: sh.playerLocation() }), ['vex.spawn("ZOMBIE", player.location)'], ['player'])],
  },
  {
    type: 'vex_spawn_entity_reporter', kind: 'reporter', category: C, label: 'spawn entity (returns it)',
    definition: def('reporter', C, 'spawn %1 at %2', [v('ENTITY'), v('LOC', 'Location')], { output: 'Entity', tooltip: 'Spawns and gives you the new entity' }),
    shadows: { ENTITY: sh.entityType('ZOMBIE'), LOC: sh.playerLocation() },
    toAst: (ctx) => vexCall('spawn', ctx.mcId('ENTITY'), ctx.value('LOC')),
    examples: [ex('spawn value', b('vex_spawn_entity_reporter', {}, { ENTITY: sh.entityType('cow'), LOC: sh.playerLocation() }), ['vex.spawn("COW", player.location)'], ['player'])],
  },
  {
    type: 'vex_entity_type_of', kind: 'reporter', category: C, label: 'type of entity',
    definition: def('reporter', C, 'type of %1', [v('E', 'Entity')], { output: 'String' }),
    shadows: { E: sh.entity() },
    toAst: (ctx) => member(ctx.value('E'), 'type'),
    examples: [ex('type of', b('vex_entity_type_of', {}, { E: sh.entity() }), ['entity.type'], ['entity'])],
  },
  {
    type: 'vex_entity_location', kind: 'reporter', category: C, label: 'location of entity',
    definition: def('reporter', C, 'location of %1', [v('E', 'Entity')], { output: 'Location' }),
    shadows: { E: sh.entity() },
    toAst: (ctx) => member(ctx.value('E'), 'location'),
    examples: [ex('loc', b('vex_entity_location', {}, { E: sh.entity() }), ['entity.location'], ['entity'])],
  },
  {
    type: 'vex_entity_set_name', kind: 'statement', category: C, label: 'set entity name',
    definition: def('statement', C, 'set name of %1 to %2', [v('E', 'Entity'), v('NAME')]),
    shadows: { E: sh.entity(), NAME: sh.text('&cBoss') },
    toAst: (ctx) => exprStmt(method(ctx.value('E'), 'setName', ctx.value('NAME'))),
    examples: [ex('name', b('vex_entity_set_name', {}, { E: sh.entity(), NAME: sh.text('Bob') }), ['entity.setName("Bob")'], ['entity'])],
  },
  {
    type: 'vex_entity_remove', kind: 'statement', category: C, label: 'remove entity',
    definition: def('statement', C, 'remove %1', [v('E', 'Entity')]),
    shadows: { E: sh.entity() },
    toAst: (ctx) => exprStmt(method(ctx.value('E'), 'remove')),
    examples: [ex('remove', b('vex_entity_remove', {}, { E: sh.entity() }), ['entity.remove()'], ['entity'])],
  },
  {
    type: 'vex_entity_damage', kind: 'statement', category: C, label: 'damage entity',
    definition: def('statement', C, 'damage %1 by %2 hearts', [v('E', 'Entity'), v('N')]),
    shadows: { E: sh.entity(), N: sh.num(1) },
    toAst: (ctx) => exprStmt(method(ctx.value('E'), 'damage', ctx.value('N'))),
    examples: [ex('damage', b('vex_entity_damage', {}, { E: sh.entity(), N: sh.num(2) }), ['entity.damage(2)'], ['entity'])],
  },
  {
    type: 'vex_entity_teleport', kind: 'statement', category: C, label: 'teleport entity',
    definition: def('statement', C, 'teleport %1 to %2', [v('E', 'Entity'), v('LOC', 'Location')]),
    shadows: { E: sh.entity(), LOC: sh.playerLocation() },
    toAst: (ctx) => exprStmt(method(ctx.value('E'), 'teleport', ctx.value('LOC'))),
    examples: [ex('tp', b('vex_entity_teleport', {}, { E: sh.entity(), LOC: sh.playerLocation() }), ['entity.teleport(player.location)'], ['entity', 'player'])],
  },
  {
    type: 'vex_entities_near', kind: 'reporter', category: C, label: 'entities near location',
    definition: def('reporter', C, 'entities within %1 blocks of %2', [v('R'), v('LOC', 'Location')], { output: 'Array' }),
    shadows: { R: sh.num(5), LOC: sh.playerLocation() },
    toAst: (ctx) => vexCall('entitiesNear', ctx.value('LOC'), ctx.value('R')),
    examples: [ex('near', b('vex_entities_near', {}, { R: sh.num(5), LOC: sh.playerLocation() }), ['vex.entitiesNear(player.location, 5)'], ['player'])],
  },
  {
    type: 'vex_entity_is_type', kind: 'reporter', category: C, label: 'entity is type',
    definition: def('reporter', C, '%1 is a %2', [v('E', 'Entity'), v('ENTITY')], { output: 'Boolean' }),
    shadows: { E: sh.entity(), ENTITY: sh.entityType('ZOMBIE') },
    toAst: (ctx) => ({ kind: 'binary', op: '===', left: member(ctx.value('E'), 'type'), right: ctx.mcId('ENTITY') }),
    examples: [ex('is zombie', b('vex_entity_is_type', {}, { E: sh.entity(), ENTITY: sh.entityType('zombie') }), ['entity.type === "ZOMBIE"'], ['entity'])],
  },
];

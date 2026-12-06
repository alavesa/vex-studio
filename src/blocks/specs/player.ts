import type { BlockSpec } from '../../compiler/registry';
import { member, method, vexCall, lit, exprStmt } from '../../compiler/ast';
import { def, v, b, sh, ex, dd } from '../define';
import { normalizeMcId } from '../../compiler/context';

const C = 'player' as const;

export const playerSpecs: BlockSpec[] = [
  {
    type: 'vex_sound', kind: 'reporter', category: C, label: 'sound',
    definition: def('reporter', C, 'sound %1', [{ type: 'field_mc_id', name: 'SOUND', kind: 'sound', value: 'ENTITY_EXPERIENCE_ORB_PICKUP' }], { output: 'String', tooltip: 'A sound. Click to search.' }),
    toAst: (ctx) => lit(normalizeMcId(ctx.field('SOUND', 'ENTITY_EXPERIENCE_ORB_PICKUP'))),
    examples: [ex('sound id', sh.sound('block.note_block.pling'), ['"BLOCK_NOTE_BLOCK_PLING"'])],
  },
  {
    type: 'vex_effect', kind: 'reporter', category: C, label: 'potion effect',
    definition: def('reporter', C, 'effect %1', [{ type: 'field_mc_id', name: 'EFFECT', kind: 'effect', value: 'SPEED' }], { output: 'String', tooltip: 'A potion effect. Click to search.' }),
    toAst: (ctx) => lit(normalizeMcId(ctx.field('EFFECT', 'SPEED'))),
    examples: [ex('effect id', sh.effect('minecraft:jump_boost'), ['"JUMP_BOOST"'])],
  },
  {
    type: 'vex_ctx_player', kind: 'reporter', category: C, label: 'player',
    definition: def('reporter', C, 'player', [], { output: 'Player', tooltip: 'The player of the current event' }),
    toAst: (ctx) => ctx.context('player'),
    examples: [ex('player in scope', b('vex_ctx_player'), ['player'], ['player'])],
  },
  {
    type: 'vex_player_named', kind: 'reporter', category: C, label: 'player named',
    definition: def('reporter', C, 'player named %1', [v('NAME')], { output: 'Player', tooltip: 'Finds an online player by name (or nothing if offline)' }),
    shadows: { NAME: sh.text('Steve') },
    toAst: (ctx) => vexCall('player', ctx.value('NAME')),
    examples: [ex('by name', b('vex_player_named', {}, { NAME: sh.text('Steve') }), ['vex.player("Steve")'])],
  },
  {
    type: 'vex_player_name', kind: 'reporter', category: C, label: 'name of player',
    definition: def('reporter', C, 'name of %1', [v('P', 'Player')], { output: 'String' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), 'name'),
    examples: [ex('name', b('vex_player_name', {}, { P: sh.player() }), ['player.name'], ['player'])],
  },
  {
    type: 'vex_online_players', kind: 'reporter', category: C, label: 'all online players',
    definition: def('reporter', C, 'all online players', [], { output: 'Array' }),
    toAst: () => vexCall('onlinePlayers'),
    examples: [ex('online', b('vex_online_players'), ['vex.onlinePlayers()'])],
  },
  {
    type: 'vex_player_is_online', kind: 'reporter', category: C, label: 'player is online',
    definition: def('reporter', C, '%1 is online', [v('P', 'Player')], { output: 'Boolean' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => vexCall('isOnline', ctx.value('P')),
    examples: [ex('online?', b('vex_player_is_online', {}, { P: sh.player() }), ['vex.isOnline(player)'], ['player'])],
  },
  {
    type: 'vex_player_teleport', kind: 'statement', category: C, label: 'teleport player',
    definition: def('statement', C, 'teleport %1 to %2', [v('P', 'Player'), v('LOC', 'Location')]),
    shadows: { P: sh.player(), LOC: sh.location() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'teleport', ctx.value('LOC'))),
    examples: [ex('teleport', b('vex_player_teleport', {}, { P: sh.player(), LOC: sh.location(0, 64, 0) }), ['player.teleport(vex.loc("world", 0, 64, 0))'], ['player'])],
  },
  {
    type: 'vex_player_location', kind: 'reporter', category: C, label: 'location of player',
    definition: def('reporter', C, 'location of %1', [v('P', 'Player')], { output: 'Location' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), 'location'),
    examples: [ex('loc', b('vex_player_location', {}, { P: sh.player() }), ['player.location'], ['player'])],
  },
  {
    type: 'vex_player_world', kind: 'reporter', category: C, label: 'world of player',
    definition: def('reporter', C, 'world name of %1', [v('P', 'Player')], { output: 'String' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), 'world'),
    examples: [ex('world', b('vex_player_world', {}, { P: sh.player() }), ['player.world'], ['player'])],
  },
  {
    type: 'vex_player_play_sound', kind: 'statement', category: C, label: 'play sound',
    definition: def('statement', C, 'play sound %1 to %2 volume %3 pitch %4', [v('SOUND'), v('P', 'Player'), v('VOL'), v('PITCH')]),
    shadows: { SOUND: sh.sound(), P: sh.player(), VOL: sh.num(1), PITCH: sh.num(1) },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'playSound', ctx.mcId('SOUND'), ctx.value('VOL'), ctx.value('PITCH'))),
    examples: [ex('sound', b('vex_player_play_sound', {}, { SOUND: sh.sound('entity.experience_orb.pickup'), P: sh.player(), VOL: sh.num(1), PITCH: sh.num(2) }),
      ['player.playSound("ENTITY_EXPERIENCE_ORB_PICKUP", 1, 2)'], ['player'])],
  },
  {
    type: 'vex_player_effect', kind: 'statement', category: C, label: 'give potion effect',
    definition: def('statement', C, 'give %1 effect %2 for %3 seconds level %4', [v('P', 'Player'), v('EFFECT'), v('SECS'), v('LVL')]),
    shadows: { P: sh.player(), EFFECT: sh.effect('SPEED'), SECS: sh.num(10), LVL: sh.num(1) },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'addEffect', ctx.mcId('EFFECT'), ctx.value('SECS'), ctx.value('LVL'))),
    examples: [ex('effect', b('vex_player_effect', {}, { P: sh.player(), EFFECT: sh.effect('speed'), SECS: sh.num(10), LVL: sh.num(2) }), ['player.addEffect("SPEED", 10, 2)'], ['player'])],
  },
  {
    type: 'vex_player_clear_effects', kind: 'statement', category: C, label: 'clear potion effects',
    definition: def('statement', C, 'clear all effects of %1', [v('P', 'Player')]),
    shadows: { P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'clearEffects')),
    examples: [ex('clear', b('vex_player_clear_effects', {}, { P: sh.player() }), ['player.clearEffects()'], ['player'])],
  },
  {
    type: 'vex_player_has_permission', kind: 'reporter', category: C, label: 'player has permission',
    definition: def('reporter', C, '%1 has permission %2', [v('P', 'Player'), v('PERM')], { output: 'Boolean' }),
    shadows: { P: sh.player(), PERM: sh.text('myplugin.use') },
    toAst: (ctx) => method(ctx.value('P'), 'hasPermission', ctx.value('PERM')),
    examples: [ex('perm', b('vex_player_has_permission', {}, { P: sh.player(), PERM: sh.text('shop.use') }), ['player.hasPermission("shop.use")'], ['player'])],
  },
  {
    type: 'vex_player_is_op', kind: 'reporter', category: C, label: 'player is operator',
    definition: def('reporter', C, '%1 is an operator', [v('P', 'Player')], { output: 'Boolean' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), 'isOp'),
    examples: [ex('op', b('vex_player_is_op', {}, { P: sh.player() }), ['player.isOp'], ['player'])],
  },
  {
    type: 'vex_player_health', kind: 'reporter', category: C, label: 'health of player',
    definition: def('reporter', C, '%1 of %2', [dd('WHAT', [['health', 'health'], ['max health', 'maxHealth'], ['food level', 'food'], ['experience level', 'level'], ['game mode', 'gameMode']]), v('P', 'Player')], { output: null }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), ctx.field('WHAT', 'health')),
    examples: [
      ex('health', b('vex_player_health', { WHAT: 'health' }, { P: sh.player() }), ['player.health'], ['player']),
      ex('food', b('vex_player_health', { WHAT: 'food' }, { P: sh.player() }), ['player.food'], ['player']),
    ],
  },
  {
    type: 'vex_player_set_stat', kind: 'statement', category: C, label: 'set player stat',
    definition: def('statement', C, 'set %1 of %2 to %3', [dd('WHAT', [['health', 'setHealth'], ['food level', 'setFood'], ['experience level', 'setLevel']]), v('P', 'Player'), v('N')]),
    shadows: { P: sh.player(), N: sh.num(20) },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), ctx.field('WHAT', 'setHealth'), ctx.value('N'))),
    examples: [ex('set health', b('vex_player_set_stat', { WHAT: 'setHealth' }, { P: sh.player(), N: sh.num(20) }), ['player.setHealth(20)'], ['player'])],
  },
  {
    type: 'vex_player_set_gamemode', kind: 'statement', category: C, label: 'set game mode',
    definition: def('statement', C, 'set game mode of %1 to %2', [v('P', 'Player'), dd('MODE', [['survival', 'SURVIVAL'], ['creative', 'CREATIVE'], ['adventure', 'ADVENTURE'], ['spectator', 'SPECTATOR']])]),
    shadows: { P: sh.player() },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'setGameMode', lit(ctx.field('MODE', 'SURVIVAL')))),
    examples: [ex('gamemode', b('vex_player_set_gamemode', { MODE: 'CREATIVE' }, { P: sh.player() }), ['player.setGameMode("CREATIVE")'], ['player'])],
  },
  {
    type: 'vex_player_kick', kind: 'statement', category: C, label: 'kick player',
    definition: def('statement', C, 'kick %1 with reason %2', [v('P', 'Player'), v('REASON')]),
    shadows: { P: sh.player(), REASON: sh.text('Bye!') },
    toAst: (ctx) => exprStmt(method(ctx.value('P'), 'kick', ctx.value('REASON'))),
    examples: [ex('kick', b('vex_player_kick', {}, { P: sh.player(), REASON: sh.text('Bye') }), ['player.kick("Bye")'], ['player'])],
  },
  {
    type: 'vex_player_is_sneaking', kind: 'reporter', category: C, label: 'player is sneaking/flying…',
    definition: def('reporter', C, '%1 is %2', [v('P', 'Player'), dd('WHAT', [['sneaking', 'isSneaking'], ['sprinting', 'isSprinting'], ['flying', 'isFlying'], ['on the ground', 'isOnGround'], ['in water', 'isInWater']])], { output: 'Boolean' }),
    shadows: { P: sh.player() },
    toAst: (ctx) => member(ctx.value('P'), ctx.field('WHAT', 'isSneaking')),
    examples: [ex('sneaking', b('vex_player_is_sneaking', { WHAT: 'isSneaking' }, { P: sh.player() }), ['player.isSneaking'], ['player'])],
  },
];

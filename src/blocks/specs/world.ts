import type { BlockSpec } from '../../compiler/registry';
import { member, vexCall, lit, exprStmt, method } from '../../compiler/ast';
import { def, v, b, sh, ex, dd } from '../define';

const C = 'world' as const;

export const worldSpecs: BlockSpec[] = [
  {
    type: 'vex_location', kind: 'reporter', category: C, label: 'location x y z',
    definition: def('reporter', C, 'location x %1 y %2 z %3 in world %4', [v('X'), v('Y'), v('Z'), v('WORLD')], { output: 'Location' }),
    shadows: { X: sh.num(0), Y: sh.num(64), Z: sh.num(0), WORLD: sh.text('world') },
    toAst: (ctx) => vexCall('loc', ctx.value('WORLD'), ctx.value('X'), ctx.value('Y'), ctx.value('Z')),
    examples: [ex('loc', sh.location(1, 2, 3, 'nether'), ['vex.loc("nether", 1, 2, 3)'])],
  },
  {
    type: 'vex_loc_coord', kind: 'reporter', category: C, label: 'coordinate of location',
    definition: def('reporter', C, '%1 of %2', [dd('AXIS', [['x', 'x'], ['y', 'y'], ['z', 'z'], ['world name', 'world']]), v('LOC', 'Location')], { output: null }),
    shadows: { LOC: sh.playerLocation() },
    toAst: (ctx) => member(ctx.value('LOC'), ctx.field('AXIS', 'x')),
    examples: [ex('x', b('vex_loc_coord', { AXIS: 'x' }, { LOC: sh.playerLocation() }), ['player.location.x'], ['player'])],
  },
  {
    type: 'vex_loc_offset', kind: 'reporter', category: C, label: 'location offset',
    definition: def('reporter', C, '%1 moved by x %2 y %3 z %4', [v('LOC', 'Location'), v('DX'), v('DY'), v('DZ')], { output: 'Location' }),
    shadows: { LOC: sh.playerLocation(), DX: sh.num(0), DY: sh.num(1), DZ: sh.num(0) },
    toAst: (ctx) => method(ctx.value('LOC'), 'add', ctx.value('DX'), ctx.value('DY'), ctx.value('DZ')),
    examples: [ex('offset', b('vex_loc_offset', {}, { LOC: sh.playerLocation(), DX: sh.num(0), DY: sh.num(1), DZ: sh.num(0) }), ['player.location.add(0, 1, 0)'], ['player'])],
  },
  {
    type: 'vex_loc_distance', kind: 'reporter', category: C, label: 'distance between',
    definition: def('reporter', C, 'distance from %1 to %2', [v('A', 'Location'), v('B', 'Location')], { output: 'Number' }),
    shadows: { A: sh.playerLocation(), B: sh.location() },
    toAst: (ctx) => method(ctx.value('A'), 'distance', ctx.value('B')),
    examples: [ex('dist', b('vex_loc_distance', {}, { A: sh.playerLocation(), B: sh.location(0, 64, 0) }), ['player.location.distance(vex.loc("world", 0, 64, 0))'], ['player'])],
  },
  {
    type: 'vex_set_time', kind: 'statement', category: C, label: 'set world time',
    definition: def('statement', C, 'set time in world %1 to %2', [v('WORLD'), v('TIME')], { tooltip: '0 = sunrise, 6000 = noon, 13000 = night, 18000 = midnight' }),
    shadows: { WORLD: sh.text('world'), TIME: b('vex_time_preset', { TIME: '1000' }) },
    toAst: (ctx) => exprStmt(method(vexCall('world', ctx.value('WORLD')), 'setTime', ctx.value('TIME'))),
    examples: [ex('time', b('vex_set_time', {}, { WORLD: sh.text('world'), TIME: b('vex_time_preset', { TIME: '6000' }) }), ['vex.world("world").setTime(6000)'])],
  },
  {
    type: 'vex_time_preset', kind: 'reporter', category: C, label: 'time of day',
    definition: def('reporter', C, '%1', [dd('TIME', [['day', '1000'], ['noon', '6000'], ['sunset', '12000'], ['night', '13000'], ['midnight', '18000'], ['sunrise', '23000']])], { output: 'Number' }),
    toAst: (ctx) => lit(ctx.fieldNumber('TIME', 1000)),
    examples: [ex('noon', b('vex_time_preset', { TIME: '6000' }), ['6000'])],
  },
  {
    type: 'vex_set_weather', kind: 'statement', category: C, label: 'set weather',
    definition: def('statement', C, 'set weather in world %1 to %2', [v('WORLD'), dd('WEATHER', [['clear', 'CLEAR'], ['rain', 'RAIN'], ['thunder', 'THUNDER']])]),
    shadows: { WORLD: sh.text('world') },
    toAst: (ctx) => exprStmt(method(vexCall('world', ctx.value('WORLD')), 'setWeather', lit(ctx.field('WEATHER', 'CLEAR')))),
    examples: [ex('rain', b('vex_set_weather', { WEATHER: 'RAIN' }, { WORLD: sh.text('world') }), ['vex.world("world").setWeather("RAIN")'])],
  },
  {
    type: 'vex_world_time', kind: 'reporter', category: C, label: 'time in world',
    definition: def('reporter', C, 'time in world %1', [v('WORLD')], { output: 'Number' }),
    shadows: { WORLD: sh.text('world') },
    toAst: (ctx) => member(vexCall('world', ctx.value('WORLD')), 'time'),
    examples: [ex('time', b('vex_world_time', {}, { WORLD: sh.text('world') }), ['vex.world("world").time'])],
  },
  {
    type: 'vex_strike_lightning', kind: 'statement', category: C, label: 'strike lightning',
    definition: def('statement', C, 'strike lightning at %1 %2', [v('LOC', 'Location'), dd('DAMAGE', [['(real)', 'REAL'], ['(effect only)', 'EFFECT']])]),
    shadows: { LOC: sh.playerLocation() },
    toAst: (ctx) => exprStmt(vexCall('strikeLightning', ctx.value('LOC'), lit(ctx.field('DAMAGE', 'REAL') === 'EFFECT'))),
    examples: [ex('lightning', b('vex_strike_lightning', { DAMAGE: 'EFFECT' }, { LOC: sh.playerLocation() }), ['vex.strikeLightning(player.location, true)'], ['player'])],
  },
  {
    type: 'vex_explosion', kind: 'statement', category: C, label: 'create explosion',
    definition: def('statement', C, 'create explosion at %1 power %2 %3', [v('LOC', 'Location'), v('POWER'), dd('BREAK', [['breaking blocks', 'BREAK'], ['without breaking blocks', 'SAFE']])]),
    shadows: { LOC: sh.playerLocation(), POWER: sh.num(4) },
    toAst: (ctx) => exprStmt(vexCall('explode', ctx.value('LOC'), ctx.value('POWER'), lit(ctx.field('BREAK', 'BREAK') === 'BREAK'))),
    examples: [ex('boom', b('vex_explosion', { BREAK: 'SAFE' }, { LOC: sh.playerLocation(), POWER: sh.num(4) }), ['vex.explode(player.location, 4, false)'], ['player'])],
  },
  {
    type: 'vex_particle', kind: 'reporter', category: C, label: 'particle',
    definition: def('reporter', C, 'particle %1', [{ type: 'field_mc_id', name: 'PARTICLE', kind: 'particle', value: 'FLAME' }], { output: 'String', tooltip: 'A particle type. Click to search.' }),
    toAst: (ctx) => lit(ctx.field('PARTICLE', 'FLAME')),
    examples: [ex('particle', sh.particle('heart'), ['"heart"'])],
  },
  {
    type: 'vex_spawn_particles', kind: 'statement', category: C, label: 'spawn particles',
    definition: def('statement', C, 'spawn %1 × %2 at %3', [v('PARTICLE'), v('COUNT'), v('LOC', 'Location')]),
    shadows: { PARTICLE: sh.particle('FLAME'), COUNT: sh.num(10), LOC: sh.playerLocation() },
    toAst: (ctx) => exprStmt(vexCall('particles', ctx.mcId('PARTICLE'), ctx.value('LOC'), ctx.value('COUNT'))),
    examples: [ex('particles', b('vex_spawn_particles', {}, { PARTICLE: sh.particle('heart'), COUNT: sh.num(5), LOC: sh.playerLocation() }), ['vex.particles("HEART", player.location, 5)'], ['player'])],
  },
];

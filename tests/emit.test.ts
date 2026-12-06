import { describe, it, expect } from 'vitest';
import { emitExpression, emitStatements } from '../src/compiler/emit';
import { lit, id, binary, template, call, member, neg } from '../src/compiler/ast';
import { sanitizeIdentifier, NameTable } from '../src/compiler/names';
import { normalizeMcId } from '../src/compiler/context';

describe('emitter', () => {
  it('escapes strings and templates', () => {
    expect(emitExpression(lit('a"b\n'))).toBe('"a\\"b\\n"');
    expect(emitExpression(template('x`${', id('y')))).toBe('`x\\`\\${${y}`');
  });
  it('parenthesizes negative numbers and binary ops', () => {
    expect(emitExpression(call(member(lit(-1), 'toFixed')))).toBe('((-1)).toFixed()');
    expect(emitExpression(binary('*', binary('+', lit(1), lit(2)), lit(3)))).toBe('((1 + 2) * 3)');
    expect(emitExpression(neg(id('x')))).toBe('-x');
  });
  it('nests loop counters', () => {
    const out = emitStatements([{ kind: 'for-count', times: lit(2), body: [{ kind: 'for-count', times: lit(3), body: [] }] }]);
    expect(out).toContain('for (let i = 0; i < 2; i++)');
    expect(out).toContain('for (let i1 = 0; i1 < 3; i1++)');
  });
});

describe('names', () => {
  it('sanitizes identifiers', () => {
    expect(sanitizeIdentifier('join count')).toBe('join_count');
    expect(sanitizeIdentifier('2fast')).toBe('_2fast');
    expect(sanitizeIdentifier('player')).toBe('player_');
    expect(sanitizeIdentifier('ÄÖ ok')).toBe('AO_ok');
    expect(sanitizeIdentifier('')).toBe('v');
  });
  it('keeps identifiers unique and stable per key', () => {
    const t = new NameTable();
    expect(t.get('a', 'x y')).toBe('x_y');
    expect(t.get('b', 'x_y')).toBe('x_y_2');
    expect(t.get('a', 'x y')).toBe('x_y');
  });
});

describe('normalizeMcId', () => {
  it('converts to Bukkit enum form', () => {
    expect(normalizeMcId('minecraft:diamond_sword')).toBe('DIAMOND_SWORD');
    expect(normalizeMcId(' grass block ')).toBe('GRASS_BLOCK');
    expect(normalizeMcId('entity.experience_orb.pickup')).toBe('ENTITY_EXPERIENCE_ORB_PICKUP');
  });
});

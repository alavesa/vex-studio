/**
 * Terse helpers for writing block specs.
 */
import type { CategoryId, BlockKind, BlockExample } from '../compiler/registry';
import type { SerializedBlock } from '../compiler/serialized';
import { blockStyleName } from './categories';

export type Check = 'Player' | 'Location' | 'Item' | 'Entity' | 'Block' | 'Number' | 'String' | 'Boolean' | 'Array';

/* ---- Blockly JSON arg builders ---- */
export const v = (name: string, check?: Check | Check[]) => ({ type: 'input_value', name, ...(check ? { check } : {}) });
export const txt = (name: string, text = '') => ({ type: 'field_input', name, text });
export const num = (name: string, value = 0, min?: number, max?: number) => ({ type: 'field_number', name, value, ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) });
export const dd = (name: string, options: [string, string][]) => ({ type: 'field_dropdown', name, options });
export const stmt = (name: string) => ({ type: 'input_statement', name });
export const dummy = () => ({ type: 'input_dummy' });

export interface DefOptions {
  output?: Check | Check[] | null;
  tooltip?: string;
  inputsInline?: boolean;
  /** Additional message/args rows: [message1, args1], ... */
  rows?: [string, unknown[]][];
}

/** Build a Blockly JSON definition. Hats get an implicit `DO` statement input. */
export function def(kind: BlockKind, category: CategoryId, message0: string, args0: unknown[] = [], opts: DefOptions = {}): Record<string, unknown> {
  const d: Record<string, unknown> = {
    message0,
    args0,
    style: blockStyleName(category),
    tooltip: opts.tooltip ?? '',
    inputsInline: opts.inputsInline ?? true,
  };
  let row = 1;
  for (const [m, a] of opts.rows ?? []) {
    d[`message${row}`] = m;
    d[`args${row}`] = a;
    row++;
  }
  if (kind === 'hat') {
    d[`message${row}`] = '%1';
    d[`args${row}`] = [stmt('DO')];
    d.nextStatement = null;
    // No previousStatement: a top-level "hat" start block.
    delete d.nextStatement;
  } else if (kind === 'statement') {
    d.previousStatement = null;
    d.nextStatement = null;
  } else {
    d.output = opts.output === undefined ? null : opts.output;
  }
  return d;
}

/* ---- serialized block builders (for examples & palette shadows) ---- */

export function b(type: string, fields: Record<string, unknown> = {}, inputs: Record<string, SerializedBlock> = {}, extra: Partial<SerializedBlock> = {}): SerializedBlock {
  const block: SerializedBlock = { type, ...extra };
  if (Object.keys(fields).length) block.fields = fields;
  if (Object.keys(inputs).length) {
    block.inputs = {};
    for (const [k, val] of Object.entries(inputs)) block.inputs[k] = { block: val };
  }
  return block;
}

/** Chain statement blocks: next(a, b, c) → a → b → c. */
export function next(...blocks: SerializedBlock[]): SerializedBlock {
  for (let i = 0; i < blocks.length - 1; i++) blocks[i].next = { block: blocks[i + 1] };
  return blocks[0];
}

export const sh = {
  text: (s = ''): SerializedBlock => ({ type: 'text', fields: { TEXT: s } }),
  num: (n = 0): SerializedBlock => ({ type: 'math_number', fields: { NUM: n } }),
  bool: (v = true): SerializedBlock => ({ type: 'logic_boolean', fields: { BOOL: v ? 'TRUE' : 'FALSE' } }),
  player: (): SerializedBlock => ({ type: 'vex_ctx_player' }),
  block: (): SerializedBlock => ({ type: 'vex_ctx_block' }),
  entity: (): SerializedBlock => ({ type: 'vex_ctx_entity' }),
  material: (s = 'STONE'): SerializedBlock => ({ type: 'vex_material', fields: { MATERIAL: s } }),
  entityType: (s = 'ZOMBIE'): SerializedBlock => ({ type: 'vex_entity_type', fields: { ENTITY: s } }),
  sound: (s = 'ENTITY_EXPERIENCE_ORB_PICKUP'): SerializedBlock => ({ type: 'vex_sound', fields: { SOUND: s } }),
  effect: (s = 'SPEED'): SerializedBlock => ({ type: 'vex_effect', fields: { EFFECT: s } }),
  particle: (s = 'FLAME'): SerializedBlock => ({ type: 'vex_particle', fields: { PARTICLE: s } }),
  menu: (s = 'Main'): SerializedBlock => ({ type: 'vex_menu_name', fields: { MENU: s } }),
  item: (mat = 'DIAMOND', n = 1): SerializedBlock => ({
    type: 'vex_item',
    inputs: { MATERIAL: { shadow: { type: 'vex_material', fields: { MATERIAL: mat } } }, AMOUNT: { shadow: { type: 'math_number', fields: { NUM: n } } } },
  }),
  location: (x = 0, y = 64, z = 0, world = 'world'): SerializedBlock => ({
    type: 'vex_location',
    inputs: {
      X: { shadow: { type: 'math_number', fields: { NUM: x } } },
      Y: { shadow: { type: 'math_number', fields: { NUM: y } } },
      Z: { shadow: { type: 'math_number', fields: { NUM: z } } },
      WORLD: { shadow: { type: 'text', fields: { TEXT: world } } },
    },
  }),
  playerLocation: (): SerializedBlock => ({ type: 'vex_player_location', inputs: { P: { shadow: { type: 'vex_ctx_player' } } } }),
};

export const ex = (name: string, block: SerializedBlock, expect: string[], scope?: string[]): BlockExample => ({ name, block, expect, scope });

import * as Blockly from 'blockly';
import { CATEGORIES, categoryStyleName } from './categories';
import { allBlockSpecs, type BlockSpec } from '../compiler/registry';
import { ensureBlocksRegistered } from './index';
import type { SerializedBlock } from '../compiler/serialized';
import { registerFieldMcId } from '../picker/FieldMcId';

/** Blockly built-ins that need a mutation to look right in the palette. */
const PALETTE_EXTRA_STATE: Record<string, unknown> = {
  text_join: { itemCount: 2 },
  lists_create_with: { itemCount: 2 },
};

let defined = false;

/** Define all custom (vex_*) blocks in Blockly. Idempotent. */
export function defineCustomBlocks(): void {
  if (defined) return;
  defined = true;
  registerFieldMcId();
  ensureBlocksRegistered();
  const defs = allBlockSpecs()
    .filter((s) => s.definition)
    .map((s) => ({ type: s.type, ...s.definition }));
  Blockly.defineBlocksWithJsonArray(defs);
}

function shadowInputs(shadows?: Record<string, SerializedBlock>) {
  if (!shadows) return undefined;
  const out: Record<string, { shadow: SerializedBlock }> = {};
  for (const [name, block] of Object.entries(shadows)) out[name] = { shadow: block };
  return out;
}

function paletteEntries(spec: BlockSpec): Blockly.utils.toolbox.BlockInfo[] {
  const base: Blockly.utils.toolbox.BlockInfo = { kind: 'block', type: spec.type };
  const inputs = shadowInputs(spec.shadows);
  if (inputs) base.inputs = inputs;
  if (PALETTE_EXTRA_STATE[spec.type]) base.extraState = PALETTE_EXTRA_STATE[spec.type];
  if (spec.type === 'controls_if') {
    return [base, { ...base, extraState: { hasElse: true } }];
  }
  return [base];
}

export function buildToolbox(): Blockly.utils.toolbox.ToolboxDefinition {
  ensureBlocksRegistered();
  const specs = allBlockSpecs();
  const contents: Blockly.utils.toolbox.ToolboxItemInfo[] = CATEGORIES.map((cat) => {
    if (cat.custom) {
      return { kind: 'category', name: cat.name, categorystyle: categoryStyleName(cat.id), custom: cat.custom } as unknown as Blockly.utils.toolbox.DynamicCategoryInfo;
    }
    return {
      kind: 'category',
      name: cat.name,
      categorystyle: categoryStyleName(cat.id),
      contents: specs.filter((s) => s.category === cat.id && s.inToolbox !== false).flatMap(paletteEntries),
    } as unknown as Blockly.utils.toolbox.StaticCategoryInfo;
  });
  return { kind: 'categoryToolbox', contents };
}

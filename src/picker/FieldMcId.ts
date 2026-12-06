/**
 * Blockly field `field_mc_id`: stores a Minecraft id in Bukkit enum form (DIAMOND_SWORD),
 * shows the display name, and opens the React McIdPicker in Blockly's DropDownDiv on click.
 *
 * JSON: { "type": "field_mc_id", "name": "MATERIAL", "kind": "material", "value": "STONE" }
 * Serialized value: plain string (same as the old field_input), so saved projects round-trip.
 */
import * as Blockly from 'blockly';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { createElement } from 'react';
import { type McKind, displayNameOf, getLoadedMcData, loadMcData, toBukkit } from './data';
import { McIdPickerPanel } from './McIdPicker';
import { useProjectStore } from '../store/projectStore';

interface FieldMcIdFromJsonConfig extends Blockly.FieldConfig {
  kind?: McKind;
  value?: string;
}

const VALID_KINDS: McKind[] = ['item', 'block', 'material', 'entity', 'effect', 'sound', 'enchantment', 'particle'];

function currentVersion(): string {
  return useProjectStore.getState().project.settings.minecraftVersion;
}

export class FieldMcId extends Blockly.Field<string> {
  override SERIALIZABLE = true;
  CURSOR = 'pointer';
  readonly kind: McKind;
  private root: Root | null = null;
  private preloaded = false;

  constructor(value?: string, kind: McKind = 'material', validator?: Blockly.FieldValidator<string>, config?: Blockly.FieldConfig) {
    super(value ?? 'STONE', validator, config);
    this.kind = VALID_KINDS.includes(kind) ? kind : 'material';
  }

  static override fromJson(options: FieldMcIdFromJsonConfig): FieldMcId {
    return new FieldMcId(options.value, options.kind, undefined, options);
  }

  /** Like dropdowns, the picker is usable on palette blocks too. */
  override isClickableInFlyout(): boolean {
    return true;
  }

  protected override doClassValidation_(newValue?: unknown): string | null {
    if (newValue === undefined || newValue === null) return null;
    const v = toBukkit(String(newValue));
    return v ? v : null;
  }

  protected override getText_(): string | null {
    const value = this.getValue();
    if (!value) return '';
    const version = currentVersion();
    const data = getLoadedMcData(version);
    if (!data && !this.preloaded) {
      this.preloaded = true;
      loadMcData(version).then(() => this.forceRerender()).catch(() => {});
    }
    return displayNameOf(this.kind, value, data);
  }

  protected override showEditor_(): void {
    const block = this.getSourceBlock() as Blockly.BlockSvg | null;
    const content = Blockly.DropDownDiv.getContentDiv();
    const host = document.createElement('div');
    host.className = 'vex-mcid-host';
    content.appendChild(host);
    const root = createRoot(host);
    this.root = root;
    // Render synchronously so DropDownDiv measures the real panel size before positioning it.
    flushSync(() => {
      root.render(
        createElement(McIdPickerPanel, {
          kind: this.kind,
          value: this.getValue() ?? '',
          onChange: (v: string) => this.setValue(v),
          onClose: () => Blockly.DropDownDiv.hideIfOwner(this as unknown as Blockly.Field),
        }),
      );
    });
    if (block) Blockly.DropDownDiv.setColour(block.getColour(), block.getColourTertiary());
    Blockly.DropDownDiv.showPositionedByField(this as unknown as Blockly.Field, () => this.disposeEditor());
    // Blockly moves focus to the dropdown container when it opens; hand it to the search box.
    setTimeout(() => host.querySelector<HTMLInputElement>('input[type=search]')?.focus(), 0);
  }

  private disposeEditor(): void {
    const root = this.root;
    this.root = null;
    // Unmount after Blockly finished its own teardown of the content div.
    if (root) setTimeout(() => root.unmount(), 0);
  }

  override dispose(): void {
    this.disposeEditor();
    super.dispose();
  }
}

let registered = false;
export function registerFieldMcId(): void {
  if (registered) return;
  registered = true;
  Blockly.fieldRegistry.register('field_mc_id', FieldMcId);
}

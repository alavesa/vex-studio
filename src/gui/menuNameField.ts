/**
 * Blockly field for `vex_menu_name`: a dropdown of the menus designed in the GUI designer,
 * which still accepts any typed name (for projects without menus or names set before design).
 */
import * as Blockly from 'blockly';
import { useProjectStore } from '../store/projectStore';

const TYPE_SENTINEL = '__vex_type_name__';

function options(this: Blockly.FieldDropdown): Blockly.MenuOption[] {
  const current = String(this.getValue() ?? '') || 'Main';
  const names = useProjectStore.getState().project.menus.map((m) => m.name);
  const list: Blockly.MenuOption[] = names.map((n) => [n, n]);
  if (!names.includes(current)) list.unshift([current, current]);
  list.push(['✎ type a name…', TYPE_SENTINEL]);
  return list;
}

export class FieldMenuName extends Blockly.FieldDropdown {
  constructor(value = 'Main') {
    super(options, (v: string) => {
      if (v === TYPE_SENTINEL) {
        Blockly.dialog.prompt('Menu name', String(this.getValue() ?? 'Main'), (name) => {
          if (name && name.trim()) this.setValue(name.trim());
        });
        return null;
      }
      return v;
    });
    this.setValue(value);
  }

  static fromJson(opts: Record<string, unknown>): FieldMenuName {
    return new FieldMenuName(typeof opts.text === 'string' ? opts.text : 'Main');
  }

  /** Accept any non-empty string, not only the current options. */
  protected override doClassValidation_(newValue?: string): string | null {
    if (newValue === undefined || newValue === null) return null;
    const v = String(newValue);
    if (!v.length) return null;
    // Invalidate cached options so the new value is present for selection text.
    (this as unknown as { generatedOptions: unknown }).generatedOptions = null;
    return v;
  }
}

let registered = false;
export function registerMenuNameField(): void {
  if (registered) return;
  registered = true;
  Blockly.fieldRegistry.register('field_vex_menu', FieldMenuName);
}

registerMenuNameField();

// Dev-only handle for browser automation checks.
if (import.meta.env.DEV) (globalThis as unknown as { Blockly?: unknown }).Blockly = Blockly;

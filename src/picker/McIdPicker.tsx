/**
 * CONTRACT STUB (Phase 2 replaces this with the real searchable picker; keep the props).
 * Value is always in Bukkit enum form (DIAMOND_SWORD).
 */
import type { McKind } from './data';
import { toBukkit } from './data';

export interface McIdPickerProps {
  kind: McKind;
  value: string;
  onChange(value: string): void;
  version?: string;
  /** Compact inline trigger (e.g. inside a properties panel). */
  compact?: boolean;
  'aria-label'?: string;
}

export function McIdPicker({ value, onChange, kind, ...rest }: McIdPickerProps) {
  return (
    <input
      aria-label={rest['aria-label'] ?? `${kind} id`}
      value={value}
      onChange={(e) => onChange(toBukkit(e.target.value))}
      spellCheck={false}
    />
  );
}

/**
 * CONTRACT STUB (Phase 4 replaces the implementation; keep the exported signatures).
 * Turns the project's designed menus into runtime JSON files for the jar / bundle.
 */
import type { Project } from '../model/project';
import type { ExportedMenu } from '../model/gui';
import { GUI_DIR } from '../model/bundle';

export interface MenuExportResult {
  /** path (gui/<name>.json) → JSON text */
  files: Record<string, string>;
  menus: ExportedMenu[];
  warnings: string[];
}

export function exportMenus(project: Project): MenuExportResult {
  const files: Record<string, string> = {};
  const menus: ExportedMenu[] = [];
  for (const m of project.menus) {
    const exported: ExportedMenu = { format: 1, name: m.name, type: m.type, rows: m.rows, title: m.title, slots: {} };
    menus.push(exported);
    files[`${GUI_DIR}${m.name.replace(/[^A-Za-z0-9_-]+/g, '_')}.json`] = JSON.stringify(exported, null, 2);
  }
  return { files, menus, warnings: [] };
}

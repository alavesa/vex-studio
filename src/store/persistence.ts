import { get, set, del, keys } from 'idb-keyval';
import type { Project } from '../model/project';

const CURRENT_KEY = 'vex-studio:current-project-id';
const PROJECT_PREFIX = 'vex-studio:project:';
const PREFS_KEY = 'vex-studio:prefs';

export interface Prefs {
  theme: 'light' | 'dark' | 'system';
  rightPaneWidth: number;
}

export const defaultPrefs: Prefs = { theme: 'system', rightPaneWidth: 460 };

export async function loadPrefs(): Promise<Prefs> {
  try {
    return { ...defaultPrefs, ...((await get<Partial<Prefs>>(PREFS_KEY)) ?? {}) };
  } catch {
    return defaultPrefs;
  }
}

export async function savePrefs(p: Prefs): Promise<void> {
  try {
    await set(PREFS_KEY, p);
  } catch {
    /* storage unavailable (private mode) — ignore */
  }
}

export async function saveProject(project: Project): Promise<void> {
  await set(PROJECT_PREFIX + project.id, project);
  await set(CURRENT_KEY, project.id);
}

export async function loadCurrentProject(): Promise<Project | undefined> {
  try {
    const id = await get<string>(CURRENT_KEY);
    if (!id) return undefined;
    return await get<Project>(PROJECT_PREFIX + id);
  } catch {
    return undefined;
  }
}

export async function listProjects(): Promise<Project[]> {
  const all = await keys();
  const out: Project[] = [];
  for (const k of all) {
    if (typeof k === 'string' && k.startsWith(PROJECT_PREFIX)) {
      const p = await get<Project>(k);
      if (p) out.push(p);
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function deleteProject(id: string): Promise<void> {
  await del(PROJECT_PREFIX + id);
}

import { create } from 'zustand';
import { createProject, type PluginMeta, type Project, type ProjectSettings } from '../model/project';
import type { SerializedWorkspace } from '../compiler/serialized';
import type { CompileResult } from '../compiler/compile';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

interface ProjectState {
  project: Project;
  /** Incremented whenever the workspace must be (re)loaded into Blockly from `project.workspace`. */
  loadToken: number;
  compiled: CompileResult | null;
  compiling: boolean;
  theme: 'light' | 'dark';
  rightTab: 'code' | 'problems';
  rightPaneWidth: number;
  toasts: Toast[];

  activeView: 'blocks' | 'menus' | 'export' | 'deploy';
  setActiveView(view: 'blocks' | 'menus' | 'export' | 'deploy'): void;
  /** Generic immutable update of the project (used by the GUI designer, export and deploy panels). */
  updateProject(fn: (p: Project) => Project): void;
  setWorkspace(ws: SerializedWorkspace): void;
  setMeta(meta: Partial<PluginMeta>): void;
  setSettings(settings: Partial<ProjectSettings>): void;
  replaceProject(project: Project): void;
  setCompiled(result: CompileResult | null, compiling?: boolean): void;
  setTheme(theme: 'light' | 'dark'): void;
  setRightTab(tab: 'code' | 'problems'): void;
  setRightPaneWidth(w: number): void;
  pushToast(kind: Toast['kind'], text: string): void;
  dismissToast(id: number): void;
}

let toastId = 0;

export const useProjectStore = create<ProjectState>((set) => ({
  project: createProject(),
  loadToken: 0,
  compiled: null,
  compiling: false,
  theme: 'light',
  rightTab: 'code',
  rightPaneWidth: 460,
  toasts: [],
  activeView: 'blocks',

  setActiveView: (activeView) => set({ activeView }),
  updateProject: (fn) => set((s) => ({ project: { ...fn(s.project), updatedAt: new Date().toISOString() } })),
  setWorkspace: (ws) =>
    set((s) => ({ project: { ...s.project, workspace: ws, updatedAt: new Date().toISOString() } })),
  setMeta: (meta) =>
    set((s) => ({ project: { ...s.project, meta: { ...s.project.meta, ...meta }, updatedAt: new Date().toISOString() } })),
  setSettings: (settings) =>
    set((s) => ({ project: { ...s.project, settings: { ...s.project.settings, ...settings }, updatedAt: new Date().toISOString() } })),
  replaceProject: (project) => set((s) => ({ project, loadToken: s.loadToken + 1, compiled: null })),
  setCompiled: (compiled, compiling = false) => set({ compiled, compiling }),
  setTheme: (theme) => set({ theme }),
  setRightTab: (rightTab) => set({ rightTab }),
  setRightPaneWidth: (rightPaneWidth) => set({ rightPaneWidth }),
  pushToast: (kind, text) => {
    const id = ++toastId;
    set((s) => ({ toasts: [...s.toasts, { id, kind, text }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), kind === 'error' ? 8000 : 4000);
  },
  dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));

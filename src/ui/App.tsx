import { useEffect, useRef, useState } from 'react';
import { BlocklyWorkspace } from './BlocklyWorkspace';
import { CodePreview } from './CodePreview';
import { ProblemsPanel } from './ProblemsPanel';
import { Toolbar, openProjectFile } from './Toolbar';
import { Toasts } from './Toasts';
import { ErrorBoundary } from './ErrorBoundary';
import { useProjectStore } from '../store/projectStore';
import { compileProject } from '../compiler/compile';
import { loadCurrentProject, loadPrefs, saveProject, savePrefs } from '../store/persistence';
import { normalizeProject } from '../model/project';
import { GuiDesigner } from '../gui/GuiDesigner';
import { ExportPanel } from '../export/ExportPanel';
import { DeployPanel } from '../deploy/DeployPanel';

function useDebouncedEffect(fn: () => void, deps: unknown[], ms: number) {
  useEffect(() => {
    const t = setTimeout(fn, ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}

export function App() {
  const project = useProjectStore((s) => s.project);
  const theme = useProjectStore((s) => s.theme);
  const rightTab = useProjectStore((s) => s.rightTab);
  const rightPaneWidth = useProjectStore((s) => s.rightPaneWidth);
  const compiled = useProjectStore((s) => s.compiled);
  const activeView = useProjectStore((s) => s.activeView);
  const [ready, setReady] = useState(false);

  // Startup: prefs + last project from IndexedDB.
  useEffect(() => {
    (async () => {
      const prefs = await loadPrefs();
      const systemDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
      useProjectStore.getState().setTheme(prefs.theme === 'system' ? (systemDark ? 'dark' : 'light') : prefs.theme);
      useProjectStore.getState().setRightPaneWidth(prefs.rightPaneWidth);
      const saved = await loadCurrentProject();
      if (saved) useProjectStore.getState().replaceProject(normalizeProject(saved));
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // Compile (debounced) whenever the project changes.
  const compileSeq = useRef(0);
  useDebouncedEffect(
    () => {
      const seq = ++compileSeq.current;
      useProjectStore.getState().setCompiled(useProjectStore.getState().compiled, true);
      compileProject(project)
        .then((result) => {
          if (seq === compileSeq.current) useProjectStore.getState().setCompiled(result);
        })
        .catch((e) => {
          if (seq === compileSeq.current) {
            useProjectStore.getState().setCompiled(null);
            useProjectStore.getState().pushToast('error', `Compiler crashed: ${(e as Error).message}`);
          }
        });
    },
    [project],
    150,
  );

  // Autosave (debounced).
  useDebouncedEffect(
    () => {
      if (!ready) return;
      saveProject(project).catch((e) => useProjectStore.getState().pushToast('error', `Autosave failed: ${(e as Error).message}`));
    },
    [project, ready],
    600,
  );
  useDebouncedEffect(() => { if (ready) savePrefs({ theme, rightPaneWidth }); }, [theme, rightPaneWidth, ready], 500);

  // Splitter drag.
  const dragging = useRef(false);
  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!dragging.current) return;
      const w = Math.min(Math.max(window.innerWidth - e.clientX, 280), window.innerWidth * 0.7);
      useProjectStore.getState().setRightPaneWidth(w);
    };
    const up = () => { dragging.current = false; document.body.classList.remove('dragging'); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, []);

  // Drag-and-drop a project.yml / .json anywhere (the GUI designer handles image drops itself).
  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); };
    const drop = (e: DragEvent) => {
      const file = e.dataTransfer?.files?.[0];
      if (!file || !/\.(ya?ml|json)$/i.test(file.name)) return;
      if ((e.target as HTMLElement | null)?.closest?.('[data-accepts-drop]')) return;
      e.preventDefault();
      void openProjectFile(file);
    };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);

  const problemCount = compiled?.diagnostics.filter((d) => d.severity !== 'info').length ?? 0;
  const errorCount = compiled?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;

  return (
    <div className="app">
      <ErrorBoundary fallbackTitle="The toolbar crashed">
        <Toolbar />
      </ErrorBoundary>
      <nav className="view-tabs" role="tablist" aria-label="Editor views">
        {(['blocks', 'menus', 'export', 'deploy'] as const).map((v) => (
          <button key={v} role="tab" type="button" aria-selected={activeView === v} className={activeView === v ? 'active' : ''} onClick={() => useProjectStore.getState().setActiveView(v)}>
            {{ blocks: '⬢ Blocks', menus: '▦ Menus', export: '📦 Export', deploy: '🚀 Deploy' }[v]}
          </button>
        ))}
      </nav>
      {activeView !== 'blocks' && (
        <main className="main view-main">
          <ErrorBoundary fallbackTitle="This panel crashed">
            {activeView === 'menus' ? <GuiDesigner /> : activeView === 'export' ? <ExportPanel /> : <DeployPanel />}
          </ErrorBoundary>
        </main>
      )}
      <main className="main" hidden={activeView !== 'blocks'}>
        <section className="workspace-pane" aria-label="Block editor">
          <ErrorBoundary fallbackTitle="The block editor crashed">{ready ? <BlocklyWorkspace /> : <div className="loading">Loading…</div>}</ErrorBoundary>
        </section>
        <div
          className="splitter"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize code panel"
          tabIndex={0}
          onPointerDown={() => { dragging.current = true; document.body.classList.add('dragging'); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') useProjectStore.getState().setRightPaneWidth(rightPaneWidth + 24);
            if (e.key === 'ArrowRight') useProjectStore.getState().setRightPaneWidth(Math.max(280, rightPaneWidth - 24));
          }}
        />
        <aside className="right-pane" style={{ width: rightPaneWidth }} aria-label="Code and problems">
          <div className="tabs" role="tablist">
            <button role="tab" type="button" aria-selected={rightTab === 'code'} className={rightTab === 'code' ? 'active' : ''} onClick={() => useProjectStore.getState().setRightTab('code')}>
              Code
            </button>
            <button role="tab" type="button" aria-selected={rightTab === 'problems'} className={`${rightTab === 'problems' ? 'active' : ''} ${errorCount ? 'has-errors' : ''}`} onClick={() => useProjectStore.getState().setRightTab('problems')}>
              Problems{problemCount ? ` (${problemCount})` : ''}
            </button>
          </div>
          <div className="tab-body" role="tabpanel">
            <ErrorBoundary fallbackTitle="The side panel crashed">{rightTab === 'code' ? <CodePreview /> : <ProblemsPanel />}</ErrorBoundary>
          </div>
        </aside>
      </main>
      <Toasts />
    </div>
  );
}

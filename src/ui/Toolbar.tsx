import { useProjectStore } from '../store/projectStore';
import { editorApi } from './editorApi';
import { downloadText, pickFile } from './download';
import { createProject, normalizeProject, pluginSafeName, type Project } from '../model/project';
import { exampleProject } from '../model/examples';

export function Toolbar() {
  const project = useProjectStore((s) => s.project);
  const compiled = useProjectStore((s) => s.compiled);
  const theme = useProjectStore((s) => s.theme);
  const { setMeta, setSettings, setTheme, replaceProject, pushToast, setRightTab } = useProjectStore.getState();

  const ws = () => editorApi.workspace;

  const downloadJs = () => {
    if (!compiled) return;
    if (!compiled.ok) {
      setRightTab('problems');
      pushToast('error', 'Fix the errors in the Problems tab before downloading.');
      return;
    }
    downloadText(`${pluginSafeName(project.meta.name)}.js`, compiled.files['scripts/main.js'], 'text/javascript');
    pushToast('success', 'Downloaded the generated script.');
  };

  const exportProject = () => {
    downloadText(`${pluginSafeName(project.meta.name)}.vex.json`, JSON.stringify(project, null, 2), 'application/json');
  };

  const importProject = async () => {
    const file = await pickFile('.json,application/json');
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Project;
      if (parsed.schemaVersion !== 1 || !parsed.workspace || !parsed.meta) throw new Error('Not a Vex Studio project file');
      replaceProject({ ...normalizeProject(parsed), updatedAt: new Date().toISOString() });
      pushToast('success', `Opened "${parsed.meta.name}".`);
    } catch (e) {
      pushToast('error', `Import failed: ${(e as Error).message}`);
    }
  };

  const newProject = () => {
    if (!confirm('Start a new, empty project? The current one stays saved in this browser.')) return;
    replaceProject(createProject());
  };

  const loadExample = () => {
    if (!confirm('Replace the current workspace with the example project?')) return;
    replaceProject(exampleProject());
  };

  const errors = compiled?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;

  return (
    <header className="toolbar" role="banner">
      <div className="brand" aria-label="Vex Studio">
        <span className="logo" aria-hidden="true">▣</span> Vex Studio
      </div>

      <label className="project-name">
        <span className="sr-only">Plugin name</span>
        <input
          value={project.meta.name}
          onChange={(e) => setMeta({ name: e.target.value })}
          aria-label="Plugin name"
          spellCheck={false}
        />
      </label>

      <div className="toolbar-group" role="group" aria-label="Edit">
        <button type="button" onClick={() => ws()?.undo(false)} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button type="button" onClick={() => ws()?.undo(true)} title="Redo (Ctrl+Shift+Z)">↷ Redo</button>
        <button type="button" onClick={() => editorApi.search?.open()} title="Search blocks (Ctrl+F)">🔍 Search</button>
        <button type="button" onClick={() => ws()?.cleanUp()} title="Arrange stacks vertically">▤ Clean up</button>
        <button type="button" onClick={() => ws()?.zoomToFit()} title="Zoom to fit">⤢ Fit</button>
      </div>

      <div className="toolbar-group" role="group" aria-label="Project">
        <button type="button" onClick={newProject}>New</button>
        <button type="button" onClick={loadExample}>Example</button>
        <button type="button" onClick={importProject}>Open…</button>
        <button type="button" onClick={exportProject}>Save as…</button>
      </div>

      <div className="toolbar-spacer" />

      <label className="toggle" title="Add comments mapping each line back to its block">
        <input
          type="checkbox"
          checked={project.settings.sourceComments}
          onChange={(e) => setSettings({ sourceComments: e.target.checked })}
        />
        Block comments
      </label>

      <button
        type="button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        title="Toggle theme"
      >
        {theme === 'dark' ? '☀︎' : '☾'}
      </button>

      <button type="button" className="primary" onClick={downloadJs} disabled={!compiled} title="Download the generated script">
        ⬇ Download .js{errors ? ` (${errors} error${errors > 1 ? 's' : ''})` : ''}
      </button>
    </header>
  );
}

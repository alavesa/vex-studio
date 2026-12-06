import { useProjectStore } from '../store/projectStore';
import { editorApi } from './editorApi';
import { downloadText, pickFile } from './download';
import { createProject, normalizeProject, pluginSafeName, type Project } from '../model/project';
import { exampleProject } from '../model/examples';
import { projectToYaml, yamlToProject, ProjectYamlError, formatProblems, importPluginYml } from '../yaml';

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

  const exportProject = (format: 'yaml' | 'json' = 'yaml') => {
    if (format === 'json') downloadText(`${pluginSafeName(project.meta.name)}.vex.json`, JSON.stringify(project, null, 2), 'application/json');
    else downloadText(`${pluginSafeName(project.meta.name)}.project.yml`, projectToYaml(project), 'text/yaml');
  };

  const importProject = async () => {
    const file = await pickFile('.yml,.yaml,.json,text/yaml,application/json');
    if (!file) return;
    await openProjectFile(file);
  };

  const importPluginYmlFile = async () => {
    const file = await pickFile('.yml,.yaml,text/yaml');
    if (!file) return;
    try {
      const r = importPluginYml(await file.text());
      useProjectStore.getState().updateProject((p) => ({
        ...p,
        meta: {
          ...p.meta,
          ...r.meta,
          commands: [...p.meta.commands.filter((c) => !r.commands.some((n) => n.name === c.name)), ...r.commands],
          permissions: [...p.meta.permissions.filter((c) => !r.permissions.some((n) => n.name === c.name)), ...r.permissions],
        },
      }));
      pushToast('success', `Imported plugin.yml: ${r.commands.length} command(s), ${r.permissions.length} permission(s).${r.warnings.length ? ` ${r.warnings.join(' ')}` : ''}`);
    } catch (e) {
      pushToast('error', `plugin.yml import failed: ${(e as Error).message}`);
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
        <button type="button" onClick={importProject} title="Open a project.yml or .vex.json (or drop it anywhere)">Open…</button>
        <button type="button" onClick={() => exportProject('yaml')} title="Download project.yml">Save as…</button>
        <button type="button" onClick={() => exportProject('json')} title="Download as JSON">JSON</button>
        <button type="button" onClick={importPluginYmlFile} title="Prefill name, commands and permissions from an existing plugin.yml">Import plugin.yml…</button>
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

/** Shared by the Open… button and drag-and-drop: YAML (project.yml) or JSON. */
export async function openProjectFile(file: File): Promise<void> {
  const { replaceProject, pushToast } = useProjectStore.getState();
  try {
    const text = await file.text();
    let project: Project;
    if (/^\s*[{[]/.test(text)) {
      const parsed = JSON.parse(text) as Project;
      if (parsed.schemaVersion !== 1 || !parsed.workspace || !parsed.meta) throw new Error('Not a Vex Studio project file');
      project = normalizeProject(parsed);
    } else {
      project = yamlToProject(text);
    }
    replaceProject({ ...project, updatedAt: new Date().toISOString() });
    pushToast('success', `Opened "${project.meta.name}".`);
  } catch (e) {
    const msg = e instanceof ProjectYamlError ? formatProblems(e) : (e as Error).message;
    pushToast('error', `Could not open ${file.name}: ${msg}`);
  }
}

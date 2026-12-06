import './export.css';
import { useEffect, useMemo, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import { pluginSafeName, type PluginCommand, type PluginPermission } from '../model/project';
import { API_VERSIONS, generatePluginYml, isValidVersion } from './pluginYml';
import { buildJar, fetchLoaderInfo, fetchLoaderJar, type JarBuildResult, type LoaderInfo } from './buildJar';
import { exportMenus } from '../gui/export';
import { downloadBytes } from '../deploy/download';
import { downloadText } from '../ui/download';
import { formatBytes } from '../deploy/hash';
import { CopyButton } from '../deploy/CopyButton';

interface Check {
  id: string;
  label: string;
  ok: boolean;
  hard: boolean;
  detail?: string;
}

export function ExportPanel() {
  const project = useProjectStore((s) => s.project);
  const compiled = useProjectStore((s) => s.compiled);
  const { setMeta, updateProject, pushToast, setActiveView } = useProjectStore.getState();
  const [loader, setLoader] = useState<LoaderInfo | null | 'loading'>('loading');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<JarBuildResult | null>(null);

  useEffect(() => {
    let alive = true;
    fetchLoaderInfo().then((info) => alive && setLoader(info));
    return () => { alive = false; };
  }, []);

  const menuExport = useMemo(() => exportMenus(project), [project]);
  const pluginYml = useMemo(() => generatePluginYml(project, compiled?.commands ?? []), [project, compiled]);

  const errorCount = compiled?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const designedMenus = new Set(project.menus.map((m) => m.name));
  const missingMenus = (compiled?.menus ?? []).filter((m) => !designedMenus.has(m));

  const checks: Check[] = [
    { id: 'compile', label: 'Blocks compile without errors', ok: Boolean(compiled?.ok), hard: true, detail: compiled ? (errorCount ? `${errorCount} error(s) in the Problems tab` : undefined) : 'compiling…' },
    { id: 'name', label: 'Plugin name is valid', ok: project.meta.name.trim().length > 0 && pluginSafeName(project.meta.name) !== 'VexPlugin' || project.meta.name.trim() === 'VexPlugin', hard: true, detail: `plugin.yml name: ${pluginSafeName(project.meta.name)}` },
    { id: 'version', label: 'Version looks like 1.2.3', ok: isValidVersion(project.meta.version), hard: true, detail: project.meta.version },
    { id: 'loader', label: 'Loader jar available', ok: loader !== null && loader !== 'loading', hard: true, detail: loader === 'loading' ? 'checking…' : loader ? `loader ${loader.version}${loader.minecraft ? ` for Minecraft ${loader.minecraft}` : ''}` : 'public/vex-loader.jar not found. Build it: cd loader && ./gradlew build (see loader/README.md)' },
    { id: 'menus', label: 'Menus export cleanly', ok: menuExport.warnings.length === 0, hard: false, detail: menuExport.warnings.join(' · ') || `${project.menus.length} menu(s)` },
    { id: 'menuRefs', label: 'Blocks only reference designed menus', ok: missingMenus.length === 0, hard: false, detail: missingMenus.length ? `Not designed yet: ${missingMenus.join(', ')}` : undefined },
    { id: 'yml', label: 'plugin.yml has no warnings', ok: pluginYml.warnings.length === 0, hard: false, detail: pluginYml.warnings.join(' · ') || undefined },
  ];
  const blocked = checks.some((c) => c.hard && !c.ok);

  const exportJar = async () => {
    if (blocked || !compiled) return;
    setBusy(true);
    try {
      const loaderBytes = await fetchLoaderJar();
      const r = await buildJar({ project, compiled, loaderBytes });
      setResult(r);
      downloadBytes(r.jarName, r.jar, 'application/java-archive');
      pushToast('success', `Exported ${r.jarName} (${formatBytes(r.jar.length)}).`);
      for (const w of r.warnings) pushToast('info', w);
    } catch (e) {
      pushToast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const updateCommand = (i: number, patch: Partial<PluginCommand>) =>
    setMeta({ commands: project.meta.commands.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const updatePermission = (i: number, patch: Partial<PluginPermission>) =>
    setMeta({ permissions: project.meta.permissions.map((p, j) => (j === i ? { ...p, ...patch } : p)) });

  const blockCommands = compiled?.commands ?? [];

  return (
    <div className="panel export-panel">
      <h2>Export plugin (.jar)</h2>
      <p className="muted-small">
        The jar is the prebuilt Vex loader with your plugin.yml, scripts, menus and resource pack injected. Later changes can be applied with
        <button type="button" className="link" onClick={() => setActiveView('deploy')}> one server command</button> instead of re-exporting.
      </p>

      <div className="two-col">
        <div>
          <h3>Plugin settings</h3>
          <div className="field-row">
            <label className="field"><span>Name</span><input value={project.meta.name} onChange={(e) => setMeta({ name: e.target.value })} /></label>
            <label className="field"><span>Version</span><input value={project.meta.version} onChange={(e) => setMeta({ version: e.target.value })} placeholder="1.0.0" /></label>
            <label className="field"><span>Author(s)</span><input value={project.meta.author} onChange={(e) => setMeta({ author: e.target.value })} placeholder="comma-separated" /></label>
            <label className="field"><span>API version</span>
              <select value={project.meta.apiVersion} onChange={(e) => setMeta({ apiVersion: e.target.value })}>
                {API_VERSIONS.map((v) => <option key={v} value={v}>{v}</option>)}
              </select>
            </label>
          </div>
          <label className="field"><span>Description</span><textarea rows={2} value={project.meta.description} onChange={(e) => setMeta({ description: e.target.value })} /></label>

          <h3>Commands</h3>
          <p className="muted-small">
            {blockCommands.length ? `From blocks: ${blockCommands.map((c) => '/' + c).join(', ')}. ` : 'Commands defined with "when command runs" blocks are added automatically. '}
            Add rows to set descriptions, usage, permissions or aliases, or to declare extra commands.
          </p>
          <table className="simple" aria-label="Commands">
            <thead><tr><th>Name</th><th>Description</th><th>Usage</th><th>Permission</th><th>Aliases</th><th /></tr></thead>
            <tbody>
              {project.meta.commands.map((c, i) => (
                <tr key={i}>
                  <td><input value={c.name} onChange={(e) => updateCommand(i, { name: e.target.value })} aria-label="Command name" placeholder="heal" /></td>
                  <td><input value={c.description ?? ''} onChange={(e) => updateCommand(i, { description: e.target.value })} aria-label="Description" /></td>
                  <td><input value={c.usage ?? ''} onChange={(e) => updateCommand(i, { usage: e.target.value })} aria-label="Usage" placeholder="/heal [player]" /></td>
                  <td><input value={c.permission ?? ''} onChange={(e) => updateCommand(i, { permission: e.target.value })} aria-label="Permission" placeholder="myplugin.heal" /></td>
                  <td><input value={(c.aliases ?? []).join(', ')} onChange={(e) => updateCommand(i, { aliases: e.target.value.split(',').map((a) => a.trim()).filter(Boolean) })} aria-label="Aliases" placeholder="h, hp" /></td>
                  <td><button type="button" className="btn" aria-label="Remove command" onClick={() => setMeta({ commands: project.meta.commands.filter((_, j) => j !== i) })}>×</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => setMeta({ commands: [...project.meta.commands, { name: '' }] })}>+ Add command</button>
          </div>

          <h3>Permissions</h3>
          <table className="simple" aria-label="Permissions">
            <thead><tr><th>Node</th><th>Description</th><th>Default</th><th /></tr></thead>
            <tbody>
              {project.meta.permissions.map((p, i) => (
                <tr key={i}>
                  <td><input value={p.name} onChange={(e) => updatePermission(i, { name: e.target.value })} aria-label="Permission node" placeholder="myplugin.use" /></td>
                  <td><input value={p.description ?? ''} onChange={(e) => updatePermission(i, { description: e.target.value })} aria-label="Description" /></td>
                  <td>
                    <select value={p.default} onChange={(e) => updatePermission(i, { default: e.target.value as PluginPermission['default'] })} aria-label="Default">
                      <option value="op">op</option><option value="true">true (everyone)</option><option value="false">false (nobody)</option><option value="not op">not op</option>
                    </select>
                  </td>
                  <td><button type="button" className="btn" aria-label="Remove permission" onClick={() => setMeta({ permissions: project.meta.permissions.filter((_, j) => j !== i) })}>×</button></td>
                </tr>
              ))}
              <tr><td className="muted-small">vex.admin</td><td className="muted-small">Apply / roll back updates (always included)</td><td className="muted-small">op</td><td /></tr>
            </tbody>
          </table>
          <div className="btn-row">
            <button type="button" className="btn" onClick={() => setMeta({ permissions: [...project.meta.permissions, { name: '', default: 'op' }] })}>+ Add permission</button>
          </div>

          <h3>plugin.yml preview</h3>
          <pre className="code-box" aria-label="plugin.yml preview">{pluginYml.yaml}</pre>
        </div>

        <div>
          <h3>Pre-export checklist</h3>
          <ul className="checklist" aria-label="Export checklist">
            {checks.map((c) => (
              <li key={c.id} className={c.ok ? 'ok' : c.hard ? 'fail' : 'warn'}>
                {c.ok ? '✅' : c.hard ? '⛔' : '⚠️'} {c.label}
                {c.detail ? <div className="muted-small">{c.detail}</div> : null}
              </li>
            ))}
          </ul>
          <div className="btn-row">
            <button type="button" className="btn primary" disabled={blocked || busy} onClick={exportJar} title={blocked ? 'Fix the checklist first' : 'Build and download the jar'}>
              {busy ? 'Building…' : '⬇ Download .jar'}
            </button>
            <button type="button" className="btn" disabled={!compiled?.ok} onClick={() => compiled && downloadText(`${pluginSafeName(project.meta.name)}.js`, compiled.files['scripts/main.js'], 'text/javascript')}>
              ⬇ Download scripts (.js)
            </button>
            <button type="button" className="btn" disabled={!result?.pack} onClick={() => result?.pack && downloadBytes(`${pluginSafeName(project.meta.name)}-pack.zip`, result.pack.zip, 'application/zip')} title={result?.pack ? 'Standalone resource pack' : 'Export the jar first; appears when the project has a resource pack'}>
              ⬇ Download resource pack (.zip)
            </button>
            {errorCount ? <button type="button" className="link" onClick={() => { setActiveView('blocks'); useProjectStore.getState().setRightTab('problems'); }}>Show problems</button> : null}
          </div>

          {result ? (
            <div className="card">
              <strong>Last export: {result.jarName}</strong> · {formatBytes(result.jar.length)} · sha256 <code className="mono">{result.sha256.slice(0, 16)}…</code>
              <table className="simple">
                <thead><tr><th>Injected file</th><th>Size</th></tr></thead>
                <tbody>
                  {Object.entries(result.sizes).map(([p, s]) => <tr key={p}><td className="mono">{p}</td><td>{formatBytes(s)}</td></tr>)}
                </tbody>
              </table>
              {result.warnings.length ? <ul className="muted-small">{result.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}</ul> : null}
              {result.pack ? <p className="muted-small">Resource pack: pack_format {result.pack.packFormat}, sha1 {result.pack.sha1.slice(0, 12)}… {result.pack.notes.join(' · ')}</p> : null}
            </div>
          ) : null}

          <h3>Install guide</h3>
          <ol className="install-guide">
            <li>Drop <code>{pluginSafeName(project.meta.name)}-{project.meta.version || '1.0.0'}.jar</code> into the server's <code>plugins/</code> folder.</li>
            <li>Restart the server (Paper or Spigot {project.meta.apiVersion}+, Java 21+).</li>
            <li>Run <code>/vex status</code> as an operator to confirm the installed version.</li>
            <li>For every later change: open <strong>Deploy</strong>, click <em>Generate Command</em>, run it on the server. No re-upload, no restart.</li>
          </ol>
          <p className="muted-small">A README.md with the same guide is inside the jar. <CopyButton text={pluginYml.yaml} label="Copy plugin.yml" className="link" /></p>

          <h3>What goes into the jar</h3>
          <table className="simple">
            <tbody>
              <tr><td className="mono">plugin.yml</td><td>name, version, commands, permissions</td></tr>
              <tr><td className="mono">scripts/main.js</td><td>{compiled ? `${compiled.files['scripts/main.js'].length.toLocaleString()} characters` : '…'}</td></tr>
              <tr><td className="mono">gui/*.json</td><td>{Object.keys(menuExport.files).length} menu file(s)</td></tr>
              <tr><td className="mono">pack/pack.zip</td><td>{project.assets.length ? 'resource pack (built on export)' : 'none (no images in menus)'}</td></tr>
              <tr><td className="mono">vex-manifest.json</td><td>hashes of every file, for /vex diff and rollback</td></tr>
            </tbody>
          </table>
          <button type="button" className="link" onClick={() => updateProject((p) => ({ ...p }))} hidden>refresh</button>
        </div>
      </div>
    </div>
  );
}

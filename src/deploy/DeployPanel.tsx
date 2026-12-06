import '../export/export.css';
import { useEffect, useMemo, useState } from 'react';
import { useProjectStore } from '../store/projectStore';
import type { DeliveryMode, DeployRecord } from '../model/bundle';
import { COMMAND_LIMITS, urlCommand, inlineCommands } from './commands';
import { generateDeployment, recordDeployment, type GeneratedDeployment } from './generate';
import { ed25519Supported, generateSigningKey, importSigningKey, loadSigningKey, storeSigningKey, deleteSigningKey, type SigningKey } from './keys';
import { storeBundle, loadBundle } from './bundleStore';
import { downloadBytes } from './download';
import { downloadText, pickFile } from '../ui/download';
import { formatBytes } from './hash';
import { CopyButton } from './CopyButton';
import { uploadToRelay } from './relayClient';

const MODE_HELP: Record<DeliveryMode, string> = {
  url: 'Download the bundle, host it anywhere public (GitHub release, gist, S3, your web server or the optional relay), then run the command. The hash pins the exact file.',
  file: 'Works offline. Upload the bundle to plugins/<PluginName>/inbox/ with FTP or your host’s file manager, then run the command.',
  inline: 'Small projects only. The bundle is compressed into the commands themselves, split into numbered chunks when needed.',
};

export function DeployPanel() {
  const project = useProjectStore((s) => s.project);
  const compiled = useProjectStore((s) => s.compiled);
  const { updateProject, pushToast, setActiveView } = useProjectStore.getState();
  const deploy = project.deploy;

  const [delta, setDelta] = useState(true);
  const [limitId, setLimitId] = useState('chat');
  const [customLimit, setCustomLimit] = useState(256);
  const [hostedUrl, setHostedUrl] = useState('');
  const [relayUrl, setRelayUrl] = useState(() => { try { return localStorage.getItem('vex-studio:relay-url') ?? ''; } catch { return ''; } });
  const [relayToken, setRelayToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GeneratedDeployment | null>(null);
  const [key, setKey] = useState<SigningKey | null>(null);
  const [edOk, setEdOk] = useState<boolean | null>(null);
  const [showHosting, setShowHosting] = useState(false);
  const [showChunks, setShowChunks] = useState(false);

  useEffect(() => {
    ed25519Supported().then(setEdOk);
  }, []);
  useEffect(() => {
    let alive = true;
    loadSigningKey(project.id).then((k) => alive && setKey(k));
    return () => { alive = false; };
  }, [project.id]);
  useEffect(() => {
    try { localStorage.setItem('vex-studio:relay-url', relayUrl); } catch { /* ignore */ }
  }, [relayUrl]);

  const limit = limitId === 'custom' ? Math.max(64, customLimit) : (COMMAND_LIMITS.find((l) => l.id === limitId)?.limit ?? 256);
  const errorCount = compiled?.diagnostics.filter((d) => d.severity === 'error').length ?? 0;
  const canGenerate = Boolean(compiled?.ok) && !busy;

  const setDeploy = (patch: Partial<typeof deploy>) => updateProject((p) => ({ ...p, deploy: { ...p.deploy, ...patch } }));

  /** URL-mode command recomputed live from the hosted URL field. */
  const liveCommand = useMemo(() => {
    if (!result) return '';
    if (result.record.mode === 'url') return urlCommand(hostedUrl.trim() || `https://example.com/${result.bundleName}`, result.sha256);
    return result.command;
  }, [result, hostedUrl]);

  const liveInline = useMemo(() => (result && result.record.mode === 'inline' ? inlineCommands(result.bytes, result.sha256, limit) : null), [result, limit]);

  const generate = async () => {
    if (!compiled) return;
    setBusy(true);
    try {
      const g = await generateDeployment(project, compiled, { mode: deploy.mode, delta, signingKey: key, inlineLimit: limit, url: hostedUrl });
      await storeBundle(project.id, g.version, g.bytes);
      updateProject((p) => recordDeployment(p, g));
      setResult(g);
      if (deploy.mode === 'url' && relayUrl.trim()) {
        try {
          const up = await uploadToRelay(relayUrl, relayToken, g.bundleName, g.bytes);
          if (up.sha256 && up.sha256 !== g.sha256) throw new Error('Relay reported a different hash than the bundle built here.');
          setHostedUrl(up.url);
          pushToast('success', `Uploaded to the relay: ${up.url}`);
        } catch (e) {
          pushToast('error', `Relay upload failed: ${(e as Error).message}. Download the bundle and host it yourself.`);
        }
      }
      pushToast('success', `Version ${g.version} bundle ready (${formatBytes(g.size)}).`);
      for (const w of g.warnings) pushToast('info', w);
    } catch (e) {
      pushToast('error', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const downloadRecord = async (r: DeployRecord) => {
    const bytes = r.version === result?.version ? result.bytes : await loadBundle(project.id, r.version);
    if (!bytes) {
      pushToast('error', `The bundle for version ${r.version} is no longer stored in this browser. Generate a new command instead.`);
      return;
    }
    downloadBytes(`${project.meta.name.replace(/[^A-Za-z0-9_]+/g, '')}-v${r.version}.vex.zip`, bytes, 'application/zip');
  };

  /* ---- signing ---- */
  const newKey = async () => {
    if (key && !confirm('Replace the existing signing key? Servers configured with the old public key will reject new bundles until you update config.yml.')) return;
    try {
      const k = await generateSigningKey();
      await storeSigningKey(project.id, k);
      setKey(k);
      setDeploy({ signingPublicKey: k.publicKeyBase64 });
      pushToast('success', 'Signing key created. Back it up and paste the public key into config.yml.');
    } catch (e) {
      pushToast('error', `Could not create a key: ${(e as Error).message}`);
    }
  };
  const exportKey = () => {
    if (!key) return;
    if (!confirm('The backup contains your PRIVATE key. Anyone with this file can push code to your servers. Store it somewhere safe. Continue?')) return;
    downloadText(`${project.meta.name.replace(/[^A-Za-z0-9_]+/g, '')}-signing-key.json`, key.backupJson, 'application/json');
  };
  const importKey = async () => {
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const k = await importSigningKey(await f.text());
      await storeSigningKey(project.id, k);
      setKey(k);
      setDeploy({ signingPublicKey: k.publicKeyBase64 });
      pushToast('success', 'Signing key imported.');
    } catch (e) {
      pushToast('error', `Not a valid key backup: ${(e as Error).message}`);
    }
  };
  const removeKey = async () => {
    if (!confirm('Remove the private key from this browser and stop signing bundles?')) return;
    await deleteSigningKey(project.id);
    setKey(null);
    setDeploy({ signingPublicKey: null });
  };

  const lastRecord = deploy.history[0];

  return (
    <div className="panel deploy-panel">
      <h2>Deploy to server</h2>
      <p className="muted-small">
        After the jar is installed once, every change is applied with one command in the console or in game (needs <code>vex.admin</code>). No upload, no restart.
      </p>

      <div className="two-col">
        <div>
          <h3>Delivery mode</h3>
          <div className="mode-options" role="radiogroup" aria-label="Delivery mode">
            {(['url', 'file', 'inline'] as DeliveryMode[]).map((m) => (
              <label key={m} className={`mode-option ${deploy.mode === m ? 'selected' : ''}`}>
                <input type="radio" name="mode" value={m} checked={deploy.mode === m} onChange={() => setDeploy({ mode: m })} />
                <span className="mode-title">{m === 'url' ? 'URL (default)' : m === 'file' ? 'File (offline)' : 'Inline (small projects)'}</span>
                <span className="muted-small">{MODE_HELP[m]}</span>
              </label>
            ))}
          </div>

          {deploy.mode === 'url' && (
            <>
              <label className="field"><span>Bundle URL (where you host it)</span>
                <input value={hostedUrl} onChange={(e) => setHostedUrl(e.target.value)} placeholder={`https://example.com/${project.meta.name.replace(/[^A-Za-z0-9_]+/g, '')}-v${deploy.version + 1}.vex.zip`} spellCheck={false} />
              </label>
              <label className="field"><span>Optional relay URL (uploads the bundle for you; see relay/README.md)</span>
                <input value={relayUrl} onChange={(e) => setRelayUrl(e.target.value)} placeholder="https://relay.example.com" spellCheck={false} />
              </label>
              {relayUrl.trim() ? <label className="field"><span>Relay token (if the relay requires one)</span><input type="password" value={relayToken} onChange={(e) => setRelayToken(e.target.value)} /></label> : null}
              <label className="field"><span>Allowed hosts (mirrors <code>allowed-hosts</code> in the plugin's config.yml, one per line)</span>
                <textarea rows={4} value={deploy.allowedHosts.join('\n')} onChange={(e) => setDeploy({ allowedHosts: e.target.value.split('\n').map((h) => h.trim()).filter(Boolean) })} spellCheck={false} />
              </label>
              {hostedUrl.trim() && !hostMatches(hostedUrl, deploy.allowedHosts) ? <p className="warn-text">⚠ The host of this URL is not in the allowed list. Add it here and in config.yml, or the plugin will refuse the download.</p> : null}
            </>
          )}
          {deploy.mode === 'inline' && (
            <label className="field"><span>Where will you paste the commands?</span>
              <select value={limitId} onChange={(e) => setLimitId(e.target.value)}>
                {COMMAND_LIMITS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                <option value="custom">Custom limit…</option>
              </select>
              {limitId === 'custom' ? <input type="number" min={64} value={customLimit} onChange={(e) => setCustomLimit(Number(e.target.value))} aria-label="Custom character limit" /> : null}
            </label>
          )}

          <h3>Bundle contents</h3>
          <label className="toggle"><input type="checkbox" checked={delta} disabled={!lastRecord} onChange={(e) => setDelta(e.target.checked)} /> Delta bundle (only files changed since version {lastRecord?.version ?? '—'})</label>
          <p className="muted-small">{lastRecord ? 'Untick for a full bundle containing every file.' : 'The first bundle is always a full bundle.'}</p>
          <label className="field"><span>Public resource pack URL (optional; otherwise the plugin hosts the pack itself)</span>
            <input value={deploy.packUrl} onChange={(e) => setDeploy({ packUrl: e.target.value })} placeholder="https://example.com/pack.zip" spellCheck={false} />
          </label>

          <h3>Signing (optional)</h3>
          {edOk === false ? <p className="warn-text">This browser cannot create Ed25519 keys (Web Crypto). Use a current Chrome, Firefox or Safari 17+.</p> : null}
          {key ? (
            <div className="card">
              <div>🔐 Bundles are signed. Public key:</div>
              <div className="code-box">{key.publicKeyBase64}</div>
              <div className="muted-small">Paste into the plugin's config.yml: <code>signing-public-key: {key.publicKeyBase64}</code> <CopyButton className="link" text={`signing-public-key: ${key.publicKeyBase64}`} label="Copy line" /></div>
              <div className="btn-row">
                <button type="button" className="btn" onClick={exportKey}>Back up private key…</button>
                <button type="button" className="btn" onClick={newKey}>Rotate key</button>
                <button type="button" className="btn" onClick={removeKey}>Remove</button>
              </div>
            </div>
          ) : (
            <div className="btn-row">
              <button type="button" className="btn" disabled={edOk === false} onClick={newKey}>Create signing key</button>
              <button type="button" className="btn" onClick={importKey}>Import backup…</button>
              <span className="muted-small">With a key, the plugin only accepts bundles you signed. The private key stays in this browser.</span>
            </div>
          )}

          <div className="btn-row generate-row">
            <button type="button" className="btn primary" disabled={!canGenerate} onClick={generate} title={compiled?.ok ? 'Build the bundle and the command' : 'Fix block errors first'}>
              {busy ? 'Building…' : '⚡ Generate Command'}
            </button>
            {errorCount ? <button type="button" className="link" onClick={() => { setActiveView('blocks'); useProjectStore.getState().setRightTab('problems'); }}>{errorCount} block error(s) — show</button> : null}
            <span className="muted-small">Next version: {deploy.version + 1}</span>
          </div>
        </div>

        <div>
          {result ? (
            <div className="card result-card" aria-live="polite">
              <h3>Version {result.version} · {result.record.mode.toUpperCase()} · {formatBytes(result.size)}{result.record.delta ? ' · delta' : ' · full'}{result.manifest.signature ? ' · signed' : ''}</h3>
              {result.record.mode === 'inline' && liveInline ? (
                <>
                  <p className="muted-small">
                    {liveInline.chunks.length} chunk command(s), longest {liveInline.maxLength} / {limit} characters, {liveInline.totalLength.toLocaleString()} characters in total.
                    {liveInline.warnings.map((w, i) => <span key={i} className="warn-text"> ⚠ {w}</span>)}
                  </p>
                  <div className="btn-row">
                    <CopyButton text={[...liveInline.chunks, liveInline.finish].join('\n')} label="Copy all commands" className="btn primary" />
                    <button type="button" className="btn" onClick={() => setShowChunks((v) => !v)}>{showChunks ? 'Hide chunks' : 'Show chunks'}</button>
                  </div>
                  {showChunks ? liveInline.chunks.map((c, i) => (
                    <div key={i} className="command-line"><div className="code-box">{c}</div><CopyButton text={c} label={`Copy ${i + 1}/${liveInline.chunks.length}`} /></div>
                  )) : null}
                  <div className="command-line"><div className="code-box">{liveInline.finish}</div><CopyButton text={liveInline.finish} /></div>
                </>
              ) : (
                <div className="command-line"><div className="code-box">{liveCommand}</div><CopyButton text={liveCommand} className="btn primary" /></div>
              )}
              <p className="muted-small">Command length: {(liveInline ? liveInline.maxLength : liveCommand.length).toLocaleString()} characters{liveCommand.length > 256 && result.record.mode !== 'inline' ? ' — longer than chat allows (256); run it from the console or RCON.' : ''}</p>
              <div className="btn-row">
                <button type="button" className="btn" onClick={() => downloadBytes(result.bundleName, result.bytes, 'application/zip')}>⬇ Download {result.bundleName}</button>
                {result.record.mode === 'file' ? <span className="muted-small">Upload it to <code>plugins/{result.manifest.plugin.name}/inbox/</code></span> : null}
                {result.record.mode === 'url' ? <button type="button" className="link" onClick={() => setShowHosting((v) => !v)}>Show me how to host this</button> : null}
              </div>
              <div className="muted-small">sha256 <code className="mono">{result.sha256}</code></div>

              <h3>Change summary</h3>
              <ul className="summary-list">
                <li>Blocks: {result.summary.firstDeploy ? `${result.summary.blocksAdded} in project (first deployment)` : `${result.summary.blocksAdded} added, ${result.summary.blocksChanged} changed, ${result.summary.blocksRemoved} removed`}</li>
                <li>Scripts: {result.summary.firstDeploy ? 'included' : result.summary.scriptsChanged ? 'changed' : 'unchanged'}</li>
                <li>Menus: {result.summary.menusChanged.length ? result.summary.menusChanged.join(', ') : 'unchanged'}</li>
                <li>Textures / pack: {result.summary.texturesChanged ? 'changed' : 'unchanged'}</li>
              </ul>
              <table className="simple">
                <thead><tr><th>File</th><th>Status</th><th>Size</th><th>In bundle</th></tr></thead>
                <tbody>
                  {result.summary.files.map((f) => (
                    <tr key={f.path}><td className="mono">{f.path}</td><td>{f.status}</td><td>{f.status === 'removed' ? '—' : formatBytes(f.size)}</td><td>{f.included ? '✓' : ''}</td></tr>
                  ))}
                </tbody>
              </table>
              {result.warnings.length ? <ul className="muted-small">{result.warnings.map((w, i) => <li key={i}>⚠ {w}</li>)}</ul> : null}
            </div>
          ) : (
            <div className="card muted-small">Click <strong>Generate Command</strong> to build a bundle from the current blocks, menus and pack.</div>
          )}

          {showHosting || (!result && deploy.mode === 'url') ? (
            <div className="card hosting-guide">
              <h3>How to host the bundle</h3>
              <ul>
                <li><strong>GitHub release:</strong> create a release in any repo, attach the .vex.zip, copy the asset link (<code>github.com/&lt;you&gt;/&lt;repo&gt;/releases/download/…</code>). GitHub redirects to <code>objects.githubusercontent.com</code>, which is in the default allowed hosts.</li>
                <li><strong>Gist:</strong> gists only take text; use a release or another host for zips.</li>
                <li><strong>S3 / R2 / Spaces:</strong> upload with public-read and use the object URL. Add the bucket host to allowed-hosts (editor and config.yml).</li>
                <li><strong>Your web server:</strong> copy the file into the web root; any HTTPS URL works. Plain HTTP is accepted only when <code>allow-http: true</code> is set in config.yml.</li>
                <li><strong>Relay (optional):</strong> run <code>relay/</code> (Node or Docker), paste its URL above and the editor uploads for you. The core app never needs it.</li>
              </ul>
              <p className="muted-small">Paste the final URL into "Bundle URL" and the command updates. The sha256 suffix pins the file, so a swapped file at the same URL is rejected.</p>
            </div>
          ) : null}

          <div className="card">
            <h3>Plugin-side settings that matter</h3>
            <table className="simple">
              <tbody>
                <tr><td className="mono">allowed-hosts</td><td>Hosts the plugin may download from. Private/local addresses are refused unless <code>allow-private-hosts: true</code>.</td></tr>
                <tr><td className="mono">require-hash</td><td>Reject <code>/vex apply</code> without a <code>sha256:</code> suffix (default true).</td></tr>
                <tr><td className="mono">signing-public-key</td><td>When set, only bundles signed with the matching private key are accepted.</td></tr>
                <tr><td className="mono">require-confirm</td><td>Show a dry-run summary and wait for <code>/vex confirm</code> before applying.</td></tr>
                <tr><td className="mono">allow-command-blocks</td><td>Command blocks may run /vex (default false).</td></tr>
                <tr><td className="mono">backups.keep</td><td>How many previous versions <code>/vex rollback</code> can restore.</td></tr>
              </tbody>
            </table>
          </div>

          <h3>Version history</h3>
          {deploy.history.length === 0 ? <p className="muted-small">No commands generated yet.</p> : (
            <table className="simple" aria-label="Version history">
              <thead><tr><th>v</th><th>When</th><th>Mode</th><th>Size</th><th>Type</th><th /></tr></thead>
              <tbody>
                {deploy.history.map((r) => (
                  <tr key={r.version}>
                    <td>{r.version}</td>
                    <td>{new Date(r.createdAt).toLocaleString()}</td>
                    <td>{r.mode}</td>
                    <td>{formatBytes(r.size)}</td>
                    <td>{r.delta ? 'delta' : 'full'}</td>
                    <td className="btn-row compact">
                      <CopyButton text={r.command} label="Copy cmd" className="link" />
                      <button type="button" className="link" onClick={() => downloadRecord(r)}>Bundle</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

function hostMatches(url: string, allowed: string[]): boolean {
  try {
    const h = new URL(url).hostname.toLowerCase();
    return allowed.some((a) => {
      const x = a.toLowerCase().replace(/^\*\./, '');
      return h === x || h.endsWith('.' + x);
    });
  } catch {
    return true; // not a URL yet; don't warn
  }
}

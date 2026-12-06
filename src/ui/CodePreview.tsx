import { useMemo } from 'react';
import Prism from 'prismjs';
import { useProjectStore } from '../store/projectStore';

export function CodePreview() {
  const compiled = useProjectStore((s) => s.compiled);
  const compiling = useProjectStore((s) => s.compiling);
  const code = compiled?.files['scripts/main.js'] ?? '';

  const html = useMemo(() => {
    // Prism escapes the code; the result is only highlighted text, never executed.
    return Prism.highlight(code, Prism.languages.javascript, 'javascript');
  }, [code]);

  return (
    <div className="code-preview">
      <div className="pane-subheader">
        <span className="mono">scripts/main.js</span>
        <span className="muted">
          {compiling ? 'compiling…' : `${code.split('\n').length} lines`}
          {compiled && !compiled.ok ? ' · has errors' : ''}
        </span>
      </div>
      {compiled?.warnings.length ? (
        <ul className="warning-strip" aria-label="Compiler warnings">
          {compiled.warnings.slice(0, 5).map((w, i) => (
            <li key={i}>⚠ {w}</li>
          ))}
        </ul>
      ) : null}
      <pre className="code" tabIndex={0} aria-label="Generated JavaScript">
        <code className="language-javascript" dangerouslySetInnerHTML={{ __html: html }} />
      </pre>
    </div>
  );
}

import { useProjectStore } from '../store/projectStore';
import { focusBlock } from './editorApi';
import type { Diagnostic } from '../compiler/diagnostics';

const ICON: Record<Diagnostic['severity'], string> = { error: '⛔', warning: '⚠️', info: 'ℹ️' };
const ORDER: Record<Diagnostic['severity'], number> = { error: 0, warning: 1, info: 2 };

export function ProblemsPanel() {
  const diagnostics = useProjectStore((s) => s.compiled?.diagnostics ?? []);
  const sorted = [...diagnostics].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);

  if (sorted.length === 0) {
    return (
      <div className="problems empty">
        <p>✅ No problems. Every block has its inputs and every stack hangs off an event.</p>
      </div>
    );
  }
  return (
    <ul className="problems" aria-label="Problems">
      {sorted.map((d, i) => (
        <li key={i} className={`problem ${d.severity}`}>
          <button
            type="button"
            className="problem-btn"
            disabled={!d.blockId}
            onClick={() => d.blockId && focusBlock(d.blockId)}
            title={d.blockId ? 'Show this block' : undefined}
          >
            <span aria-hidden="true">{ICON[d.severity]}</span>
            <span className="problem-text">
              <span className="problem-msg">{d.message}</span>
              {d.blockLabel ? <span className="problem-block">{d.blockLabel}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

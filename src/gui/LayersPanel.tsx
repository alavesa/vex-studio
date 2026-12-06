import { useState } from 'react';
import type { GuiMenu, GuiElement } from '../model/gui';
import { groupElements, ungroupElements } from './designerOps';

const ICONS: Record<GuiElement['kind'], string> = { slot: '▣', shape: '◆', image: '🖼', group: '▤' };

export function LayersPanel({ menu, selection, onSelect, onChange }: { menu: GuiMenu; selection: string[]; onSelect(ids: string[]): void; onChange(menu: GuiMenu): void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const ordered = [...menu.elements].reverse(); // top layer first
  const sel = new Set(selection);

  const update = (id: string, patch: Partial<GuiElement>) => onChange({ ...menu, elements: menu.elements.map((e) => (e.id === id ? ({ ...e, ...patch } as GuiElement) : e)) });
  const move = (id: string, dir: 1 | -1) => {
    const i = menu.elements.findIndex((e) => e.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= menu.elements.length) return;
    const els = [...menu.elements];
    [els[i], els[j]] = [els[j], els[i]];
    onChange({ ...menu, elements: els });
  };

  const canGroup = selection.filter((id) => { const e = menu.elements.find((x) => x.id === id); return e && e.kind !== 'group' && !e.groupId; }).length >= 2;
  const canUngroup = selection.some((id) => { const e = menu.elements.find((x) => x.id === id); return e && (e.kind === 'group' || e.groupId); });

  return (
    <div>
      <h4>Layers <span className="muted-small">({menu.elements.length})</span></h4>
      <div className="btn-row" style={{ padding: '0 8px', margin: '0 0 4px' }}>
        <button type="button" className="btn" disabled={!canGroup} onClick={() => onChange(groupElements(menu, selection))} title="Group selected (Ctrl+G)">Group</button>
        <button type="button" className="btn" disabled={!canUngroup} onClick={() => onChange(ungroupElements(menu, selection))} title="Ungroup">Ungroup</button>
      </div>
      <ul className="gd-list" aria-label="Layers">
        {ordered.length === 0 ? <li className="muted-small" style={{ padding: '4px 8px' }}>No elements yet. Use the tools above or add a preset.</li> : null}
        {ordered.map((el) => (
          <li key={el.id} className={`${sel.has(el.id) ? 'active' : ''} ${el.hidden ? 'dim' : ''}`} style={{ paddingLeft: el.groupId ? 14 : 0 }}>
            {renaming === el.id ? (
              <input
                className="rename"
                autoFocus
                value={draft}
                aria-label="Layer name"
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => { update(el.id, { name: draft.trim() || el.name }); setRenaming(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }}
              />
            ) : (
              <button
                type="button"
                className="name"
                onClick={(e) => onSelect(e.shiftKey ? (sel.has(el.id) ? selection.filter((s) => s !== el.id) : [...selection, el.id]) : [el.id])}
                onDoubleClick={() => { setRenaming(el.id); setDraft(el.name); }}
                title="Click to select, double-click to rename"
              >
                <span aria-hidden="true">{ICONS[el.kind]} </span>{el.name}
                {el.kind === 'slot' ? <span className="muted-small"> #{el.slot}</span> : null}
              </button>
            )}
            <button type="button" className={`icon ${el.hidden ? '' : 'on'}`} aria-label={el.hidden ? 'Show' : 'Hide'} title={el.hidden ? 'Show' : 'Hide'} onClick={() => update(el.id, { hidden: !el.hidden })}>{el.hidden ? '○' : '◉'}</button>
            <button type="button" className={`icon ${el.locked ? 'on' : ''}`} aria-label={el.locked ? 'Unlock' : 'Lock'} title={el.locked ? 'Unlock' : 'Lock'} onClick={() => update(el.id, { locked: !el.locked })}>{el.locked ? '🔒' : '🔓'}</button>
            <button type="button" className="icon" aria-label="Move layer up" title="Bring forward" onClick={() => move(el.id, 1)}>▲</button>
            <button type="button" className="icon" aria-label="Move layer down" title="Send backward" onClick={() => move(el.id, -1)}>▼</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

import { useState } from 'react';
import type { GuiMenu, MenuType } from '../model/gui';
import { createMenu } from '../model/gui';
import { uniqueMenuName, newId } from './designerOps';

export function MenuList({ menus, activeId, onSelect, onChange }: { menus: GuiMenu[]; activeId: string | null; onSelect(id: string): void; onChange(menus: GuiMenu[]): void }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const active = menus.find((m) => m.id === activeId);

  const add = () => {
    const m = createMenu(uniqueMenuName(menus, 'Menu'));
    onChange([...menus, m]);
    onSelect(m.id);
  };
  const duplicate = (m: GuiMenu) => {
    const copy: GuiMenu = { ...structuredClone(m), id: newId('menu'), name: uniqueMenuName(menus, `${m.name} copy`) };
    onChange([...menus, copy]);
    onSelect(copy.id);
  };
  const remove = (m: GuiMenu) => {
    if (!confirm(`Delete menu "${m.name}"? Blocks that open it will need updating.`)) return;
    const rest = menus.filter((x) => x.id !== m.id);
    onChange(rest);
    if (rest[0]) onSelect(rest[0].id);
  };
  const rename = (m: GuiMenu, name: string) => {
    const clean = name.trim();
    if (!clean) return;
    onChange(menus.map((x) => (x.id === m.id ? { ...x, name: uniqueMenuName(menus, clean, m.id) } : x)));
  };
  const setType = (m: GuiMenu, type: MenuType) => onChange(menus.map((x) => (x.id === m.id ? { ...x, type, rows: type === 'chest' ? x.rows : 1 } : x)));
  const setRows = (m: GuiMenu, rows: number) => onChange(menus.map((x) => (x.id === m.id ? { ...x, rows: Math.max(1, Math.min(6, rows)) } : x)));

  return (
    <div className="gd-side">
      <h4>Menus <span className="muted-small">({menus.length})</span></h4>
      <div className="btn-row" style={{ padding: '0 8px', margin: '0 0 4px' }}>
        <button type="button" className="btn primary" onClick={add}>+ New menu</button>
      </div>
      <ul className="gd-list" aria-label="Menus">
        {menus.map((m) => (
          <li key={m.id} className={m.id === activeId ? 'active' : ''}>
            {renaming === m.id ? (
              <input className="rename" autoFocus value={draft} aria-label="Menu name" onChange={(e) => setDraft(e.target.value)}
                onBlur={() => { rename(m, draft); setRenaming(null); }}
                onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null); }} />
            ) : (
              <button type="button" className="name" onClick={() => onSelect(m.id)} onDoubleClick={() => { setRenaming(m.id); setDraft(m.name); }} title="Double-click to rename">{m.name}</button>
            )}
            <button type="button" className="icon" aria-label={`Rename ${m.name}`} title="Rename" onClick={() => { setRenaming(m.id); setDraft(m.name); }}>✎</button>
            <button type="button" className="icon" aria-label={`Duplicate ${m.name}`} title="Duplicate" onClick={() => duplicate(m)}>⧉</button>
            <button type="button" className="icon" aria-label={`Delete ${m.name}`} title="Delete" onClick={() => remove(m)}>🗑</button>
          </li>
        ))}
      </ul>
      {active ? (
        <div className="gd-props" style={{ borderTop: '1px solid var(--border)' }}>
          <h4 style={{ padding: 0 }}>Menu settings</h4>
          <div className="field">
            <label htmlFor="ml-type">Type</label>
            <select id="ml-type" value={active.type} onChange={(e) => setType(active, e.target.value as MenuType)}>
              <option value="chest">Chest (9 × rows)</option>
              <option value="hopper">Hopper (5)</option>
              <option value="dispenser">Dispenser (3 × 3)</option>
              <option value="dropper">Dropper (3 × 3)</option>
              <option value="anvil">Anvil (text input)</option>
            </select>
          </div>
          {active.type === 'chest' ? (
            <div className="field"><label htmlFor="ml-rows">Rows (1–6)</label><input id="ml-rows" type="number" min={1} max={6} value={active.rows} onChange={(e) => setRows(active, Number(e.target.value))} /></div>
          ) : null}
          {active.type === 'anvil' ? <div className="muted-small">Anvil menus give the player a text field; the typed text arrives in the "when a slot is clicked" event as the clicked item's name.</div> : null}
          <div className="field"><label htmlFor="ml-pages">Pages</label><input id="ml-pages" type="number" min={1} max={99} value={active.pages ?? 1} onChange={(e) => onChange(menus.map((x) => (x.id === active.id ? { ...x, pages: Math.max(1, Number(e.target.value) || 1) } : x)))} /></div>
        </div>
      ) : null}
    </div>
  );
}

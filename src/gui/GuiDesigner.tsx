import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './gui.css';
import './menuNameField';
import { useProjectStore } from '../store/projectStore';
import type { GuiMenu, GuiElement, SlotItem, SpecialRole } from '../model/gui';
import { createMenu } from '../model/gui';
import { DesignerCanvas, type Tool, type ShapeStyle } from './DesignerCanvas';
import { PropertiesPanel } from './PropertiesPanel';
import { LayersPanel } from './LayersPanel';
import { PreviewPanel } from './PreviewPanel';
import { MenuList } from './MenuList';
import { McText } from './McTextView';
import { visibleLength } from './mcText';
import {
  replaceMenu, deleteElements, duplicateElements, moveElements, mirrorElements, groupElements, ungroupElements, fillSlots,
  presetSlot, presetShape, defaultSlotForRole, newImageElement, expandSelection, uniqueMenuName, newId,
} from './designerOps';
import { fileToAsset, quantizeElement } from './images';
import { gridOf } from './rasterize';
import { FAMILIES } from './palette';
import { pickFile } from '../ui/download';

const PRESETS: { role: SpecialRole | 'filler-shape' | 'border-shape'; label: string; title: string }[] = [
  { role: 'border-shape', label: '▢ Border', title: 'Glass-pane border around the menu' },
  { role: 'filler-shape', label: '▩ Filler', title: 'Fill every empty slot with glass panes (bottom layer)' },
  { role: 'back', label: '← Back', title: 'Back button that opens another menu' },
  { role: 'close', label: '✖ Close', title: 'Close button' },
  { role: 'prev', label: '◀ Prev', title: 'Previous page button' },
  { role: 'next', label: 'Next ▶', title: 'Next page button' },
  { role: 'toggle', label: '◐ Toggle', title: 'Toggle button with two states' },
  { role: 'placeholder', label: '☺ Head', title: 'Dynamic player head placeholder' },
];

const TOOLS: { id: Tool; label: string; key: string; title: string }[] = [
  { id: 'select', label: '↖', key: 'V', title: 'Select / move (V)' },
  { id: 'pan', label: '✋', key: 'H', title: 'Pan (H)' },
  { id: 'fill', label: '🖌', key: 'B', title: 'Fill slots with the brush item (B)' },
  { id: 'erase', label: '⌫', key: 'E', title: 'Erase slot items (E)' },
  { id: 'rect', label: '▭', key: 'R', title: 'Rectangle (R)' },
  { id: 'circle', label: '◯', key: 'C', title: 'Circle / ellipse (C)' },
  { id: 'line', label: '╱', key: 'L', title: 'Line (L)' },
  { id: 'polygon', label: '⬠', key: 'P', title: 'Polygon (P)' },
];

export function GuiDesigner() {
  const project = useProjectStore((s) => s.project);
  const updateProject = useProjectStore((s) => s.updateProject);
  const pushToast = useProjectStore((s) => s.pushToast);
  const menus = project.menus;

  const [activeId, setActiveId] = useState<string | null>(menus[0]?.id ?? null);
  const [selection, setSelection] = useState<string[]>([]);
  const [selectedSlots, setSelectedSlots] = useState<number[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [brush, setBrush] = useState<SlotItem>({ material: 'DIAMOND', amount: 1 });
  const [shapeStyle, setShapeStyle] = useState<ShapeStyle>({ color: '#4C97FF', family: 'stained_glass_pane', filled: true, opacity: 1, dither: false });
  const [darkBg, setDarkBg] = useState(false);
  const [rightTab, setRightTab] = useState<'props' | 'layers' | 'preview'>('props');
  const [clipboard, setClipboard] = useState<GuiElement[]>([]);
  const [polygonPoints, setPolygonPoints] = useState(0);
  const [polygonFinish, setPolygonFinish] = useState(0);
  const [polygonCancel, setPolygonCancel] = useState(0);

  const menu = menus.find((m) => m.id === activeId) ?? menus[0];
  useEffect(() => { if (!menus.some((m) => m.id === activeId)) setActiveId(menus[0]?.id ?? null); }, [menus, activeId]);
  useEffect(() => { setSelection([]); setSelectedSlots([]); }, [activeId]);

  /* ---------- history (per menu) ---------- */
  const history = useRef<Map<string, { undo: GuiMenu[]; redo: GuiMenu[] }>>(new Map());
  const hist = (id: string) => {
    let h = history.current.get(id);
    if (!h) { h = { undo: [], redo: [] }; history.current.set(id, h); }
    return h;
  };
  const commit = useCallback((next: GuiMenu) => {
    const cur = useProjectStore.getState().project.menus.find((m) => m.id === next.id);
    if (cur && cur !== next) {
      const h = hist(next.id);
      h.undo.push(cur);
      if (h.undo.length > 100) h.undo.shift();
      h.redo = [];
    }
    updateProject((p) => ({ ...p, menus: replaceMenu(p.menus, next) }));
  }, [updateProject]);
  const undo = useCallback(() => {
    if (!menu) return;
    const h = hist(menu.id);
    const prev = h.undo.pop();
    if (!prev) return;
    h.redo.push(menu);
    updateProject((p) => ({ ...p, menus: replaceMenu(p.menus, prev) }));
  }, [menu, updateProject]);
  const redo = useCallback(() => {
    if (!menu) return;
    const h = hist(menu.id);
    const next = h.redo.pop();
    if (!next) return;
    h.undo.push(menu);
    updateProject((p) => ({ ...p, menus: replaceMenu(p.menus, next) }));
  }, [menu, updateProject]);
  const canUndo = menu ? (history.current.get(menu.id)?.undo.length ?? 0) > 0 : false;
  const canRedo = menu ? (history.current.get(menu.id)?.redo.length ?? 0) > 0 : false;

  const setMenus = (list: GuiMenu[]) => updateProject((p) => ({ ...p, menus: list }));

  /* ---------- image quantization ---------- */
  const quantizing = useRef(new Set<string>());
  useEffect(() => {
    for (const m of menus) {
      for (const el of m.elements) {
        if (el.kind !== 'image' || el.cells || quantizing.current.has(el.id)) continue;
        const asset = project.assets.find((a) => a.id === el.assetId);
        if (!asset) continue;
        quantizing.current.add(el.id);
        quantizeElement(el, asset)
          .then((cells) => {
            updateProject((p) => ({ ...p, menus: p.menus.map((mm) => (mm.id === m.id ? { ...mm, elements: mm.elements.map((e) => (e.id === el.id && e.kind === 'image' && !e.cells ? { ...e, cells } : e)) } : mm)) }));
          })
          .catch((e) => pushToast('error', `Image conversion failed: ${(e as Error).message}`))
          .finally(() => quantizing.current.delete(el.id));
      }
    }
  }, [menus, project.assets, updateProject, pushToast]);

  /* ---------- actions ---------- */
  const select = (ids: string[], slots: number[]) => { setSelection(ids); setSelectedSlots(slots); if (ids.length && rightTab === 'preview') setRightTab('props'); };
  const addElement = (el: GuiElement, bottom = false) => {
    if (!menu) return;
    commit({ ...menu, elements: bottom ? [el, ...menu.elements] : [...menu.elements, el] });
    select([el.id], []);
  };
  const addPreset = (role: (typeof PRESETS)[number]['role']) => {
    if (!menu) return;
    if (role === 'border-shape') return addElement(presetShape(menu, 'border'), true);
    if (role === 'filler-shape') return addElement(presetShape(menu, 'filler'), true);
    const slot = selectedSlots[0] ?? defaultSlotForRole(menu, role);
    const other = menus.find((m) => m.id !== menu.id)?.name;
    const el = presetSlot(menu, role, slot, other);
    // Replace an existing slot element at that slot.
    const without = menu.elements.filter((e) => !(e.kind === 'slot' && e.slot === slot));
    commit({ ...menu, elements: [...without, el] });
    select([el.id], []);
  };
  const deleteSel = () => { if (menu && selection.length) { commit(deleteElements(menu, selection)); select([], []); } };
  const duplicateSel = () => { if (menu && selection.length) { const r = duplicateElements(menu, selection); commit(r.menu); select(r.newIds, []); } };
  const copySel = () => { if (menu) setClipboard(menu.elements.filter((e) => expandSelection(menu, selection).includes(e.id))); };
  const paste = () => {
    if (!menu || clipboard.length === 0) return;
    const temp: GuiMenu = { ...menu, elements: [...menu.elements, ...clipboard.filter((c) => !menu.elements.some((e) => e.id === c.id))] };
    const r = duplicateElements(temp, clipboard.map((c) => c.id));
    // Keep only the duplicates (not the temporary originals from another menu).
    const added = r.menu.elements.filter((e) => r.newIds.includes(e.id));
    commit({ ...menu, elements: [...menu.elements, ...added] });
    select(r.newIds, []);
  };
  const fillSelected = () => { if (menu && selectedSlots.length) { commit(fillSlots(menu, selectedSlots, brush)); select([], []); } };
  const nudge = (dx: number, dy: number) => { if (menu && selection.length) commit(moveElements(menu, selection, dx, dy)); };

  const importImages = async (files: File[]) => {
    if (!menu) return;
    for (const f of files) {
      if (!f.type.startsWith('image/')) { pushToast('error', `${f.name} is not an image.`); continue; }
      try {
        const asset = await fileToAsset(f);
        const g = gridOf(menu);
        const ratio = asset.width / asset.height;
        let w = g.cols, h = Math.max(1, Math.round(g.cols / ratio));
        if (h > g.rows) { h = g.rows; w = Math.max(1, Math.round(g.rows * ratio)); }
        const el = newImageElement(asset.id, f.name.replace(/\.[^.]+$/, ''), w, h);
        updateProject((p) => ({ ...p, assets: [...p.assets, asset] }));
        addElement(el);
        setRightTab('props');
      } catch (e) {
        pushToast('error', `Could not import ${f.name}: ${(e as Error).message}`);
      }
    }
  };

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (!document.querySelector('.gd')) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
      if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); copySel(); return; }
      if (mod && e.key.toLowerCase() === 'v') { e.preventDefault(); paste(); return; }
      if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSel(); return; }
      if (mod && e.key.toLowerCase() === 'g') { e.preventDefault(); if (menu) commit(e.shiftKey ? ungroupElements(menu, selection) : groupElements(menu, selection)); return; }
      if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); if (menu) select(menu.elements.filter((x) => !x.locked && x.kind !== 'group').map((x) => x.id), []); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSel(); return; }
      if (e.key === 'Escape') { if (tool === 'polygon') setPolygonCancel((n) => n + 1); else select([], []); setTool('select'); return; }
      if (e.key === 'Enter' && tool === 'polygon') { setPolygonFinish((n) => n + 1); return; }
      if (e.key.startsWith('Arrow')) {
        e.preventDefault();
        nudge(e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0);
        return;
      }
      const toolKey = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (toolKey && !mod) setTool(toolKey.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const titleLen = menu ? visibleLength(menu.title) : 0;
  const polygonHint = useMemo(() => (tool === 'polygon' && polygonPoints > 0 ? `${polygonPoints} pt` : ''), [tool, polygonPoints]);

  if (!menu) {
    return (
      <div className="gd">
        <div className="gd-toolbar"><strong>Menus</strong><span className="muted-small">Design chest, hopper, dispenser and anvil GUIs; open them from blocks with “open menu”.</span></div>
        <MenuList menus={menus} activeId={null} onSelect={setActiveId} onChange={setMenus} />
        <div className="gd-empty">
          <div>
            <p>No menus yet.</p>
            <button type="button" className="btn primary" onClick={() => { const m = createMenu(uniqueMenuName(menus, 'Main')); setMenus([...menus, m]); setActiveId(m.id); }}>Create your first menu</button>
          </div>
        </div>
        <div className="gd-side right" />
      </div>
    );
  }

  return (
    <div className="gd">
      <div className="gd-toolbar" role="toolbar" aria-label="Designer tools">
        <div className="group" role="group" aria-label="Tools">
          {TOOLS.map((t) => (
            <button key={t.id} type="button" className={`tool ${tool === t.id ? 'active' : ''}`} aria-pressed={tool === t.id} aria-label={t.title} title={t.title} onClick={() => setTool(t.id)}>{t.label}</button>
          ))}
          {tool === 'polygon' ? <button type="button" className="btn" onClick={() => setPolygonFinish((n) => n + 1)} title="Finish polygon (Enter)">Finish {polygonHint}</button> : null}
        </div>
        <div className="group" role="group" aria-label="Edit">
          <button type="button" disabled={!canUndo} onClick={undo} title="Undo (Ctrl+Z)">↶</button>
          <button type="button" disabled={!canRedo} onClick={redo} title="Redo (Ctrl+Shift+Z)">↷</button>
          <button type="button" disabled={!selection.length} onClick={copySel} title="Copy (Ctrl+C)">Copy</button>
          <button type="button" disabled={!clipboard.length} onClick={paste} title="Paste (Ctrl+V)">Paste</button>
          <button type="button" disabled={!selection.length} onClick={duplicateSel} title="Duplicate (Ctrl+D)">Dup</button>
          <button type="button" disabled={!selection.length} onClick={deleteSel} title="Delete">🗑</button>
          <button type="button" disabled={!selection.length} onClick={() => commit(mirrorElements(menu, selection, 'horizontal'))} title="Flip horizontally">⇄</button>
          <button type="button" disabled={!selection.length} onClick={() => commit(mirrorElements(menu, selection, 'vertical'))} title="Flip vertically">⇅</button>
          <button type="button" disabled={!selectedSlots.length} onClick={fillSelected} title="Fill selected slots with the brush item">Fill {selectedSlots.length ? `(${selectedSlots.length})` : ''}</button>
        </div>
        <div className="group" role="group" aria-label="Presets">
          {PRESETS.map((pr) => <button key={pr.role} type="button" onClick={() => addPreset(pr.role)} title={pr.title}>{pr.label}</button>)}
          <button type="button" onClick={async () => { const f = await pickFile('image/png,image/jpeg,image/svg+xml,image/webp,image/gif'); if (f) importImages([f]); }} title="Import an image (PNG/JPG/SVG) — or drop it on the canvas">🖼 Image…</button>
        </div>
        <div className="group" role="group" aria-label="Shape style">
          <label className="inline" title="Shape colour"><input type="color" aria-label="Shape colour" value={shapeStyle.color.toLowerCase()} onChange={(e) => setShapeStyle({ ...shapeStyle, color: e.target.value.toUpperCase() })} /></label>
          <select aria-label="Shape item family" value={shapeStyle.family} onChange={(e) => setShapeStyle({ ...shapeStyle, family: e.target.value as ShapeStyle['family'] })}>{FAMILIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
          <label className="inline"><input type="checkbox" checked={shapeStyle.filled} onChange={(e) => setShapeStyle({ ...shapeStyle, filled: e.target.checked })} /> filled</label>
          <label className="inline" title="Opacity">α <input type="range" min={0.05} max={1} step={0.05} value={shapeStyle.opacity} aria-label="Shape opacity" style={{ width: 60 }} onChange={(e) => setShapeStyle({ ...shapeStyle, opacity: Number(e.target.value) })} /></label>
        </div>
        <div className="group" role="group" aria-label="View">
          <label className="inline"><input type="checkbox" checked={darkBg} onChange={(e) => setDarkBg(e.target.checked)} /> dark preview</label>
        </div>
      </div>

      <MenuList menus={menus} activeId={menu.id} onSelect={setActiveId} onChange={setMenus} />

      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '6px 10px', borderBottom: '1px solid var(--border)', background: 'var(--panel)' }}>
          <label htmlFor="gd-title" className="muted-small">Title</label>
          <input id="gd-title" value={menu.title} style={{ flex: 1, font: 'inherit', padding: '4px 8px', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--bg)', color: 'var(--text)' }} onChange={(e) => commit({ ...menu, title: e.target.value })} spellCheck={false} />
          <span className="mc-preview" style={{ background: darkBg ? '#3b3b3b' : '#c6c6c6', color: darkBg ? '#ddd' : '#3f3f3f', padding: '3px 8px', borderRadius: 4, minWidth: 120 }} aria-label="Title preview"><McText text={menu.title} defaultColor={darkBg ? '#dddddd' : '#3f3f3f'} /></span>
          <span className={titleLen > 32 ? 'warn' : 'muted-small'} style={{ color: titleLen > 32 ? 'var(--warning)' : undefined }}>{titleLen}/32</span>
        </div>
        <DesignerCanvas
          menu={menu}
          assets={project.assets}
          selection={selection}
          selectedSlots={selectedSlots}
          tool={tool}
          brush={brush}
          shapeStyle={shapeStyle}
          darkBg={darkBg}
          onSelect={select}
          onCommit={commit}
          onToolDone={() => setTool('select')}
          onDropFiles={importImages}
          onPolygonPoints={setPolygonPoints}
          polygonFinishSignal={polygonFinish}
          polygonCancelSignal={polygonCancel}
        />
      </div>

      <div className="gd-side right">
        <div className="gd-tabs" role="tablist">
          {(['props', 'layers', 'preview'] as const).map((t) => (
            <button key={t} role="tab" type="button" aria-selected={rightTab === t} className={rightTab === t ? 'active' : ''} onClick={() => setRightTab(t)}>
              {t === 'props' ? 'Properties' : t === 'layers' ? `Layers (${menu.elements.length})` : 'Preview'}
            </button>
          ))}
        </div>
        <div role="tabpanel" style={{ overflow: 'auto', flex: 1 }}>
          {rightTab === 'props' ? (
            <PropertiesPanel menu={menu} menus={menus} assets={project.assets} selection={selection} selectedSlots={selectedSlots} brush={brush} onBrush={setBrush} onChange={commit} onFillSelected={fillSelected} />
          ) : rightTab === 'layers' ? (
            <LayersPanel menu={menu} selection={selection} onSelect={(ids) => select(ids, [])} onChange={commit} />
          ) : (
            <PreviewPanel menu={menu} dark={darkBg} />
          )}
        </div>
      </div>
    </div>
  );
}

// Re-exported for tests / other panels that want a fresh id.
export { newId as newDesignerId };

import type { ReactNode } from 'react';
import type { GuiMenu, GuiElement, SlotItem, SlotBehavior, ClickAction, ShapeElement, ImageElement, ColorFamily, ProjectAsset } from '../model/gui';
import { McIdPicker } from '../picker/McIdPicker';
import { McText } from './McTextView';
import { FAMILIES, nearestDye, hexToRgb, rgbToHex } from './palette';
import { shapeFill } from './rasterize';
import { alignElements, distributeElements, mirrorElements, prettyMaterial, type AlignMode } from './designerOps';

export interface PropertiesPanelProps {
  menu: GuiMenu;
  menus: GuiMenu[];
  assets: ProjectAsset[];
  selection: string[];
  selectedSlots: number[];
  brush: SlotItem;
  onBrush(item: SlotItem): void;
  onChange(menu: GuiMenu): void;
  onFillSelected(): void;
}

const ACTION_TYPES: { v: ClickAction['type']; label: string }[] = [
  { v: 'event', label: 'Fire block event' }, { v: 'command', label: 'Run command' }, { v: 'close', label: 'Close menu' },
  { v: 'open', label: 'Open menu' }, { v: 'page', label: 'Change page' }, { v: 'toggle', label: 'Toggle item' }, { v: 'none', label: 'Nothing' },
];

export function PropertiesPanel(p: PropertiesPanelProps) {
  const els = p.selection.map((id) => p.menu.elements.find((e) => e.id === id)).filter((e): e is GuiElement => !!e);
  const patch = (id: string, fn: (e: GuiElement) => GuiElement) => p.onChange({ ...p.menu, elements: p.menu.elements.map((e) => (e.id === id ? fn(e) : e)) });

  if (els.length === 0) {
    return (
      <div className="gd-props">
        <h4 style={{ padding: 0 }}>Brush</h4>
        <div className="muted-small">The item painted by the Fill tool and used for new slot items.</div>
        <ItemEditor item={p.brush} onChange={p.onBrush} />
        {p.selectedSlots.length ? (
          <>
            <div className="muted-small">{p.selectedSlots.length} empty slot{p.selectedSlots.length > 1 ? 's' : ''} selected</div>
            <button type="button" className="btn primary" onClick={p.onFillSelected}>Fill selected slots with brush</button>
          </>
        ) : <div className="muted-small">Select a slot or element on the canvas to edit it.</div>}
      </div>
    );
  }

  if (els.length > 1) {
    const ids = els.map((e) => e.id);
    const al = (mode: AlignMode) => p.onChange(alignElements(p.menu, ids, mode));
    return (
      <div className="gd-props">
        <h4 style={{ padding: 0 }}>{els.length} elements selected</h4>
        <span className="muted-small">Align</span>
        <div className="actions">
          <button type="button" className="btn" onClick={() => al('left')}>⇤ Left</button>
          <button type="button" className="btn" onClick={() => al('centerX')}>↔ Centre</button>
          <button type="button" className="btn" onClick={() => al('right')}>⇥ Right</button>
          <button type="button" className="btn" onClick={() => al('top')}>⤒ Top</button>
          <button type="button" className="btn" onClick={() => al('centerY')}>↕ Middle</button>
          <button type="button" className="btn" onClick={() => al('bottom')}>⤓ Bottom</button>
        </div>
        <span className="muted-small">Distribute (3+ elements)</span>
        <div className="actions">
          <button type="button" className="btn" disabled={els.length < 3} onClick={() => p.onChange(distributeElements(p.menu, ids, 'x'))}>Horizontally</button>
          <button type="button" className="btn" disabled={els.length < 3} onClick={() => p.onChange(distributeElements(p.menu, ids, 'y'))}>Vertically</button>
        </div>
        <span className="muted-small">Mirror</span>
        <div className="actions">
          <button type="button" className="btn" onClick={() => p.onChange(mirrorElements(p.menu, ids, 'horizontal'))}>⇄ Flip horizontal</button>
          <button type="button" className="btn" onClick={() => p.onChange(mirrorElements(p.menu, ids, 'vertical'))}>⇅ Flip vertical</button>
        </div>
      </div>
    );
  }

  const el = els[0];
  const common = (
    <>
      <div className="field"><label htmlFor="pp-name">Layer name</label><input id="pp-name" value={el.name} onChange={(e) => patch(el.id, (x) => ({ ...x, name: e.target.value }))} /></div>
      <div className="row">
        <label className="check"><input type="checkbox" checked={el.locked} onChange={(e) => patch(el.id, (x) => ({ ...x, locked: e.target.checked }))} /> Locked</label>
        <label className="check"><input type="checkbox" checked={el.hidden} onChange={(e) => patch(el.id, (x) => ({ ...x, hidden: e.target.checked }))} /> Hidden</label>
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={() => p.onChange(mirrorElements(p.menu, [el.id], 'horizontal'))}>⇄ Flip H</button>
        <button type="button" className="btn" onClick={() => p.onChange(mirrorElements(p.menu, [el.id], 'vertical'))}>⇅ Flip V</button>
        <button type="button" className="btn" onClick={() => p.onChange(alignElements(p.menu, [el.id], 'centerX'))}>↔ Centre</button>
      </div>
    </>
  );

  if (el.kind === 'group') {
    return <div className="gd-props"><h4 style={{ padding: 0 }}>Group</h4>{common}<div className="muted-small">{el.children.length} children. Select a child to edit it; move the group by dragging on the canvas.</div></div>;
  }

  if (el.kind === 'slot') {
    return (
      <div className="gd-props">
        <h4 style={{ padding: 0 }}>Slot item {el.role ? <span className="muted-small">· {el.role}</span> : null}</h4>
        {common}
        <div className="field"><label htmlFor="pp-slot">Slot index</label><input id="pp-slot" type="number" min={0} value={el.slot} onChange={(e) => patch(el.id, (x) => ({ ...x, slot: Math.max(0, Number(e.target.value) || 0) }))} /></div>
        <ItemEditor item={el.item} onChange={(item) => patch(el.id, (x) => ({ ...x, item }))} />
        {el.role === 'toggle' || el.altItem ? (
          <>
            <span className="muted-small">Alternate item (toggled state)</span>
            <ItemEditor item={el.altItem ?? { material: 'GRAY_DYE', amount: 1 }} onChange={(altItem) => patch(el.id, (x) => ({ ...x, altItem }))} />
          </>
        ) : null}
        <BehaviorEditor behavior={el.behavior} menus={p.menus.filter((m) => m.id !== p.menu.id)} onChange={(behavior) => patch(el.id, (x) => ({ ...x, behavior }))} />
      </div>
    );
  }

  if (el.kind === 'shape') return <ShapeProps el={el} patch={patch} common={common} menus={p.menus.filter((m) => m.id !== p.menu.id)} />;
  return <ImageProps el={el} patch={patch} common={common} assets={p.assets} menus={p.menus.filter((m) => m.id !== p.menu.id)} />;
}

export function ItemEditor({ item, onChange }: { item: SlotItem; onChange(item: SlotItem): void }) {
  const set = (patch: Partial<SlotItem>) => onChange({ ...item, ...patch });
  const lore = (item.lore ?? []).join('\n');
  return (
    <>
      <div className="field"><span>Item</span><McIdPicker kind="item" value={item.material} onChange={(material) => set({ material })} aria-label="Slot item" /></div>
      <div className="row">
        <div className="field"><label htmlFor="ie-amount">Amount</label><input id="ie-amount" type="number" min={1} max={64} value={item.amount} onChange={(e) => set({ amount: Math.max(1, Math.min(99, Number(e.target.value) || 1)) })} /></div>
        <div className="field"><label htmlFor="ie-cmd">Custom model data</label><input id="ie-cmd" type="number" min={0} value={item.customModelData ?? ''} onChange={(e) => set({ customModelData: e.target.value === '' ? undefined : Number(e.target.value) })} /></div>
      </div>
      {item.amount > 64 ? <div className="warn">Stacks above 64 are not valid in Minecraft.</div> : null}
      <div className="field"><label htmlFor="ie-name">Display name (& colour codes)</label><input id="ie-name" value={item.name ?? ''} placeholder={prettyMaterial(item.material)} onChange={(e) => set({ name: e.target.value || undefined })} /></div>
      <div className="field"><label htmlFor="ie-lore">Lore (one line each)</label><textarea id="ie-lore" value={lore} onChange={(e) => set({ lore: e.target.value ? e.target.value.split('\n') : undefined })} /></div>
      <div className="mc-preview" aria-label="Tooltip preview">
        <div><McText text={item.name && item.name !== '&r' ? item.name : prettyMaterial(item.material)} /></div>
        {(item.lore ?? []).map((l, i) => <div key={i} className="lore"><McText text={l} defaultColor="#AA00AA" /></div>)}
      </div>
      <div className="row">
        <label className="check"><input type="checkbox" checked={!!item.glow} onChange={(e) => set({ glow: e.target.checked || undefined })} /> Enchant glow</label>
        <label className="check"><input type="checkbox" checked={!!item.hideTooltip} onChange={(e) => set({ hideTooltip: e.target.checked || undefined })} /> Hide tooltip</label>
      </div>
      <div className="field">
        <label htmlFor="ie-dyn">Dynamic content</label>
        <select id="ie-dyn" value={item.dynamic?.source ?? ''} onChange={(e) => set({ dynamic: e.target.value === 'playerHead' ? { source: 'playerHead' } : e.target.value === 'variable' ? { source: 'variable', variable: 'score' } : undefined })}>
          <option value="">None (static item)</option>
          <option value="playerHead">Viewer's player head</option>
          <option value="variable">Script variable value ({'{value}'} in name/lore)</option>
        </select>
      </div>
      {item.dynamic?.source === 'variable' ? <div className="field"><label htmlFor="ie-var">Variable name</label><input id="ie-var" value={item.dynamic.variable} onChange={(e) => set({ dynamic: { source: 'variable', variable: e.target.value } })} /></div> : null}
      {item.dynamic?.source === 'playerHead' ? <div className="field"><label htmlFor="ie-head">Player (blank = viewer)</label><input id="ie-head" value={item.dynamic.player ?? ''} onChange={(e) => set({ dynamic: { source: 'playerHead', player: e.target.value || undefined } })} /></div> : null}
    </>
  );
}

function ActionEditor({ label, action, menus, onChange }: { label: string; action: ClickAction; menus: GuiMenu[]; onChange(a: ClickAction): void }) {
  const change = (type: ClickAction['type']) => {
    switch (type) {
      case 'command': onChange({ type, command: 'say Hello', asConsole: false }); break;
      case 'open': onChange({ type, menu: menus[0]?.name ?? '' }); break;
      case 'page': onChange({ type, direction: 'next' }); break;
      default: onChange({ type } as ClickAction);
    }
  };
  const id = `act-${label.replace(/\W/g, '')}`;
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} value={action.type} onChange={(e) => change(e.target.value as ClickAction['type'])}>{ACTION_TYPES.map((a) => <option key={a.v} value={a.v}>{a.label}</option>)}</select>
      {action.type === 'command' ? (
        <>
          <input aria-label="Command" value={action.command} placeholder="command without /" onChange={(e) => onChange({ ...action, command: e.target.value })} />
          <label className="check"><input type="checkbox" checked={action.asConsole} onChange={(e) => onChange({ ...action, asConsole: e.target.checked })} /> Run as console</label>
        </>
      ) : null}
      {action.type === 'open' ? (
        <input aria-label="Menu to open" list="gd-menu-names" value={action.menu} onChange={(e) => onChange({ ...action, menu: e.target.value })} />
      ) : null}
      {action.type === 'page' ? (
        <select aria-label="Page direction" value={action.direction} onChange={(e) => onChange({ ...action, direction: e.target.value as 'next' | 'prev' })}><option value="next">Next page</option><option value="prev">Previous page</option></select>
      ) : null}
    </div>
  );
}

export function BehaviorEditor({ behavior, menus, onChange }: { behavior: SlotBehavior; menus: GuiMenu[]; onChange(b: SlotBehavior): void }) {
  return (
    <>
      <h4 style={{ padding: '6px 0 0' }}>Behaviour</h4>
      <datalist id="gd-menu-names">{menus.map((m) => <option key={m.id} value={m.name} />)}</datalist>
      <label className="check"><input type="checkbox" checked={behavior.locked} onChange={(e) => onChange({ ...behavior, locked: e.target.checked })} /> Locked (players cannot take the item)</label>
      <ActionEditor label="Left click" action={behavior.left} menus={menus} onChange={(left) => onChange({ ...behavior, left })} />
      <ActionEditor label="Right click" action={behavior.right} menus={menus} onChange={(right) => onChange({ ...behavior, right })} />
      <ActionEditor label="Shift + left click" action={behavior.shiftLeft} menus={menus} onChange={(shiftLeft) => onChange({ ...behavior, shiftLeft })} />
      <ActionEditor label="Shift + right click" action={behavior.shiftRight} menus={menus} onChange={(shiftRight) => onChange({ ...behavior, shiftRight })} />
    </>
  );
}

export function FamilySelect({ value, onChange, id }: { value: ColorFamily; onChange(f: ColorFamily): void; id: string }) {
  return <select id={id} value={value} onChange={(e) => onChange(e.target.value as ColorFamily)}>{FAMILIES.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>;
}

function ShapeProps({ el, patch, common, menus }: { el: ShapeElement; patch(id: string, fn: (e: GuiElement) => GuiElement): void; common: ReactNode; menus: GuiMenu[] }) {
  const set = (fields: Partial<ShapeElement>) => patch(el.id, (x) => ({ ...(x as ShapeElement), ...fields }));
  const snap = nearestDye(el.color, el.family);
  const eff = shapeFill(el);
  const rgb = hexToRgb(el.color);
  const num = (label: string, key: 'x' | 'y' | 'w' | 'h' | 'x2' | 'y2', min = 0) => (
    <div className="field"><label htmlFor={`sp-${key}`}>{label}</label><input id={`sp-${key}`} type="number" step={1} min={min} value={el[key] ?? 0} onChange={(e) => set({ [key]: Number(e.target.value) })} /></div>
  );
  return (
    <div className="gd-props">
      <h4 style={{ padding: 0 }}>{el.shape[0].toUpperCase() + el.shape.slice(1)} shape</h4>
      {common}
      {el.shape === 'line' ? <div className="row4">{num('x1', 'x')}{num('y1', 'y')}{num('x2', 'x2')}{num('y2', 'y2')}</div>
        : el.shape === 'polygon' ? <div className="muted-small">{el.points?.length ?? 0} points. Move it with the arrow keys or by dragging.</div>
        : <div className="row4">{num('X', 'x')}{num('Y', 'y')}{num('W', 'w', 1)}{num('H', 'h', 1)}</div>}
      {el.shape !== 'line' ? <label className="check"><input type="checkbox" checked={el.filled} onChange={(e) => set({ filled: e.target.checked })} /> Filled (otherwise outline)</label> : null}
      <div className="field">
        <label htmlFor="sp-color">Colour</label>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <input id="sp-color" type="color" value={toColorInput(el.color)} onChange={(e) => set({ color: e.target.value.toUpperCase() })} />
          <input aria-label="Hex colour" value={el.color} style={{ width: 90 }} onChange={(e) => { const v = e.target.value; if (/^#[0-9a-fA-F]{6}$/.test(v)) set({ color: v.toUpperCase() }); }} />
          <span className="muted-small">rgb({rgb.r}, {rgb.g}, {rgb.b})</span>
        </div>
      </div>
      <div className="field"><label htmlFor="sp-family">Item family</label><FamilySelect id="sp-family" value={el.family} onChange={(family) => set({ family })} /></div>
      <div className="muted-small"><span className="swatch" style={{ background: snap.hex }} />Nearest: <b>{prettyMaterial(snap.material)}</b>{eff.material !== snap.material ? <> → with opacity <b>{prettyMaterial(eff.material)}</b></> : null}</div>
      <div className="field">
        <label htmlFor="sp-opacity">Opacity {Math.round(el.opacity * 100)}%</label>
        <input id="sp-opacity" type="range" min={0.05} max={1} step={0.05} value={el.opacity} onChange={(e) => set({ opacity: Number(e.target.value) })} />
      </div>
      <label className="check"><input type="checkbox" checked={el.dither} onChange={(e) => set({ dither: e.target.checked })} /> Simulate opacity by dithering (holes) instead of shade blending</label>
      {el.opacity < 1 ? <div className="warn">⚠ Vanilla inventories cannot show real transparency. Opacity is faked by {el.dither ? 'leaving a dithered pattern of empty slots' : 'blending toward the background grey and snapping to the nearest item'}.</div> : null}
      <BehaviorEditor behavior={el.behavior} menus={menus} onChange={(behavior) => set({ behavior })} />
    </div>
  );
}

function ImageProps({ el, patch, common, assets, menus }: { el: ImageElement; patch(id: string, fn: (e: GuiElement) => GuiElement): void; common: ReactNode; assets: ProjectAsset[]; menus: GuiMenu[] }) {
  const set = (fields: Partial<ImageElement>, requantize = true) => patch(el.id, (x) => ({ ...(x as ImageElement), ...fields, ...(requantize ? { cells: undefined } : {}) }));
  const asset = assets.find((a) => a.id === el.assetId);
  const num = (label: string, key: 'x' | 'y' | 'w' | 'h', min = 0) => (
    <div className="field"><label htmlFor={`ip-${key}`}>{label}</label><input id={`ip-${key}`} type="number" step={1} min={min} value={el[key]} onChange={(e) => set({ [key]: Number(e.target.value) }, key === 'w' || key === 'h')} /></div>
  );
  return (
    <div className="gd-props">
      <h4 style={{ padding: 0 }}>Image</h4>
      {common}
      <div className="muted-small">{asset ? `${asset.name} · ${asset.width}×${asset.height}px` : 'Asset missing'}</div>
      {asset ? <img src={asset.dataUrl} alt={asset.name} style={{ maxWidth: '100%', maxHeight: 80, imageRendering: 'pixelated', border: '1px solid var(--border)', borderRadius: 4 }} /> : null}
      <div className="field">
        <label htmlFor="ip-mode">Mode</label>
        <select id="ip-mode" value={el.mode} onChange={(e) => set({ mode: e.target.value as ImageElement['mode'] }, false)}>
          <option value="slots">Pixel art in slots (vanilla, no resource pack)</option>
          <option value="background">GUI background texture (needs the resource pack)</option>
        </select>
      </div>
      {el.mode === 'background' ? (
        <div className="warn">Shown as a custom font glyph behind the inventory. Players need the generated resource pack; vanilla clients without it see a plain inventory. One background per menu.</div>
      ) : (
        <>
          <div className="row4">{num('X', 'x')}{num('Y', 'y')}{num('W', 'w', 1)}{num('H', 'h', 1)}</div>
          <div className="field"><label htmlFor="ip-family">Item family</label><FamilySelect id="ip-family" value={el.family} onChange={(family) => set({ family })} /></div>
          <div className="field"><label htmlFor="ip-dither">Dither {Math.round(el.dither * 100)}%</label><input id="ip-dither" type="range" min={0} max={1} step={0.05} value={el.dither} onChange={(e) => set({ dither: Number(e.target.value) })} /></div>
          <div className="field"><label htmlFor="ip-contrast">Contrast {el.contrast > 0 ? '+' : ''}{Math.round(el.contrast * 100)}%</label><input id="ip-contrast" type="range" min={-1} max={1} step={0.05} value={el.contrast} onChange={(e) => set({ contrast: Number(e.target.value) })} /></div>
          <div className="muted-small">{el.cells ? `${el.cells.filter(Boolean).length} filled cells` : 'Converting…'}</div>
          <BehaviorEditor behavior={el.behavior} menus={menus} onChange={(behavior) => set({ behavior }, false)} />
        </>
      )}
    </div>
  );
}

function toColorInput(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.toLowerCase() : rgbToHex(hexToRgb(hex)).toLowerCase();
}

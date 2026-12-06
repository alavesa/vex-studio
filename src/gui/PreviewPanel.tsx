import { useMemo, useState } from 'react';
import type { GuiMenu } from '../model/gui';
import { MENU_COLUMNS } from '../model/gui';
import { rasterizeMenu } from './rasterize';
import { materialColor, materialAbbrev, isDark } from './palette';
import { McText } from './McTextView';
import { visibleLength } from './mcText';

export function PreviewPanel({ menu, dark }: { menu: GuiMenu; dark: boolean }) {
  const raster = useMemo(() => rasterizeMenu(menu, dark), [menu, dark]);
  const [hover, setHover] = useState<number | null>(null);
  const cols = MENU_COLUMNS[menu.type];
  const total = Object.keys(raster.slots).length;
  const count = menu.type === 'chest' ? 9 * menu.rows : menu.type === 'hopper' ? 5 : menu.type === 'anvil' ? 3 : 9;
  const warnings = [...raster.warnings];
  if (visibleLength(menu.title) > 32) warnings.push('The title is longer than 32 characters and may be cut off.');
  const overlapping = menu.elements.filter((e) => !e.hidden && e.kind !== 'group' && !Object.values(raster.owners).includes(e.id) && (e.kind !== 'image' || e.mode !== 'background'));
  for (const e of overlapping) warnings.push(`"${e.name}" is completely covered by elements above it.`);

  const cell = (i: number) => {
    const s = raster.slots[i];
    const color = s ? materialColor(s.item.material) : '';
    return (
      <div key={i} className="cell" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} aria-label={s ? `slot ${i}: ${s.item.material}` : `slot ${i} empty`}>
        {s ? (
          <>
            <div className={`item ${s.item.glow ? 'glow' : ''}`} style={{ background: color, color: isDark(color) ? '#fff' : '#111' }}>{materialAbbrev(s.item.material)}</div>
            {s.item.amount > 1 ? <span className="amount">{s.item.amount}</span> : null}
            {hover === i && !s.item.hideTooltip ? (
              <div className="tip">
                <div><McText text={s.item.name && s.item.name !== '&r' ? s.item.name : prettyName(s.item.material)} /></div>
                {(s.item.lore ?? []).map((l, k) => <div key={k} className="lore"><McText text={l} defaultColor="#AA00AA" /></div>)}
                {s.item.dynamic ? <div className="lore">⟳ dynamic: {s.item.dynamic.source}</div> : null}
                {s.role ? <div className="lore">role: {s.role}</div> : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    );
  };

  return (
    <div className="gd-preview">
      <div className={`screen ${dark ? 'dark' : ''}`}>
        <div className="title"><McText text={menu.title} defaultColor={dark ? '#dddddd' : '#3f3f3f'} /></div>
        <div className="grid" style={{ gridTemplateColumns: `repeat(${cols}, 24px)`, marginLeft: menu.type === 'hopper' ? 48 : menu.type === 'dispenser' || menu.type === 'dropper' ? 72 : 0 }}>
          {Array.from({ length: count }, (_, i) => cell(i))}
        </div>
        <div className="player-label">Inventory</div>
        <div className="grid" style={{ gridTemplateColumns: 'repeat(9, 24px)' }}>{Array.from({ length: 27 }, (_, i) => <div key={i} className="cell" />)}</div>
        <div className="grid hotbar" style={{ gridTemplateColumns: 'repeat(9, 24px)' }}>{Array.from({ length: 9 }, (_, i) => <div key={i} className="cell" />)}</div>
      </div>
      <div className="muted-small" style={{ marginTop: 6 }}>{total} of {count} slots filled · hover a slot for its tooltip</div>
      {warnings.length ? (
        <ul className="gd-warnings" aria-label="Preview warnings">{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
      ) : (
        <div className="gd-ok">✓ Everything in this menu can be shown in vanilla Minecraft.</div>
      )}
    </div>
  );
}

function prettyName(material: string): string {
  return material.toLowerCase().split('_').map((w) => (w ? w[0].toUpperCase() + w.slice(1) : '')).join(' ');
}

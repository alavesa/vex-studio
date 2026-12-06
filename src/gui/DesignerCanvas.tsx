import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Stage, Layer, Rect, Text, Line, Group, Image as KImage, Transformer } from 'react-konva';
import type Konva from 'konva';
import type { KonvaEventObject } from 'konva/lib/Node';
import type { GuiMenu, GuiElement, ProjectAsset, ShapeElement, ImageElement, SlotItem, ColorFamily } from '../model/gui';
import { layoutFor, slotAt, cellAt, SLOT } from './layout';
import { rasterizeMenu, rectCells, circleCells, lineCells, polygonCells, gridOf } from './rasterize';
import { materialColor, materialAbbrev, isDark } from './palette';
import { stripMcCodes } from './mcText';
import { elementById, expandSelection, elementCells, moveElements, fillSlots, newShapeElement, elementBox } from './designerOps';

export type Tool = 'select' | 'pan' | 'rect' | 'circle' | 'line' | 'polygon' | 'fill' | 'erase';

export interface ShapeStyle {
  color: string;
  family: ColorFamily;
  filled: boolean;
  opacity: number;
  dither: boolean;
}

export interface DesignerCanvasProps {
  menu: GuiMenu;
  assets: ProjectAsset[];
  selection: string[];
  selectedSlots: number[];
  tool: Tool;
  brush: SlotItem;
  shapeStyle: ShapeStyle;
  darkBg: boolean;
  onSelect(ids: string[], slots: number[]): void;
  onCommit(menu: GuiMenu): void;
  onToolDone(): void;
  onDropFiles(files: File[]): void;
  /** Polygon-in-progress point count (for the hint). */
  onPolygonPoints?(n: number): void;
  polygonFinishSignal?: number;
  polygonCancelSignal?: number;
}

type Drag =
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'draw'; x0: number; y0: number; x1: number; y1: number }
  | { kind: 'move'; cx: number; cy: number; dx: number; dy: number; ids: string[]; moved: boolean }
  | { kind: 'paint'; slots: Set<number> }
  | null;

export function DesignerCanvas(p: DesignerCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const proxyRef = useRef<Konva.Rect>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<{ scale: number; x: number; y: number } | null>(null);
  const [drag, setDrag] = useState<Drag>(null);
  const [polygon, setPolygon] = useState<{ x: number; y: number }[]>([]);
  const [hoverCell, setHoverCell] = useState<{ cx: number; cy: number } | null>(null);
  const [dropping, setDropping] = useState(false);
  const [bgImage, setBgImage] = useState<HTMLImageElement | null>(null);

  const layout = useMemo(() => layoutFor(p.menu.type, p.menu.rows), [p.menu.type, p.menu.rows]);
  const grid = useMemo(() => gridOf(p.menu), [p.menu]);
  const raster = useMemo(() => rasterizeMenu(p.menu, p.darkBg), [p.menu, p.darkBg]);
  const selectionSet = useMemo(() => new Set(expandSelection(p.menu, p.selection)), [p.menu, p.selection]);

  // Size + initial fit.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (view || size.w < 50) return;
    const scale = Math.max(1, Math.min((size.w - 40) / layout.width, (size.h - 40) / layout.height, 4));
    setView({ scale, x: (size.w - layout.width * scale) / 2, y: 20 });
  }, [size, layout, view]);
  useEffect(() => { setView(null); }, [p.menu.id, p.menu.type, p.menu.rows]);

  // Background image (resource-pack mode) preview.
  const bgEl = p.menu.elements.find((e): e is ImageElement => e.kind === 'image' && e.mode === 'background' && !e.hidden);
  useEffect(() => {
    if (!bgEl) { setBgImage(null); return; }
    const asset = p.assets.find((a) => a.id === bgEl.assetId);
    if (!asset) { setBgImage(null); return; }
    const img = new window.Image();
    img.onload = () => setBgImage(img);
    img.src = asset.dataUrl;
  }, [bgEl?.assetId, p.assets, bgEl]);

  // Polygon finish / cancel signals from the parent (Enter / Escape / buttons).
  const finishRef = useRef(p.polygonFinishSignal);
  useEffect(() => {
    if (p.polygonFinishSignal === finishRef.current) return;
    finishRef.current = p.polygonFinishSignal;
    if (polygon.length >= 3) {
      const el = newShapeElement('polygon', { points: polygon, filled: p.shapeStyle.filled }, p.shapeStyle.color, p.shapeStyle.family);
      Object.assign(el, { opacity: p.shapeStyle.opacity, dither: p.shapeStyle.dither });
      p.onCommit({ ...p.menu, elements: [...p.menu.elements, el] });
      p.onSelect([el.id], []);
      p.onToolDone();
    }
    setPolygon([]);
    p.onPolygonPoints?.(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.polygonFinishSignal]);
  const cancelRef = useRef(p.polygonCancelSignal);
  useEffect(() => {
    if (p.polygonCancelSignal === cancelRef.current) return;
    cancelRef.current = p.polygonCancelSignal;
    setPolygon([]);
    setDrag(null);
    p.onPolygonPoints?.(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.polygonCancelSignal]);

  // Transformer attachment.
  const single = p.selection.length === 1 ? elementById(p.menu, p.selection[0]) : undefined;
  const transformable = single && !single.locked && ((single.kind === 'shape' && (single.shape === 'rect' || single.shape === 'circle')) || single.kind === 'image');
  useEffect(() => {
    const tr = trRef.current;
    if (!tr) return;
    if (transformable && proxyRef.current) tr.nodes([proxyRef.current]);
    else tr.nodes([]);
    tr.getLayer()?.batchDraw();
  }, [transformable, p.selection, p.menu]);

  /* ---------- coordinate helpers ---------- */
  const pointer = useCallback((): { px: number; py: number; cx: number; cy: number } | null => {
    const stage = stageRef.current;
    if (!stage || !view) return null;
    const pos = stage.getPointerPosition();
    if (!pos) return null;
    const px = (pos.x - view.x) / view.scale, py = (pos.y - view.y) / view.scale;
    const { cx, cy } = cellAt(layout, px, py);
    return { px, py, cx, cy };
  }, [view, layout]);

  const cellIndex = (cx: number, cy: number) => (cx < 0 || cy < 0 || cx >= grid.cols || cy >= grid.rows ? -1 : cy * grid.cols + cx);

  /* ---------- mouse handling ---------- */
  const onMouseDown = (e: KonvaEventObject<MouseEvent>) => {
    if (p.tool === 'pan') return;
    if (e.evt.button !== 0) return;
    if (e.target !== e.target.getStage() && (e.target.name() === 'proxy' || e.target.getParent()?.className === 'Transformer')) return;
    const pt = pointer();
    if (!pt) return;
    const cx = Math.floor(pt.cx), cy = Math.floor(pt.cy);
    const slot = p.menu.type === 'chest' ? cellIndex(cx, cy) : slotAt(layout, pt.px, pt.py);
    const additive = e.evt.shiftKey || e.evt.metaKey || e.evt.ctrlKey;

    switch (p.tool) {
      case 'select': {
        const owner = slot >= 0 ? raster.owners[slot] : undefined;
        const ownerEl = owner ? elementById(p.menu, owner) : undefined;
        if (ownerEl && !ownerEl.locked) {
          const ids = expandSelection(p.menu, [ownerEl.id]);
          const already = ids.every((id) => selectionSet.has(id));
          let nextSel: string[];
          if (additive) nextSel = already ? p.selection.filter((id) => !ids.includes(id)) : [...p.selection, ...ids];
          else nextSel = already ? p.selection : ids;
          if (!already || additive) p.onSelect(nextSel, additive ? p.selectedSlots : []);
          const moveIds = expandSelection(p.menu, additive && already ? nextSel : nextSel);
          setDrag({ kind: 'move', cx, cy, dx: 0, dy: 0, ids: moveIds.filter((id) => !elementById(p.menu, id)?.locked), moved: false });
        } else if (slot >= 0) {
          const has = p.selectedSlots.includes(slot);
          if (additive) p.onSelect(p.selection, has ? p.selectedSlots.filter((s) => s !== slot) : [...p.selectedSlots, slot]);
          else p.onSelect([], [slot]);
          setDrag({ kind: 'marquee', x0: pt.cx, y0: pt.cy, x1: pt.cx, y1: pt.cy });
        } else {
          if (!additive) p.onSelect([], []);
          setDrag({ kind: 'marquee', x0: pt.cx, y0: pt.cy, x1: pt.cx, y1: pt.cy });
        }
        break;
      }
      case 'rect':
      case 'circle':
      case 'line':
        setDrag({ kind: 'draw', x0: cx, y0: cy, x1: cx, y1: cy });
        break;
      case 'polygon': {
        const next = [...polygon, { x: cx + 0.5, y: cy + 0.5 }];
        setPolygon(next);
        p.onPolygonPoints?.(next.length);
        break;
      }
      case 'fill':
      case 'erase':
        if (slot >= 0) setDrag({ kind: 'paint', slots: new Set([slot]) });
        else setDrag({ kind: 'paint', slots: new Set() });
        break;
    }
  };

  const onMouseMove = () => {
    const pt = pointer();
    if (!pt) return;
    const cx = Math.floor(pt.cx), cy = Math.floor(pt.cy);
    setHoverCell(cx >= 0 && cy >= 0 && cx < grid.cols && cy < grid.rows ? { cx, cy } : null);
    if (!drag) return;
    switch (drag.kind) {
      case 'marquee': setDrag({ ...drag, x1: pt.cx, y1: pt.cy }); break;
      case 'draw': setDrag({ ...drag, x1: cx, y1: cy }); break;
      case 'move': {
        const dx = cx - drag.cx, dy = cy - drag.cy;
        if (dx !== drag.dx || dy !== drag.dy) setDrag({ ...drag, dx, dy, moved: drag.moved || dx !== 0 || dy !== 0 });
        break;
      }
      case 'paint': {
        const slot = cellIndex(cx, cy);
        if (slot >= 0 && !drag.slots.has(slot)) { const s = new Set(drag.slots); s.add(slot); setDrag({ ...drag, slots: s }); }
        break;
      }
    }
  };

  const onMouseUp = () => {
    if (!drag) return;
    const d = drag;
    setDrag(null);
    switch (d.kind) {
      case 'marquee': {
        const x0 = Math.min(d.x0, d.x1), x1 = Math.max(d.x0, d.x1), y0 = Math.min(d.y0, d.y1), y1 = Math.max(d.y0, d.y1);
        if (x1 - x0 < 0.3 && y1 - y0 < 0.3) return; // a click, already handled
        const cells = rectCells(Math.floor(x0), Math.floor(y0), Math.ceil(x1) - Math.floor(x0), Math.ceil(y1) - Math.floor(y0), true, grid);
        const cellSet = new Set(cells);
        const ids: string[] = [];
        for (const el of p.menu.elements) {
          if (el.kind === 'group' || el.locked || el.hidden) continue;
          if (elementCells(p.menu, el).some((c) => cellSet.has(c))) ids.push(el.id);
        }
        const covered = new Set(ids.flatMap((id) => elementCells(p.menu, elementById(p.menu, id)!)));
        const emptySlots = cells.filter((c) => !covered.has(c));
        p.onSelect(expandSelection(p.menu, ids), emptySlots);
        break;
      }
      case 'draw': {
        const x = Math.min(d.x0, d.x1), y = Math.min(d.y0, d.y1);
        const w = Math.abs(d.x1 - d.x0) + 1, h = Math.abs(d.y1 - d.y0) + 1;
        const geom = p.tool === 'line' ? { x: d.x0, y: d.y0, x2: d.x1, y2: d.y1, w: 0, h: 0 } : { x, y, w, h };
        const el = newShapeElement(p.tool === 'rect' ? 'rect' : p.tool === 'circle' ? 'circle' : 'line', { ...geom, filled: p.shapeStyle.filled }, p.shapeStyle.color, p.shapeStyle.family);
        el.opacity = p.shapeStyle.opacity;
        el.dither = p.shapeStyle.dither;
        p.onCommit({ ...p.menu, elements: [...p.menu.elements, el] });
        p.onSelect([el.id], []);
        p.onToolDone();
        break;
      }
      case 'move':
        if (d.moved && (d.dx || d.dy)) p.onCommit(moveElements(p.menu, d.ids, d.dx, d.dy));
        break;
      case 'paint': {
        const slots = [...d.slots];
        if (slots.length === 0) return;
        if (p.tool === 'fill') p.onCommit(fillSlots(p.menu, slots, p.brush));
        else {
          const set = new Set(slots);
          p.onCommit({ ...p.menu, elements: p.menu.elements.filter((e) => !(e.kind === 'slot' && set.has(e.slot) && !e.locked)) });
        }
        break;
      }
    }
  };

  const onDblClick = () => {
    if (p.tool === 'polygon' && polygon.length >= 3) {
      const pts = polygon.slice(0, -1); // the double-click added a duplicate point
      const el = newShapeElement('polygon', { points: pts.length >= 3 ? pts : polygon, filled: p.shapeStyle.filled }, p.shapeStyle.color, p.shapeStyle.family);
      el.opacity = p.shapeStyle.opacity;
      el.dither = p.shapeStyle.dither;
      p.onCommit({ ...p.menu, elements: [...p.menu.elements, el] });
      p.onSelect([el.id], []);
      setPolygon([]);
      p.onPolygonPoints?.(0);
      p.onToolDone();
    }
  };

  const onWheel = (e: KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    if (!view) return;
    const stage = stageRef.current!;
    const pos = stage.getPointerPosition()!;
    const factor = e.evt.deltaY < 0 ? 1.1 : 1 / 1.1;
    const scale = Math.max(0.5, Math.min(8, view.scale * factor));
    const mx = (pos.x - view.x) / view.scale, my = (pos.y - view.y) / view.scale;
    setView({ scale, x: pos.x - mx * scale, y: pos.y - my * scale });
  };

  /* ---------- transformer / proxy ---------- */
  const proxyBox = transformable && single ? elementBox(p.menu, single) : null;
  const origin = layout.slots[0] ?? { x: 8, y: 18 };
  const toPx = (cx: number, cy: number) => ({ x: origin.x + cx * SLOT, y: origin.y + cy * SLOT });

  const commitProxy = () => {
    const node = proxyRef.current;
    if (!node || !single || !proxyBox) return;
    const sx = node.scaleX(), sy = node.scaleY();
    const w = Math.max(1, Math.round((node.width() * sx) / SLOT));
    const h = Math.max(1, Math.round((node.height() * sy) / SLOT));
    const x = Math.round((node.x() - origin.x) / SLOT);
    const y = Math.round((node.y() - origin.y) / SLOT);
    node.scaleX(1); node.scaleY(1);
    const px = toPx(proxyBox.x, proxyBox.y);
    node.position(px);
    node.width(proxyBox.w * SLOT); node.height(proxyBox.h * SLOT);
    const updated: GuiElement = single.kind === 'image'
      ? { ...single, x, y, w, h, cells: w === Math.round(single.w) && h === Math.round(single.h) ? single.cells : undefined }
      : { ...(single as ShapeElement), x, y, w, h };
    p.onCommit({ ...p.menu, elements: p.menu.elements.map((e) => (e.id === single.id ? updated : e)) });
  };

  /* ---------- drawing data ---------- */
  const moving = drag?.kind === 'move' && drag.moved ? drag : null;
  const movingIds = useMemo(() => new Set(moving?.ids ?? []), [moving]);
  const previewCells = useMemo(() => {
    if (!drag) return [] as number[];
    if (drag.kind === 'draw') {
      const x = Math.min(drag.x0, drag.x1), y = Math.min(drag.y0, drag.y1), w = Math.abs(drag.x1 - drag.x0) + 1, h = Math.abs(drag.y1 - drag.y0) + 1;
      if (p.tool === 'rect') return rectCells(x, y, w, h, p.shapeStyle.filled, grid);
      if (p.tool === 'circle') return circleCells(x, y, w, h, p.shapeStyle.filled, grid);
      return lineCells(drag.x0, drag.y0, drag.x1, drag.y1, grid);
    }
    if (drag.kind === 'paint') return [...drag.slots];
    return [];
  }, [drag, p.tool, p.shapeStyle.filled, grid]);
  const polygonPreview = useMemo(() => (polygon.length >= 2 ? polygonCells(hoverCell ? [...polygon, { x: hoverCell.cx + 0.5, y: hoverCell.cy + 0.5 }] : polygon, p.shapeStyle.filled && polygon.length >= 2, grid) : polygon.length === 1 ? [cellIndex(Math.floor(polygon[0].x), Math.floor(polygon[0].y))] : []), [polygon, hoverCell, p.shapeStyle.filled, grid]); // eslint-disable-line react-hooks/exhaustive-deps

  const bg = p.darkBg ? { chrome: '#3b3b3b', light: '#6a6a6a', dark: '#111', well: '#2f2f2f', wellDark: '#151515', wellLight: '#7a7a7a', text: '#dddddd' }
    : { chrome: '#c6c6c6', light: '#ffffff', dark: '#555555', well: '#8b8b8b', wellDark: '#373737', wellLight: '#ffffff', text: '#3f3f3f' };

  const well = (x: number, y: number, key: string, highlight?: string) => (
    <Group key={key} x={x} y={y}>
      <Rect width={SLOT} height={SLOT} fill={bg.well} />
      <Line points={[0, SLOT, 0, 0, SLOT, 0]} stroke={bg.wellDark} strokeWidth={1} />
      <Line points={[SLOT, 0, SLOT, SLOT, 0, SLOT]} stroke={bg.wellLight} strokeWidth={1} />
      {highlight ? <Rect width={SLOT} height={SLOT} fill={highlight} opacity={0.35} /> : null}
    </Group>
  );

  const tile = (x: number, y: number, item: SlotItem, key: string, opts: { selected?: boolean; ghost?: boolean; stroke?: string } = {}) => {
    const color = materialColor(item.material);
    const dark = isDark(color);
    return (
      <Group key={key} x={x + 1} y={y + 1} opacity={opts.ghost ? 0.5 : 1} listening={false}>
        <Rect width={SLOT - 2} height={SLOT - 2} fill={color} cornerRadius={1} stroke={opts.stroke ?? (item.glow ? '#b56cff' : 'rgba(0,0,0,0.35)')} strokeWidth={opts.stroke ? 1.5 : item.glow ? 1.2 : 0.6} />
        <Text text={materialAbbrev(item.material)} fontSize={5.5} fontStyle="bold" fontFamily="Menlo, monospace" fill={dark ? '#fff' : '#111'} width={SLOT - 2} align="center" y={5} />
        {item.amount > 1 ? <Text text={String(item.amount)} fontSize={5} fontFamily="Menlo, monospace" fill="#fff" shadowColor="#000" shadowOffset={{ x: 0.5, y: 0.5 }} x={0} y={SLOT - 8} width={SLOT - 3} align="right" /> : null}
        {opts.selected ? <Rect width={SLOT - 2} height={SLOT - 2} stroke="#fff200" strokeWidth={1.5} cornerRadius={1} /> : null}
      </Group>
    );
  };

  const selectedSlotSet = new Set(p.selectedSlots);
  const titleText = stripMcCodes(p.menu.title);
  const hint = p.tool === 'polygon' ? `Polygon: ${polygon.length} point${polygon.length === 1 ? '' : 's'} · click to add, double-click or Enter to finish, Esc to cancel`
    : p.tool === 'select' ? 'Click to select · Shift-click to add · drag to move or marquee · wheel to zoom'
    : p.tool === 'pan' ? 'Drag to pan' : p.tool === 'fill' ? 'Click or drag over slots to paint the brush item' : p.tool === 'erase' ? 'Click or drag to remove slot items' : 'Drag on the grid to draw';

  return (
    <div
      ref={wrapRef}
      className={`gd-canvas-wrap ${dropping ? 'drop' : ''}`}
      onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
      onDragLeave={() => setDropping(false)}
      onDrop={(e) => { e.preventDefault(); setDropping(false); p.onDropFiles([...e.dataTransfer.files]); }}
      role="img"
      aria-label={`Menu canvas for ${p.menu.name}`}
    >
      {view ? (
        <Stage
          ref={stageRef}
          width={size.w}
          height={size.h}
          scaleX={view.scale}
          scaleY={view.scale}
          x={view.x}
          y={view.y}
          draggable={p.tool === 'pan'}
          onDragEnd={(e) => { if (e.target === stageRef.current) setView({ ...view, x: e.target.x(), y: e.target.y() }); }}
          onMouseDown={onMouseDown}
          onMouseMove={onMouseMove}
          onMouseUp={onMouseUp}
          onMouseLeave={() => { setHoverCell(null); if (drag && drag.kind !== 'paint') onMouseUp(); }}
          onDblClick={onDblClick}
          onWheel={onWheel}
          style={{ cursor: p.tool === 'pan' ? 'grab' : p.tool === 'select' ? 'default' : 'crosshair' }}
        >
          <Layer listening={false}>
            {/* window chrome */}
            <Rect x={-1} y={-1} width={layout.width + 2} height={layout.height + 2} fill="#000" cornerRadius={3} />
            <Rect width={layout.width} height={layout.height} fill={bg.chrome} cornerRadius={2} />
            <Line points={[1, layout.height - 1, 1, 1, layout.width - 1, 1]} stroke={bg.light} strokeWidth={2} />
            <Line points={[layout.width - 1, 1, layout.width - 1, layout.height - 1, 1, layout.height - 1]} stroke={bg.dark} strokeWidth={2} />
            {bgImage && bgEl ? <KImage image={bgImage} x={0} y={0} width={layout.width} height={Math.min(layout.height, layout.width)} opacity={0.55} /> : null}
            <Text text={titleText || ' '} x={layout.title.x} y={layout.title.y} fontSize={8} fontFamily="Menlo, monospace" fill={bg.text} />
            <Text text="Inventory" x={layout.playerTitle.x} y={layout.playerTitle.y} fontSize={8} fontFamily="Menlo, monospace" fill={bg.text} />
            {layout.slots.map((s, i) => well(s.x, s.y, `w${i}`, selectedSlotSet.has(i) ? '#fff200' : hoverCell && cellIndex(hoverCell.cx, hoverCell.cy) === i ? '#ffffff' : undefined))}
            {layout.player.map((s, i) => well(s.x, s.y, `p${i}`))}
          </Layer>
          <Layer listening={false}>
            {Object.entries(raster.slots).map(([k, slot]) => {
              const i = Number(k);
              const pos = layout.slots[i];
              if (!pos) return null;
              const owner = raster.owners[i];
              const isMoving = movingIds.has(owner);
              const off = isMoving && moving ? { x: moving.dx * SLOT, y: moving.dy * SLOT } : { x: 0, y: 0 };
              return tile(pos.x + off.x, pos.y + off.y, slot.item, `t${i}`, { selected: selectionSet.has(owner), ghost: isMoving });
            })}
            {previewCells.map((i) => { const pos = layout.slots[i]; return pos ? tile(pos.x, pos.y, p.tool === 'fill' ? p.brush : { material: p.tool === 'erase' ? 'BARRIER' : 'WHITE_STAINED_GLASS_PANE', amount: 1 }, `pv${i}`, { ghost: true, stroke: p.tool === 'erase' ? '#ff3b30' : '#fff' }) : null; })}
            {polygonPreview.map((i) => { const pos = layout.slots[i]; return pos ? <Rect key={`pg${i}`} x={pos.x + 1} y={pos.y + 1} width={SLOT - 2} height={SLOT - 2} fill={p.shapeStyle.color} opacity={0.5} /> : null; })}
            {polygon.map((pt, i) => { const px = toPx(pt.x, pt.y); return <Rect key={`pp${i}`} x={px.x - 1.5} y={px.y - 1.5} width={3} height={3} fill="#fff200" stroke="#000" strokeWidth={0.5} />; })}
            {drag?.kind === 'marquee' ? (() => { const a = toPx(Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1)); const b = toPx(Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)); return <Rect x={a.x} y={a.y} width={b.x - a.x} height={b.y - a.y} fill="rgba(76,151,255,0.15)" stroke="#4c97ff" strokeWidth={0.7} dash={[2, 2]} />; })() : null}
          </Layer>
          <Layer>
            {proxyBox && transformable ? (() => { const px = toPx(proxyBox.x, proxyBox.y); return (
              <Rect
                ref={proxyRef}
                name="proxy"
                x={px.x}
                y={px.y}
                width={proxyBox.w * SLOT}
                height={proxyBox.h * SLOT}
                stroke="#4c97ff"
                strokeWidth={0.8}
                dash={[3, 2]}
                draggable
                onDragEnd={commitProxy}
                onTransformEnd={commitProxy}
              />
            ); })() : null}
            <Transformer ref={trRef} rotateEnabled={false} keepRatio={false} ignoreStroke anchorSize={6} borderStroke="#4c97ff" anchorStroke="#4c97ff" anchorFill="#fff" />
          </Layer>
        </Stage>
      ) : null}
      <div className="gd-canvas-hint">{hint}</div>
    </div>
  );
}

/**
 * Searchable Minecraft id picker. Value is always in Bukkit enum form (DIAMOND_SWORD).
 *
 * Used in three places: inside Blockly's dropdown for `field_mc_id`, inline in panels, and as a
 * compact trigger+popover (GUI designer). Keyboard: type to search, ↑/↓ move, Enter picks,
 * Escape closes, Tab reaches the tabs/star buttons.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  type McData, type McEntry, type McKind, KIND_LABEL, SUPPORTED_VERSIONS, DEFAULT_VERSION,
  categoriesFor, displayNameOf, entriesFor, loadMcData, resolveVersion, searchEntries, toBukkit, getLoadedMcData,
} from './data';
import { addRecent, readList, toggleFavorite, writeList } from './prefs';
import { thumbFor } from './thumb';
import { useProjectStore } from '../store/projectStore';
import './picker.css';

export interface McIdPickerProps {
  kind: McKind;
  value: string;
  onChange(value: string): void;
  /** Minecraft version label; defaults to the project's setting. */
  version?: string;
  /** Compact inline trigger (e.g. inside a properties panel) that opens a popover. */
  compact?: boolean;
  /** Called when the user wants to dismiss (Escape / after picking). */
  onClose?(): void;
  /** Focus the search box on mount (default true for the panel). */
  autoFocus?: boolean;
  'aria-label'?: string;
}

const ROW = 32;
const LIST_H = 288;
const OVERSCAN = 6;

export function Thumbnail({ id, name, size = 24 }: { id: string; name: string; size?: number }) {
  const t = thumbFor(id, name);
  return (
    <span className="mcp-thumb" aria-hidden="true" style={{ background: t.bg, color: t.fg, width: size, height: size, flexBasis: size }}>
      {t.initials}
    </span>
  );
}

function useMcData(version: string | undefined): { data: McData | undefined; version: string; setVersion(v: string): void } {
  const projectVersion = useProjectStore((s) => s.project.settings.minecraftVersion);
  const v = resolveVersion(version ?? projectVersion ?? DEFAULT_VERSION);
  const [data, setData] = useState<McData | undefined>(() => getLoadedMcData(v));
  useEffect(() => {
    let alive = true;
    const loaded = getLoadedMcData(v);
    if (loaded) {
      setData(loaded);
      return;
    }
    setData(undefined);
    loadMcData(v).then((d) => alive && setData(d)).catch(() => alive && setData(undefined));
    return () => {
      alive = false;
    };
  }, [v]);
  const setVersion = useCallback((nv: string) => useProjectStore.getState().setSettings({ minecraftVersion: nv }), []);
  return { data, version: v, setVersion };
}

export function McIdPickerPanel({ kind, value, onChange, version, onClose, autoFocus = true, ...rest }: McIdPickerProps) {
  const { data, version: ver, setVersion } = useMcData(version);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<string>('all');
  const [recents, setRecents] = useState<string[]>(() => readList('recents', kind));
  const [favorites, setFavorites] = useState<string[]>(() => readList('favorites', kind));
  const [active, setActive] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const uid = useId();

  const all = useMemo(() => (data ? entriesFor(kind, data) : []), [data, kind]);
  const categories = useMemo(() => (data ? categoriesFor(kind, data) : []), [data, kind]);

  const visible = useMemo<McEntry[]>(() => {
    let base = all;
    if (tab === 'recents') base = recents.map((id) => all.find((e) => toBukkit(e.id) === id)).filter((e): e is McEntry => Boolean(e));
    else if (tab === 'favorites') base = all.filter((e) => favorites.includes(toBukkit(e.id)));
    else if (tab !== 'all') base = all.filter((e) => e.category === tab);
    return searchEntries(base, query);
  }, [all, tab, query, recents, favorites]);

  useEffect(() => {
    setActive(0);
    listRef.current?.scrollTo({ top: 0 });
  }, [query, tab, ver]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  // Keep the active row in view.
  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    const top = active * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight;
  }, [active]);

  const pick = (entry: McEntry) => {
    const id = toBukkit(entry.id);
    const next = addRecent(recents, id);
    setRecents(next);
    writeList('recents', kind, next);
    onChange(id);
    onClose?.();
  };

  const toggleFav = (entry: McEntry) => {
    const next = toggleFavorite(favorites, toBukkit(entry.id));
    setFavorites(next);
    writeList('favorites', kind, next);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(visible.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'PageDown') {
      e.preventDefault();
      setActive((a) => Math.min(visible.length - 1, a + 8));
    } else if (e.key === 'PageUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 8));
    } else if (e.key === 'Home') {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End') {
      e.preventDefault();
      setActive(Math.max(0, visible.length - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const entry = visible[active];
      if (entry) pick(entry);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose?.();
    }
  };

  const first = Math.max(0, Math.floor(scrollTop / ROW) - OVERSCAN);
  const last = Math.min(visible.length, Math.ceil((scrollTop + LIST_H) / ROW) + OVERSCAN);
  const tabs: { id: string; label: string }[] = [
    { id: 'all', label: 'All' },
    { id: 'recents', label: `Recent${recents.length ? ` (${recents.length})` : ''}` },
    { id: 'favorites', label: `★ Favorites${favorites.length ? ` (${favorites.length})` : ''}` },
    ...categories.map((c) => ({ id: c, label: c })),
  ];
  const current = toBukkit(value || '');

  return (
    <div className="mcp" role="dialog" aria-label={rest['aria-label'] ?? `Choose ${KIND_LABEL[kind].toLowerCase()}`} onKeyDown={onKey}>
      <div className="mcp-head">
        <input
          ref={inputRef}
          type="search"
          role="combobox"
          aria-expanded="true"
          aria-controls={`${uid}-list`}
          aria-activedescendant={visible[active] ? `${uid}-opt-${active}` : undefined}
          aria-autocomplete="list"
          placeholder={`Search ${KIND_LABEL[kind].toLowerCase()}…`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoComplete="off"
          spellCheck={false}
        />
        <select aria-label="Minecraft version" value={ver} onChange={(e) => setVersion(e.target.value)} title="Minecraft version (project setting)">
          {SUPPORTED_VERSIONS.map((v) => (
            <option key={v} value={v}>{v}</option>
          ))}
        </select>
      </div>
      <div className="mcp-tabs" role="tablist" aria-label="Categories">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="mcp-tab"
            aria-selected={tab === t.id}
            tabIndex={tab === t.id ? 0 : -1}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              const i = tabs.findIndex((x) => x.id === tab);
              if (e.key === 'ArrowRight') { e.stopPropagation(); setTab(tabs[(i + 1) % tabs.length].id); }
              if (e.key === 'ArrowLeft') { e.stopPropagation(); setTab(tabs[(i - 1 + tabs.length) % tabs.length].id); }
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div
        ref={listRef}
        id={`${uid}-list`}
        className="mcp-list"
        role="listbox"
        aria-label={KIND_LABEL[kind]}
        tabIndex={-1}
        onScroll={(e) => setScrollTop((e.target as HTMLDivElement).scrollTop)}
      >
        {!data ? (
          <div className="mcp-empty">Loading {ver} data…</div>
        ) : visible.length === 0 ? (
          <div className="mcp-empty">No {KIND_LABEL[kind].toLowerCase()} match “{query}”.</div>
        ) : (
          <div style={{ height: visible.length * ROW, position: 'relative' }}>
            {visible.slice(first, last).map((entry, i) => {
              const idx = first + i;
              const bukkit = toBukkit(entry.id);
              const fav = favorites.includes(bukkit);
              return (
                <div
                  key={entry.id}
                  id={`${uid}-opt-${idx}`}
                  role="option"
                  aria-selected={idx === active}
                  className="mcp-row"
                  style={{ top: idx * ROW, fontWeight: bukkit === current ? 700 : 400 }}
                  onMouseEnter={() => setActive(idx)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(entry)}
                  title={`${entry.displayName}\n${bukkit}`}
                >
                  <Thumbnail id={entry.id} name={entry.displayName} />
                  <span className="mcp-name">{entry.displayName}</span>
                  <span className="mcp-id">{bukkit}</span>
                  <button
                    type="button"
                    className={`mcp-star${fav ? ' on' : ''}`}
                    aria-label={fav ? `Remove ${entry.displayName} from favorites` : `Add ${entry.displayName} to favorites`}
                    aria-pressed={fav}
                    tabIndex={-1}
                    onClick={(e) => { e.stopPropagation(); toggleFav(entry); }}
                  >
                    {fav ? '★' : '☆'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
      <div className="mcp-foot">
        <span>{data ? `${visible.length} of ${all.length}` : ''}</span>
        <span>{current ? `Current: ${displayNameOf(kind, current, data)}` : ''}</span>
      </div>
    </div>
  );
}

export function McIdPicker(props: McIdPickerProps) {
  const { compact, kind, value, version } = props;
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const projectVersion = useProjectStore((s) => s.project.settings.minecraftVersion);
  const [, bump] = useState(0);

  // Make sure a display name is available for the trigger.
  useEffect(() => {
    if (!compact) return;
    const v = version ?? projectVersion;
    if (!getLoadedMcData(v)) loadMcData(v).then(() => bump((n) => n + 1)).catch(() => {});
  }, [compact, version, projectVersion]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  if (!compact) return <McIdPickerPanel {...props} />;

  const data = getLoadedMcData(version ?? projectVersion);
  const current = toBukkit(value || '');
  const name = current ? displayNameOf(kind, current, data) : `Choose ${KIND_LABEL[kind].toLowerCase()}`;
  return (
    <div className="mcp-compact" ref={wrapRef}>
      <button
        type="button"
        className="mcp-trigger"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={props['aria-label'] ?? `${KIND_LABEL[kind]}: ${name}`}
        onClick={() => setOpen((o) => !o)}
        title={current}
      >
        {current ? <Thumbnail id={current.toLowerCase()} name={name} size={20} /> : null}
        <span className="mcp-name">{name}</span>
        <span aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className="mcp-popover">
          <McIdPickerPanel
            {...props}
            onClose={() => {
              setOpen(false);
              props.onClose?.();
              (wrapRef.current?.querySelector('.mcp-trigger') as HTMLElement | null)?.focus();
            }}
          />
        </div>
      )}
    </div>
  );
}

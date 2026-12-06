import { useEffect, useRef } from 'react';
import * as Blockly from 'blockly';
import { WorkspaceSearch } from '@blockly/plugin-workspace-search';
import { buildToolbox, defineCustomBlocks } from '../blocks/toolbox';
import { createVexTheme } from '../blocks/theme';
import { useProjectStore } from '../store/projectStore';
import { editorApi } from './editorApi';
import type { Diagnostic } from '../compiler/diagnostics';

export function BlocklyWorkspace() {
  const hostRef = useRef<HTMLDivElement>(null);
  const wsRef = useRef<Blockly.WorkspaceSvg | null>(null);
  const loadingRef = useRef(false);
  const theme = useProjectStore((s) => s.theme);
  const loadToken = useProjectStore((s) => s.loadToken);
  const diagnostics = useProjectStore((s) => s.compiled?.diagnostics);
  const setWorkspace = useProjectStore((s) => s.setWorkspace);

  // Inject once.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    defineCustomBlocks();
    const ws = Blockly.inject(host, {
      toolbox: buildToolbox(),
      renderer: 'zelos',
      theme: createVexTheme(useProjectStore.getState().theme === 'dark'),
      media: `${import.meta.env.BASE_URL}blockly-media/`,
      zoom: { controls: true, wheel: true, startScale: 0.8, maxScale: 3, minScale: 0.25, scaleSpeed: 1.15, pinch: true },
      grid: { spacing: 24, length: 3, colour: 'rgba(128,128,128,0.25)', snap: true },
      trashcan: true,
      move: { scrollbars: { horizontal: true, vertical: true }, drag: true, wheel: false },
      comments: true,
      collapse: true,
      disable: true,
      sounds: false,
    });
    wsRef.current = ws;
    editorApi.workspace = ws;

    const search = new WorkspaceSearch(ws);
    search.init();
    editorApi.search = search;

    const load = () => {
      loadingRef.current = true;
      try {
        Blockly.serialization.workspaces.load(useProjectStore.getState().project.workspace, ws, { recordUndo: false });
      } catch (e) {
        useProjectStore.getState().pushToast('error', `Could not load workspace: ${(e as Error).message}`);
      } finally {
        loadingRef.current = false;
      }
      setWorkspace(Blockly.serialization.workspaces.save(ws));
    };
    load();

    ws.addChangeListener((e: Blockly.Events.Abstract) => {
      if (loadingRef.current || e.isUiEvent) return;
      if (e.type === Blockly.Events.FINISHED_LOADING) return;
      setWorkspace(Blockly.serialization.workspaces.save(ws));
    });

    const ro = new ResizeObserver(() => Blockly.svgResize(ws));
    ro.observe(host);

    return () => {
      ro.disconnect();
      search.dispose();
      editorApi.workspace = null;
      editorApi.search = null;
      ws.dispose();
      wsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload when a different project is opened.
  const firstLoad = useRef(true);
  useEffect(() => {
    if (firstLoad.current) {
      firstLoad.current = false;
      return;
    }
    const ws = wsRef.current;
    if (!ws) return;
    loadingRef.current = true;
    try {
      ws.clear();
      Blockly.serialization.workspaces.load(useProjectStore.getState().project.workspace, ws, { recordUndo: false });
    } finally {
      loadingRef.current = false;
    }
    ws.clearUndo();
    setWorkspace(Blockly.serialization.workspaces.save(ws));
  }, [loadToken, setWorkspace]);

  useEffect(() => {
    wsRef.current?.setTheme(createVexTheme(theme === 'dark'));
  }, [theme]);

  // Highlight blocks with diagnostics.
  const marked = useRef<Set<string>>(new Set());
  useEffect(() => {
    const ws = wsRef.current;
    if (!ws) return;
    for (const id of marked.current) {
      const block = ws.getBlockById(id);
      block?.setWarningText(null, 'vex');
      block?.getSvgRoot()?.classList.remove('vex-block-error', 'vex-block-warning');
    }
    marked.current.clear();
    const byBlock = new Map<string, Diagnostic[]>();
    for (const d of diagnostics ?? []) {
      if (!d.blockId || d.severity === 'info') continue;
      byBlock.set(d.blockId, [...(byBlock.get(d.blockId) ?? []), d]);
    }
    for (const [id, list] of byBlock) {
      const block = ws.getBlockById(id);
      if (!block) continue;
      block.setWarningText(list.map((d) => d.message).join('\n'), 'vex');
      const cls = list.some((d) => d.severity === 'error') ? 'vex-block-error' : 'vex-block-warning';
      block.getSvgRoot()?.classList.add(cls);
      marked.current.add(id);
    }
  }, [diagnostics]);

  return <div ref={hostRef} className="blockly-host" role="application" aria-label="Block workspace" />;
}

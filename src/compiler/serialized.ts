/**
 * Shape of Blockly's JSON workspace serialization
 * (`Blockly.serialization.workspaces.save`). Only the parts the compiler reads.
 */

export interface SerializedVariableField {
  id: string;
  name: string;
  type?: string;
}

export interface SerializedBlock {
  type: string;
  id?: string;
  x?: number;
  y?: number;
  collapsed?: boolean;
  /** Blockly < 11 */
  enabled?: boolean;
  /** Blockly >= 11: non-empty when the block is disabled. */
  disabledReasons?: string[];
  inline?: boolean;
  data?: string;
  extraState?: unknown;
  icons?: { comment?: { text?: string; pinned?: boolean; height?: number; width?: number } };
  fields?: Record<string, unknown>;
  inputs?: Record<string, { block?: SerializedBlock; shadow?: SerializedBlock }>;
  next?: { block?: SerializedBlock; shadow?: SerializedBlock };
}

export interface SerializedVariable {
  name: string;
  id: string;
  type?: string;
}

export interface SerializedWorkspace {
  blocks?: { languageVersion: number; blocks: SerializedBlock[] };
  variables?: SerializedVariable[];
  procedures?: unknown;
  workspaceComments?: unknown;
}

export const emptyWorkspace = (): SerializedWorkspace => ({
  blocks: { languageVersion: 0, blocks: [] },
  variables: [],
});

export function isDisabled(block: SerializedBlock): boolean {
  if (block.enabled === false) return true;
  return Array.isArray(block.disabledReasons) && block.disabledReasons.length > 0;
}

/** Resolve an input to the connected block, falling back to its shadow. */
export function inputBlock(block: SerializedBlock, name: string): SerializedBlock | undefined {
  const input = block.inputs?.[name];
  return input?.block ?? input?.shadow;
}

/** Walk a statement chain via `next`. */
export function* chain(first: SerializedBlock | undefined): Generator<SerializedBlock> {
  let cur = first;
  while (cur) {
    yield cur;
    cur = cur.next?.block ?? cur.next?.shadow;
  }
}

/** Depth-first visit of every block in the workspace (inputs, next, shadows excluded). */
export function* allBlocks(ws: SerializedWorkspace): Generator<{ block: SerializedBlock; parent?: SerializedBlock; top: SerializedBlock }> {
  function* visit(block: SerializedBlock, parent: SerializedBlock | undefined, top: SerializedBlock): Generator<{ block: SerializedBlock; parent?: SerializedBlock; top: SerializedBlock }> {
    yield { block, parent, top };
    for (const input of Object.values(block.inputs ?? {})) {
      if (input.block) yield* visit(input.block, block, top);
    }
    if (block.next?.block) yield* visit(block.next.block, block, top);
  }
  for (const top of ws.blocks?.blocks ?? []) yield* visit(top, undefined, top);
}

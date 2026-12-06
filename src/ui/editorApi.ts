import type * as Blockly from 'blockly';
import type { WorkspaceSearch } from '@blockly/plugin-workspace-search';

/**
 * Handle to the live Blockly workspace for toolbar actions. Set by <BlocklyWorkspace/>.
 */
export const editorApi: {
  workspace: Blockly.WorkspaceSvg | null;
  search: WorkspaceSearch | null;
} = { workspace: null, search: null };

export function focusBlock(id: string): void {
  const ws = editorApi.workspace;
  if (!ws) return;
  const block = ws.getBlockById(id);
  if (!block) return;
  ws.centerOnBlock(id);
  block.select();
}

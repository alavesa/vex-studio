import { registerBlocks, allBlockSpecs } from '../compiler/registry';
import { eventSpecs } from './specs/events';
import { playerSpecs } from './specs/player';
import { worldSpecs } from './specs/world';
import { blockSpecs } from './specs/blocks';
import { itemSpecs } from './specs/items';
import { entitySpecs } from './specs/entities';
import { commandSpecs } from './specs/commands';
import { messageSpecs } from './specs/messages';
import { guiSpecs } from './specs/gui';
import { controlSpecs } from './specs/control';
import { variableSpecs } from './specs/variables';
import { functionSpecs } from './specs/functions';
import { mathSpecs } from './specs/math';
import { textSpecs } from './specs/text';
import { listSpecs } from './specs/lists';

let registered = false;

/** Register every block spec exactly once (idempotent). Adding a block = adding it to one spec file. */
export function ensureBlocksRegistered(): void {
  if (registered) return;
  registered = true;
  registerBlocks([
    ...eventSpecs, ...playerSpecs, ...worldSpecs, ...blockSpecs, ...itemSpecs, ...entitySpecs,
    ...commandSpecs, ...messageSpecs, ...guiSpecs, ...controlSpecs, ...variableSpecs,
    ...functionSpecs, ...mathSpecs, ...textSpecs, ...listSpecs,
  ]);
}

export { allBlockSpecs };

// Edits of recorded progress (actual and remaining effort of activities). Each is one undoable step; the classes are
// in commands/.
import type { Command } from './commands/command.js';
import { ClearProgress } from './commands/clear-progress.js';
import { MarkDone } from './commands/mark-done.js';
import { Reopen } from './commands/reopen.js';
import { SetProgress, type ProgressPatch } from './commands/set-progress.js';
import type { Effort, WbsNode } from '../tree.js';
import { ACT } from '../vocab.js';

export type { ProgressPatch } from './commands/set-progress.js';

// the planned effort that marking this node done takes as its actual, when nothing is recorded; else null
export function assumedActual(n: WbsNode): Effort | null {
  return n.type === ACT && !n.actual && n.remaining?.value !== 0 ? n.effort : null;
}

// a value of null clears; a key left out is untouched
export const setProgress = (id: string, patch: ProgressPatch): Command => new SetProgress(id, patch);

export const markDone = (id: string): Command => new MarkDone(id);

export const reopen = (id: string): Command => new Reopen(id);

export const clearProgress = (id: string): Command => new ClearProgress(id);

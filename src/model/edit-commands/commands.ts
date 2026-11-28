// Every edit is a command with do/undo, so undo, redo and autosave share one path. The classes are in the files and
// folders beside this one; these functions are how the rest of the code makes them.
import { AddActivity } from './nodes/add-activity.js';
import { AddElement } from './nodes/add-element.js';
import type { Command } from './command.js';
import { Composite } from './composite.js';
import { Move } from './nodes/move.js';
import { Remove } from './nodes/remove.js';
import { Rename } from './nodes/rename.js';
import { SetEffort } from './estimates/set-effort.js';
import { SetRough } from './estimates/set-rough.js';
import { SetSettings } from './set-settings.js';
import type { Effort, Settings } from '../tree.js';

export type { Command } from './command.js';
export { History } from './history.js';

export const addElement = (parentId: string, name: string, index?: number): Command =>
  new AddElement(parentId, name, index);

export const addActivity = (parentId: string, name: string, effort: Effort | null = null, index?: number): Command =>
  new AddActivity(index === undefined ? { parentId, name, effort } : { parentId, name, effort, index });

export const rename = (id: string, name: string): Command => new Rename(id, name);

export const remove = (id: string): Command => new Remove(id);

// index = position among the new parent's children after the node has been taken out
export const move = (id: string, newParentId: string, index?: number): Command => new Move(id, newParentId, index);

export const setEffort = (id: string, effort: Effort | null): Command => new SetEffort(id, effort);

// the rough estimate of a planning package; null clears it
export const setRough = (id: string, effort: Effort | null): Command => new SetRough(id, effort);

export const setSettings = (patch: Partial<Settings>): Command => new SetSettings(patch);

// several commands as one undo step; if one fails, the ones already done are rolled back
export const composite = (label: string, cmds: Command[]): Command => new Composite(label, cmds);

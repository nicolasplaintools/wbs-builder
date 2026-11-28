// Every edit is a command with do/undo, so undo, redo and autosave share one path. The classes are in commands/; these
// functions are how the rest of the code makes them.
import { AddActivity } from './commands/add-activity.js';
import { AddElement } from './commands/add-element.js';
import type { Command } from './commands/command.js';
import { Composite } from './commands/composite.js';
import { Move } from './commands/move.js';
import { Remove } from './commands/remove.js';
import { Rename } from './commands/rename.js';
import { SetEffort } from './commands/set-effort.js';
import { SetRough } from './commands/set-rough.js';
import { SetSettings } from './commands/set-settings.js';
import type { Effort, Settings } from '../tree.js';

export type { Command } from './commands/command.js';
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

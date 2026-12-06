// Edits of the risk register. Each is one undoable step; the classes are in risks/.
import type { Command } from './command.js';
import { AddRisk, type NewRisk } from './risks/add-risk.js';
import { EditRisk, type RiskPatch } from './risks/edit-risk.js';
import { RemoveRisk } from './risks/remove-risk.js';

export type { NewRisk } from './risks/add-risk.js';
export type { RiskPatch } from './risks/edit-risk.js';

export const addRisk = (nodeId: string, fields: NewRisk): Command => new AddRisk(nodeId, fields);

// a key left out is untouched
export const editRisk = (id: string, patch: RiskPatch): Command => new EditRisk(id, patch);

export const removeRisk = (id: string): Command => new RemoveRisk(id);

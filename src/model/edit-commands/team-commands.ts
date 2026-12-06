// Edits of the project team and of who is responsible. Each is one undoable step; the classes are in team/. To
// create a member and assign them at once, run the two in a composite: the new member's id is known beforehand.
import type { Command } from './command.js';
import { AddMember } from './team/add-member.js';
import { EditMember } from './team/edit-member.js';
import { RemoveMember } from './team/remove-member.js';
import { SetResponsible } from './team/set-responsible.js';
import { newMemberId, type MemberFields } from '../team.js';
import type { Tree } from '../tree.js';

export const addMember = (tree: Tree, fields: MemberFields): AddMember => new AddMember(newMemberId(tree), fields);

// a key left out is untouched
export const editMember = (id: string, patch: MemberFields): Command => new EditMember(id, patch);

export const removeMember = (id: string): Command => new RemoveMember(id);

// memberId null: nobody
export const setResponsible = (nodeId: string, memberId: string | null): Command =>
  new SetResponsible(nodeId, memberId);

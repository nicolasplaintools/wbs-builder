import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile, serialize, toJson } from '../src/files/formats/file.js';
import { composite, remove } from '../src/model/edit-commands/commands.js';
import { addRisk, editRisk } from '../src/model/edit-commands/risk-commands.js';
import { addMember, editMember, removeMember, setResponsible } from '../src/model/edit-commands/team-commands.js';
import { memberUsage } from '../src/model/team.js';
import { ModelError } from '../src/model/tree.js';
import { sample } from './helpers.js';

const risk = { title: 'API changes', probability: 3, impact: 4 };

test('team: add, edit and remove a member are undoable steps', () => {
  const { tree, h } = sample();
  const id = h.execute(addMember(tree, { name: '  Dana\tRossi ', role: 'Designer' })).id;
  assert.deepEqual(tree.team, [{ id, name: 'Dana Rossi', role: 'Designer' }]);
  h.execute(editMember(id, { role: 'Lead designer' }));
  assert.equal(tree.team[0].role, 'Lead designer');
  h.undo();
  assert.equal(tree.team[0].role, 'Designer');
  h.undo();
  assert.equal(tree.team.length, 0);
  h.redo();
  assert.equal(tree.team[0].id, id);
  h.execute(removeMember(id));
  assert.equal(tree.team.length, 0);
  h.undo();
  assert.equal(tree.team[0].name, 'Dana Rossi');
});

test('team: an empty name, or an unknown member, is refused and nothing is recorded', () => {
  const { tree, h, a1 } = sample();
  assert.throws(() => h.execute(addMember(tree, { name: '   ' })), ModelError);
  assert.throws(() => h.execute(addMember(tree, {})), ModelError);
  const id = h.execute(addMember(tree, { name: 'Dana' })).id;
  assert.throws(() => h.execute(editMember(id, { name: '' })), ModelError);
  assert.throws(() => h.execute(editMember('nope', { role: 'x' })), ModelError);
  assert.throws(() => h.execute(setResponsible(a1, 'nope')), ModelError);
  assert.throws(() => h.execute(setResponsible('nope', id)), ModelError);
  assert.throws(() => h.execute(addRisk(a1, { ...risk, owner: 'nope' })), ModelError);
  assert.equal(tree.team[0].name, 'Dana');
  assert.equal(tree.nodes[a1]?.responsible, undefined);
  assert.equal(tree.risks.length, 0);
});

test('team: a node is given a responsible and loses it again; each is an undo step', () => {
  const { tree, h, a1, a } = sample();
  const id = h.execute(addMember(tree, { name: 'Dana' })).id;
  h.execute(setResponsible(a1, id));
  h.execute(setResponsible(a, id)); // packages too
  assert.deepEqual([tree.nodes[a1]?.responsible, tree.nodes[a]?.responsible], [id, id]);
  h.execute(setResponsible(a1, null));
  assert.equal('responsible' in (tree.nodes[a1] ?? {}), false);
  h.undo();
  assert.equal(tree.nodes[a1]?.responsible, id);
  h.undo();
  h.undo();
  assert.equal(tree.nodes[a]?.responsible, undefined);
});

test('team: creating a member and assigning them is one undo step', () => {
  const { tree, h, a1 } = sample();
  const responsible = (): string | undefined => tree.nodes[a1]?.responsible;
  const add = addMember(tree, { name: 'Lee', role: 'Developer' });
  h.execute(composite('Add member and assign', [add, setResponsible(a1, add.id)]));
  assert.equal(responsible(), add.id);
  assert.equal(tree.team.length, 1);
  h.undo();
  assert.equal(tree.team.length, 0);
  assert.equal(responsible(), undefined);
  h.redo();
  assert.equal(responsible(), add.id);
});

test('team: removing a member clears what they were responsible for and own; undo puts it back', () => {
  const { tree, h, a1, a2 } = sample();
  const dana = h.execute(addMember(tree, { name: 'Dana' })).id;
  const lee = h.execute(addMember(tree, { name: 'Lee' })).id;
  h.execute(setResponsible(a1, dana));
  h.execute(setResponsible(a2, lee));
  const r1 = h.execute(addRisk(a1, { ...risk, owner: dana })).id!;
  const r2 = h.execute(addRisk(a2, { ...risk, owner: lee })).id!;
  assert.deepEqual(memberUsage(tree, dana), { nodes: 1, risks: 1 });
  h.execute(removeMember(dana));
  assert.deepEqual(tree.team.map((m) => m.id), [lee]);
  assert.equal(tree.nodes[a1]?.responsible, undefined);
  assert.equal(tree.risks.find((r) => r.id === r1)?.owner, '');
  assert.equal(tree.nodes[a2]?.responsible, lee); // the others are untouched
  assert.equal(tree.risks.find((r) => r.id === r2)?.owner, lee);
  h.undo();
  assert.deepEqual(tree.team.map((m) => m.id), [dana, lee]); // at its old place
  assert.equal(tree.nodes[a1]?.responsible, dana);
  assert.equal(tree.risks.find((r) => r.id === r1)?.owner, dana);
});

test('team: the owner of a risk can be changed and cleared; deleting a node keeps the team', () => {
  const { tree, h, a, a1 } = sample();
  const dana = h.execute(addMember(tree, { name: 'Dana' })).id;
  const rid = h.execute(addRisk(a1, risk)).id!;
  h.execute(editRisk(rid, { owner: dana }));
  assert.equal(tree.risks[0].owner, dana);
  h.execute(editRisk(rid, { owner: '' }));
  assert.equal(tree.risks[0].owner, '');
  h.execute(setResponsible(a, dana));
  h.execute(remove(a));
  assert.equal(tree.team.length, 1);
  h.undo();
  assert.equal(tree.nodes[a]?.responsible, dana);
});

test('team: saved with the file, left out when empty, and read back', () => {
  const { tree, h, a1, b } = sample();
  const file = serialize(tree);
  assert.equal('team' in file, false);
  const dana = h.execute(addMember(tree, { name: 'Dana Rossi', role: 'Designer' })).id;
  h.execute(setResponsible(a1, dana));
  h.execute(setResponsible(b, dana));
  h.execute(addRisk(a1, { ...risk, owner: dana }));
  const back = parseFile(toJson(tree));
  assert.deepEqual(back.team, tree.team);
  assert.equal(back.nodes[a1]?.responsible, dana);
  assert.equal(back.risks[0].owner, dana);
  assert.deepEqual(serialize(back), serialize(tree));
});

type Rec = Record<string, unknown>;
interface Json { team: Rec[]; nodes: Rec[]; risks: Rec[] }

test('team: a file with a bad team, or one that names someone missing, is refused with a clear message', () => {
  const { tree, h, a1 } = sample();
  const dana = h.execute(addMember(tree, { name: 'Dana' })).id;
  h.execute(setResponsible(a1, dana));
  h.execute(addRisk(a1, { ...risk, owner: dana }));
  const good = JSON.parse(toJson(tree)) as Json;
  const cases: [(f: Json) => unknown, RegExp][] = [
    [(f) => Object.assign(f, { team: 'x' }), /team of the file is not a list/],
    [(f) => Reflect.deleteProperty(f.team[0], 'id'), /no id/],
    [(f) => Object.assign(f.team[0], { name: ' ' }), /no name/],
    [(f) => f.team.push({ ...f.team[0] }), /Duplicate team member id/],
    [(f) => Object.assign(f.nodes.find((n) => n['id'] === a1) ?? {}, { responsible: 'ghost' }), /not in the team/],
    [(f) => Object.assign(f.nodes[0], { responsible: 7 }), /not in the team/],
    [(f) => Object.assign(f.risks[0], { owner: 'ghost' }), /owner who is not in the team/],
  ];
  for (const [change, message] of cases) {
    const f = structuredClone(good);
    change(f);
    assert.throws(() => parseFile(f), message);
  }
});

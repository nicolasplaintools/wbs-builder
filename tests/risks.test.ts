import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFile, serialize, toJson } from '../src/files/formats/file.js';
import { exposure } from '../src/model/calc/risk.js';
import { ModelError } from '../src/model/tree.js';
import { addRisk, editRisk, removeRisk } from '../src/model/edit-commands/risk-commands.js';
import { addMember } from '../src/model/edit-commands/team-commands.js';
import { remove } from '../src/model/edit-commands/commands.js';
import { riskScore } from '../src/model/risks.js';
import { sample } from './helpers.js';

const fields = { title: 'API changes', probability: 3, impact: 4 };

test('risks: add, edit and delete are undoable steps', () => {
  const { tree, h, a1 } = sample();
  const id = h.execute(addRisk(a1, fields)).id!;
  assert.equal(tree.risks.length, 1);
  assert.deepEqual(tree.risks[0], { id, nodeId: a1, ...fields, status: 'open', response: '', owner: '' });
  assert.equal(riskScore(tree.risks[0]), 12);
  h.execute(editRisk(id, { impact: 5, status: 'mitigated', response: '  Pin\tthe version ' }));
  const { impact, status, response } = tree.risks[0];
  assert.deepEqual([impact, status, response], [5, 'mitigated', 'Pin the version']);
  h.undo();
  assert.deepEqual([tree.risks[0].impact, tree.risks[0].status], [4, 'open']);
  h.execute(removeRisk(id));
  assert.equal(tree.risks.length, 0);
  h.undo();
  assert.equal(tree.risks.length, 1);
  h.undo();
  assert.equal(tree.risks.length, 0);
  h.redo();
  assert.equal(tree.risks[0].id, id);
});

test('risks: invalid fields and unknown nodes are refused, and nothing is recorded', () => {
  const { tree, h, a1 } = sample();
  for (const bad of [{ ...fields, title: '  ' }, { ...fields, probability: 0 }, { ...fields, impact: 6 },
    { ...fields, probability: 2.5 }, { ...fields, status: 'later' as 'open' }]) {
    assert.throws(() => h.execute(addRisk(a1, bad)), ModelError);
  }
  assert.throws(() => h.execute(addRisk('nope', fields)), ModelError);
  const id = h.execute(addRisk(a1, fields)).id!;
  assert.throws(() => h.execute(editRisk(id, { probability: 9 })), ModelError);
  assert.throws(() => h.execute(editRisk('nope', { impact: 1 })), ModelError);
  assert.equal(tree.risks[0].probability, 3);
});

test('risks: deleting a node takes its risks along and undo brings them back in place', () => {
  const { tree, h, a, a1, b1 } = sample();
  const r1 = h.execute(addRisk(a1, fields)).id!;
  const r2 = h.execute(addRisk(b1, { ...fields, title: 'Other' })).id!;
  const r3 = h.execute(addRisk(a1, { ...fields, title: 'Third' })).id!;
  h.execute(remove(a));
  assert.deepEqual(tree.risks.map((r) => r.id), [r2]);
  h.undo();
  assert.deepEqual(tree.risks.map((r) => r.id), [r1, r2, r3]);
});

test('risks: exposure is the highest open score of a node and what is below it', () => {
  const { tree, h, root, a, a1, a2, b, b1 } = sample();
  h.execute(addRisk(a1, { title: 'x', probability: 2, impact: 2 }));
  const big = h.execute(addRisk(a2, { title: 'y', probability: 5, impact: 4 })).id!;
  h.execute(addRisk(b1, { title: 'z', probability: 1, impact: 3, status: 'closed' }));
  const got = exposure(tree);
  assert.deepEqual([got.get(a1), got.get(a2), got.get(a), got.get(root), got.get(b), got.get(b1)],
    [4, 20, 20, 20, undefined, undefined]);
  h.execute(editRisk(big, { status: 'mitigated' }));
  assert.equal(exposure(tree).get(root), 4);
});

test('risks: saved with the file, left out when there are none, and read back', () => {
  const { tree, h, a1 } = sample();
  assert.equal('risks' in serialize(tree), false);
  const dana = h.execute(addMember(tree, { name: 'Dana Rossi' })).id;
  h.execute(addRisk(a1, { ...fields, owner: dana }));
  const back = parseFile(toJson(tree));
  assert.deepEqual(back.risks, tree.risks);
  assert.deepEqual(serialize(back), serialize(tree));
});

test('risks: a file with a bad register is refused with a clear message', () => {
  const { tree, h, a1 } = sample();
  h.execute(addRisk(a1, fields));
  const good = JSON.parse(toJson(tree)) as { risks: Record<string, unknown>[] };
  const refused = (change: (r: Record<string, unknown>[]) => void, message: RegExp): void => {
    const f = structuredClone(good);
    change(f.risks);
    assert.throws(() => parseFile(f), message);
  };
  const cases: [(r: Record<string, unknown>[]) => void, RegExp][] = [
    [(r) => Object.assign(r[0], { nodeId: 'ghost' }), /missing node/],
    [(r) => Object.assign(r[0], { probability: 7 }), /probability or impact/],
    [(r) => Object.assign(r[0], { impact: 'high' }), /probability or impact/],
    [(r) => Object.assign(r[0], { status: 'later' }), /unknown status/],
    [(r) => Object.assign(r[0], { title: ' ' }), /no title/],
    [(r) => Reflect.deleteProperty(r[0], 'id'), /no id/],
    [(r) => r.push({ ...r[0] }), /Duplicate risk id/],
  ];
  for (const [change, message] of cases) {
    refused(change, message);
  }
  assert.throws(() => parseFile({ ...good, risks: 'x' }), /not a list/);
});

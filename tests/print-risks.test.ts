import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPrintModel, tileSvg, tileTexts, type PrintModel } from '../src/print/engine/drawing/svg.js';
import { riskRows } from '../src/print/engine/risk-rows.js';
import { addRisk, editRisk } from '../src/model/edit-commands/risk-commands.js';
import { addMember } from '../src/model/edit-commands/team-commands.js';
import { must, sample } from './helpers.js';

const all = (m: PrintModel) => ({ x: -100, y: -100, w: m.bounds.width + 200, h: m.bounds.height + 200 });

function withRisks() {
  const s = sample();
  const dana = s.h.execute(addMember(s.tree, { name: 'Dana Rossi' })).id;
  const low = s.h.execute(addRisk(s.a1, { title: 'Low one', probability: 1, impact: 2 })).id!;
  const high = s.h.execute(addRisk(s.a2, { title: 'High one', probability: 4, impact: 5, owner: dana,
    response: 'Pin the version' })).id!;
  const mid = s.h.execute(addRisk(s.b1, { title: 'Mid one', probability: 3, impact: 3 })).id!;
  return { ...s, low, high, mid };
}

test('print risks: the table lists open risks first, then the highest score; closed ones come last', () => {
  const { tree, h, low, high } = withRisks();
  h.execute(editRisk(low, { status: 'closed' }));
  const rows = riskRows(tree, tree.rootId);
  assert.deepEqual(rows.map((r) => r.title), ['High one', 'Mid one', 'Low one']);
  assert.deepEqual(rows.map((r) => [r.score, r.level, r.status]),
    [[20, 'high', 'open'], [9, 'medium', 'open'], [2, 'low', 'closed']]);
  const top = rows[0];
  assert.equal(top.node, '1.1-A2 Build');
  assert.deepEqual([top.probability, top.impact, top.owner, top.response], [4, 5, 'Dana Rossi', 'Pin the version']);
  assert.ok(high);
});

test('print risks: a branch lists only the risks of its nodes', () => {
  const { tree, b } = withRisks();
  assert.deepEqual(riskRows(tree, b).map((r) => r.title), ['Mid one']);
});

test('print risks: badges only when asked; the badge shows the branch score and the effort text moves over', () => {
  const { tree, a2, a, b } = withRisks();
  const plain = buildPrintModel(tree);
  assert.equal(plain.nodes.every((n) => n.risk === undefined), true);
  const m = buildPrintModel(tree, { risks: true });
  const score = (id: string) => must(m.nodes.find((n) => n.p.id === id)).risk;
  assert.deepEqual([score(a2), score(a), score(b), score(tree.rootId)], [20, 20, 9, 20]);
  const totalX = (model: PrintModel): number => {
    const own = must(model.nodes.find((n) => n.p.id === a2)).p;
    return must(tileTexts(model, all(model)).find((t) => t.str === '12 person-hours' && t.x > own.x && t.y > own.y)).x;
  };
  assert.equal(totalX(plain) - totalX(m), 13);
  // a high score is a black disc with its number in white
  assert.ok(tileSvg(m, all(m)).includes('fill="#000" stroke="#000" stroke-width="1"'), 'no black disc');
  assert.ok(tileTexts(m, all(m)).some((t) => t.str === '20' && t.fill === '#fff'));
});

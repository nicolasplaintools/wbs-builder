import test from 'node:test';
import assert from 'node:assert/strict';
import { CONTENT, buildPrintModel, tileSvg, tileTexts, type PrintModel } from '../src/print/engine/drawing/svg.js';
import { addActivity } from '../src/model/edit-commands/commands.js';
import { setCollapsed } from '../src/model/tree.js';
import { must, sample } from './helpers.js';

const all = (m: PrintModel) => ({ x: -100, y: -100, w: m.bounds.width + 200, h: m.bounds.height + 200 });

test('full content: every node with its code, name, total and activities', () => {
  const { tree, a1 } = sample();
  const m = buildPrintModel(tree);
  assert.equal(m.nodes.length, 6);
  const svg = tileSvg(m, all(m));
  assert.match(svg, /^<svg xmlns=.* viewBox="/);
  for (const s of ['>1.1<', '>1.1-A1<', '>Design<', '>3 person-days<', '>12 person-hours<',
    '>4.5 person-days<']) {
    assert.ok(svg.includes(s), s);
  }
  assert.equal(must(m.nodes.find((n) => n.p.id === a1)).isAct, true);
});

test('content options: no activities, and names/codes only without any effort', () => {
  const { tree } = sample();
  const effort = buildPrintModel(tree, { content: 'effort' });
  assert.equal(effort.nodes.every((n) => !n.isAct), true);
  assert.ok(tileSvg(effort, all(effort)).includes('4.5 person-days'));
  const names = buildPrintModel(tree, { content: 'names' });
  const svg = tileSvg(names, all(names));
  assert.equal(names.nodes.length, 4); // project, A, B, B1: activities are left out
  assert.ok(!/ person-(days?|hours?)</.test(svg));
  assert.ok(svg.includes('>1.1<') && svg.includes('>B<'));
  assert.deepEqual(Object.keys(CONTENT), ['full', 'effort', 'names']);
});

test('a branch prints on its own with its real codes; collapsed nodes keep their badge', () => {
  const { tree, b, b1 } = sample();
  const m = buildPrintModel(tree, { rootId: b });
  assert.deepEqual(m.nodes.map((n) => n.code).sort(), ['1.2', '1.2.1']);
  assert.equal(must(m.nodes.find((n) => n.p.id === b)).p.x >= 0, true);
  setCollapsed(tree, b, true);
  const c = buildPrintModel(tree);
  assert.equal(c.nodes.some((n) => n.p.id === b1), false);
  assert.ok(tileSvg(c, all(c)).includes('>+1<'));
});

test('markers: incomplete mark above missing estimates', () => {
  const { tree, h, a, root } = sample();
  h.execute(addActivity(a, 'No estimate'));
  const m = buildPrintModel(tree);
  assert.equal(must(m.nodes.find((n) => n.p.id === root)).incomplete, true);
  assert.equal(must(m.nodes.find((n) => n.p.id === a)).incomplete, true);
  assert.ok(tileSvg(m, all(m)).includes('>!<'));
});

test('tiles only contain what touches them, and text is escaped', () => {
  const { tree, a } = sample();
  tree.nodes[a]!.name = 'R&D <draft> "x"';
  const m = buildPrintModel(tree);
  const full = tileSvg(m, all(m));
  assert.ok(full.includes('R&amp;D &lt;draft&gt; &quot;x&quot;'));
  const far = tileSvg(m, { x: 5000, y: 5000, w: 300, h: 200 });
  assert.ok(!far.includes('<text'));
  const tiny = tileSvg(m, { x: 0, y: 0, w: 60, h: 40 });
  assert.ok(tiny.length < full.length);
});

test('texts can be split from the shapes: same texts, in chart pixels, culled per tile', () => {
  const { tree, a } = sample();
  const m = buildPrintModel(tree);
  const full = all(m);
  const withTexts = tileSvg(m, full);
  const shapesOnly = tileSvg(m, full, { texts: false });
  assert.ok(!shapesOnly.includes('<text'));
  assert.ok(shapesOnly.includes('<rect'));
  const texts = tileTexts(m, full);
  assert.equal(texts.length, (withTexts.match(/<text/g) || []).length);
  const code = must(texts.find((t) => t.str === '1.1'));
  const node = must(m.nodes.find((n) => n.p.id === a)).p;
  assert.equal(code.x, node.x + 10); // inside the node, in chart pixels
  assert.equal(code.y, node.y + 19);
  assert.ok(texts.some((t) => t.anchor === 'end' && t.str.endsWith('person-days')));
  assert.equal(tileTexts(m, { x: 5000, y: 5000, w: 300, h: 200 }).length, 0);
});

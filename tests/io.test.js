import test from 'node:test';
import assert from 'node:assert/strict';
import { FileError, parseFile, serialize, toJson } from '../src/io/file.js';
import { parseOutline, toOutline } from '../src/io/outline.js';
import { createAutosave, memoryStore } from '../src/io/autosave.js';
import { codes } from '../src/model/numbering.js';
import { rollup } from '../src/model/rollup.js';
import { sample } from './helpers.js';

const SAMPLE = `Project Alpha
  Back end
    - Design API | 3 person-days
    - Build API | 10 person-days
  Front end`;

test('save then open returns an identical tree', () => {
  const { tree, h, b1 } = sample();
  const back = parseFile(toJson(tree));
  assert.deepEqual(serialize(back), serialize(tree));
  assert.deepEqual([...codes(back)], [...codes(tree)]);
  assert.deepEqual([...rollup(back)], [...rollup(tree)]);
  assert.equal(back.parents.get(b1), tree.parents.get(b1));
});

test('files: unknown versions and broken content are refused with a clear message', () => {
  const good = serialize(sample().tree);
  assert.throws(() => parseFile('{nope'), /not a WBS file.*not valid JSON/);
  assert.throws(() => parseFile({ ...good, format: 'x' }), /not a WBS file/);
  assert.throws(() => parseFile({ ...good, version: 2 }), /newer version \(2\)/);
  const mixed = structuredClone(good);
  const wp = mixed.nodes.find((n) => n.type === 'element' && n.children.some((c) => c.startsWith('n_') && mixed.nodes.find((x) => x.id === c).type === 'activity'));
  wp.children.push(mixed.nodes.find((n) => n.name === 'B1').id);
  assert.throws(() => parseFile(mixed), FileError);
  const orphan = structuredClone(good);
  orphan.nodes.push({ id: 'zz', type: 'element', name: 'Lost', children: [] });
  assert.throws(() => parseFile(orphan), /not part of the tree/);
  const dup = structuredClone(good);
  dup.nodes.push(dup.nodes[1]);
  assert.throws(() => parseFile(dup), /Duplicate/);
  const noName = structuredClone(good);
  noName.nodes[1].name = ' ';
  assert.throws(() => parseFile(noName), /no name/);
});

test('the sample outline imports to the expected tree', () => {
  const { tree, errors } = parseOutline(SAMPLE);
  assert.deepEqual(errors, []);
  const c = codes(tree);
  const byName = (name) => Object.values(tree.nodes).find((n) => n.name === name);
  assert.equal(c.get(byName('Back end').id), '1.1');
  assert.equal(c.get(byName('Front end').id), '1.2');
  assert.equal(c.get(byName('Build API').id), '1.1-A2');
  assert.equal(byName('Build API').effort.value, 10);
  assert.equal(rollup(tree).get(tree.rootId).hours, 13 * 8);
  assert.equal(toOutline(tree), SAMPLE);
});

test('outline: tabs, ph units, and CRLF are accepted', () => {
  const { tree, errors } = parseOutline('P\r\n\tE\r\n\tF\r\n\t\t- a | 6ph');
  assert.deepEqual(errors, []);
  const a = Object.values(tree.nodes).find((n) => n.name === 'a');
  assert.deepEqual(a.effort, { value: 6, unit: 'ph' });
});

test('outline: effort on a package line is a rough estimate, refused when the package holds other lines', () => {
  const ok = parseOutline('P\n  E | 2pd');
  assert.equal(ok.errors.length, 0);
  assert.deepEqual(Object.values(ok.tree.nodes).find((n) => n.name === 'E').roughEffort, { value: 2, unit: 'pd' });
  const { errors } = parseOutline('P\n  E | 2pd\n    - A | 1pd');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 2);
  assert.match(errors[0].message, /rough estimate/);
  assert.equal(parseOutline('P\n  E\n    F | 1pd\n  G | 3pd').errors.length, 0); // leaves may carry one; E holds F and has none
});

test('rough estimates: kept on a planning package, refused anywhere else, old files without the field open', () => {
  const { tree, a, b, b1 } = sample();
  const data = JSON.parse(toJson(tree));
  data.nodes.find((n) => n.id === b1).roughEffort = { value: 4, unit: 'ph' };
  assert.deepEqual(parseFile(JSON.stringify(data)).nodes[b1].roughEffort, { value: 4, unit: 'ph' });
  for (const id of [a, b]) { // a work package and a summary element
    const bad = JSON.parse(toJson(tree));
    bad.nodes.find((n) => n.id === id).roughEffort = { value: 4, unit: 'ph' };
    assert.throws(() => parseFile(JSON.stringify(bad)), /rough estimate/);
  }
  const old = JSON.parse(toJson(tree));
  for (const n of old.nodes) delete n.roughEffort;
  assert.equal(parseFile(JSON.stringify(old)).nodes[b1].roughEffort, null);
});

test('outline: bad lines are reported with line numbers, never silently dropped', () => {
  const text = [
    'P',               // 1
    '  A',             // 2
    '    - act | 3pd', // 3
    '    Child',       // 4 element under work package
    '  B',             // 5
    '    - x',         // 6
    '  C',             // 7
    '   odd',          // 8 odd indentation
    '  D | 3 days',    // 9 bad effort
    '      deep',      // 10 jumps levels
    '  - top',         // 11 activity under project
    '    E',           // 12 child of an activity
    'Second root',     // 13
  ].join('\n');
  const { tree, errors } = parseOutline(text);
  assert.equal(tree, null);
  assert.deepEqual(errors.map((e) => e.line), [4, 8, 9, 10, 11, 12, 13]);
  assert.match(errors[0].message, /holds activities/);
});

test('outline: package with effort, empty and rootless input', () => {
  assert.deepEqual(parseOutline('P\n  A | 1pd\n    B').errors.map((e) => e.line), [2]);
  assert.equal(parseOutline('').errors[0].line, 1);
  assert.deepEqual(parseOutline('  indented first').errors.map((e) => e.line), [1]);
  assert.deepEqual(parseOutline('P\n  \t A').errors.map((e) => e.line), [2]);
});

test('autosave debounces, saves, and restores; corrupt records are ignored', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const store = memoryStore();
  const saved = [];
  const auto = createAutosave(store, { delay: 1000, onSaved: (d) => saved.push(d) });
  const { tree } = sample();
  auto.schedule(tree);
  t.mock.timers.tick(600);
  auto.schedule(tree);
  t.mock.timers.tick(600);
  assert.equal(saved.length, 0); // debounce restarted
  t.mock.timers.tick(500);
  await new Promise((r) => setImmediate(r));
  assert.equal(saved.length, 1);
  const restored = await auto.restore();
  assert.deepEqual(serialize(restored.tree), serialize(tree));
  await store.put('current', { savedAt: 'x', project: { format: 'bad' } });
  assert.equal(await auto.restore(), null);
});

test('outline: effort accepts spelled-out units and the compact ones, and is written spelled out', () => {
  const { tree, errors } = parseOutline('P\n  E\n    - a | 1 person-day\n    - b | 2.5 person-days\n    - c | 6 person-hours\n    - d | 3pd');
  assert.deepEqual(errors, []);
  const eff = (name) => Object.values(tree.nodes).find((n) => n.name === name).effort;
  assert.deepEqual([eff('a'), eff('b'), eff('c'), eff('d')], [
    { value: 1, unit: 'pd' }, { value: 2.5, unit: 'pd' }, { value: 6, unit: 'ph' }, { value: 3, unit: 'pd' },
  ]);
  const out = toOutline(tree);
  assert.match(out, /- a \| 1 person-day$/m);
  assert.match(out, /- b \| 2.5 person-days$/m);
  assert.match(out, /- c \| 6 person-hours$/m);
  assert.deepEqual(serialize(parseOutline(out).tree).nodes.map((n) => n.effort), serialize(tree).nodes.map((n) => n.effort));
});

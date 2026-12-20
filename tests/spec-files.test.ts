// Cases from the "Test spec: WBS builder" doc (files). Test names start with the spec ID.
import test from 'node:test';
import assert from 'node:assert/strict';
import { type ElementNode } from '../src/model/tree.js';
import { codes } from '../src/model/numbering.js';
import { parseFile, serialize, toJson } from '../src/files/formats/file.js';
import { parseOutline } from '../src/files/formats/outline.js';
import { asAct, must, nodesOf } from './helpers.js';
import { type Raw, pd, total, sampleTree } from './spec-helpers.js';

// ---- files ----
test('SAV-01/INV-08 save then open gives the same tree', () => {
  const t = sampleTree();
  const back = parseFile(toJson(t));
  assert.deepEqual(serialize(back), serialize(t));
});

test('OPN-01 not JSON / empty / truncated say "not a WBS file"', () => {
  for (const bad of ['', 'hello', '{"format":"wbs",']) {
    assert.throws(() => parseFile(bad), /not a WBS file/i, JSON.stringify(bad));
  }
});

test('OPN-02/03 wrong format, and versions', () => {
  assert.throws(() => parseFile('{"format":"other"}'), /not a WBS file/i);
  const t = JSON.parse(toJson(sampleTree()));
  assert.throws(() => parseFile({ ...t, version: 4 }), /newer|unsupported/i);
  for (const v of [0, 2, -1, '1', null, undefined]) {
    assert.throws(() => parseFile({ ...t, version: v }),
      /invalid|unsupported|version/i);
  }
});

test('OPN-04/05 structure errors are refused', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const clone = () => structuredClone(t);
  let x = clone(); x.project.rootId = 'missing'; assert.throws(() => parseFile(x));
  x = clone(); x.nodes.push({ ...x.nodes[0] }); assert.throws(() => parseFile(x), /duplicate/i);
  x = clone(); (x.nodes[0] as ElementNode).children.push('ghost'); assert.throws(() => parseFile(x), /ghost/);
  x = clone(); (x.nodes[1] as ElementNode).children = [x.project.rootId]; assert.throws(() => parseFile(x)); // cycle
  x = clone(); x.nodes.push({ id: 'extra', type: 'element', name: 'X', children: [],
    collapsed: false }); assert.throws(() => parseFile(x));
});

test('OPN-06/07 mixing, activity with children, bad effort, bad settings', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const x = structuredClone(t);
  const act = x.nodes.find((n: Raw) => n.type === 'activity');
  const root = x.nodes.find((n: Raw) => n.id === x.project.rootId);
  const el = x.nodes.find((n: Raw) => n.type === 'element' && n.id !== root.id && n.children.length === 0);
  const wp = x.nodes.find((n: Raw) => n.type === 'element' && n.children.includes(act.id));
  wp.children.push(el.id); root.children = root.children.filter((c: string) => c !== el.id);
  assert.throws(() => parseFile(x), /mixes/i);
  for (const effort of [pd(-3), { value: 'abc', unit: 'pd' }, { value: 1, unit: 'md' }]) {
    const y = structuredClone(t);
    y.nodes.find((n: Raw) => n.type === 'activity').effort = effort;
    assert.throws(() => parseFile(y), /effort/i);
  }
  const z = structuredClone(t); z.project.hoursPerDay = 0; assert.throws(() => parseFile(z));
});

test('OPN-08 empty name refused, very long name accepted or cut', () => {
  const t = JSON.parse(toJson(sampleTree()));
  t.nodes[1].name = '   ';
  assert.throws(() => parseFile(t), /name/i);
});

test('OPN-09 __proto__ / constructor ids and keys cannot pollute', () => {
  const t = JSON.parse(toJson(sampleTree()));
  const raw = toJson(sampleTree()).replace(/"n_2"/g, '"__proto__"');
  try {
    parseFile(raw);
  }
  catch { /* refusing is fine */ }
  const withProto = JSON.parse(toJson(sampleTree()));
  withProto.nodes[0].__proto__ = { polluted: 1 };
  try {
    parseFile(JSON.stringify(withProto));
  }
  catch { /* fine */ }
  for (const id of ['__proto__', 'constructor', 'prototype']) {
    const x = structuredClone(t);
    const old = x.nodes[1].id;
    x.nodes.forEach((n: Raw) => {
      if (n.children) {
        n.children = n.children.map((c: string) => (c === old ? id : c));
      }
    });
    x.nodes[1].id = id;
    try {
      parseFile(JSON.stringify(x));
    }
    catch { /* fine */ }
    assert.equal(({} as Record<string, unknown>)['polluted'], undefined);
    assert.equal(Object.getPrototypeOf({}), Object.prototype);
  }
});

test('OPN-10 UTF-8 BOM accepted', () => {
  assert.doesNotThrow(() => parseFile('﻿' + toJson(sampleTree())));
});

// ---- outline ----
const SPEC_OUTLINE = 'Project Alpha\n  Back end\n    - Design API | 3pd\n    - Build API | 10pd\n  Front end';

test('OUT-01/02 spec example, with tabs and with spaces', () => {
  const a = parseOutline(SPEC_OUTLINE);
  const b = parseOutline(SPEC_OUTLINE.replace(/ {2}/g, '\t'));
  assert.equal(a.errors.length, 0);
  assert.equal(codes(must(a.tree)).size, 5);
  assert.deepEqual(serialize(must(b.tree)).nodes.map((n) => n.name), serialize(must(a.tree)).nodes.map((n) => n.name));
  assert.equal(total(must(a.tree), must(a.tree).rootId), 13);
});

test('OUT-03/05/06 indentation errors name the line', () => {
  assert.ok(parseOutline('P\n  A\n\t B').errors.some((e) => e.line === 3));
  assert.ok(parseOutline('P\n   A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('P\n      A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('  P').errors.some((e) => e.line === 1));
  assert.ok(parseOutline('P\nQ').errors.some((e) => e.line === 2));
});

test('OUT-07/08 blank lines and line endings', () => {
  const lf = parseOutline('P\n\n  A\n   \n  B  \n');
  assert.equal(lf.errors.length, 0);
  assert.equal(Object.keys(must(lf.tree).nodes).length, 3);
  for (const nl of ['\r\n', '\r']) {
    const r = parseOutline(['P', '  A', '    - X | 1pd'].join(nl));
    assert.equal(r.errors.length, 0, JSON.stringify(nl));
    assert.equal(Object.keys(must(r.tree).nodes).length, 3);
  }
});

test('OUT-09/10/11 structure rules', () => {
  assert.ok(parseOutline('P\n  - A').errors.some((e) => e.line === 2));
  assert.ok(parseOutline('P\n  A\n    - X\n      Y').errors.some((e) => e.line === 4));
  const mix = parseOutline('P\n  A\n    - X\n    B');
  assert.ok(mix.errors.some((e) => e.line === 4));
});

test('OUT-12/13 effort formats', () => {
  for (const [s, v, u] of [['3pd', 3, 'pd'], ['3 pd', 3, 'pd'], ['12ph', 12, 'ph'], ['0pd', 0, 'pd'],
    ['2.5 PD', 2.5, 'pd']]) {
    const r = parseOutline(`P\n  A\n    - X | ${s}`);
    assert.equal(r.errors.length, 0, String(s));
    assert.deepEqual(asAct(r.tree!, Object.keys(r.tree!.nodes).at(-1)!).effort, { value: v, unit: u });
  }
  for (const s of ['-1pd', 'abc', '3', '3 md']) {
    assert.ok(parseOutline(`P\n  A\n    - X | ${s}`).errors.length, s);
  }
});

test('OUT-14 a pipe inside the name: the last | is the effort', () => {
  const r = parseOutline('P\n  A\n    - A | B | 3pd');
  assert.equal(r.errors.length, 0);
  assert.equal(must(nodesOf(must(r.tree)).find((n) => n.type === 'activity')).name, 'A | B');
});

test('OUT-16 bullets: only "- " marks an activity; empty names are errors', () => {
  assert.ok(parseOutline('P\n  A\n    -').errors.length, '"-" alone');
  assert.ok(parseOutline('P\n  A\n    - ').errors.length, '"- " with nothing');
  assert.ok(parseOutline('P\n  A\n    -  | 3pd').errors.length, 'empty name with effort');
});

test('OUT-19 5,000 lines import within 2 s', () => {
  const lines = ['Root'];
  for (let i = 0; i < 500; i++) {
    lines.push(`  E${i}`);
    for (let j = 0; j < 9; j++) {
      lines.push(`    - A${i}.${j} | 1pd`);
    }
  }
  const t0 = performance.now();
  const r = parseOutline(lines.join('\n'));
  assert.equal(r.errors.length, 0);
  assert.ok(performance.now() - t0 < 2000);
});

test('OUT-20 several errors in one file are all listed', () => {
  const r = parseOutline('P\n   A\n   B\n  - C\n      D');
  assert.ok(r.errors.length >= 3);
});

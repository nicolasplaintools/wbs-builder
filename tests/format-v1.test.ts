// The file format is frozen at version 1 (see "File format" in docs/SPEC.md): this fixture is a file as the app wrote
// it, with every part of the format in it. It must keep opening, and the app must keep writing it back unchanged. A
// change that breaks one of these tests changes the format: add an optional field instead, or start a new version.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import { wbsSchema } from '../src/files/ai/file-schema.js';
import { VERSION, parseFile, toJson } from '../src/files/formats/file.js';
import { nodesOf } from './helpers.js';

const text = readFileSync(new URL('./fixtures/format-v1.wbs.json', import.meta.url), 'utf8');
const file: unknown = JSON.parse(text);

test('format v1: the version is 1', () => {
  assert.equal(VERSION, 1);
  assert.equal((file as { version: number }).version, 1);
});

test('format v1: the fixture opens with every part of the format', () => {
  const tree = parseFile(file);
  assert.deepEqual([tree.settings.hoursPerDay, tree.settings.displayUnit, tree.view], [7.5, 'ph', 'progress']);
  const nodes = nodesOf(tree);
  assert.equal(nodes.length, 10);
  assert.equal(nodes.filter((n) => n.responsible).length, 2);
  assert.ok(nodes.some((n) => n.type === 'element' && n.collapsed), 'a collapsed package');
  assert.ok(nodes.some((n) => n.type === 'element' && n.roughEffort?.value === 12), 'a rough estimate');
  const acts = nodes.filter((n) => n.type === 'activity');
  assert.ok(acts.some((n) => n.actual && !n.remaining), 'actual effort alone');
  assert.ok(acts.some((n) => n.remaining?.value === 0), 'a done activity');
  assert.ok(acts.some((n) => n.actual && n.remaining?.value === 3), 'actual and remaining effort');
  assert.deepEqual(tree.team.map((m) => [m.name, m.role]), [['Dana Rossi', 'Designer'], ['Lee Bruno', '']]);
  assert.deepEqual(tree.risks.map((r) => [r.title, r.status, r.owner]),
    [['API changes', 'open', 'm_1'], ['Vendor delay', 'mitigated', '']]);
});

test('format v1: opening and saving the fixture gives the same file, byte for byte', () => {
  assert.equal(`${toJson(parseFile(file))}\n`, text);
});

test('format v1: the fixture passes the JSON Schema', () => {
  const validate = new Ajv2020({ strict: true }).compile(wbsSchema());
  assert.equal(validate(file), true, JSON.stringify(validate.errors));
});

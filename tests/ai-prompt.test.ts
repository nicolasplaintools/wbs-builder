import test from 'node:test';
import assert from 'node:assert/strict';
import Ajv2020 from 'ajv/dist/2020.js';
import { EXAMPLE, aiPrompt, schemaText } from '../src/files/ai/ai-prompt.js';
import { wbsSchema } from '../src/files/ai/file-schema.js';
import { parseFile, serialize } from '../src/files/formats/file.js';
import { sample } from './helpers.js';

const validate = new Ajv2020({ strict: true }).compile(wbsSchema());

test('ai: the example in the prompt loads, and passes the schema', () => {
  assert.doesNotThrow(() => parseFile(EXAMPLE));
  assert.equal(validate(EXAMPLE), true, JSON.stringify(validate.errors));
});

test('ai: a file the app saves passes the schema', () => {
  const file: unknown = JSON.parse(JSON.stringify(serialize(sample().tree)));
  assert.equal(validate(file), true, JSON.stringify(validate.errors));
});

// [path to change, new value; undefined deletes it]
const BAD: [string, (string | number)[], unknown][] = [
  ['format', ['format'], 'x'],
  ['version', ['version'], 4],
  ['display unit', ['project', 'displayUnit'], 'weeks'],
  ['hours per day', ['project', 'hoursPerDay'], 25],
  ['negative effort', ['nodes', 3, 'effort', 'value'], -1],
  ['effort unit', ['nodes', 3, 'effort', 'unit'], 'pw'],
  ['empty name', ['nodes', 3, 'name'], ''],
  ['long name', ['nodes', 3, 'name'], 'x'.repeat(201)],
  ['missing children', ['nodes', 0, 'children'], undefined],
  ['extra key', ['nodes', 3, 'extra'], 1],
  ['no nodes', ['nodes'], []],
  ['risk probability', ['risks', 0, 'probability'], 6],
  ['risk impact not whole', ['risks', 0, 'impact'], 2.5],
  ['risk status', ['risks', 0, 'status'], 'later'],
  ['risk without title', ['risks', 0, 'title'], undefined],
  ['risk extra key', ['risks', 0, 'score'], 12],
  ['member without a name', ['team', 0, 'name'], undefined],
  ['member extra key', ['team', 0, 'email'], 'x@y.z'],
  ['responsible not an id', ['nodes', 3, 'responsible'], 7],
  ['risk owner not an id', ['risks', 0, 'owner'], 7],
  ['team not a list', ['team'], 'Dana'],
];

function changed(path: (string | number)[], value: unknown): unknown {
  const file = structuredClone(EXAMPLE) as unknown;
  let at = file as Record<string | number, unknown>;
  for (const key of path.slice(0, -1)) {
    at = at[key] as Record<string | number, unknown>;
  }
  const last = path[path.length - 1];
  if (value === undefined) {
    Reflect.deleteProperty(at, last);
  }
  else {
    at[last] = value;
  }
  return file;
}

test('ai: the schema refuses malformed files', () => {
  for (const [label, path, value] of BAD) {
    assert.equal(validate(changed(path, value)), false, label);
  }
});

test('ai: the prompt carries the rules, the example and the schema', () => {
  const text = aiPrompt();
  assert.ok(text.includes(JSON.stringify(EXAMPLE, null, 2)));
  assert.ok(text.includes(schemaText()));
  assert.deepEqual(JSON.parse(schemaText()), JSON.parse(JSON.stringify(wbsSchema())));
  assert.match(text, /only the JSON/);
  assert.match(text, /never both/);
});

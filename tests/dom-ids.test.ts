import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string): string => readFileSync(p, 'utf8');
const sources = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [read(p)] : [];
});

// every id the code can look up (DomId in src/view/dom.ts) is in index.html or created by a panel
test('DOM ids: each DomId exists in index.html or is created in src', () => {
  const union = /export type DomId =([^;]+);/.exec(read('src/view/dom.ts'))![1];
  const ids = [...union.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
  assert.ok(ids.length > 20, 'the DomId union was not found');
  const html = read('index.html');
  const code = sources('src').join('\n');
  for (const id of ids) {
    const inHtml = html.includes(`id="${id}"`);
    const created = code.includes(`id: '${id}'`);
    assert.ok(inHtml || created, `DomId '${id}' is neither in index.html nor created in src`);
  }
});

// every literal passed to $() or byId() is in the union (the compiler checks too; this also covers casts)
test('DOM ids: every $() / byId() literal is a DomId', () => {
  const union = /export type DomId =([^;]+);/.exec(read('src/view/dom.ts'))![1];
  const ids = new Set([...union.matchAll(/'([a-z-]+)'/g)].map((m) => m[1]));
  const code = sources('src').join('\n');
  for (const m of code.matchAll(/(?:\$|byId)(?:<[A-Za-z]+>)?\('([^']+)'\)/g)) {
    assert.ok(ids.has(m[1]), `'${m[1]}' is looked up but is not a DomId`);
  }
});

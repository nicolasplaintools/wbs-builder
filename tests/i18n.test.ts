import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { page } from '../src/i18n/en/page.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('every data-t in index.html has its entry, and every entry is used', () => {
  const used = [...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(used)].sort(), Object.keys(page).sort());
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { page } from '../src/i18n/en/page.js';
import { isDefaultElementName, msg, setLang } from '../src/i18n/index.js';
import { fmtTotal } from '../src/present/format.js';
import { parseOutline } from '../src/files/formats/outline.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('every data-t in index.html has its entry, and every entry is used', () => {
  const used = [...html.matchAll(/data-t="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(used)].sort(), Object.keys(page).sort());
});

test('in Japanese the figures, the sample and the errors are Japanese', () => {
  setLang('ja');
  try {
    assert.equal(fmtTotal(104, 'pd', 8), '13人日');
    const { tree, errors } = parseOutline(msg.sample);
    assert.deepEqual(errors, []);
    assert.equal(tree?.nodes[tree.rootId]?.name, 'ウェブサイト刷新');
    assert.equal(parseOutline('').errors[0].message, 'アウトラインが空です。');
    assert.ok(isDefaultElementName('New element') && isDefaultElementName('新しいパッケージ'));
  }
  finally {
    setLang('en');
  }
});

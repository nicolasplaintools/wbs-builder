import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { page } from '../src/i18n/en/page.js';
import { LANGUAGES, isDefaultElementName, msg, setLang } from '../src/i18n/index.js';
import { fmtTotal } from '../src/present/format.js';
import { parseOutline } from '../src/files/formats/outline.js';
import { parseEffortInput } from '../src/model/calc/effort.js';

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

test('full-width digits typed with a Japanese input method are read as numbers', () => {
  assert.deepEqual(parseEffortInput('４．５'), { value: 4.5 });
  const { tree } = parseOutline('案件\n  設計\n    - 画面を作る | ４人日');
  const activity = Object.values(tree?.nodes ?? {}).find((n) => n?.type === 'activity');
  assert.deepEqual(activity?.type === 'activity' ? activity.effort : null, { value: 4, unit: 'pd' });
});

test('outlines take a decimal comma as well as a point', () => {
  const { tree } = parseOutline('P\n  A\n    - x | 4,5 pd');
  const activity = Object.values(tree?.nodes ?? {}).find((n) => n?.type === 'activity');
  assert.deepEqual(activity?.type === 'activity' ? activity.effort : null, { value: 4.5, unit: 'pd' });
});

// every entry of a dictionary that is plain text, by its path
const texts = (words: unknown, path = ''): [string, string][] => {
  if (typeof words === 'string') {
    return [[path, words]];
  }
  return typeof words === 'object' && words !== null
    ? Object.entries(words).flatMap(([k, v]) => texts(v, `${path}.${k}`)) : [];
};

// words that another language spells as English does
const SAME = new Set([
  'auto', 'Editar', 'Plan', 'Zoom', 'Menu', 'Design', 'Schema', 'JSON Schema',
  'P × I', 'Real', 'AI', '.', ',', 'pd', 'ph',
]);

test('no language is left with an English text', () => {
  const english = new Map(texts(msg));
  for (const { id } of LANGUAGES.filter((l) => l.id !== 'en')) {
    setLang(id);
    try {
      const left = texts(msg).filter(([path, text]) => english.get(path) === text && !SAME.has(text));
      assert.deepEqual(left, [], id);
    }
    finally {
      setLang('en');
    }
  }
});

test('the sample of every language reads without errors and has the same shape', () => {
  const shape = (): string => {
    const { tree, errors } = parseOutline(msg.sample);
    assert.deepEqual(errors, []);
    return Object.values(tree?.nodes ?? {})
      .map((n) => (n?.type === 'activity' ? `a${n.effort?.value ?? ''}${n.effort?.unit ?? ''}` : 'e')).join();
  };
  const english = shape();
  for (const { id } of LANGUAGES) {
    setLang(id);
    try {
      assert.equal(shape(), english, id);
    }
    finally {
      setLang('en');
    }
  }
});

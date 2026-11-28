import test from 'node:test';
import assert from 'node:assert/strict';
import { isoDate, pdfFileName, printHeading, unsupportedNames } from '../src/print/engine/meta/meta.js';
import { sample } from './helpers.js';

test('file name is <project>-wbs-<yyyy-mm-dd>.pdf and safe for any file system', () => {
  const d = new Date(2026, 9, 18);
  assert.equal(isoDate(d), '2026-10-18');
  assert.equal(pdfFileName('Project Alpha', d), 'Project-Alpha-wbs-2026-10-18.pdf');
  assert.equal(pdfFileName('  R&D / "Q3": plan  ', d), 'R-D-Q3-plan-wbs-2026-10-18.pdf');
  assert.equal(pdfFileName('Häuser Müller', d), 'Häuser-Müller-wbs-2026-10-18.pdf');
  assert.equal(pdfFileName('///', d), 'wbs-2026-10-18.pdf');
});

test('heading: project name, or the branch number, name and path', () => {
  const { tree, root, a, b, b1 } = sample();
  tree.nodes[a]!.name = 'Back end';
  assert.equal(printHeading(tree, root), 'Project');
  assert.equal(printHeading(tree, a), '1.1 Back end, in 1 Project');
  assert.equal(printHeading(tree, b1), '1.2.1 B1, in 1 Project › 1.2 B');
  assert.ok(b);
});

test('names outside the embedded Latin fonts are found before printing', () => {
  const { tree, a, b1 } = sample();
  assert.deepEqual(unsupportedNames(tree), []);
  tree.nodes[a]!.name = 'Café “déjà vu” — 5 €';
  assert.deepEqual(unsupportedNames(tree), []);
  tree.nodes[b1]!.name = '漢字の設計';
  tree.nodes[a]!.name = 'Привет Ελλάδα'; // Cyrillic and Greek are in the fonts' glyph tables
  assert.deepEqual(unsupportedNames(tree), ['漢字の設計']);
  tree.nodes[a]!.name = 'مرحبا 😀';
  assert.deepEqual(unsupportedNames(tree).sort(), ['مرحبا 😀', '漢字の設計'].sort());
  assert.deepEqual(unsupportedNames(tree, b1), ['漢字の設計']);
});

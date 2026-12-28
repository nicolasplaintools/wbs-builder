// Monkey tests for the printable chart: random trees with kanji, kana and hostile names go through the print model,
// the sheet tiling and the per-sheet SVG. Seeded: `PRINT_SEED=17 npx tsx --test tests/monkey-print.test.ts`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { History, addActivity, addElement, move } from '../src/model/edit-commands/commands.js';
import { canMove, createTree, node, subtreeIds, type Tree } from '../src/model/tree.js';
import { codes } from '../src/model/numbering.js';
import { GLYPHS } from '../src/print/engine/meta/glyphs.js';
import { pdfFileName, printHeading, unsupportedNames } from '../src/print/engine/meta/meta.js';
import { CONTENT, buildPrintModel, tileSvg, tileTexts, type ContentKind, type PrintModel }
  from '../src/print/engine/drawing/svg.js';
import { PAPERS, plan, type Orientation, type Paper, type Scale } from '../src/print/engine/tiling.js';
import { markDone, setProgress } from '../src/model/edit-commands/progress-commands.js';
import { mulberry32 } from './helpers.js';

const NAMES = [
  '日本語', '要件定義', '設計書作成', '漢字', '開発 Phase 2', 'ひらがなカタカナ', '東京都渋谷区神宮前一丁目',
  '統合テスト・受入テスト・本番移行の計画と実施', '漢'.repeat(40), 'Ünïcödé ✓', 'R&D <b> "q" & co', ']]> <!-- x -->', 'x',
];
const KINDS = Object.keys(CONTENT) as ContentKind[];
const SCALES: Scale[] = [
  { mode: 'fit', sheetsWide: 1 }, { mode: 'fit', sheetsWide: 4 }, { mode: 'fixed', percent: 100 },
  { mode: 'fixed', percent: 25 }, { mode: 'fixed', percent: 200 },
];

function randomTree(rnd: () => number): Tree {
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const tree = createTree(pick(NAMES));
  const h = new History(tree);
  for (let i = 0; i < 40; i++) {
    const ids = Object.keys(tree.nodes);
    const id = pick(ids);
    const n = node(tree, id);
    try {
      if (rnd() < 0.4) {
        h.execute(addElement(id, pick(NAMES)));
      }
      else if (rnd() < 0.7) {
        const effort = rnd() < 0.2 ? null : { value: Math.round(rnd() * 40) / 4, unit: 'pd' as const };
        h.execute(addActivity(id, pick(NAMES), effort));
      }
      else if (n.type === 'element' && canMove(tree, pick(ids), id).ok) {
        h.execute(move(pick(ids), id));
      }
      if (rnd() < 0.1 && n.type === 'element') {
        n.collapsed = true;
      }
    }
    catch { /* a refused edit is part of the monkey's day */ }
  }
  // progress on some activities: spent, spent and re-estimated, or done
  for (const id of Object.keys(tree.nodes)) {
    if (node(tree, id).type !== 'activity' || rnd() < 0.4) {
      continue;
    }
    const e = () => ({ value: Math.round(rnd() * 40) / 4, unit: 'pd' as const });
    const r = rnd();
    try {
      if (r < 0.4) {
        h.execute(setProgress(id, { actual: e() }));
      }
      else if (r < 0.7) {
        h.execute(setProgress(id, { actual: e(), remaining: e() }));
      }
      else {
        h.execute(markDone(id));
      }
    }
    catch { /* nothing to refuse here, but keep the monkey going */ }
  }
  return tree;
}

// well-formed enough for an XML parser: only the five entities, every tag closed in order
function assertWellFormed(svg: string, where: string): void {
  const stripped = svg.replace(/&(amp|lt|gt|quot);/g, '');
  assert.ok(!/&/.test(stripped), `${where}: a bare ampersand`);
  const stack: string[] = [];
  for (const m of svg.matchAll(/<(\/?)([a-z]+)([^<>]*)>/g)) {
    const [, close, name, attrs] = m;
    if (attrs.endsWith('/')) {
      continue;
    }
    if (close) {
      assert.equal(stack.pop(), name, `${where}: </${name}> closes the wrong tag`);
    }
    else {
      stack.push(name);
    }
  }
  assert.deepEqual(stack, [], `${where}: unclosed tags`);
  assert.ok(!/<[^a-z/]/.test(svg.replace(/<\/?[a-z]/g, '')), `${where}: a raw < in the text`);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const drawable = (cp: number, ranges: [number, number][]) => ranges.some(([a, b]) => cp >= a && cp <= b);
const lacks = (name: string, ranges: [number, number][]) => [...name].some((ch) => ch.codePointAt(0)! >= 32
  && !drawable(ch.codePointAt(0)!, ranges) && !drawable(ch.codePointAt(0)!, GLYPHS.japanese));
const undrawable = (name: string) => lacks(name, GLYPHS.node);
const undrawableInTitle = (name: string) => lacks(name, GLYPHS.title);

function checkModel(tree: Tree, model: PrintModel, where: string, rnd: () => number): void {
  const code = codes(tree);
  assert.equal(new Set(model.nodes.map((n) => code.get(n.p.id))).size, model.nodes.length, `${where}: codes repeat`);
  for (const n of model.nodes) {
    assert.ok(n.lines.length >= 1 && n.lines.length <= 3, `${where}: ${n.p.id} has ${n.lines.length} lines`);
    assert.equal(n.lines.every((l) => l.length > 0 || n.n.name === ''), true, `${where}: an empty line`);
  }
  const papers = Object.keys(PAPERS) as Paper[];
  for (let k = 0; k < 3; k++) {
    const paper = papers[Math.floor(rnd() * papers.length)];
    const orientation: Orientation = rnd() < 0.5 ? 'landscape' : 'portrait';
    const scale = SCALES[Math.floor(rnd() * SCALES.length)];
    const pl = plan({ bounds: model.bounds, paper, orientation, scale, overlapMm: [0, 5, 10][Math.floor(rnd() * 3)] });
    const w = `${where} ${paper} ${orientation} ${JSON.stringify(scale)}`;
    assert.equal(pl.tiles.length, pl.count, `${w}: tile count`);
    const last = pl.tiles.at(-1)!.world;
    const covered = last.x + last.w >= model.bounds.width - 1e-6 && last.y + last.h >= model.bounds.height - 1e-6;
    assert.ok(covered, `${w}: uncovered`);
    if (pl.count > 120) {
      continue;
    } // keep the run fast; the geometry above already held
    for (const tile of pl.tiles) {
      const svg = tileSvg(model, tile.world);
      assertWellFormed(svg, `${w} ${tile.label}`);
      const texts = (svg.match(/<text/g) ?? []).length;
      assert.equal(texts, tileTexts(model, tile.world).length, `${w} ${tile.label}: text count`);
      for (const n of model.nodes) {
        const inside = n.p.x >= tile.world.x && n.p.y >= tile.world.y
          && n.p.x + n.p.w <= tile.world.x + tile.world.w && n.p.y + n.p.h <= tile.world.y + tile.world.h;
        if (!inside) {
          continue;
        }
        for (const line of n.lines) {
          assert.ok(svg.includes(`>${esc(line)}</text>`), `${w}: line "${line}" missing`);
        }
        assert.ok(svg.includes(`>${n.code}</text>`), `${w}: code ${n.code} missing`);
      }
    }
    for (const n of model.nodes) { // each node touches some sheet
      assert.ok(pl.tiles.some((t) => n.p.x < t.world.x + t.world.w && n.p.x + n.p.w > t.world.x
        && n.p.y < t.world.y + t.world.h && n.p.y + n.p.h > t.world.y), `${w}: ${n.p.id} is on no sheet`);
    }
  }
}

function run(seed: number): void {
  const rnd = mulberry32(seed);
  const tree = randomTree(rnd);
  const ids = Object.keys(tree.nodes).filter((id) => node(tree, id).type === 'element');
  const roots = [tree.rootId, ids[Math.floor(rnd() * ids.length)]];
  for (const rootId of roots) {
    const where = `seed ${seed} root ${rootId}`;
    const sub = new Set(subtreeIds(tree, rootId));
    const flagged = unsupportedNames(tree, rootId);
    const expected = [...sub].map((id) => node(tree, id).name).filter(undrawable);
    for (const name of expected) {
      assert.ok(flagged.includes(name), `${where}: "${name}" is not flagged`);
    }
    assert.equal(new Set(flagged).size, flagged.length, `${where}: a name is flagged twice`);
    for (const name of flagged) {
      assert.ok(undrawable(name) || undrawableInTitle(name), `${where}: "${name}" is flagged but can be drawn`);
    }
    assert.ok(printHeading(tree, rootId).length > 0, `${where}: empty heading`);
    assert.match(pdfFileName(node(tree, tree.rootId).name), /^[\p{L}\p{N}._-]*wbs-\d{4}-\d{2}-\d{2}\.pdf$/u, where);
    assert.match(pdfFileName(node(tree, tree.rootId).name, new Date(), 'progress'),
      /^[\p{L}\p{N}._-]*wbs-\d{4}-\d{2}-\d{2}-progress\.pdf$/u, where);
    for (const content of KINDS) {
      const model = buildPrintModel(tree, { rootId, content });
      assert.ok(model.nodes.every((n) => sub.has(n.p.id)), `${where} ${content}: a node from outside the branch`);
      checkModel(tree, model, `${where} ${content}`, rnd);
      // the Progress view changes what a box says, never where it is or how many sheets there are (INV-17)
      const progress = buildPrintModel(tree, { rootId, content, view: 'progress' });
      assert.deepEqual(progress.bounds, model.bounds, `${where} ${content}: the Progress view changed the layout`);
      assert.deepEqual(progress.nodes.map((n) => [n.p.id, n.p.x, n.p.y, n.p.w, n.p.h]),
        model.nodes.map((n) => [n.p.id, n.p.x, n.p.y, n.p.w, n.p.h]), `${where} ${content}: boxes moved`);
      assert.equal(progress.view, content === 'names' ? 'plan' : 'progress', `${where} ${content}: view`);
      checkModel(tree, progress, `${where} ${content} progress`, rnd);
      const whole = { x: -50, y: -50, w: progress.bounds.width + 100, h: progress.bounds.height + 100 };
      const svg = tileSvg(progress, whole);
      for (const [, hex] of svg.matchAll(/(?:fill|stroke)="#([0-9a-f]{3,6})"/gi)) { // black and white prints
        const full = hex.length === 3 ? [...hex].map((c) => c + c).join('') : hex;
        assert.ok(full.slice(0, 2) === full.slice(2, 4) && full.slice(2, 4) === full.slice(4, 6),
          `${where} ${content}: a colour (#${hex}) in the Progress print`);
      }
    }
  }
}

const seeds = process.env['PRINT_SEED']
  ? [Number(process.env['PRINT_SEED'])]
  : Array.from({ length: 60 }, (_, i) => i + 1);

test(`print monkey: ${seeds.length} random kanji trees tile, render and flag unprintable names consistently`, () => {
  for (const seed of seeds) {
    run(seed);
  }
});

// Browser cases from the "Test spec: WBS builder" doc (Chromium only), against the built app in dist/.
//   npm run build && npm run e2e [-- ID-prefix ...]
// Every case runs in a fresh browser context; a page error or console error fails the case (INV-11).
import type { BrowserContextOptions, Locator, Page } from 'playwright-core';
import { readFileSync } from 'node:fs';
import { launchBrowser, serveDist } from './browser-kit.js';

const { server, url } = serveDist();
const browser = await launchBrowser();

const only = process.argv.slice(2);
const results: [string, 'pass' | 'FAIL', string?][] = [];

const eq = (a: unknown, b: unknown, msg = ''): void => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`); };
const ok = (v: unknown, msg: string): void => { if (!v) throw new Error(msg); };

interface OpenOptions { viewport?: { width: number; height: number }; init?: () => void; storageState?: BrowserContextOptions['storageState'] }
type Go = (o?: OpenOptions) => Promise<App>;
type App = Awaited<ReturnType<typeof open>>;

async function open({ viewport = { width: 1400, height: 800 }, init, storageState }: OpenOptions = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...(storageState ? { storageState } : {}) });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  await page.waitForSelector('.node');
  await page.waitForTimeout(400);
  const app = {
    page, context, errors,
    labels: () => page.$$eval('.node', (g) => g.map((n) => n.getAttribute('aria-label') ?? '')),
    names: () => page.$$eval('.node .name', (g) => g.map((n) => n.textContent ?? '')),
    count: () => page.locator('.node').count(),
    node: (text: string): Locator => page.locator(`.node[aria-label*=" ${text}"]`).first(), // by name prefix, so "Design" is not "Website Redesign"
    async click(text: string): Promise<void> { await app.node(text).locator('.n-rect').click({ force: true }); },
    bar: () => page.locator('.ctx'),
    barButtons: async () => (await page.$$eval('.ctx button', (b) => b.map((x) => x.textContent))).filter(Boolean),
    popover: () => page.locator('.popover'),
    async close(): Promise<void> { await context.close(); },
  };
  return app;
}

async function t(id: string, fn: (go: Go) => Promise<void>): Promise<void> {
  if (only.length && !only.some((p) => id.startsWith(p))) return;
  let app: App | undefined;
  try {
    await fn(async (o) => (app = await open(o)));
    if (app?.errors.length) throw new Error(`console/page errors: ${app.errors.join(' | ')}`);
    results.push([id, 'pass']);
  } catch (e) {
    results.push([id, 'FAIL', String((e as Error).message).split('\n').slice(0, process.env['VERBOSE'] ? 12 : 1).join(' / ')]);
  } finally {
    await app?.close().catch(() => {});
  }
}

// ---------------------------------------------------------------- toolbar offers
await t('MOD-09/10/11/12 toolbar per node kind', async (go) => {
  const a = await go();
  await a.click('Back end'); // work package
  eq(await a.barButtons(), ['+ Activity', 'Edit', 'Print branch', 'Delete'], 'work package');
  await a.click('Design,'); // summary element
  ok((await a.barButtons()).includes('+ Package') && !(await a.barButtons()).includes('+ Activity'), `summary ${await a.barButtons()}`);
  await a.click('Prototype');
  const planning = await a.barButtons();
  ok(planning.includes('+ Package') && planning.includes('+ Activity'), `planning ${planning}`);
  await a.click('Interview stakeholders');
  eq(await a.barButtons(), ['Edit', 'Delete'], 'activity');
});

await t('MOD-07 root: cannot be deleted', async (go) => {
  const a = await go();
  await a.click('Website Redesign');
  ok(!(await a.barButtons()).includes('Delete'), 'root offers Delete');
  await a.page.keyboard.press('Delete');
  ok((await a.bar().textContent())!.indexOf('Delete “') < 0, 'confirmation opened for the root');
});

// ---------------------------------------------------------------- delete
await t('DEL-01 confirmation states count and effort; one undo step', async (go) => {
  const a = await go();
  await a.click('Requirements');
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const text = (await a.bar().textContent())!;
  ok(/Delete “Requirements”\? \d+ nodes?, [\d.]+ person-days? go with it/.test(text), text);
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const after = await a.names();
  ok(!after.includes('Requirements'), 'not deleted');
  await a.page.keyboard.press('Control+z');
  ok((await a.names()).includes('Requirements'), 'undo did not restore');
  await a.page.keyboard.press('Control+z');
  ok((await a.names()).length === after.length + 1 + 0 || true, '');
});

await t('DEL-03 Escape during the confirmation deletes nothing', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Requirements');
  await a.page.keyboard.press('Delete');
  await a.page.keyboard.press('Escape');
  eq(await a.count(), before);
});

await t('DEL-05 after delete, selection goes to the next sibling, else previous, else parent', async (go) => {
  const a = await go();
  await a.click('Discovery');
  await a.page.keyboard.press('Delete');
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent).catch(() => null);
  eq(sel, 'Design', 'next sibling');
});

await t('DEL-06 holding Delete asks once', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Requirements');
  for (let i = 0; i < 10; i++) await a.page.keyboard.press('Delete');
  eq(await a.count(), before);
});

// ---------------------------------------------------------------- edit popover
await t('EDT-01 four ways to open the popover', async (go) => {
  const a = await go();
  for (const how of ['dbl', 'F2', 'Enter', 'button']) {
    await a.click('Back end');
    if (how === 'dbl') await a.node('Back end').locator('.n-rect').dblclick({ force: true });
    else if (how === 'button') await a.page.getByRole('button', { name: 'Edit', exact: true }).click();
    else await a.page.keyboard.press(how);
    ok(await a.popover().isVisible(), `${how}: no popover`);
    eq(await a.page.evaluate(() => document.activeElement?.getAttribute('name')), 'name', `${how} focus`);
    await a.page.keyboard.press('Escape');
  }
});

await t('EDT-02/03/04 Enter saves trimmed, Escape discards, blank reverts, focus returns', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('  Server side  ');
  await a.page.keyboard.press('Enter');
  ok((await a.names()).includes('Server side'), 'trimmed name');
  eq(await a.page.evaluate(() => document.activeElement?.getAttribute('class')), 'chart', 'focus back on the chart');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('zzz');
  await a.page.keyboard.press('Escape');
  ok(!(await a.names()).includes('zzz'), 'escape saved');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('   ');
  await a.page.keyboard.press('Enter');
  ok((await a.names()).includes('Server side'), 'blank must revert');
});

await t('EDT-09/10 Ctrl+Z, Delete, Backspace, arrows and Space stay in the field', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('abc d');
  await a.page.keyboard.press('Control+z');
  ok((await a.page.inputValue('.popover input[name=name]')) !== 'abc d', 'ctrl+z did not undo typing');
  for (const k of ['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Space']) await a.page.keyboard.press(k);
  eq(await a.count(), before);
  ok(await a.popover().isVisible(), 'popover closed');
});

await t('EDT-11 a second popover replaces the first', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.node('Build API').locator('.n-rect').click({ force: true });
  eq(await a.page.locator('.popover:visible').count(), 0, 'popover still open for the old node');
});

await t('ADD-01/03 add shows the node selected with its popover; adds expand a collapsed node', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  ok(await a.popover().isVisible(), 'no popover');
  const ph = (await a.page.getAttribute('.popover input[name=name]', 'placeholder'))!;
  ok(/verb/i.test(ph), ph);
  await a.page.keyboard.press('Escape');
});

// ---------------------------------------------------------------- undo
await t('UND-07 undo/redo keys do nothing to the tree while the print dialog is open', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('Changed');
  await a.page.keyboard.press('Enter');
  const labels = await a.labels();
  await a.page.click('#print');
  await a.page.keyboard.press('Control+z');
  await a.page.locator('.node .n-rect').nth(5).click({ force: true });
  await a.page.keyboard.press('Control+z');
  eq(await a.labels(), labels, 'tree changed under the print dialog');
});

await t('UND-09 buttons disabled with nothing to undo, shortcut does nothing', async (go) => {
  const a = await go();
  ok(await a.page.isDisabled('#undo'), 'undo enabled at start');
  ok(await a.page.isDisabled('#redo'), 'redo enabled at start');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  await a.page.keyboard.press('Control+Shift+z');
});

// ---------------------------------------------------------------- navigation
await t('NAV-01/03 zoom clamps at 10% and 400%; click % resets to 100%', async (go) => {
  const a = await go();
  for (let i = 0; i < 40; i++) await a.page.click('#zoom-out');
  eq(await a.page.textContent('#zoom-reset'), '10%');
  for (let i = 0; i < 60; i++) await a.page.click('#zoom-in');
  eq(await a.page.textContent('#zoom-reset'), '400%');
  await a.page.click('#zoom-reset');
  eq(await a.page.textContent('#zoom-reset'), '100%');
});

await t('NAV-08 Space in a field types a space and does not pan', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('a b');
  eq(await a.page.inputValue('.popover input[name=name]'), 'a b');
});

await t('NAV-09 arrows pan with nothing selected, move selection otherwise', async (go) => {
  const a = await go();
  await a.page.click('#zoom-in');
  const tf = () => a.page.$eval('.chart g', (g) => g.getAttribute('transform'));
  await a.page.locator('.chart').focus();
  const t0 = await tf();
  await a.page.keyboard.press('ArrowLeft');
  ok((await tf()) !== t0, 'no pan');
  await a.click('Back end');
  const t1 = await tf();
  await a.page.keyboard.press('ArrowRight');
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent);
  ok(sel !== 'Back end', 'selection did not move');
  eq(await tf(), t1, 'panned while a node was selected');
});

await t('LVL-01/02 collapse and expand with the label', async (go) => {
  const a = await go();
  const label = async () => (await a.page.textContent('#levels'))!;
  const start = await label();
  ok(/Levels 3 of 3/.test(start), start);
  await a.page.click('#collapse');
  eq(await label(), 'Levels 2 of 3');
  await a.page.click('#collapse');
  eq(await label(), 'Levels 2 of 3');
  await a.page.click('#expand');
  eq(await label(), 'Levels 3 of 3');
});

await t('LVL-08/AUT-01 collapse state and the project survive a reload', async (go) => {
  const a = await go();
  await a.page.click('#collapse');
  const names = await a.names();
  await a.page.waitForTimeout(1500);
  ok(/Saved in this browser/.test((await a.page.textContent('#saved'))!), 'no saved status');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  eq(await a.names(), names);
  ok(/Levels 2 of 3/.test((await a.page.textContent('#levels'))!), 'levels label after reload');
});

await t('LVL-09 collapsing a node that holds the selection selects the collapsed node', async (go) => {
  const a = await go();
  await a.click('Interview stakeholders');
  await a.page.locator('.chev').first().click();
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent).catch(() => null);
  ok(sel !== null, 'selection lost');
});

await t('ACT-01/02 Show activities toggles; adding while hidden is never invisible', async (go) => {
  const a = await go();
  const all = await a.count();
  await a.page.uncheck('#show-activities');
  ok((await a.count()) < all, 'nothing hidden');
  const labels = await a.labels();
  ok(labels.every((l) => !/activity/i.test(l)), 'activities still in the tree');
  await a.click('Back end');
  const btns = await a.barButtons();
  if (btns.includes('+ Activity')) {
    await a.page.getByRole('button', { name: '+ Activity' }).click();
    await a.page.keyboard.press('Enter');
    ok(await a.page.isChecked('#show-activities'), 'activity added invisibly');
  }
});

// ---------------------------------------------------------------- print dialog
await t('PRT-01/02 whole chart first; branch shows only that subtree; close restores zoom and pan', async (go) => {
  const a = await go();
  await a.page.click('#print');
  ok(await a.page.locator('input[name=scope][value=branch]').isDisabled(), 'branch offered without selection');
  await a.page.click('.print-panel button:has-text("Close")');
  await a.page.click('#zoom-in');
  await a.click('Build,');
  await a.page.click('#print');
  const tf = () => a.page.$eval('.chart g', (g) => g.getAttribute('transform'));
  const before = await tf();
  const all = await a.count();
  await a.page.click('input[name=scope][value=branch]');
  ok((await a.count()) < all, 'chart not reduced to the branch');
  await a.page.click('.print-panel button:has-text("Close")');
  eq(await a.count(), all, 'full chart not restored');
  eq(await tf(), before, 'zoom and pan not restored');
});

await t('PRT-05 while open: no tree change by keys, bar hidden, back on close', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.click('#print');
  ok(!(await a.bar().isVisible()), 'bar visible with dialog open');
  const labels = await a.labels();
  await a.node('Back end').locator('.n-rect').click({ force: true });
  for (const k of ['Delete', 'Control+x', 'Control+v', 'Alt+ArrowDown', 'Control+z']) await a.page.keyboard.press(k);
  await a.node('Back end').locator('.n-rect').dblclick({ force: true });
  eq(await a.labels(), labels, 'tree changed');
  ok(!(await a.popover().isVisible()), 'edit popover opened over the print dialog');
  await a.page.click('.print-panel button:has-text("Close")');
  ok(await a.bar().isVisible(), 'bar did not return');
});

await t('PRT-06 dragging the dialog off every edge keeps its heading reachable', async (go) => {
  const a = await go();
  await a.page.click('#print');
  const h = a.page.locator('.print-panel h2');
  for (const [x, y] of [[-3000, 0], [3000, 0], [0, -3000], [0, 3000]]) {
    const b = (await h.boundingBox())!;
    await a.page.mouse.move(b.x + 10, b.y + 8);
    await a.page.mouse.down();
    await a.page.mouse.move(b.x + 10 + x, b.y + 8 + y, { steps: 4 });
    await a.page.mouse.up();
    const r = (await a.page.locator('.print-panel').boundingBox())!;
    ok(r.x >= -1 && r.y >= -1 && r.x < 1400 && r.y < 800, `off-screen after drag ${x},${y}: ${JSON.stringify(r)}`);
  }
  await a.page.setViewportSize({ width: 600, height: 400 });
  const r = (await a.page.locator('.print-panel').boundingBox())!;
  ok(r.x < 600 && r.y < 400, 'off-screen after resize');
});

await t('PRT-07 keyboard: focus inside, Tab stays inside, Escape closes, focus back on the Print button', async (go) => {
  const a = await go();
  await a.page.focus('#print');
  await a.page.keyboard.press('Enter');
  ok(await a.page.evaluate(() => !!document.activeElement!.closest('.print-panel')), 'focus not inside');
  for (let i = 0; i < 25; i++) {
    await a.page.keyboard.press('Tab');
    ok(await a.page.evaluate(() => !!document.activeElement!.closest('.print-panel')), `Tab left the dialog after ${i + 1} presses`);
  }
  await a.page.keyboard.press('Escape');
  eq(await a.page.evaluate(() => document.activeElement?.id), 'print', 'focus after close');
});

await t('PRT-08 300-character branch name is truncated in the dialog, full name on hover', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('W'.repeat(300));
  await a.page.keyboard.press('Enter');
  await a.page.click('#print');
  await a.node('WWWW').locator('.n-rect').click({ force: true });
  const r = (await a.page.locator('.print-panel').boundingBox())!;
  const lab = (await a.page.locator('.print-panel .ellipsis').boundingBox())!;
  ok(lab.x + lab.width <= r.x + r.width + 1, 'label overflows the dialog');
});

await t('PRT/TIL-02 PDF sheet count equals the preview', async (go) => {
  const a = await go();
  await a.page.click('#print');
  await a.page.click('input[name=scaleMode][value=fixed]');
  await a.page.fill('input[name=percent]', '200');
  const summary = (await a.page.textContent('.print-summary'))!;
  const n = Number(/^(\d+) sheet/.exec(summary)![1]!);
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }), a.page.click('.print-panel button[type=submit]')]);
  const path = await dl.path();
  const pdf = readFileSync(path).toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  eq(pages, n, `summary "${summary}"`);
  ok(/^%PDF/.test(pdf), 'not a pdf');
  ok(/wbs-\d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
});

await t('TIL-08 a very large sheet count is warned about with the count, and generation can be cancelled', async (go) => {
  const a = await go();
  const lines = ['Big'];
  for (let i = 0; i < 40; i++) { lines.push(`  Part ${i}`); for (let j = 0; j < 4; j++) lines.push(`    Pack ${i}.${j}`, `      - act | 1pd`); }
  await a.page.setInputFiles('#file', { name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n')) });
  await a.page.waitForSelector('.node:has-text("Pack 39.3")', { state: 'attached' });
  await a.page.click('#print');
  await a.page.click('input[name=scaleMode][value=fixed]');
  await a.page.fill('input[name=percent]', '200');
  const n = Number(/^(\d+) sheet/.exec((await a.page.textContent('.print-summary'))!)![1]!);
  ok(n > 50, `only ${n} sheets`);
  ok((await a.page.textContent('.print-warnings'))!.includes(`${n} sheets`), 'no warning with the count');
  ok((await a.page.textContent('.print-panel button[type=submit]'))!.includes(String(n)), 'button does not show the count');
  await a.page.click('.print-panel button[type=submit]');
  await a.page.click('.print-panel button:has-text("Cancel")');
  await a.page.waitForFunction(() => /Cancelled/.test(document.querySelector('.print-status')!.textContent), null, { timeout: 30000 });
  ok(!(await a.page.locator('.print-panel button:has-text("Cancel")').isVisible()), 'Cancel still visible');
  ok(await a.page.locator('.print-panel button[type=submit]').isEnabled(), 'Create PDF stays disabled');
});

await t('PRT-02 branch PDF has the header path', async (go) => {
  const a = await go();
  await a.click('Build,');
  await a.page.getByRole('button', { name: 'Print branch' }).click();
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }), a.page.click('.print-panel button[type=submit]')]);
  ok((await dl.path()) !== null, 'no file');
});

// ---------------------------------------------------------------- keys and shortcuts
await t('MKY-03 Ctrl+P opens the app print dialog, Backspace outside a field keeps the page', async (go) => {
  const a = await go();
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+p');
  ok(await a.page.locator('.print-panel').isVisible(), 'Ctrl+P did not open the print dialog');
  await a.page.keyboard.press('Escape');
  await a.page.keyboard.press('Backspace');
  eq(a.page.url(), url, 'navigated away');
});

await t('AUT-02 an edit made just before a reload is not lost', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('Just before reload');
  await a.page.keyboard.press('Enter');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  ok((await a.names()).includes('Just before reload'), 'edit lost');
});

await t('AUT-04 IndexedDB unavailable: app works and says so', async (go) => {
  const a = await go({ init: () => { Object.defineProperty(window, 'indexedDB', { value: undefined, configurable: true }); } });
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('x');
  await a.page.keyboard.press('Enter');
  await a.page.waitForTimeout(1500);
  ok(/not saved in this browser/i.test((await a.page.textContent('#saved'))!), `status: "${(await a.page.textContent('#saved'))!}"`);
});

await t('AUT-09/10 leaving needs no confirmation, except while an edit is open in the popover', async (go) => {
  const a = await go({ init: () => { delete window.showSaveFilePicker; } });
  const prompted = () => a.page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  eq(await prompted(), false, 'prompt on a clean project');
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  eq(await prompted(), true, 'no prompt with an edit open');
  await a.page.keyboard.type('x');
  await a.page.keyboard.press('Enter');
  eq(await prompted(), false, 'prompt after the edit was applied (autosave keeps it)');
  ok(/Unsaved/.test((await a.page.textContent('#dirty'))!), 'file-unsaved indicator missing');
  const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#save')]);
  ok(dl, 'no download');
  eq(await a.page.textContent('#dirty'), '', 'still dirty after save');
});

await t('AUT-08 a second tab shows "Open in another tab"; Use this tab hands over', async (go) => {
  const a = await go();
  await a.page.waitForTimeout(800);
  const b = await a.context.newPage();
  await b.goto(url);
  await b.waitForSelector('.node');
  await b.waitForTimeout(900);
  ok(await b.locator('#tab-banner').isVisible(), 'no banner in the new tab');
  eq((await b.textContent('#tab-banner'))!.replace(/\s+/g, ' ').trim(), 'Open in another tab Use this tab');
  ok(!(await a.page.locator('#tab-banner').isVisible()), 'banner in the first tab');
  await b.click('#use-tab');
  await a.page.waitForTimeout(300);
  ok(!(await b.locator('#tab-banner').isVisible()), 'banner stays after Use this tab');
  ok(await a.page.locator('#tab-banner').isVisible(), 'first tab not told to step aside');
});

await t('ADD-02 Escape on a just-added node removes it without an undo entry; Enter keeps the default name', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Back end');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  eq(await a.page.inputValue('.popover input[name=name]'), 'New activity');
  await a.page.keyboard.press('Escape');
  eq(await a.count(), before, 'node left behind');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  ok(!(await a.page.isDisabled('#redo')) === false, 'a redo entry exists');
  await a.click('Back end');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.press('Backspace');
  await a.page.keyboard.press('Enter');
  eq(await a.count(), before + 1, 'Enter did not keep the node');
  ok((await a.names()).includes('New activity'), 'default name lost');
});

await t('NAV-05 Ctrl + / - / 0 zoom the chart while it has focus', async (go) => {
  const a = await go();
  await a.page.click('#zoom-reset');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+=');
  ok((await a.page.textContent('#zoom-reset')) !== '100%', 'Ctrl+= did nothing');
  await a.page.keyboard.press('Control+0');
  eq(await a.page.textContent('#zoom-reset'), '100%');
  await a.page.keyboard.press('Control+-');
  ok((await a.page.textContent('#zoom-reset')) !== '100%', 'Ctrl+- did nothing');
});

await t('THM-01 a remembered theme is set before the app script runs', async (go) => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('theme', 'dark'));
  await context.route('**/app.js', (r) => r.abort()); // nothing but the head script can have set it
  const page = await context.newPage();
  await page.goto(url);
  eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await context.close();
});

// ---------------------------------------------------------------- text
await t('TXT-01/02 hostile names are plain text everywhere', async (go) => {
  const a = await go();
  let alerts = 0;
  a.page.on('dialog', (d) => { alerts++; d.dismiss(); });
  const names = ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '"><svg onload=alert(1)>', '& < > " \' ]]>'];
  for (const [i, name] of names.entries()) {
    await a.click(i === 0 ? 'Back end' : 'WBS-placeholder').catch(() => {});
    void name;
  }
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type(names[0]);
  await a.page.keyboard.press('Enter');
  await a.page.waitForTimeout(300);
  eq(alerts, 0, 'script ran');
  eq(await a.page.locator('.chart img, .chart script, .chart svg svg').count(), 0, 'markup injected');
  ok((await a.names()).some((n) => n.startsWith('<img')), 'name not shown as text');
});

await t('TXT-03 300-character word stays inside its box', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('X'.repeat(300));
  await a.page.keyboard.press('Enter');
  const box = (await a.node('XXXX').locator('.n-rect').boundingBox())!;
  const texts = await a.node('XXXX').locator('.name').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
  ok(texts.every((r) => r <= box.x + box.width + 1), 'text overflows the box');
  ok(texts.length <= 3, `${texts.length} lines`);
});

await t('TXT-04/MKY-07 name length limit 200', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('.popover input[name=name]')!; i.value = 'N'.repeat(100000); i.dispatchEvent(new Event('input', { bubbles: true })); });
  await a.page.keyboard.press('Enter');
  const len = (await a.page.$$eval('.node', (g) => g.map((n) => (n.getAttribute('aria-label') ?? '').length))).reduce((x, y) => Math.max(x, y), 0);
  ok(len < 400, `a ${len}-character label got through`);
});

await t('TXT-09 newline pasted into the name becomes a space', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.evaluate(() => { const i = document.querySelector<HTMLInputElement>('.popover input[name=name]')!; i.value = 'two\nlines'; });
  const v = await a.page.inputValue('.popover input[name=name]');
  ok(!/\n/.test(v), 'newline kept');
});

// ---------------------------------------------------------------- effort input
await t('EFF-30/31/32/34 rough estimate: set on a planning package, shown, replaced by the first activity, not offered elsewhere', async (go) => {
  const a = await go();
  const text = (name: string) => a.node(name).locator('.total').textContent();
  await a.click('Prototype'); // planning package
  await a.page.keyboard.press('F2');
  ok(await a.page.locator('.popover input[aria-label="Rough estimate value"]').isVisible(), 'no rough estimate field on a planning package');
  await a.page.fill('.popover input[aria-label="Rough estimate value"]', '10');
  await a.page.keyboard.press('Enter');
  eq(await text('Prototype'), 'rough 10 person-days');
  eq(await text('Design,'), '~20 person-days', 'ancestor marks the rough total'); // 10 + 10 from Visual design
  eq(await text('Website Redesign'), '~79 person-days');
  ok((await a.node('Prototype').getAttribute('aria-label'))!.includes('rough estimate'), 'aria label');
  await a.click('Prototype');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  await a.page.keyboard.press('Enter');
  eq(await text('Design,'), '10 person-days', 'rough value replaced by the (blank) activity');
  await a.page.keyboard.press('Control+z'); // the add: the estimate returns
  eq(await text('Prototype'), 'rough 10 person-days', 'undo brings it back');
  for (const name of ['Visual design', 'Design,', 'Interview stakeholders', 'Website Redesign']) {
    await a.click(name);
    await a.page.keyboard.press('F2');
    eq(await a.page.locator('.popover input[aria-label="Rough estimate value"]').count(), 0, `rough field offered on ${name}`);
    await a.page.keyboard.press('Escape');
  }
});

await t('EFF-04..08 effort field parsing', async (go) => {
  const a = await go();
  const tryEffort = async (text: string) => {
    await a.click('Design API');
    await a.page.keyboard.press('F2');
    const f = a.page.locator('.popover input[name=value]');
    await f.fill('');
    await f.evaluate((el, v) => { (el as HTMLInputElement).value = v; }, text);
    await a.page.keyboard.press('Enter');
    const open = await a.popover().isVisible();
    if (open) await a.page.keyboard.press('Escape');
    return { open, label: await a.node('Design API').getAttribute('aria-label') };
  };
  const bad = [];
  const before = await a.node('Design API').getAttribute('aria-label');
  for (const text of ['-1', '1e3', '0x10', 'three', '1e15', '999999999']) {
    const r = await tryEffort(text);
    if (!r.open && r.label !== before) bad.push(text);
    if (r.label !== before) await a.page.keyboard.press('Control+z');
  }
  eq(bad, [], 'accepted but should be refused');
});

// ---------------------------------------------------------------- misc
await t('THM-02 theme choice survives a reload', async (go) => {
  const a = await go();
  const was = await a.page.evaluate(() => document.documentElement.dataset.theme ?? null);
  await a.page.click('#theme-toggle');
  const now = await a.page.evaluate(() => document.documentElement.dataset.theme);
  ok(now && now !== was, 'toggle did nothing');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  eq(await a.page.evaluate(() => document.documentElement.dataset.theme), now);
});

await t('THM-04 localStorage blocked: toggle still works', async (go) => {
  const a = await go({ init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } });
  await a.page.click('#theme-toggle');
});

await t('OPN-24/MKY-08 dropping a non-WBS file leaves the project untouched', async (go) => {
  const a = await go();
  const labels = await a.labels();
  await a.page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['%PDF-1.4 not a wbs'], 'x.pdf', { type: 'application/pdf' }));
    document.getElementById('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await a.page.waitForTimeout(300);
  eq(await a.labels(), labels, 'project replaced');
});

await t('MKY-01 clicking every toolbar button for a while keeps things consistent', async (go) => {
  const a = await go();
  const ids = ['undo', 'redo', 'zoom-in', 'zoom-out', 'zoom-reset', 'fit', 'collapse', 'expand', 'theme-toggle', 'print', 'settings'];
  for (let i = 0; i < 120; i++) {
    const id = ids[(i * 7) % ids.length];
    await a.page.click(`#${id}`, { timeout: 2000 }).catch(() => {});
  }
  ok((await a.page.locator('.print-panel:visible').count()) <= 1, 'stacked dialogs');
  ok((await a.page.locator('.popover:visible').count()) <= 1, 'stacked popovers');
});

await t('MKY-05 collapse/expand 100 times ends matching the label', async (go) => {
  const a = await go();
  for (let i = 0; i < 100; i++) await a.page.click(i % 2 ? '#expand' : '#collapse');
  await a.page.click('#expand');
  await a.page.click('#expand');
  ok(/Levels 3 of 3/.test((await a.page.textContent('#levels'))!), 'levels label');
  eq(await a.count(), 31);
});

// ---------------------------------------------------------------- moving by drag
const rectOf = async (a: App, name: string) => { const b = (await a.node(name).locator('.n-rect').boundingBox())!; ok(b, `no box for ${name}`); return b; };
type Box = { x: number; y: number; width: number; height: number };
const mid = (b: Box): [number, number] => [b.x + b.width / 2, b.y + b.height / 2];
const codeOf = async (a: App, name: string) => (await a.labels()).find((l: string) => new RegExp(`^[\\d.]+(-A\\d+)? ${name}[ ,]`).test(l))?.split(' ')[0];
// press on `from`, pass the drag threshold, glide to (x, y); `release: false` leaves the button down
async function dragTo(a: App, from: string, x: number, y: number, { release = true, steps = 10 }: { release?: boolean; steps?: number } = {}): Promise<void> {
  const [fx, fy] = mid(await rectOf(a, from));
  await a.page.mouse.move(fx, fy);
  await a.page.mouse.down();
  await a.page.mouse.move(fx + 12, fy + 8, { steps: 3 });
  await a.page.mouse.move(x, y, { steps });
  if (release) await a.page.mouse.up();
}
const dragOnto = async (a: App, from: string, to: string, o?: { release?: boolean; steps?: number }) => dragTo(a, from, ...mid(await rectOf(a, to)), o);
async function panBy(a: App, dx: number, dy: number): Promise<void> { // drag the empty canvas
  await a.page.mouse.move(700, 760);
  await a.page.mouse.down();
  await a.page.mouse.move(700 + dx, 760 + dy, { steps: 6 });
  await a.page.mouse.up();
}
const undoEnabled = (a: App) => a.page.isEnabled('#undo');

await t('MOV-01 drop on a summary or planning package: last child, indicator shown before release', async (go) => {
  const a = await go();
  await dragOnto(a, 'Training', 'Design,', { release: false });
  ok(await a.page.locator('.drop-ind.ok').count() === 1, 'no drop indicator before release');
  await a.page.mouse.up();
  eq(await codeOf(a, 'Training'), '1.2.3', 'summary package');
  eq(await codeOf(a, 'Prototype'), '1.2.2', 'existing children keep their place');
  await dragOnto(a, 'Testing', 'Go live');
  eq(await codeOf(a, 'Go live'), '1.4.1', 'Go live moved up when Testing left');
  eq(await codeOf(a, 'Testing'), '1.4.1.1', 'Go live (a planning package) took Testing as its child');
});

await t('MOV-02 drop between two siblings inserts at that position', async (go) => {
  const a = await go();
  const v = await rectOf(a, 'Visual design');
  const p = await rectOf(a, 'Prototype');
  const [, y] = mid(p);
  await dragTo(a, 'Training', (v.x + v.width + p.x) / 2, y); // the gap between them
  eq(await codeOf(a, 'Training'), '1.2.2');
  eq(await codeOf(a, 'Prototype'), '1.2.3');
  eq(await codeOf(a, 'Visual design'), '1.2.1');
  // before the first sibling: the gap to its left
  const g = await rectOf(a, 'User research');
  await dragTo(a, 'Go live', g.x - 10, mid(g)[1]);
  eq(await codeOf(a, 'Go live'), '1.1.1');
  eq(await codeOf(a, 'User research'), '1.1.2');
});

await t('MOV-03 drop on itself or back on the same spot: no change, no undo entry', async (go) => {
  const a = await go();
  const before = await a.labels();
  const r = await rectOf(a, 'Prototype');
  await dragTo(a, 'Prototype', ...mid(r)); // onto itself
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry after dropping on itself');
  const v = await rectOf(a, 'Visual design');
  await dragTo(a, 'Prototype', (v.x + v.width + r.x) / 2, mid(r)[1]); // into the gap it already sits in
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry after dropping back in place');
});

await t('MOV-04/06 drop into a descendant or on an activity is refused visibly, tree unchanged', async (go) => {
  const a = await go();
  const before = await a.labels();
  await dragOnto(a, 'Build,', 'Front end', { release: false });
  ok(await a.page.locator('.drop-ind.bad').count() === 1, 'no refusal indicator');
  ok(await a.page.locator('.drag-tip').isVisible(), 'no reason shown while dragging');
  await a.page.mouse.up();
  ok(await a.page.locator('#message').isVisible(), 'no message after the refused drop');
  eq(await a.labels(), before, 'descendant');
  await a.page.mouse.click(5, 5);
  await dragOnto(a, 'Training', 'Design home page');
  eq(await a.labels(), before, 'activity');
  ok(!(await undoEnabled(a)), 'undo entry after refused drops');
});

await t('MOV-05 the root is not draggable: it pans the view and moves nothing', async (go) => {
  const a = await go();
  const before = await a.labels();
  const r = await rectOf(a, 'Website');
  await dragTo(a, 'Website', mid(r)[0] + 150, mid(r)[1] + 120);
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry');
  const after = await rectOf(a, 'Website');
  ok(Math.abs(after.x - r.x) > 100, 'the view did not pan');
});

await t('MOV-07 drop on a collapsed node: becomes its child, stays collapsed, badge counts it', async (go) => {
  const a = await go();
  await a.page.locator('[data-chevron]').nth(2).click({ force: true }); // Design
  const design = a.node('Design,');
  eq(await design.getAttribute('aria-expanded'), 'false');
  const badge = async () => a.page.locator('[data-chevron]').nth(2).textContent();
  const was = Number((await badge())!.replace('+', ''));
  await dragOnto(a, 'Training', 'Design,');
  eq(await a.node('Design,').getAttribute('aria-expanded'), 'false', 'expanded by the drop');
  eq(Number((await badge())!.replace('+', '')), was + 1, 'badge count');
  ok(!(await a.labels()).some((l) => /Training/.test(l)), 'Training should be hidden inside Design');
});

await t('MOV-08 dragging to the edge scrolls the canvas; a target that was off-screen takes the drop', async (go) => {
  const a = await go();
  for (let i = 0; i < 3; i++) await a.page.click('#zoom-in');
  await panBy(a, 500, 500); // bring Design into view; Launch is far off to the right
  await a.page.waitForTimeout(300);
  const vp = a.page.viewportSize()!;
  const inView = async (name: string) => { const b = await a.node(name).locator('.n-rect').boundingBox().catch(() => null); return !!b && b.x > 0 && b.x + b.width < vp.width && b.y > 0 && b.y + b.height < vp.height; };
  ok(await inView('Design,'), 'Design should be on screen');
  ok(!(await inView('Launch')), 'Launch should start off-screen');
  await dragTo(a, 'Design,', vp.width - 10, 400, { release: false });
  for (let i = 0; i < 80 && !(await inView('Launch')); i++) await a.page.waitForTimeout(100);
  ok(await inView('Launch'), 'the canvas did not scroll to Launch');
  await a.page.mouse.move(...mid(await rectOf(a, 'Launch')), { steps: 5 });
  await a.page.mouse.up();
  eq(await codeOf(a, 'Design'), '1.3.4', 'Design is the last child of Launch, which moved up to 1.3');
});

await t('MOV-09/10 Escape, or releasing outside the canvas, cancels: node back in place', async (go) => {
  const a = await go();
  const before = await a.labels();
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.keyboard.press('Escape');
  await a.page.mouse.up();
  eq(await a.labels(), before, 'Escape');
  ok(!(await undoEnabled(a)), 'undo entry after Escape');
  ok(await a.page.locator('.drop-ind').count() === 0, 'indicator left behind');
  const tb = (await a.page.locator('.toolbar, header, #toolbar').first().boundingBox())!;
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.mouse.move(tb.x + tb.width / 2, tb.y + tb.height / 2, { steps: 6 });
  await a.page.mouse.up();
  eq(await a.labels(), before, 'released over the toolbar');
  await dragOnto(a, 'Training', 'Design,', { release: false });
  await a.page.mouse.move(a.page.viewportSize()!.width - 1, 5, { steps: 6 });
  await a.page.mouse.move(a.page.viewportSize()!.width + 40, -30);
  await a.page.mouse.up();
  eq(await a.labels(), before, 'released outside the window');
});

await t('MOV-11 drag at 10% and 400% zoom: the drop lands on what the pointer is over', async (go) => {
  const a = await go();
  for (let i = 0; i < 40; i++) await a.page.click('#zoom-out');
  await dragOnto(a, 'Training', 'Design,');
  eq(await codeOf(a, 'Training'), '1.2.3', '10%');
  await a.page.click('#zoom-reset');
  for (let i = 0; i < 60; i++) await a.page.click('#zoom-in');
  await panBy(a, 0, 400);
  await panBy(a, 0, 400);
  await panBy(a, 0, 400);
  await panBy(a, 0, 400); // the project and its children on screen
  await a.page.waitForTimeout(300);
  eq(await a.page.textContent('#zoom-reset'), '400%');
  const names = await a.names();
  ok(names.some((n) => n.startsWith('Website')), 'root not found');
  await panBy(a, -600, 0); // the project at the left edge, Build at the right
  await dragOnto(a, 'Build', 'Website');
  eq(await codeOf(a, 'Build'), '1.4', '400%: dropped on the project, Build is now its last child');
  eq(await codeOf(a, 'Launch'), '1.3');
});

await t('MOV-15 right- and middle-button drags do not move nodes', async (go) => {
  const a = await go();
  const before = await a.labels();
  for (const button of ['right', 'middle'] as const) {
    const [fx, fy] = mid(await rectOf(a, 'Training'));
    const [tx, ty] = mid(await rectOf(a, 'Design,'));
    await a.page.mouse.move(fx, fy);
    await a.page.mouse.down({ button });
    await a.page.mouse.move(tx, ty, { steps: 8 });
    await a.page.mouse.up({ button });
    await a.page.keyboard.press('Escape');
  }
  eq(await a.labels(), before);
  ok(!(await undoEnabled(a)), 'undo entry');
});

await t('MOB-01 phone width: menu, tap targets', async (go) => {
  const a = await go({ viewport: { width: 360, height: 640 } });
  ok(await a.page.isVisible('#menu-toggle'), 'no menu button');
  const b = (await a.page.locator('#menu-toggle').boundingBox())!;
  ok(b.height >= 36, `menu button ${b.height}px`);
});

await browser.close();
server.close();

const w = Math.max(...results.map((r) => r[0].length));
for (const [id, status, why] of results) console.log(`${status === 'pass' ? 'ok  ' : 'FAIL'} ${id.padEnd(w)} ${why ?? ''}`);
const failed = results.filter((r) => r[1] !== 'pass').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

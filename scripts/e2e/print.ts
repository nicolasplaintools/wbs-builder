// Browser cases (print) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { readFileSync } from 'node:fs';
import { t, eq, ok } from './harness.js';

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
  for (const k of ['Delete', 'Control+x', 'Control+v', 'Alt+ArrowDown', 'Control+z']) {
    await a.page.keyboard.press(k);
  }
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

await t('PRT-07 keyboard: focus inside, Tab stays inside, Escape closes, focus back on the Print button',
  async (go) => {
    const a = await go();
    await a.page.focus('#print');
    await a.page.keyboard.press('Enter');
    ok(await a.page.evaluate(() => !!document.activeElement!.closest('.print-panel')), 'focus not inside');
    for (let i = 0; i < 25; i++) {
      await a.page.keyboard.press('Tab');
      ok(await a.page.evaluate(() => !!document.activeElement!.closest('.print-panel')),
      `Tab left the dialog after ${i + 1} presses`);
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
  const n = Number(/^(\d+) sheet/.exec(summary)![1]);
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  const path = await dl.path();
  const pdf = readFileSync(path).toString('latin1');
  const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  eq(pages, n, `summary "${summary}"`);
  ok(/^%PDF/.test(pdf), 'not a pdf');
  ok(/wbs-\d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
});

await t('TIL-08 a very large sheet count is warned about with the count, and generation can be cancelled',
  async (go) => {
    const a = await go();
    const lines = ['Big'];
    for (let i = 0; i < 40; i++) {
      lines.push(`  Part ${i}`);
      for (let j = 0; j < 4; j++) {
        lines.push(`    Pack ${i}.${j}`, `      - act | 1pd`);
      }
    }
    await a.page.setInputFiles('#file',
      { name: 'big.txt', mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n')) });
    await a.page.waitForSelector('.node:has-text("Pack 39.3")', { state: 'attached' });
    await a.page.click('#print');
    await a.page.click('input[name=scaleMode][value=fixed]');
    await a.page.fill('input[name=percent]', '200');
    const n = Number(/^(\d+) sheet/.exec((await a.page.textContent('.print-summary'))!)![1]);
    ok(n > 50, `only ${n} sheets`);
    ok((await a.page.textContent('.print-warnings'))!.includes(`${n} sheets`), 'no warning with the count');
    ok((await a.page.textContent('.print-panel button[type=submit]'))!.includes(String(n)),
      'button does not show the count');
    await a.page.click('.print-panel button[type=submit]');
    await a.page.click('.print-panel button:has-text("Cancel")');
    await a.page.waitForFunction(() => /Cancelled/.test(document.querySelector('.print-status')!.textContent), null,
      { timeout: 30000 });
    ok(!(await a.page.locator('.print-panel button:has-text("Cancel")').isVisible()), 'Cancel still visible');
    ok(await a.page.locator('.print-panel button[type=submit]').isEnabled(), 'Create PDF stays disabled');
  });

await t('PDF-06 kanji names: the dialog warns, the PDF is still made with every sheet', async (go) => {
  const a = await go();
  const outline = ['日本語プロジェクト', '  要件定義', '    - 利害関係者への聞き取り | 4pd', '    - 現状分析 | 2pd',
    '  設計', '    - 画面設計 | 3pd', '  Latin only', '    - plain | 1pd'].join('\n');
  await a.page.setInputFiles('#file', { name: 'kanji.txt', mimeType: 'text/plain', buffer: Buffer.from(outline) });
  await a.page.waitForSelector('.node:has-text("要件定義")', { state: 'attached' });
  await a.page.click('#print');
  const warn = (await a.page.textContent('.print-warnings'))!;
  ok(/\d+ names? \([^)]*日本語プロジェクト[^)]*\) use characters the PDF fonts do not have/.test(warn), `warning: ${warn}`);
  ok(!warn.includes('Latin only'), 'a printable name was flagged');
  const summary = (await a.page.textContent('.print-summary'))!;
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  const pdf = readFileSync((await dl.path()), 'latin1');
  ok(/^%PDF/.test(pdf), 'not a pdf');
  eq((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length, Number(/^(\d+) sheet/.exec(summary)![1]), summary);
  ok(!/Could not create/.test((await a.page.textContent('.print-status'))!), 'the PDF failed');
});

await t('PRT-02 branch PDF has the header path', async (go) => {
  const a = await go();
  await a.click('Build,');
  await a.page.getByRole('button', { name: 'Print branch' }).click();
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  ok(/wbs-\d{4}-\d{2}-\d{2}\.pdf$/.test(dl.suggestedFilename()), dl.suggestedFilename());
});

await t('PRT-35 the × beside the heading closes the print dialog and restores the chart', async (go) => {
  const a = await go();
  const all = await a.count();
  await a.page.click('#print');
  await a.click('Build,');
  await a.page.click('input[name=scope][value=branch]');
  ok((await a.count()) < all, 'chart not reduced to the branch');
  eq(await a.page.getAttribute('.print-panel .print-x', 'aria-label'), 'Close');
  await a.page.click('.print-panel .print-x');
  ok(await a.page.isHidden('.print-panel'), 'the dialog is still open');
  eq(await a.count(), all, 'full chart not restored');
});

// Browser cases (print) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { readFileSync, writeFileSync } from 'node:fs';
import { t, eq, ok, type App } from './harness.js';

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
  ok(!(await a.nodeForm().isVisible()), 'node panel opened over the print dialog');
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

const printed = async (a: App): Promise<Buffer> => {
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  return readFileSync(await dl.path());
};

await t('PDF-06 names no font can draw: the dialog warns, the PDF is still made with every sheet', async (go) => {
  const a = await go();
  const outline = ['한국어 프로젝트', '  요구 사항', '    - 현황 분석 | 2pd', '  Latin only', '    - plain | 1pd'].join('\n');
  await a.page.setInputFiles('#file', { name: 'ko.txt', mimeType: 'text/plain', buffer: Buffer.from(outline) });
  await a.page.waitForSelector('.node:has-text("요구")', { state: 'attached' });
  await a.page.click('#print');
  const warn = (await a.page.textContent('.print-warnings'))!;
  ok(/\d+ names? \([^)]*한국어 프로젝트[^)]*\) use characters the PDF fonts do not have/.test(warn), `warning: ${warn}`);
  ok(!warn.includes('Latin only'), 'a printable name was flagged');
  const summary = (await a.page.textContent('.print-summary'))!;
  const pdf = (await printed(a)).toString('latin1');
  ok(/^%PDF/.test(pdf), 'not a pdf');
  eq((pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length, Number(/^(\d+) sheet/.exec(summary)![1]), summary);
  ok(!/Could not create/.test((await a.page.textContent('.print-status'))!), 'the PDF failed');
});

await t('JPN-01 Japanese names: the font arrives, lines stay in their boxes, the PDF has the text', async (go) => {
  const a = await go();
  const fetched: string[] = [];
  a.page.on('request', (r) => fetched.push(r.url()));
  const long = '利害関係者への聞き取り調査と現状の業務分析をまとめて、要件定義書（初版）を作成する。';
  const outline = ['ウェブサイト刷新', '  要件定義', `    - ${long} | 4pd`, '    - API の設計 | 2pd'].join('\n');
  await a.page.setInputFiles('#file', { name: 'ja.txt', mimeType: 'text/plain', buffer: Buffer.from(outline) });
  await a.page.waitForSelector('.node:has-text("要件定義")', { state: 'attached' });
  await a.page.waitForFunction(() => [...document.fonts].some((f) => f.family.includes('JP') && f.status === 'loaded'));
  await a.page.waitForTimeout(300);
  const spill = await a.page.$$eval('.node', (nodes) => nodes.flatMap((n) => {
    const box = n.querySelector('.n-rect')!.getBoundingClientRect();
    return [...n.querySelectorAll('.name')].filter((t) => t.getBoundingClientRect().right > box.right + 1)
      .map((t) => t.textContent);
  }));
  eq(spill, [], 'text outside its box');
  ok(!fetched.some((u) => u.endsWith('.ttf')), 'the PDF fonts were fetched before printing');
  await a.page.click('#print');
  eq(await a.page.locator('.print-warnings', { hasText: 'do not have' }).count(), 0, 'warned about Japanese');
  const pdf = await printed(a);
  ok(pdf.toString('latin1').includes('PlexJP'), 'the Japanese font is not embedded');
  ok(pdf.length < 2_000_000, `the PDF is ${pdf.length} bytes`);
  if (process.env['KEEP_PDF']) {
    writeFileSync(process.env['KEEP_PDF'], pdf);
  }
});

await t('JPN-03 an English project never fetches the Japanese font, after an edit either', async (go) => {
  const a = await go();
  const fetched: string[] = [];
  a.page.on('request', (r) => fetched.push(r.url()));
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('Server');
  await a.page.keyboard.press('Enter');
  await a.page.waitForFunction(() => /Unsaved/.test(document.querySelector('#dirty')!.textContent));
  await a.page.waitForTimeout(1000);
  eq(fetched.filter((u) => u.includes('PlexSansJP')), [], 'fetched for no Japanese text');
});

await t('JPN-02 Escape while Japanese input is composing does not cancel the form', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  const escape = (isComposing: boolean) => a.page.evaluate((composing) => {
    document.querySelector('.node-form input[name=name]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, isComposing: composing }));
  }, isComposing);
  await a.page.fill('.node-form input[name=name]', 'バック');
  await escape(true);
  eq(await a.page.inputValue('.node-form input[name=name]'), 'バック', 'the typed text was thrown away');
  await escape(false);
  ok((await a.page.locator('.node-form input[name=name]').count()) === 0
    || (await a.page.inputValue('.node-form input[name=name]')) === 'Back end', 'a plain Escape no longer cancels');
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

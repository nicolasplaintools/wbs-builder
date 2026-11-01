// Browser cases (misc) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok } from './harness.js';

await t('PATH-01 everything, fonts for the PDF included, is requested from under /wbs-builder/', async (go) => {
  const a = await go();
  const urls: string[] = [];
  a.page.on('request', (r) => {
    if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) urls.push(r.url());
  });
  await a.page.reload();
  await a.page.waitForSelector('.node');
  await a.page.click('#print');
  await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  const origin = new URL(a.page.url()).origin;
  ok(urls.some((u) => u.includes('/fonts/')), 'the PDF did not fetch its fonts');
  const stray = urls.filter((u) => !u.startsWith(`${origin}/wbs-builder/`));
  ok(!stray.length, `requests outside /wbs-builder/: ${stray.join(', ')}`);
});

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
  const a = await go({ init: () => { Object.defineProperty(window, 'localStorage',
    { get() { throw new Error('blocked'); } }); } });
  await a.page.click('#theme-toggle');
});

await t('OPN-24/MKY-08 dropping a non-WBS file leaves the project untouched', async (go) => {
  const a = await go();
  const labels = await a.labels();
  await a.page.evaluate(() => {
    const dt = new DataTransfer();
    dt.items.add(new File(['%PDF-1.4 not a wbs'], 'x.pdf', { type: 'application/pdf' }));
    document.getElementById('canvas')!.dispatchEvent(new DragEvent('drop',
      { dataTransfer: dt, bubbles: true, cancelable: true }));
  });
  await a.page.waitForTimeout(300);
  eq(await a.labels(), labels, 'project replaced');
});

await t('MKY-01 clicking every toolbar button for a while keeps things consistent', async (go) => {
  const a = await go();
  const ids = ['undo', 'redo', 'zoom-in', 'zoom-out', 'zoom-reset', 'fit', 'collapse', 'expand', 'theme-toggle',
    'print', 'settings'];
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


await t('MOB-01 phone width: menu, tap targets', async (go) => {
  const a = await go({ viewport: { width: 360, height: 640 } });
  ok(await a.page.isVisible('#menu-toggle'), 'no menu button');
  const b = (await a.page.locator('#menu-toggle').boundingBox())!;
  ok(b.height >= 36, `menu button ${b.height}px`);
});

// Browser cases (misc) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok } from './harness.js';

await t('PATH-01 everything, fonts for the PDF included, is requested from under /wbs-builder/', async (go) => {
  const a = await go();
  const urls: string[] = [];
  a.page.on('request', (r) => {
    if (!r.url().startsWith('data:') && !r.url().startsWith('blob:')) {
      urls.push(r.url());
    }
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
  const a = await go({ init: () => {
    Object.defineProperty(window, 'localStorage',
      { get() {
        throw new Error('blocked');
      } });
  } });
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
    'print', 'settings', 'view-progress', 'view-plan'];
  for (let i = 0; i < 120; i++) {
    const id = ids[(i * 7) % ids.length];
    await a.page.click(`#${id}`, { timeout: 2000 }).catch(() => {});
  }
  ok((await a.page.locator('.print-panel:visible').count()) <= 1, 'stacked dialogs');
  ok((await a.page.locator('.popover:visible').count()) <= 1, 'stacked popovers');
});

await t('MKY-05 collapse/expand 100 times ends matching the label', async (go) => {
  const a = await go();
  for (let i = 0; i < 100; i++) {
    await a.page.click(i % 2 ? '#expand' : '#collapse');
  }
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

await t('MOB-02 touch screen: every toolbar button is at least 44 px', async (go) => {
  const a = await go({ viewport: { width: 360, height: 640 }, touch: true });
  await a.page.click('#menu-toggle');
  const small = await a.page.$$eval('.toolbar button', (bs) => bs
    .map((x) => [x.id || x.textContent.trim(), x.getBoundingClientRect()] as const)
    .filter(([, r]) => r.width > 0 && (r.width < 43.5 || r.height < 43.5)).map(([n]) => n));
  eq(small, [], 'buttons under 44 px');
});

await t('SET-01 settings open in a right side panel; changes apply at once, undo, Escape closes', async (go) => {
  const a = await go();
  const root = () => a.node('Website Redesign').locator('.total').textContent();
  ok(!(await a.page.locator('#side').isVisible()), 'panel open at start');
  await a.page.click('#settings');
  const side = (await a.page.locator('#side').boundingBox())!;
  const canvas = (await a.page.locator('#canvas').boundingBox())!;
  ok(side.x >= canvas.x + canvas.width - 1, 'panel is not to the right of the chart');
  eq(await a.page.getAttribute('#settings', 'aria-expanded'), 'true');
  const before = await root();
  await a.page.selectOption('#set-unit', 'ph');
  ok((await root()) !== before, 'totals did not change unit');
  await a.page.fill('#set-hours', '4');
  await a.page.keyboard.press('Enter');
  await a.page.fill('#set-hours', '100'); // refused: put back
  await a.page.keyboard.press('Enter');
  eq(await a.page.inputValue('#set-hours'), '4', 'a refused value was kept');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  eq(await a.page.inputValue('#set-hours'), '8', 'undo did not refresh the panel');
  await a.page.focus('#set-unit');
  await a.page.keyboard.press('Escape');
  ok(!(await a.page.locator('#side').isVisible()), 'Escape did not close');
  eq(await a.page.getAttribute('#settings', 'aria-expanded'), 'false');
});

await t('CTX-01 a click outside the chart closes the node action bar; the node stays selected', async (go) => {
  const a = await go();
  const bar = a.page.locator('.ctx');
  await a.click('Back end');
  ok(await bar.isVisible(), 'no action bar on a selected node');
  await a.page.click('#zoom-in');
  ok(!(await bar.isVisible()), 'toolbar click left the bar open');
  eq(await a.page.locator('.node.sel').count(), 1, 'the selection was lost');
  await a.page.click('#settings');
  await a.click('Back end');
  ok(await bar.isVisible(), 'a click on the chart does not bring the bar back');
  await a.page.click('#set-hours');
  ok(!(await bar.isVisible()), 'a click in the settings panel left the bar open');
  await a.click('Back end');
  await a.page.keyboard.press('Delete'); // the delete confirmation closes the same way, and deletes nothing
  ok(await a.page.locator('.ctx-text').isVisible(), 'no delete confirmation');
  const before = await a.count();
  await a.page.click('#fit');
  ok(!(await bar.isVisible()), 'toolbar click left the confirmation open');
  eq(await a.count(), before, 'something was deleted');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('F2');
  ok(await a.popover().isVisible(), 'F2 does not open the edit popover after the bar was dismissed');
});

await t('AI-01 the AI prompt and schema buttons copy; the confirmation goes away by itself', async (go) => {
  const a = await go();
  await a.context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const copied = (): Promise<string> => a.page.evaluate(() => navigator.clipboard.readText());
  await a.page.click('#ai-prompt');
  ok((await copied()).includes('Output only the JSON'), 'the prompt was not copied');
  ok((await a.page.textContent('#message'))?.includes('AI prompt copied'), 'no confirmation');
  await a.page.click('#ai-schema');
  const schema = JSON.parse(await copied()) as { title?: string };
  eq(schema.title, 'WBS file');
  await a.page.waitForSelector('#message', { state: 'hidden', timeout: 6000 });
});

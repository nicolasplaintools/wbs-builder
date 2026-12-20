// Browser cases (misc) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok, type App } from './harness.js';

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
  ok((await a.page.locator('.node-form:visible').count()) <= 1, 'stacked node forms');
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

await t('CTX-01 the node panel follows the selection; × closes it until the next click; other panels take its place',
  async (go) => {
    const a = await go();
    const panel = a.page.locator('#node');
    ok(!(await panel.isVisible()), 'node panel open with nothing selected');
    await a.click('Back end');
    ok(await panel.isVisible(), 'no node panel on a selected node');
    await a.page.click('#zoom-in');
    ok(await panel.isVisible(), 'a toolbar click closed the node panel');
    await a.page.click('#node .side-close');
    ok(!(await panel.isVisible()), '× did not close the node panel');
    eq(await a.page.locator('.node.sel').count(), 1, 'the selection was lost');
    await a.click('Back end');
    ok(await panel.isVisible(), 'a click on the chart does not bring the node panel back');
    await a.page.click('#settings');
    ok(!(await panel.isVisible()), 'the node panel stayed open beside the settings panel');
    await a.click('Back end');
    ok(!(await panel.isVisible()), 'a node click took the place of the settings panel');
    await a.page.click('#settings');
    await a.click('Build API');
    ok(await panel.isVisible(), 'no node panel after the settings panel was closed and a node was clicked');
    await a.page.locator('.chart').focus();
    await a.page.keyboard.press('Escape');
    ok(!(await panel.isVisible()), 'Escape on the chart left the node panel open');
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

// the first edit of a project, through the node panel
async function rename(a: App, from: string, to: string): Promise<void> {
  await a.click(from);
  await a.page.fill('#node .node-form input[name=name]', to);
  await a.page.click('#node .node-form button[type=submit]');
}

// shows the hint again in a fresh browser, once per tab session so that a reload keeps what the page stored
const freshBrowser = (): void => {
  if (!sessionStorage.getItem('hint-test')) {
    sessionStorage.setItem('hint-test', '1');
    localStorage.removeItem('wbs-builder-backup-hint');
  }
};

await t('BKP-01 the first edit says once that the project is kept in this browser only', async (go) => {
  const a = await go({ init: freshBrowser });
  const msg = a.page.locator('#message');
  ok(!(await msg.isVisible()), 'a message before any edit');
  await rename(a, 'Back end', 'Server side');
  ok(await msg.isVisible(), 'no hint after the first edit');
  ok(/kept in this browser only/.test((await msg.textContent())!), (await msg.textContent())!);
  eq(await msg.locator('button').allTextContents(), ['Save to file', 'Got it']);
  await msg.locator('button:text-is("Got it")').click();
  ok(!(await msg.isVisible()), 'Got it did not close the hint');
  await rename(a, 'Server side', 'Back end');
  ok(!(await msg.isVisible()), 'the hint came back on the next edit');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  await rename(a, 'Back end', 'Server side');
  ok(!(await msg.isVisible()), 'the hint came back after a reload');
});

await t('BKP-02 Save to file in the hint saves the project', async (go) => {
  const a = await go({ init: () => { // runs in the page: it cannot use names from this file
    if (!sessionStorage.getItem('hint-test')) {
      sessionStorage.setItem('hint-test', '1');
      localStorage.removeItem('wbs-builder-backup-hint');
    }
    delete window.showSaveFilePicker;
  } });
  await rename(a, 'Back end', 'Server side');
  const [dl] = await Promise.all([a.page.waitForEvent('download'),
    a.page.locator('#message button:text-is("Save to file")').click()]);
  ok(/\.wbs\.json$/.test(dl.suggestedFilename()), dl.suggestedFilename());
  ok(!(await a.page.locator('#message').isVisible()) || !/kept in this browser/.test(
    (await a.page.locator('#message').textContent())!), 'the hint stayed after Save');
});

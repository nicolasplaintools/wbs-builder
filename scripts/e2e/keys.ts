// Browser cases (keys) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { browser, t, eq, ok, url } from './harness.js';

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
  const state = (): Promise<string> => a.page.evaluate(() => JSON.stringify({
    otherTabBanner: !document.getElementById('tab-banner')!.hidden,
    saved: document.getElementById('saved')!.textContent,
    dirty: document.getElementById('dirty')!.textContent,
    parked: Object.keys(localStorage),
  }));
  const before = await state();
  await a.page.reload();
  await a.page.waitForSelector('.node');
  ok((await a.names()).includes('Just before reload'),
    `edit lost; before reload ${before}; after reload ${await state()}; `
    + `names ${JSON.stringify((await a.names()).slice(0, 4))}`);
});

await t('AUT-02b a slow database at start still brings the saved project back (busy machine)', async (go) => {
  // from the second page load on, the first open of IndexedDB answers only after 3.5 s, past the start-up wait
  const a = await go({ init: () => {
    (window as unknown as Record<string, unknown>)['__name'] = (f: unknown) => f; // tsx adds __name to arrow functions
    if (!localStorage.getItem('slow-idb')) {
      return;
    }
    const open = indexedDB.open.bind(indexedDB);
    let first = true;
    const later = (req: IDBOpenDBRequest, f: (e: Event) => void, e: Event): void => {
      setTimeout(() => f.call(req, e), 3500);
    };
    indexedDB.open = (name: string, version?: number) => {
      const req = open(name, version);
      if (!first) {
        return req;
      }
      first = false;
      let handler: ((e: Event) => void) | null = null;
      const set = (f: (e: Event) => void): void => {
        handler = f;
        req.addEventListener('success', (e) => later(req, f, e));
      };
      Object.defineProperty(req, 'onsuccess', { configurable: true, get: () => handler, set });
      return req;
    };
  } });
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('Saved before the slow start');
  await a.page.keyboard.press('Enter');
  await a.page.waitForTimeout(1500); // autosave writes it
  await a.page.evaluate(() => localStorage.setItem('slow-idb', '1'));
  await a.page.reload();
  await a.page.waitForSelector('.node');
  await a.page.waitForFunction(() => document.body.textContent.includes('Saved before the slow start'), null,
    { timeout: 10000 });
  ok((await a.names()).includes('Saved before the slow start'), 'the saved project did not come back');
});

await t('AUT-04 IndexedDB unavailable: app works and says so', async (go) => {
  const a = await go({ init: () => {
    Object.defineProperty(window, 'indexedDB',
      { value: undefined, configurable: true });
  } });
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('x');
  await a.page.keyboard.press('Enter');
  await a.page.waitForTimeout(1500);
  ok(/not saved in this browser/i.test((await a.page.textContent('#saved'))!),
    `status: "${(await a.page.textContent('#saved'))!}"`);
});

await t('AUT-09/10 leaving needs no confirmation, except while typed text is not applied yet', async (go) => {
  const a = await go({ init: () => {
    delete window.showSaveFilePicker;
  } });
  const prompted = () => a.page.evaluate(() => {
    const e = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(e);
    return e.defaultPrevented;
  });
  eq(await prompted(), false, 'prompt on a clean project');
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  eq(await prompted(), false, 'prompt with the panel open but nothing typed');
  await a.page.keyboard.type('x');
  eq(await prompted(), true, 'no prompt with typed text not applied');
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

await t('ADD-02 Escape on a just-added node removes it without an undo entry; Enter keeps the default name',
  async (go) => {
    const a = await go();
    const before = await a.count();
    await a.click('Back end');
    await a.page.getByRole('button', { name: '+ Activity' }).click();
    eq(await a.page.inputValue('.node-form input[name=name]'), 'New activity');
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

// A remembered theme is read from the key shared with the other tools ('kon' = dark, 'seiji' = light) or
// from the old 'theme' key, and must be applied by the head script alone (the app script is blocked).
for (const [stored, expected] of [['npt-theme=kon', 'dark'], ['npt-theme=seiji', 'light'], ['theme=dark', 'dark']]) {
  await t(`THM-01 a remembered theme (${stored}) is set before the app script runs`, async () => {
    const [key, value] = stored.split('=') as [string, string];
    const context = await browser.newContext();
    await context.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, value]);
    await context.route('**/app.js', (r) => r.abort()); // nothing but the head script can have set it
    const page = await context.newPage();
    await page.goto(url);
    eq(await page.evaluate(() => document.documentElement.dataset.theme), expected);
    await context.close();
  });
}

await t('THM-05 the shared key wins over the old one', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    localStorage.setItem('theme', 'light');
    localStorage.setItem('npt-theme', 'kon');
  });
  await context.route('**/app.js', (r) => r.abort());
  const page = await context.newPage();
  await page.goto(url);
  eq(await page.evaluate(() => document.documentElement.dataset.theme), 'dark');
  await context.close();
});

await t('THM-07 a nonsense stored value sets no theme (the system decides)', async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => localStorage.setItem('npt-theme', 'purple'));
  await context.route('**/app.js', (r) => r.abort());
  const page = await context.newPage();
  await page.goto(url);
  eq(await page.evaluate(() => document.documentElement.dataset.theme ?? null), null);
  await context.close();
});

await t('THM-06 toggling writes the shared key for the other tools', async (go) => {
  const a = await go({ init: () => localStorage.removeItem('npt-theme') });
  await a.page.click('#theme-toggle');
  const theme = await a.page.evaluate(() => document.documentElement.dataset.theme);
  eq(await a.page.evaluate(() => localStorage.getItem('npt-theme')), theme === 'dark' ? 'kon' : 'seiji');
  await a.page.click('#theme-toggle');
  const back = await a.page.evaluate(() => document.documentElement.dataset.theme);
  ok(back !== theme, 'second click did not switch back');
  eq(await a.page.evaluate(() => localStorage.getItem('npt-theme')), back === 'dark' ? 'kon' : 'seiji');
});

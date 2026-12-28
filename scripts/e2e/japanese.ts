// Browser cases (Japanese interface): a Japanese browser gets it, nothing is left in English, and the switch.
import { t, eq, ok, type App } from './harness.js';

// the words that are the same in both languages: product and format names, keys, paper sizes and units
const KEPT = new Set([
  'WBS', 'Builder', 'AI', 'JSON', 'Schema', 'API', 'PDF', 'Ctrl', 'Cmd', 'Insert', 'Shift', 'Delete', 'Enter',
  'Letter', 'Tabloid', 'pt', 'mm',
]);

// every word in Latin letters that the page shows or says, apart from the ones above
const english = async (a: App): Promise<string[]> => {
  const said = await a.page.evaluate(() => {
    const menu = document.querySelector<HTMLElement>('#lang-toggle')!.innerText;
    const out = [document.body.innerText.replace(menu, '')];
    for (const el of document.querySelectorAll<HTMLElement>('[title], [aria-label], [placeholder], svg title')) {
      if (el.closest('[hidden]') === null) {
        out.push(el.getAttribute('title') ?? '', el.getAttribute('aria-label') ?? '',
          el.getAttribute('placeholder') ?? '', el.tagName === 'title' ? el.textContent : '');
      }
    }
    return out.join(' ');
  });
  return [...new Set(said.match(/[A-Za-z]{2,}/g) ?? [])].filter((w) => !KEPT.has(w));
};

await t('JPN-04 a Japanese browser gets the interface and the sample in Japanese, every panel', async (go) => {
  const a = await go({ locale: 'ja-JP' });
  eq(await a.page.getAttribute('html', 'lang'), 'ja');
  ok((await a.names()).includes('ウェブサイト刷新'), 'the sample is not Japanese');
  const clean = async (where: string) => eq(await english(a), [], `English left in ${where}`);
  await clean('the first view');
  await a.page.click('#view-progress');
  await a.page.locator('.node', { hasText: 'APIを設計' }).first().click();
  await clean('the node panel');
  await a.page.click('#risks-toggle');
  await a.page.click('#risks .risk-tools button');
  await a.page.fill('#risks input[name=title]', '納期の遅れ');
  await a.page.click('#risks button[type=submit]');
  await clean('the risk panel');
  await a.page.click('#team-toggle');
  await a.page.click('#team .risk-tools button');
  await clean('the team panel');
  await a.page.click('#settings');
  await clean('the settings');
  await a.page.click('#print');
  await clean('the print dialog');
});

await t('JPN-05 the switch changes and remembers the language, and asks before losing undo', async (go) => {
  const a = await go();
  const current = () => a.page.inputValue('#lang-toggle');
  eq(await current(), 'en');
  await a.page.selectOption('#lang-toggle', 'ja');
  await a.page.waitForSelector('html[lang=ja]');
  eq(await current(), 'ja');
  await a.page.reload();
  await a.page.waitForSelector('html[lang=ja]');
  await a.page.selectOption('#lang-toggle', 'en');
  await a.page.waitForSelector('html[lang=en]');
  await a.page.waitForSelector('.node');
  await a.click('Back end');
  await a.page.fill('.node-form input[name=name]', 'Server side');
  await a.page.click('.node-form button[type=submit]');
  await a.page.selectOption('#lang-toggle', 'ja');
  ok((await a.page.textContent('#message'))!.includes('undo history is lost'), 'switched without asking');
  await a.page.click('#message button:text-is("Change language")');
  await a.page.waitForSelector('html[lang=ja]');
  await a.page.waitForSelector('.node:has-text("Server side")', { state: 'attached' });
});

// a store that never answers holds the project back, while the interface's own Japanese already asks for the font
await t('JPN-06 the Japanese font may arrive before the project, and the switch may be used then', async (go) => {
  const a = await go({ locale: 'ja-JP', init: () => {
    indexedDB.open = () => ({}) as IDBOpenDBRequest;
  } });
  await a.page.reload();
  await a.page.waitForSelector('#lang-toggle option', { state: 'attached' });
  await a.page.selectOption('#lang-toggle', 'en');
  await a.page.waitForSelector('html[lang=en]');
});

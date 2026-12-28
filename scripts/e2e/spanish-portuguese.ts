// Browser cases (Spanish and Portuguese): each browser gets its language, no panel says anything in English, figures
// take a decimal comma, and the top bar stays on one row.
import { t, eq, ok, type App } from './harness.js';

// words that English has and neither of the two languages does
const ENGLISH = /\b(the|and|with|add|close|delete|edit|node|risks?|sheets?|effort|team|open|save|new|of|to)\b/i;

const saidInEnglish = async (a: App): Promise<string[]> => {
  const said = await a.page.evaluate(() => {
    const out = document.body.innerText.split('\n');
    for (const el of document.querySelectorAll<HTMLElement>('[title], [aria-label], [placeholder], svg title')) {
      if (el.closest('[hidden]') === null) {
        out.push(el.getAttribute('title') ?? '', el.getAttribute('aria-label') ?? '',
          el.getAttribute('placeholder') ?? '', el.tagName === 'title' ? el.textContent : '');
      }
    }
    return out;
  });
  // Brazilian keyboards name the Delete key as English ones do
  return said.filter((line) => ENGLISH.test(line.replace('(Delete)', '')));
};

const LOCALES = [
  { id: 'ES-01', locale: 'es-MX', lang: 'es', root: 'Renovación del sitio web', activity: 'Diseñar la API' },
  { id: 'PT-01', locale: 'pt-PT', lang: 'pt-BR', root: 'Reformulação do site', activity: 'Projetar a API' },
];

for (const l of LOCALES) {
  await t(`${l.id} a ${l.locale} browser gets its language and the sample, every panel`, async (go) => {
    const a = await go({ locale: l.locale });
    eq(await a.page.getAttribute('html', 'lang'), l.lang);
    ok((await a.names()).includes(l.root), 'the sample is not translated');
    const clean = async (where: string) => eq(await saidInEnglish(a), [], `English left in ${where}`);
    await clean('the first view');
    await a.page.click('#view-progress');
    await a.page.locator('.node', { hasText: l.activity }).first().click();
    await clean('the node panel');
    await a.page.fill('#node input[name=actual]', '1,5');
    await a.page.click('#node .node-form button[type=submit]');
    ok((await a.page.textContent('#progress-summary'))!.length > 0, 'no summary');
    ok((await a.labels()).some((label) => label.includes('1,5')), 'no decimal comma on the chart');
    await a.page.click('#risks-toggle');
    await a.page.click('#risks .risk-tools button');
    await a.page.fill('#risks input[name=title]', 'Atraso');
    await a.page.click('#risks button[type=submit]');
    await clean('the risk panel');
    await a.page.click('#team-toggle');
    await a.page.click('#team .risk-tools button');
    await clean('the team panel');
    await a.page.click('#settings');
    await clean('the settings');
    await a.page.click('#print');
    await clean('the print dialog');
    for (const width of [1400, 1366]) {
      await a.page.setViewportSize({ width, height: 800 });
      ok((await a.page.locator('.toolbar').boundingBox())!.height < 60, `the top bar wraps at ${width} px`);
    }
  });
}

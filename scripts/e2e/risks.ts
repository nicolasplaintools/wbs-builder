// Browser cases (risks): the register panel and the badge on the chart.
import { t, eq, ok, type App } from './harness.js';

async function addRisk(a: App, node: string, title: string, probability: string, impact: string): Promise<void> {
  await a.click(node);
  await a.page.click('#risks .risk-tools button');
  await a.page.fill('#risks input[name=title]', title);
  await a.page.selectOption('#risks select[name=probability]', probability);
  await a.page.selectOption('#risks select[name=impact]', impact);
  await a.page.click('#risks button[type=submit]');
}

const marks = (a: App): Promise<string[]> =>
  a.page.$$eval('.node .risk-mark text', (g) => g.map((n) => n.textContent));

await t('RSK-01 a risk is added to the selected node; its score shows on the node and its ancestors; undo removes it',
  async (go) => {
    const a = await go();
    await a.page.click('#risks-toggle');
    eq(await a.page.getAttribute('#risks-toggle', 'aria-expanded'), 'true');
    ok((await a.page.textContent('#risks .risk-list'))?.includes('No risks yet'), 'the empty list is not announced');
    await addRisk(a, 'Interview stakeholders', 'Nobody available', '4', '3');
    ok((await a.page.textContent('#risks .risk-list'))?.includes('Nobody available'), 'the risk is not listed');
    const shown = await marks(a);
    ok(shown.length >= 3 && shown.every((s) => s === '12'), `badges: ${shown.join(',')}`);
    ok((await a.node('Interview stakeholders').getAttribute('aria-label'))?.includes('risk exposure 12 (medium)'),
      'a screen reader is not told');
    await a.page.keyboard.press('Control+z');
    eq((await marks(a)).length, 0);
    await a.page.keyboard.press('Control+Shift+z');
    ok((await marks(a)).length >= 3, 'redo did not bring the badges back');
  });

await t('RSK-02 a risk is edited and deleted from the list; a form without a title is refused', async (go) => {
  const a = await go();
  await a.page.click('#risks-toggle');
  await addRisk(a, 'Design API', 'API changes', '2', '2');
  await a.page.click('#risks .risk-row');
  await a.page.fill('#risks input[name=title]', '');
  await a.page.click('#risks button[type=submit]');
  ok((await a.page.textContent('#risks .form-error'))?.includes('needs a title'), 'no message for an empty title');
  await a.page.fill('#risks input[name=title]', 'API breaks');
  await a.page.selectOption('#risks select[name=impact]', '5');
  await a.page.click('#risks button[type=submit]');
  ok((await a.page.textContent('#risks .risk-list'))?.includes('API breaks'), 'the edit is not listed');
  ok((await marks(a)).every((s) => s === '10'), 'the badge does not show the new score 2 x 5');
  await a.page.click('#risks .risk-row');
  await a.page.click('#risks .risk-form button.danger');
  eq((await marks(a)).length, 0);
  ok((await a.page.textContent('#risks .risk-list'))?.includes('No risks yet'), 'the list is not empty');
});

await t('RSK-03 deleting a node takes its risks along and undo brings them back; a closed risk shows no badge',
  async (go) => {
    const a = await go();
    await a.page.click('#risks-toggle');
    await addRisk(a, 'Design API', 'API changes', '5', '5');
    await a.click('Design API');
    await a.page.keyboard.press('Delete');
    await a.page.click('.ctx button.danger');
    eq((await a.page.$$('#risks .risk-row')).length, 0);
    await a.page.keyboard.press('Control+z');
    eq((await a.page.$$('#risks .risk-row')).length, 1);
    await a.page.click('#risks .risk-row');
    await a.page.selectOption('#risks select[name=status]', 'closed');
    await a.page.click('#risks button[type=submit]');
    eq((await marks(a)).length, 0);
  });

await t('RSK-04 the risk and settings panels step aside for each other; Escape closes the panel', async (go) => {
  const a = await go();
  await a.page.click('#settings');
  await a.page.click('#risks-toggle');
  ok(await a.page.isHidden('#side'), 'settings stayed open');
  await a.page.click('#settings');
  ok(await a.page.isHidden('#risks'), 'risks stayed open');
  await a.page.click('#risks-toggle');
  await a.page.keyboard.press('Escape');
  ok(await a.page.isHidden('#risks'), 'Escape did not close the panel');
});

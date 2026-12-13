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
  await a.page.click('#risks .icon-btn:not(.danger)');
  await a.page.fill('#risks input[name=title]', '');
  await a.page.click('#risks button[type=submit]');
  ok((await a.page.textContent('#risks .form-error'))?.includes('needs a title'), 'no message for an empty title');
  await a.page.fill('#risks input[name=title]', 'API breaks');
  await a.page.selectOption('#risks select[name=impact]', '5');
  await a.page.click('#risks button[type=submit]');
  ok((await a.page.textContent('#risks .risk-list'))?.includes('API breaks'), 'the edit is not listed');
  ok((await marks(a)).every((s) => s === '10'), 'the badge does not show the new score 2 x 5');
  ok(await a.page.isHidden('#risks .risk-form button.danger'), 'the form still offers Delete');
  await a.page.click('#risks .icon-btn.danger');
  await a.page.click('.confirm-popup button.danger');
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
    await a.page.click('dialog[open].confirm-popup button.danger');
    eq((await a.page.$$('#risks .risk-row')).length, 0);
    await a.page.keyboard.press('Control+z');
    eq((await a.page.$$('#risks .risk-row')).length, 1);
    await a.page.click('#risks .icon-btn:not(.danger)');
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

await t('RSK-05 a click on the badge opens the panel; the trash asks first, and Cancel keeps the risk', async (go) => {
  const a = await go();
  await a.page.click('#risks-toggle');
  await addRisk(a, 'Design API', 'API changes', '3', '3');
  await a.page.click('#risks-toggle'); // close the panel
  ok(await a.page.isHidden('#risks'), 'the panel did not close');
  await a.page.click('.node[aria-label*=" Design API"] .risk-mark');
  ok(await a.page.isVisible('#risks'), 'the badge did not open the panel');
  eq(await a.page.getAttribute('#risks-toggle', 'aria-expanded'), 'true');
  await a.page.click('#risks .icon-btn.danger');
  ok(await a.page.isVisible('.confirm-popup'), 'no confirmation popup');
  ok((await a.page.textContent('.confirm-popup'))?.includes('API changes'), 'the popup does not name the risk');
  await a.page.click('.confirm-popup button:not(.danger)'); // Cancel
  eq((await a.page.$$('#risks .risk-row')).length, 1);
  await a.page.click('#risks .icon-btn.danger');
  await a.page.keyboard.press('Escape'); // closes only the popup
  ok(await a.page.isVisible('#risks'), 'Escape closed the panel behind the popup');
  eq((await a.page.$$('#risks .risk-row')).length, 1);
  await a.page.click('#risks .icon-btn.danger');
  await a.page.click('.confirm-popup button.danger');
  eq((await a.page.$$('#risks .risk-row')).length, 0);
  eq((await marks(a)).length, 0);
});

await t('RSK-06 adding a risk: clicking another node moves it there, and the typed text stays', async (go) => {
  const a = await go();
  await a.page.click('#risks-toggle');
  await a.click('Interview stakeholders');
  await a.page.click('#risks .risk-tools button');
  const heading = (): Promise<string | null> => a.page.textContent('#risks .risk-form strong');
  ok((await heading())?.includes('Interview stakeholders'), `heading: ${await heading()}`);
  ok(await a.page.isVisible('#risks .risk-hint'), 'no hint that a click on a node changes the target');
  await a.page.fill('#risks input[name=title]', 'Typed before the click');
  await a.click('Build component library');
  ok((await heading())?.includes('Build component library'), `the heading did not follow: ${await heading()}`);
  eq(await a.page.inputValue('#risks input[name=title]'), 'Typed before the click');
  await a.page.click('#canvas', { position: { x: 5, y: 500 } }); // empty canvas: the target stays
  ok((await heading())?.includes('Build component library'), 'a click on the empty canvas changed the target');
  await a.page.click('#risks button[type=submit]');
  const row = await a.page.textContent('#risks .risk-row');
  ok(row?.includes('Build component library') && !row.includes('Interview stakeholders'), `wrong node: ${row}`);
  // editing a risk does not retarget it
  await a.page.click('#risks .icon-btn:not(.danger)');
  ok(await a.page.isHidden('#risks .risk-hint'), 'the hint shows while editing');
  await a.click('Interview stakeholders');
  ok((await a.page.textContent('#risks .risk-form strong'))?.includes('Edit risk'), 'editing was retargeted');
});

await t('RSK-07 print: risks are offered only when there are some; the PDF gets a risk page or not', async (go) => {
  const a = await go();
  await a.page.click('#print');
  ok(await a.page.isDisabled('.print-panel input[name=risks]'), 'the risks option is offered without risks');
  ok((await a.page.textContent('.print-panel .row[aria-label=Risks]'))?.includes('none here'), 'no note');
  await a.page.click('.print-panel button:text("Close")');
  await a.page.click('#risks-toggle');
  await addRisk(a, 'Design API', 'API changes', '4', '5');
  await a.page.click('#print');
  ok(await a.page.isEnabled('.print-panel input[name=risks]'), 'the risks option is not offered');
  ok((await a.page.textContent('.print-panel .row[aria-label=Risks]'))?.includes('Include risks (1)'), 'no count');
  const create = async (): Promise<string | null> => {
    await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
      a.page.click('.print-panel button[type=submit]')]);
    await a.page.waitForFunction(() => /^Created/.test(document.querySelector('.print-status')?.textContent ?? ''));
    return a.page.textContent('.print-status');
  };
  ok((await create())?.includes('and 1 risk page'), 'no risk page in the PDF');
  await a.page.uncheck('.print-panel input[name=risks]');
  const without = await create();
  ok(without && !without.includes('risk page'), `a risk page was added anyway: ${without}`);
});

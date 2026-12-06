// Browser cases (team): the team panel, the responsible shown on a node, undo and the print.
import { t, eq, ok, type App } from './harness.js';

const resp = (a: App): Promise<string[]> =>
  a.page.$$eval('.node .resp', (g) => g.map((n) => String(n.childNodes[0].textContent)));

async function addAndAssign(a: App, node: string, name: string, role = ''): Promise<void> {
  await a.click(node);
  await a.page.click('#team-toggle');
  await a.page.fill('#team input[name=name]', name);
  await a.page.fill('#team input[name=role]', role);
  await a.page.click('#team button[type=submit]');
}

await t('TEA-01 a member is created and assigned in one step; the name shows on the node; undo takes both back',
  async (go) => {
    const a = await go();
    await addAndAssign(a, 'Design API', 'Dana Rossi', 'Designer');
    eq((await resp(a)).join(), 'Dana Rossi');
    ok((await a.node('Design API').getAttribute('aria-label'))?.includes('responsible Dana Rossi'), 'not announced');
    ok((await a.page.textContent('#team .team-list'))?.includes('1 node'), 'the list shows no usage');
    await a.page.keyboard.press('Control+z');
    eq((await resp(a)).length, 0);
    ok((await a.page.textContent('#team .team-list'))?.includes('No team members'), 'the member stayed');
  });

await t('TEA-02 an existing member is picked for another node; Nobody clears it; an empty name is refused',
  async (go) => {
    const a = await go();
    await addAndAssign(a, 'Design API', 'Dana Rossi');
    await a.click('Interview stakeholders');
    await a.page.selectOption('#team select[aria-label^=Responsible]', { label: 'Dana Rossi' });
    eq((await resp(a)).length, 2);
    await a.page.selectOption('#team select[aria-label^=Responsible]', '');
    eq((await resp(a)).length, 1);
    await a.page.click('#team button[type=submit]');
    ok((await a.page.textContent('#team .form-error'))?.includes('needs a name'), 'no message for an empty name');
  });

await t('TEA-03 removing a member asks first, says what is cleared, and undo brings the assignments back',
  async (go) => {
    const a = await go();
    await addAndAssign(a, 'Design API', 'Dana Rossi');
    await a.page.click('#team .icon-btn.danger');
    const said = await a.page.textContent('#team .confirm-popup');
    ok(said?.includes('1 node lose'), 'the popup does not say what is cleared');
    await a.page.click('#team .confirm-popup button:not(.danger)');
    eq((await resp(a)).length, 1);
    await a.page.click('#team .icon-btn.danger');
    await a.page.click('#team .confirm-popup button.danger');
    eq((await resp(a)).length, 0);
    await a.page.keyboard.press('Control+z');
    eq((await resp(a)).length, 1);
  });

await t('TEA-04 a member is renamed, the node follows; the panels step aside for each other', async (go) => {
  const a = await go();
  await addAndAssign(a, 'Design API', 'Dana Rossi');
  await a.page.click('#team .icon-btn:not(.danger)');
  await a.page.fill('#team input[name=name]', 'Dana Bianchi');
  await a.page.click('#team button[type=submit]');
  eq((await resp(a)).join(), 'Dana Bianchi');
  await a.page.click('#risks-toggle');
  ok(await a.page.isHidden('#team'), 'team stayed open');
  await a.page.click('#team-toggle');
  ok(await a.page.isHidden('#risks'), 'risks stayed open');
  await a.page.keyboard.press('Escape');
  ok(await a.page.isHidden('#team'), 'Escape did not close the panel');
});

await t('TEA-05 a risk owner is chosen from the team and the PDF is made with responsibles', async (go) => {
  const a = await go();
  await addAndAssign(a, 'Design API', 'Dana Rossi');
  await a.page.click('#risks-toggle');
  await a.page.click('#risks .risk-tools button');
  await a.page.fill('#risks input[name=title]', 'API changes');
  await a.page.selectOption('#risks select[name=owner]', { label: 'Dana Rossi' });
  await a.page.click('#risks button[type=submit]');
  await a.page.click('#print');
  await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  await a.page.waitForFunction(() => /^Created/.test(document.querySelector('.print-status')?.textContent ?? ''));
});

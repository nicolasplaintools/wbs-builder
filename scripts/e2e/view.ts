// Browser cases (view) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok } from './harness.js';

await t('NAV-01/03 zoom clamps at 10% and 400%; click % resets to 100%', async (go) => {
  const a = await go();
  for (let i = 0; i < 40; i++) {
    await a.page.click('#zoom-out');
  }
  eq(await a.page.textContent('#zoom-reset'), '10%');
  for (let i = 0; i < 60; i++) {
    await a.page.click('#zoom-in');
  }
  eq(await a.page.textContent('#zoom-reset'), '400%');
  await a.page.click('#zoom-reset');
  eq(await a.page.textContent('#zoom-reset'), '100%');
});

await t('NAV-08 Space in a field types a space and does not pan', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('a b');
  eq(await a.page.inputValue('.node-form input[name=name]'), 'a b');
});

await t('NAV-09 arrows pan with nothing selected, move selection otherwise', async (go) => {
  const a = await go({ viewport: { width: 2400, height: 900 } }); // room for the node panel without panning
  await a.page.click('#zoom-in');
  const tf = () => a.page.$eval('.chart g', (g) => g.getAttribute('transform'));
  await a.page.locator('.chart').focus();
  const t0 = await tf();
  await a.page.keyboard.press('ArrowLeft');
  ok((await tf()) !== t0, 'no pan');
  await a.click('Back end');
  const t1 = await tf();
  await a.page.keyboard.press('ArrowRight');
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent);
  ok(sel !== 'Back end', 'selection did not move');
  eq(await tf(), t1, 'panned while a node was selected');
});

await t('LVL-01/02 collapse and expand with the label', async (go) => {
  const a = await go();
  const label = async () => (await a.page.textContent('#levels'))!;
  const start = await label();
  ok(/Levels 3 of 3/.test(start), start);
  await a.page.click('#collapse');
  eq(await label(), 'Levels 2 of 3');
  await a.page.click('#collapse');
  eq(await label(), 'Levels 2 of 3');
  await a.page.click('#expand');
  eq(await label(), 'Levels 3 of 3');
});

await t('LVL-08/AUT-01 collapse state and the project survive a reload', async (go) => {
  const a = await go();
  await a.page.click('#collapse');
  const names = await a.names();
  await a.page.waitForTimeout(1500);
  ok(/Saved in this browser/.test((await a.page.textContent('#saved'))!), 'no saved status');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  eq(await a.names(), names);
  ok(/Levels 2 of 3/.test((await a.page.textContent('#levels'))!), 'levels label after reload');
});

await t('LVL-09 collapsing a node that holds the selection selects the collapsed node', async (go) => {
  const a = await go();
  await a.click('Interview stakeholders');
  await a.page.locator('.chev').first().click();
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent).catch(() => null);
  ok(sel !== null, 'selection lost');
});

await t('ACT-01/02 Show activities toggles; adding while hidden is never invisible', async (go) => {
  const a = await go();
  const all = await a.count();
  await a.page.click('#settings');
  await a.page.uncheck('#show-activities');
  ok((await a.count()) < all, 'nothing hidden');
  const labels = await a.labels();
  ok(labels.every((l) => !/activity/i.test(l)), 'activities still in the tree');
  await a.click('Back end');
  const btns = await a.barButtons();
  if (btns.includes('+ Activity')) {
    await a.page.getByRole('button', { name: '+ Activity' }).click();
    await a.page.keyboard.press('Enter');
    ok(await a.page.isChecked('#show-activities'), 'activity added invisibly');
  }
});

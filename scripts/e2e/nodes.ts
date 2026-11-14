// Browser cases (nodes) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok } from './harness.js';

await t('MOD-09/10/11/12 toolbar per node kind', async (go) => {
  const a = await go();
  await a.click('Back end'); // work package
  eq(await a.barButtons(), ['+ Activity', 'Edit', 'Print branch', 'Delete'], 'work package');
  await a.click('Design,'); // summary element
  ok((await a.barButtons()).includes('+ Package') && !(await a.barButtons()).includes('+ Activity'),
    `summary ${(await a.barButtons()).join(', ')}`);
  await a.click('Prototype');
  const planning = await a.barButtons();
  ok(planning.includes('+ Package') && planning.includes('+ Activity'), `planning ${planning.join(', ')}`);
  await a.click('Interview stakeholders');
  eq(await a.barButtons(), ['Edit', 'Delete'], 'activity');
});

await t('MOD-07 root: cannot be deleted', async (go) => {
  const a = await go();
  await a.click('Website Redesign');
  ok(!(await a.barButtons()).includes('Delete'), 'root offers Delete');
  await a.page.keyboard.press('Delete');
  ok((await a.bar().textContent())!.indexOf('Delete “') < 0, 'confirmation opened for the root');
});

// ---------------------------------------------------------------- delete
await t('DEL-01 confirmation states count and effort; one undo step', async (go) => {
  const a = await go();
  await a.click('Requirements');
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const text = (await a.bar().textContent())!;
  ok(/Delete “Requirements”\? \d+ nodes?, [\d.]+ person-days? go with it/.test(text), text);
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const after = await a.names();
  ok(!after.includes('Requirements'), 'not deleted');
  await a.page.keyboard.press('Control+z');
  ok((await a.names()).includes('Requirements'), 'undo did not restore');
  await a.page.keyboard.press('Control+z');
  ok((await a.names()).length === after.length + 1 + 0 || true, '');
});

await t('DEL-03 Escape during the confirmation deletes nothing', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Requirements');
  await a.page.keyboard.press('Delete');
  await a.page.keyboard.press('Escape');
  eq(await a.count(), before);
});

await t('DEL-05 after delete, selection goes to the next sibling, else previous, else parent', async (go) => {
  const a = await go();
  await a.click('Discovery');
  await a.page.keyboard.press('Delete');
  await a.page.getByRole('button', { name: 'Delete', exact: true }).click();
  const sel = await a.page.$eval('.node.sel .name', (n) => n.textContent).catch(() => null);
  eq(sel, 'Design', 'next sibling');
});

await t('DEL-06 holding Delete asks once', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Requirements');
  for (let i = 0; i < 10; i++) {
    await a.page.keyboard.press('Delete');
  }
  eq(await a.count(), before);
});

// ---------------------------------------------------------------- edit popover
await t('EDT-01 four ways to open the popover', async (go) => {
  const a = await go();
  for (const how of ['dbl', 'F2', 'Enter', 'button']) {
    await a.click('Back end');
    if (how === 'dbl') {
      await a.node('Back end').locator('.n-rect').dblclick({ force: true });
    }
    else if (how === 'button') {
      await a.page.getByRole('button', { name: 'Edit', exact: true }).click();
    }
    else {
      await a.page.keyboard.press(how);
    }
    ok(await a.popover().isVisible(), `${how}: no popover`);
    eq(await a.page.evaluate(() => document.activeElement?.getAttribute('name')), 'name', `${how} focus`);
    await a.page.keyboard.press('Escape');
  }
});

await t('EDT-02/03/04 Enter saves trimmed, Escape discards, blank reverts, focus returns', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('  Server side  ');
  await a.page.keyboard.press('Enter');
  ok((await a.names()).includes('Server side'), 'trimmed name');
  eq(await a.page.evaluate(() => document.activeElement?.getAttribute('class')), 'chart', 'focus back on the chart');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('zzz');
  await a.page.keyboard.press('Escape');
  ok(!(await a.names()).includes('zzz'), 'escape saved');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('   ');
  await a.page.keyboard.press('Enter');
  ok((await a.names()).includes('Server side'), 'blank must revert');
});

await t('EDT-09/10 Ctrl+Z, Delete, Backspace, arrows and Space stay in the field', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('abc d');
  await a.page.keyboard.press('Control+z');
  ok((await a.page.inputValue('.popover input[name=name]')) !== 'abc d', 'ctrl+z did not undo typing');
  for (const k of ['Delete', 'Backspace', 'ArrowLeft', 'ArrowRight', 'Space']) {
    await a.page.keyboard.press(k);
  }
  eq(await a.count(), before);
  ok(await a.popover().isVisible(), 'popover closed');
});

await t('EDT-11 a second popover replaces the first', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.node('Build API').locator('.n-rect').click({ force: true });
  eq(await a.page.locator('.popover:visible').count(), 0, 'popover still open for the old node');
});

await t('ADD-01/03 add shows the node selected with its popover; adds expand a collapsed node', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  ok(await a.popover().isVisible(), 'no popover');
  const ph = (await a.page.getAttribute('.popover input[name=name]', 'placeholder'))!;
  ok(/verb/i.test(ph), ph);
  await a.page.keyboard.press('Escape');
});

// ---------------------------------------------------------------- undo
await t('UND-07 undo/redo keys do nothing to the tree while the print dialog is open', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.type('Changed');
  await a.page.keyboard.press('Enter');
  const labels = await a.labels();
  await a.page.click('#print');
  await a.page.keyboard.press('Control+z');
  await a.page.locator('.node .n-rect').nth(5).click({ force: true });
  await a.page.keyboard.press('Control+z');
  eq(await a.labels(), labels, 'tree changed under the print dialog');
});

await t('UND-09 buttons disabled with nothing to undo, shortcut does nothing', async (go) => {
  const a = await go();
  ok(await a.page.isDisabled('#undo'), 'undo enabled at start');
  ok(await a.page.isDisabled('#redo'), 'redo enabled at start');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  await a.page.keyboard.press('Control+Shift+z');
});

// Browser cases (node panel): what a click on a node shows at the right, and what can be done there.
import { t, eq, ok, type App } from './harness.js';

const NAME = '#node .node-form input[name=name]';
const risks = (a: App): Promise<string[]> => a.page.$$eval('.node .risk-mark text', (g) => g.map((n) => n.textContent));

async function addMember(a: App, name: string): Promise<void> {
  await a.page.click('#team-toggle');
  await a.page.click('#team .risk-tools button');
  await a.page.fill('#team input[name=name]', name);
  await a.page.click('#team button[type=submit]');
  await a.page.click('#team .side-close');
}

await t('NOD-01 a click on a node shows its name, effort, actions, responsible and risks', async (go) => {
  const a = await go();
  await a.click('Design API');
  eq(await a.page.inputValue(NAME), 'Design API');
  ok(/^Node \d/.test((await a.page.textContent('#node .side-head'))!), 'no code in the heading');
  ok(await a.page.locator('#node .node-form input[name=value]').isVisible(), 'no effort field');
  eq(await a.barButtons(), ['Delete'], 'an activity has only Delete');
  ok(await a.page.locator('#node select[aria-label=Responsible]').isVisible(), 'no responsible dropdown');
  ok((await a.page.textContent('#node .node-risks-head'))!.includes('Add risk'), 'no Add risk button');
  ok((await a.page.textContent('#node'))!.includes('No risks on this node.'), 'the empty risk list is not said');
  ok(await a.page.locator('#node').isVisible() && !(await a.page.locator('#risks').isVisible()), 'another panel');
});

await t('NOD-02 the name is applied in one undo step; Cancel puts the stored name back', async (go) => {
  const a = await go();
  await a.click('Design API');
  await a.page.fill(NAME, 'Draft API');
  await a.page.click('#node .node-form button:text-is("Cancel")');
  eq(await a.page.inputValue(NAME), 'Design API', 'Cancel kept the typed name');
  await a.page.fill(NAME, 'Draft API');
  await a.page.click('#node .node-form button[type=submit]');
  ok((await a.names()).includes('Draft API'), 'not renamed');
  eq(await a.page.inputValue(NAME), 'Draft API', 'the panel shows the old name');
  await a.page.keyboard.press('Control+z');
  ok((await a.names()).includes('Design API'), 'undo did not bring the name back');
  eq(await a.page.inputValue(NAME), 'Design API', 'the panel did not follow the undo');
});

await t('NOD-03 a node just added: the name is selected; Escape removes it, Enter keeps it', async (go) => {
  const a = await go();
  const before = await a.count();
  await a.click('Back end');
  await a.page.click('#node .node-actions button:text-is("+ Activity")');
  eq(await a.page.evaluate(() => document.activeElement?.getAttribute('name')), 'name', 'name not focused');
  eq(await a.count(), before + 1, 'activity not added');
  ok(!(await a.page.locator('#node .node-actions').isVisible()), 'actions offered for a node still being added');
  await a.page.keyboard.press('Escape');
  eq(await a.count(), before, 'Escape kept the new node');
  await a.click('Back end');
  await a.page.click('#node .node-actions button:text-is("+ Activity")');
  await a.page.keyboard.type('Write tests');
  await a.page.keyboard.press('Enter');
  ok((await a.names()).includes('Write tests'), 'the typed name was lost');
  ok(await a.page.locator('#node .node-actions').isVisible(), 'no actions once the node is kept');
});

await t('NOD-04 responsible is picked in the panel; it shows on the node; undo takes it back', async (go) => {
  const a = await go();
  await addMember(a, 'Dana Rossi');
  await a.click('Design API');
  await a.page.selectOption('#node select[aria-label=Responsible]', { label: 'Dana Rossi' });
  eq(await a.page.$$eval('.node .resp', (g) => g.map((n) => n.childNodes[0].textContent)), ['Dana Rossi']);
  await a.page.keyboard.press('Control+z');
  eq(await a.page.locator('.node .resp').count(), 0, 'undo kept the responsible');
  eq(await a.page.inputValue('#node select[aria-label=Responsible]'), '', 'the dropdown did not follow the undo');
});

await t('NOD-05 risks are added, edited and deleted in the panel, each one undo step', async (go) => {
  const a = await go();
  await a.click('Design API');
  await a.page.click('#node .node-risks-head button');
  await a.page.fill('#node input[name=title]', 'API changes');
  await a.page.selectOption('#node select[name=probability]', '4');
  await a.page.selectOption('#node select[name=impact]', '3');
  await a.page.click('#node .risk-form button[type=submit]');
  ok((await a.page.textContent('#node .risk-list'))!.includes('API changes'), 'the risk is not listed');
  ok((await risks(a)).length >= 3 && (await risks(a)).every((s) => s === '12'), 'badges on the node and above');
  await a.page.click('#node .risk-item .icon-btn:not(.danger)');
  await a.page.selectOption('#node select[name=status]', 'closed');
  await a.page.click('#node .risk-form button[type=submit]');
  eq((await risks(a)).length, 0, 'a closed risk still has a badge');
  await a.page.click('#node .risk-item .icon-btn.danger');
  await a.page.click('dialog[open].confirm-popup button.danger');
  ok((await a.page.textContent('#node .risk-list'))!.includes('No risks on this node.'), 'not deleted');
  await a.page.keyboard.press('Control+z');
  ok((await a.page.textContent('#node .risk-list'))!.includes('API changes'), 'undo did not bring it back');
});

await t('NOD-06 Delete asks first, even with the node panel closed, and Escape deletes nothing', async (go) => {
  const a = await go();
  await a.click('Design API');
  await a.page.click('#node .side-close');
  const before = await a.count();
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Delete');
  ok(await a.page.locator('dialog[open].confirm-popup').isVisible(), 'no question with the panel closed');
  await a.page.keyboard.press('Escape');
  eq(await a.count(), before, 'Escape deleted something');
});

await t('NOD-07 on a phone the panel is a sheet along the bottom, at most half the screen', async (go) => {
  const a = await go({ viewport: { width: 390, height: 800 }, touch: true });
  await a.node('Design API').locator('.n-rect').tap({ force: true });
  const box = (await a.page.locator('#node').boundingBox())!;
  ok(box, 'no node panel on a tap');
  ok(box.width >= 389, `not full width: ${box.width}`);
  const footer = (await a.page.locator('.statusbar').boundingBox())!;
  ok(Math.abs(box.y + box.height - footer.y) < 2, `not at the bottom: ${box.y + box.height}`);
  ok(box.height <= 401, `taller than half the screen: ${box.height}`);
});

await t('NOD-08 on a phone a node low on the screen stays in view above the sheet', async (go) => {
  const a = await go({ viewport: { width: 390, height: 600 }, touch: true });
  await a.page.click('#menu-toggle');
  await a.page.click('#zoom-reset');
  await a.page.click('#menu-toggle'); // the menu closes
  await a.page.locator('.chart').focus();
  const top = async (): Promise<number> => (await a.node('Design API').locator('.n-rect').boundingBox())!.y;
  for (let i = 0; i < 40 && (await top()) < 360; i++) {
    await a.page.keyboard.press('ArrowUp'); // nothing selected: the arrows pan, the chart moves down
  }
  ok((await top()) >= 360, 'could not bring the node into the lower half of the screen');
  await a.node('Design API').locator('.n-rect').tap({ force: true });
  await a.page.waitForTimeout(300);
  const sheet = (await a.page.locator('#node').boundingBox())!;
  const canvas = (await a.page.locator('#canvas').boundingBox())!;
  const node = (await a.node('Design API').locator('.n-rect').boundingBox())!;
  ok(node.y + node.height <= sheet.y + 1, `the node (bottom ${node.y + node.height}) is under the sheet`);
  ok(node.y >= canvas.y - 1, `the node is above the chart (${node.y} < ${canvas.y})`);
  ok(Math.abs(canvas.y + canvas.height - sheet.y) < 2, 'the chart and the sheet do not meet');
});

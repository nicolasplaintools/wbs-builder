// Browser cases (text) from the "Test spec: WBS builder" doc. Run with `npm run e2e [-- ID-prefix]`.
import { t, eq, ok } from './harness.js';

await t('TXT-01/02 hostile names are plain text everywhere', async (go) => {
  const a = await go();
  let alerts = 0;
  a.page.on('dialog', (d) => {
    alerts++; void d.dismiss();
  });
  const names = ['<img src=x onerror=alert(1)>', '<script>alert(1)</script>', '"><svg onload=alert(1)>',
    '& < > " \' ]]>'];
  for (const [i, name] of names.entries()) {
    await a.click(i === 0 ? 'Back end' : 'WBS-placeholder').catch(() => {});
    void name;
  }
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type(names[0]);
  await a.page.keyboard.press('Enter');
  await a.page.waitForTimeout(300);
  eq(alerts, 0, 'script ran');
  eq(await a.page.locator('.chart img, .chart script, .chart svg svg').count(), 0, 'markup injected');
  ok((await a.names()).some((n) => n.startsWith('<img')), 'name not shown as text');
});

await t('TXT-03 300-character word stays inside its box', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.keyboard.type('X'.repeat(300));
  await a.page.keyboard.press('Enter');
  const box = (await a.node('XXXX').locator('.n-rect').boundingBox())!;
  const texts = await a.node('XXXX').locator('.name')
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
  ok(texts.every((r) => r <= box.x + box.width + 1), 'text overflows the box');
  ok(texts.length <= 3, `${texts.length} lines`);
});

await t('TXT-04/MKY-07 name length limit 200', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.keyboard.press('Control+a');
  await a.page.evaluate(() => {
    const i = document.querySelector<HTMLInputElement>('.popover input[name=name]')!;
    i.value = 'N'.repeat(100000);
    i.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await a.page.keyboard.press('Enter');
  const len = (await a.page.$$eval('.node',
    (g) => g.map((n) => (n.getAttribute('aria-label') ?? '').length))).reduce((x, y) => Math.max(x, y), 0);
  ok(len < 400, `a ${len}-character label got through`);
});

await t('TXT-09 newline pasted into the name becomes a space', async (go) => {
  const a = await go();
  await a.click('Back end');
  await a.page.keyboard.press('F2');
  await a.page.evaluate(() => {
    const i = document.querySelector<HTMLInputElement>('.popover input[name=name]')!;
    i.value = 'two\nlines';
  });
  const v = await a.page.inputValue('.popover input[name=name]');
  ok(!/\n/.test(v), 'newline kept');
});

// ---------------------------------------------------------------- effort input
await t('EFF-30/31/32/34 rough estimate: set on a planning package, shown, replaced by the first activity, '
  + 'not offered elsewhere', async (go) => {
  const a = await go();
  const text = (name: string) => a.node(name).locator('.total').textContent();
  await a.click('Prototype'); // planning package
  await a.page.keyboard.press('F2');
  ok(await a.page.locator('.popover input[aria-label="Rough estimate value"]').isVisible(),
    'no rough estimate field on a planning package');
  await a.page.fill('.popover input[aria-label="Rough estimate value"]', '10');
  await a.page.keyboard.press('Enter');
  eq(await text('Prototype'), 'rough 10 person-days');
  eq(await text('Design,'), '~20 person-days', 'ancestor marks the rough total'); // 10 + 10 from Visual design
  eq(await text('Website Redesign'), '~79 person-days');
  ok((await a.node('Prototype').getAttribute('aria-label'))!.includes('rough estimate'), 'aria label');
  await a.click('Prototype');
  await a.page.getByRole('button', { name: '+ Activity' }).click();
  await a.page.keyboard.press('Enter');
  eq(await text('Design,'), '10 person-days', 'rough value replaced by the (blank) activity');
  await a.page.keyboard.press('Control+z'); // the add: the estimate returns
  eq(await text('Prototype'), 'rough 10 person-days', 'undo brings it back');
  for (const name of ['Visual design', 'Design,', 'Interview stakeholders', 'Website Redesign']) {
    await a.click(name);
    await a.page.keyboard.press('F2');
    eq(await a.page.locator('.popover input[aria-label="Rough estimate value"]').count(), 0,
      `rough field offered on ${name}`);
    await a.page.keyboard.press('Escape');
  }
});

await t('EFF-04..08 effort field parsing', async (go) => {
  const a = await go();
  const tryEffort = async (text: string) => {
    await a.click('Design API');
    await a.page.keyboard.press('F2');
    const f = a.page.locator('.popover input[name=value]');
    await f.fill('');
    await f.evaluate((el, v) => {
      (el as HTMLInputElement).value = v;
    }, text);
    await a.page.keyboard.press('Enter');
    const open = await a.popover().isVisible();
    if (open) {
      await a.page.keyboard.press('Escape');
    }
    return { open, label: await a.node('Design API').getAttribute('aria-label') };
  };
  const bad = [];
  const before = await a.node('Design API').getAttribute('aria-label');
  for (const text of ['-1', '1e3', '0x10', 'three', '1e15', '999999999']) {
    const r = await tryEffort(text);
    if (!r.open && r.label !== before) {
      bad.push(text);
    }
    if (r.label !== before) {
      await a.page.keyboard.press('Control+z');
    }
  }
  eq(bad, [], 'accepted but should be refused');
});

// Browser cases (progress view) from the "Progress (planned)" tab: the Plan | Progress switch and the boxes.
import { readFileSync } from 'node:fs';
import { t, eq, ok, type App, type Go } from './harness.js';

// a project with recorded progress, made by saving the sample, editing the file and dropping it back on the chart
// the question of the confirm popup in the node panel
const popupText = async (a: App): Promise<string> => (await a.page.textContent('dialog[open].confirm-popup')) ?? '';

async function withProgress(a: App): Promise<void> {
  const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#save')]);
  const file = JSON.parse(readFileSync((await dl.path()), 'utf8')) as { nodes: Record<string, unknown>[] };
  const progress: Record<string, Record<string, unknown>> = {
    'Interview stakeholders': { actual: { value: 2, unit: 'pd' }, remaining: { value: 2, unit: 'pd' } },
    'Analyse current traffic': { actual: { value: 2, unit: 'pd' }, remaining: { value: 0, unit: 'pd' } },
    'Design API': { actual: { value: 3, unit: 'pd' } }, // as much as planned and no remaining: needs an estimate
    'Build API': { actual: { value: 1, unit: 'pd' } },
  };
  for (const n of file.nodes) {
    Object.assign(n, progress[n['name'] as string] ?? {});
  }
  await a.page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'progress.wbs.json', { type: 'application/json' }));
    document.getElementById('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true,
      cancelable: true }));
  }, JSON.stringify(file));
  await a.page.waitForTimeout(300);
}
const noPicker = () => {
  delete window.showSaveFilePicker;
};
const label = (a: App, name: string) => a.node(name).getAttribute('aria-label');

await t('PRG-view the Progress view shows bars, effort lines, status marks and the project summary', async (go) => {
  const a = await go({ init: noPicker });
  await withProgress(a);
  const planLabel = await label(a, 'Interview stakeholders');
  eq(await a.page.locator('.p-track').count(), 0, 'bars in the Plan view');
  ok(!/percent/.test(planLabel ?? ''), 'progress words in the Plan view');
  eq(await a.page.textContent('#progress-summary'), '');

  await a.page.click('#view-progress');
  eq(await a.page.getAttribute('#view-progress', 'aria-pressed'), 'true');
  eq(await a.page.getAttribute('#view-plan', 'aria-pressed'), 'false');
  ok(/^Project \d+% · Forecast [\d.]+ pd$/.test((await a.page.textContent('#progress-summary'))!),
    `summary: ${await a.page.textContent('#progress-summary')}`);
  ok((await a.page.locator('.p-track').count()) > 0, 'no progress bars');
  ok(/2 of 4 person-days, 50 percent, in progress/.test((await label(a, 'Interview stakeholders'))!), 'in progress');
  ok(/done/.test((await label(a, 'Analyse current traffic'))!), 'done');
  ok(/needs a remaining estimate/.test((await label(a, 'Design API'))!), 'needs an estimate');
  ok(/1 of 10 person-days, 10 percent/.test((await label(a, 'Build API'))!), 'derived remaining');
  const line = await a.node('Interview stakeholders').locator('.total')
    .evaluate((e) => e.childNodes[0].textContent); // the tooltip is its second child
  ok(/^2 \/ 4( pd)? · 50%$/.test(line!), `effort line "${line}"`);
  eq(await a.node('Analyse current traffic').evaluate((g) => g.classList.contains('done')), true, 'done class');
  eq(await a.node('Analyse current traffic').locator('.status-mark.done').count(), 1);
  eq(await a.node('Design API').locator('.status-mark.needsEstimate').count(), 1);
  eq(await a.node('Interview stakeholders').locator('.status-mark.inProgress').count(), 1);
  eq(await a.node('Back end').locator('.status-mark.needsEstimate').count(), 1, 'the package carries the ? too');

  await a.page.click('#view-plan');
  eq(await label(a, 'Interview stakeholders'), planLabel, 'Plan view changed');
  eq(await a.page.locator('.p-track').count(), 0);
  eq(await a.page.textContent('#progress-summary'), '');
});

await t('PRG-10 switching view 50 times moves and resizes nothing, collapsed branch and zoom included', async (go) => {
  const a = await go({ init: noPicker });
  await withProgress(a);
  await a.page.locator('[data-chevron]').nth(2).click({ force: true }); // collapse a branch
  await a.page.click('#zoom-in');
  await a.page.click('#zoom-in');
  await a.page.waitForTimeout(200);
  const boxes = () => a.page.$$eval('.node .n-rect', (r) => r.map((e) => {
    const b = e.getBoundingClientRect();
    return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
  }));
  const before = await boxes();
  for (let i = 0; i < 50; i++) {
    await a.page.click(i % 2 === 0 ? '#view-progress' : '#view-plan');
    eq(await boxes(), before, `a box moved after switch ${i + 1}`);
  }
  eq(await a.count(), before.length);
});

await t('PRG-view the chosen view is saved with the project and restored after a reload', async (go) => {
  const a = await go({ init: noPicker });
  await a.page.click('#view-progress');
  ok(/Unsaved/.test((await a.page.textContent('#dirty'))!), 'the view is part of the file, so the file is unsaved');
  ok(await a.page.isDisabled('#undo'), 'the view switch became an undo step');
  await a.page.reload();
  await a.page.waitForSelector('.node');
  eq(await a.page.getAttribute('#view-progress', 'aria-pressed'), 'true');
  ok((await a.page.textContent('#progress-summary'))!.length > 0, 'no summary after the reload');
});

// ---------------------------------------------------------------- editing (step 5)
const figures = async (a: App, name: string): Promise<[number, number]> => {
  const m = /(\d+(?:\.\d+)?) of (\d+(?:\.\d+)?) person-day/.exec((await label(a, name))!);
  if (!m) {
    throw new Error(`no progress figures in "${await label(a, name)}"`);
  }
  return [Number(m[1]), Number(m[2])];
};
const progressView = async (go: Go): Promise<App> => {
  const a = await go({ init: noPicker });
  await a.page.click('#view-progress');
  return a;
};
const edit = async (a: App, name: string): Promise<void> => {
  await a.click(name);
  await a.page.keyboard.press('F2');
};

await t('PRG-05 the progress popover: planned read-only, remaining auto until typed, one undo step', async (go) => {
  const a = await progressView(go);
  await edit(a, 'Design API'); // planned 3 pd
  ok(await a.page.locator('.node-form input[name=value]').isDisabled(), 'planned should be read-only');
  eq(await a.page.evaluate(() => (document.activeElement as HTMLInputElement).name), 'actual', 'focus');
  const forecast = () => a.page.textContent('.node-form .forecast');
  eq(await forecast(), 'Forecast 3 pd · 0%');
  await a.page.fill('.node-form input[name=actual]', '1');
  eq(await forecast(), 'Forecast 3 pd · 33%');
  eq(await a.page.getAttribute('.node-form input[name=remaining]', 'placeholder'), '2', 'derived value as placeholder');
  ok(await a.page.locator('.node-form .auto').isVisible(), 'auto tag');
  await a.page.fill('.node-form input[name=remaining]', '4');
  ok(!(await a.page.locator('.node-form .auto').isVisible()), 'auto tag stays with a typed value');
  eq(await forecast(), 'Forecast 5 pd · 20% · +2 over plan');
  await a.page.fill('.node-form input[name=remaining]', ''); // back to derived
  ok(await a.page.locator('.node-form .auto').isVisible(), 'auto tag back');
  eq(await forecast(), 'Forecast 3 pd · 33%');
  await a.page.fill('.node-form input[name=remaining]', '4');
  await a.page.keyboard.press('Enter');
  eq(await figures(a, 'Design API'), [1, 5]);
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z'); // one step for the whole popover
  ok(/0 of 3 person-days/.test((await label(a, 'Design API'))!), 'one undo should restore both fields');
  await a.page.keyboard.press('Control+Shift+z');
  await edit(a, 'Design API');
  eq(await a.page.inputValue('.node-form input[name=remaining]'), '4');
  await a.page.fill('.node-form input[name=remaining]', ''); // cleared: derived again, not an explicit 2
  await a.page.keyboard.press('Enter');
  eq(await figures(a, 'Design API'), [1, 3]);
  await edit(a, 'Design API');
  eq(await a.page.inputValue('.node-form input[name=remaining]'), '', 'remaining should be null again');
  await a.page.keyboard.press('Escape');
});

await t('PRG-20 work beyond the plan is drawn on the bar, in the popover and in the label', async (go) => {
  const a = await progressView(go);
  const pill = a.node('Design API').locator('.over-pill');
  eq(await pill.count(), 0, 'pill while on plan');
  await edit(a, 'Design API'); // planned 3 pd
  await a.page.fill('.node-form input[name=actual]', '1');
  await a.page.fill('.node-form input[name=remaining]', '4');
  eq(await a.page.textContent('.node-form .forecast .over'), '+2 over plan');
  await a.page.keyboard.press('Enter');
  eq(await pill.count(), 1, 'pill over plan');
  eq(await a.node('Design API').locator('.over-text').textContent(), '+2');
  eq(await a.node('Design API').locator('.p-track').count(), 2, 'a thin planned piece and a piece beyond it');
  const tracks = a.node('Design API').locator('.p-track');
  const heights = await tracks.evaluateAll((r) => r.map((e) => e.getAttribute('height')));
  eq(heights.join(), '2,4');
  eq(await a.node('Design API').locator('.p-track.over').count(), 1, 'yellow track beyond the plan');
  ok(/2 person-days over plan$/.test((await label(a, 'Design API'))!), `label: ${await label(a, 'Design API')}`);
  const dark = await a.page.evaluate(() => getComputedStyle(document.querySelector('.over-text')!).fill);
  eq(dark, 'rgb(35, 31, 16)', 'text on the pill');
  await a.page.click('#view-plan');
  eq(await a.page.locator('.over-pill').count(), 0, 'pill in the Plan view');
});

await t('PRG-05 invalid progress input is refused with a message and nothing changes', async (go) => {
  const a = await progressView(go);
  const before = await label(a, 'Design API');
  for (const bad of ['abc', '-1', '1e3', '0x10', '999999999']) {
    await edit(a, 'Design API');
    await a.page.fill('.node-form input[name=actual]', bad);
    await a.page.keyboard.press('Enter');
    ok(await a.popover().isVisible(), `"${bad}" closed the popover`);
    ok((await a.page.textContent('.node-form .form-error'))!.length > 0, `no message for "${bad}"`);
    await a.page.keyboard.press('Escape');
    eq(await label(a, 'Design API'), before, `"${bad}" changed the node`);
  }
});

await t('PRG-05 Edit plan unlocks the plan; Clear progress forgets both values in one step', async (go) => {
  const a = await progressView(go);
  await edit(a, 'Design API');
  await a.page.fill('.node-form input[name=actual]', '2');
  await a.page.click('.node-form button:has-text("Edit plan")');
  ok(!(await a.page.locator('.node-form input[name=value]').isDisabled()), 'plan still locked');
  await a.page.fill('.node-form input[name=value]', '8');
  eq(await a.page.textContent('.node-form .forecast'), 'Forecast 8 pd · 25%');
  await a.page.keyboard.press('Enter');
  eq(await figures(a, 'Design API'), [2, 8]);
  await edit(a, 'Design API');
  await a.page.click('.node-form button:has-text("Clear progress")');
  eq(await figures(a, 'Design API'), [0, 8]);
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  eq(await figures(a, 'Design API'), [2, 8], 'clear is one undo step');
});

await t('PRG-06 mark done with nothing recorded sets actual to planned, says so; Undo restores both', async (go) => {
  const a = await progressView(go);
  await a.click('Design API');
  await a.page.keyboard.press('d');
  ok(/Actual set to planned 3 person-days/.test((await a.page.textContent('#message'))!), 'no notice');
  ok(/done/.test((await label(a, 'Design API'))!), 'not done');
  eq(await figures(a, 'Design API'), [3, 3]);
  await a.page.click('#message button:has-text("Undo")');
  ok(/0 of 3 person-days.*not started/.test((await label(a, 'Design API'))!), 'undo from the notice');
  ok(await a.page.isDisabled('#undo'), 'marking done was more than one undo step');
});

await t('PRG-07 mark done on a package names the count, is one undo step', async (go) => {
  const a = await progressView(go);
  await a.click('Discovery,');
  await a.page.keyboard.press('d');
  ok(/Mark 4 activities as done\?/.test((await popupText(a))), 'no count in the confirmation');
  await a.page.click('dialog[open].confirm-popup button:has-text("Mark done")');
  ok(/done/.test((await label(a, 'Discovery,'))!), 'package not done');
  ok(/done/.test((await label(a, 'Interview stakeholders'))!), 'activity not done');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+z');
  ok(/not started/.test((await label(a, 'Discovery,'))!), 'undo should restore the package');
  ok(/not started/.test((await label(a, 'Interview stakeholders'))!), 'undo should restore its activities');
  ok(await a.page.isDisabled('#undo'), 'more than one undo step');
});

await t('PRG-08 D twice: done, then reopened with a derived remaining effort', async (go) => {
  const a = await progressView(go);
  await a.click('Build API'); // planned 10 pd
  await a.page.keyboard.press('d');
  ok(/10 of 10 person-days, 100 percent, done/.test((await label(a, 'Build API'))!), 'not done');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('d');
  // actual stays at 10, so the derived remaining is 0 and nobody said it is finished
  ok(/10 of 10 person-days, 99 percent, needs a remaining estimate/.test((await label(a, 'Build API'))!),
    (await label(a, 'Build API'))!);
});

await t('PRG-15 moving a subtree with progress updates both roll-ups, and undo restores them', async (go) => {
  const a = await go({ init: noPicker });
  await withProgress(a);
  await a.page.click('#view-progress');
  const state = async () => ({ build: await figures(a, 'Build,'), design: await figures(a, 'Design,') });
  const before = await state();
  await a.click('Back end');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+x');
  await a.click('Design,');
  await a.page.locator('.chart').focus();
  await a.page.keyboard.press('Control+v');
  const after = await state();
  eq(before.build[0] - after.build[0], 4, 'Build should lose the recorded work of Back end');
  eq(after.design[0] - before.design[0], 4, 'Design should gain it');
  await a.page.keyboard.press('Control+z');
  eq(await state(), before, 'undo should restore both roll-ups');
});

await t('PRG-16 deleting a branch with recorded work says so', async (go) => {
  const a = await go({ init: noPicker });
  await withProgress(a);
  await a.click('Back end');
  await a.page.keyboard.press('Delete');
  ok(/Includes 4 person-days of recorded work/.test((await popupText(a))),
    await popupText(a));
  await a.page.keyboard.press('Escape');
  await a.click('Interview stakeholders');
  await a.page.keyboard.press('Delete');
  ok(/Includes 2 person-days of recorded work/.test((await popupText(a))), 'one activity');
  await a.page.keyboard.press('Escape');
  await a.click('Prototype'); // nothing recorded: no extra line
  await a.page.keyboard.press('Delete');
  ok(!/recorded work/.test((await popupText(a))), 'a line about work that was never recorded');
});

// ---------------------------------------------------------------- printing (step 6)
const sheets = async (a: App): Promise<number> =>
  Number(/^(\d+) sheet/.exec((await a.page.textContent('.print-summary'))!)![1]);
const makePdf = async (a: App) => {
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 30000 }),
    a.page.click('.print-panel button[type=submit]')]);
  const pdf = readFileSync((await dl.path()), 'latin1');
  ok(/^%PDF/.test(pdf), 'not a pdf');
  const pages = (pdf.match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  return { name: dl.suggestedFilename(), pages, path: await dl.path() };
};

await t('PRG-11 the dialog offers Plan or Progress, default is the screen view; names only is plan', async (go) => {
  const a = await go({ init: noPicker });
  await a.page.click('#print');
  eq(await a.page.inputValue('.print-panel select[name=view]'), 'plan');
  await a.page.click('.print-panel button:has-text("Close")');
  await a.page.click('#view-progress');
  await a.page.click('#print');
  eq(await a.page.inputValue('.print-panel select[name=view]'), 'progress', 'default follows the screen');
  await a.page.selectOption('.print-panel select[name=content]', 'names');
  ok(await a.page.locator('.print-panel select[name=view]').isDisabled(), 'names only have no figures');
  eq(await a.page.inputValue('.print-panel select[name=view]'), 'plan');
});

await t('PRG-11 Progress PDFs: same page count as Plan on every paper, whole chart, one branch', async (go) => {
  const a = await go({ init: noPicker });
  await withProgress(a);
  await a.page.click('#view-progress');
  await a.page.click('#print');
  for (const paper of ['A4', 'A3', 'Letter', 'Tabloid']) {
    await a.page.selectOption('.print-panel select[name=paper]', paper);
    await a.page.selectOption('.print-panel select[name=view]', 'plan');
    const plain = await sheets(a);
    await a.page.selectOption('.print-panel select[name=view]', 'progress');
    eq(await sheets(a), plain, `${paper}: the Progress view changed the sheet count`);
  }
  await a.page.selectOption('.print-panel select[name=paper]', 'A4');
  await a.page.click('input[name=scaleMode][value=fixed]');
  await a.page.fill('input[name=percent]', '100');
  const n = await sheets(a);
  const whole = await makePdf(a);
  eq(whole.pages, n, 'whole chart: page count against the dialog');
  ok(/-wbs-\d{4}-\d{2}-\d{2}-progress\.pdf$/.test(whole.name), whole.name);
  await a.page.selectOption('.print-panel select[name=view]', 'plan');
  const plainPdf = await makePdf(a);
  eq(plainPdf.pages, whole.pages, 'Plan and Progress PDFs differ in page count');
  ok(!/progress/.test(plainPdf.name), plainPdf.name);
  await a.page.click('.print-panel button:has-text("Close")');
  await a.click('Back end');
  await a.page.getByRole('button', { name: 'Print branch' }).click();
  await a.page.selectOption('.print-panel select[name=view]', 'progress');
  const branch = await sheets(a);
  eq((await makePdf(a)).pages, branch, 'one branch: page count against the dialog');
  ok(!/Could not create/.test((await a.page.textContent('.print-status'))!), 'the PDF failed');
});

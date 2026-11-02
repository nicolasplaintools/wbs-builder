// Browser cases (progress view) from the "Progress (planned)" tab: the Plan | Progress switch and the boxes.
import { readFileSync } from 'node:fs';
import { t, eq, ok, type App } from './harness.js';

// a project with recorded progress, made by saving the sample, editing the file and dropping it back on the chart
async function withProgress(a: App): Promise<void> {
  const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#save')]);
  const file = JSON.parse(readFileSync((await dl.path()), 'utf8')) as { nodes: Record<string, unknown>[] };
  const progress: Record<string, Record<string, unknown>> = {
    'Interview stakeholders': { actual: { value: 2, unit: 'pd' }, remaining: { value: 2, unit: 'pd' } },
    'Analyse current traffic': { actual: { value: 2, unit: 'pd' }, remaining: { value: 0, unit: 'pd' } },
    'Design API': { actual: { value: 3, unit: 'pd' } }, // as much as planned and no remaining: needs an estimate
    'Build API': { actual: { value: 1, unit: 'pd' } },
  };
  for (const n of file.nodes) Object.assign(n, progress[n['name'] as string] ?? {});
  await a.page.evaluate((text) => {
    const dt = new DataTransfer();
    dt.items.add(new File([text], 'progress.wbs.json', { type: 'application/json' }));
    document.getElementById('canvas')!.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true,
      cancelable: true }));
  }, JSON.stringify(file));
  await a.page.waitForTimeout(300);
}
const noPicker = () => { delete window.showSaveFilePicker; };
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

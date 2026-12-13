// Browser monkey: random clicks, drags, keys and toolbar use against the built app (dist/). The seed fixes the choices,
// not the timing of a real browser, so a run with the same seed may go another way. A failed session therefore saves
// what it did to monkey-results/: the list of steps, and a Playwright trace with the page at each of them.
//   npm run build && npm run monkey -- [seed] [steps] [sessions]
//   npx playwright-core show-trace monkey-results/seed-<seed>.zip
// Needs a Chrome/Chromium: set CHROME_PATH if it is not /usr/bin/google-chrome.
// After every step: no page errors, no two node boxes overlap, the tree stays a tree for assistive tech.
import { mkdirSync, writeFileSync } from 'node:fs';
import type { BrowserContext, Locator } from 'playwright-core';
import { launchBrowser, serveDist } from './browser-kit.js';

const { server, url } = serveDist();

const seed0 = Number(process.argv[2] ?? 1);
const steps = Number(process.argv[3] ?? 250);
const mulberry32 = (a: number) => (): number => {
  a |= 0; a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const browser = await launchBrowser();
let failed = false;
const RESULTS = 'monkey-results';

// the steps taken and the trace of a session that failed
async function saveFailure(context: BrowserContext, seed: number, done: string[]): Promise<void> {
  mkdirSync(RESULTS, { recursive: true });
  writeFileSync(`${RESULTS}/seed-${seed}.txt`, `${done.join('\n')}\n`);
  await context.tracing.stop({ path: `${RESULTS}/seed-${seed}.zip` });
}

async function session(seed: number): Promise<void> {
  const rnd = mulberry32(seed);
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];
  const context = await browser.newContext({ viewport: { width: 1400, height: 800 } });
  await context.tracing.start({ snapshots: true });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
    }
  });
  await page.goto(url);
  await page.waitForSelector('.node');
  await page.waitForTimeout(600);

  const nodes = () => page.locator('.node');
  const randomNode = async () => {
    const n = await nodes().count();
    return n ? nodes().nth(Math.floor(rnd() * n)) : null;
  };
  const box = async (loc: Locator | null) => (loc ? loc.locator('.n-rect').boundingBox().catch(() => null) : null);

  const actions = {
    async click() {
      const n = await randomNode();
      const b = await box(n);
      if (b) {
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      }
    },
    async clickEmpty() {
      await page.mouse.click(30 + rnd() * 1300, 700);
    },
    async dragToNode() {
      const a = await box(await randomNode());
      const t = await box(await randomNode());
      if (!a || !t) {
        return;
      }
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(a.x + a.width / 2 + 12, a.y + 8, { steps: 3 });
      await page.mouse.move(t.x + t.width * rnd(), t.y + t.height * rnd(), { steps: 8 });
      if (rnd() < 0.1) {
        await page.keyboard.press('Escape');
      }
      await page.mouse.up();
    },
    async dragToPoint() {
      const a = await box(await randomNode());
      if (!a) {
        return;
      }
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(rnd() * 1400, 60 + rnd() * 700, { steps: 8 });
      await page.mouse.up();
    },
    async pan() {
      await page.mouse.move(700, 760);
      await page.mouse.down();
      await page.mouse.move(700 + (rnd() - 0.5) * 400, 760 - rnd() * 100, { steps: 5 });
      await page.mouse.up();
    },
    async wheelZoom() {
      await page.keyboard.down('Control');
      await page.mouse.move(300 + rnd() * 800, 300 + rnd() * 300);
      await page.mouse.wheel(0, (rnd() - 0.5) * 400);
      await page.keyboard.up('Control');
    },
    async key() {
      await page.keyboard.press(pick(['Insert', 'Shift+Insert', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'Home', 'Alt+ArrowLeft', 'Alt+ArrowRight', 'Alt+ArrowUp', 'Alt+ArrowDown', 'Control+x', 'Control+v',
        'Control+z', 'Control+Shift+z', 'Control+y', 'Escape', 'Enter', 'Delete']));
    },
    async type() {
      await page.keyboard.press('F2');
      await page.keyboard.type(pick(['Plan', 'R&D <x>', 'long '.repeat(20), '日本', '']));
      await page.keyboard.press(pick(['Enter', 'Escape']));
    },
    // a rough estimate: typed into the popover of the selected node (only planning packages have the field), valid or
    // not
    async rough() {
      await page.keyboard.press('F2');
      const f = page.locator('.node-form input[aria-label="Rough estimate value"]');
      if (await f.isVisible().catch(() => false)) {
        await f.fill(pick(['10', '2,5', '0', '', '0.125', '-1', '1e3', 'abc',
          '100001', '7.25']));
      }
      await page.keyboard.press(pick(['Enter', 'Enter', 'Escape']));
    },
    // aimed at a planning package, so the estimate is set often enough to meet adds, moves, deletes and undo
    async roughOnPlanning() {
      const n = page.locator('.node[aria-label*="planning package"]');
      const c = await n.count();
      if (!c) {
        return;
      }
      const b = await n.nth(Math.floor(rnd() * c)).locator('.n-rect').boundingBox();
      if (b) {
        await page.mouse.click(b.x + b.width / 2, b.y + b.height - 4);
      }
      await actions.rough();
    },
    // progress: in the Progress view, pick a node and record actual / remaining (valid or not), mark done or reopen
    async progress() {
      await page.click('#view-progress', { timeout: 2000 }).catch(() => {});
      const n = await randomNode();
      const b = await box(n);
      if (b) {
        await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
      }
      if (rnd() < 0.4) {
        await page.keyboard.press('d'); return;
      }
      await page.keyboard.press('F2');
      const val = () => pick(['0', '1', '2,5', '4', '0.125', '-1', 'abc', '', '1e3', '100001', '7.25']);
      for (const name of ['Actual', 'Remaining']) {
        const f = page.locator(`.node-form input.progress-input[aria-label*="${name}"]`);
        if (await f.isVisible().catch(() => false)) {
          await f.fill(val());
        }
      }
      await page.keyboard.press(pick(['Enter', 'Enter', 'Escape']));
    },
    async confirmDelete() {
      await page.keyboard.press('Delete');
      const yes = page.locator('dialog[open].confirm-popup button.danger').last();
      if (rnd() < 0.7 && await yes.isVisible().catch(() => false)) {
        await yes.click();
      }
    },
    async toolbar() {
      await page.click(pick(['#zoom-in', '#zoom-out', '#zoom-reset', '#fit', '#collapse', '#expand',
        '#view-progress', '#view-plan', '#undo', '#redo']), { timeout: 2000 }).catch(() => {});
    },
    // the settings side panel: opened, edited with valid and refused values, then closed by the button, the cross or
    // Escape, or left open while the monkey carries on (undo, redo, new and open must refresh it)
    async settings() {
      const side = page.locator('#side');
      if (!await side.isVisible()) {
        await page.click('#settings');
      }
      if (!await side.isVisible()) {
        return;
      }
      if (rnd() < 0.2) {
        await page.click('#show-activities');
      }
      const r = rnd();
      if (r < 0.35) {
        await page.fill('#set-hours', String(pick([4, 6, 8, 10])));
      }
      else if (r < 0.6) {
        await page.fill('#set-hours', pick(['0', '25', '100', '-3', '1e2', '']));
      }
      else {
        await page.selectOption('#set-unit', pick(['pd', 'ph']));
      }
      if (r < 0.6) {
        await page.keyboard.press('Enter');
      }
      const close = rnd();
      if (close < 0.3) {
        await page.click('.side-close');
      }
      else if (close < 0.5) {
        await page.click('#settings');
      }
      else if (close < 0.7) {
        await page.keyboard.press('Escape');
      }
    },
    async printPanel() {
      await page.click('#print');
      await page.waitForTimeout(100);
      await page.selectOption('.print-panel select[name=view]', pick(['plan', 'progress'])).catch(() => {});
      await page.selectOption('.print-panel select >> nth=0', { index: Math.floor(rnd() * 2) }).catch(() => {});
      await page.click('.print-panel button[type=button]:has-text("Close")').catch(() => {});
    },
    // a real PDF of whatever the tree is now (kanji names included), checked to finish without an error
    async createPdf() {
      await page.click('#print');
      await page.selectOption('.print-panel select[name=view]', pick(['plan', 'progress'])).catch(() => {});
      await page.click('.print-panel button[type=submit]');
      await page.waitForFunction(() => /^(Created|Could not|Cancelled)/.test(
        document.querySelector('.print-status')?.textContent ?? ''), null, { timeout: 20000 })
        .catch((cause: unknown) => {
          throw new Error('the PDF never finished', { cause });
        });
      const status = (await page.textContent('.print-status')) ?? '';
      await page.click('.print-panel button[type=button]:has-text("Close")').catch(() => {});
      if (status.startsWith('Could not')) {
        throw new Error(`the PDF failed: ${status}`);
      }
    },
    async ctxButton() {
      const b = page.locator('#node .node-actions button:not(.danger)');
      const n = await b.count();
      if (n) {
        await b.nth(Math.floor(rnd() * n)).click({ timeout: 1000 }).catch(() => {});
      }
    },
  };
  const weights = { click: 6, clickEmpty: 1, dragToNode: 8, dragToPoint: 3, pan: 2, wheelZoom: 2, key: 8, type: 3,
    confirmDelete: 2, toolbar: 5, settings: 3, printPanel: 1, createPdf: 1, ctxButton: 4, rough: 2,
    roughOnPlanning: 4, progress: 10 };
  const bag = Object.entries(weights).flatMap(([k,
    w]) => Array<keyof typeof actions>(w).fill(k as keyof typeof actions));

  const check = async (label: string): Promise<void> => {
    if (errors.length) {
      throw new Error(`${label}: page error: ${errors[0]}`);
    }
    // dismiss anything modal-ish so the next step starts clean
    const overlap = await page.evaluate(() => {
      const r = [...document.querySelectorAll('.node .n-rect')].map((e) => ({ b: e.getBoundingClientRect(),
        id: (e.closest('.node') as SVGElement).dataset['id'] }));
      for (let i = 0; i < r.length; i++) {
        for (let j = i + 1; j < r.length; j++) {
          const p = r[i].b; const q = r[j].b;
          if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1
          && q.top < p.bottom - 1) {
            return `${r[i].id} overlaps ${r[j].id}`;
          }
        }
      }
      return '';
    });
    if (overlap) {
      throw new Error(`${label}: ${overlap}`);
    }
    const ok = await page.evaluate(() => {
      const svg = document.querySelector('svg.chart')!;
      const items = svg.querySelectorAll('[role=treeitem]');
      const roots = [...items].filter((i) => i.getAttribute('aria-level') === '1').length;
      return items.length > 0 && roots === 1 && document.querySelectorAll('.node').length === items.length;
    });
    if (!ok) {
      throw new Error(`${label}: the accessible tree is broken`);
    }
    // rough estimates: only a planning package reads "(rough estimate)"; the project then says its total includes
    // rough figures; a package with a rough estimate has no "incomplete" mark and its total starts with "rough "
    // (no named helper functions in the body below: it is serialized into the page, where tsx's __name does not exist)
    const rough = await page.evaluate(() => {
      const items = [...document.querySelectorAll('.node')];
      const includes = '(includes rough estimates)';
      let own = 0;
      let rootLabel = '';
      for (const n of items) {
        const lab = n.getAttribute('aria-label')!;
        const progressView = document.getElementById('view-progress')!.getAttribute('aria-pressed') === 'true';
        // in the Progress view the effort line is the first child of .total (the second is its tooltip)
        const tot = n.querySelector('.total')?.childNodes[0]?.textContent ?? '';
        if (/^1 /.test(lab)) {
          rootLabel = lab;
        }
        if (lab.includes('(rough estimate)')) {
          own++;
          if (!/, planning package,/.test(lab)) {
            return `a non-planning node says rough: ${lab}`;
          }
          if (n.querySelector('.incomplete')) {
            return `a rough package is marked incomplete: ${lab}`;
          }
          if (!progressView && !/^rough /.test(tot)) {
            return `a rough package does not show "rough": ${lab}`;
          }
        }
        if (lab.includes(includes) && /, (planning package|activity),/.test(lab)) {
          return `wrong kind says includes rough: ${lab}`;
        }
        const roughLabel = lab.includes(includes) || (progressView && lab.includes('(rough estimate)'));
        if (/^~/.test(tot) !== roughLabel) {
          return `the ~ mark and the label disagree: ${lab}`;
        }
      }
      // the print dialog can show one branch alone: then there is no project box to look at
      if (rootLabel && own && !rootLabel.includes(includes)) {
        return `the project total hides a rough estimate: ${rootLabel}`;
      }
      return '';
    });
    if (rough) {
      throw new Error(`${label}: ${rough}`);
    }
    // an open settings panel shows the project's values: hours in (0, 24] and the unit the totals are shown in
    const panel = await page.evaluate(() => {
      const side = document.getElementById('side') as HTMLElement;
      const toggle = document.getElementById('settings') as HTMLElement;
      const open = !side.hidden;
      if (toggle.getAttribute('aria-expanded') !== String(open)) {
        return 'the settings button disagrees with the panel';
      }
      if (!open) {
        return '';
      }
      // a value still being typed (a Delete key in the field) is not yet the panel showing the project
      const field = document.getElementById('set-hours') as HTMLInputElement;
      const hours = Number(field.value);
      if (field !== document.activeElement && !(hours > 0 && hours <= 24)) {
        return `the panel shows ${hours} hours per day`;
      }
      const unit = (document.getElementById('set-unit') as HTMLSelectElement).value;
      const total = document.querySelector('.node .total')?.textContent ?? '';
      if (total && !total.startsWith('–') && !total.includes(unit === 'pd' ? 'person-day' : 'person-hour')) {
        return `the panel says ${unit} but the project total reads "${total}"`;
      }
      return '';
    });
    if (panel) {
      throw new Error(`${label}: ${panel}`);
    }
  };

  const done: string[] = [];
  const step = async (i: number): Promise<void> => {
    const name = pick(bag);
    const label = `seed ${seed} step ${i} ${name}`;
    done.push(label);
    await context.tracing.group(label);
    try {
      await actions[name]();
    }
    catch (e) {
      if (!/Timeout|detached|Target closed|not visible|intercepts/.test(String(e))) {
        throw new Error(`${label}: ${String(e)}`, { cause: e });
      }
    }
    await page.waitForTimeout(15);
    await check(label);
    await context.tracing.groupEnd();
  };
  try {
    for (let i = 0; i < steps; i++) {
      await step(i);
    }
  }
  catch (e) {
    await saveFailure(context, seed, done);
    throw e;
  }
  const count = await nodes().count();
  console.log(`  seed ${seed}: ${count} nodes at the end`);
  await context.close(); // the trace of a passing session is not kept
}

for (let s = seed0; s < seed0 + (process.argv[4] ? Number(process.argv[4]) : 1); s++) {
  try {
    await session(s);
    console.log(`seed ${s}: ok (${steps} steps)`);
  }
  catch (e) {
    failed = true;
    console.error(`seed ${s}: FAILED\n  ${(e as Error).message}\n  steps and trace: ${RESULTS}/seed-${s}.{txt,zip}`);
  }
}
await browser.close();
server.close();
process.exit(failed ? 1 : 0);

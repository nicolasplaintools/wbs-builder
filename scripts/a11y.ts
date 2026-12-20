// Runs axe-core (WCAG 2.x A/AA rules) on the built app in the main states: both themes, desktop and phone, with the
// node panel, settings, risks, team and print panels open. Prints each violation once per state. Needs `npm run build`.
import { readFileSync } from 'node:fs';
import { launchBrowser, serveDist } from './browser-kit.js';

const axeSource = readFileSync(new URL('../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');
const { server, url } = serveDist();
const browser = await launchBrowser();

interface Hit { id: string; impact: string; help: string; nodes: { target: string[]; html: string }[] }
// the frozen format fixture has every mark a node can carry: responsible, risk badge, progress, variance, collapsed
const FIXTURE = new URL('../tests/fixtures/format-v1.wbs.json', import.meta.url).pathname;
const STATES: [string, string[]][] = [
  ['chart', []], ['node panel', ['.node']], ['settings', ['#settings']], ['risks', ['#risks-toggle']],
  ['team', ['#team-toggle']], ['print', ['#print']], ['progress view', ['#view-progress']],
  ['node panel in progress view', ['#view-progress', '.node']],
  ['fixture project', ['fixture']], ['fixture project, node panel', ['fixture', '.node']],
  ['fixture project, plan view', ['fixture', '#view-plan']],
];
const SIZES: [string, { width: number; height: number }, boolean][] = [['desktop', { width: 1400, height: 800 }, false],
  ['phone', { width: 390, height: 780 }, true]];
let total = 0;
for (const theme of ['light', 'dark']) {
  for (const [size, viewport, touch] of SIZES) {
    for (const [state, clicks] of STATES) {
      const context = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}) });
      await context.addInitScript(`try { localStorage.setItem('npt-theme','${theme === 'dark' ? 'kon' : 'seiji'}');
        localStorage.setItem('wbs-builder-backup-hint','seen'); } catch {}`);
      const page = await context.newPage();
      await page.goto(url);
      await page.waitForSelector('.node');
      for (const c of clicks) {
        if (c === 'fixture') {
          await page.setInputFiles('#file', FIXTURE);
          await page.waitForTimeout(500);
          continue;
        }
        if (touch && c.startsWith('#') && !(await page.locator(c).first().isVisible())) {
          await page.locator('#menu-toggle').click(); // the phone folds the toolbar into a menu
        }
        await page.locator(c).first().click();
        await page.waitForTimeout(300);
      }
      await page.addScriptTag({ content: axeSource });
      const rules = "['wcag2a','wcag2aa','wcag21a','wcag21aa','best-practice']";
      const hits = await page.evaluate<Hit[]>(`axe.run(document, { runOnly: ${rules} })
        .then((r) => r.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help,
          nodes: v.nodes.map((n) => ({ target: n.target, html: n.html.slice(0, 140) })) })))`);
      for (const h of hits) {
        total += h.nodes.length;
        console.log(`[${theme} ${size} · ${state}] ${h.impact} ${h.id}: ${h.help}`);
        for (const n of h.nodes.slice(0, 3)) {
          console.log(`    ${n.target.join(' ')}  ${n.html}`);
        }
      }
      await context.close();
    }
  }
}
console.log(total ? `\n${total} elements with violations` : '\nno violations');
await browser.close();
server.close();

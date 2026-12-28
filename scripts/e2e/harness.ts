// Shared by the browser cases: the dist server, one Chrome, a fresh page per case, and the result list.
// Every case runs in a fresh browser context; a page error or console error fails the case (INV-11).
import type { BrowserContextOptions, Locator } from 'playwright-core';
import { launchBrowser, serveDist } from '../browser-kit.js';

export const { server, url } = serveDist();
export const browser = await launchBrowser();

const only = process.argv.slice(2);
export const results: [string, 'pass' | 'FAIL', string?][] = [];

export const eq = (a: unknown, b: unknown, msg = ''): void => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
  }
};
export const ok = (v: unknown, msg: string): void => {
  if (!v) {
    throw new Error(msg);
  }
};

export interface OpenOptions {
  viewport?: { width: number; height: number };
  init?: () => void;
  storageState?: BrowserContextOptions['storageState'];
  touch?: boolean; // a phone: touch input and a coarse pointer
  locale?: string; // the browser's language, which the interface follows
}
export type Go = (o?: OpenOptions) => Promise<App>;
export type App = Awaited<ReturnType<typeof open>>;

async function open(
  { viewport = { width: 1400, height: 800 }, init, storageState, touch, locale = 'en-US' }: OpenOptions = {}) {
  // the language is pinned (en-US unless a case asks), so that the cases do not depend on the machine's
  const context = await browser.newContext({ viewport, acceptDownloads: true, locale,
    ...(touch ? { hasTouch: true, isMobile: true } : {}),
    ...(storageState ? { storageState } : {}) });
  await context.addInitScript(() => { // the one-time backup hint would sit over every case that edits something
    try {
      localStorage.setItem('wbs-builder-backup-hint', 'seen');
    }
    catch {
      /* storage blocked */
    }
  });
  if (init) {
    await context.addInitScript(init);
  }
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
  await page.waitForTimeout(400);
  // wait until the chart has stopped moving (a slow browser may still be settling the first view)
  await page.waitForFunction(`new Promise((done) => {
    const at = () => document.querySelector('.node')?.getBoundingClientRect().x;
    const first = at();
    setTimeout(() => done(first === at()), 150);
  })`, null, { polling: 200 });
  const app = {
    page, context, errors,
    labels: () => page.$$eval('.node', (g) => g.map((n) => n.getAttribute('aria-label') ?? '')),
    names: () => page.$$eval('.node .name', (g) => g.map((n) => n.textContent)),
    count: () => page.locator('.node').count(),
    // by name prefix, so "Design" is not "Website Redesign"
    // the label reads "<code> <name> <effort>, <kind>, ...": a name is matched by its start, or, with a trailing
    // comma, as the whole name (which ends at a space or a comma, so "Design," is not "Design API")
    node: (text: string): Locator => {
      if (!text.endsWith(',')) {
        return page.locator(`.node[aria-label*=" ${text}"]`).first();
      }
      const name = text.slice(0, -1);
      return page.locator(`.node[aria-label*=" ${name} "], .node[aria-label*=" ${name},"]`).first();
    },
    async click(text: string): Promise<void> {
      await app.node(text).locator('.n-rect').click({ force: true });
    },
    bar: () => page.locator('#node .node-actions'),
    barButtons: async () => (await page.$$eval('#node .node-actions button', (b) => b.map((x) => x.textContent)))
      .filter(Boolean),
    nodeForm: () => page.locator('#node .node-form'),
    async close(): Promise<void> {
      await context.close();
    },
  };
  return app;
}

export async function t(id: string, fn: (go: Go) => Promise<void>): Promise<void> {
  if (only.length && !only.some((p) => id.startsWith(p))) {
    return;
  }
  let app: App | undefined;
  try {
    await fn(async (o) => (app = await open(o)));
    if (app?.errors.length) {
      throw new Error(`console/page errors: ${app.errors.join(' | ')}`);
    }
    results.push([id, 'pass']);
  }
  catch (e) {
    results.push([id, 'FAIL',
      String((e as Error).message).split('\n').slice(0, process.env['VERBOSE'] ? 12 : 1).join(' / ')]);
  }
  finally {
    await app?.close().catch(() => {});
  }
}


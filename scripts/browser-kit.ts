// Shared by the browser scripts (e2e, monkey): serve dist/ on a free port and launch Chrome.
// The app lives under /wbs-builder/ (see scripts/build.ts), so that is the URL returned.
import { createServer, type Server } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import { chromium, firefox, webkit, type Browser } from 'playwright-core';

const TYPES: Record<string,
  string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf',
    '.woff2': 'font/woff2' };

export function serveDist(): { server: Server; url: string } {
  const dist = resolve(new URL('../dist', import.meta.url).pathname);
  const server = createServer((q, r) => {
    let p = join(dist, (q.url ?? '/').split('?')[0]);
    if (existsSync(p) && statSync(p).isDirectory()) {
      p = join(p, 'index.html');
    }
    if (!existsSync(p)) {
      r.writeHead(404); r.end(); return;
    }
    r.writeHead(200, { 'content-type': TYPES[extname(p)] ?? 'application/octet-stream' });
    r.end(readFileSync(p));
  }).listen(0);
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;
  return { server, url: `http://localhost:${port}/wbs-builder/` };
}

// Needs a Chrome/Chromium: set CHROME_PATH if it is not /usr/bin/google-chrome.
// BROWSER=firefox or webkit runs Playwright's Firefox or WebKit (npx playwright install firefox webkit).
export const launchBrowser = (): Promise<Browser> => process.env['BROWSER'] === 'firefox' ? firefox.launch()
  : process.env['BROWSER'] === 'webkit' ? webkit.launch() :
    chromium.launch({ executablePath: process.env['CHROME_PATH'] ?? '/usr/bin/google-chrome', args: ['--no-sandbox'] });

// Browser cases from the "Test spec: WBS builder" doc (Chromium only), against the built app in dist/.
//   npm run build && npm run e2e [-- ID-prefix ...]
// The cases live in scripts/e2e/*.ts; each file registers its cases when imported.
import { browser, results, server } from './e2e/harness.js';
import './e2e/nodes.js';
import './e2e/view.js';
import './e2e/print.js';
import './e2e/keys.js';
import './e2e/text.js';
import './e2e/misc.js';
import './e2e/drag.js';
import './e2e/progress.js';
import './e2e/risks.js';
import './e2e/team.js';
import './e2e/node-panel.js';
import './e2e/journey.js';
import './e2e/japanese.js';
import './e2e/spanish-portuguese.js';

await browser.close();
server.close();

const w = Math.max(...results.map((r) => r[0].length));
for (const [id, status, why] of results) {
  console.log(`${status === 'pass' ? 'ok  ' : 'FAIL'} ${id.padEnd(w)} ${why ?? ''}`);
}
const failed = results.filter((r) => r[1] !== 'pass').length;
console.log(`\n${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

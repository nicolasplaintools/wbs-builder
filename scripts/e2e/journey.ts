// Browser case (journey): a first-time user builds a WBS from scratch (3 streams, 3 + 4 + 2 packages, one activity
// each), gives it efforts, a team, responsibles and risks, saves and reopens it, then records the execution
// (activities finished under, on and over budget, some still going) and prints it. Each step checks what it made.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import { wbsSchema } from '../../src/files/ai/file-schema.js';
import { parseFile } from '../../src/files/formats/file.js';
import { t, eq, ok, type App } from './harness.js';

const noPicker = (): void => {
  delete window.showSaveFilePicker;
  delete window.showOpenFilePicker;
};

type Unit = 'pd' | 'ph';
interface Work { pack: string; act: string; effort: number; unit: Unit; who: string }
const SAM = 'Sam Verdi';
const LEE = 'Lee Bruno';
const DANA = 'Dana Rossi';
const MEMBERS: [string, string][] = [[SAM, 'Project manager'], [LEE, 'Developer'], [DANA, 'Designer']];

// stream -> its packages, each with the one activity under it, its effort and who is responsible for both
const STREAMS: { name: string; works: Work[] }[] = [
  { name: 'Stream A', works: [
    { pack: 'Pack A1', act: 'Work A1', effort: 5, unit: 'pd', who: LEE },
    { pack: 'Pack A2', act: 'Work A2', effort: 3, unit: 'pd', who: DANA },
    { pack: 'Pack A3', act: 'Work A3', effort: 8, unit: 'pd', who: LEE }] },
  { name: 'Stream B', works: [
    { pack: 'Pack B1', act: 'Work B1', effort: 2, unit: 'pd', who: DANA },
    { pack: 'Pack B2', act: 'Work B2', effort: 6, unit: 'pd', who: LEE },
    { pack: 'Pack B3', act: 'Work B3', effort: 4, unit: 'pd', who: DANA },
    { pack: 'Pack B4', act: 'Work B4', effort: 16, unit: 'ph', who: LEE }] },
  { name: 'Stream C', works: [
    { pack: 'Pack C1', act: 'Work C1', effort: 10, unit: 'pd', who: DANA },
    { pack: 'Pack C2', act: 'Work C2', effort: 24, unit: 'ph', who: LEE }] },
];
const ROOT = 'Journey Co';
const ALL = [ROOT, ...STREAMS.flatMap((s) => [s.name, ...s.works.flatMap((w) => [w.pack, w.act])])];
const PLANNED = { 'Stream A': 16, 'Stream B': 14, 'Stream C': 13, [ROOT]: 43 }; // person-days, 8 hours a day

const settle = (a: App): Promise<void> => a.page.waitForTimeout(150);

async function fit(a: App): Promise<void> {
  await a.page.click('#fit');
  await a.page.waitForTimeout(500);
}

async function addNode(a: App, parent: string, kind: '+ Package' | '+ Activity', name: string,
  effort?: { value: number; unit: Unit }): Promise<void> {
  await a.click(parent);
  await a.page.click(`.ctx button:text-is("${kind}")`);
  await a.page.fill('.popover input[name=name]', name);
  if (effort) {
    await a.page.fill('.popover input[name=value]', String(effort.value));
    await a.page.selectOption('.popover select[name=unit]', effort.unit);
  }
  await a.page.click('.popover button[type=submit]');
  await settle(a);
}

async function buildStructure(a: App): Promise<void> {
  await a.page.click('#new');
  await a.page.fill('.bar-form input[name=name]', ROOT);
  await a.page.click('.bar-form button:text-is("Create")');
  await settle(a);
  eq(await a.count(), 2, 'a new project is its root and one package to start from');
  await a.click('New element');
  await a.page.click('.ctx button:text-is("Edit")');
  await a.page.fill('.popover input[name=name]', STREAMS[0].name);
  await a.page.click('.popover button[type=submit]');
  for (const s of STREAMS.slice(1)) {
    await addNode(a, ROOT, '+ Package', s.name);
  }
  await fit(a);
  for (const s of STREAMS) {
    for (const w of s.works) {
      await addNode(a, s.name, '+ Package', w.pack);
    }
    await fit(a);
  }
  for (const s of STREAMS) {
    for (const w of s.works) {
      await addNode(a, w.pack, '+ Activity', w.act, { value: w.effort, unit: w.unit });
    }
    await fit(a);
  }
  eq(await a.count(), ALL.length, 'nodes after building');
}

const labelOf = async (a: App, name: string): Promise<string> => String(await a.node(name).getAttribute('aria-label'));

async function checkPlan(a: App): Promise<void> {
  const codes = (await a.labels()).map((l) => l.split(' ')[0]);
  for (const code of ['1', '1.1', '1.2', '1.3', '1.1.1', '1.2.4', '1.3.2', '1.1.1-A1', '1.2.4-A1', '1.3.2-A1']) {
    ok(codes.includes(code), `no node numbered ${code}`);
  }
  for (const [name, pd] of Object.entries(PLANNED)) {
    ok((await labelOf(a, name)).includes(`${pd} person-days`), `${name} is not ${pd} pd: ${await labelOf(a, name)}`);
  }
}

// the team panel: three members, then everybody is made responsible for something
async function buildTeam(a: App): Promise<void> {
  await a.page.click('#team-toggle');
  await fit(a);
  await a.click(ROOT);
  for (const [name, role] of MEMBERS) {
    await a.page.click('#team .risk-tools button');
    await a.page.fill('#team input[name=name]', name);
    await a.page.fill('#team input[name=role]', role);
    await a.page.click('#team button[type=submit]');
  }
  const assign = async (node: string, who: string): Promise<void> => {
    await a.click(node);
    const role = MEMBERS.find(([m]) => m === who)![1];
    await a.page.selectOption('#team select[aria-label^=Responsible]', { label: `${who} (${role})` });
  };
  for (const n of [ROOT, ...STREAMS.map((s) => s.name)]) {
    await assign(n, SAM);
  }
  for (const w of STREAMS.flatMap((s) => s.works)) {
    await assign(w.pack, w.who);
    await assign(w.act, w.who);
  }
  eq(await a.page.locator('.node .resp').count(), ALL.length, 'a responsible on every node');
  const list = String(await a.page.textContent('#team .team-list'));
  const held = (who: string): number => STREAMS.flatMap((s) => s.works).filter((w) => w.who === who).length * 2;
  ok(list.includes('4 nodes'), `Sam holds the root and 3 streams: ${list}`);
  for (const who of [LEE, DANA]) {
    ok(list.includes(`${held(who)} nodes`), `${who} should hold ${held(who)} nodes: ${list}`);
  }
}

async function addRisk(a: App, node: string,
  r: { title: string; p: string; i: string; status?: string; owner: string }): Promise<void> {
  await a.click(node);
  await a.page.click('#risks .risk-tools button');
  await a.page.fill('#risks input[name=title]', r.title);
  await a.page.selectOption('#risks select[name=probability]', r.p);
  await a.page.selectOption('#risks select[name=impact]', r.i);
  if (r.status) {
    await a.page.selectOption('#risks select[name=status]', r.status);
  }
  await a.page.selectOption('#risks select[name=owner]', { label: r.owner });
  await a.page.click('#risks button[type=submit]');
  await settle(a);
}

const badge = async (a: App, name: string): Promise<string | null> => {
  const mark = a.node(name).locator('.risk-mark text');
  return (await mark.count()) ? mark.textContent() : null;
};

async function buildRisks(a: App): Promise<void> {
  await a.page.click('#risks-toggle');
  await fit(a);
  await addRisk(a, 'Work A3', { title: 'Vendor delay', p: '4', i: '5', owner: LEE });
  await addRisk(a, 'Stream B', { title: 'Scope creep', p: '3', i: '3', owner: SAM });
  await addRisk(a, 'Pack C1', { title: 'Tool licences', p: '2', i: '2', owner: DANA });
  await addRisk(a, ROOT, { title: 'Budget cut', p: '1', i: '3', status: 'mitigated', owner: SAM });
  await addRisk(a, 'Work B2', { title: 'Old API', p: '5', i: '5', status: 'closed', owner: LEE });
  // the badge is the highest open score of the branch; mitigated and closed risks count for nothing
  const expected: [string, string | null][] = [[ROOT, '20'], ['Stream A', '20'], ['Pack A3', '20'], ['Work A3', '20'],
    ['Stream B', '9'], ['Pack B2', null], ['Work B2', null], ['Stream C', '4'], ['Pack C1', '4'], ['Work C2', null]];
  for (const [name, score] of expected) {
    eq(await badge(a, name), score, `risk badge of ${name}`);
  }
  eq((await a.page.$$('#risks .risk-row')).length, 5);
}

const outDir = mkdtempSync(join(tmpdir(), 'journey-'));
let saves = 0;

async function save(a: App): Promise<Record<string, unknown>> {
  const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#save')]);
  const path = join(outDir, `save-${++saves}.wbs.json`);
  await dl.saveAs(path);
  const text = readFileSync(path, 'utf8');
  parseFile(JSON.parse(text)); // the app's own reader accepts it
  const validate = new Ajv2020({ strict: true }).compile(wbsSchema());
  ok(validate(JSON.parse(text)), `the file breaks the JSON Schema: ${JSON.stringify(validate.errors)}`);
  return { path, ...(JSON.parse(text) as Record<string, unknown>) };
}

function checkSaved(file: Record<string, unknown>): void {
  const nodes = file['nodes'] as { responsible?: string }[];
  eq(file['version'], 3);
  eq(nodes.length, ALL.length);
  ok(nodes.every((n) => n.responsible), 'every node has a responsible in the file');
  const team = file['team'] as { id: string; name: string }[];
  eq(team.map((m) => m.name), [SAM, LEE, DANA]);
  const risks = file['risks'] as { owner: string }[];
  eq(risks.length, 5);
  ok(risks.every((r) => team.some((m) => m.id === r.owner)), 'a risk owner is not in the team');
}

async function reopen(go: () => Promise<App>, path: string): Promise<App> {
  const b = await go();
  const [chooser] = await Promise.all([b.page.waitForEvent('filechooser'), b.page.click('#open')]);
  await chooser.setFiles(path);
  await b.page.waitForFunction((n) => document.querySelectorAll('.node').length === n, ALL.length);
  await settle(b);
  return b;
}

// what a chart shows, as plain data: the label of every node, its responsible and its risk badge
// (sorted: the page does not keep the nodes in the same order)
async function snapshot(a: App): Promise<unknown> {
  return a.page.$$eval('.node', (g) => g.map((n) => [n.getAttribute('aria-label'),
    n.querySelector('.resp')?.childNodes[0]?.textContent ?? null,
    n.querySelector('.risk-mark text')?.textContent ?? null].map(String)).sort());
}

// name -> [actual, remaining] as typed in the activity's own unit; null: left to the app (remaining is worked out)
const EXECUTION: Record<string, [number, number | null]> = {
  'Work A1': [4, 0], // done, 1 pd under budget
  'Work A2': [3, 0], // done, on budget
  'Work A3': [11, 0], // done, 3 pd over budget
  'Work B1': [2, 0], // done, on budget
  'Work B2': [5, 0], // done, 1 pd under budget
  'Work B3': [2, 3], // going: 2 spent, 3 to go, so 1 pd over plan
  'Work B4': [20, 0], // done, 4 person-hours over budget
  'Work C1': [4, null], // going: remaining is worked out (10 - 4)
};

async function recordProgress(a: App): Promise<void> {
  await a.page.click('#view-progress');
  await fit(a);
  for (const [name, [actual, remaining]] of Object.entries(EXECUTION)) {
    await a.click(name);
    await a.page.click('.ctx button:text-is("Edit")');
    await a.page.fill('.popover input[name=actual]', String(actual));
    if (remaining !== null) {
      await a.page.fill('.popover input[name=remaining]', String(remaining));
    }
    await a.page.click('.popover button[type=submit]');
    await settle(a);
  }
}

// the Progress view must say, for every level, how much is spent, forecast and beyond the plan
async function checkExecution(a: App): Promise<void> {
  const expected: [string, string][] = [
    ['Work A1', '4 of 4 person-days, 100 percent, done, 1 person-day under plan'],
    ['Work A2', '3 of 3 person-days, 100 percent, done'],
    ['Work A3', '11 of 11 person-days, 100 percent, done, 3 person-days over plan'],
    ['Work B3', '2 of 5 person-days, 40 percent, in progress, 1 person-day over plan'],
    ['Work B2', '5 of 5 person-days, 100 percent, done, 1 person-day under plan'],
    ['Work B4', '20 of 20 person-hours, 100 percent, done, 4 person-hours over plan'],
    ['Work C1', '4 of 10 person-days, 40 percent, in progress'],
    ['Work C2', '0 of 24 person-hours, 0 percent, not started'],
    ['Stream A', '18 of 18 person-days, 100 percent, done, 3 person-days over plan, 1 person-day under plan'],
    ['Stream B', '11.5 of 14.5 person-days, 79 percent, in progress, 1.5 person-days over plan, '
      + '1 person-day under plan'],
    ['Stream C', '4 of 13 person-days, 30 percent, in progress'],
    [ROOT, '33.5 of 45.5 person-days, 73 percent, in progress, 4.5 person-days over plan, 2 person-days under plan'],
  ];
  for (const [name, text] of expected) {
    ok((await labelOf(a, name)).includes(text), `${name}: wanted "${text}", got "${await labelOf(a, name)}"`);
  }
  eq(await a.page.textContent('#progress-summary'), 'Project 73% · Forecast 45.5 pd · +4.5 over plan · −2 under plan');
}

// what the boxes of the activities show, in the Progress view: effort line and the marker beyond the plan
async function report(a: App): Promise<void> {
  const rows: string[] = [];
  for (const s of STREAMS) {
    for (const w of s.works) {
      const n = a.node(w.act);
      const line = await n.locator('.total').evaluate((e) => e.childNodes[0].textContent);
      const mark = n.locator('.over-text, .under-text');
      const over = (await mark.count()) ? await mark.textContent() : '';
      rows.push(`${w.act.padEnd(8)} plan ${String(w.effort).padStart(2)} ${w.unit}  box "${line}"  marker "${over}"`);
    }
  }
  if (process.env['VERBOSE']) {
    console.log(`\n${rows.join('\n')}\n`);
  }
}

// creates the PDF the dialog is set up for; -> its text
async function makePdf(a: App, name: string): Promise<string> {
  const [dl] = await Promise.all([a.page.waitForEvent('download', { timeout: 60000 }),
    a.page.click('.print-panel button[type=submit]')]);
  await a.page.waitForFunction(() => /^Created/.test(document.querySelector('.print-status')?.textContent ?? ''));
  ok(String(await a.page.textContent('.print-status')).includes('risk page'), 'no risk page in the PDF');
  const path = join(outDir, `${name}.pdf`);
  await dl.saveAs(path);
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- a test tool, poppler's pdftotext, found on the PATH
  return execFileSync('pdftotext', ['-layout', path, '-'], { encoding: 'utf8' });
}

async function printAll(a: App): Promise<void> {
  await a.page.click('#print');
  await a.page.check('.print-panel input[name=scope][value=whole]');
  const text = await makePdf(a, 'whole');
  const wanted = ['Progress · 73% · Forecast 45.5 pd · +4.5 over plan · −2 under plan', SAM, LEE, DANA,
    'Vendor delay', 'Scope creep', 'Tool licences', 'Budget cut', 'Old API', 'Work A3', 'Pack B4', 'Stream C'];
  for (const w of wanted) {
    ok(text.includes(w), `the PDF does not contain "${w}"`);
  }
  await a.page.click('.print-panel button:text-is("Close")');
}

async function printBranch(a: App): Promise<void> {
  await a.click('Stream B');
  await a.page.click('#print');
  await a.page.check('.print-panel input[name=scope][value=branch]');
  const text = await makePdf(a, 'branch');
  ok(text.includes('Scope creep') && text.includes('Pack B4'), 'the branch PDF lacks its own risk or nodes');
  ok(!text.includes('Vendor delay') && !text.includes('Pack A1'), 'the branch PDF holds another branch');
  await a.page.click('.print-panel button:text-is("Close")');
}

await t('JNY-01 a first-time user builds, staffs, risks, saves, reopens, executes and prints a WBS', async (go) => {
  try {
    const a = await go({ viewport: { width: 1900, height: 1000 }, init: noPicker });
    await buildStructure(a);
    await checkPlan(a);
    await buildTeam(a);
    await buildRisks(a);
    const first = await save(a);
    checkSaved(first);
    const before = await snapshot(a);
    await a.close();
    const again = (): Promise<App> => go({ viewport: { width: 1900, height: 1000 }, init: noPicker });
    const b = await reopen(again, String(first['path']));
    const after = await snapshot(b) as unknown[];
    const at = (before as unknown[]).findIndex((x, i) => JSON.stringify(x) !== JSON.stringify(after[i]));
    const was = before as unknown[];
    ok(at < 0 && after.length === was.length,
      `the reopened chart differs at node ${at}: ${JSON.stringify(was[at])} became ${JSON.stringify(after[at])}`);
    await recordProgress(b);
    await checkExecution(b);
    await report(b);
    const second = await save(b);
    ok(JSON.stringify(second['nodes']).includes('"actual"'), 'the progress is not in the saved file');
    await printAll(b);
    await printBranch(b);
    eq(b.errors, [], 'console errors');
  }
  finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});

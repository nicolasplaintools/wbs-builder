import { FileError, parseFile, toJson } from './io/file.js';
import { parseOutline } from './io/outline.js';
import { createAutosave, idbStore } from './io/autosave.js';
import { SAMPLE_OUTLINE } from './io/sample.js';
import { demoTree } from './io/demo.js';
import { NEW_ELEMENT_NAME, addChildActivity, addChildElement, deleteNode, editNode, pasteAsChild, reorder } from './model/actions.js';
import { History, move, setSettings } from './model/commands.js';
import type { Viewport } from './view/viewport.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from './model/levels.js';
import { ModelError, canAddActivity, canAddElement, createTree, element, node, parentOf, setCollapsed, type Tree, type Unit } from './model/tree.js';
import { createBar } from './view/bar.js';
import { createChart, createMeasurer } from './view/chart.js';
import { navigate } from './view/nav.js';
import { createOverlays } from './view/overlays.js';
import { createPrintPanel } from './view/print-panel.js';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const root = document.documentElement;

// ---- theme ----
// the remembered choice is applied before first paint by theme-init.js
$('theme-toggle').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', root.dataset.theme); } catch {}
});

// ---- phone menu ----
const more = $('more');
const setMenu = (open: boolean): void => { more.classList.toggle('open', open); $('menu-toggle').setAttribute('aria-expanded', String(open)); };
$('menu-toggle').addEventListener('click', () => setMenu(!more.classList.contains('open')));
more.addEventListener('click', (e) => {
  const b = (e.target as Element).closest('button');
  if (b && ['new', 'open', 'save', 'sample', 'print', 'settings', 'fit'].includes(b.id)) setMenu(false);
});

// ---- state ----
let tree: Tree;
let history: History;
let showActivities = true;
let dirty = false; // changed since the last save to a file
let fileHandle: FileSystemFileHandleLike | null = null; // File System Access handle for write-back, where supported
const measureText = createMeasurer();
const bar = createBar($('message'));

const autosave = (() => {
  try {
    return createAutosave(idbStore(), {
      onSaved: (d) => { $('saved').textContent = `Saved in this browser ${d.toTimeString().slice(0, 5)}`; },
      onError: () => { $('saved').textContent = 'Not saved in this browser — save to a file'; },
    });
  } catch {
    return null;
  }
})();

function setDirty(v: boolean): void {
  dirty = v;
  $('dirty').textContent = v ? '● Unsaved file changes' : '';
}

const chart = createChart($('canvas'), {
  measureText,
  onViewport: (vp) => { $('zoom-reset').textContent = `${Math.round(vp.scale * 100)}%`; styleGrid(vp); },
  onToggleCollapse: (id) => { setCollapsed(tree, id, !element(tree, id).collapsed); changed(); },
  onActivate: (id) => { if (!printPanel.isOpen) overlays.openForm(id); }, // the print dialog is the only thing to act on
  onDrop: (id, target) => attempt(() => {
    history.execute(move(id, target.parentId, target.index));
    chart.select(id);
  }),
  onRefused: (reason) => bar.message(reason, true),
});

function styleGrid(vp: Viewport): void {
  const c = $('canvas').style;
  const step = 14 * vp.scale;
  c.backgroundSize = `${step}px ${step}px`;
  c.backgroundPosition = `${vp.tx}px ${vp.ty}px`;
}

// A project with no elements yet: say what to do next instead of showing a lone box.
const empty = document.createElement('div');
empty.className = 'empty';
empty.hidden = true;
empty.innerHTML = '<strong>Start your breakdown</strong><span>Select a box, then choose <em>+ Package</em> or <em>+ Activity</em> (or press Insert). Double-click a name to rename it.</span><span>Or load the <em>Sample</em> from the menu to see a finished example.</span>';
$('canvas').append(empty);

function render() {
  const kids = element(tree, tree.rootId).children;
  const untouched = kids.length === 0 || (kids.length === 1 && node(tree, kids[0]!).name === NEW_ELEMENT_NAME && element(tree, kids[0]!).children.length === 0);
  empty.hidden = !untouched;
  chart.setTree(tree, { showActivities });
  // a selection hidden by a collapse (or by Show activities off) moves to its nearest visible ancestor
  if (chart.selected && !chart.layout?.nodes.has(chart.selected)) {
    let p = parentOf(tree, chart.selected);
    while (p && !chart.layout!.nodes.has(p)) p = parentOf(tree, p);
    chart.select(p ?? null, { scrollIntoView: false });
  }
  $('levels').textContent = `Levels ${visibleDepth(tree)} of ${maxDepth(tree)}`;
  $<HTMLButtonElement>('undo').disabled = !history.canUndo;
  $<HTMLButtonElement>('redo').disabled = !history.canRedo;
  if (printPanel.isOpen) printPanel.refresh();
}

// Two tabs on one stored project: the last write wins, nothing is merged. A tab that finds the project open
// elsewhere shows a banner and does not autosave until "Use this tab" is pressed; that tab then asks the others to step aside.
const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('wbs-builder') : null;
let activeTab = true;
const setActiveTab = (on: boolean): void => { activeTab = on; $('tab-banner').hidden = on; };
if (tabs) {
  let starting = true;
  setTimeout(() => { starting = false; }, 600);
  tabs.onmessage = (e) => {
    if (e.data === 'hello' && activeTab) tabs.postMessage('here');
    else if (e.data === 'here' && starting) setActiveTab(false);
    else if (e.data === 'claim') setActiveTab(false);
  };
  $('use-tab').addEventListener('click', () => { setActiveTab(true); tabs.postMessage('claim'); autosave?.schedule(tree); });
  tabs.postMessage('hello');
}

function changed() {
  render();
  if (activeTab) autosave?.schedule(tree);
}

function setTree(next: Tree, { fit = true, clean = true } = {}): void {
  tree = next;
  history = new History(tree);
  history.onChange(() => { setDirty(true); changed(); });
  if (clean) setDirty(false);
  render();
  if (fit) chart.fit();
}

// runs an edit; a refused edit shows its reason in the bar and changes nothing
function attempt<T>(fn: () => T): T | undefined {
  try {
    bar.clear();
    return fn();
  } catch (e) {
    if (!(e instanceof ModelError)) throw e;
    bar.message(e.message, true);
  }
}

// ---- editing ----
const overlays = createOverlays($('canvas'), chart, {
  getTree: () => tree,
  onAddElement: (id) => addAndEdit(addChildElement, id),
  onAddActivity: (id) => addAndEdit(addChildActivity, id),
  onApply: (id, fields) => attempt(() => editNode(history, id, fields)),
  onDiscardNew: (id) => { // a node added and then cancelled leaves nothing behind, not even an undo step
    const parent = parentOf(tree, id);
    if (history.undoStack.at(-1)?.id !== id || !history.discardLast()) return;
    if (parent) chart.select(parent);
  },
  onDelete: (id) => attempt(() => chart.select(deleteNode(history, id))),
  onPrintBranch: () => printPanel.open({ scope: 'branch' }),
  isBarSuppressed: () => printPanel.isOpen, // the print dialog is the only thing to act on
});

const printPanel = createPrintPanel($('canvas'), {
  chart,
  getContext: () => ({ tree, selected: chart.selected, measureText, projectName: node(tree, tree.rootId).name }),
});
$('print').addEventListener('click', () => printPanel.open({ scope: 'whole' }));

function addAndEdit(add: (h: History, parentId: string) => string, parentId: string): void {
  const id = attempt(() => add(history, parentId));
  if (!id) return;
  if (add === addChildActivity && !showActivities) { showActivities = true; $<HTMLInputElement>('show-activities').checked = true; render(); } // never an invisible new node
  chart.select(id);
  overlays.openForm(id, { fresh: true }); // the default name is selected, so typing replaces it
}

// Ctrl/Cmd + and - zoom the chart while it has focus; browser zoom stays in the browser menu
chart.svg.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (e.key === '+' || e.key === '=') chart.zoomBy(1.25);
  else if (e.key === '-' || e.key === '_') chart.zoomBy(0.8);
  else if (e.key === '0') chart.zoomTo(1);
  else return;
  e.preventDefault();
});

chart.svg.addEventListener('keydown', (e) => {
  const id = chart.selected;
  if (!id || overlays.busy) return;
  const mod = e.ctrlKey || e.metaKey;
  const key = e.key;
  if (printPanel.isOpen && (mod || e.altKey || !/^(Arrow(Up|Down|Left|Right)|Home)$/.test(key))) return; // only moving the selection, to pick a branch

  if (mod && !e.altKey && key.toLowerCase() === 'x' && id !== tree.rootId) { // cut: dimmed until pasted
    chart.setCut(id);
    bar.message('Cut. Select the new parent and press Ctrl/Cmd+V.');
  } else if (mod && !e.altKey && key.toLowerCase() === 'v' && chart.cutId) { // paste as the last child
    const cut = chart.cutId;
    attempt(() => {
      setCollapsed(tree, id, false);
      pasteAsChild(history, cut, id);
      chart.setCut(null);
      chart.select(cut);
    });
  } else if (mod) {
    return;
  } else if (e.altKey && /^Arrow(Up|Left)$/.test(key)) { // reorder among siblings
    attempt(() => reorder(history, id, -1));
  } else if (e.altKey && /^Arrow(Down|Right)$/.test(key)) {
    attempt(() => reorder(history, id, 1));
  } else if (e.altKey) {
    return;
  } else if (/^(Arrow(Up|Down|Left|Right)|Home)$/.test(key)) { // move the selection through the tree
    const step = navigate(tree, chart.layout!, id, key);
    if (step && 'select' in step) chart.select(step.select);
    else if (step) { setCollapsed(tree, step.expand, false); changed(); }
  } else if (key === 'F2' || key === 'Enter') overlays.openForm(id);
  else if ((key === 'Delete' || key === 'Backspace') && id !== tree.rootId) overlays.openConfirm(id);
  else if (key === 'Insert') {
    if (e.shiftKey ? canAddActivity(tree, id) : canAddElement(tree, id)) addAndEdit(e.shiftKey ? addChildActivity : addChildElement, id);
    else if (!e.shiftKey && canAddActivity(tree, id)) addAndEdit(addChildActivity, id);
  } else if (key === 'Escape') {
    if (chart.cutId) { chart.setCut(null); bar.clear(); } else chart.select(null);
  } else return;
  e.preventDefault();
});

function undo() { if (!printPanel.isOpen && history.undo()) bar.clear(); }
function redo() { if (!printPanel.isOpen && history.redo()) bar.clear(); }
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName)) return; // let fields undo their own text
  const key = e.key.toLowerCase();
  if (key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
  else if (key === 'y') { e.preventDefault(); redo(); }
});

$('settings').addEventListener('click', () => {
  bar.ask({
    text: 'Project settings:',
    fields: [
      { name: 'hours', label: 'Hours per person-day', type: 'number', value: tree.settings.hoursPerDay, min: '0.5', step: '0.5' },
      { name: 'unit', label: 'Show totals in', options: [['pd', 'person-days'], ['ph', 'person-hours']], value: tree.settings.displayUnit },
    ],
    actions: [
      { label: 'Apply', run: ({ hours, unit }) => attempt(() => history.execute(setSettings({ hoursPerDay: Number(hours), displayUnit: unit as Unit }))) },
      { label: 'Cancel' },
    ],
  });
});

// ---- files ----
function loadText(text: string, name = ''): boolean {
  if (text.includes('\u0000')) { bar.message('This is not a WBS file or a text outline.', true); return false; }
  const isJson = /\.json$/i.test(name) || text.trimStart().startsWith('{');
  try {
    if (isJson) setTree(parseFile(text));
    else {
      const { tree: parsed, errors } = parseOutline(text);
      if (!parsed) {
        const shown = errors.slice(0, 8).map((e) => `Line ${e.line}: ${e.message}`);
        if (errors.length > 8) shown.push(`…and ${errors.length - 8} more`);
        bar.message(shown.join('\n'), true);
        return false;
      }
      setTree(parsed);
    }
    bar.clear();
    return true;
  } catch (e) {
    if (!(e instanceof FileError)) throw e;
    bar.message(e.message, true);
    return false;
  }
}

// replacing the project with unsaved file changes asks first, inline
function guard(action: () => unknown): void {
  if (!dirty) { void action(); return; }
  bar.ask({ text: 'This replaces the project, which has unsaved file changes.', actions: [{ label: 'Replace', run: () => void action() }, { label: 'Cancel' }] });
}

$('new').addEventListener('click', () => guard(() => {
  bar.ask({
    text: 'New WBS:',
    fields: [{ name: 'name', label: 'Project name', value: '' }],
    actions: [
      { label: 'Create', run: ({ name }) => { fileHandle = null; setTree(createTree(name.trim() || 'Project')); setDirty(true); } },
      { label: 'Cancel' },
    ],
  });
}));

$('open').addEventListener('click', () => guard(async () => {
  if (window.showOpenFilePicker) {
    try {
      const [handle] = await window.showOpenFilePicker!({ types: [{ description: 'WBS or outline', accept: { 'application/json': ['.json'], 'text/plain': ['.txt', '.md'] } }] });
      const file = await handle.getFile();
      if (loadText(await file.text(), file.name)) fileHandle = /\.json$/i.test(file.name) ? handle : null;
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  $('file').click();
}));
$('file').addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f && loadText(await f.text(), f.name)) fileHandle = null;
  input.value = '';
});
$('sample').addEventListener('click', () => guard(() => { fileHandle = null; loadText(SAMPLE_OUTLINE); }));

async function save() {
  const text = toJson(tree);
  const fileName = `${node(tree, tree.rootId).name.replace(/[^\w.-]+/g, '-')}.wbs.json`;
  if (window.showSaveFilePicker) {
    try {
      fileHandle ??= await window.showSaveFilePicker!({ suggestedName: fileName, types: [{ description: 'WBS file', accept: { 'application/json': ['.json'] } }] });
      const w = await fileHandle.createWritable();
      await w.write(text);
      await w.close();
      setDirty(false);
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      fileHandle = null; // fall back to a download
    }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: fileName });
  a.click();
  URL.revokeObjectURL(a.href);
  setDirty(false);
}
$('save').addEventListener('click', save);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 's') { e.preventDefault(); save(); }
  else if (key === 'p') { e.preventDefault(); printPanel.open({ scope: 'whole' }); } // the app's own print dialog, never the browser's
});
// the debounce must not lose an edit made just before the tab closes or reloads
const flushNow = () => { if (activeTab) { autosave?.parkSync(); autosave?.flush(); } };
window.addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushNow(); });
// leaving needs no confirmation (autosave keeps the data), except while a name or effort edit is still open
window.addEventListener('beforeunload', (e) => {
  if (overlays.editing) { e.preventDefault(); e.returnValue = ''; }
});

const canvas = $('canvas');
canvas.addEventListener('dragover', (e) => { e.preventDefault(); canvas.classList.add('dragover'); });
canvas.addEventListener('dragleave', () => canvas.classList.remove('dragover'));
canvas.addEventListener('drop', (e) => {
  e.preventDefault();
  canvas.classList.remove('dragover');
  const f = e.dataTransfer?.files[0];
  if (!f) return;
  if (!/\.(json|txt|md|wbs)$/i.test(f.name) && !/^text\//.test(f.type)) return bar.message(`“${f.name}” is not a WBS file or a text outline.`, true);
  guard(async () => { if (loadText(await f.text(), f.name)) fileHandle = null; });
});

// ---- toolbar ----
$('zoom-in').addEventListener('click', () => chart.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => chart.zoomBy(0.8));
$('zoom-reset').addEventListener('click', () => chart.zoomTo(1));
$('fit').addEventListener('click', () => chart.fit());
$('collapse').addEventListener('click', () => { collapseOneLevel(tree); changed(); });
$('expand').addEventListener('click', () => { expandOneLevel(tree); changed(); });
$('show-activities').addEventListener('change', (e) => { showActivities = (e.target as HTMLInputElement).checked; render(); });

// ---- start ----

// Neither fonts nor IndexedDB may keep the app blank: give up waiting after a moment.
const within = <T>(promise: T | Promise<T>, ms: number): Promise<T | null> => Promise.race([Promise.resolve(promise), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

(async () => {
  const fontsReady = Promise.all(['400', '600'].map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans Condensed"`))).catch(() => {});
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo > 0) setTree(demoTree(demo));
  else {
    const restored = await within(autosave?.restore().catch(() => null), 1500);
    if (restored) {
      setTree(restored.tree);
      $('saved').textContent = `Restored from this browser ${restored.savedAt.toTimeString().slice(0, 5)}`;
    } else {
      loadText(SAMPLE_OUTLINE);
    }
  }
  // names wrap with the real font once it is loaded
  fontsReady.then(() => { if (tree) { render(); if (!chart.touched) chart.fit(); } });
})();

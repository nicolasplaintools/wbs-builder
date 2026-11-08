import { createAutosave, idbStore } from './io/autosave.js';
import { SAMPLE_OUTLINE } from './io/sample.js';
import { demoTree } from './io/demo.js';
import { NEW_ELEMENT_NAME, addChildActivity, addChildElement, deleteNode, editNode, pasteAsChild,
  reorder } from './model/actions.js';
import { History, move, setSettings } from './model/commands.js';
import { clearProgress, markDone, reopen } from './model/progress-commands.js';
import type { Viewport } from './view/viewport.js';
import { collapseOneLevel, expandOneLevel, maxDepth, visibleDepth } from './model/levels.js';
import { ModelError, canAddActivity, canAddElement, element, node, parentOf, setCollapsed, setView,
  type Tree } from './model/tree.js';
import { createFileActions } from './file-actions.js';
import { initShell } from './shell.js';
import { watchOtherTabs } from './tabs.js';
import { createBar } from './view/bar.js';
import { byId } from './view/dom.js';
import { createChart } from './view/chart.js';
import { createMeasurer } from './view/chart-node.js';
import { navigate } from './view/nav.js';
import { createOverlays } from './view/overlays.js';
import { createPrintPanel } from './view/print-panel.js';
import { createSettingsPanel } from './view/settings-panel.js';
import { isDone, progressOf } from './model/progress.js';
import { summaryText } from './view/progress-format.js';
import { fmtEffort } from './view/format.js';

const $ = byId;
initShell();

// ---- state ----
let tree: Tree;
let history: History;
let showActivities = true;
let dirty = false; // changed since the last save to a file
const measureText = createMeasurer();
const bar = createBar($('message'));

const autosave = (() => {
  try {
    return createAutosave(idbStore(), {
      onSaved: (d) => { $('saved').textContent = `Saved in this browser ${d.toTimeString().slice(0, 5)}`; },
      onError: () => { $('saved').textContent = 'Not saved in this browser — save to a file'; },
    });
  }
  catch {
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
  // the print dialog is the only thing to act on
  onActivate: (id) => { if (!printPanel.isOpen) { overlays.openForm(id); } },
  onDrop: (id, target) => attempt(() => {
    history.execute(move(id, target.parentId, target.index));
    // dropped into a collapsed node it is hidden: the selection stays on that node
    chart.select(chart.layout?.nodes.has(id) ? id : target.parentId);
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
empty.innerHTML = '<strong>Start your breakdown</strong>'
  + '<span>Select a box, then choose <em>+ Package</em> or <em>+ Activity</em> (or press Insert). '
  + 'Double-click a name to rename it.</span>';
$('canvas').append(empty);

function render() {
  const kids = element(tree, tree.rootId).children;
  const untouched = kids.length === 0
    || (kids.length === 1 && node(tree, kids[0]).name === NEW_ELEMENT_NAME
      && element(tree, kids[0]).children.length === 0);
  empty.hidden = !untouched;
  chart.setTree(tree, { showActivities });
  // a selection hidden by a collapse (or by Show activities off) moves to its nearest visible ancestor
  if (chart.selected && !chart.layout?.nodes.has(chart.selected)) {
    let p = parentOf(tree, chart.selected);
    while (p && !chart.layout!.nodes.has(p)) { p = parentOf(tree, p); }
    chart.select(p ?? null, { scrollIntoView: false });
  }
  $('levels').textContent = `Levels ${visibleDepth(tree)} of ${maxDepth(tree)}`;
  $<HTMLButtonElement>('undo').disabled = !history.canUndo;
  $<HTMLButtonElement>('redo').disabled = !history.canRedo;
  if (printPanel.isOpen) { printPanel.refresh(); }
  if (settingsPanel.isOpen) { settingsPanel.refresh(); }
  const progress = tree.view === 'progress';
  $('view-plan').setAttribute('aria-pressed', String(!progress));
  $('view-progress').setAttribute('aria-pressed', String(progress));
  $('progress-summary').textContent = progress
    ? summaryText(progressOf(tree).get(tree.rootId)!, tree.settings.displayUnit, tree.settings.hoursPerDay) : '';
}

const otherTabs = watchOtherTabs({ onUse: () => autosave?.schedule(tree) });

function changed() {
  render();
  if (otherTabs.active) { autosave?.schedule(tree); }
}

function setTree(next: Tree, { fit = true, clean = true } = {}): void {
  tree = next;
  history = new History(tree);
  history.onChange(() => { setDirty(true); changed(); });
  if (clean) { setDirty(false); }
  render();
  if (fit) { chart.fit(); }
}

// runs an edit; a refused edit shows its reason in the bar and changes nothing
function attempt<T>(fn: () => T): T | undefined {
  try {
    bar.clear();
    return fn();
  }
  catch (e) {
    if (!(e instanceof ModelError)) { throw e; }
    bar.message(e.message, true);
  }
}

// ---- editing ----
const overlays = createOverlays($('canvas'), chart, {
  getTree: () => tree,
  onAddElement: (id) => addAndEdit(addChildElement, id),
  onAddActivity: (id) => addAndEdit(addChildActivity, id),
  onApply: (id, fields) => attempt(() => editNode(history, id, fields)),
  onMarkDone: (id) => markNodeDone(id),
  onReopen: (id) => { attempt(() => history.execute(reopen(id))); chart.focus(); },
  onClearProgress: (id) => attempt(() => history.execute(clearProgress(id))),
  onDiscardNew: (id) => { // a node added and then cancelled leaves nothing behind, not even an undo step
    const parent = parentOf(tree, id);
    if (history.undoStack.at(-1)?.id !== id || !history.discardLast()) { return; }
    if (parent) { chart.select(parent); }
  },
  onDelete: (id) => attempt(() => chart.select(deleteNode(history, id))),
  onPrintBranch: () => printPanel.open({ scope: 'branch' }),
  isBarSuppressed: () => printPanel.isOpen, // the print dialog is the only thing to act on
});

// an activity with nothing recorded takes its planned effort as actual: said in one line, with a way back
function markNodeDone(id: string): void {
  const n = node(tree, id);
  const assumed = n.type === 'activity' && !n.actual && n.remaining?.value !== 0 ? n.effort : null;
  if (attempt(() => history.execute(markDone(id))) && assumed) {
    bar.ask({ text: `Actual set to planned ${fmtEffort(assumed)}.`,
      actions: [{ label: 'Undo', run: () => { history.undo(); } }, { label: 'Dismiss' }] });
  }
  chart.focus();
}

const printPanel = createPrintPanel($('canvas'), {
  chart,
  getContext: () => ({ tree, selected: chart.selected, measureText, projectName: node(tree, tree.rootId).name }),
});
$('print').addEventListener('click', () => printPanel.open({ scope: 'whole' }));

function addAndEdit(add: (h: History, parentId: string) => string, parentId: string): void {
  const id = attempt(() => add(history, parentId));
  if (!id) { return; }
  if (add === addChildActivity && !showActivities) {
    showActivities = true;
    $<HTMLInputElement>('show-activities').checked = true;
    render();
  }// never an invisible new node
  chart.select(id);
  overlays.openForm(id, { fresh: true }); // the default name is selected, so typing replaces it
}

// Ctrl/Cmd + and - zoom the chart while it has focus; browser zoom stays in the browser menu
chart.svg.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
  if (e.key === '+' || e.key === '=') {
    chart.zoomBy(1.25);
  }
  else if (e.key === '-' || e.key === '_') { chart.zoomBy(0.8); }
  else if (e.key === '0') { chart.zoomTo(1); }
  else {
    return;
  }
  e.preventDefault();
});

const SELECTION_KEY = /^(Arrow(Up|Down|Left|Right)|Home)$/;

// Ctrl/Cmd+X and +V: cut a node (dimmed until pasted) and paste it as the last child of the selection
function onModKey(key: string, id: string): boolean {
  const k = key.toLowerCase();
  if (k === 'x' && id !== tree.rootId) {
    chart.setCut(id);
    bar.message('Cut. Select the new parent and press Ctrl/Cmd+V.');
    return true;
  }
  const cut = chart.cutId;
  if (k === 'v' && cut) {
    attempt(() => {
      setCollapsed(tree, id, false);
      pasteAsChild(history, cut, id);
      chart.setCut(null);
      chart.select(cut);
    });
    return true;
  }
  return false;
}

// Alt+arrows reorder the node among its siblings
function onAltKey(key: string, id: string): boolean {
  if (/^Arrow(Up|Left)$/.test(key)) {
    attempt(() => reorder(history, id, -1));
  }
  else if (/^Arrow(Down|Right)$/.test(key)) { attempt(() => reorder(history, id, 1)); }
  else {
    return false;
  }
  return true;
}

function onInsertKey(shift: boolean, id: string): void {
  if (shift ? canAddActivity(tree, id) : canAddElement(tree, id)) {
    addAndEdit(shift ? addChildActivity : addChildElement, id);
  }
  else if (!shift && canAddActivity(tree, id)) { addAndEdit(addChildActivity, id); }
}

function onMarkDoneKey(id: string): void {
  const n = node(tree, id);
  if (n.type === 'activity' && isDone(n)) {
    attempt(() => history.execute(reopen(id)));
  }
  else {
    overlays.openMarkDone(id);
  }
}

function onPlainKey(e: KeyboardEvent, id: string): boolean {
  const key = e.key;
  if (SELECTION_KEY.test(key)) { // move the selection through the tree
    const step = navigate(tree, chart.layout!, id, key);
    if (step && 'select' in step) {
      chart.select(step.select);
    }
    else if (step) {
      setCollapsed(tree, step.expand, false); changed();
    }
  }
  else if (key === 'F2' || key === 'Enter') { overlays.openForm(id); }
  else if ((key === 'd' || key === 'D') && tree.view === 'progress') { onMarkDoneKey(id); }
  else if ((key === 'Delete' || key === 'Backspace') && id !== tree.rootId) { overlays.openConfirm(id); }
  else if (key === 'Insert') { onInsertKey(e.shiftKey, id); }
  else if (key === 'Escape') {
    if (chart.cutId) { chart.setCut(null); bar.clear(); }
    else { chart.select(null); }
  }
  else { return false; }
  return true;
}

chart.svg.addEventListener('keydown', (e) => {
  const id = chart.selected;
  if (!id || overlays.busy) { return; }
  const mod = e.ctrlKey || e.metaKey;
  // with the print dialog open, only moving the selection (to pick a branch) is left
  if (printPanel.isOpen && (mod || e.altKey || !SELECTION_KEY.test(e.key))) { return; }

  let handled: boolean;
  if (mod) {
    handled = !e.altKey && onModKey(e.key, id);
  }
  else if (e.altKey) { handled = onAltKey(e.key, id); }
  else {
    handled = onPlainKey(e, id);
  }
  if (handled) { e.preventDefault(); }
});

function undo() { if (!printPanel.isOpen && history.undo()) { bar.clear(); } }
function redo() { if (!printPanel.isOpen && history.redo()) { bar.clear(); } }
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName)) { return; } // let fields undo their own text
  const key = e.key.toLowerCase();
  if (key === 'z') {
    e.preventDefault();
    if (e.shiftKey) { redo(); }
    else { undo(); }
  }
  else if (key === 'y') {
    e.preventDefault();
    redo();
  }
});

const settingsPanel = createSettingsPanel($('side'), $('settings'), {
  get: () => tree.settings,
  apply: (patch) => attempt(() => history.execute(setSettings(patch))),
});

// the view is saved with the project but is not an undo step
for (const view of ['plan', 'progress'] as const) {
  $(`view-${view}`).addEventListener('click', () => {
    if (tree.view === view) { return; }
    setView(tree, view);
    setDirty(true);
    changed();
  });
}

const files = createFileActions({ bar, getTree: () => tree, setTree, isDirty: () => dirty, setDirty });
document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) { return; }
  const key = e.key.toLowerCase();
  if (key === 's') { e.preventDefault(); void files.save(); }
  // the app's own print dialog, never the browser's
  else if (key === 'p') { e.preventDefault(); printPanel.open({ scope: 'whole' }); }
});
// the debounce must not lose an edit made just before the tab closes or reloads
const flushNow = () => { if (otherTabs.active) { autosave?.parkSync(); void autosave?.flush(); } };
window.addEventListener('pagehide', flushNow);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { flushNow(); } });
// leaving needs no confirmation (autosave keeps the data), except while a name or effort edit is still open
window.addEventListener('beforeunload', (e) => {
  if (overlays.editing) { e.preventDefault(); e.returnValue = ''; }
});

// ---- toolbar ----
$('zoom-in').addEventListener('click', () => chart.zoomBy(1.25));
$('zoom-out').addEventListener('click', () => chart.zoomBy(0.8));
$('zoom-reset').addEventListener('click', () => chart.zoomTo(1));
$('fit').addEventListener('click', () => chart.fit());
$('collapse').addEventListener('click', () => { collapseOneLevel(tree); changed(); });
$('expand').addEventListener('click', () => { expandOneLevel(tree); changed(); });
$('show-activities').addEventListener('change', (e) => {
  showActivities = (e.target as HTMLInputElement).checked;
  render();
});

// ---- start ----

// Neither fonts nor IndexedDB may keep the app blank: give up waiting after a moment.
const within = <T>(promise: T | Promise<T>,
  ms: number): Promise<T | null> => Promise.race([Promise.resolve(promise),
    new Promise<null>((r) => setTimeout(() => r(null), ms))]);

void (async () => {
  const fontsReady = Promise.all(['400',
    '600'].map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans Condensed"`))).catch(() => {});
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo > 0) { setTree(demoTree(demo)); }
  else {
    const restoring = autosave?.restore().catch(() => null);
    const restored = await within(restoring, 3000);
    const show = (r: NonNullable<typeof restored>): void => {
      setTree(r.tree);
      $('saved').textContent = `Restored from this browser ${r.savedAt.toTimeString().slice(0, 5)}`;
    };
    if (restored) { show(restored); }
    else {
      files.loadText(SAMPLE_OUTLINE);
      // a slow store (a busy or throttled machine) must not cost the saved project: when it answers late and nothing
      // was edited meanwhile, it replaces the sample
      void restoring?.then((late) => { if (late && !history.canUndo && !dirty) { show(late); } });
    }
  }
  // names wrap with the real font once it is loaded
  void fontsReady.then(() => { if (tree) { render(); if (!chart.touched) { chart.fit(); } } });
})();

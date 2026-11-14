// Keyboard shortcuts: zoom, the chart's keys (select, reorder, cut and paste, edit, delete, insert), undo and redo,
// save and print.
import { addChildActivity, addChildElement, pasteAsChild, reorder } from '../model/actions.js';
import { isDone } from '../model/progress.js';
import { reopen } from '../model/progress-commands.js';
import { canAddActivity, canAddElement, node, setCollapsed } from '../model/tree.js';
import { navigate } from '../view/nav.js';
import type { App } from './app.js';

const SELECTION_KEY = /^(Arrow(Up|Down|Left|Right)|Home)$/;

// Ctrl/Cmd + and - zoom the chart while it has focus; browser zoom stays in the browser menu
function zoomKeys(app: App, e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return;
  }
  if (e.key === '+' || e.key === '=') {
    app.chart.zoomBy(1.25);
  }
  else if (e.key === '-' || e.key === '_') {
    app.chart.zoomBy(0.8);
  }
  else if (e.key === '0') {
    app.chart.zoomTo(1);
  }
  else {
    return;
  }
  e.preventDefault();
}

// Ctrl/Cmd+X and +V: cut a node (dimmed until pasted) and paste it as the last child of the selection
function onModKey(app: App, key: string, id: string): boolean {
  const { chart, tree } = app;
  const k = key.toLowerCase();
  if (k === 'x' && id !== tree.rootId) {
    chart.setCut(id);
    app.bar.message('Cut. Select the new parent and press Ctrl/Cmd+V.');
    return true;
  }
  const cut = chart.cutId;
  if (k === 'v' && cut) {
    app.attempt(() => {
      setCollapsed(tree, id, false);
      pasteAsChild(app.history, cut, id);
      chart.setCut(null);
      chart.select(cut);
    });
    return true;
  }
  return false;
}

// Alt+arrows reorder the node among its siblings
function onAltKey(app: App, key: string, id: string): boolean {
  if (/^Arrow(Up|Left)$/.test(key)) {
    app.attempt(() => reorder(app.history, id, -1));
  }
  else if (/^Arrow(Down|Right)$/.test(key)) {
    app.attempt(() => reorder(app.history, id, 1));
  }
  else {
    return false;
  }
  return true;
}

function onInsertKey(app: App, shift: boolean, id: string): void {
  const { tree } = app;
  if (shift ? canAddActivity(tree, id) : canAddElement(tree, id)) {
    app.addAndEdit(shift ? addChildActivity : addChildElement, id);
  }
  else if (!shift && canAddActivity(tree, id)) {
    app.addAndEdit(addChildActivity, id);
  }
}

function onMarkDoneKey(app: App, id: string): void {
  const n = node(app.tree, id);
  if (n.type === 'activity' && isDone(n)) {
    app.attempt(() => app.history.execute(reopen(id)));
  }
  else {
    app.overlays.openMarkDone(id);
  }
}

// moving the selection through the tree, expanding a collapsed node on the way down
function onSelectionKey(app: App, key: string, id: string): void {
  const step = navigate(app.tree, app.chart.layout!, id, key);
  if (step && 'select' in step) {
    app.chart.select(step.select);
  }
  else if (step) {
    setCollapsed(app.tree, step.expand, false);
    app.changed();
  }
}

function onPlainKey(app: App, e: KeyboardEvent, id: string): boolean {
  const { chart, overlays, tree } = app;
  const key = e.key;
  if (SELECTION_KEY.test(key)) {
    onSelectionKey(app, key, id);
  }
  else if (key === 'F2' || key === 'Enter') {
    overlays.openForm(id);
  }
  else if ((key === 'd' || key === 'D') && tree.view === 'progress') {
    onMarkDoneKey(app, id);
  }
  else if ((key === 'Delete' || key === 'Backspace') && id !== tree.rootId) {
    overlays.openConfirm(id);
  }
  else if (key === 'Insert') {
    onInsertKey(app, e.shiftKey, id);
  }
  else if (key === 'Escape') {
    if (chart.cutId) {
      chart.setCut(null);
      app.bar.clear();
    }
    else {
      chart.select(null);
    }
  }
  else {
    return false;
  }
  return true;
}

function chartKeys(app: App, e: KeyboardEvent): void {
  const id = app.chart.selected;
  if (!id || app.overlays.busy) {
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  // with the print dialog open, only moving the selection (to pick a branch) is left
  if (app.printPanel.isOpen && (mod || e.altKey || !SELECTION_KEY.test(e.key))) {
    return;
  }

  let handled: boolean;
  if (mod) {
    handled = !e.altKey && onModKey(app, e.key, id);
  }
  else if (e.altKey) {
    handled = onAltKey(app, e.key, id);
  }
  else {
    handled = onPlainKey(app, e, id);
  }
  if (handled) {
    e.preventDefault();
  }
}

function undoRedoKeys(app: App, e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return;
  }
  if (/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as Element).tagName)) {
    return;
  } // let fields undo their own text
  const key = e.key.toLowerCase();
  if (key === 'z') {
    e.preventDefault();
    if (e.shiftKey) {
      app.redo();
    }
    else {
      app.undo();
    }
  }
  else if (key === 'y') {
    e.preventDefault();
    app.redo();
  }
}

function fileKeys(app: App, e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return;
  }
  const key = e.key.toLowerCase();
  if (key === 's') {
    e.preventDefault();
    void app.files.save();
  }
  // the app's own print dialog, never the browser's
  else if (key === 'p') {
    e.preventDefault();
    app.printPanel.open({ scope: 'whole' });
  }
}

export function installKeyboard(app: App): void {
  app.chart.svg.addEventListener('keydown', (e) => zoomKeys(app, e));
  app.chart.svg.addEventListener('keydown', (e) => chartKeys(app, e));
  document.addEventListener('keydown', (e) => undoRedoKeys(app, e));
  document.addEventListener('keydown', (e) => fileKeys(app, e));
}

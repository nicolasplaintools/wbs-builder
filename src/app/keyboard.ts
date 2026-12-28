// Keyboard shortcuts: zoom, the chart's keys (select, reorder, cut and paste, edit, delete, insert), undo and redo,
// save and print.
import { addChildActivity, addChildElement, pasteAsChild, reorder } from '../model/edit-commands/actions.js';
import { isDone } from '../model/calc/progress.js';
import { reopen } from '../model/edit-commands/progress-commands.js';
import { canAddActivity, canAddElement, node, setCollapsed } from '../model/tree.js';
import { navigate } from '../chart/input/nav.js';
import { ZOOM_IN, ZOOM_OUT } from '../chart/viewport.js';
import type { App } from './app.js';
import { ACT, PROG } from '../model/vocab.js';
import { WHOLE } from '../print/engine/words.js';
import { msg } from '../i18n/index.js';

const SELECTION_KEY = /^(Arrow(Up|Down|Left|Right)|Home)$/;

type ZoomStep = (chart: App['chart']) => void;
const ZOOM_KEYS: Record<string, ZoomStep> = {
  '+': (c) => c.zoomBy(ZOOM_IN),
  '=': (c) => c.zoomBy(ZOOM_IN),
  '-': (c) => c.zoomBy(ZOOM_OUT),
  _: (c) => c.zoomBy(ZOOM_OUT),
  0: (c) => c.zoomTo(1),
};

// Ctrl/Cmd + and - zoom the chart while it has focus; browser zoom stays in the browser menu
function zoomKeys(app: App, e: KeyboardEvent): void {
  if (!(e.ctrlKey || e.metaKey) || e.altKey) {
    return;
  }
  const zoom = Object.hasOwn(ZOOM_KEYS, e.key) ? ZOOM_KEYS[e.key] : undefined;
  if (zoom) {
    zoom(app.chart);
    e.preventDefault();
  }
}

// Ctrl/Cmd+X and +V: cut a node (dimmed until pasted) and paste it as the last child of the selection
function onModKey(app: App, key: string, id: string): boolean {
  const { chart, tree } = app;
  const k = key.toLowerCase();
  if (k === 'x' && id !== tree.rootId) {
    chart.setCut(id);
    app.bar.message(msg.app.cut);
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
const ALT_STEP: Record<string, -1 | 1> = { ArrowUp: -1, ArrowLeft: -1, ArrowDown: 1, ArrowRight: 1 };

function onAltKey(app: App, key: string, id: string): boolean {
  const step = Object.hasOwn(ALT_STEP, key) ? ALT_STEP[key] : undefined;
  if (!step) {
    return false;
  }
  app.attempt(() => reorder(app.history, id, step));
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
  if (n.type === ACT && isDone(n)) {
    app.attempt(() => app.history.execute(reopen(id)));
  }
  else {
    app.nodePanel.openMarkDone(id);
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

function onEscape(app: App): void {
  if (app.chart.cutId) {
    app.chart.setCut(null);
    app.bar.clear();
  }
  else {
    app.chart.select(null);
  }
}

interface KeyRule {
  when: (app: App, e: KeyboardEvent, id: string) => boolean;
  run: (app: App, e: KeyboardEvent, id: string) => void;
}

// the first rule whose `when` holds handles the key
const PLAIN_KEYS: KeyRule[] = [
  { when: (_a, e) => SELECTION_KEY.test(e.key), run: (a, e, id) => onSelectionKey(a, e.key, id) },
  { when: (_a, e) => e.key === 'F2' || e.key === 'Enter', run: (a, _e, id) => a.nodePanel.openForm(id) },
  { when: (a, e) => /^d$/i.test(e.key) && a.tree.view === PROG, run: (a, _e, id) => onMarkDoneKey(a, id) },
  { when: (a, e, id) => /^(Delete|Backspace)$/.test(e.key) && id !== a.tree.rootId,
    run: (a, _e, id) => a.nodePanel.openConfirm(id) },
  { when: (_a, e) => e.key === 'Insert', run: (a, e, id) => onInsertKey(a, e.shiftKey, id) },
  { when: (_a, e) => e.key === 'Escape', run: (a) => onEscape(a) },
];

function onPlainKey(app: App, e: KeyboardEvent, id: string): boolean {
  const rule = PLAIN_KEYS.find((r) => r.when(app, e, id));
  rule?.run(app, e, id);
  return rule !== undefined;
}

function handleChartKey(app: App, e: KeyboardEvent, id: string): boolean {
  if (e.ctrlKey || e.metaKey) {
    return !e.altKey && onModKey(app, e.key, id);
  }
  return e.altKey ? onAltKey(app, e.key, id) : onPlainKey(app, e, id);
}

// with the print dialog open, only moving the selection (to pick a branch) is left
function printDialogBlocks(app: App, e: KeyboardEvent): boolean {
  const mod = e.ctrlKey || e.metaKey || e.altKey;
  return app.printPanel.isOpen && (mod || !SELECTION_KEY.test(e.key));
}

function chartKeys(app: App, e: KeyboardEvent): void {
  const id = app.chart.selected;
  if (!id || app.nodePanel.busy || printDialogBlocks(app, e)) {
    return;
  }
  if (handleChartKey(app, e, id)) {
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
    app.printPanel.open({ scope: WHOLE });
  }
}

export function installKeyboard(app: App): void {
  app.chart.svg.addEventListener('keydown', (e) => zoomKeys(app, e));
  app.chart.svg.addEventListener('keydown', (e) => chartKeys(app, e));
  document.addEventListener('keydown', (e) => undoRedoKeys(app, e));
  document.addEventListener('keydown', (e) => fileKeys(app, e));
}

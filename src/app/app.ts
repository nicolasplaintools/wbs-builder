// The running application: the project (tree and its undo history), the panels around it, and the operations that
// keep them in step. Keyboard, toolbar and startup are in their own modules and work through this object.
import { addChildActivity, addChildElement, deleteNode, editNode } from '../model/actions.js';
import { History, move, setSettings } from '../model/commands.js';
import { clearProgress, markDone, reopen } from '../model/progress-commands.js';
import { ModelError, element, node, parentOf, setCollapsed, type Tree } from '../model/tree.js';
import { createBar } from '../view/bar.js';
import { createChart, type Chart } from '../view/chart.js';
import { createMeasurer } from '../view/chart-node.js';
import { byId as $ } from '../view/dom.js';
import { fmtEffort } from '../view/format.js';
import { createOverlays } from '../view/overlays.js';
import { createPrintPanel } from '../view/print-panel.js';
import { createSettingsPanel } from '../view/settings-panel.js';
import { createFileActions } from './file-actions.js';
import { createReadouts, openAutosave, styleGrid } from './readouts.js';
import { watchOtherTabs } from './tabs.js';

type Overlays = ReturnType<typeof createOverlays>;
type PrintPanel = ReturnType<typeof createPrintPanel>;
type SettingsPanel = ReturnType<typeof createSettingsPanel>;

export class App {
  tree!: Tree; // set by setTree before anything reads it
  history!: History;
  showActivities = true;
  dirty = false; // changed since the last save to a file
  readonly measureText = createMeasurer();
  readonly bar = createBar($('message'));
  readonly autosave = openAutosave();
  readonly chart: Chart = createChart($('canvas'), {
    measureText: this.measureText,
    onViewport: (vp) => {
      $('zoom-reset').textContent = `${Math.round(vp.scale * 100)}%`; styleGrid(vp);
    },
    onToggleCollapse: (id) => {
      setCollapsed(this.tree, id, !element(this.tree, id).collapsed); this.changed();
    },
    // the print dialog is the only thing to act on
    onActivate: (id) => {
      if (!this.printPanel.isOpen) {
        this.overlays.openForm(id);
      }
    },
    onDrop: (id, target) => this.attempt(() => {
      this.history.execute(move(id, target.parentId, target.index));
      // dropped into a collapsed node it is hidden: the selection stays on that node
      this.chart.select(this.chart.layout?.nodes.has(id) ? id : target.parentId);
    }),
    onRefused: (reason) => this.bar.message(reason, true),
  });
  private readonly readouts = createReadouts();
  readonly otherTabs = watchOtherTabs({ onUse: () => this.autosave?.schedule(this.tree) });
  readonly overlays: Overlays = createOverlays($('canvas'), this.chart, {
    getTree: () => this.tree,
    onAddElement: (id) => this.addAndEdit(addChildElement, id),
    onAddActivity: (id) => this.addAndEdit(addChildActivity, id),
    onApply: (id, fields) => this.attempt(() => editNode(this.history, id, fields)),
    onMarkDone: (id) => this.markNodeDone(id),
    onReopen: (id) => {
      this.attempt(() => this.history.execute(reopen(id))); this.chart.focus();
    },
    onClearProgress: (id) => this.attempt(() => this.history.execute(clearProgress(id))),
    onDiscardNew: (id) => this.discardNew(id),
    onDelete: (id) => this.attempt(() => this.chart.select(deleteNode(this.history, id))),
    onPrintBranch: () => this.printPanel.open({ scope: 'branch' }),
    isBarSuppressed: () => this.printPanel.isOpen, // the print dialog is the only thing to act on
  });
  readonly printPanel: PrintPanel = createPrintPanel($('canvas'), {
    chart: this.chart,
    getContext: () => ({
      tree: this.tree,
      selected: this.chart.selected,
      measureText: this.measureText,
      projectName: node(this.tree, this.tree.rootId).name,
    }),
  });
  readonly settingsPanel: SettingsPanel = createSettingsPanel($('side'), $('settings'), {
    get: () => this.tree.settings,
    apply: (patch) => this.attempt(() => this.history.execute(setSettings(patch))),
  });
  readonly files = createFileActions({
    bar: this.bar,
    getTree: () => this.tree,
    setTree: (t) => this.setTree(t),
    isDirty: () => this.dirty,
    setDirty: (v) => this.setDirty(v),
  });

  setDirty(v: boolean): void {
    this.dirty = v;
    $('dirty').textContent = v ? '● Unsaved file changes' : '';
  }

  // redraw everything that shows the project
  render(): void {
    const { tree, chart } = this;
    chart.setTree(tree, { showActivities: this.showActivities });
    // a selection hidden by a collapse (or by Show activities off) moves to its nearest visible ancestor
    if (chart.selected && !chart.layout?.nodes.has(chart.selected)) {
      let p = parentOf(tree, chart.selected);
      while (p && !chart.layout!.nodes.has(p)) {
        p = parentOf(tree, p);
      }
      chart.select(p ?? null, { scrollIntoView: false });
    }
    this.readouts.update(this);
    if (this.printPanel.isOpen) {
      this.printPanel.refresh();
    }
    if (this.settingsPanel.isOpen) {
      this.settingsPanel.refresh();
    }
  }

  // the project changed: redraw and schedule the autosave
  changed(): void {
    this.render();
    if (this.otherTabs.active) {
      this.autosave?.schedule(this.tree);
    }
  }

  setTree(next: Tree, { fit = true, clean = true } = {}): void {
    this.tree = next;
    this.history = new History(next);
    this.history.onChange(() => {
      this.setDirty(true); this.changed();
    });
    if (clean) {
      this.setDirty(false);
    }
    this.render();
    if (fit) {
      this.chart.fit();
    }
  }

  // runs an edit; a refused edit shows its reason in the bar and changes nothing
  attempt<T>(fn: () => T): T | undefined {
    try {
      this.bar.clear();
      return fn();
    }
    catch (e) {
      if (!(e instanceof ModelError)) {
        throw e;
      }
      this.bar.message(e.message, true);
    }
  }

  // add a child and open its form with the default name selected, so typing replaces it
  addAndEdit(add: (h: History, parentId: string) => string, parentId: string): void {
    const id = this.attempt(() => add(this.history, parentId));
    if (!id) {
      return;
    }
    if (add === addChildActivity && !this.showActivities) { // never an invisible new node
      this.showActivities = true;
      $<HTMLInputElement>('show-activities').checked = true;
      this.render();
    }
    this.chart.select(id);
    this.overlays.openForm(id, { fresh: true });
  }

  // a node added and then cancelled leaves nothing behind, not even an undo step
  private discardNew(id: string): void {
    const parent = parentOf(this.tree, id);
    if (this.history.undoStack.at(-1)?.id !== id || !this.history.discardLast()) {
      return;
    }
    if (parent) {
      this.chart.select(parent);
    }
  }

  // an activity with nothing recorded takes its planned effort as actual: said in one line, with a way back
  markNodeDone(id: string): void {
    const n = node(this.tree, id);
    const assumed = n.type === 'activity' && !n.actual && n.remaining?.value !== 0 ? n.effort : null;
    if (this.attempt(() => this.history.execute(markDone(id))) && assumed) {
      this.bar.ask({ text: `Actual set to planned ${fmtEffort(assumed)}.`,
        actions: [{ label: 'Undo', run: () => {
          this.history.undo();
        } }, { label: 'Dismiss' }] });
    }
    this.chart.focus();
  }

  undo(): void {
    if (!this.printPanel.isOpen && this.history.undo()) {
      this.bar.clear();
    }
  }

  redo(): void {
    if (!this.printPanel.isOpen && this.history.redo()) {
      this.bar.clear();
    }
  }
}

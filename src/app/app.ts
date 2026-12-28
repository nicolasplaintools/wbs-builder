// The running application: the project (tree and its undo history), the panels around it, and the operations that
// keep them in step. Keyboard, toolbar and startup are in their own modules and work through this object.
import { addChildActivity } from '../model/edit-commands/actions.js';
import { History, move } from '../model/edit-commands/commands.js';
import { ModelError, element, node, parentOf, setCollapsed, type Tree } from '../model/tree.js';
import { Bar } from '../ui/bar.js';
import { createChart, type Chart } from '../chart/chart.js';
import { createMeasurer } from '../chart/svg-dom.js';
import { byId as $ } from '../ui/dom.js';
import { NodePanel } from '../panels/node-panel.js';
import { nodeHandlers } from './node-handlers.js';
import { offerBackupHint } from './backup-hint.js';
import { createPrintPanel } from '../print/dialog/print-panel.js';
import { FileActions } from './file-actions.js';
import { Readouts, openAutosave, showDirty, showViewport } from './readouts.js';
import { createSidePanels } from './side-panels.js';
import { TabWatcher } from './tabs.js';

type PrintPanel = ReturnType<typeof createPrintPanel>;

export class App {
  tree!: Tree; // set by setTree before anything reads it
  history!: History;
  showActivities = true;
  dirty = false; // changed since the last save to a file
  readonly measureText = createMeasurer();
  readonly bar = new Bar($('message'));
  readonly autosave = openAutosave();
  readonly chart: Chart = createChart($('canvas'), {
    measureText: this.measureText,
    onViewport: (vp) => {
      showViewport(vp);
    },
    onToggleCollapse: (id) => this.toggleCollapse(id),
    onActivate: (id) => this.activate(id),
    onRiskClick: (id) => this.panels.risks.openFor(id),
    onDrop: (id, target) => this.moveNode(id, target.parentId, target.index),
    onRefused: (reason) => this.bar.message(reason, true),
  });
  private readonly readouts = new Readouts();
  readonly otherTabs = new TabWatcher(() => this.autosave?.schedule(this.tree));
  readonly nodePanel = new NodePanel($('node'), this.chart, nodeHandlers(this));
  readonly printPanel: PrintPanel = createPrintPanel($('canvas'), {
    chart: this.chart,
    getContext: () => ({
      tree: this.tree,
      selected: this.chart.selected,
      measureText: this.measureText,
      projectName: node(this.tree, this.tree.rootId).name,
    }),
  });
  readonly panels = createSidePanels(this);
  readonly files = new FileActions({
    bar: this.bar,
    getTree: () => this.tree,
    setTree: (t) => this.setTree(t),
    isDirty: () => this.dirty,
    setDirty: (v) => this.setDirty(v),
  });

  setDirty(v: boolean): void {
    if (v && !this.dirty) { // the first change since the file was saved or opened
      offerBackupHint(this.bar, () => $('save').click());
    }
    this.dirty = v;
    showDirty(v);
  }

  // redraw everything that shows the project
  render(): void {
    this.updateChart();
    this.readouts.update(this);
    this.refreshOpenPanels();
  }

  private updateChart(): void {
    this.chart.setTree(this.tree, { showActivities: this.showActivities });
    this.keepSelectionVisible();
  }

  // a selection hidden by a collapse (or by Show activities off) moves to its nearest visible ancestor
  private keepSelectionVisible(): void {
    const { tree, chart } = this;
    if (!chart.selected || chart.layout?.nodes.has(chart.selected)) {
      return;
    }
    let p = parentOf(tree, chart.selected);
    while (p && !chart.layout!.nodes.has(p)) {
      p = parentOf(tree, p);
    }
    chart.select(p ?? null, { scrollIntoView: false });
  }

  private refreshOpenPanels(): void {
    if (this.printPanel.isOpen) {
      this.printPanel.refresh();
    }
    if (this.panels.settings.isOpen) {
      this.panels.settings.refresh();
    }
    if (this.panels.risks.isOpen) {
      this.panels.risks.refresh();
    }
    if (this.panels.team.isOpen) {
      this.panels.team.refresh();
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
    this.startHistory(next);
    if (clean) {
      this.setDirty(false);
    }
    this.render();
    if (fit) {
      this.chart.fit();
    }
  }

  // false too while the project is still loading, when there is no history yet
  get hasUndo(): boolean {
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    return this.history?.canUndo ?? false;
  }

  // takes the project on with an empty undo history; every edit in it marks the file unsaved and redraws
  private startHistory(tree: Tree): void {
    this.tree = tree;
    this.history = new History(tree);
    this.history.onChange(() => {
      this.setDirty(true); this.changed();
    });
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
    if (add === addChildActivity) {
      this.revealActivities();
    }
    this.chart.select(id);
    this.nodePanel.openForm(id, { fresh: true });
  }

  // a new activity is never invisible: Show activities goes back on
  private revealActivities(): void {
    if (this.showActivities) {
      return;
    }
    this.showActivities = true;
    $<HTMLInputElement>('show-activities').checked = true;
    this.render();
  }

  private toggleCollapse(id: string): void {
    setCollapsed(this.tree, id, !element(this.tree, id).collapsed);
    this.changed();
  }

  // a node was double-clicked; while the print dialog is open it is the only thing to act on
  private activate(id: string): void {
    if (!this.printPanel.isOpen) {
      this.nodePanel.openForm(id);
    }
  }

  // a node was dragged to a new place
  private moveNode(id: string, parentId: string, index: number): void {
    this.attempt(() => {
      this.history.execute(move(id, parentId, index));
      // dropped into a collapsed node it is hidden: the selection stays on that node
      this.chart.select(this.chart.layout?.nodes.has(id) ? id : parentId);
    });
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

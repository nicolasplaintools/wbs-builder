// What the node panel asks of the application: each handler runs an edit of the project through its undo history.
import { addChildActivity, addChildElement, deleteNode, editNode } from '../model/edit-commands/actions.js';
import type { History } from '../model/edit-commands/commands.js';
import { assumedActual, clearProgress, markDone, reopen } from '../model/edit-commands/progress-commands.js';
import { addRisk, editRisk, removeRisk } from '../model/edit-commands/risk-commands.js';
import { setResponsible } from '../model/edit-commands/team-commands.js';
import { node, parentOf, type Tree } from '../model/tree.js';
import type { Chart } from '../chart/chart.js';
import type { NodePanelHandlers } from '../panels/node-panel.js';
import { fmtEffort } from '../present/format.js';
import type { Bar } from '../ui/bar.js';
import { msg } from '../i18n/index.js';

// the parts of the application the handlers work on
export interface NodeHost {
  readonly tree: Tree;
  readonly history: History;
  readonly chart: Chart;
  readonly bar: Bar;
  readonly printPanel: { readonly isOpen: boolean; openBranch: () => void };
  readonly panels: {
    settings: { readonly isOpen: boolean };
    risks: { readonly isOpen: boolean };
    team: { readonly isOpen: boolean };
    hideAll: () => void;
  };
  attempt: <T>(fn: () => T) => T | undefined;
  addAndEdit: (add: (h: History, parentId: string) => string, parentId: string) => void;
}

// a node added and then cancelled leaves nothing behind, not even an undo step
function discardNew(host: NodeHost, id: string): void {
  const parent = parentOf(host.tree, id);
  if (host.history.undoStack.at(-1)?.id !== id || !host.history.discardLast()) {
    return;
  }
  if (parent) {
    host.chart.select(parent);
  }
}

// an activity with nothing recorded takes its planned effort as actual: said in one line, with a way back
function markNodeDone(host: NodeHost, id: string): void {
  const assumed = assumedActual(node(host.tree, id));
  if (host.attempt(() => host.history.execute(markDone(id))) && assumed) {
    host.bar.ask({ text: msg.app.actualAssumed(fmtEffort(assumed)),
      actions: [{ label: msg.common.undo, run: () => {
        host.history.undo();
      } }, { label: msg.common.dismiss }] });
  }
  host.chart.focus();
}

export function nodeHandlers(host: NodeHost): NodePanelHandlers {
  const run = (cmd: () => unknown): void => {
    host.attempt(cmd);
  };
  return {
    getTree: () => host.tree,
    onAddElement: (id) => host.addAndEdit(addChildElement, id),
    onAddActivity: (id) => host.addAndEdit(addChildActivity, id),
    onApply: (id, fields) => run(() => editNode(host.history, id, fields)),
    onMarkDone: (id) => markNodeDone(host, id),
    onReopen: (id) => {
      run(() => host.history.execute(reopen(id)));
      host.chart.focus();
    },
    onClearProgress: (id) => run(() => host.history.execute(clearProgress(id))),
    onDiscardNew: (id) => discardNew(host, id),
    onDelete: (id) => run(() => host.chart.select(deleteNode(host.history, id))),
    onPrintBranch: () => host.printPanel.openBranch(),
    onAssign: (id, member) => run(() => host.history.execute(setResponsible(id, member))),
    onAddRisk: (id, fields) => run(() => host.history.execute(addRisk(id, fields))),
    onEditRisk: (id, patch) => run(() => host.history.execute(editRisk(id, patch))),
    onRemoveRisk: (id) => run(() => host.history.execute(removeRisk(id))),
    isSuppressed: () => host.printPanel.isOpen, // the print dialog is the only thing to act on
    othersOpen: () => host.panels.settings.isOpen || host.panels.risks.isOpen || host.panels.team.isOpen,
    closeOthers: () => host.panels.hideAll(),
  };
}

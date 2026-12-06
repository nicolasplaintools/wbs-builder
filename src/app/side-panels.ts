// The two panels at the right of the chart: project settings and the risk register. Opening one closes the other.
import { History, setSettings } from '../model/edit-commands/commands.js';
import { addRisk, editRisk, removeRisk } from '../model/edit-commands/risk-commands.js';
import type { Tree } from '../model/tree.js';
import { RiskPanel } from '../panels/risk-panel.js';
import { SettingsPanel } from '../panels/settings-panel.js';
import { byId as $ } from '../ui/dom.js';

// what the panels need of the app
export interface SidePanelHost {
  readonly tree: Tree;
  readonly history: History;
  readonly chart: {
    selected: string | null;
    select: (id: string | null) => void;
    subscribe: (fn: () => void) => unknown;
  };
  attempt: <T>(fn: () => T) => T | undefined;
}

export function createSidePanels(host: SidePanelHost): { settings: SettingsPanel; risks: RiskPanel } {
  const run = (cmd: () => unknown): void => {
    host.attempt(cmd);
  };
  const settings: SettingsPanel = new SettingsPanel($('side'), $('settings'), {
    get: () => host.tree.settings,
    apply: (patch) => host.attempt(() => host.history.execute(setSettings(patch))),
    onOpen: () => risks.closePanel(),
  });
  const risks: RiskPanel = new RiskPanel($('risks'), $('risks-toggle'), {
    getTree: () => host.tree,
    selected: () => host.chart.selected,
    select: (id) => host.chart.select(id),
    add: (nodeId, fields) => run(() => host.history.execute(addRisk(nodeId, fields))),
    edit: (id, patch) => run(() => host.history.execute(editRisk(id, patch))),
    remove: (id) => run(() => host.history.execute(removeRisk(id))),
    onOpen: () => settings.hide(),
  });
  host.chart.subscribe(() => risks.selectionChanged()); // "Add risk" needs a selected node
  return { settings, risks };
}

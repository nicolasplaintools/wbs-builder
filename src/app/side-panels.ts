// The panels at the right of the chart: settings, the risk register and the team. Opening one closes the others.
import { History, setSettings, type Command } from '../model/edit-commands/commands.js';
import { addRisk, editRisk, removeRisk } from '../model/edit-commands/risk-commands.js';
import { addMember, editMember, removeMember, setResponsible } from '../model/edit-commands/team-commands.js';
import { composite } from '../model/edit-commands/commands.js';
import type { Tree } from '../model/tree.js';
import type { MemberInput } from '../panels/team-form.js';
import { RiskPanel } from '../panels/risk-panel.js';
import { SettingsPanel } from '../panels/settings-panel.js';
import { TeamPanel } from '../panels/team-panel.js';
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

// a new member, given the node in the same undo step when there is one
function newMember(tree: Tree, fields: MemberInput, assignTo: string | null): Command {
  const add = addMember(tree, fields);
  return assignTo === null ? add : composite('Add member and assign', [add, setResponsible(assignTo, add.id)]);
}

export function createSidePanels(host: SidePanelHost): { settings: SettingsPanel; risks: RiskPanel; team: TeamPanel } {
  const run = (cmd: () => unknown): void => {
    host.attempt(cmd);
  };
  const settings: SettingsPanel = new SettingsPanel($('side'), $('settings'), {
    get: () => host.tree.settings,
    apply: (patch) => host.attempt(() => host.history.execute(setSettings(patch))),
    onOpen: () => {
      risks.closePanel();
      team.hide();
    },
  });
  const risks: RiskPanel = new RiskPanel($('risks'), $('risks-toggle'), {
    getTree: () => host.tree,
    selected: () => host.chart.selected,
    select: (id) => host.chart.select(id),
    add: (nodeId, fields) => run(() => host.history.execute(addRisk(nodeId, fields))),
    edit: (id, patch) => run(() => host.history.execute(editRisk(id, patch))),
    remove: (id) => run(() => host.history.execute(removeRisk(id))),
    onOpen: () => {
      settings.hide();
      team.hide();
    },
  });
  const team: TeamPanel = new TeamPanel($('team'), $('team-toggle'), {
    getTree: () => host.tree,
    selected: () => host.chart.selected,
    assign: (nodeId, id) => run(() => host.history.execute(setResponsible(nodeId, id))),
    add: (fields, assignTo) => run(() => host.history.execute(newMember(host.tree, fields, assignTo))),
    edit: (id, fields) => run(() => host.history.execute(editMember(id, fields))),
    remove: (id) => run(() => host.history.execute(removeMember(id))),
    onOpen: () => {
      settings.hide();
      risks.closePanel();
    },
  });
  host.chart.subscribe(() => {
    risks.selectionChanged(); // "Add risk" needs a selected node
    team.selectionChanged();
  });
  return { settings, risks, team };
}

// The toolbar and the Plan / Progress switch: each button calls into the app.
import { collapseOneLevel, expandOneLevel } from '../model/levels.js';
import { setView } from '../model/tree.js';
import { byId as $ } from '../ui/dom.js';
import { ZOOM_IN, ZOOM_OUT } from '../chart/viewport.js';
import { installAiActions } from './ai-actions.js';
import type { App } from './app.js';
import { installLanguageSwitch } from './language.js';
import { PLAN, PROG } from '../model/vocab.js';
import { WHOLE } from '../print/engine/words.js';

function installActionButtons(app: App): void {
  $('undo').addEventListener('click', () => app.undo());
  $('redo').addEventListener('click', () => app.redo());
  $('print').addEventListener('click', () => app.printPanel.open({ scope: WHOLE }));
}

// the view is saved with the project but is not an undo step
function installViewSwitch(app: App): void {
  for (const view of [PLAN, PROG] as const) {
    $(`view-${view}`).addEventListener('click', () => {
      if (app.tree.view === view) {
        return;
      }
      setView(app.tree, view);
      app.setDirty(true);
      app.changed();
    });
  }
}

function installZoomButtons(app: App): void {
  $('zoom-in').addEventListener('click', () => app.chart.zoomBy(ZOOM_IN));
  $('zoom-out').addEventListener('click', () => app.chart.zoomBy(ZOOM_OUT));
  $('zoom-reset').addEventListener('click', () => app.chart.zoomTo(1));
  $('fit').addEventListener('click', () => app.chart.fit());
}

// what of the tree is shown: collapse and expand by level, and Show activities
function installVisibilityControls(app: App): void {
  $('collapse').addEventListener('click', () => {
    collapseOneLevel(app.tree); app.changed();
  });
  $('expand').addEventListener('click', () => {
    expandOneLevel(app.tree); app.changed();
  });
  $('show-activities').addEventListener('change', (e) => {
    app.showActivities = (e.target as HTMLInputElement).checked;
    app.render();
  });
}

export function installToolbar(app: App): void {
  installActionButtons(app);
  installViewSwitch(app);
  installZoomButtons(app);
  installVisibilityControls(app);
  installAiActions(app.bar);
  installLanguageSwitch(app);
}

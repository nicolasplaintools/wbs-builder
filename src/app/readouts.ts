// What the page says about the project outside the chart: the hint for an empty project, the level and undo/redo
// state, the Plan / Progress switch, the progress summary, the grid behind the chart and the autosave text.
import { createAutosave, idbStore } from '../files/storage/autosave.js';
import { maxDepth, visibleDepth } from '../model/levels.js';
import { progressOf } from '../model/calc/progress.js';
import { element, node, type Tree } from '../model/tree.js';
import { byId as $, h } from '../ui/dom.js';
import { summaryText } from '../present/progress-format.js';
import { scalePercent, type Viewport } from '../chart/viewport.js';
import type { App } from './app.js';
import { PROG } from '../model/vocab.js';
import { isDefaultElementName, msg } from '../i18n/index.js';

export function openAutosave(): ReturnType<typeof createAutosave> | null {
  try {
    return createAutosave(idbStore(), {
      onSaved: (d) => {
        $('saved').textContent = msg.app.saved(hhmm(d));
      },
      onError: () => {
        $('saved').textContent = msg.app.notSaved;
      },
    });
  }
  catch {
    return null;
  }
}

export function showDirty(dirty: boolean): void {
  $('dirty').textContent = dirty ? msg.app.unsaved : '';
}

const HHMM_LENGTH = 5;
export const hhmm = (d: Date): string => d.toTimeString().slice(0, HHMM_LENGTH);

const GRID_STEP = 14; // chart pixels between the background dots

// the zoom label and the dot grid behind the chart follow the viewport
export function showViewport(vp: Viewport): void {
  const percent = `${scalePercent(vp.scale)}%`;
  $('zoom-reset').textContent = percent;
  $('zoom-reset').setAttribute('aria-label', msg.app.zoom(percent)); // the visible text is in the name
  styleGrid(vp);
}

function styleGrid(vp: Viewport): void {
  const c = $('canvas').style;
  const step = GRID_STEP * vp.scale;
  c.backgroundSize = `${step}px ${step}px`;
  c.backgroundPosition = `${vp.tx}px ${vp.ty}px`;
}

// A project with no elements yet: say what to do next instead of showing a lone box.
function createEmptyHint(canvas: HTMLElement): HTMLElement {
  const hint = document.createElement('div');
  hint.className = 'empty';
  hint.hidden = true;
  // the words between the parts of the text are the names of two buttons, set apart
  const parts = msg.app.emptyText.map((part, i) => (i % 2 ? h('em', {}, part) : part));
  hint.append(h('strong', {}, msg.app.emptyTitle), h('span', {}, ...parts));
  canvas.append(hint);
  return hint;
}

export class Readouts {
  private readonly emptyHint = createEmptyHint($('canvas'));

  update({ tree, history }: App): void {
    this.showEmptyHint(tree);
    this.showLevels(tree);
    this.showUndoRedo(history);
    this.showView(tree);
    this.showProgressSummary(tree);
  }

  // only the project and at most one untouched element: nothing has been started yet
  private showEmptyHint(tree: Tree): void {
    const kids = element(tree, tree.rootId).children;
    this.emptyHint.hidden = !(kids.length === 0
      || (kids.length === 1 && isDefaultElementName(node(tree, kids[0]).name)
        && element(tree, kids[0]).children.length === 0));
  }

  private showLevels(tree: Tree): void {
    $('levels').textContent = msg.app.levels(visibleDepth(tree), maxDepth(tree));
  }

  private showUndoRedo(history: App['history']): void {
    $<HTMLButtonElement>('undo').disabled = !history.canUndo;
    $<HTMLButtonElement>('redo').disabled = !history.canRedo;
  }

  // the Plan / Progress switch
  private showView(tree: Tree): void {
    const progress = tree.view === PROG;
    $('view-plan').setAttribute('aria-pressed', String(!progress));
    $('view-progress').setAttribute('aria-pressed', String(progress));
  }

  private showProgressSummary(tree: Tree): void {
    const text = tree.view === PROG
      ? summaryText(progressOf(tree).get(tree.rootId)!, tree.settings.displayUnit, tree.settings.hoursPerDay) : '';
    $('progress-summary').textContent = text;
    $('progress-summary').title = text; // all of it, where a narrow window cuts it off
  }
}

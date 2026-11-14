// What the page says about the project outside the chart: the hint for an empty project, the level and undo/redo
// state, the Plan / Progress switch, the progress summary, the grid behind the chart and the autosave text.
import { createAutosave, idbStore } from '../io/autosave.js';
import { NEW_ELEMENT_NAME } from '../model/actions.js';
import { maxDepth, visibleDepth } from '../model/levels.js';
import { progressOf } from '../model/progress.js';
import { element, node } from '../model/tree.js';
import { byId as $ } from '../view/dom.js';
import { summaryText } from '../view/progress-format.js';
import { scalePercent, type Viewport } from '../view/viewport.js';
import type { App } from './app.js';
import { PROG } from '../model/vocab.js';

export function openAutosave(): ReturnType<typeof createAutosave> | null {
  try {
    return createAutosave(idbStore(), {
      onSaved: (d) => {
        $('saved').textContent = `Saved in this browser ${hhmm(d)}`;
      },
      onError: () => {
        $('saved').textContent = 'Not saved in this browser — save to a file';
      },
    });
  }
  catch {
    return null;
  }
}

const HHMM_LENGTH = 5;
export const hhmm = (d: Date): string => d.toTimeString().slice(0, HHMM_LENGTH);

const GRID_STEP = 14; // chart pixels between the background dots

// the zoom label and the dot grid behind the chart follow the viewport
export function showViewport(vp: Viewport): void {
  $('zoom-reset').textContent = `${scalePercent(vp.scale)}%`;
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
  hint.innerHTML = '<strong>Start your breakdown</strong>'
    + '<span>Select a box, then choose <em>+ Package</em> or <em>+ Activity</em> (or press Insert). '
    + 'Double-click a name to rename it.</span>';
  canvas.append(hint);
  return hint;
}

export function createReadouts(): { update: (app: App) => void } {
  const emptyHint = createEmptyHint($('canvas'));
  return {
    update({ tree, history }) {
      const kids = element(tree, tree.rootId).children;
      emptyHint.hidden = !(kids.length === 0
        || (kids.length === 1 && node(tree, kids[0]).name === NEW_ELEMENT_NAME
          && element(tree, kids[0]).children.length === 0));
      $('levels').textContent = `Levels ${visibleDepth(tree)} of ${maxDepth(tree)}`;
      $<HTMLButtonElement>('undo').disabled = !history.canUndo;
      $<HTMLButtonElement>('redo').disabled = !history.canRedo;
      const progress = tree.view === PROG;
      $('view-plan').setAttribute('aria-pressed', String(!progress));
      $('view-progress').setAttribute('aria-pressed', String(progress));
      $('progress-summary').textContent = progress
        ? summaryText(progressOf(tree).get(tree.rootId)!, tree.settings.displayUnit, tree.settings.hoursPerDay) : '';
    },
  };
}

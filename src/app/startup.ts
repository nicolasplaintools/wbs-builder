// Starting and leaving: restoring the saved project (or the sample), and saving what is pending on the way out.
import { demoTree } from '../files/samples/demo.js';
import { SAMPLE_OUTLINE } from '../files/samples/sample.js';
import { byId as $ } from '../ui/dom.js';
import type { App } from './app.js';
import { hhmm } from './readouts.js';

const RESTORE_WAIT_MS = 3000; // how long the saved project may take before the sample is shown

// Neither fonts nor IndexedDB may keep the app blank: give up waiting after a moment.
const within = <T>(promise: T | Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([Promise.resolve(promise), new Promise<null>((r) => setTimeout(() => r(null), ms))]);

export function installLeaving(app: App): void {
  flushOnLeave(app);
  warnOnOpenEdit(app);
}

// the debounce must not lose an edit made just before the tab closes or reloads
function flushOnLeave(app: App): void {
  const flushNow = (): void => {
    if (app.otherTabs.active) {
      app.autosave?.parkSync();
      void app.autosave?.flush();
    }
  };
  window.addEventListener('pagehide', flushNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushNow();
    }
  });
}

// leaving needs no confirmation (autosave keeps the data), except while a name or effort edit is still open
function warnOnOpenEdit(app: App): void {
  window.addEventListener('beforeunload', (e) => {
    if (app.nodePanel.editing) {
      e.preventDefault();
      // older Chrome needs returnValue besides preventDefault
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      e.returnValue = '';
    }
  });
}

type Restored = Awaited<ReturnType<NonNullable<App['autosave']>['restore']>>;

function showRestored(app: App, restored: NonNullable<Restored>): void {
  app.setTree(restored.tree);
  $('saved').textContent = `Restored from this browser ${hhmm(restored.savedAt)}`;
}

// a slow store (a busy or throttled machine) must not cost the saved project: when it answers late and nothing
// was edited meanwhile, it replaces the sample
function adoptLateRestore(app: App, restoring: Promise<Restored> | undefined): void {
  void restoring?.then((late) => {
    if (late && !app.history.canUndo && !app.dirty) {
      showRestored(app, late);
    }
  });
}

// the saved project, else the sample; a slow store may still answer after the sample is shown
async function restoreOrSample(app: App): Promise<void> {
  const restoring = app.autosave?.restore().catch(() => null);
  const restored = await within(restoring, RESTORE_WAIT_MS);
  if (restored) {
    showRestored(app, restored);
    return;
  }
  app.files.loadText(SAMPLE_OUTLINE);
  adoptLateRestore(app, restoring);
}

const loadFonts = (): Promise<unknown> =>
  Promise.all(['400', '600'].map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans Condensed"`)))
    .catch(() => {});

// ?demo=n shows a generated project of about n nodes, for performance checks
async function loadProject(app: App): Promise<void> {
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo > 0) {
    app.setTree(demoTree(demo));
  }
  else {
    await restoreOrSample(app);
  }
}

// names wrap with the real font once it is loaded
function redrawWithFonts(app: App, mayFit = true): void {
  // the project may not be loaded yet
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
  if (app.tree) {
    app.render();
    if (mayFit && !app.chart.touched) {
      app.chart.fit();
    }
  }
}

// The Japanese font arrives when a name first needs it, which may be any time. After an edit the view stays put.
function redrawOnJapanese(app: App): void {
  document.fonts.addEventListener('loadingdone', (e) => {
    if (e.fontfaces.some((f) => f.family.includes('Plex Sans JP'))) {
      app.chart.redraw(); // render() alone leaves a node as drawn when only its line breaks would differ
      redrawWithFonts(app, !app.history.canUndo);
    }
  });
}

export async function start(app: App): Promise<void> {
  redrawOnJapanese(app);
  const fontsReady = loadFonts();
  await loadProject(app);
  void fontsReady.then(() => redrawWithFonts(app));
}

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

// the debounce must not lose an edit made just before the tab closes or reloads
export function installLeaving(app: App): void {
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
  // leaving needs no confirmation (autosave keeps the data), except while a name or effort edit is still open
  window.addEventListener('beforeunload', (e) => {
    if (app.overlays.editing) {
      e.preventDefault();
      // older Chrome needs returnValue besides preventDefault
      // eslint-disable-next-line @typescript-eslint/no-deprecated
      e.returnValue = '';
    }
  });
}

// the saved project, else the sample; a slow store may still answer after the sample is shown
async function restoreOrSample(app: App): Promise<void> {
  const restoring = app.autosave?.restore().catch(() => null);
  const restored = await within(restoring, RESTORE_WAIT_MS);
  const show = (r: NonNullable<typeof restored>): void => {
    app.setTree(r.tree);
    $('saved').textContent = `Restored from this browser ${hhmm(r.savedAt)}`;
  };
  if (restored) {
    show(restored);
    return;
  }
  app.files.loadText(SAMPLE_OUTLINE);
  // a slow store (a busy or throttled machine) must not cost the saved project: when it answers late and nothing
  // was edited meanwhile, it replaces the sample
  void restoring?.then((late) => {
    if (late && !app.history.canUndo && !app.dirty) {
      show(late);
    }
  });
}

export async function start(app: App): Promise<void> {
  const fontsReady = Promise.all(['400', '600'].map((w) => document.fonts.load(`${w} 13px "IBM Plex Sans Condensed"`)))
    .catch(() => {});
  const demo = Number(new URLSearchParams(location.search).get('demo'));
  if (demo > 0) {
    app.setTree(demoTree(demo));
  }
  else {
    await restoreOrSample(app);
  }
  // names wrap with the real font once it is loaded
  void fontsReady.then(() => {
    // the project may not be loaded yet
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (app.tree) {
      app.render();
      if (!app.chart.touched) {
        app.chart.fit();
      }
    }
  });
}

// Two tabs on one stored project: the last write wins, nothing is merged. A tab that finds the project open
// elsewhere shows a banner and does not autosave until "Use this tab" is pressed; that tab then asks the others to step
// aside.
import { byId } from '../view/dom.js';

const STARTUP_MS = 600; // a tab answers "here" only within this time of starting

export function watchOtherTabs({ onUse }: { onUse: () => void }): { readonly active: boolean } {
  const tabs = typeof BroadcastChannel === 'function' ? new BroadcastChannel('wbs-builder') : null;
  let active = true;
  const setActive = (on: boolean): void => {
    active = on;
    byId('tab-banner').hidden = on;
  };
  if (tabs) {
    let starting = true;
    setTimeout(() => {
      starting = false;
    }, STARTUP_MS);
    tabs.onmessage = (e) => {
      if (e.data === 'hello' && active) {
        tabs.postMessage('here');
      }
      else if (e.data === 'here' && starting) {
        setActive(false);
      }
      else if (e.data === 'claim') {
        setActive(false);
      }
    };
    byId('use-tab').addEventListener('click', () => {
      setActive(true);
      tabs.postMessage('claim');
      onUse();
    });
    tabs.postMessage('hello');
  }
  return { get active() {
    return active;
  } };
}

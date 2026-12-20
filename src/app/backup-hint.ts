// The one-time hint after a person's first edit: the project is kept in this browser only, a file is the backup.
import type { Bar } from '../ui/bar.js';

const KEY = 'wbs-builder-backup-hint';

// true when the hint was shown on this browser before; storage that is blocked counts as seen (no nagging)
function alreadyShown(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  }
  catch {
    return true;
  }
}

// shows the hint once per browser, unless the bar is busy with something else (then it waits for the next first edit)
export function offerBackupHint(bar: Bar, save: () => void): void {
  if (alreadyShown() || bar.visible) {
    return;
  }
  localStorage.setItem(KEY, 'seen');
  bar.ask({ text: 'Your work is kept in this browser only. Save it to a file to keep a copy.',
    actions: [{ label: 'Save to file', run: save }, { label: 'Got it' }] });
}

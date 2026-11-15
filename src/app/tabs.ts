// Two tabs on one stored project: the last write wins, nothing is merged. A tab that finds the project open
// elsewhere shows a banner and does not autosave until "Use this tab" is pressed; that tab then asks the others to step
// aside.
import { byId } from '../view/dom.js';

const STARTUP_MS = 600; // a tab answers "here" only within this time of starting

export class TabWatcher {
  private isActive = true;
  private starting = true;
  private readonly channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('wbs-builder') : null;

  constructor(private readonly onUse: () => void) {
    const { channel } = this;
    if (!channel) {
      return;
    }
    setTimeout(() => {
      this.starting = false;
    }, STARTUP_MS);
    channel.onmessage = (e) => this.onMessage(channel, String(e.data));
    byId('use-tab').addEventListener('click', () => {
      this.setActive(true);
      channel.postMessage('claim');
      this.onUse();
    });
    channel.postMessage('hello');
  }

  get active(): boolean {
    return this.isActive;
  }

  private setActive(on: boolean): void {
    this.isActive = on;
    byId('tab-banner').hidden = on;
  }

  private onMessage(channel: BroadcastChannel, data: string): void {
    if (data === 'hello' && this.isActive) {
      channel.postMessage('here');
    }
    else if ((data === 'here' && this.starting) || data === 'claim') {
      this.setActive(false);
    }
  }
}

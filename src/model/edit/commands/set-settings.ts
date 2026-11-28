import { ModelError, UNITS, validHoursPerDay, type Settings, type Tree } from '../../tree.js';
import type { Command } from './command.js';

export class SetSettings implements Command {
  readonly label = 'Change settings';
  private before: Settings | undefined;

  constructor(private readonly patch: Partial<Settings>) {}

  do(t: Tree): void {
    const next = { ...t.settings, ...this.patch };
    if (!validHoursPerDay(next.hoursPerDay)) {
      throw new ModelError('Hours per day must be a number above 0 and up to 24.');
    }
    if (!UNITS.includes(next.displayUnit)) {
      throw new ModelError('Unknown unit.');
    }
    this.before = t.settings;
    t.settings = next;
  }

  undo(t: Tree): void {
    t.settings = this.before!;
  }
}

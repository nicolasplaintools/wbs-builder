// The English words of the app. Its shape is the shape every other language must have.
import { common, defaults, figures } from './common.js';
import { SAMPLE, edit, effort, file, outline } from './files.js';
import { app, chart, confirm, node, risk, settings, team } from './panels.js';
import { page } from './page.js';
import { print, sheet } from './print.js';

export const en = {
  page, common, figures, defaults, chart, node, confirm, risk, team, settings, app, print, sheet, effort, edit, outline,
  file, sample: SAMPLE,
};
export type Messages = typeof en;

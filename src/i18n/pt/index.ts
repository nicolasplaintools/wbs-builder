// The Brazilian Portuguese words of the app.
import type { Messages } from '../en/index.js';
import { common, defaults, figures } from './common.js';
import { SAMPLE, edit, effort, file, outline } from './files.js';
import { page } from './page.js';
import { app, chart, confirm, node, risk, settings, team } from './panels.js';
import { print, sheet } from './print.js';

export const pt: Messages = {
  page, common, figures, defaults, chart, node, confirm, risk, team, settings, app, print, sheet, effort, edit,
  outline, file, sample: SAMPLE,
};

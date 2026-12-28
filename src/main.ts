// Entry point: build the app, attach the keyboard, toolbar and leaving handlers, then start.
import { App } from './app/app.js';
import { installKeyboard } from './app/keyboard.js';
import { initShell } from './app/shell.js';
import { installLeaving, start } from './app/startup.js';
import { showStaticText } from './app/static-text.js';
import { installToolbar } from './app/toolbar.js';

showStaticText();
initShell();
const app = new App();
installKeyboard(app);
installToolbar(app);
installLeaving(app);
void start(app);

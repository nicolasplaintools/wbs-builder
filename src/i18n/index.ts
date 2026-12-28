// The words of the user interface, in the language in use. Read `msg` where the text is made, never at module level, so
// that the language can be set before anything is shown.
import { en, type Messages } from './en/index.js';

export type { Messages };
export const msg: Messages = en;

// The words of the print options as constants with short names: what the print covers (scope), how much it shows
// (content), the sheet orientation and the scale mode. Code compares against these, never against the bare strings.

// scope: the selected branch or the whole project
export const BRANCH = 'branch';
export const WHOLE = 'whole';

// content: with activities and effort, with effort only, names and codes only
export const FULL = 'full';
export const EFF = 'effort';
export const NAMES = 'names';

// orientation of the sheets
export const LAND = 'landscape';
export const PORT = 'portrait';

// scale mode: fit to a number of sheets, or a fixed percent
export const FIT = 'fit';
export const FIXED = 'fixed';

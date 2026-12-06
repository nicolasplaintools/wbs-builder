// The words the model is made of, as constants with short names: node types and kinds, views, effort units and
// statuses. Code compares against these, never against the bare strings (ESLint enforces it).

// node types
export const ACT = 'activity';
export const ELEM = 'element';

// node kinds that are not types
export const PROJ = 'project';
export const SUM = 'summary';
export const WP = 'workPackage';
export const PP = 'planningPackage';

// views
export const PLAN = 'plan';
export const PROG = 'progress';

// effort units
export const PH = 'ph';
export const PD = 'pd';

// progress statuses
export const TODO = 'notStarted';
export const WIP = 'inProgress';
export const DONE = 'done';
export const EST = 'needsEstimate';

// risk statuses
export const OPEN = 'open';
export const MITIGATED = 'mitigated';
export const CLOSED = 'closed';

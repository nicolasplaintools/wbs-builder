// English: the sample project, and why a file, an outline or an edit is refused.

export const SAMPLE = `Website Redesign
  Discovery
    User research
      - Interview stakeholders | 4 person-days
      - Analyse current traffic | 2 person-days
    Requirements
      - Write requirements document | 5 person-days
      - Review with client | 1 person-days
  Design
    Visual design
      - Design home page | 3 person-days
      - Design article template | 4 person-days
      - Design style guide | 3 person-days
    Prototype
  Build
    Front end
      - Implement templates | 12 person-days
      - Build component library | 8 person-days
      - Accessibility fixes
    Back end
      - Design API | 3 person-days
      - Build API | 10 person-days
    Content migration
      - Export old articles | 2 person-days
      - Import into the new system | 4 person-days
  Launch
    Testing
      - Write test plan | 2 person-days
      - Run test cycles | 6 person-days
    Go live
    Training`;

export const effort = {
  notNumber: 'Enter a plain number, like 3 or 2.5.',
  decimals: 'Use at most two decimals.',
  negative: 'Enter 0 or more.',
  tooLarge: (max: number): string => `Enter at most ${max.toLocaleString('en')}.`,
};

export const edit = {
  workPackageTakesNoPackages: 'A work package holds activities, so it cannot take child packages.',
  activitiesOnlyOnPackages: 'Activities go only onto work packages or planning packages.',
  rootCannotMove: 'The project root cannot be moved.',
  ontoActivity: 'Nothing can be dropped onto an activity.',
  intoItself: 'A node cannot move into its own subtree.',
  rating: (field: 'probability' | 'impact', min: number, max: number): string =>
    `The ${field} must be a whole number from ${min} to ${max}.`,
  riskTitle: 'A risk needs a title.',
  riskStatus: 'Unknown risk status.',
  riskFields: 'A risk needs a title, a probability and an impact.',
  memberName: 'A team member needs a name.',
  hours: 'Hours per day must be a number above 0 and up to 24.',
  unit: 'Unknown unit.',
  nameRequired: 'A name is required.',
  noActivitiesHere: 'This node cannot take activities.',
  badEffort: 'Invalid effort.',
  nothingToMark: 'There are no activities to mark as done.',
  roughNotHere: 'Only a package without activities or child packages takes a rough estimate.',
  rootCannotGo: 'The project root cannot be deleted.',
  noPackagesHere: 'This node cannot take child packages.',
  effortOnActivities: 'Only activities carry effort.',
  progressOnActivities: 'Only activities carry progress.',
};

export const outline = {
  mixedIndent: 'Mixes tabs and spaces in the indentation.',
  oddIndent: 'Indentation must be a multiple of 2 spaces (or use tabs).',
  effortFormat: 'Effort must look like "| 3 person-days" or "| 12 person-hours".',
  emptyName: 'The name is empty.',
  empty: 'The outline is empty.',
  roughWithChildren: 'Only a package with nothing below it takes a rough estimate; this one holds '
    + 'other lines. Start an activity line with "- " to give it effort.',
  firstLine: 'The first line must be the project name, not indented.',
  rootEffort: 'The project itself takes no effort.',
  oneRoot: 'Only one project root is allowed; indent this line.',
  tooDeep: 'Indented more than one level deeper than the line above.',
  activityChildren: 'An activity cannot have children.',
  activityUnderRoot: 'Activities cannot sit directly under the project.',
  holdsPackages: (name: string): string => `"${name}" already holds child packages, so it cannot take activities.`,
  holdsActivities: (name: string): string => `"${name}" already holds activities, so it cannot take child packages.`,
  line: (n: number, message: string): string => `Line ${n}: ${message}`,
  more: (n: number): string => `…and ${n} more`,
};

export const file = {
  neither: 'This is not a WBS file or a text outline.',
  neitherNamed: (name: string): string => `“${name}” is not a WBS file or a text outline.`,
  pickerOutline: 'WBS or outline',
  pickerFile: 'WBS file',
  notJson: 'This is not a WBS file: it is not valid JSON.',
  newer: (version: number, ours: number): string =>
    `This file was made with a newer version (${version}); this app reads version ${ours}.`,
  badVersion: (shown: string, ours: number): string =>
    `Invalid file version ${shown}; this app reads version ${ours}.`,
  missing: 'missing',
  hours: 'Invalid hours per day.',
  unit: 'Invalid display unit.',
  noChildren: (id: string): string => `Package ${id} has no children list.`,
  badRough: (id: string): string => `Package ${id} has an invalid rough estimate.`,
  mixed: (name: string): string => `"${name}" mixes child packages and activities.`,
  rootActivities: 'The project root cannot hold activities.',
  notPlanning: (name: string): string => `"${name}" has a rough estimate but is not a planning package.`,
  notWbs: 'This is not a WBS file.',
  noProject: 'The file is missing its project or nodes.',
  noRoot: 'The project root is missing.',
  ignoredProgress: (ids: string[]): string => `Ignored invalid progress values on ${ids.join(', ')}.`,
  nodeNoId: 'A node has no id.',
  nodeNoName: (id: string): string => `Node ${id} has no name.`,
  unknownResponsible: (id: string): string => `Node ${id} is assigned to someone who is not in the team.`,
  badId: (id: string): string => `The node id ${id} is not allowed.`,
  duplicateNode: (id: string): string => `Duplicate node id ${id}.`,
  unknownType: (id: string): string => `Node ${id} has an unknown type.`,
  badEffort: (id: string): string => `Activity ${id} has an invalid effort.`,
  orphans: 'The file contains nodes that are not part of the tree.',
  repeated: (id: string): string => `Node ${id} appears more than once in the tree.`,
  missingChild: (id: string, child: string): string => `Node ${id} lists a missing child ${child}.`,
  riskNoId: 'A risk has no id.',
  duplicateRisk: (id: string): string => `Duplicate risk id ${id}.`,
  riskOwner: (id: string): string => `Risk ${id} has an owner who is not in the team.`,
  riskNode: (id: string): string => `Risk ${id} belongs to a missing node.`,
  riskRating: (id: string): string => `Risk ${id} has an invalid probability or impact.`,
  riskStatus: (id: string): string => `Risk ${id} has an unknown status.`,
  riskNoTitle: (id: string): string => `Risk ${id} has no title.`,
  risksNotList: 'The risks of the file are not a list.',
  memberNoId: 'A team member has no id.',
  duplicateMember: (id: string): string => `Duplicate team member id ${id}.`,
  memberNoName: (id: string): string => `Team member ${id} has no name.`,
  teamNotList: 'The team of the file is not a list.',
};

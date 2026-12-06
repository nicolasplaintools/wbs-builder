// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import sonarjs from 'eslint-plugin-sonarjs';

// the words kept as constants, and the property names they are stored under
const WORD_GROUPS = [
  { from: 'src/model/vocab.ts', props: 'type|kind|view|unit|displayUnit|status',
    words: ['activity', 'element', 'project', 'summary', 'workPackage', 'planningPackage', 'plan', 'progress', 'ph',
      'pd', 'notStarted', 'inProgress', 'done', 'needsEstimate', 'open', 'mitigated', 'closed'] },
  { from: 'src/print/engine/words.ts', props: 'mode|scope|content|orientation|scaleMode',
    words: ['branch', 'whole', 'full', 'effort', 'names', 'landscape', 'portrait', 'fit', 'fixed'] },
];
const wordRules = ({ from, props, words }) => {
  const value = `Literal[value=/^(${words.join('|')})$/]`;
  const message = `Use the constant from ${from}.`;
  return [
    { selector: `BinaryExpression[operator=/^[!=]==$/] > ${value}`, message },
    { selector: `Property[key.name=/^(${props})$/] > ${value}`, message },
  ];
};

// A module that imports many others is usually doing many jobs: the import count is a cheap proxy for that.
const maxImports = {
  meta: { type: 'suggestion', schema: [{ type: 'object', properties: { max: { type: 'integer' } } }],
    messages: { many: 'This module imports {{count}} others (max {{max}}); it probably does too many jobs.' } },
  create(context) {
    const max = context.options[0]?.max ?? 15;
    const sources = new Set();
    return {
      ImportDeclaration(node) {
        sources.add(node.source.value);
      },
      'Program:exit'(node) {
        if (sources.size > max) {
          context.report({ node, messageId: 'many', data: { count: sources.size, max } });
        }
      },
    };
  },
};

export default tseslint.config(
  {
    ignores: ['.dependency-cruiser.cjs', 'dist/', 'node_modules/', 'spike/', 'public/',
      'src/print/engine/meta/glyphs.ts'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  sonarjs.configs.recommended,
  {
    // every sonarjs finding fails the build; the few that do not fit this code are switched off below
    rules: Object.fromEntries(Object.entries(sonarjs.configs.recommended.rules ?? {})
      .filter(([, level]) => level !== 'off' && level !== 0)
      .map(([r]) => [r, 'error'])),
  },
  {
    plugins: { local: { rules: { 'max-imports': maxImports } } },
    languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
    rules: {
      // code lines: blank lines and comments do not count, and one-statement-per-line braces make files longer
      'max-lines': ['error', { max: 400, skipBlankLines: true, skipComments: true }],
      'max-len': ['error', { code: 120, ignoreUrls: true }],
      'max-classes-per-file': ['error', 1],
      curly: ['error', 'all'], // a branch body always has braces
      indent: ['error', 2, { SwitchCase: 1, ignoredNodes: ['TemplateLiteral *'] }],
      'no-trailing-spaces': 'error',
      'brace-style': ['error', 'stroustrup'], // a block's statements always sit on their own indented lines
      // code-smell checks all fail the build
      complexity: ['error', 10],
      'max-depth': ['error', 3],
      'max-params': ['error', 4],
      'max-lines-per-function': ['error', { max: 50, skipBlankLines: true, skipComments: true }],
      '@typescript-eslint/no-unnecessary-condition': 'error',
      '@typescript-eslint/no-deprecated': 'error',
      '@typescript-eslint/no-dynamic-delete': 'error',
      // too stylistic for this code base
      'sonarjs/no-nested-conditional': 'off',
      // `x?: T | undefined` states the intent, and is the same type while exactOptionalPropertyTypes is off
      'sonarjs/no-redundant-optional': 'off',
      'sonarjs/no-alphabetical-sort': 'off', // used for equality checks on ids and names
      'sonarjs/deprecation': 'off', // same check as @typescript-eslint/no-deprecated
    },
  },
  { files: ['src/**/*.ts'], rules: { 'local/max-imports': ['error', { max: 15 }] } },
  {
    // the model's and the print options' words are compared and stored through the constants of
    // src/model/vocab.ts and src/print/engine/words.ts, never as bare strings
    files: ['src/**/*.ts'],
    rules: { 'no-restricted-syntax': ['error', ...WORD_GROUPS.flatMap(wordRules)] },
  },
  {
    // named constants instead of bare numbers where the logic lives; the drawing code (chart, panels, ui, present,
    // print, layout) is mostly coordinates and sizes and is left out
    files: ['src/model/**/*.ts', 'src/files/**/*.ts', 'src/app/**/*.ts'],
    rules: {
      '@typescript-eslint/no-magic-numbers': ['error', {
        ignore: [-1, 0, 1, 2], ignoreArrayIndexes: true, ignoreDefaultValues: true, ignoreEnums: true,
        ignoreReadonlyClassProperties: true, ignoreTypeIndexes: true,
      }],
    },
  },
  {
    // throwaway drivers and randomised generators are long and branchy by nature
    files: ['tests/**/*.ts', 'scripts/**/*.ts'],
    rules: {
      complexity: 'off',
      'max-depth': 'off',
      'max-params': 'off',
      'max-lines-per-function': 'off',
      'sonarjs/cognitive-complexity': 'off',
      'sonarjs/super-linear-regex': 'off', // they match their own fixtures, never untrusted text
    },
  },
  {
    // node:test's test() returns a promise that the runner itself awaits
    files: ['tests/**/*.test.ts'],
    rules: { '@typescript-eslint/no-floating-promises': 'off' },
  },
  {
    // these cases build malformed files on purpose, so the parsed JSON stays loosely typed
    files: ['tests/spec-files.test.ts', 'tests/io.test.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
    },
  },
  { files: ['eslint.config.js'], ...tseslint.configs.disableTypeChecked },
);

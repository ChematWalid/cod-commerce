// @ts-check
import eslint from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import tseslint from 'typescript-eslint';
import { carrierHttpConfig } from './carrier-http.mjs';
import { LINT_LIMITS } from './lint-limits.mjs';
import { numericIdConfig } from './numeric-id.mjs';
import { pluginBoundariesConfig } from './plugin-boundaries.mjs';
import { PLUGIN_ENTRY_IMPORT_PATTERNS, PLUGIN_ENTRY_SYNTAX, pluginEntryConfig } from './plugin-entry.mjs';
import { pluginStaticOptionsConfig } from './plugin-static-options.mjs';
import { processEnvConfig } from './process-env.mjs';
import {
  RAW_DATA_IMPORT_PATHS,
  RAW_DATA_IMPORT_PATTERNS,
  RAW_DATA_SYNTAX,
  rawDataAccessConfig,
} from './raw-data-access.mjs';

const TS_FILES = ['**/*.{ts,tsx,mts,cts}'];
const JS_FILES = ['**/*.{js,mjs,cjs}'];
const DOMAIN_FILES = ['**/plugins/*/domain/**'];
const SHARED_FILES = ['packages/shared/src/**'];
const MAGIC_NUMBER_FILES = ['**/plugins/*/domain/**', '**/plugins/*/application/**', 'packages/shared/src/**'];
// queues.ts is the queue registry: a table of named policy numbers (ADR 0013), the constants themselves.
const MAGIC_NUMBER_EXEMPT = [
  '**/constants.ts',
  'packages/shared/src/wilayas/**',
  'packages/shared/src/platform/**',
  'packages/shared/src/queues.ts',
];
const EVIDENCE_SCRIPTS = ['scripts/evidence/**'];
const SIZE_RULES = ['complexity', 'max-lines', 'max-lines-per-function', 'max-depth', 'max-params'];
const TEST_FILES = ['**/*.test.ts', '**/tests/**'];
const MIGRATION_FILES = ['apps/server/src/migrations/**'];
const FRAMEWORK_MODULES = ['@nestjs/*', '@vendure/*', 'typeorm', 'typeorm/*'];
/** The same modules as an esquery regex, for `import('@vendure/core').X` types, which `no-restricted-imports` skips. */
const FRAMEWORK_MODULE = '/^(@nestjs\\/|@vendure\\/|typeorm(\\/|$))/';
const FRAMEWORK_IMPORT_TYPES = [
  `TSImportType > TSLiteralType.argument > Literal[value=${FRAMEWORK_MODULE}]`,
  `TSImportType > Literal.source[value=${FRAMEWORK_MODULE}]`,
];
const DOMAIN_PURITY_MESSAGE = 'domain/ and @cod/shared stay framework-free (CLAUDE.md §3a.1)';
const APPLICATION_FILES = ['**/plugins/*/application/**'];
const APPLICATION_PURITY_MESSAGE =
  'application/ holds plain classes behind ports: no Nest, Vendure or TypeORM (CLAUDE.md §3a.2)';
/** The data access gate's entries, for the framework-free plugin layers that are also under that gate. */
const RAW_DATA_GATE = { syntax: RAW_DATA_SYNTAX, paths: RAW_DATA_IMPORT_PATHS, patterns: RAW_DATA_IMPORT_PATTERNS };
/**
 * `@cod/shared` is framework-free but not under the data access gate: it holds contracts and has no connection. Like
 * every package it is under the plugin entry gate.
 */
const PLUGIN_ENTRY_GATE = { syntax: PLUGIN_ENTRY_SYNTAX, paths: [], patterns: PLUGIN_ENTRY_IMPORT_PATTERNS };

/** The server app is under both gates; this block follows the two it merges, with the data access gate's exemptions. */
const serverAppGatesConfig = {
  files: ['apps/server/src/**'],
  ignores: rawDataAccessConfig.ignores,
  rules: {
    'no-restricted-syntax': ['error', ...RAW_DATA_SYNTAX, ...PLUGIN_ENTRY_SYNTAX],
    'no-restricted-imports': [
      'error',
      { paths: RAW_DATA_IMPORT_PATHS, patterns: [...RAW_DATA_IMPORT_PATTERNS, ...PLUGIN_ENTRY_IMPORT_PATTERNS] },
    ],
  },
};

/**
 * Forbids framework imports (type imports, `import('…')` types and dynamic `import()` included) in `files`. This block
 * replaces the options of both rules, so a file group that is also under the data access gate passes that gate's
 * entries as `gate` and gets them merged in.
 *
 * @param {string[]} files
 * @param {string} message
 * @param {typeof RAW_DATA_GATE | typeof PLUGIN_ENTRY_GATE} gate
 */
const frameworkFree = (files, message, gate) => ({
  files,
  rules: {
    'no-restricted-imports': [
      'error',
      {
        paths: gate.paths,
        patterns: [{ group: FRAMEWORK_MODULES, allowTypeImports: false, message }, ...gate.patterns],
      },
    ],
    'no-restricted-syntax': [
      'error',
      { selector: 'ImportExpression', message: `Dynamic import() is not allowed: ${message}` },
      ...FRAMEWORK_IMPORT_TYPES.map((selector) => ({ selector, message })),
      ...gate.syntax,
    ],
  },
});

const ignoredFiles = {
  ignores: [
    '**/dist/**',
    '**/.next/**',
    '**/.turbo/**',
    '**/coverage/**',
    '**/cache/dist/**',
    '**/src/gql/**',
    '.claude/**',
    'docs/**',
    // Run by ts-node from apps/server (P1.S6-sign.ts), outside every tsconfig; prettier still checks it.
    'scripts/evidence/*.ts',
    // The P4.S2 EXPLAIN script runs with ts-node from apps/server, outside every tsconfig.
    'scripts/perf/*.ts',
    '**/tests/fixtures/**',
  ],
};

const strictTypes = {
  files: TS_FILES,
  rules: {
    '@typescript-eslint/no-explicit-any': 'error',
    '@typescript-eslint/no-floating-promises': 'error',
    '@typescript-eslint/no-require-imports': 'error',
    'no-empty': ['error', { allowEmptyCatch: false }],
  },
};

const sizeLimits = {
  files: [...TS_FILES, ...JS_FILES],
  rules: {
    complexity: ['error', LINT_LIMITS.complexity],
    'max-lines': ['error', LINT_LIMITS.maxLines],
    'max-lines-per-function': ['error', { max: LINT_LIMITS.maxLinesPerFunction, IIFEs: true }],
    'max-depth': ['error', LINT_LIMITS.maxDepth],
    'max-params': ['error', LINT_LIMITS.maxParams],
  },
};

const magicNumbers = {
  files: MAGIC_NUMBER_FILES,
  ignores: MAGIC_NUMBER_EXEMPT,
  rules: {
    '@typescript-eslint/no-magic-numbers': [
      'error',
      {
        ignore: [0, 1, -1],
        ignoreEnums: true,
        ignoreReadonlyClassProperties: true,
        ignoreTypeIndexes: true,
      },
    ],
  },
};

const evidenceScripts = {
  // 2027-01-02 (issue 128): one-off scripts of finished sessions, kept as the record of how their evidence was made.
  files: EVIDENCE_SCRIPTS,
  rules: Object.fromEntries(SIZE_RULES.map((rule) => [rule, 'off'])),
};

const generatedMigrations = {
  // 2026-11-07 (P0.S2b-3, Task 9): migrations are generated SQL, one statement per line; the size limits of
  // CLAUDE.md §3a.3 would split a generated file by hand. Prettier ignores the folder for the same reason.
  files: MIGRATION_FILES,
  rules: { 'max-lines': 'off', 'max-lines-per-function': 'off' },
};

/**
 * The workspace ESLint flat config: type-checked TypeScript rules, the size limits of CLAUDE.md §3a.3,
 * domain and application purity (§3a.1, §3a.2) and plugin layer boundaries (§3a.2).
 *
 * @param {{ tsconfigRootDir: string }} options
 * @returns {import('eslint').Linter.Config[]}
 */
export function codEslintConfig({ tsconfigRootDir }) {
  return /** @type {import('eslint').Linter.Config[]} */ (
    tseslint.config(
      ignoredFiles,
      eslint.configs.recommended,
      tseslint.configs.strictTypeChecked,
      {
        languageOptions: {
          parserOptions: { projectService: { allowDefaultProject: ['*.mjs', '*.ts'] }, tsconfigRootDir },
        },
      },
      { files: JS_FILES, ...tseslint.configs.disableTypeChecked },
      strictTypes,
      sizeLimits,
      magicNumbers,
      pluginBoundariesConfig(tsconfigRootDir),
      pluginEntryConfig,
      rawDataAccessConfig,
      serverAppGatesConfig,
      pluginStaticOptionsConfig,
      processEnvConfig,
      carrierHttpConfig,
      numericIdConfig,
      frameworkFree(DOMAIN_FILES, DOMAIN_PURITY_MESSAGE, RAW_DATA_GATE),
      frameworkFree(SHARED_FILES, DOMAIN_PURITY_MESSAGE, PLUGIN_ENTRY_GATE),
      frameworkFree(APPLICATION_FILES, APPLICATION_PURITY_MESSAGE, RAW_DATA_GATE),
      {
        files: TEST_FILES,
        rules: { 'max-lines-per-function': 'off', '@typescript-eslint/no-magic-numbers': 'off' },
      },
      evidenceScripts,
      generatedMigrations,
      prettierConfig,
    )
  );
}

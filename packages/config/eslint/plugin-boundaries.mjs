// @ts-check
import boundaries from 'eslint-plugin-boundaries';
import { SERVER_SHARED_DASHBOARD_FILES } from './raw-data-access.mjs';

const BOUNDARY_FILES = ['plugins/**', '**/tests/fixtures/arch/plugins/**'];
const PLUGIN_LAYERS = ['domain', 'application', 'infrastructure', 'api', 'dashboard', 'tests'];
/** What a root file registers. `tests/` and `dashboard/` are outside the permission and data access gates. */
const SERVER_LAYERS = ['domain', 'application', 'infrastructure', 'api'];
/** The only files a plugin may keep outside its layer folders: entries, Nest module and tool configs. */
const PLUGIN_ROOT_FILES = [
  '**/plugins/*/index.ts',
  '**/plugins/*/desk.ts',
  '**/plugins/*/guard.ts',
  '**/plugins/*/member-access.ts',
  '**/plugins/*/invitations.ts',
  '**/plugins/*/kek-ring.ts',
  '**/plugins/*/provisioning.ts',
  '**/plugins/*/*.plugin.ts',
  '**/plugins/*/*.config.{ts,mts}',
];
const SAME_PLUGIN = '{{ from.element.captured.plugin }}';

/** Layers each layer may import, inside its own plugin (CLAUDE.md §3a.2). */
const ALLOWED_LAYER_IMPORTS = {
  domain: ['domain'],
  application: ['application', 'domain'],
  infrastructure: ['infrastructure', 'application', 'domain'],
  api: ['api', 'application', 'domain'],
  // D92: a dashboard is presentation only (ADR 0017) and reaches no layer of its plugin's core.
  dashboard: ['dashboard'],
  tests: PLUGIN_LAYERS,
};

/**
 * Layers are folder elements matched against the full path (`partialMatch: false`; the leading `**` also classifies
 * the architecture fixtures under `tests/fixtures` like real plugins). The few files a plugin keeps beside its layers
 * are a `plugin-root` file category; any other file under a plugin is unknown and fails `boundaries/no-unknown-files`.
 */
const boundaryElements = [
  ...PLUGIN_LAYERS.map((layer) => ({
    type: layer,
    pattern: `**/plugins/*/${layer}`,
    partialMatch: false,
    capture: ['root', 'plugin'],
  })),
];

/** The one file of another plugin that a dashboard may import: the merchant shell's page registry entry (D83). */
const SHELL_API_FILE = '**/plugins/merchant-shell/dashboard/shell-api.ts';

const boundaryFiles = [
  { pattern: PLUGIN_ROOT_FILES, category: 'plugin-root', capture: ['root', 'plugin'] },
  { pattern: SHELL_API_FILE, category: 'shell-api' },
  { pattern: SERVER_SHARED_DASHBOARD_FILES, category: 'dashboard-shared', capture: ['root', 'plugin'] },
];

const SAME_ROOT_PLUGIN = '{{ from.file.captured.plugin }}';
const ROOT_FILE = { categories: 'plugin-root', captured: { plugin: SAME_ROOT_PLUGIN } };

const boundaryPolicies = [
  ...Object.entries(ALLOWED_LAYER_IMPORTS).map(([from, targets]) => ({
    from: { element: { type: from } },
    allow: { to: { element: { type: targets, captured: { plugin: SAME_PLUGIN } } } },
  })),
  // Every dashboard may import the shell's entry, whichever plugin owns it.
  { from: { element: { type: 'dashboard' } }, allow: { to: { file: { categories: 'shell-api' } } } },
  // Tests may import the plugin's root files.
  {
    from: { element: { type: 'tests' } },
    allow: { to: { file: { categories: 'plugin-root', captured: { plugin: SAME_PLUGIN } } } },
  },
  // Order-ops tests place real orders through the intake's test kits: only intake creates a COD order (P4.S1, ADR 0009).
  {
    from: { element: { type: 'tests', captured: { plugin: 'order-ops' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'order-intake' } } } },
  },
  // Distribution's and carriers' tests boot the whole order chain and make real members (P4.S4, P5.S1): intake's orders, order-ops' chain,
  // team's members and roles, through those plugins' test kits; carriers' queue runs on platform-jobs' real BullMQ kit.
  {
    from: {
      element: {
        type: 'tests',
        captured: { plugin: '{distribution,carriers,tracking,returns,inventory,finance,profit}' },
      },
    },
    allow: { to: { element: { type: 'tests', captured: { plugin: '{order-intake,order-ops,team}' } } } },
  },
  {
    from: { element: { type: 'tests', captured: { plugin: 'carriers' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'platform-jobs' } } } },
  },
  // Their parcels are made by a real dispatch, so these tests use carriers' kit (P5.S2, P5.S3, P5.S4 on).
  {
    from: { element: { type: 'tests', captured: { plugin: '{tracking,returns,inventory,finance,profit,carrier-*}' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'carriers' } } } },
  },
  // A returned parcel is one tracking moved (P5.S3).
  {
    from: { element: { type: 'tests', captured: { plugin: '{returns,inventory,finance,profit}' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'tracking' } } } },
  },
  {
    from: { element: { type: 'tests', captured: { plugin: '{inventory,finance,profit}' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'returns' } } } },
  },
  {
    from: { element: { type: 'tests', captured: { plugin: '{simulator,profit}' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'finance' } } } },
  },
  // The profit of random histories is worked out over the goods inventory's own histories are made of (P6.S4, D6438).
  {
    from: { element: { type: 'tests', captured: { plugin: 'profit' } } },
    allow: { to: { element: { type: 'tests', captured: { plugin: 'inventory' } } } },
  },
  // Root files (entry, Nest module, tool configs) may import the server layers and each other, inside their own
  // plugin: never tests/, and of dashboard/ only the framework-free files an entry point re-exports.
  {
    from: { file: { categories: 'plugin-root' } },
    allow: { to: { element: { type: SERVER_LAYERS, captured: { plugin: SAME_ROOT_PLUGIN } } } },
  },
  {
    from: { file: { categories: 'plugin-root' } },
    allow: { to: { file: { categories: 'dashboard-shared', captured: { plugin: SAME_ROOT_PLUGIN } } } },
  },
  { from: { file: { categories: 'plugin-root' } }, allow: { to: { file: ROOT_FILE } } },
];

/**
 * Which layer of a plugin may import which (CLAUDE.md §3a.2).
 *
 * @param {string} tsconfigRootDir
 */
export const pluginBoundariesConfig = (tsconfigRootDir) => ({
  files: BOUNDARY_FILES,
  plugins: { boundaries },
  settings: {
    'import/resolver': { node: { extensions: ['.ts', '.tsx', '.mts', '.js'] } },
    // Patterns match paths relative to the repository root, not to the process cwd: a checkout under a dot
    // segment (.claude/worktrees/x) otherwise matches no element, as `**` skips dot segments (#222).
    'boundaries/root-path': tsconfigRootDir,
    'boundaries/elements': boundaryElements,
    'boundaries/files': boundaryFiles,
  },
  rules: {
    'boundaries/dependencies': [2, { default: 'disallow', policies: boundaryPolicies }],
    'boundaries/external': 'off',
    'boundaries/no-unknown-files': 'error',
  },
});

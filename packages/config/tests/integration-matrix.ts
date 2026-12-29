import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** One part of the CI integration matrix. */
export interface MatrixPart {
  part: string;
  command: string;
}

/** The command of shard `shard` of a package that has its own matrix parts. */
export const shardedCommand = (name: string, shard: number, shards = 2): string =>
  `pnpm exec turbo run test:integration --filter=${name} -- --shard=${String(shard)}/${String(shards)}`;

/** The command of a package that runs its whole integration suite in one part of its own. */
export const unshardedCommand = (name: string): string => `pnpm exec turbo run test:integration --filter=${name}`;

/** The command of the part that runs only `files` of a package's integration suite (vitest file filters). */
export const fileGroupCommand = (name: string, files: readonly string[]): string =>
  `pnpm exec turbo run test:integration --filter=${name} -- ${files.join(' ')}`;

/** The command of the part that runs every other file of the suite, so a new test file always lands in a part. */
export const restOfSuiteCommand = (name: string, files: readonly string[]): string =>
  `pnpm exec turbo run test:integration --filter=${name} -- ${files.map((file) => `--exclude=${file}`).join(' ')}`;

/**
 * The command of a part that runs the whole integration suites of several packages, one after the other:
 * `--concurrency=1`, because every plugin test server listens on Vendure's one default test port (EADDRINUSE).
 */
export const groupedCommand = (names: readonly string[]): string =>
  `pnpm exec turbo run test:integration --concurrency=1 ${names.map((name) => `--filter=${name}`).join(' ')}`;

const SERVER = '@cod/server';
const AUTH = '@cod/plugin-auth';
const RBAC = '@cod/plugin-rbac';
const TENANCY = '@cod/plugin-tenancy';
/** The catalog has parts of its own: `others` already uses most of its ten-minute budget (D2116). */
const CATALOG = '@cod/plugin-catalog';
/** Catalog-packs has a part of its own for the same reason (D2216). */
const CATALOG_PACKS = '@cod/plugin-catalog-packs';
/** Catalog-import too (D2216). */
const CATALOG_IMPORT = '@cod/plugin-catalog-import';
/**
 * The catalog files of part `catalog-1`; the rest run in `catalog-2`. The single catalog part took 9m37s, then overran
 * its ten-minute budget, and these two files are 279s of its 525s of tests. `--shard` cannot split them: they sort
 * next to each other by path hash, so its second shard would still hold 366s.
 */
export const CATALOG_HEAVY_FILES = [
  'tests/integration/permissions.int.test.ts',
  'tests/integration/isolation-sweep.int.test.ts',
] as const;
/** The packages whose suite runs as a file-group part plus a rest-of-suite part, with the group's files. */
const FILE_SPLITS: Readonly<Record<string, readonly string[]>> = { [CATALOG]: CATALOG_HEAVY_FILES };
/**
 * Collections have parts of their own too: `others` stays near its budget (D2328). One part ran 7.2-9.5 min and was
 * cancelled at its ten-minute limit (#280), so it runs in two shards.
 */
const COLLECTIONS = '@cod/plugin-collections-rules';
/** The offers run in two shards of their own (D2433): one part took 524 s of its ten minutes. */
const OFFERS = '@cod/plugin-offers';
/** Geo has a part of its own: `others` timed out at ten minutes once geo and delivery pricing joined it (#305). */
const GEO = '@cod/plugin-geo';
/** Delivery pricing runs in two shards: seven Vendure test-server suites, near ten minutes as one part (#305). */
const DELIVERY_PRICING = '@cod/plugin-delivery-pricing';
/** Team has a part of its own: its 17 files took 324 s of `others`, which then overran ten minutes (post-P3 audit). */
const TEAM = '@cod/plugin-team';
/** Order intake runs in two shards of its own: one part took 493 s of its ten minutes. */
const ORDER_INTAKE = '@cod/plugin-order-intake';
/** Order ops has a part of its own: its order-process and action suites boot Vendure test servers like intake's (P4.S1). */
/** Order-ops runs in two shards: 31 files took 552 s of tests and the part hit its ten-minute limit with the merge suite (P4.S5b). */
const ORDER_OPS = '@cod/plugin-order-ops';
/** Distribution has a part of its own: its settings, assignment and reclaim suites boot Vendure test servers (P4.S4). */
const DISTRIBUTION = '@cod/plugin-distribution';
/** Spam has a part of its own: its test-server suites grow through P4.S5 beside order intake's. */
const SPAM = '@cod/plugin-spam';
/** Customers has a part of its own: its test-server suites sit beside spam's (P4.S7). */
const CUSTOMERS = '@cod/plugin-customers';
/** Carriers runs in two shards: its account and dispatch suites boot Vendure test servers; one part took 9m35s. */
const CARRIERS = '@cod/plugin-carriers';
/** Tracking has a part of its own: its parcel suites boot Vendure test servers (P5.S2). */
const TRACKING = '@cod/plugin-tracking';
/** Returns runs in two shards: 21 files that boot Vendure test servers; one part was cancelled at its ten-minute limit. */
const RETURNS = '@cod/plugin-returns';
const INVENTORY = '@cod/plugin-inventory';
/** The Yalidine adapter has a part of its own: `others` is near its budget (P5.S4). */
const CARRIER_YALIDINE = '@cod/plugin-carrier-yalidine';
/** The Ecotrack adapter has a part of its own, like Yalidine's (P5.S5). */
const CARRIER_ECOTRACK = '@cod/plugin-carrier-ecotrack';
/** The adapters of P5.S6 share a part. */
const CARRIERS_A = ['@cod/plugin-carrier-zr', '@cod/plugin-carrier-maystro'] as const;
/** So has the Elogistia adapter (P5.S7). */
const CARRIER_ELOGISTIA = '@cod/plugin-carrier-elogistia';
const FINANCE = '@cod/plugin-finance';
const SIMULATOR = '@cod/plugin-simulator';
/** The platform plugins of part `platform-1` (D118). */
const PLATFORM_1 = [
  '@cod/plugin-platform-jobs',
  '@cod/plugin-platform-partitions',
  '@cod/plugin-platform-outbox',
] as const;
/** The platform plugins of part `platform-2` (D118). */
const PLATFORM_2 = [
  '@cod/plugin-platform-secrets',
  '@cod/plugin-platform-webhooks',
  '@cod/plugin-platform-flags',
] as const;
const othersExclusions = [
  SERVER,
  TENANCY,
  AUTH,
  RBAC,
  ...PLATFORM_1,
  ...PLATFORM_2,
  CATALOG,
  CATALOG_PACKS,
  CATALOG_IMPORT,
  COLLECTIONS,
  OFFERS,
  GEO,
  DELIVERY_PRICING,
  ORDER_INTAKE,
  ORDER_OPS,
  DISTRIBUTION,
  SPAM,
  CUSTOMERS,
  CARRIERS,
  TRACKING,
  RETURNS,
  INVENTORY,
  FINANCE,
  CARRIER_YALIDINE,
  CARRIER_ECOTRACK,
  ...CARRIERS_A,
  CARRIER_ELOGISTIA,
  SIMULATOR,
  TEAM,
]
  .map((name) => `--filter=!${name}`)
  .join(' ');

/** The parts of the matrix, in order (D51, D69, D118, D2116, D2216, D2328, D2433). */
export const EXPECTED_MATRIX_PARTS: readonly MatrixPart[] = [
  { part: 'others', command: `pnpm test:integration ${othersExclusions}` },
  { part: 'server-e2e-1', command: shardedCommand(SERVER, 1) },
  { part: 'server-e2e-2', command: shardedCommand(SERVER, 2) },
  { part: 'tenancy-1', command: shardedCommand(TENANCY, 1) },
  { part: 'tenancy-2', command: shardedCommand(TENANCY, 2) },
  { part: 'auth-1', command: shardedCommand(AUTH, 1) },
  { part: 'auth-2', command: shardedCommand(AUTH, 2) },
  { part: 'rbac-1', command: shardedCommand(RBAC, 1) },
  { part: 'rbac-2', command: shardedCommand(RBAC, 2) },
  { part: 'platform-1', command: groupedCommand(PLATFORM_1) },
  { part: 'platform-2', command: groupedCommand(PLATFORM_2) },
  { part: 'catalog-1', command: fileGroupCommand(CATALOG, CATALOG_HEAVY_FILES) },
  { part: 'catalog-2', command: restOfSuiteCommand(CATALOG, CATALOG_HEAVY_FILES) },
  { part: 'collections-rules-1', command: shardedCommand(COLLECTIONS, 1) },
  { part: 'collections-rules-2', command: shardedCommand(COLLECTIONS, 2) },
  { part: 'offers-1', command: shardedCommand(OFFERS, 1) },
  { part: 'offers-2', command: shardedCommand(OFFERS, 2) },
  { part: 'catalog-packs', command: unshardedCommand(CATALOG_PACKS) },
  { part: 'catalog-import', command: unshardedCommand(CATALOG_IMPORT) },
  { part: 'geo', command: unshardedCommand(GEO) },
  { part: 'delivery-pricing-1', command: shardedCommand(DELIVERY_PRICING, 1) },
  { part: 'delivery-pricing-2', command: shardedCommand(DELIVERY_PRICING, 2) },
  { part: 'order-intake-1', command: shardedCommand(ORDER_INTAKE, 1) },
  { part: 'order-intake-2', command: shardedCommand(ORDER_INTAKE, 2) },
  { part: 'order-ops-1', command: shardedCommand(ORDER_OPS, 1, 3) },
  { part: 'order-ops-2', command: shardedCommand(ORDER_OPS, 2, 3) },
  { part: 'order-ops-3', command: shardedCommand(ORDER_OPS, 3, 3) },
  { part: 'distribution', command: unshardedCommand(DISTRIBUTION) },
  { part: 'spam', command: unshardedCommand(SPAM) },
  { part: 'customers', command: unshardedCommand(CUSTOMERS) },
  { part: 'carriers-1', command: shardedCommand(CARRIERS, 1) },
  { part: 'carriers-2', command: shardedCommand(CARRIERS, 2) },
  { part: 'tracking-1', command: shardedCommand(TRACKING, 1) },
  { part: 'tracking-2', command: shardedCommand(TRACKING, 2) },
  { part: 'returns-1', command: shardedCommand(RETURNS, 1) },
  { part: 'returns-2', command: shardedCommand(RETURNS, 2) },
  { part: 'inventory-1', command: shardedCommand(INVENTORY, 1, 3) },
  { part: 'inventory-2', command: shardedCommand(INVENTORY, 2, 3) },
  { part: 'inventory-3', command: shardedCommand(INVENTORY, 3, 3) },
  { part: 'finance-1', command: shardedCommand(FINANCE, 1) },
  { part: 'finance-2', command: shardedCommand(FINANCE, 2) },
  { part: 'carrier-yalidine', command: unshardedCommand(CARRIER_YALIDINE) },
  { part: 'carrier-ecotrack', command: unshardedCommand(CARRIER_ECOTRACK) },
  { part: 'carriers-a', command: groupedCommand(CARRIERS_A) },
  { part: 'carrier-elogistia', command: unshardedCommand(CARRIER_ELOGISTIA) },
  { part: 'simulator', command: unshardedCommand(SIMULATOR) },
  { part: 'team', command: unshardedCommand(TEAM) },
];

/** True when a whole-suite `turbo` part runs `name`'s suite, alone or grouped: no shard and no file arguments. */
const inUnshardedPart = (commands: readonly string[], name: string): boolean =>
  commands.some(
    (command) =>
      command.startsWith('pnpm exec turbo run test:integration ') &&
      !command.includes(' -- ') &&
      command.split(' ').includes(`--filter=${name}`),
  );

/** True when `commands` hold both halves of `name`'s file split: its file group and the rest of its suite. */
const inFileSplitParts = (commands: readonly string[], name: string): boolean => {
  const files = FILE_SPLITS[name];
  if (files === undefined) return false;
  return [fileGroupCommand(name, files), restOfSuiteCommand(name, files)].every((part) => commands.includes(part));
};

const inEveryShard = (commands: readonly string[], name: string, shards: number): boolean =>
  Array.from({ length: shards }, (_, index) => shardedCommand(name, index + 1, shards)).every((shard) =>
    commands.includes(shard),
  );

/**
 * True when `commands` give `name` a part outside `others`: an unsharded one (alone or grouped), every shard, or both
 * halves of its file split.
 */
export const hasOwnPart = (commands: readonly string[], name: string): boolean =>
  inUnshardedPart(commands, name) ||
  inFileSplitParts(commands, name) ||
  [2, 3].some((shards) => inEveryShard(commands, name, shards));

/** The name of every workspace package with an integration suite. */
export function integrationPackages(repoRoot: string): string[] {
  return ['apps', 'packages', 'plugins']
    .flatMap((root) => readdirSync(join(repoRoot, root)).map((name) => join(repoRoot, root, name, 'package.json')))
    .filter((path) => existsSync(path))
    .map((path) => JSON.parse(readFileSync(path, 'utf8')) as { name: string; scripts?: Record<string, string> })
    .filter((manifest) => manifest.scripts?.['test:integration'] !== undefined)
    .map((manifest) => manifest.name);
}

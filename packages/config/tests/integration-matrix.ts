export interface MatrixPart {
  part: string;
  command: string;
}

const suitesOf = (...names: readonly string[]): string =>
  `pnpm exec turbo run test:integration ${names.map((name) => `--filter=${name}`).join(' ')}`;

const wholeSuite = (part: string, name: string): MatrixPart[] => [{ part, command: suitesOf(name) }];

const suitesOneAtATime = (part: string, names: readonly string[]): MatrixPart[] => [
  { part, command: `${suitesOf(...names)} --concurrency=1` },
];

const shards = (count: number): string[] =>
  Array.from({ length: count }, (_, index) => `--shard=${String(index + 1)}/${String(count)}`);

const numbered = (part: string, commands: readonly string[]): MatrixPart[] =>
  commands.map((command, index) => ({ part: `${part}-${String(index + 1)}`, command }));

const shardedSuite = (part: string, name: string, count: number): MatrixPart[] =>
  numbered(
    part,
    shards(count).map((shard) => `${suitesOf(name)} -- ${shard}`),
  );

const slowFilesThenRest = (
  part: string,
  name: string,
  slowFiles: readonly string[],
  restShards: number,
): MatrixPart[] => {
  const exclusions = slowFiles.map((file) => `--exclude=${file}`).join(' ');
  return numbered(part, [
    `${suitesOf(name)} -- ${slowFiles.join(' ')}`,
    ...shards(restShards).map((shard) => `${suitesOf(name)} -- ${exclusions} ${shard}`),
  ]);
};

const PERMISSIONS = 'tests/integration/permissions.int.test.ts';
const ISOLATION_SWEEP = 'tests/integration/isolation-sweep.int.test.ts';
const PROFIT_SIZE = 'tests/integration/profit-size.int.test.ts';
const PROFIT_SUMS = 'tests/integration/profit-views-sums.int.test.ts';

const OWN_PARTS: readonly MatrixPart[] = [
  ...shardedSuite('server-e2e', '@cod/server', 3),
  ...shardedSuite('tenancy', '@cod/plugin-tenancy', 2),
  ...shardedSuite('auth', '@cod/plugin-auth', 2),
  ...shardedSuite('rbac', '@cod/plugin-rbac', 2),
  ...suitesOneAtATime('platform-1', [
    '@cod/plugin-platform-jobs',
    '@cod/plugin-platform-partitions',
    '@cod/plugin-platform-outbox',
  ]),
  ...suitesOneAtATime('platform-2', [
    '@cod/plugin-platform-internal-auth',
    '@cod/plugin-platform-secrets',
    '@cod/plugin-platform-webhooks',
    '@cod/plugin-platform-flags',
  ]),
  ...slowFilesThenRest('catalog', '@cod/plugin-catalog', [PERMISSIONS, ISOLATION_SWEEP], 2),
  ...shardedSuite('collections-rules', '@cod/plugin-collections-rules', 3),
  ...slowFilesThenRest('offers', '@cod/plugin-offers', [PERMISSIONS], 1),
  ...shardedSuite('catalog-packs', '@cod/plugin-catalog-packs', 2),
  ...shardedSuite('catalog-import', '@cod/plugin-catalog-import', 2),
  ...wholeSuite('geo', '@cod/plugin-geo'),
  ...shardedSuite('delivery-pricing', '@cod/plugin-delivery-pricing', 2),
  ...shardedSuite('order-intake', '@cod/plugin-order-intake', 3),
  ...shardedSuite('order-ops', '@cod/plugin-order-ops', 4),
  ...wholeSuite('distribution', '@cod/plugin-distribution'),
  ...wholeSuite('spam', '@cod/plugin-spam'),
  ...wholeSuite('customers', '@cod/plugin-customers'),
  ...shardedSuite('carriers', '@cod/plugin-carriers', 2),
  ...shardedSuite('tracking', '@cod/plugin-tracking', 3),
  ...shardedSuite('returns', '@cod/plugin-returns', 3),
  ...shardedSuite('inventory', '@cod/plugin-inventory', 6),
  ...shardedSuite('finance', '@cod/plugin-finance', 5),
  ...slowFilesThenRest('profit', '@cod/plugin-profit', [PROFIT_SIZE, PROFIT_SUMS], 2),
  ...wholeSuite('carrier-yalidine', '@cod/plugin-carrier-yalidine'),
  ...wholeSuite('carrier-ecotrack', '@cod/plugin-carrier-ecotrack'),
  ...suitesOneAtATime('carriers-a', ['@cod/plugin-carrier-zr', '@cod/plugin-carrier-maystro']),
  ...wholeSuite('carrier-elogistia', '@cod/plugin-carrier-elogistia'),
  ...wholeSuite('simulator', '@cod/plugin-simulator'),
  ...shardedSuite('team', '@cod/plugin-team', 2),
];

const ownSuites = new Set(OWN_PARTS.flatMap(({ command }) => command.match(/(?<=--filter=)\S+/g) ?? []));

export const EXPECTED_MATRIX_PARTS: readonly MatrixPart[] = [
  {
    part: 'others',
    command: `pnpm test:integration ${[...ownSuites].map((name) => `--filter=!${name}`).join(' ')}`,
  },
  ...OWN_PARTS,
];

import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Seconds each browser test file takes in CI: the median of three runs of 2027-01-02 (#739). Vitest's own
 * shards split by a hash of the path, which put twice as much work in one part as in another. A file not listed
 * here still runs, weighed as a typical one.
 */
const SECONDS: Readonly<Record<string, number>> = {
  'account-menu': 43,
  'account-menu-close': 15,
  'archived-store': 31,
  'auth-flows': 8,
  carriers: 9,
  'catalog-editor': 22,
  'catalog-import': 26,
  'catalog-packs': 57,
  'catalog-products': 13,
  collections: 38,
  'dashboard-arabic': 10,
  'dashboard-branding': 5,
  'dashboard-resize': 8,
  'dashboard-rtl': 174,
  'delivery-pricing': 16,
  'delivery-pricing-stale': 14,
  dispatch: 28,
  'finance-costs': 5,
  'finance-profit-report': 8,
  'finance-profit-views': 13,
  'finance-wallets': 67,
  'found-parcel-order': 24,
  'general-settings': 22,
  inventory: 58,
  'inventory-missing': 23,
  'inventory-packaging': 12,
  'inventory-sheet': 28,
  'late-selects': 22,
  'login-refused': 31,
  offers: 40,
  'order-acceptance': 85,
  'order-acceptance-lost': 28,
  'order-acceptance-refused': 50,
  'order-edit': 6,
  'order-exchange': 16,
  'order-merge': 19,
  'order-packs': 84,
  'order-stock': 24,
  'parcel-ends': 46,
  'parcel-in-doubt': 31,
  'platform-flags': 44,
  'product-list-filter': 3,
  'product-study': 58,
  returns: 35,
  roles: 22,
  'shell-appearance': 82,
  'shell-nav': 66,
  'store-create': 27,
  'store-default-carrier': 7,
  'store-fee-group': 12,
  'store-switcher': 42,
  'team-members': 15,
  'team-row-actions': 12,
};

const TYPICAL_SECONDS = 24;

const secondsOf = (path: string): number =>
  SECONDS[path.slice(path.lastIndexOf('/') + 1).replace('.browser.test.ts', '')] ?? TYPICAL_SECONDS;

/** Deals the files, longest first, each to the part with the least time so far: every file lands in exactly one. */
export function splitByTime(paths: readonly string[], parts: number): string[][] {
  const bins = Array.from({ length: parts }, () => ({ seconds: 0, paths: [] as string[] }));
  const longestFirst = [...paths].sort((a, b) => secondsOf(b) - secondsOf(a) || a.localeCompare(b));
  for (const path of longestFirst) {
    const bin = bins.reduce((least, next) => (next.seconds < least.seconds ? next : least));
    bin.seconds += secondsOf(path);
    bin.paths.push(path);
  }
  return bins.map((bin) => bin.paths);
}

/** `--shard=i/n` by measured time instead of by path hash. */
export class TimeShardSequencer extends BaseSequencer {
  override shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { shard } = this.ctx.config;
    if (shard === undefined) return Promise.resolve(files);
    const paths = files.map((spec) => spec.moduleId);
    const mine = new Set(splitByTime(paths, shard.count)[shard.index - 1]);
    return Promise.resolve(files.filter((spec) => mine.has(spec.moduleId)));
  }
}

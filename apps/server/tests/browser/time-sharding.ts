import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Seconds each browser test file takes in CI: the median of four green runs of 2026-12-24 (#739). Vitest's own
 * shards split by a hash of the path, which put twice as much work in one part as in another. A file not listed
 * here still runs, weighed as a typical one.
 */
const SECONDS: Readonly<Record<string, number>> = {
  'account-menu': 44,
  'account-menu-close': 13,
  'auth-flows': 6,
  carriers: 9,
  'catalog-editor': 18,
  'catalog-import': 20,
  'catalog-packs': 60,
  'catalog-products': 11,
  collections: 31,
  'dashboard-arabic': 10,
  'dashboard-branding': 6,
  'dashboard-resize': 7,
  'dashboard-rtl': 84,
  'delivery-pricing': 16,
  'delivery-pricing-stale': 14,
  dispatch: 24,
  'general-settings': 20,
  'late-selects': 19,
  offers: 42,
  'order-exchange': 14,
  'order-merge': 15,
  'platform-flags': 35,
  'product-list-filter': 3,
  returns: 32,
  roles: 19,
  'shell-appearance': 78,
  'shell-nav': 59,
  'store-create': 27,
  'store-default-carrier': 7,
  'store-fee-group': 12,
  'store-switcher': 36,
  'team-members': 16,
  'team-row-actions': 10,
};

const TYPICAL_SECONDS = 16;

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

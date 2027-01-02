import { toBusinessId, toSnowflake } from '@cod/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProfitReportService } from '../../application/profit-report.service';
import type { ReportPorts, ReportRange } from '../../application/report-ports';
import type { ReportRow } from '../../domain/report-facts';

const SCOPE = { businessId: toBusinessId('9') };
const [OWN_STORE, FOREIGN_STORE] = [toSnowflake('7'), toSnowflake('8')];
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };
const SEES_ALL = { seesExpenses: true, seesRefunds: true };
const LOST: ReportRow = {
  ...{ line: 'stock-lost', day: '2026-12-10', category: null, isShared: false },
  ...{ amount: 0, unpricedProductIds: ['3'], unpricedPackagingIds: [] },
};

afterEach(() => {
  vi.useRealTimers();
});

function desk(rows: readonly ReportRow[] = [LOST], hasUntoldCosts = false) {
  const asked: ReportRange[] = [];
  const owedCount = vi.fn(() => Promise.resolve(2));
  const ports: ReportPorts = {
    reads: {
      rows: (_scope, range) => {
        asked.push(range);
        return Promise.resolve(rows);
      },
      orders: () => Promise.resolve({ delivered: 1, cameBack: 0, confirmed: 1, placed: 1 }),
      missingUnits: () => Promise.resolve(0),
    },
    changes: {
      count: () => Promise.resolve(3),
      newestFirst: () => Promise.reject(new Error('the report lists no change')),
    },
    refunds: { owedCount },
    fixedCosts: { areUntold: () => Promise.resolve(hasUntoldCosts) },
    stores: { has: (_scope, storeId) => Promise.resolve(storeId === OWN_STORE) },
    signals: { measured: (_view, _scope, work) => work() },
  };
  return { asked, owedCount, service: new ProfitReportService(ports) };
}

describe('the profit of a range', () => {
  it('runs from midnight of its first day to midnight after its last, in the time of the business', async () => {
    const { asked, service } = desk();

    await service.report(SCOPE, { ...DECEMBER, storeId: OWN_STORE }, SEES_ALL);

    expect(asked).toEqual([
      { from: new Date('2026-11-30T23:00:00Z'), before: new Date('2026-12-31T23:00:00Z'), storeId: OWN_STORE },
    ]);
  });

  it('says what is missing, as its checklist does', async () => {
    const { service } = desk();

    const { items, missingCount } = await service.health(SCOPE, DECEMBER, SEES_ALL);

    expect(items).toEqual([
      { key: 'buy-prices', count: 1 },
      { key: 'refunds-owed', count: 2 },
    ]);
    const report = await service.report(SCOPE, DECEMBER, SEES_ALL);
    expect([missingCount, report.missingCount, report.missing]).toEqual([2, 2, items]);
  });

  it('misses the fixed costs until they are added or said not to exist', async () => {
    const { service } = desk([], true);
    const seesNoRefunds = { ...SEES_ALL, seesRefunds: false };

    expect((await service.health(SCOPE, DECEMBER, seesNoRefunds)).items).toEqual([{ key: 'fixed-costs', count: 1 }]);
  });

  it.each<[string, readonly (string | null)[]]>([
    ['a product', ['3']],
    ['goods nobody knows the product of', [null]],
  ])(
    'is incomplete for %s without a buy price, and then always says that something is missing',
    async (_, products) => {
      const { service } = desk([{ ...LOST, unpricedProductIds: products }]);
      const seesNoRefunds = { ...SEES_ALL, seesRefunds: false };

      const { perDelivered, missingCount } = await service.report(SCOPE, DECEMBER, seesNoRefunds);

      expect([perDelivered, missingCount]).toEqual([{ state: 'incomplete' }, 1]);
      expect((await service.health(SCOPE, DECEMBER, seesNoRefunds)).items).toEqual([{ key: 'buy-prices', count: 1 }]);
    },
  );

  it('neither counts nor looks up the refunds for who may not see them', async () => {
    const { service, owedCount } = desk();
    const sight = { ...SEES_ALL, seesRefunds: false };

    expect((await service.health(SCOPE, DECEMBER, sight)).items).toEqual([{ key: 'buy-prices', count: 1 }]);
    expect((await service.report(SCOPE, DECEMBER, sight)).missing).toEqual([{ key: 'buy-prices', count: 1 }]);
    expect(owedCount).not.toHaveBeenCalled();
  });

  it("of a store that is not the business's own is not found, and nothing is read", async () => {
    const { asked, service } = desk();
    const query = { ...DECEMBER, storeId: FOREIGN_STORE };
    const refusal = { code: 'finance.store-not-found' };

    await expect(service.report(SCOPE, query, SEES_ALL)).rejects.toMatchObject(refusal);
    await expect(service.health(SCOPE, query, SEES_ALL)).rejects.toMatchObject(refusal);
    expect(asked).toEqual([]);
  });

  it('says how often it changed since it ended, and nothing while it runs', async () => {
    const { service } = desk();
    vi.useFakeTimers({ toFake: ['Date'] });

    vi.setSystemTime(new Date('2026-12-31T22:59:59Z'));
    expect((await service.report(SCOPE, DECEMBER, SEES_ALL)).changedSince).toBeNull();
    vi.setSystemTime(new Date('2026-12-31T23:00:00Z'));
    expect((await service.report(SCOPE, DECEMBER, SEES_ALL)).changedSince).toBe(3);
  });

  it('tells what belongs to no store only when one store is asked for', async () => {
    const { service } = desk();

    expect((await service.report(SCOPE, DECEMBER, SEES_ALL)).sharedElsewhere).toBeNull();
    expect((await service.report(SCOPE, { ...DECEMBER, storeId: OWN_STORE }, SEES_ALL)).sharedElsewhere).toBe(0);
  });
});

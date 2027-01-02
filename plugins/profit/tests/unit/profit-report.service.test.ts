import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { ProfitReportService } from '../../application/profit-report.service';
import type { ReportPorts, ReportRange } from '../../application/report-ports';
import type { ReportRow } from '../../domain/report-facts';

const SCOPE = { businessId: toBusinessId('9') };
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };
const SEES_ALL = { seesCategories: true, seesRefunds: true };
const LOST: ReportRow = {
  ...{ line: 'stock-lost', day: '2026-12-10', category: null, isShared: false },
  ...{ amount: 0, isUnknown: true, unpricedProductIds: ['3'] },
};

function desk() {
  const asked: ReportRange[] = [];
  const owedCount = vi.fn(() => Promise.resolve(2));
  const ports: ReportPorts = {
    reads: {
      rows: (_scope, range) => {
        asked.push(range);
        return Promise.resolve([LOST]);
      },
      orders: () => Promise.resolve({ delivered: 1, cameBack: 0, confirmed: 1, placed: 1 }),
      missingUnits: () => Promise.resolve(0),
    },
    refunds: { owedCount },
    stores: { has: (_scope, storeId) => Promise.resolve(storeId === '7') },
    signals: { measured: (_view, _scope, work) => work() },
  };
  return { asked, owedCount, service: new ProfitReportService(ports) };
}

describe('the profit of a range', () => {
  it('runs from midnight of its first day to midnight after its last, in the time of the business', async () => {
    const { asked, service } = desk();

    await service.report(SCOPE, { ...DECEMBER, storeId: '7' }, SEES_ALL);

    expect(asked).toEqual([
      { from: new Date('2026-11-30T23:00:00Z'), before: new Date('2026-12-31T23:00:00Z'), storeId: '7' },
    ]);
  });

  it('says how many things are missing, as its checklist does', async () => {
    const { service } = desk();

    const { items, missingCount } = await service.health(SCOPE, DECEMBER, SEES_ALL);

    expect(items).toEqual([
      { key: 'buy-prices', count: 1 },
      { key: 'refunds-owed', count: 2 },
    ]);
    expect([missingCount, (await service.report(SCOPE, DECEMBER, SEES_ALL)).missingCount]).toEqual([2, 2]);
  });

  it('neither counts nor looks up the refunds for who may not see them', async () => {
    const { service, owedCount } = desk();
    const sight = { ...SEES_ALL, seesRefunds: false };

    expect((await service.health(SCOPE, DECEMBER, sight)).items).toEqual([{ key: 'buy-prices', count: 1 }]);
    expect((await service.report(SCOPE, DECEMBER, sight)).missingCount).toBe(1);
    expect(owedCount).not.toHaveBeenCalled();
  });

  it("of a store that is not the business's own is not found, and nothing is read", async () => {
    const { asked, service } = desk();
    const query = { ...DECEMBER, storeId: '8' };
    const refusal = { code: 'finance.store-not-found' };

    await expect(service.report(SCOPE, query, SEES_ALL)).rejects.toMatchObject(refusal);
    await expect(service.health(SCOPE, query, SEES_ALL)).rejects.toMatchObject(refusal);
    expect(asked).toEqual([]);
  });

  it('tells what belongs to no store only when one store is asked for', async () => {
    const { service } = desk();

    expect((await service.report(SCOPE, DECEMBER, SEES_ALL)).sharedElsewhere).toBeNull();
    expect((await service.report(SCOPE, { ...DECEMBER, storeId: '7' }, SEES_ALL)).sharedElsewhere).toBe(0);
  });
});

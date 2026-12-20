import { RequestTenantScope } from '@cod/plugin-tenancy';
import { SPAM_SETTINGS_DEFAULTS, type StoreId, type TenantScope, toBusinessId, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { DailySummary } from '../../application/daily-summary.service';
import type { DailySummaryLedger, SummaryStore } from '../../application/ports/daily-summary.port';
import type { HeldOrdersPort } from '../../application/ports/held-orders.port';
import { SUMMARY_STORE_PAGE } from '../../domain/constants';
import type { SummaryState } from '../../domain/summary-schedule';

const EVENING = new Date('2026-12-04T21:00:00.000Z');
const scopeOf = (businessId: string): TenantScope => new RequestTenantScope({} as never, toBusinessId(businessId));

/** Stores `1..count` of business 7; `states` overrides a store's state, the rest read the defaults. */
function aRun(count: number, states: Record<string, SummaryState> = {}) {
  const sent: string[] = [];
  const failures: string[] = [];
  const stores: SummaryStore[] = Array.from({ length: count }, (_, index) => ({
    scope: scopeOf('7'),
    storeId: toStoreId(String(index + 1)),
  }));
  const ledger: DailySummaryLedger = {
    stateOf: (_scope, storeId) =>
      Promise.resolve(states[storeId] ?? { settings: { ...SPAM_SETTINGS_DEFAULTS }, lastSummaryOn: null }),
    send: (_scope, storeId, day, heldCount) => {
      if (storeId === '3') return Promise.reject(new Error('db down'));
      sent.push(`${storeId}:${day}:${String(heldCount)}`);
      return Promise.resolve(true);
    },
  };
  const held = {
    counts: (_scope: TenantScope, ids: readonly StoreId[]) =>
      Promise.resolve(ids.map((storeId) => ({ storeId, heldCount: Number(storeId) * 10 }))),
  } as unknown as HeldOrdersPort;
  const directory = {
    activeStoresAfter: (after: StoreId | undefined, limit: number) =>
      Promise.resolve(
        stores.filter((store) => after === undefined || BigInt(store.storeId) > BigInt(after)).slice(0, limit),
      ),
  };
  const service = new DailySummary({
    stores: directory,
    ledger,
    held,
    onFailure: (store) => failures.push(store.storeId),
  });
  return { service, sent, failures };
}

describe('the daily spam summary run', () => {
  it('sends each due store its held count, and skips a store whose toggle is off', async () => {
    // Arrange
    const off = { settings: { ...SPAM_SETTINGS_DEFAULTS, summaryEnabled: false }, lastSummaryOn: null };
    const { service, sent } = aRun(2, { '2': off });

    // Act
    const outcome = await service.run(EVENING);

    // Assert
    expect(outcome).toEqual({ sent: 1, failed: 0 });
    expect(sent).toEqual(['1:2026-12-04:10']);
  });

  it('reads every page of stores, and one store failing does not stop the others', async () => {
    // Arrange
    const { service, sent, failures } = aRun(SUMMARY_STORE_PAGE + 2);

    // Act
    const outcome = await service.run(EVENING);

    // Assert
    expect(outcome).toEqual({ sent: SUMMARY_STORE_PAGE + 1, failed: 1 });
    expect(failures).toEqual(['3']);
    expect(sent).toHaveLength(SUMMARY_STORE_PAGE + 1);
  });

  it('sends nothing before the local summary time', async () => {
    // Arrange
    const { service, sent } = aRun(2);

    // Act
    const outcome = await service.run(new Date('2026-12-04T10:00:00.000Z'));

    // Assert
    expect(outcome).toEqual({ sent: 0, failed: 0 });
    expect(sent).toEqual([]);
  });
});

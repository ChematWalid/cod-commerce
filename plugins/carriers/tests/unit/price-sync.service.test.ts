import {
  type BusinessId,
  CarrierAuthError,
  CarrierNoAnswerError,
  CarrierRateLimitedError,
  type CarrierPriceProblem,
  DomainError,
  toBusinessId,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure } from '../../application/carrier-calls';
import { PriceSyncService } from '../../application/price-sync.service';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { AccountPrices } from '../../domain/ports/price-sync.port';
import { PRICE_REFRESH_MS, PRICE_RETRY_MS, PRICE_RUN_MS, priceSyncViewOf } from '../../domain/price-sync';
import { FakeCarrier } from '../fixtures/fake-carrier';

const NOW = new Date('2026-12-22T10:00:00.000Z');
const BUSINESS = toBusinessId('1');

class Unmergeable extends DomainError {
  readonly code = 'delivery-pricing.rates-invalid';
}

const accountOf = (id: string, over: Partial<CarrierAccountRecord> = {}) =>
  ({
    id,
    system: 'ecotrack',
    credentialsVersion: 1,
    credentialsUnchecked: false,
    pricesDueAt: NOW,
    pricesSyncedAt: null,
    pricesProblem: null,
    ...over,
  }) as CarrierAccountRecord;

/** The service over in-memory accounts of one business; `sync` is what delivery-pricing does for an account. */
function world(
  accounts: CarrierAccountRecord[],
  sync: AccountPrices['syncAccount'],
  checkFailure?: CarrierCallFailure,
) {
  const rows = new Map(accounts.map((account) => [account.id, account]));
  const clock = { ms: NOW.getTime() };
  const reported: string[] = [];
  const service = new PriceSyncService({
    due: {
      pricesDue: () => Promise.resolve([...rows.keys()].map((accountId) => ({ accountId, businessId: BUSINESS }))),
    },
    scopes: { of: (businessId: BusinessId) => Promise.resolve({ businessId }) },
    accounts: {
      find: (_scope, id) => Promise.resolve(rows.get(id) ?? null),
      note: (_scope, id, note, guard = {}) => {
        const row = rows.get(id);
        const isStill =
          row !== undefined &&
          (guard.pricesDueAt === undefined || guard.pricesDueAt.getTime() === row.pricesDueAt?.getTime()) &&
          (guard.credentialsVersion ?? row.credentialsVersion) === row.credentialsVersion;
        if (isStill) rows.set(id, { ...row, ...note });
        return Promise.resolve(isStill);
      },
    },
    calls: {
      call: async (_scope, id, work) => {
        if (checkFailure !== undefined) return { ok: false, failure: checkFailure };
        const account = { accountId: id, credentialsVersion: rows.get(id)?.credentialsVersion ?? 0 };
        return { ok: true, value: await work(new FakeCarrier(), account as never, {} as never) };
      },
    },
    prices: { syncAccount: sync },
    signals: {
      ended: ({ accountId, result }) => reported.push(`${accountId} ${result}`),
      faulted: ({ accountId, error }) => reported.push(`${accountId} ${error}`),
    },
    now: () => new Date(clock.ms),
  });
  const row = (id: string) => rows.get(id) as CarrierAccountRecord;
  return { service, rows, row, clock, reported };
}

const later = (ms: number) => new Date(NOW.getTime() + ms);

describe('PriceSyncService', () => {
  it('notes a sync that worked and looks again a day later', async () => {
    // Arrange
    const { service, row, reported } = world([accountOf('7', { pricesProblem: 'unavailable' })], () =>
      Promise.resolve('synced'),
    );

    // Act
    const counts = await service.run();

    // Assert
    expect(counts).toEqual({ synced: 1, unsynced: 0, failed: 0 });
    expect(row('7')).toMatchObject({
      pricesSyncedAt: NOW,
      pricesProblem: null,
      pricesDueAt: later(PRICE_REFRESH_MS),
    });
    expect(priceSyncViewOf(row('7'))).toEqual({ syncedAt: NOW.toISOString(), problem: null, pending: false });
    expect(reported).toEqual(['7 synced']);
  });

  it.each<{
    when: string;
    sync: AccountPrices['syncAccount'];
    problem: CarrierPriceProblem;
    dueAt: Date | null;
    pending: boolean;
  }>([
    {
      when: 'no fee group names it',
      sync: () => Promise.resolve('unused'),
      problem: 'unused',
      dueAt: null,
      pending: false,
    },
    {
      when: 'the sign-in is refused',
      sync: () => Promise.reject(new CarrierAuthError()),
      problem: 'auth',
      dueAt: null,
      pending: false,
    },
    {
      when: 'the carrier gives none',
      sync: () => Promise.resolve('skipped'),
      problem: 'no_prices',
      dueAt: later(PRICE_REFRESH_MS),
      pending: false,
    },
    {
      when: 'they cannot be written',
      sync: () => Promise.reject(new Unmergeable('x')),
      problem: 'unusable',
      dueAt: later(PRICE_REFRESH_MS),
      pending: false,
    },
    {
      when: 'nothing answers',
      sync: () => Promise.reject(new CarrierNoAnswerError()),
      problem: 'unavailable',
      dueAt: later(PRICE_RETRY_MS),
      pending: true,
    },
    {
      when: 'the carrier asks for a pause',
      sync: () => Promise.reject(new CarrierRateLimitedError(90)),
      problem: 'rate_limited',
      dueAt: later(90_000),
      pending: true,
    },
  ])('says why when $when', async ({ sync, problem, dueAt, pending }) => {
    // Arrange
    const before = new Date('2026-12-20T10:00:00.000Z');
    const { service, row } = world([accountOf('7', { pricesSyncedAt: before })], sync);

    // Act
    await service.run();

    // Assert
    expect(row('7')).toMatchObject({ pricesProblem: problem, pricesDueAt: dueAt, pricesSyncedAt: before });
    // The last good time stays shown beside the reason.
    const view = priceSyncViewOf({ ...row('7'), pricesSyncedAt: null });
    expect(view).toEqual({ syncedAt: null, problem, pending });
  });

  it('first checks credentials that never were, and drops the mark once they are accepted', async () => {
    // Arrange
    const { service, row } = world([accountOf('7', { credentialsUnchecked: true })], () => Promise.resolve('unused'));

    // Act
    await service.run();

    // Assert
    expect(row('7').credentialsUnchecked).toBe(false);
  });

  it.each<[CarrierCallFailure, CarrierPriceProblem, Date | null, boolean]>([
    // A sign-in that may be wrong is not tried every few minutes: the carrier could lock the account.
    [{ kind: 'no_answer' }, 'unavailable', later(PRICE_REFRESH_MS), false],
    [{ kind: 'auth' }, 'auth', null, false],
    [{ kind: 'rate_limited', retryAfterSeconds: 60 }, 'rate_limited', later(60_000), true],
  ])('keeps the mark and asks for no price after a check that ends in %o', async (failure, problem, dueAt, pending) => {
    // Arrange
    let isAsked = false;
    const sync: AccountPrices['syncAccount'] = () => {
      isAsked = true;
      return Promise.resolve('synced');
    };
    const { service, row } = world([accountOf('7', { credentialsUnchecked: true })], sync, failure);

    // Act
    await service.run();

    // Assert
    expect(row('7')).toMatchObject({ credentialsUnchecked: true, pricesProblem: problem, pricesDueAt: dueAt });
    expect(priceSyncViewOf(row('7')).pending).toBe(pending);
    expect(isAsked).toBe(false);
  });

  it('leaves an account due that was asked for again during its sync', async () => {
    // Arrange
    const again = new Date(NOW.getTime() + 5_000);
    const { service, row, rows } = world([accountOf('7')], () => {
      rows.set('7', { ...(rows.get('7') as CarrierAccountRecord), pricesDueAt: again });
      return Promise.resolve('synced');
    });

    // Act
    await service.run();

    // Assert
    expect(row('7')).toMatchObject({ pricesDueAt: again, pricesSyncedAt: null });
    expect(priceSyncViewOf(row('7')).pending).toBe(true);
  });

  it('goes on after an account that fails on our side, which is due again once its claim is over', async () => {
    // Arrange
    const { service, row, reported } = world([accountOf('7'), accountOf('8')], (_scope, id) =>
      id === '7' ? Promise.reject(new TypeError('secret')) : Promise.resolve('synced'),
    );

    // Act
    const counts = await service.run();

    // Assert
    expect(counts).toEqual({ synced: 1, unsynced: 0, failed: 1 });
    expect(row('7').pricesDueAt?.getTime()).toBeGreaterThan(NOW.getTime());
    expect(reported).toEqual(['7 TypeError', '8 synced']);
  });

  it('starts no account it has no time for, nor one that is no longer due', async () => {
    // Arrange
    const asked: string[] = [];
    const { service, clock } = world(
      [accountOf('6', { pricesDueAt: null }), accountOf('7'), accountOf('8')],
      (_s, id) => {
        asked.push(id);
        clock.ms += PRICE_RUN_MS + 1;
        return Promise.resolve('synced');
      },
    );

    // Act
    await service.run();

    // Assert
    expect(asked).toEqual(['7']);
  });
});

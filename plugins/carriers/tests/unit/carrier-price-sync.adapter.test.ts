import { asOperationContext, type VolumetricRule } from '@cod/plugin-delivery-pricing';
import {
  type CarrierAdapter,
  type CarrierCapabilities,
  type CarrierRate,
  type TenantScope,
  toBusinessId,
  toSnowflake,
  toStoreId,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierCallFailure, CarrierCalls } from '../../application/carrier-calls';
import type { CarrierAccountRecord } from '../../domain/ports/account-store.port';
import type { CarrierCallAccount } from '../../domain/ports/carrier-call.port';
import { RegisteredCarrierPrices } from '../../infrastructure/carrier-price-sync.adapter';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';
import { NO_HTTP } from '../fixtures/no-http';

const CTX = asOperationContext({});
const SCOPE = { businessId: toBusinessId('1'), storeId: toStoreId('11') };
const ACCOUNT_ID = toSnowflake('77');
const ACCOUNT: CarrierCallAccount = {
  accountId: ACCOUNT_ID,
  system: FAKE_SYSTEM,
  autoValidate: false,
  credentials: { token: 'synthetic' },
  config: {},
  status: 'active',
  credentialsVersion: 0,
  silence: { silentSince: null, unansweredAt: null },
};
const RATE: CarrierRate = { provinceCode: '16', codeOns: null, home: 700, desk: 450 };
const CALL = { signal: new AbortController().signal, http: NO_HTTP(new AbortController().signal) };

/** Accounts no test here asks for. */
const NO_ACCOUNTS = {
  find: () => Promise.resolve(null),
  lock: () => Promise.resolve(null),
  note: () => Promise.resolve(false),
};

type SyncPrices = NonNullable<CarrierAdapter['syncPrices']>;

/** The port over a guarded call that goes ahead for business 1's one account, or fails with `failure`. */
function pricesOf(syncPrices?: SyncPrices, failure?: CarrierCallFailure): RegisteredCarrierPrices {
  const adapter: CarrierAdapter = Object.assign(new FakeCarrier(), syncPrices === undefined ? {} : { syncPrices });
  const call: CarrierCalls['call'] = async ({ businessId }, id, work) => {
    if (failure !== undefined) return { ok: false, failure };
    if (businessId !== SCOPE.businessId || id !== ACCOUNT_ID)
      return { ok: false, failure: { kind: 'account_missing' } };
    return { ok: true, value: await work(adapter, ACCOUNT, CALL) };
  };
  return new RegisteredCarrierPrices({ call }, { register: () => undefined }, NO_ACCOUNTS, { find: () => adapter });
}

describe('RegisteredCarrierPrices (D5116)', () => {
  it.each([
    ['none', null],
    ['no wilaya served', []],
    ['prices', [RATE]],
  ])("answers what the group's carrier answers: %s", async (_label, answer) => {
    // Arrange
    const asked: unknown[] = [];
    const prices = pricesOf((...args) => {
      asked.push(...args);
      return Promise.resolve(answer);
    });

    // Act
    const rates = await prices.ratesFor(CTX, SCOPE, ACCOUNT_ID);

    // Assert
    expect(rates).toEqual(answer);
    expect(asked).toEqual([ACCOUNT, CALL]);
  });

  it('answers none, asking no carrier, for no account, an unknown one and another business', async () => {
    // Arrange
    const prices = pricesOf(() => Promise.reject(new Error('the carrier was asked')));

    // Act
    const answers = [
      await prices.ratesFor(CTX, SCOPE, null),
      await prices.ratesFor(CTX, SCOPE, toSnowflake('78')),
      await prices.ratesFor(CTX, { ...SCOPE, businessId: toBusinessId('2') }, ACCOUNT_ID),
    ];

    // Assert
    expect(answers).toEqual([null, null, null]);
  });

  it('answers none for a carrier that gives no prices, and for a suspended business', async () => {
    // Act
    const answers = [
      await pricesOf().ratesFor(CTX, SCOPE, ACCOUNT_ID),
      await pricesOf(undefined, { kind: 'business_suspended' }).ratesFor(CTX, SCOPE, ACCOUNT_ID),
    ];

    // Assert
    expect(answers).toEqual([null, null]);
  });

  it.each([
    ['makes its prices due', true, ['77']],
    ['leaves an account without prices alone', false, []],
  ])("holds a fee group's account in the caller's transaction, and %s", async (_label, givesPrices, due) => {
    // Arrange
    const asked: { readonly scope: TenantScope; readonly id: string }[] = [];
    const noted: string[] = [];
    const prices = new RegisteredCarrierPrices(
      { call: () => Promise.reject(new Error('the carrier was asked')) },
      { register: () => undefined },
      {
        ...NO_ACCOUNTS,
        lock: (scope, id) => {
          asked.push({ scope, id });
          return Promise.resolve(id === ACCOUNT_ID ? ({ system: FAKE_SYSTEM } as CarrierAccountRecord) : null);
        },
        note: (_scope, id, { pricesDueAt }) => {
          if (pricesDueAt instanceof Date) noted.push(id);
          return Promise.resolve(true);
        },
      },
      { find: () => new FakeCarrier({ capabilities: { prices: givesPrices } }) },
    );

    // Act
    const answers = [
      await prices.holdsAccount(CTX, SCOPE, ACCOUNT_ID),
      await prices.holdsAccount(CTX, SCOPE, toSnowflake('78')),
    ];

    // Assert
    expect(answers).toEqual([true, false]);
    expect(noted).toEqual(due);
    expect(asked[0]).toMatchObject({ scope: { ctx: CTX, businessId: SCOPE.businessId }, id: ACCOUNT_ID });
  });

  const VOLUMETRIC = { volumetric: true, volumetricCm3PerKg: 5000 };
  it.each<[string, Partial<CarrierCapabilities>, number | null, VolumetricRule | null]>([
    ['the rule of an account that bills volume', VOLUMETRIC, 3, { allowanceKg: 3, cm3PerKg: 5000 }],
    ['an allowance of 0 as one', VOLUMETRIC, 0, { allowanceKg: 0, cm3PerKg: 5000 }],
    ['none without an allowance', VOLUMETRIC, null, null],
    ['none for a carrier that does not bill volume', { volumetricCm3PerKg: 5000 }, 3, null],
    ['none for a carrier that gives no divisor', { volumetric: true }, 3, null],
  ])('answers, taking no lock, %s', async (_label, capabilities, volumetricAllowance, rule) => {
    // Arrange
    const asked: { readonly scope: TenantScope; readonly id: string }[] = [];
    const account = { system: FAKE_SYSTEM, volumetricAllowance } as CarrierAccountRecord;
    const prices = new RegisteredCarrierPrices(
      { call: () => Promise.reject(new Error('the carrier was asked')) },
      { register: () => undefined },
      {
        ...NO_ACCOUNTS,
        find: (scope, id) => {
          asked.push({ scope, id });
          return Promise.resolve(scope.businessId === SCOPE.businessId && id === ACCOUNT_ID ? account : null);
        },
        lock: () => Promise.reject(new Error('the account was locked')),
      },
      { find: () => new FakeCarrier({ capabilities }) },
    );

    // Act
    const own = await prices.volumetricRuleOf(CTX, SCOPE, ACCOUNT_ID);
    const ofAnother = await prices.volumetricRuleOf(CTX, { ...SCOPE, businessId: toBusinessId('2') }, ACCOUNT_ID);

    // Assert
    expect([own, ofAnother]).toEqual([rule, null]);
    expect(asked).toHaveLength(2);
  });

  it.each<[CarrierCallFailure, string]>([
    [{ kind: 'auth' }, 'carriers.auth-failed'],
    [{ kind: 'credentials_unreadable' }, 'carriers.auth-failed'],
    [{ kind: 'rate_limited', retryAfterSeconds: 12 }, 'carriers.rate-limited'],
    [{ kind: 'bucket_empty', retryAfterSeconds: 1 }, 'carriers.rate-limited'],
    [{ kind: 'no_answer' }, 'carriers.no-answer'],
    [{ kind: 'unavailable' }, 'carriers.unavailable'],
    [{ kind: 'breaker_open' }, 'carriers.unavailable'],
    [{ kind: 'account_changed' }, 'carriers.unavailable'],
  ])('throws the typed error of a call that failed: %o', async (failure, code) => {
    // Act
    const rates = pricesOf(undefined, failure).ratesFor(CTX, SCOPE, ACCOUNT_ID);

    // Assert
    await expect(rates).rejects.toMatchObject({
      code,
      ...('retryAfterSeconds' in failure ? { retryAfterSeconds: failure.retryAfterSeconds } : {}),
    });
  });
});

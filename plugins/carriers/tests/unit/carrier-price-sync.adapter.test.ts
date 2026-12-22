import { asOperationContext } from '@cod/plugin-delivery-pricing';
import { type CarrierCall, type CarrierRate, toBusinessId, toSnowflake, toStoreId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import { RegisteredCarrierPrices } from '../../infrastructure/carrier-price-sync.adapter';
import type { CarrierCallAccount } from '../../domain/ports/carrier-call.port';
import type { CarrierAccounts } from '../../infrastructure/carrier-accounts';
import { FAKE_SYSTEM, FakeCarrier } from '../fixtures/fake-carrier';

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
};
const RATE: CarrierRate = { provinceCode: '16', codeOns: null, home: 700, desk: 450 };
const HTTP = { request: () => Promise.reject(new Error('this test reaches no carrier')) };

type SyncPrices = (account: unknown, call: CarrierCall) => Promise<readonly CarrierRate[] | null>;

/** The adapter for business 1's one account, whose carrier answers through `syncPrices` when given. */
function pricesOf(syncPrices?: SyncPrices, timeoutMs = 1_000): RegisteredCarrierPrices {
  const adapters = new CarrierAdapterRegistry(CARRIER_CATALOGUE);
  adapters.register(Object.assign(new FakeCarrier(), syncPrices === undefined ? {} : { syncPrices }));
  const forCall: CarrierAccounts['forCall'] = (scope, id) =>
    Promise.resolve(scope.businessId === SCOPE.businessId && id === ACCOUNT_ID ? ACCOUNT : null);
  return new RegisteredCarrierPrices(
    { forCall },
    adapters,
    { register: () => undefined },
    { timeoutMs, httpOf: () => HTTP },
  );
}

describe('RegisteredCarrierPrices (D5116)', () => {
  it.each([
    ['none', null],
    ['no wilaya served', []],
    ['prices', [RATE]],
  ])("answers what the group's carrier answers: %s", async (_label, answer) => {
    // Arrange
    const asked: unknown[] = [];
    const prices = pricesOf((account, { signal, http }) => {
      asked.push(account, signal.aborted, http);
      return Promise.resolve(answer);
    });

    // Act
    const rates = await prices.ratesFor(CTX, SCOPE, ACCOUNT_ID);

    // Assert
    expect(rates).toEqual(answer);
    expect(asked).toEqual([ACCOUNT, false, HTTP]);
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

  it('answers none for a carrier that gives no prices', async () => {
    // Act
    const rates = await pricesOf().ratesFor(CTX, SCOPE, ACCOUNT_ID);

    // Assert
    expect(rates).toBeNull();
  });

  it('gives up on a carrier that never answers, even when its adapter ignores the signal', async () => {
    // Arrange
    let signal: AbortSignal | undefined;
    const prices = pricesOf((_account, call) => {
      ({ signal } = call);
      return new Promise(() => undefined);
    }, 20);

    // Act
    const rates = prices.ratesFor(CTX, SCOPE, ACCOUNT_ID);

    // Assert
    await expect(rates).rejects.toMatchObject({ code: 'carriers.no-answer' });
    expect(signal?.aborted).toBe(true);
  });
});

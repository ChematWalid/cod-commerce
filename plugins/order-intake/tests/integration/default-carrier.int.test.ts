import { HoldReview, asOperationContext, DashboardOrderPlacer } from '../../index';
import { toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { SPAM_GATE, type SpamGate } from '../../domain/spam-gate';
import { accepted, aQuotedDraft, intakeSuite, sql, submit } from './order-intake-http-kit';
import { aVariant, storeContext } from './order-mechanics-kit';

const suite = intakeSuite(941, 'test-default-carrier');
const [CARRIER_A, CARRIER_B] = ['7001', '7002'];
const variants = new Map<string, string>();
const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  address: null,
  deliveryType: 'home',
  note: null,
} as const;

const setDefault = (store: StoreFixture, carrier: string | null): Promise<unknown> =>
  sql(suite.app, 'UPDATE store SET "defaultCarrierId" = $2 WHERE id = $1', [store.id, carrier]);
const carrierOf = async (codOrderId: string): Promise<string | null | undefined> =>
  (
    await sql<{ carrier: string | null }>(
      suite.app,
      'SELECT "carrierAccountId" AS carrier FROM cod_order WHERE id = $1',
      [codOrderId],
    )
  )[0]?.carrier;
const variantOf = (store: StoreFixture): string => variants.get(store.id) ?? '';

const buys = async (business: BusinessFixture, store: StoreFixture): Promise<string> => {
  const { draft } = await aQuotedDraft(suite.app, business, store, { variantId: variantOf(store) });
  return accepted(await submit(suite.app, store.id, draft)).id;
};

const placedByStaff = async (business: BusinessFixture, store: StoreFixture, carrierAccountId?: string) => {
  const order = { client: CLIENT, lines: [{ variantId: variantOf(store), quantity: 1, contents: null }] };
  const placed = await suite.app
    .get(DashboardOrderPlacer)
    .place(
      await storeContext(suite.app, store, 'admin'),
      { businessId: business.businessId, storeId: store.id },
      { ...order, ...(carrierAccountId === undefined ? {} : { carrierAccountId }) },
    );
  return placed.id;
};

beforeAll(async () => {
  const { a, b } = suite.fixtures;
  for (const store of [...a.stores, ...b.stores]) {
    variants.set(store.id, await aVariant(suite.app, store, `Kaftan ${store.id}`, 3_500));
  }
  await setDefault(a.stores[0], CARRIER_A);
  await setDefault(b.stores[0], CARRIER_B);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the default carrier of a new order (P5.S1)', () => {
  it("gives a storefront order its own store's default, none for a store without, and never another's", async () => {
    // Arrange
    const { a, b } = suite.fixtures;

    // Act
    const carriers = [
      await carrierOf(await buys(a, a.stores[0])),
      await carrierOf(await buys(a, a.stores[1])),
      await carrierOf(await buys(b, b.stores[0])),
    ];

    // Assert
    expect(carriers).toEqual([CARRIER_A, null, CARRIER_B]);
  });

  it("gives an order staff place the store's default, or the carrier they copy", async () => {
    // Arrange
    const { a, b } = suite.fixtures;

    // Act
    const carriers = [
      await carrierOf(await placedByStaff(a, a.stores[0])),
      await carrierOf(await placedByStaff(a, a.stores[1])),
      await carrierOf(await placedByStaff(b, b.stores[0])),
      await carrierOf(await placedByStaff(a, a.stores[0], '7009')),
    ];

    // Assert
    expect(carriers).toEqual([CARRIER_A, null, CARRIER_B, '7009']);
  });

  it('gives a released hold the default of the store as it is at the release', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const store = a.stores[1];
    const { draft } = await aQuotedDraft(suite.app, a, store, { variantId: variantOf(store) });
    vi.spyOn(suite.app.get<SpamGate>(SPAM_GATE), 'evaluate').mockResolvedValueOnce({
      verdict: 'hold',
      reasons: [{ code: 'JUNK_PHONE', params: { distinctDigits: 1 } }],
      device: {
        key: draft.deviceId,
        os: 'Android',
        browser: 'Chrome',
        inApp: 'none',
        deviceType: 'mobile',
        submissions24h: 1,
        phones24h: 1,
        wilayas24h: 1,
      },
    });
    const hold = accepted(await submit(suite.app, store.id, draft));
    await setDefault(store, CARRIER_A);
    const ctx = asOperationContext(await suite.app.get(RequestContextService).create({ apiType: 'admin' }));
    const scope = { businessId: toBusinessId(a.businessId), storeIds: [toStoreId(store.id)] };

    // Act
    const released = await suite.app.get(HoldReview).release(ctx, scope, hold.id);
    await setDefault(store, null);

    // Assert
    expect(hold.track).toBeNull();
    if (released.kind !== 'released') throw new Error(`the release answered ${released.kind}`);
    expect(await carrierOf(released.codOrderId)).toBe(CARRIER_A);
  });
});

import {
  BUYER_HISTORY_REGISTRAR,
  type BuyerHistoryRegistrar,
  OFFER_USAGE_REGISTRAR,
  type OfferUsageRegistrar,
  type OperationContext as OffersOperationContext,
  type StoreScope,
  asOperationContext,
} from '@cod/plugin-offers';
import { toBusinessId, toStoreId } from '@cod/shared';
import {
  type BusinessFixture,
  createTwoBusinesses,
  PLUGIN_TEST_INITIAL_DATA,
  type StoreFixture,
  type TwoBusinesses,
} from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OffersBuyerHistoryAdapter } from '../../infrastructure/offers-buyer-history.adapter';
import { sqlOf } from './order-mechanics-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 973;
const PHONE = '+213555000001';
const OTHER_PHONE = '+213555000002';
const OFFER = '42';
const OTHER_OFFER = '43';

interface OrderSeed {
  business: BusinessFixture;
  store: StoreFixture;
  phone?: string;
  status?: string;
  appliedOffers?: readonly string[];
}

/** The `cod_order` buyer history behind the offers' registrars (D3416), on a real Postgres. */
describe('buyer history and per-buyer usage from cod_order', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-order-buyer-history');
  let fixtures: TwoBusinesses;
  let seeded = 0;

  const scopeOf = (business: BusinessFixture, store: StoreFixture): StoreScope => ({
    businessId: toBusinessId(business.businessId),
    storeId: toStoreId(store.id),
  });

  const offersContext = async (): Promise<OffersOperationContext> =>
    asOperationContext(await server.app.get(RequestContextService).create({ apiType: 'admin' }));

  /** One `cod_order` row; ids, order ids and quote hashes are unique per seed. */
  const seedOrder = async (seed: OrderSeed): Promise<void> => {
    seeded += 1;
    const applied = (seed.appliedOffers ?? []).map((offerId) => ({ offerId }));
    await sqlOf(server.app)(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "orderNumber", "status", "wilayaCode",
         "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total", "discountTotal",
         "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt", "statusSince",
         "searchText", "quoteHash", "buyerOrdersBefore", "appliedOffers")
       VALUES ($1, $2, $3, $8, NULL, $4, '16', 1601, 'home', $5, 'Buyer', 1, 9100, 0, false, '{}', 'storefront',
         'storefront', '{}', now(), now(), now(), 'buyer', $6, 0, $7)`,
      [
        String(9_000 + seeded),
        seed.business.businessId,
        seed.store.id,
        seed.status ?? 'Pending',
        seed.phone ?? PHONE,
        String(seeded).padStart(64, '0'),
        JSON.stringify(applied),
        9_000 + seeded,
      ],
    );
  };

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it("counts a phone's non-cancelled orders in its own store only", async () => {
    // Arrange
    const { a, b } = fixtures;
    await seedOrder({ business: a, store: a.stores[0] });
    await seedOrder({ business: a, store: a.stores[0], status: 'Cancelled' });
    await seedOrder({ business: a, store: a.stores[0], phone: OTHER_PHONE });
    await seedOrder({ business: a, store: a.stores[1] });
    await seedOrder({ business: a, store: a.stores[1] });
    await seedOrder({ business: b, store: b.stores[0] });
    const history = server.app.get(OffersBuyerHistoryAdapter);
    const ctx = await offersContext();

    // Act
    const inA = await history.orderCountOf(ctx, scopeOf(a, a.stores[0]), { phone: PHONE });
    const inB = await history.orderCountOf(ctx, scopeOf(b, b.stores[0]), { phone: PHONE });
    const aNamingBStore = await history.orderCountOf(ctx, scopeOf(a, b.stores[0]), { phone: PHONE });

    // Assert
    expect(inA).toBe(1);
    expect(inB).toBe(1);
    expect(aNamingBStore).toBe(0);
  });

  it('per-buyer usage sums applied offers', async () => {
    // Arrange
    const { a, b } = fixtures;
    const store = a.stores[1];
    await seedOrder({ business: a, store, phone: OTHER_PHONE, appliedOffers: [OFFER, OTHER_OFFER] });
    await seedOrder({ business: a, store, phone: OTHER_PHONE, appliedOffers: [OFFER] });
    await seedOrder({ business: a, store, phone: OTHER_PHONE, appliedOffers: [OFFER], status: 'Cancelled' });
    await seedOrder({ business: b, store: b.stores[1], phone: OTHER_PHONE, appliedOffers: [OFFER] });
    const history = server.app.get(OffersBuyerHistoryAdapter);
    const ctx = await offersContext();

    // Act
    const uses = await history.perBuyer(ctx, scopeOf(a, store), [OFFER], { phone: OTHER_PHONE });

    // Assert
    expect(uses).toEqual(new Map([[OFFER, 2]]));
  });

  it('server registers one buyer history source', () => {
    // Arrange
    const buyers = server.app.get<symbol, BuyerHistoryRegistrar>(BUYER_HISTORY_REGISTRAR);
    const usage = server.app.get<symbol, OfferUsageRegistrar>(OFFER_USAGE_REGISTRAR);

    // Act
    const secondHistory = (): void => {
      buyers.register({ orderCountOf: () => Promise.resolve(0) });
    };
    const secondUsage = (): void => {
      usage.register({ perBuyer: () => Promise.resolve(new Map<string, number>()) });
    };

    // Assert
    expect(secondHistory).toThrow(/already registered/);
    expect(secondUsage).toThrow(/already registered/);
  });
});

import { FlagAdminService, FlagSeedService } from '@cod/plugin-platform-flags';
import { CarrierAdapterKit } from '@cod/plugin-carriers';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { FLAG_KEYS, TRACKING_ROUTES } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, dispatchSuite } from '../../../carriers/tests/integration/dispatch-kit';
import { parcelActionRunner } from '../../../carriers/tests/integration/parcel-action-runner';
import { CarrierMaystroPlugin } from '../../carrier-maystro.plugin';
import {
  COMMUNES,
  commune,
  CREATE,
  historyOf,
  PRODUCT_CREATE,
  productNumbered,
  STORE,
  WILAYAS,
} from '../fixtures/maystro-site';
import { liveSite } from '../fixtures/live-site';

// Every request of the server goes to the fake Maystro, so no test can reach the real one.
vi.mock('../../../carriers/infrastructure/guarded-carrier-http', async () => {
  const { liveSite: site } = await import('../fixtures/live-site');
  return { guardedCarrierHttp: () => site.call.http };
});

const suite = dispatchSuite(1008, {
  after: [TrackingPlugin, CarrierMaystroPlugin],
  partitionedSchemas: [PARCEL_EVENT_SCHEMA],
});
const kit = dispatchKit(suite);
const runner = parcelActionRunner(suite, kit);

const orderIdOf = (n: number): string => `44444444-4444-4444-8444-${String(n).padStart(12, '0')}`;
const change = (status: number, minute: number) => ({
  status,
  created_at: new Date(Date.UTC(2026, 11, 1, 10, minute)).toISOString(),
  comment: null,
});

describe('Maystro, from dispatch to delivered (P5.S6)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(async () => {
    await suite.app.get(FlagSeedService).converge();
    await suite.app.get(FlagAdminService).update('test', { key: FLAG_KEYS.experimentalCarriers, defaultEnabled: true });
    let products = 0;
    let orders = 0;
    liveSite
      .on(PRODUCT_CREATE, () => ({ status: 201, json: { id: productNumbered((products += 1)) } }))
      .on(CREATE, () => ({ status: 201, json: { id: orderIdOf((orders += 1)), display_id: `may-${String(orders)}` } }));
  });

  const connected = async (business: BusinessFixture): Promise<string> => {
    await kit.api().asOwner(business);
    const { id } = await kit.api().connect({
      system: 'maystro',
      ...{ autoValidate: false, writeOpeningNote: false, openingAllowed: false },
      fields: { apiToken: `synthetic-token-${business.businessId}`, storeId: STORE },
    });
    return id;
  };

  /** A confirmed order dispatched with the account; Maystro lists the commune it goes to. */
  const shipped = async (business: BusinessFixture, agentId: string) => {
    const order = await kit.confirmed(business.stores[0]);
    const { wilayaCode, communeOns } = (await kit.orderRowOf(order)) as { wilayaCode: string; communeOns: number };
    const province = await suite.app.get(CarrierAdapterKit).places.provinceOf(wilayaCode);
    const town = province?.towns?.find(({ codeOns }) => codeOns === Number(communeOns));
    liveSite
      .on(WILAYAS, { json: [[Number(wilayaCode), province?.name ?? '']] })
      .on(COMMUNES, { json: [commune(900, Number(wilayaCode), town?.name ?? '')] });
    const { failures } = await kit.dispatch({ ids: [order.codOrderId], agentId });
    expect(failures).toEqual([]);
    const parcelId = kit.jobs[0]?.parcelId ?? '';
    await kit.run(parcelId, business);
    const row = await kit.rowOf(parcelId);
    expect(row).toMatchObject({ state: 'dispatched', carrierAccountId: agentId });
    return { order, parcelId, carrierParcelId: String(row['carrierParcelId']) };
  };

  /** The merchant asks where the parcel is, and the worker asks Maystro. */
  const refreshed = async (codOrderId: string, parcelId: string, business: BusinessFixture): Promise<void> => {
    const answer = await kit.api().rest('POST', TRACKING_ROUTES.refresh, { ids: [codOrderId] });
    expect(answer.status).toBe(202);
    await runner.run(parcelId, business);
  };

  it('makes the product once, ships two orders with it and delivers the one Maystro says it did', async () => {
    // Arrange
    const { a } = suite.fixtures;
    const accountId = await connected(a);

    // Act
    const first = await shipped(a, accountId);
    const second = await shipped(a, accountId);
    const journey = [change(4, 0), change(9, 1), change(31, 2), change(41, 3)];
    liveSite.on(historyOf(first.carrierParcelId), { json: journey.toReversed() });
    await refreshed(first.order.codOrderId, first.parcelId, a);

    // Assert
    expect(liveSite.sent('POST').filter((path) => path === '/api/stores/product/')).toHaveLength(1);
    expect(await kit.orderRowOf(first.order)).toMatchObject({ status: 'Delivered', trackingStatus: 'delivered' });
    expect(await kit.orderRowOf(second.order)).toMatchObject({ status: 'Shipped' });
  });

  it('keeps the products of two businesses apart', async () => {
    // Arrange
    const { a, b } = suite.fixtures;
    const accounts = [await connected(a), await connected(b)] as const;

    // Act: each signed in as its own owner
    await shipped(b, accounts[1]);
    await kit.api().asOwner(a);
    await shipped(a, accounts[0]);

    // Assert
    const rows = await kit
      .api()
      .sql(
        'SELECT "businessId", "carrierAccountId" FROM carrier_product WHERE "carrierAccountId" = ANY($1::bigint[])',
        [[...accounts]],
      );
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { businessId: a.businessId, carrierAccountId: accounts[0] },
        { businessId: b.businessId, carrierAccountId: accounts[1] },
      ]),
    );
  });
});

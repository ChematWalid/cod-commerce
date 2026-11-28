import type { BusinessId } from '@cod/shared';
import {
  createPluginTestEnvironment,
  createTwoBusinesses,
  loadPluginTestDbConfig,
  PLUGIN_TEST_INITIAL_DATA,
  type TwoBusinesses,
} from '@cod/testing';
import { TenantTransaction } from '@cod/plugin-tenancy';
import { isGraphQlErrorResult, OrderService, RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COD_PAYMENT_METHOD_CODE } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { VendureOrderWriter } from '../../infrastructure/vendure-order-writer';
import { isIntakeContext } from '../../infrastructure/vendure/intake-context';
import { OrderChannelConvergeService } from '../../infrastructure/vendure/order-channel-converge.service';
import {
  aStockLocation,
  aTrackedVariant,
  aVariant,
  BUYER,
  orderOf,
  placeThroughWriter,
  raceThroughWriter,
  sqlOf,
  storeContext,
} from './order-mechanics-kit';
import { orderIntakeTestPlugins } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 972;
/** ADR 0004's spike B order: 2 × 2 500 + 1 × 4 000 + 600 shipping − 500 discount. */
const SPIKE_B_TOTAL = 9_100;
const STORES_IN_FIXTURES = 4;

interface ChannelRows {
  channelId: number;
  shipping: string;
  payment: string;
  promotion: string;
}

describe('order mechanics (ADR 0004/0009, D3406, D3407)', () => {
  const { server, adminClient } = createPluginTestEnvironment({
    plugins: orderIntakeTestPlugins(SNOWFLAKE_WORKER_ID),
    db: loadPluginTestDbConfig(process.env),
  });
  const variants = {} as { first: string; second: string };
  let fixtures: TwoBusinesses;
  const sql = <T>(statement: string, parameters: readonly unknown[] = []): Promise<T[]> =>
    sqlOf(server.app)<T>(statement, parameters);

  /** Per channel of a store: how many COD delivery methods, COD payment methods and Quote discounts promotions. */
  const rowsOf = (channelIds: readonly number[]): Promise<ChannelRows[]> =>
    sql<ChannelRows>(
      `SELECT c.id AS "channelId",
         (SELECT count(*) FROM shipping_method m JOIN shipping_method_channels_channel j ON j."shippingMethodId" = m.id
           WHERE j."channelId" = c.id AND m.code = 'cod-delivery' AND m."deletedAt" IS NULL) AS shipping,
         (SELECT count(*) FROM payment_method m JOIN payment_method_channels_channel j ON j."paymentMethodId" = m.id
           WHERE j."channelId" = c.id AND m.code = 'cod') AS payment,
         (SELECT count(*) FROM promotion p JOIN promotion_channels_channel j ON j."promotionId" = p.id
           WHERE j."channelId" = c.id AND p.conditions LIKE '%has-quote-discounts%') AS promotion
       FROM channel c WHERE c.id = ANY($1) ORDER BY c.id`,
      [channelIds],
    );

  const storeChannelIds = async (): Promise<number[]> =>
    (await sql<{ channelId: number }>('SELECT "channelId" FROM store ORDER BY "channelId"')).map(
      (row) => row.channelId,
    );

  const converge = async (): Promise<unknown> => {
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    return server.app.get(OrderChannelConvergeService).convergeAll(asOperationContext(ctx));
  };

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    const store = fixtures.a.stores[0];
    variants.first = await aVariant(server.app, store, 'Spike first', 2_900);
    variants.second = await aVariant(server.app, store, 'Spike second', 4_500);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const spikeOrder = () => ({
    recipient: BUYER,
    lines: [
      { variantId: variants.first, quantity: 2, unitPrice: 2_500 },
      { variantId: variants.second, quantity: 1, unitPrice: 4_000 },
    ],
    shipping: 600,
    discounts: [{ offerId: '1', kind: 'order_discount', amount: 500 }],
    total: SPIKE_B_TOTAL,
    channel: 'storefront' as const,
  });

  it('replays the spike B order at 9100 DZD', async () => {
    // Act
    const { built, requestContext } = await placeThroughWriter(
      server.app,
      fixtures.a,
      fixtures.a.stores[0],
      spikeOrder(),
    );

    // Assert
    const order = await orderOf(server.app, requestContext, built.orderId);
    const payments = await server.app.get(OrderService).getOrderPayments(requestContext, built.orderId);
    expect(order.totalWithTax).toBe(SPIKE_B_TOTAL);
    expect(order.total).toBe(SPIKE_B_TOTAL);
    expect(order.taxSummary.every((row) => row.taxTotal === 0)).toBe(true);
    expect(order.state).toBe('Pending');
    expect(order.orderPlacedAt).toBeInstanceOf(Date);
    expect(order.discounts).toHaveLength(1);
    expect(order.discounts[0]?.amountWithTax).toBe(-500);
    expect(order.shippingWithTax).toBe(600);
    expect(order.lines.map((line) => line.unitPriceWithTax)).toEqual([2_500, 4_000]);
    expect(payments.map((payment) => [payment.method, payment.state])).toEqual([
      [COD_PAYMENT_METHOD_CODE, 'Authorized'],
    ]);
    expect(isIntakeContext(requestContext)).toBe(false);
  });

  it('places only one of two orders racing for the last unit', async () => {
    // Arrange
    const store = fixtures.a.stores[0];
    await aStockLocation(server.app, store);
    const lastUnit = await aTrackedVariant(server.app, store, 'Last unit', { listPrice: 3_000, stockOnHand: 1 });
    const orderFor = (phoneE164: string) => ({
      recipient: { ...BUYER, phoneE164 },
      lines: [{ variantId: lastUnit, quantity: 1, unitPrice: 3_000 }],
      shipping: 600,
      discounts: [],
      total: 3_600,
      channel: 'storefront' as const,
    });

    // Act
    const results = await raceThroughWriter(server.app, fixtures.a, store, [
      orderFor('+213555000101'),
      orderFor('+213555000102'),
    ]);

    // Assert
    const placed = results.filter((result) => result.status === 'fulfilled');
    const refused = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []));
    expect(placed).toHaveLength(1);
    expect(refused).toHaveLength(1);
    expect(refused[0]).toBeInstanceOf(OrderBuildRefusedError);
    expect(refused[0]).toMatchObject({ step: 'stock' });
  });

  it('cod payment is not eligible without the intake flag', async () => {
    // Arrange
    const business = fixtures.a;
    const requestContext = await storeContext(server.app, business.stores[0]);
    const writer = server.app.get(VendureOrderWriter);
    const scope = { businessId: business.businessId as BusinessId };

    // Act
    const refusal = await server.app.get(TenantTransaction).run(requestContext, scope, async (txCtx) => {
      const tx = asOperationContext(txCtx);
      const customerId = await writer.ensureGuest(tx, business.businessId, BUYER);
      const { orderId } = await writer.buildOrder(tx, { ...spikeOrder(), customerId });
      return server.app
        .get(OrderService)
        .addPaymentToOrder(txCtx, orderId, { method: COD_PAYMENT_METHOD_CODE, metadata: {} });
    });

    // Assert
    expect(isGraphQlErrorResult(refusal) ? refusal.errorCode : 'ACCEPTED').toBe('INELIGIBLE_PAYMENT_METHOD_ERROR');
  });

  it('gives one phone a different guest customer in each business', async () => {
    // Act
    const guestOf = async (business: typeof fixtures.a): Promise<string> => {
      const ctx = await storeContext(server.app, business.stores[0]);
      const scope = { businessId: business.businessId as BusinessId };
      return server.app
        .get(TenantTransaction)
        .run(ctx, scope, (txCtx) =>
          server.app.get(VendureOrderWriter).ensureGuest(asOperationContext(txCtx), business.businessId, BUYER),
        );
    };
    const [inA, againInA, inB] = [await guestOf(fixtures.a), await guestOf(fixtures.a), await guestOf(fixtures.b)];

    // Assert
    expect(againInA).toBe(inA);
    expect(inB).not.toBe(inA);
  });

  it('provisions each store channel with one of each row, on that channel only', async () => {
    // Act
    const channelIds = await storeChannelIds();
    const rows = await rowsOf(channelIds);
    const [defaultRows] = await rowsOf([1]);

    // Assert
    expect(channelIds).toHaveLength(STORES_IN_FIXTURES);
    expect(rows.map(({ shipping, payment, promotion }) => [shipping, payment, promotion])).toEqual(
      channelIds.map(() => ['1', '1', '1']),
    );
    expect(defaultRows).toMatchObject({ shipping: '0', payment: '0', promotion: '0' });
  });

  it('provisioning is idempotent', async () => {
    // Act
    const first = await converge();
    const second = await converge();

    // Assert
    expect(first).toEqual({ stores: STORES_IN_FIXTURES, provisioned: 0 });
    expect(second).toEqual({ stores: STORES_IN_FIXTURES, provisioned: 0 });
    const rows = await rowsOf(await storeChannelIds());
    expect(rows.every((row) => row.shipping === '1' && row.payment === '1' && row.promotion === '1')).toBe(true);
  });

  it('converges a store channel that lost its COD payment method', async () => {
    // Arrange
    const [channelId] = await sql<{ channelId: number }>('SELECT "channelId" FROM store WHERE id = $1', [
      fixtures.b.stores[1].id,
    ]);
    await sql('DELETE FROM payment_method_channels_channel WHERE "channelId" = $1', [channelId?.channelId]);

    // Act
    const report = await converge();

    // Assert
    expect(report).toEqual({ stores: STORES_IN_FIXTURES, provisioned: 1 });
    const [rows] = await rowsOf([channelId?.channelId ?? 0]);
    expect(rows).toMatchObject({ shipping: '1', payment: '1', promotion: '1' });
  });
});

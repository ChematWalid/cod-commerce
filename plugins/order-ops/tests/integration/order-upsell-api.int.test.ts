import {
  asOperationContext as asOffersContext,
  OfferAdminService,
  orderUsageOf,
  PricingService,
} from '@cod/plugin-offers';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { type OfferOptions, toBusinessId, toStoreId } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { type EditCart, quoteRequestOf, storedCartOf } from '../../domain/edit/cart';
import { CodOrderEditProjection } from '../../infrastructure/edit/cod-order-projection.adapter';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(957, 'test-order-upsell-api', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const buyer = orderProcessKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];
const scope = () => ({ businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) });

let tiered: string;
let belt: string;

beforeAll(async () => {
  tiered = await aTrackedVariant(suite.app, store(), 'Upsell tiered', { listPrice: 2_000, stockOnHand: 50 });
  belt = await aTrackedVariant(suite.app, store(), 'Upsell belt', { listPrice: 900, stockOnHand: 50 });
  const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
  const offers = suite.app.get(OfferAdminService);
  const targets = [{ refType: 'variant' as const, refId: tiered }];
  const quantity = await offers.createDraft(ctx, scope(), {
    kind: 'quantity',
    title: 'Two or three',
    config: {
      priceMode: 'percent',
      tiers: [
        { quantity: 2, price: 10 },
        { quantity: 3, price: 20 },
      ],
    },
    combinesWith: { delivery: true },
    targets,
  });
  const delivery = await offers.createDraft(ctx, scope(), {
    kind: 'free_delivery',
    title: 'Four ship free',
    config: { threshold: { type: 'pieces', min: 4 } },
    combinesWith: { product: true },
    targets,
  });
  for (const draft of [quantity, delivery]) await offers.publish(ctx, scope(), draft.id);
});

/** The engine's own answer (`repriceOrder`) for the stored order re-priced at `quantity` units of the tiered variant. */
async function engineAt(codOrderId: string, quantity: number): Promise<{ total: number; shipping: number }> {
  const outer = await storeContext(suite.app, store(), 'admin');
  return suite.app.get(TransactionalConnection).withTransaction(outer, async (ctx) => {
    const tenant = new RequestTenantScope(ctx, scope().businessId);
    const order = await suite.app.get(CodOrderEditProjection).find(tenant, codOrderId);
    if (order === null) throw new Error(`order ${codOrderId} is missing`);
    const requestOf = (cart: EditCart) => quoteRequestOf(cart, order.buyer, order.channel, []);
    const change = await suite.app.get(PricingService).repriceOrderForScope(asOffersContext(ctx), scope(), {
      current: requestOf(storedCartOf(order.items)),
      next: requestOf({ lines: [{ variantId: tiered, quantity, contents: null }], addons: [] }),
      storedTotal: order.total,
      orderUsage: orderUsageOf(order.appliedOffers, order.buyerOrdersBefore),
    });
    if (!change.available) throw new Error('the engine refused the cart');
    return { total: change.after.total, shipping: change.after.delivery.price };
  });
}

const optionsOf = (codOrderId: string) => kit.http().rest('GET', `/orders/${codOrderId}/offer-options`);
const repriceOf = (codOrderId: string, quantity: number) =>
  kit.http().rest('POST', `/orders/${codOrderId}/reprice-preview`, {
    cart: { lines: [{ variantId: tiered, quantity }] },
  });

describe('the agent upsell over the API (P4.S3 Task 7, D4304)', () => {
  it("prices each tier and the free-delivery threshold at the engine's total, from the stored total", async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 1);
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);

    // Act
    const answer = await optionsOf(order.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    const { now, options, unavailable } = fieldsOf(answer) as unknown as OfferOptions;
    const stored = Number(before['total']);
    expect([now, unavailable]).toEqual([
      { kind: 'now', quantity: 1, total: stored, delta: 0, closest: false, freeDelivery: false },
      undefined,
    ]);
    const engine = [
      await engineAt(order.codOrderId, 2),
      await engineAt(order.codOrderId, 3),
      await engineAt(order.codOrderId, 4),
    ];
    expect(options).toEqual([
      {
        kind: 'tier',
        quantity: 2,
        total: engine[0]?.total,
        delta: Number(engine[0]?.total) - stored,
        closest: true,
        freeDelivery: false,
      },
      {
        kind: 'tier',
        quantity: 3,
        total: engine[1]?.total,
        delta: Number(engine[1]?.total) - stored,
        closest: false,
        freeDelivery: false,
      },
      {
        kind: 'free_delivery',
        quantity: 4,
        total: engine[2]?.total,
        delta: Number(engine[2]?.total) - stored,
        closest: false,
        freeDelivery: true,
      },
    ]);
    expect(engine[2]?.shipping).toBe(0);
    expect(await kit.rowOf(order.codOrderId)).toEqual(before);
    expect(await kit.editRowsOf(order.codOrderId)).toEqual([]);
  });

  it("previews any cart at the engine's total without writing, and the Switch applies it as an edit", async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 1);
    await kit.http().asOwner(a());
    const before = await kit.rowOf(order.codOrderId);
    const option = (fieldsOf(await optionsOf(order.codOrderId)) as unknown as OfferOptions).options[1];

    // Act
    const preview = fieldsOf(await repriceOf(order.codOrderId, 3)) as unknown as PreviewBody;
    const graphql = await kit.gql(
      'query ($id: String!, $cart: CodOrderCartInput!) { codOrderRepricePreview(id: $id, cart: $cart) { after { total } } }',
      { id: order.codOrderId, cart: { lines: [{ variantId: tiered, quantity: 3 }] } },
    );
    const unchanged = await kit.rowOf(order.codOrderId);
    const lines = [{ variantId: tiered, quantity: 3 }];
    const switched = await kit.edit(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, lines, { expectedTotal: option?.total }),
    );

    // Assert
    const engine = await engineAt(order.codOrderId, 3);
    expect([preview.after.total, preview.delta]).toEqual([engine.total, engine.total - Number(before['total'])]);
    expect(graphql.data?.['codOrderRepricePreview']).toEqual({ after: { total: engine.total } });
    expect(unchanged).toEqual(before);
    expect([option?.quantity, switched.status]).toEqual([3, 200]);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ total: option?.total, itemCount: 3 });
    expect(await kit.topicsOf(order.codOrderId)).toEqual(['order.placed', 'order.edited']);
  });

  it('answers a two-product order as multi-line, on GraphQL too', async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 1);
    await kit.http().asOwner(a());
    const lines = [
      { variantId: tiered, quantity: 1 },
      { variantId: belt, quantity: 1 },
    ];
    await kit.editAtPreview(order.codOrderId, await kit.bodyOf(order.codOrderId, lines));

    // Act
    const answer = fieldsOf(await optionsOf(order.codOrderId)) as unknown as OfferOptions;
    const graphql = await kit.gql(
      'query ($id: String!) { codOrderOfferOptions(id: $id) { options { quantity } unavailable } }',
      {
        id: order.codOrderId,
      },
    );

    // Assert
    expect([answer.now.quantity, answer.options, answer.unavailable]).toEqual([2, [], 'multi-line']);
    expect(graphql.data?.['codOrderOfferOptions']).toEqual({ options: [], unavailable: 'multi-line' });
  });

  it('says not-editable, not 409, for an order a fulfilment already holds', async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 1);
    await kit.http().asOwner(a());
    await kit.http().rest('POST', `/orders/confirm/${order.codOrderId}`);
    await kit.fulfil(store(), order.orderId);

    // Act
    const answer = await optionsOf(order.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    const { now, options, unavailable } = fieldsOf(answer) as unknown as OfferOptions;
    expect([now.quantity, options, unavailable]).toEqual([1, [], 'not-editable']);
  });

  it('needs orders.view (403), hides an unassigned or foreign order (404), and the Switch needs orders.items.edit', async () => {
    // Arrange
    const order = await buyer.place(store(), tiered, 1);
    const body = await kit.bodyOf(order.codOrderId, [{ variantId: tiered, quantity: 2 }]);

    // Act
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all']);
    const viewer = [await optionsOf(order.codOrderId), await repriceOf(order.codOrderId, 2)];
    const viewerSwitch = await kit.edit(order.codOrderId, body);
    await kit.http().asMember(a(), ['orders.view', 'orders.view-all', 'orders.edit']);
    const editorSwitch = await kit.edit(order.codOrderId, body);
    await kit.http().asMember(a(), ['orders.items.edit']);
    const noView = await optionsOf(order.codOrderId);
    await kit.http().asMember(a(), ['orders.view']);
    const unassigned = [await optionsOf(order.codOrderId), await repriceOf(order.codOrderId, 2)];
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = [await optionsOf(order.codOrderId), await repriceOf(order.codOrderId, 2)];

    // Assert
    expect(viewer.map((answer) => answer.status)).toEqual([200, 200]);
    expect([viewerSwitch.status, editorSwitch.status, noView.status]).toEqual([403, 403, 403]);
    const codes = [...unassigned, ...foreign].map((answer) => [answer.status, fieldsOf(answer)['code']]);
    expect(codes).toEqual(Array.from({ length: 4 }, () => [404, C.ORDER_NOT_FOUND]));
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ itemCount: 1 });
  });
});

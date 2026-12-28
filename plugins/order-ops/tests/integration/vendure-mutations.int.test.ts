import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { BusinessFixture } from '@cod/testing';
import {
  CustomerService,
  type Order,
  OrderService,
  ProductVariantService,
  type RequestContext,
  TransactionalConnection,
} from '@vendure/core';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { whileCountingStarts } from '../../../order-intake/tests/integration/deadlock-kit';
import { aTrackedVariant, aVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsKit, orderActionsSuite } from './order-actions-kit';
import { orderProcessKit } from './order-process-kit';

const suite = orderActionsSuite(919, 'test-vendure-mutations', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderActionsKit(suite);
const { place } = orderProcessKit(suite);

type Update = Parameters<ProductVariantService['update']>[1][number];
// eslint-disable-next-line @typescript-eslint/no-unsafe-enum-assignment -- GlobalFlag lives in @vendure/common, not a dependency here
const COUNTED = 'TRUE' as Update['trackInventory'];
const HELD_SQL = `SELECT COALESCE(sum(CASE type WHEN 'RELEASE' THEN -quantity ELSE quantity END), 0)::int AS held
  FROM stock_movement WHERE "productVariantId" = $1 AND type IN ('ALLOCATION', 'RELEASE', 'SALE')`;
const ON_THE_SHELF = 5;
const UNITS = 2;
const stock = { listPrice: 900, stockOnHand: ON_THE_SHELF };

const orders = () => suite.app.get(OrderService);
const storeOf = (business: BusinessFixture) => business.stores[0];
const inStore = async <T>(business: BusinessFixture, work: (ctx: RequestContext) => Promise<T>): Promise<T> =>
  suite.app
    .get(TransactionalConnection)
    .withTransaction(await storeContext(suite.app, storeOf(business), 'admin'), work);

const aDraftToPay = (business: BusinessFixture, variantId: string): Promise<Order> =>
  inStore(business, async (ctx) => {
    const { id } = await orders().createDraft(ctx);
    await orders().addItemToOrder(ctx, id, variantId, UNITS);
    const email = `draft-${variantId}@example.test`;
    const buyer = await suite.app
      .get(CustomerService)
      .createOrUpdate(ctx, { firstName: 'Draft', lastName: 'Buyer', emailAddress: email });
    if (!('id' in buyer)) throw new Error('no buyer for the draft');
    await orders().addCustomerToOrder(ctx, id, buyer);
    const [method] = await orders().getEligibleShippingMethods(ctx, id);
    await orders().setShippingMethod(ctx, id, [method?.id ?? '']);
    return expectState(await orders().transitionToState(ctx, id, 'ArrangingPayment'), 'ArrangingPayment');
  });
const expectState = (answer: unknown, state: Order['state']): Order => {
  expect(answer).toMatchObject({ state });
  return answer as Order;
};
const paymentOf = ({ id }: Order) => ({ orderId: id, method: 'cash', transactionId: 'TEST-1', metadata: {} });
const pay = (business: BusinessFixture, order: Order) =>
  inStore(business, async (ctx) =>
    expectState(await orders().addManualPaymentToOrder(ctx, paymentOf(order)), 'PaymentSettled'),
  );
const aPaidDraft = async (business: BusinessFixture, variantId: string) =>
  pay(business, await aDraftToPay(business, variantId));
const move = (business: BusinessFixture, { id }: Order, state: Order['state']) =>
  inStore(business, async (ctx) => expectState(await orders().transitionToState(ctx, id, state), state));
const oneMoreUnitOf = async ({ id }: Order) => {
  const [line] = await kit
    .http()
    .sql<{ id: string }>('SELECT id::text AS id FROM order_line WHERE "orderId" = $1', [id]);
  return { orderId: id, dryRun: false, adjustOrderLines: [{ orderLineId: line?.id ?? '', quantity: UNITS + 1 }] };
};

const heldOf = async (variantId: string) =>
  Number((await kit.http().sql<{ held: number }>(HELD_SQL, [variantId]))[0]?.held);
const booksOf = async (variantId: string) => ({
  shown: (await kit.stockOf(variantId)).allocated,
  held: await heldOf(variantId),
});

const countingWhile = (variantId: string, write: () => Promise<unknown>) =>
  whileCountingStarts(
    suite.app,
    {
      ...{ variantId, onHand: ON_THE_SHELF, waitingSessions: 0 },
      holdOpenOrders: async (counting) => {
        const [found] = (await counting.query(HELD_SQL, [variantId])) as { held: number }[];
        await write();
        await counting.query('UPDATE stock_level SET "stockAllocated" = $2 WHERE "productVariantId" = $1', [
          variantId,
          found?.held,
        ]);
      },
    },
    () => Promise.resolve(),
  );

describe("what Vendure's own services do to counted stock, so nobody may call their mutations (issue 803)", () => {
  const a = () => suite.fixtures.a;
  const uncounted = (name: string) => aVariant(suite.app, storeOf(a()), name, 900);

  it('paying a draft while its product starts being counted leaves its units out of the count', async () => {
    const variantId = await uncounted('Paid while counted');
    const draft = await aDraftToPay(a(), variantId);

    await countingWhile(variantId, () => pay(a(), draft));

    expect(await booksOf(variantId)).toEqual({ shown: 0, held: UNITS });
  });

  it('modifying a paid draft adds a unit to the order that nothing holds', async () => {
    const variantId = await aTrackedVariant(suite.app, storeOf(a()), 'Paid then modified', stock);
    const order = await move(a(), await aPaidDraft(a(), variantId), 'Modifying');
    const input = await oneMoreUnitOf(order);

    const modified = await inStore(a(), (ctx) => orders().modifyOrder(ctx, input));

    expect(modified).toMatchObject({ lines: [{ quantity: UNITS + 1 }] });
    expect(await booksOf(variantId)).toEqual({ shown: UNITS, held: UNITS });
  });

  it('cancelling a paid draft by its state keeps its units held for good', async () => {
    const variantId = await aTrackedVariant(suite.app, storeOf(a()), 'Paid then cancelled', stock);
    const order = await aPaidDraft(a(), variantId);

    await move(a(), order, 'Cancelled');

    expect(await booksOf(variantId)).toEqual({ shown: UNITS, held: UNITS });
  });

  it('switching counting on by the variant leaves out what open orders hold', async () => {
    const variantId = await uncounted('Switched on');
    await place(storeOf(a()), variantId, UNITS);

    await inStore(a(), (ctx) =>
      suite.app
        .get(ProductVariantService)
        .update(ctx, [{ id: Number(variantId), trackInventory: COUNTED, stockOnHand: ON_THE_SHELF }]),
    );

    expect(await booksOf(variantId)).toEqual({ shown: 0, held: UNITS });
  });
});

describe.each(['a', 'b'] as const)("Vendure's own mutations as the superadmin, on a store of business %s", (key) => {
  const business = () => suite.fixtures[key];
  const answers = 'mutation Answer';
  let variantId = '';

  beforeAll(async () => {
    variantId = await aVariant(suite.app, storeOf(business()), `Guarded ${key}`, 900);
  });
  beforeEach(async () => {
    await suite.environment.adminClient.asSuperAdmin();
    suite.environment.adminClient.setChannelToken(storeOf(business()).channelToken);
  });

  const aStorelessChannel = async (like: number | string): Promise<string> => {
    const [zones] = await kit.http().sql<{
      tax: number;
      shipping: number;
    }>('SELECT "defaultTaxZoneId" AS tax, "defaultShippingZoneId" AS shipping FROM channel WHERE id = $1', [like]);
    const input = {
      ...{ code: `storeless-${key}`, token: `storeless-${key}`, defaultLanguageCode: 'ar', pricesIncludeTax: true },
      ...{ defaultCurrencyCode: 'DZD', defaultTaxZoneId: zones?.tax, defaultShippingZoneId: zones?.shipping },
    };
    const created = await kit.gql(
      `${answers}($input: CreateChannelInput!) { createChannel(input: $input) { ... on Channel { id } } }`,
      { input },
    );
    return (created.data?.['createChannel'] as { id: string }).id;
  };

  const factsOf = async () => ({
    rows: await kit.businessRowsOf(business().businessId),
    books: await booksOf(variantId),
    orders: await kit
      .http()
      .sql(
        'SELECT o.id, o.state, l.quantity FROM "order" o JOIN order_line l ON l."orderId" = o.id WHERE l."productVariantId" = $1 ORDER BY o.id',
        [variantId],
      ),
    variant: await kit
      .http()
      .sql('SELECT "trackInventory", "outOfStockThreshold" FROM product_variant WHERE id = $1', [variantId]),
  });

  it('a draft is not paid', async () => {
    const draft = await aDraftToPay(business(), variantId);
    const before = await factsOf();

    const { code } = await kit.gql(
      `${answers}($input: ManualPaymentInput!) { addManualPaymentToOrder(input: $input) { __typename } }`,
      { input: paymentOf(draft) },
    );

    expect(code).toBe(C.VENDURE_PAYMENT_REFUSED);
    expect(await factsOf()).toEqual(before);
  });

  it('a paid draft is neither modified nor cancelled by its state', async () => {
    const paid = await aPaidDraft(business(), variantId);
    const input = await oneMoreUnitOf(paid);
    const before = await factsOf();

    const modified = await kit.gql(
      `${answers}($input: ModifyOrderInput!) { modifyOrder(input: $input) { __typename } }`,
      { input },
    );
    const cancelled = await kit.gql(
      `${answers}($id: ID!) { transitionOrderToState(id: $id, state: "Cancelled") { __typename } }`,
      { id: paid.id },
    );

    expect([modified.code, cancelled.code]).toEqual([C.VENDURE_ORDER_CHANGE_REFUSED, C.VENDURE_ORDER_CHANGE_REFUSED]);
    expect(await factsOf()).toEqual(before);
  });

  const UPDATE = `${answers}($input: [UpdateProductVariantInput!]!) { updateProductVariants(input: $input) { id price } }`;

  it('a variant is not switched to counted, nor its stock set, while its other fields still change', async () => {
    await place(storeOf(business()), variantId, UNITS);
    const before = await factsOf();

    const switched = await kit.gql(UPDATE, { input: [{ id: variantId, trackInventory: 'TRUE' }] });
    const stocked = await kit.gql(UPDATE, { input: [{ id: variantId, stockOnHand: 9 }] });
    const priced = await kit.gql(UPDATE, { input: [{ id: variantId, price: 950 }] });

    expect([switched.code, stocked.code]).toEqual([C.VENDURE_STOCK_REFUSED, C.VENDURE_STOCK_REFUSED]);
    expect(priced.data).toMatchObject({ updateProductVariants: [{ price: 950 }] });
    expect(await factsOf()).toEqual(before);
  });

  it('the channel of a store is not deleted, alone or among others, while one without a store is', async () => {
    const { channelId } = await storeContext(suite.app, storeOf(business()), 'admin');
    const order = await place(storeOf(business()), variantId, UNITS);
    const storeless = await aStorelessChannel(channelId);
    const ordersOnChannel = () =>
      kit
        .http()
        .sql<{ orderId: number }>('SELECT "orderId" FROM order_channels_channel WHERE "channelId" = $1 ORDER BY 1', [
          channelId,
        ]);
    const before = await ordersOnChannel();

    const alone = await kit.gql(`${answers}($id: ID!) { deleteChannel(id: $id) { result } }`, { id: channelId });
    const among = await kit.gql(`${answers}($ids: [ID!]!) { deleteChannels(ids: $ids) { result } }`, {
      ids: [storeless, channelId],
    });
    const onChannel = await ordersOnChannel();
    const deleted = await kit.gql(`${answers}($id: ID!) { deleteChannel(id: $id) { result } }`, { id: storeless });

    expect([alone.code, among.code]).toEqual([C.VENDURE_STORE_DELETE_REFUSED, C.VENDURE_STORE_DELETE_REFUSED]);
    expect(onChannel).toEqual(before);
    expect(before.map(({ orderId }) => String(orderId))).toContain(order.orderId);
    expect(deleted.data).toEqual({ deleteChannel: { result: 'DELETED' } });
  });

  it('the platform settings save as their page sends them, but never with another counting rule', async () => {
    const SETTINGS = 'query { globalSettings { trackInventory outOfStockThreshold availableLanguages } }';
    const SAVE = `${answers}($input: UpdateGlobalSettingsInput!) { updateGlobalSettings(input: $input) { __typename } }`;
    const stored = (await kit.gql(SETTINGS, {})).data?.['globalSettings'] as { trackInventory: boolean };

    const asTheyAre = await kit.gql(SAVE, { input: stored });
    const changed = await kit.gql(SAVE, { input: { ...stored, trackInventory: !stored.trackInventory } });

    expect(asTheyAre).toEqual({ code: undefined, data: { updateGlobalSettings: { __typename: 'GlobalSettings' } } });
    expect(changed.code).toBe(C.VENDURE_STOCK_REFUSED);
  });
});

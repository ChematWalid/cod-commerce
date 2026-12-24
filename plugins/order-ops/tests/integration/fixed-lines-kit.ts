import type { StoreFixture } from '@cod/testing';
import {
  accepted,
  aQuotedDraft,
  type IntakeSuite,
  submit,
} from '../../../order-intake/tests/integration/order-intake-http-kit';
import type { orderEditKit } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

/** An order with a manual discount, taken while it could still change. */
export interface DiscountedOrder extends PlacedOrder {
  readonly discountId: string;
}

/** What an attempt answered: its status and stable code. */
export type Attempt = readonly [status: number, code: unknown];

const attemptOf = (answer: RestAnswer): Attempt => [answer.status, fieldsOf(answer)['code']];

/**
 * Every change staff can ask of an order's lines or price, over REST and GraphQL, for the orders whose lines are fixed
 * (P5.S3). The caller signs in first.
 */
export function fixedLinesKit(suite: IntakeSuite, kit: ReturnType<typeof orderEditKit>) {
  const store = (): StoreFixture => suite.fixtures.a.stores[0];
  const variant = (): string => kit.variantOf(store());
  const totalOf = async (codOrderId: string) => Number((await kit.rowOf(codOrderId))['total']);

  /** An order of the buyer `phone`, `quantity` units of the store's variant. */
  const placeFor = async (phone: string, quantity = 1): Promise<PlacedOrder> => {
    const { draft } = await aQuotedDraft(suite.app, suite.fixtures.a, store(), {
      variantId: variant(),
      quantity,
      phone,
    });
    const codOrderId = accepted(await submit(suite.app, store().id, draft)).id;
    return { codOrderId, orderId: String((await kit.rowOf(codOrderId))['orderId']) };
  };

  /** Takes a manual discount off `order`, as the signed-in member. */
  const discounted = async (order: PlacedOrder): Promise<DiscountedOrder> => {
    const body = { amount: 200, note: 'Regular buyer', expectedTotal: await totalOf(order.codOrderId) };
    const answer = await kit.http().rest('POST', `/orders/${order.codOrderId}/discounts`, body);
    if (answer.status !== 201) throw new Error(`the discount answered ${String(answer.status)}`);
    return { ...order, discountId: String((fieldsOf(answer)['discount'] as Record<string, unknown>)['id']) };
  };

  /** The order's lines as stored, ids included, and its money. */
  const goodsOf = async (codOrderId: string) => {
    const { total, discountTotal, itemCount } = await kit.rowOf(codOrderId);
    const lines = await kit
      .http()
      .sql('SELECT * FROM cod_order_item WHERE "codOrderId" = $1 ORDER BY id', [codOrderId]);
    return { total, discountTotal, itemCount, lines };
  };

  /** Edits of `codOrderId` to `lines` with the buyer changed by `client`. */
  const editing = async (codOrderId: string, quantity: number, client: object = {}, extra: object = {}) => {
    const body = await kit.bodyOf(codOrderId, [{ variantId: variant(), quantity }], {
      expectedTotal: await totalOf(codOrderId),
      ...extra,
    });
    return { ...body, client: { ...body.client, ...client } };
  };

  /** Writes a note on the order through the edit route. */
  const editNote = async (codOrderId: string, note: string): Promise<Attempt> => {
    const units = Number((await kit.rowOf(codOrderId))['itemCount']);
    return attemptOf(await kit.edit(codOrderId, await editing(codOrderId, units, { note })));
  };

  /** Every line and price change over REST, by name; the upsell's Switch is an edit with the option's cart. */
  const attemptsOf = async ({ codOrderId, discountId }: DiscountedOrder): Promise<Record<string, Attempt>> => {
    const units = Number((await kit.rowOf(codOrderId))['itemCount']);
    const total = await totalOf(codOrderId);
    const path = `/orders/${codOrderId}`;
    const cart = { lines: [{ variantId: variant(), quantity: units + 1 }] };
    const edit = async (quantity: number, client?: object, extra?: object) =>
      attemptOf(await kit.edit(codOrderId, await editing(codOrderId, quantity, client, extra)));
    return {
      items: await edit(units + 1),
      phone: await edit(units, { phone: '+213555900001' }),
      wilaya: await edit(units, { wilayaCode: '09', communeOns: '901' }),
      deliveryPrice: await edit(units, {}, { shippingPrice: 0, shippingPriceSource: 'manual' }),
      discountAdd: attemptOf(
        await kit.http().rest('POST', `${path}/discounts`, { amount: 100, note: 'x', expectedTotal: total }),
      ),
      discountRemove: attemptOf(
        await kit.http().rest('DELETE', `${path}/discounts/${discountId}?expectedTotal=${String(total)}`),
      ),
      upsell: attemptOf(await kit.http().rest('POST', `${path}/reprice-preview`, { cart })),
    };
  };

  /** The same over the Admin API: the edit, the upsell's Switch and both discount mutations; each one's code. */
  const gqlAttemptsOf = async ({ codOrderId, discountId }: DiscountedOrder) => {
    const units = Number((await kit.rowOf(codOrderId))['itemCount']);
    const total = await totalOf(codOrderId);
    const edit = async (quantity: number, client: object) =>
      kit.gql(
        'mutation ($id: String!, $input: CodOrderEditInput!) { editCodOrder(id: $id, input: $input) { delta } }',
        { id: codOrderId, input: await editing(codOrderId, quantity, client) },
      );
    const add = `mutation ($id: String!, $input: CodOrderManualDiscountInput!) {
      addCodOrderDiscount(id: $id, input: $input) { totals { total } } }`;
    const remove = `mutation ($id: String!, $discountId: String!, $total: Int!) {
      removeCodOrderDiscount(id: $id, discountId: $discountId, expectedTotal: $total) { total } }`;
    const input = { amount: 100, note: 'x', expectedTotal: total };
    return {
      edit: (await edit(units, { phone: '+213555900001' })).code,
      upsell: (await edit(units + 1, {})).code,
      discountAdd: (await kit.gql(add, { id: codOrderId, input })).code,
      discountRemove: (await kit.gql(remove, { id: codOrderId, discountId, total })).code,
    };
  };

  const merge = async (codOrderId: string): Promise<Attempt> =>
    attemptOf(await kit.http().rest('POST', `/orders/${codOrderId}/merge`));

  return { placeFor, discounted, goodsOf, editNote, attemptsOf, gqlAttemptsOf, merge };
}

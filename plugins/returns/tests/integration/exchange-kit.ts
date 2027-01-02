import { type ExchangeOrderBody, type PublicOrderDraftInput, RETURN_ROUTES as R } from '@cod/shared';
import { Logger } from '@vendure/core';
import { randomUUID } from 'node:crypto';
import { beforeEach, expect } from 'vitest';
import { RecordingLogger } from '../../../carriers/tests/fixtures/recording-logger';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { keyed } from '../../../order-ops/tests/integration/order-actions-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf, type RestAnswer } from '../../../order-ops/tests/integration/settings-api-kit';
import type { ChosenUnits } from '../../domain/units';
import type { returnsKit } from './returns-kit';

/** What a quote answers. */
export interface QuotedExchange {
  readonly total: number;
  readonly credit: number;
  readonly collect: number;
  readonly owed: number;
}

/** The new order's lines. */
export type NewLines = Readonly<PublicOrderDraftInput['orderItems']>;

/** Orders exchanged over HTTP as the signed-in member, with a carrier that does exchanges (`finds`). */
export function exchangeKit(
  suite: IntakeSuite,
  orders: ReturnType<typeof orderEditKit>,
  dispatching: ReturnType<typeof dispatchKit>,
  returns: ReturnType<typeof returnsKit>,
) {
  /** What the server logged of the current test: the only place a 500 says its own error. */
  const logger = new RecordingLogger();
  beforeEach(() => {
    logger.lines.length = 0;
    Logger.useLogger(logger);
  });

  /** One request; a fault of the server fails the test, and so does any status but `expected` when it is given. */
  const ask = async (
    method: 'GET' | 'POST',
    path: string,
    { body, key, expected }: { body?: unknown; key?: string; expected?: number } = {},
  ): Promise<RestAnswer> => {
    const answer = await orders.http().rest(method, path, body, key === undefined ? {} : keyed(key));
    const isAsExpected = expected === undefined ? answer.status < 500 : answer.status === expected;
    if (isAsExpected) return answer;
    const told = `${method} ${path} answered ${String(answer.status)}: ${JSON.stringify(answer.body)}`;
    throw new Error([told, ...logger.lines].join('\n'));
  };

  const prefill = (codOrderId: string) => ask('GET', pathOf(R.exchangePrefill, codOrderId));
  const quote = (codOrderId: string, body: unknown, expected?: number) =>
    ask('POST', pathOf(R.exchangeQuote, codOrderId), { body, ...(expected === undefined ? {} : { expected }) });
  const place = (codOrderId: string, body: unknown, key: string = randomUUID()) =>
    ask('POST', pathOf(R.exchange, codOrderId), { body, key });
  const processReturn = (exchangeId: string, body: unknown) =>
    ask('POST', pathOf(R.exchangeReturn, exchangeId), { body });

  /** The body a form sends to exchange `returned` for `lines`, or for one unit of the store's variant, before it is quoted. */
  const draftOf = async (codOrderId: string, returned: readonly ChosenUnits[], lines?: NewLines) => {
    const item = { variantId: orders.variantOf(suite.fixtures.a.stores[0]), quantity: 1 };
    return { orderClient: await orders.clientOf(codOrderId), orderItems: lines ?? [item], returned };
  };

  /** The same with the amounts it was quoted; anything but 200 fails the test. */
  const quotedBody = async (codOrderId: string, returned: readonly ChosenUnits[], lines?: NewLines) => {
    const draft = await draftOf(codOrderId, returned, lines);
    const answer = await quote(codOrderId, draft, 200);
    const amounts = fieldsOf(answer) as unknown as QuotedExchange;
    const body = { ...draft, total: amounts.total, credit: amounts.credit } as unknown as ExchangeOrderBody;
    return { body, amounts };
  };

  /** Exchanges `returned` of the order, every unit of its first line when omitted; the new order. */
  const exchange = async (
    codOrderId: string,
    returned?: readonly ChosenUnits[],
    lines?: NewLines,
  ): Promise<ConfirmedOrder & { readonly amounts: QuotedExchange }> => {
    const { amounts, body } = await quotedBody(codOrderId, returned ?? [await firstLineOf(codOrderId)], lines);
    const answer = await ask('POST', pathOf(R.exchange, codOrderId), { body, key: randomUUID(), expected: 201 });
    const id = String(fieldsOf(answer)['id']);
    const { orderId, storeId } = await orders.rowOf(id);
    return { codOrderId: id, orderId: String(orderId), storeId: String(storeId), amounts };
  };
  const firstLineOf = async (codOrderId: string): Promise<ChosenUnits> => {
    const itemId = await returns.lineOf(codOrderId);
    const [row] = await dispatching
      .api()
      .sql<{ quantity: number }>('SELECT quantity FROM cod_order_item WHERE id = $1', [itemId]);
    return { itemId, quantity: row?.quantity ?? 0 };
  };

  const confirm = ({ codOrderId }: ConfirmedOrder) => ask('POST', `/orders/confirm/${codOrderId}`, { expected: 200 });

  /** Confirms the order and hands it to the account it carries, as staff do; its parcel's id. */
  const sent = async (order: ConfirmedOrder): Promise<string> => {
    await confirm(order);
    const { failures } = await dispatching.dispatch({ ids: [order.codOrderId] });
    expect(failures).toEqual([]);
    const parcelId = dispatching.jobs[0]?.parcelId ?? '';
    await dispatching.run(parcelId);
    return parcelId;
  };

  const confirmedExchange = async (lines?: NewLines) => {
    const original = await returns.aDelivered(2);
    const itemId = await returns.lineOf(original.codOrderId);
    const placed = await exchange(original.codOrderId, [{ itemId, quantity: 2 }], lines);
    await confirm(placed);
    return { original, itemId, exchange: placed };
  };

  const cancelAsStaff = ({ codOrderId }: ConfirmedOrder) =>
    ask('POST', `/orders/cancel/${codOrderId}`, { body: {}, expected: 200 });

  /** The order's `exchange` timeline payloads, oldest first. */
  const linksOf = async (codOrderId: string) =>
    (
      await dispatching
        .api()
        .sql<{ payload: Record<string, unknown> }>(
          `SELECT payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'exchange' ORDER BY id`,
          [codOrderId],
        )
    ).map(({ payload }) => payload);
  const detailOf = async (codOrderId: string) =>
    fieldsOf(await ask('GET', `/orders/${codOrderId}/detail`, { expected: 200 }));

  return {
    ...{ ask, prefill, quote, place, processReturn, draftOf, quotedBody, exchange, firstLineOf },
    ...{ confirm, confirmedExchange, sent, cancelAsStaff, linksOf, detailOf },
  };
}

/** The status and the stable code of an answer. */
export const refusalOf = (answer: RestAnswer) => [answer.status, fieldsOf(answer)['code']];

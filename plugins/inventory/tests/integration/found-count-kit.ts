import { expect } from 'vitest';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { foundOrderKit } from './found-order-kit';
import { orderStockKit, type orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';

export interface LostParcel {
  readonly order: ConfirmedOrder;
  readonly parcelId: string;
  readonly variantId: string;
  readonly itemId: string;
}

type StockKit = ReturnType<typeof orderStockKit>;
type OrderKit = ReturnType<typeof foundOrderKit>;
type HistoryRow = Awaited<ReturnType<StockKit['historyOf']>>[number];

interface CountedAt {
  readonly locationId?: string;
  readonly shipments?: readonly { readonly shipmentId: string; readonly isCounted: boolean }[];
}

export interface FoundCountKit {
  readonly kit: StockKit;
  readonly doubts: ReturnType<typeof parcelDoubtKit>;
  readonly found: OrderKit;
  readonly stock: ReturnType<typeof stockApiKit>;
  readonly unconfirmed: ReturnType<typeof takeoverKit>['unconfirmed'];
  readonly onShelf: (variantId: string) => Promise<number>;
  readonly count: (itemId: string, delta: number, at?: CountedAt) => Promise<void>;
  readonly countTold: (itemId: string, delta: number, isCounted: boolean, at?: CountedAt) => Promise<void>;
  readonly saidShipped: (lost: LostParcel) => Promise<void>;
  readonly tenOnTheShelf: (title: string, isAtCarrier?: boolean) => Promise<LostParcel>;
  readonly givenBack: (title: string, counted: number | null) => Promise<LostParcel>;
  readonly madeFor: (lost: LostParcel) => ReturnType<OrderKit['foundByTheCarrier']>;
  readonly reasonsOf: (order: ConfirmedOrder) => Promise<HistoryRow[keyof HistoryRow][][]>;
  readonly sentOnce: (order: ConfirmedOrder, choices?: object) => Promise<string>;
  readonly sentAgain: (title: string) => Promise<LostParcel & { readonly second: string }>;
  readonly neverSent: (lost: LostParcel) => Promise<void>;
  readonly provenNone: (lost: LostParcel) => Promise<void>;
  readonly expectShelf: (lost: LostParcel, units: number) => Promise<void>;
}

export function foundCountKit(
  suite: ReturnType<typeof orderStockSuite>,
  dispatching: ReturnType<typeof dispatchKit>,
  orders: ReturnType<typeof orderEditKit>,
): FoundCountKit {
  const kit = orderStockKit(suite, dispatching, orders);
  const doubts = parcelDoubtKit(suite, dispatching, kit);
  const found = foundOrderKit(dispatching, kit, doubts);
  const stock = stockApiKit(dispatching);
  const { unconfirmed } = takeoverKit(suite, dispatching);

  const onShelf = async (variantId: string) => (await kit.levelOf(variantId)).onHand;
  const count = async (itemId: string, delta: number, at: CountedAt = {}): Promise<void> => {
    const answer = await stock.adjust(itemId, { delta, reason: 'stock_count', ...at });
    expect(answer.status, answer.text).toBe(200);
  };
  const countTold = async (itemId: string, delta: number, isCounted: boolean, at: CountedAt = {}): Promise<void> => {
    const questions = await stock.questionsOf(itemId, at);
    expect(questions).not.toEqual([]);
    await count(itemId, delta, { ...at, shipments: questions.map(({ shipmentId }) => ({ shipmentId, isCounted })) });
  };
  const tenOnTheShelf = async (title: string, isAtCarrier = true): Promise<LostParcel> => {
    const variantId = await kit.aProduct(title);
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    const lost = await unconfirmed(isAtCarrier, await kit.ordered(variantId, 2));
    return { ...lost, variantId, itemId };
  };
  const givenBack = async (title: string, counted: number | null): Promise<LostParcel> => {
    const lost = await tenOnTheShelf(title);
    await doubts.settle(lost.order, { parcelId: lost.parcelId, answer: 'neverSent' });
    await kit.cancelOrder(lost.order);
    expect(await onShelf(lost.variantId)).toBe(10);
    if (counted !== null) await count(lost.itemId, counted - 10);
    return lost;
  };
  const madeFor = async ({ order, parcelId }: LostParcel) => {
    const made = await found.foundByTheCarrier(order, parcelId);
    await kit.consume(made);
    return made;
  };
  const reasonsOf = async (order: ConfirmedOrder) =>
    (await kit.historyOf(order)).map(({ reason, direction, quantity }) => [reason, direction, quantity]).sort();
  const sentOnce = async ({ codOrderId }: ConfirmedOrder, choices: object = {}): Promise<string> => {
    const agentId = await dispatching.account('finds');
    await dispatching.dispatch({ ids: [codOrderId], agentId, retryUnanswered: true, ...choices });
    const parcelId = dispatching.jobs[0]?.parcelId ?? '';
    await dispatching.run(parcelId);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    return parcelId;
  };
  const sentAgain = async (title: string): Promise<LostParcel & { readonly second: string }> => {
    const lost = await tenOnTheShelf(title);
    const second = await sentOnce(lost.order);
    await kit.consume(lost.order);
    expect(await onShelf(lost.variantId)).toBe(8);
    return { ...lost, second };
  };
  const neverSent = async ({ order, parcelId }: LostParcel): Promise<void> => {
    const settled = await doubts.settle(order, { parcelId, answer: 'neverSent' });
    expect(settled.status, settled.text).toBe(200);
  };
  const saidShipped = async ({ order, parcelId }: LostParcel): Promise<void> => {
    const body = { parcelId, answer: 'carrierHasIt', trackingNumber: `SENT-${parcelId}` };
    const settled = await doubts.settle(order, body);
    expect(settled.status, settled.text).toBe(200);
  };
  const provenNone = async ({ parcelId }: LostParcel): Promise<void> => {
    await kit.sql(`UPDATE parcel SET "callStartedAt" = "callStartedAt" - interval '2 hours' WHERE id = $1`, [parcelId]);
    await doubts.nextCheck(parcelId);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ neverSentBy: 'carrier' });
  };
  const expectShelf = async ({ order, variantId }: LostParcel, units: number): Promise<void> => {
    await kit.consume(order);
    await kit.consume(order);
    expect(await onShelf(variantId)).toBe(units);
    await kit.expectBooksToAgree(variantId);
  };

  return {
    ...{ kit, doubts, found, stock, unconfirmed },
    ...{ onShelf, count, countTold, saidShipped, tenOnTheShelf, givenBack, madeFor, reasonsOf, sentOnce, sentAgain },
    ...{ neverSent, provenNone, expectShelf },
  };
}

import { CodOrderReturnsReader, CodOrderReturnsWriter } from '@cod/plugin-order-intake';
import { PARCEL_EVENT_SCHEMA, TrackingPlugin } from '@cod/plugin-tracking';
import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { RETURN_ROUTES as R, type ReturnableOrderView, type TenantScope } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { type RequestContext, TransactionalConnection } from '@vendure/core';
import { beforeAll, expect, vi } from 'vitest';
import { answering } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import {
  type ConfirmedOrder,
  type dispatchKit,
  dispatchSuite,
  fakes,
} from '../../../carriers/tests/integration/dispatch-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { trackingActionsKit } from '../../../tracking/tests/integration/parcel-actions-kit';
import { OpenReturnService } from '../../application/open-return.service';
import type { ChosenUnits } from '../../domain/units';
import { ReturnsPlugin } from '../../index';
import { UncountedStockPlugin } from '../fixtures/uncounted-stock.plugin';

const LOCK_WAIT_MS = 10_000;
/** Ids of the lines written by SQL: above every snowflake of ours, so a later line sorts after the placed ones. */
let nextLineId = 9_000_000_000_000_000_000n;

/** The server's chain up to returns: a buyer's real order, dispatched, tracked and returned. */
export const returnsSuite = (snowflakeWorkerId: number): IntakeSuite =>
  dispatchSuite(snowflakeWorkerId, {
    after: [TrackingPlugin, ReturnsPlugin, UncountedStockPlugin],
    partitionedSchemas: [PARCEL_EVENT_SCHEMA],
  });

export interface StoredReturn {
  readonly id: string;
  readonly kind: string;
  readonly state: string;
  readonly parcelId: string | null;
  readonly exchangeOrderId: string | null;
  readonly openedById: number | null;
  readonly openedAt: Date | null;
  readonly conflictAt: Date | null;
  readonly units: Record<string, number>;
}

/** Orders at each stage of a return, the routes as the signed-in member, and what was written. */
export function returnsKit(suite: IntakeSuite, dispatching: ReturnType<typeof dispatchKit>) {
  const tracking = trackingActionsKit(suite, dispatching);
  const { api } = dispatching;
  const a = (): BusinessFixture => suite.fixtures.a;

  beforeAll(() => {
    Object.assign(fakes.finds.capabilities, { supportsExchange: true });
  });

  const set = (codOrderId: string, columns: string) =>
    api().sql(`UPDATE cod_order SET ${columns} WHERE id = $1`, [codOrderId]);

  /** An order of `quantity` units the buyer has, whoever brought it: no carrier knows it. */
  const delivered = async (quantity = 1, store: StoreFixture = a().stores[0]): Promise<ConfirmedOrder> => {
    const order = await dispatching.confirmed(store, quantity);
    await set(order.codOrderId, `status = 'Delivered', "dispatchedAt" = now(), "deliveredAt" = now()`);
    return order;
  };

  /** `order` handed to the account it carries, or else to a new one, the owner of A signed in; its parcel's id. */
  const dispatched = async (order: ConfirmedOrder): Promise<string> => {
    const { carrierAccountId: own } = await dispatching.orderRowOf(order);
    await api().asOwner(a());
    const parcelId = await dispatching.parcel(
      order,
      typeof own === 'string' ? own : await dispatching.account('finds'),
    );
    fakes.finds.script.push(answering({ awaitingValidation: false }));
    await dispatching.run(parcelId);
    return parcelId;
  };

  /** `order` handed to a carrier and brought to the buyer. */
  const arrived = async <T extends ConfirmedOrder>(order: T): Promise<T & { readonly parcelId: string }> => {
    const parcelId = await dispatched(order);
    await tracking.hear(parcelId, 'delivered');
    return { ...order, parcelId };
  };
  /** An order of `quantity` units a carrier that does exchanges brought to the buyer. */
  const aDelivered = async (quantity = 1) => arrived(await dispatching.confirmed(undefined, quantity));

  /** One more line of the order's own variant, given away. */
  const addGift = async (codOrderId: string, quantity: number): Promise<string> => {
    const id = String((nextLineId += 1n));
    await api().sql(
      `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "productId", "quantity",
         "unitPrice", "totalPrice", "offerIds", "kind")
       SELECT $2, "businessId", "storeId", "codOrderId", "variantId", "productId", $3, 0, 0, '{}', 'gift'
       FROM cod_order_item WHERE "codOrderId" = $1`,
      [codOrderId, id, quantity],
    );
    return id;
  };

  /** The ids of the order's lines, oldest first. */
  const linesOf = async (codOrderId: string): Promise<string[]> =>
    (await api().sql<{ id: string }>('SELECT id FROM cod_order_item WHERE "codOrderId" = $1', [codOrderId]))
      .map(({ id }) => id)
      .sort((left, right) => (BigInt(left) < BigInt(right) ? -1 : 1));
  const lineOf = async (codOrderId: string): Promise<string> => (await linesOf(codOrderId))[0] ?? '';

  /** `work` in one transaction of `business`, as a worker runs it. */
  const inTransaction = async <T>(work: (scope: TenantScope) => Promise<T>, business = a()): Promise<T> => {
    const { ctx, businessId } = await api().scopeOf(business);
    return suite.app
      .get(TenantTransaction)
      .run(ctx, { businessId }, (tx) => work(new RequestTenantScope(tx, businessId)));
  };

  const service = () => suite.app.get<OpenReturnService<RequestContext>>(OpenReturnService);

  /** Links the order `exchangeId` to `original` as its exchange and plans the return of `items`, as placing one will. */
  const planned = (
    original: ConfirmedOrder,
    { codOrderId: exchangeId }: ConfirmedOrder,
    items: readonly ChosenUnits[],
  ): Promise<void> =>
    inTransaction(async (scope) => {
      const reader = suite.app.get(CodOrderReturnsReader);
      const order = await reader.find(scope, [original.storeId], original.codOrderId, { lock: true });
      if (order === null) throw new Error('no original');
      const link = { originalId: original.codOrderId, exchangeId, credit: 0, isCurrent: true };
      await suite.app.get(CodOrderReturnsWriter).link(scope, link);
      await service().plan(scope, order, { exchangeOrderId: exchangeId, items });
    });

  /** A new order that is {@link planned} as the exchange of `original`, with the account that delivered it, if any. */
  const exchanged = async (original: ConfirmedOrder, items: readonly ChosenUnits[]): Promise<ConfirmedOrder> => {
    const exchange = await dispatching.confirmed();
    await planned(original, exchange, items);
    const [parcel] = await api().sql<{ carrierAccountId: string }>(
      'SELECT "carrierAccountId" FROM parcel WHERE "codOrderId" = $1',
      [original.codOrderId],
    );
    if (parcel !== undefined) await dispatching.choose(exchange.codOrderId, parcel.carrierAccountId);
    return exchange;
  };

  /** The order's returns, oldest first. */
  const returnsOf = (codOrderId: string): Promise<StoredReturn[]> =>
    api().sql<StoredReturn>(
      `SELECT r.id, r.kind, r.state, r."parcelId", r."exchangeOrderId", r."openedById", r."openedAt", r."conflictAt",
         (SELECT json_object_agg(COALESCE(i."componentId", i."itemId"), i.quantity) FROM return_record_item i WHERE i."returnId" = r.id) AS units
       FROM return_record r WHERE r."codOrderId" = $1 ORDER BY r.id`,
      [codOrderId],
    );

  /** Marks return `id` processed, everything it expected restocked, as processing does. */
  const processedSql = (id: string): [string, string[]] => [
    `UPDATE return_record SET state = 'processed', "processedAt" = now(), "processedById" = 1
     WHERE id = $1 AND state = 'open'`,
    [id],
  ];
  const process = (id: string) => api().sql(...processedSql(id));

  const returnable = (codOrderId: string) => api().rest('GET', pathOf(R.returnable, codOrderId));
  /** What can still come back, as the signed-in member reads it. */
  const viewOf = async (codOrderId: string): Promise<ReturnableOrderView> =>
    (await returnable(codOrderId)).body as unknown as ReturnableOrderView;
  /** The status and the units left of each line, in the order's own line order. */
  const leftOf = async (codOrderId: string) => {
    const { status, items } = await viewOf(codOrderId);
    return { status, left: items.map(({ left }) => left) };
  };
  const statesOf = async ({ codOrderId }: ConfirmedOrder) =>
    (await returnsOf(codOrderId)).map(({ kind, state, units }) => [kind, state, ...Object.values(units)]);
  const open = (codOrderId: string, items: unknown) => api().rest('POST', pathOf(R.open, codOrderId), { items });
  const cancel = (returnId: string) => api().rest('POST', pathOf(R.cancel, returnId));
  /** Opens a return of these units; anything but 201 fails the test. Its id. */
  const opened = async (codOrderId: string, ...items: ChosenUnits[]): Promise<string> => {
    const answer = await open(codOrderId, items);
    expect([answer.status, answer.text]).toEqual([201, expect.any(String)]);
    return String(answer.body['id']);
  };

  /** The order's `return` timeline rows, oldest first. */
  const historyOf = (codOrderId: string) =>
    api().sql<{ actorKind: string; actorId: number | null; payload: Record<string, unknown> }>(
      `SELECT "actorKind", "actorId", payload FROM order_event WHERE "codOrderId" = $1 AND kind = 'return' ORDER BY id`,
      [codOrderId],
    );

  /**
   * Runs `requests` while another session holds the row of the order, or of each, then `meanwhile` in that session, and answers them
   * once it has committed. Every request waits for the row before `meanwhile` starts.
   */
  const whileHeld = async <T>(
    held: string | readonly string[],
    requests: () => readonly Promise<T>[],
    meanwhile: (sql: (statement: string, parameters?: unknown[]) => Promise<unknown>) => Promise<unknown>,
  ): Promise<T[]> => {
    const other = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await other.startTransaction();
    try {
      await other.query('SELECT 1 FROM cod_order WHERE id = ANY($1) ORDER BY id FOR UPDATE', [[held].flat()]);
      const running = requests();
      await vi.waitFor(async () => {
        const waiting = await api().sql(
          `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        expect(waiting).toHaveLength(running.length);
      }, LOCK_WAIT_MS);
      await meanwhile((statement, parameters) => other.query(statement, parameters));
      await other.commitTransaction();
      return await Promise.all(running);
    } finally {
      if (other.isTransactionActive) await other.rollbackTransaction();
      await other.release();
    }
  };

  return {
    hear: tracking.hear,
    acceptedThen: tracking.acceptedThen,
    markLost: tracking.markLost,
    moveFulfilment: tracking.moveFulfilment,
    cancelOrder: tracking.cancelOrder,
    ...{ set, delivered, dispatched, arrived, aDelivered, addGift, linesOf, lineOf, inTransaction, planned, exchanged },
    ...{
      returnsOf,
      statesOf,
      process,
      processedSql,
      returnable,
      viewOf,
      leftOf,
      open,
      opened,
      cancel,
      historyOf,
      whileHeld,
    },
  };
}

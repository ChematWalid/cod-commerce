import { ParcelTakeoverService } from '@cod/plugin-carriers';
import { DISPATCH_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import { pathOf } from '../../../carriers/tests/integration/carriers-kit';
import type { ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import type { IntakeSuite } from '../../../order-intake/tests/integration/order-intake-http-kit';
import type { consumerKit } from './consumer-kit';
import type { exchangeKit, NewLines } from './exchange-kit';
import type { returnsKit } from './returns-kit';

type Kit = Pick<ReturnType<typeof exchangeKit>, 'confirmedExchange'> &
  Pick<ReturnType<typeof returnsKit>, 'hear'> &
  Pick<ReturnType<typeof consumerKit>, 'consume'>;

export type Exchanged = Awaited<ReturnType<Kit['confirmedExchange']>>;
export type FoundOrder = ConfirmedOrder & { readonly parcelId: string };
export type FoundExchangeParcel = Exchanged & { readonly found: FoundOrder };

export function foundExchangeKit(suite: IntakeSuite, dispatching: ReturnType<typeof dispatchKit>, kit: Kit) {
  const { api } = dispatching;
  const { unconfirmed, saidNeverSent } = takeoverKit(suite, dispatching);

  const check = () => suite.app.get(ParcelTakeoverService).runDue();
  const foundOrdersOf = ({ codOrderId }: ConfirmedOrder) =>
    api().sql<FoundOrder>(
      `SELECT made.id::text AS "codOrderId", made."orderId"::text AS "orderId", made."storeId"::text AS "storeId",
         parcel.id::text AS "parcelId"
       FROM cod_order made JOIN parcel ON parcel."codOrderId" = made.id WHERE made."foundParcelOfOrderId" = $1`,
      [codOrderId],
    );

  const foundFor = async (order: ConfirmedOrder, meanwhile: () => Promise<unknown>): Promise<FoundOrder> => {
    const { parcelId } = await unconfirmed(true, order);
    await saidNeverSent(parcelId);
    await meanwhile();
    await check();
    const path = pathOf(DISPATCH_ROUTES.settleDoubt, order.codOrderId);
    const answer = await api().rest('POST', path, { parcelId, answer: 'carrierHasIt' });
    expect([answer.status, answer.body['outcome']], answer.text).toEqual([200, 'ownOrder']);
    const [found, ...more] = await foundOrdersOf(order);
    if (found === undefined) throw new Error('No order was made for the found parcel');
    expect(more).toEqual([]);
    return found;
  };
  const foundAfter = async (
    meanwhile: (made: Exchanged) => Promise<unknown>,
    lines?: NewLines,
  ): Promise<FoundExchangeParcel> => {
    const made = await kit.confirmedExchange(lines);
    return { ...made, found: await foundFor(made.exchange, () => meanwhile(made)) };
  };

  const heardTwice = async ({ parcelId, codOrderId }: FoundOrder, end: 'returned' | 'delivered'): Promise<void> => {
    for (let time = 0; time < 2; time += 1) {
      await kit.hear(parcelId, end);
      await kit.consume(codOrderId);
    }
  };

  return { check, foundOrdersOf, foundFor, foundAfter, heardTwice };
}

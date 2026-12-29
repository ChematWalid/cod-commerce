import {
  CarrierShipments,
  isDeliveredParcel,
  isLiveParcel,
  type ParcelRecord,
  ParcelRepository,
  unansweredOf,
} from '@cod/plugin-carriers';
import { CodOrderReturnsWriter } from '@cod/plugin-order-intake';
import { DuplicateOrderService } from '@cod/plugin-order-ops';
import { isParcelEnd } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ExchangeCredit } from '../application/exchange-credit';
import { ExchangeReturnService } from '../application/exchange-return.service';
import { ExchangeService } from '../application/exchange.service';
import { OpenReturnService } from '../application/open-return.service';
import { ProcessReturnService } from '../application/process-return.service';
import { ReturnRefunds } from '../application/return-refunds';
import { ReturnSettlement } from '../application/return-settlement';
import type { ExchangeParcels, OrderCopies } from '../domain/ports/exchanges.port';
import { ExchangeConflictLookup } from './exchange-conflicts';
import { RegisteredReturnedStock } from './returned-stock.registry';
import { ReturnRepository } from './return.repository';
import { ExchangeReturnedGoods } from './returned-goods';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

/** What exchanging is built over, in `inject` order. */
type ExchangeDeps = [
  ReturnedOrdersAdapter,
  ParcelRepository,
  CarrierShipments,
  DuplicateOrderService,
  CodOrderReturnsWriter,
  ReturnsSignals,
  ReturnSettlement,
  OpenReturnService<RequestContext>,
  ReturnRepository,
  RegisteredReturnedStock,
];

/** What processing by the exchange is built over, in `inject` order. */
type ExchangeReturnDeps = [
  ReturnedOrdersAdapter,
  ReturnRepository,
  OpenReturnService<RequestContext>,
  ProcessReturnService<RequestContext>,
  ReturnsSignals,
];

const neverReachedBuyer = ({ trackingStatus }: Pick<ParcelRecord, 'trackingStatus'>): boolean =>
  trackingStatus !== null && trackingStatus !== 'delivered' && isParcelEnd(trackingStatus);

const exchangeParcelsOf = (parcels: ParcelRepository, shipments: CarrierShipments): ExchangeParcels => ({
  deliveredOf: async (scope, codOrderId) => {
    // One without a number could not be named to the carrier when the exchange is dispatched (D5310).
    const delivered = (await parcels.ofOrders(scope, [codOrderId])).find(
      (parcel) => isDeliveredParcel(parcel) && parcel.trackingNumber !== null,
    );
    if (delivered === undefined) return null;
    const { carrierAccountId } = delivered;
    return { carrierAccountId, canExchange: await shipments.takesExchanges(scope, carrierAccountId) };
  },
  whereaboutsOf: async (scope, codOrderId) => {
    const sent = await parcels.ofOrders(scope, [codOrderId]);
    if (sent.some((parcel) => isLiveParcel(parcel) && !neverReachedBuyer(parcel))) return 'travelling';
    return unansweredOf(sent) === undefined ? 'ended' : 'unconfirmed';
  },
});

const copiesOf = (duplicates: DuplicateOrderService): OrderCopies => ({
  prefill: (caller, orderId) => duplicates.prefill(caller, orderId),
  quote: (caller, orderId, body) => duplicates.quote(caller, orderId, body),
  place: (caller, orderId, body, steps) => duplicates.exchange(caller, orderId, body, steps),
});

/** Exchanges, over the providers that open and process returns. */
export const EXCHANGE_PROVIDERS: Provider[] = [
  {
    provide: ReturnRefunds,
    useFactory: (orders: ReturnedOrdersAdapter, returns: ReturnRepository, stock: RegisteredReturnedStock) =>
      new ReturnRefunds(orders, returns, stock),
    inject: [ReturnedOrdersAdapter, ReturnRepository, RegisteredReturnedStock],
  },
  ExchangeConflictLookup,
  ExchangeReturnedGoods,
  {
    provide: ExchangeService,
    useFactory: (...deps: ExchangeDeps) => {
      const [orders, parcels, shipments, duplicates, links, signals, settlement, opening, returns, stock] = deps;
      const kept = { orders, journal: orders, links, signals, credit: new ExchangeCredit(orders, returns, stock) };
      const ports = { ...kept, parcels: exchangeParcelsOf(parcels, shipments), copies: copiesOf(duplicates) };
      return new ExchangeService<RequestContext>(ports, settlement, opening);
    },
    inject: [
      ReturnedOrdersAdapter,
      ParcelRepository,
      CarrierShipments,
      DuplicateOrderService,
      CodOrderReturnsWriter,
      ReturnsSignals,
      ReturnSettlement,
      OpenReturnService,
      ReturnRepository,
      RegisteredReturnedStock,
    ],
  },
  {
    provide: ExchangeReturnService,
    useFactory: (...[orders, returns, opening, processing, signals]: ExchangeReturnDeps) =>
      new ExchangeReturnService({ orders, returns, signals, now: () => new Date() }, opening, processing),
    inject: [ReturnedOrdersAdapter, ReturnRepository, OpenReturnService, ProcessReturnService, ReturnsSignals],
  },
];

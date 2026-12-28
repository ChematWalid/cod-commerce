import { ParcelRepository } from '@cod/plugin-carriers';
import { OrderCommentsService } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { BulkProcessService } from '../application/bulk-process.service';
import { ProcessReturnService } from '../application/process-return.service';
import { ReturnSettlement } from '../application/return-settlement';
import type { CarrierParcels, ReturnNotes } from '../domain/ports/return-processing.port';
import { RETURNED_STOCK_REGISTRAR } from '../domain/ports/returned-stock.port';
import { ReturnProcessedOutbox } from './return-processed.outbox';
import { RegisteredReturnedStock } from './returned-stock.registry';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

/** What processing is built over, in `inject` order. */
type ProcessDeps = [
  ReturnedOrdersAdapter,
  ReturnRepository,
  OrderCommentsService,
  ReturnProcessedOutbox,
  RegisteredReturnedStock,
  ReturnsSignals,
  ReturnSettlement,
  ParcelRepository,
];

const notesOf = (comments: OrderCommentsService): ReturnNotes => ({
  add: async (caller, codOrderId, body, at) => {
    await comments.add(caller, codOrderId, { body }, at);
  },
});

const carrierParcelsOf = (parcels: ParcelRepository): CarrierParcels => ({
  // An order has one parcel at a carrier at most (D5109); a failed or withdrawn one brought nothing.
  takenOf: async (scope, codOrderId) =>
    (await parcels.ofOrders(scope, [codOrderId])).find(({ state }) => state === 'dispatched')?.id ?? null,
});

/** Processing returns, one by one and in bulk, over the providers that open them. */
export const PROCESS_RETURN_PROVIDERS: Provider[] = [
  ReturnProcessedOutbox,
  RegisteredReturnedStock,
  { provide: RETURNED_STOCK_REGISTRAR, useExisting: RegisteredReturnedStock },
  {
    provide: ProcessReturnService,
    useFactory: (...[orders, returns, comments, events, stock, signals, settlement, parcels]: ProcessDeps) => {
      const kept = { orders, returns, journal: orders, notes: notesOf(comments), parcels: carrierParcelsOf(parcels) };
      const ports = { ...kept, events, stock, signals, now: () => new Date() };
      return new ProcessReturnService<RequestContext>(ports, settlement);
    },
    inject: [
      ReturnedOrdersAdapter,
      ReturnRepository,
      OrderCommentsService,
      ReturnProcessedOutbox,
      RegisteredReturnedStock,
      ReturnsSignals,
      ReturnSettlement,
      ParcelRepository,
    ],
  },
  {
    provide: BulkProcessService,
    useFactory: (returns: ProcessReturnService<RequestContext>) => new BulkProcessService(returns),
    inject: [ProcessReturnService],
  },
];

import { OrderCommentsService } from '@cod/plugin-order-ops';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { BulkProcessService } from '../application/bulk-process.service';
import { ProcessReturnService } from '../application/process-return.service';
import { ReturnSettlement } from '../application/return-settlement';
import type { ReturnNotes } from '../domain/ports/return-processing.port';
import { ReturnProcessedOutbox } from './return-processed.outbox';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

/** What processing is built over, in `inject` order. */
type ProcessDeps = [
  ReturnedOrdersAdapter,
  ReturnRepository,
  OrderCommentsService,
  ReturnProcessedOutbox,
  ReturnsSignals,
  ReturnSettlement,
];

const notesOf = (comments: OrderCommentsService): ReturnNotes => ({
  add: async (caller, codOrderId, body, at) => {
    await comments.add(caller, codOrderId, { body }, at);
  },
});

/** Processing returns, one by one and in bulk, over the providers that open them. */
export const PROCESS_RETURN_PROVIDERS: Provider[] = [
  ReturnProcessedOutbox,
  {
    provide: ProcessReturnService,
    useFactory: (...[orders, returns, comments, events, signals, settlement]: ProcessDeps) => {
      const ports = { orders, returns, journal: orders, notes: notesOf(comments), events, signals };
      return new ProcessReturnService<RequestContext>({ ...ports, now: () => new Date() }, settlement);
    },
    inject: [
      ReturnedOrdersAdapter,
      ReturnRepository,
      OrderCommentsService,
      ReturnProcessedOutbox,
      ReturnsSignals,
      ReturnSettlement,
    ],
  },
  {
    provide: BulkProcessService,
    useFactory: (returns: ProcessReturnService<RequestContext>) => new BulkProcessService(returns),
    inject: [ProcessReturnService],
  },
];

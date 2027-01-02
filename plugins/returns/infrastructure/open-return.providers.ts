import { CodOrderReturnsWriter } from '@cod/plugin-order-intake';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OpenReturnService } from '../application/open-return.service';
import { type OpenReturnPorts, ReturnSettlement } from '../application/return-settlement';
import { ParcelStatusConsumer } from './parcel-status.consumer';
import { ReturnProcessedOutbox } from './return-processed.outbox';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

/** What opening is built over, in `inject` order. */
type OpenDeps = [ReturnedOrdersAdapter, ReturnRepository, ReturnProcessedOutbox, ReturnsSignals];
const OPEN_DEPS = [ReturnedOrdersAdapter, ReturnRepository, ReturnProcessedOutbox, ReturnsSignals];

const portsOf = (...[orders, returns, events, signals]: OpenDeps): OpenReturnPorts<RequestContext> => ({
  orders,
  returns,
  events,
  signals,
  journal: orders,
  now: () => new Date(),
});

/** Opening, planning and cancelling returns, by staff and by parcels. */
export const OPEN_RETURN_PROVIDERS: Provider[] = [
  ReturnRepository,
  ReturnedOrdersAdapter,
  ReturnsSignals,
  {
    provide: ReturnSettlement,
    useFactory: (links: CodOrderReturnsWriter, ...deps: OpenDeps) =>
      new ReturnSettlement({ ...portsOf(...deps), links }),
    inject: [CodOrderReturnsWriter, ...OPEN_DEPS],
  },
  {
    provide: OpenReturnService,
    useFactory: (settlement: ReturnSettlement, ...deps: OpenDeps) =>
      new OpenReturnService<RequestContext>(portsOf(...deps), settlement),
    inject: [ReturnSettlement, ...OPEN_DEPS],
  },
  ParcelStatusConsumer,
];

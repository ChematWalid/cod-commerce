import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { OpenReturnService } from '../application/open-return.service';
import { ReturnSettlement } from '../application/return-settlement';
import { ParcelStatusConsumer } from './parcel-status.consumer';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

/** Opening, planning and cancelling returns, by staff and by parcels. */
export const OPEN_RETURN_PROVIDERS: Provider[] = [
  ReturnRepository,
  ReturnedOrdersAdapter,
  ReturnsSignals,
  {
    provide: OpenReturnService,
    useFactory: (orders: ReturnedOrdersAdapter, returns: ReturnRepository, signals: ReturnsSignals) => {
      const ports = { orders, returns, journal: orders, signals, now: () => new Date() };
      return new OpenReturnService<RequestContext>(ports, new ReturnSettlement(ports));
    },
    inject: [ReturnedOrdersAdapter, ReturnRepository, ReturnsSignals],
  },
  ParcelStatusConsumer,
];

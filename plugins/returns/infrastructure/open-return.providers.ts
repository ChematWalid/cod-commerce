import type { Provider } from '@nestjs/common';
import { Logger, type RequestContext } from '@vendure/core';
import { OpenReturnService } from '../application/open-return.service';
import type { OpenReturnSignals } from '../domain/ports/returned-orders.port';
import { ParcelStatusConsumer } from './parcel-status.consumer';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';

const LOG_CONTEXT = 'Returns';

const signals: OpenReturnSignals = {
  skipped: ({ businessId }, codOrderId, code) => {
    Logger.info(JSON.stringify({ event: 'returns.open.skipped', businessId, codOrderId, code }), LOG_CONTEXT);
  },
};

/** Opening, planning and cancelling returns, by staff and by parcels. */
export const OPEN_RETURN_PROVIDERS: Provider[] = [
  ReturnRepository,
  ReturnedOrdersAdapter,
  {
    provide: OpenReturnService,
    useFactory: (orders: ReturnedOrdersAdapter, returns: ReturnRepository) =>
      new OpenReturnService<RequestContext>({ orders, returns, journal: orders, signals, now: () => new Date() }),
    inject: [ReturnedOrdersAdapter, ReturnRepository],
  },
  ParcelStatusConsumer,
];

import type { Provider } from '@nestjs/common';
import { ClientHistoryService } from '../../application/client-history/client-history.service';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { CodOrderPhoneHistory } from './phone-history.adapter';

/** The client history use case over its adapters (D4305). */
export const CLIENT_HISTORY_PROVIDERS: Provider[] = [
  CodOrderPhoneHistory,
  {
    provide: ClientHistoryService,
    useFactory: (orders: CodOrderRows, history: CodOrderPhoneHistory) => new ClientHistoryService({ orders, history }),
    inject: [CodOrderRows, CodOrderPhoneHistory],
  },
];

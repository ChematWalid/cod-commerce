import type { Provider } from '@nestjs/common';
import { CustomerListService } from '../application/customer-list.service';
import {
  CUSTOMER_ACTIVITY,
  CUSTOMER_READS,
  type CustomerActivityPort,
  type CustomerReadStore,
} from '../application/ports/customers-api.port';
import { CustomerActivityAdapter } from './customer-activity.adapter';
import { TypeOrmCustomerReads } from './customer-read.repository';

/** The customers API's use cases over their adapters (P4.S7 Tasks 5-7), as `application/` stays framework-free. */
export const CUSTOMERS_API_PROVIDERS: Provider[] = [
  { provide: CUSTOMER_READS, useClass: TypeOrmCustomerReads },
  { provide: CUSTOMER_ACTIVITY, useClass: CustomerActivityAdapter },
  {
    provide: CustomerListService,
    useFactory: (customers: CustomerReadStore, activity: CustomerActivityPort) =>
      new CustomerListService({ customers, activity }),
    inject: [CUSTOMER_READS, CUSTOMER_ACTIVITY],
  },
];

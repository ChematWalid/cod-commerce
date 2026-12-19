import type { Provider } from '@nestjs/common';
import { CustomerDetailService } from '../application/customer-detail.service';
import { CustomerListService } from '../application/customer-list.service';
import {
  BUYER_ORDERS,
  type BuyerOrdersPort,
  CUSTOMER_TRANSACTIONS,
  type CustomerTransactions,
} from '../application/ports/customer-projection.port';
import {
  CUSTOMER_ACTIVITY,
  CUSTOMER_READS,
  type CustomerActivityPort,
  type CustomerReadStore,
  ORDER_REACH,
  type OrderReachPort,
} from '../application/ports/customers-api.port';
import { CustomerActivityAdapter } from './customer-activity.adapter';
import { TypeOrmCustomerReads } from './customer-read.repository';
import { IntakeOrderReach } from './order-reach.adapter';

/** What the detail is built over, in `inject` order. */
type DetailDeps = [CustomerReadStore, BuyerOrdersPort, OrderReachPort, CustomerTransactions, CustomerActivityPort];

/**
 * The customers API's use cases over their adapters (P4.S7 Tasks 5-7), as `application/` stays framework-free; the
 * buyer reader and the transactions come from the projection's providers.
 */
export const CUSTOMERS_API_PROVIDERS: Provider[] = [
  { provide: CUSTOMER_READS, useClass: TypeOrmCustomerReads },
  { provide: CUSTOMER_ACTIVITY, useClass: CustomerActivityAdapter },
  {
    provide: CustomerListService,
    useFactory: (customers: CustomerReadStore, activity: CustomerActivityPort) =>
      new CustomerListService({ customers, activity }),
    inject: [CUSTOMER_READS, CUSTOMER_ACTIVITY],
  },
  { provide: ORDER_REACH, useClass: IntakeOrderReach },
  {
    provide: CustomerDetailService,
    useFactory: (...[customers, orders, reach, transactions, activity]: DetailDeps) =>
      new CustomerDetailService({ customers, orders, reach, transactions, activity }),
    inject: [CUSTOMER_READS, BUYER_ORDERS, ORDER_REACH, CUSTOMER_TRANSACTIONS, CUSTOMER_ACTIVITY],
  },
];

import { BLOCK_CANCEL_INLINE_MAX } from '@cod/shared';
import type { Provider } from '@nestjs/common';
import { BuyerStandings } from '../application/buyer-standings.service';
import { CustomerBlockService } from '../application/customer-block.service';
import { OrderStandings } from '../application/order-standings.service';
import { CustomerDetailService } from '../application/customer-detail.service';
import { CustomerProjection } from '../application/customer-projection.service';
import { CustomerListService } from '../application/customer-list.service';
import {
  BUYER_BANS,
  BUYER_ORDERS,
  type BuyerBanPort,
  type BuyerOrdersPort,
  CUSTOMER_TRANSACTIONS,
  type CustomerTransactions,
} from '../application/ports/customer-projection.port';
import {
  CUSTOMER_ACTIVITY,
  CUSTOMER_EXPORT_FILES,
  CUSTOMER_READS,
  type CustomerActivityPort,
  type CustomerExportFilesPort,
  type CustomerReadStore,
  ORDER_CANCELS,
  ORDER_REACH,
  type OrderCancellerPort,
  type OrderReachPort,
} from '../application/ports/customers-api.port';
import { CUSTOMERS_SIGNALS, type CustomersSignals } from '../application/ports/customers-signals.port';
import { logBlockCancelFailure, logBlockAuditFailure, logBlocked } from './customer-block-log';
import { CustomerActivityAdapter } from './customer-activity.adapter';
import { CustomerExportFilesAdapter } from './customer-export-files.adapter';
import { TypeOrmCustomerReads } from './customer-read.repository';
import { OrderOpsCanceller } from './order-canceller.adapter';
import { IntakeOrderReach } from './order-reach.adapter';

/** What the list is built over, in `inject` order. */
type ListDeps = [CustomerReadStore, CustomerActivityPort, CustomerExportFilesPort, BuyerBanPort, BuyerOrdersPort];

/** What the detail is built over, in `inject` order. */
type DetailDeps = [
  CustomerReadStore,
  BuyerOrdersPort,
  OrderReachPort,
  OrderCancellerPort,
  CustomerTransactions,
  CustomerActivityPort,
  BuyerBanPort,
];

/** What the block is built over, in `inject` order. */
type BlockDeps = [
  CustomerReadStore,
  BuyerOrdersPort,
  BuyerBanPort,
  OrderCancellerPort,
  CustomerProjection,
  CustomerTransactions,
  CustomerActivityPort,
  CustomersSignals,
];

/**
 * The customers API's use cases over their adapters (P4.S7 Tasks 5-7), as `application/` stays framework-free; the
 * buyer reader and the transactions come from the projection's providers.
 */
export const CUSTOMERS_API_PROVIDERS: Provider[] = [
  { provide: CUSTOMER_READS, useClass: TypeOrmCustomerReads },
  { provide: CUSTOMER_ACTIVITY, useClass: CustomerActivityAdapter },
  { provide: CUSTOMER_EXPORT_FILES, useClass: CustomerExportFilesAdapter },
  {
    provide: CustomerListService,
    useFactory: (...[customers, activity, files, bans, orders]: ListDeps) =>
      new CustomerListService({ customers, activity, files, bans, orders }),
    inject: [CUSTOMER_READS, CUSTOMER_ACTIVITY, CUSTOMER_EXPORT_FILES, BUYER_BANS, BUYER_ORDERS],
  },
  {
    provide: BuyerStandings,
    useFactory: (customers: CustomerReadStore) => new BuyerStandings(customers),
    inject: [CUSTOMER_READS],
  },
  {
    provide: OrderStandings,
    useFactory: (standings: BuyerStandings, bans: BuyerBanPort) => new OrderStandings(standings, bans),
    inject: [BuyerStandings, BUYER_BANS],
  },
  { provide: ORDER_REACH, useClass: IntakeOrderReach },
  { provide: ORDER_CANCELS, useClass: OrderOpsCanceller },
  {
    provide: CustomerDetailService,
    useFactory: (...[customers, orders, reach, cancels, transactions, activity, bans]: DetailDeps) =>
      new CustomerDetailService({ customers, orders, reach, cancels, transactions, activity, bans }),
    inject: [
      CUSTOMER_READS,
      BUYER_ORDERS,
      ORDER_REACH,
      ORDER_CANCELS,
      CUSTOMER_TRANSACTIONS,
      CUSTOMER_ACTIVITY,
      BUYER_BANS,
    ],
  },
  {
    provide: CustomerBlockService,
    useFactory: (...[customers, orders, bans, cancels, standings, transactions, activity, signals]: BlockDeps) =>
      new CustomerBlockService({
        customers,
        orders,
        bans,
        cancels,
        standings,
        transactions,
        activity,
        signals,
        cancelCap: BLOCK_CANCEL_INLINE_MAX,
        onCancelFailure: logBlockCancelFailure,
        onBlocked: logBlocked,
        onAuditFailure: logBlockAuditFailure,
      }),
    inject: [
      CUSTOMER_READS,
      BUYER_ORDERS,
      BUYER_BANS,
      ORDER_CANCELS,
      CustomerProjection,
      CUSTOMER_TRANSACTIONS,
      CUSTOMER_ACTIVITY,
      CUSTOMERS_SIGNALS,
    ],
  },
];

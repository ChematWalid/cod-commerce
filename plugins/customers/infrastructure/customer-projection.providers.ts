import { BuyerOrders } from '@cod/plugin-order-intake';
import { PlatformValkey } from '@cod/plugin-platform-jobs';
import { BuyerBanService } from '@cod/plugin-spam';
import type { Provider } from '@nestjs/common';
import { CustomerProjection } from '../application/customer-projection.service';
import {
  BUYER_BANS,
  BUYER_ORDERS,
  CUSTOMER_BUSINESSES,
  CUSTOMER_STORE,
  CUSTOMER_TRANSACTIONS,
  REBUILD_CURSOR,
  type BuyerBanPort,
  type BuyerOrdersPort,
  type CustomerBusinesses,
  type CustomerStore,
  type CustomerTransactions,
  type RebuildCursor,
} from '../application/ports/customer-projection.port';
import { CUSTOMERS_SIGNALS, type CustomersSignals } from '../application/ports/customers-signals.port';
import { CustomerProjectionConsumer } from './customer-projection.consumer';
import { customersSignals } from './customers-signals';
import { logRebuildFailure } from './customer-rebuild.task';
import { ValkeyRebuildCursor } from './valkey-rebuild-cursor';
import { PgCustomerStore } from './pg-customer-store';
import { TenancyCustomerBusinesses, TenantCustomerTransactions } from './tenancy-customer-ports';

/**
 * The projection (P4.S7 Task 4): order-intake's buyer reader and spam's ban facade answer customers' ports as they are
 * (their shapes match, checked here by type), the store and tenancy adapters behind theirs, and the Nest-free use case.
 */
export const CUSTOMER_PROJECTION_PROVIDERS: Provider[] = [
  { provide: BUYER_ORDERS, useFactory: (orders: BuyerOrders): BuyerOrdersPort => orders, inject: [BuyerOrders] },
  { provide: BUYER_BANS, useFactory: (bans: BuyerBanService): BuyerBanPort => bans, inject: [BuyerBanService] },
  { provide: CUSTOMERS_SIGNALS, useValue: customersSignals },
  { provide: CUSTOMER_STORE, useClass: PgCustomerStore },
  { provide: CUSTOMER_TRANSACTIONS, useClass: TenantCustomerTransactions },
  { provide: CUSTOMER_BUSINESSES, useClass: TenancyCustomerBusinesses },
  { provide: REBUILD_CURSOR, useClass: ValkeyRebuildCursor },
  {
    provide: CustomerProjection,
    useFactory: (
      ...[orders, bans, customers, transactions, businesses, cursor, signals]: [
        BuyerOrdersPort,
        BuyerBanPort,
        CustomerStore,
        CustomerTransactions,
        CustomerBusinesses,
        RebuildCursor,
        CustomersSignals,
      ]
    ) =>
      new CustomerProjection({
        orders,
        bans,
        customers,
        transactions,
        businesses,
        cursor,
        signals,
        now: Date.now,
        onRebuildFailure: logRebuildFailure,
      }),
    inject: [
      BUYER_ORDERS,
      BUYER_BANS,
      CUSTOMER_STORE,
      CUSTOMER_TRANSACTIONS,
      CUSTOMER_BUSINESSES,
      REBUILD_CURSOR,
      CUSTOMERS_SIGNALS,
    ],
  },
  CustomerProjectionConsumer,
];

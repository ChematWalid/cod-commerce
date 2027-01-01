import { OrderCommentsService } from '@cod/plugin-order-ops';
import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { AcceptanceFormService } from '../application/acceptance-form.service';
import { AcceptanceStandingReader } from '../application/acceptance-standing';
import { AcceptanceService } from '../application/acceptance.service';
import { ArrivedFirstService } from '../application/arrived-first.service';
import { RefusedGoods } from '../application/refused-goods';
import { ReturnReversal } from '../application/return-reversal';
import { ReturnSettlement } from '../application/return-settlement';
import { AcceptanceMembersAdapter, AcceptedOrdersAdapter } from './acceptance.adapters';
import { OrderAcceptanceOutbox } from './order-acceptance.outbox';
import { notesOf } from './return-notes';
import { ReturnProcessedOutbox } from './return-processed.outbox';
import { RegisteredReturnedStock } from './returned-stock.registry';
import { ReturnRepository } from './return.repository';
import { ReturnedOrdersAdapter } from './returned-orders.adapter';
import { ReturnsSignals } from './returns.signals';

type AcceptanceDeps = [
  AcceptanceMembersAdapter,
  AcceptanceStandingReader,
  AcceptedOrdersAdapter,
  ReturnedOrdersAdapter,
  ReturnRepository,
  OrderCommentsService,
  OrderAcceptanceOutbox,
  ReturnsSignals,
  ReturnReversal,
  ReturnSettlement,
  SnowflakeIdGeneratorPort,
];

const now = (): Date => new Date();

const acceptanceServiceOf = (...deps: AcceptanceDeps): AcceptanceService<RequestContext> => {
  const [members, standing, accepted, orders, returns, comments, events, signals, reversal, settlement, ids] = deps;
  const goods = new RefusedGoods({ returns, journal: orders, parcels: accepted, stock: accepted, now }, reversal);
  const nextId = (): string => ids.next();
  const told = { notes: notesOf(comments), journal: accepted, events, signals };
  return new AcceptanceService(
    { members, orders, accepted, ...told, nextId, now },
    { standing, goods, reversal, settlement },
  );
};

type ArrivedFirstDeps = [
  ReturnedOrdersAdapter,
  ReturnRepository,
  RegisteredReturnedStock,
  OrderAcceptanceOutbox,
  ReturnsSignals,
  SnowflakeIdGeneratorPort,
];

/** What a buyer kept of an order, over the providers that open, process and undo returns. */
export const ACCEPTANCE_PROVIDERS: Provider[] = [
  AcceptanceMembersAdapter,
  AcceptedOrdersAdapter,
  OrderAcceptanceOutbox,
  {
    provide: ReturnReversal,
    useFactory: (
      events: ReturnProcessedOutbox,
      stock: RegisteredReturnedStock,
      signals: ReturnsSignals,
      settlement: ReturnSettlement,
    ) => new ReturnReversal({ events, stock, signals, now }, settlement),
    inject: [ReturnProcessedOutbox, RegisteredReturnedStock, ReturnsSignals, ReturnSettlement],
  },
  {
    provide: AcceptanceStandingReader,
    useFactory: (orders: ReturnedOrdersAdapter, parcels: AcceptedOrdersAdapter, settlement: ReturnSettlement) =>
      new AcceptanceStandingReader({ orders, parcels }, settlement),
    inject: [ReturnedOrdersAdapter, AcceptedOrdersAdapter, ReturnSettlement],
  },
  {
    provide: AcceptanceFormService,
    useFactory: (members: AcceptanceMembersAdapter, standing: AcceptanceStandingReader) =>
      new AcceptanceFormService<RequestContext>(members, standing),
    inject: [AcceptanceMembersAdapter, AcceptanceStandingReader],
  },
  {
    provide: AcceptanceService,
    useFactory: acceptanceServiceOf,
    inject: [
      AcceptanceMembersAdapter,
      AcceptanceStandingReader,
      AcceptedOrdersAdapter,
      ReturnedOrdersAdapter,
      ReturnRepository,
      OrderCommentsService,
      OrderAcceptanceOutbox,
      ReturnsSignals,
      ReturnReversal,
      ReturnSettlement,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
  {
    provide: ArrivedFirstService,
    useFactory: (...[orders, returns, stock, events, signals, ids]: ArrivedFirstDeps) => {
      const nextId = (): string => ids.next();
      return new ArrivedFirstService<RequestContext>({
        ...{ orders, returns, stock, journal: orders, events, signals, nextId, now },
      });
    },
    inject: [
      ReturnedOrdersAdapter,
      ReturnRepository,
      RegisteredReturnedStock,
      OrderAcceptanceOutbox,
      ReturnsSignals,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
];

import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { ORDER_OPS_SIGNALS, type OrderFlowSignals } from '../../domain/ports/order-signals.port';
import { ORDER_TIMELINE_WRITER } from '../../application/order-timeline-writer';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { ActingAdministrator } from '../acting-administrator.adapter';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { TypeOrmManualDiscounts } from '../discounts/manual-discount.repository';
import { CodOrderEditProjection } from './cod-order-projection.adapter';
import { FoundParcelLinks } from './linked-orders.adapter';
import { OrderEditedOutbox } from './order-edited.outbox';
import { PricingRepricer } from './pricing-repricer.adapter';
import { VendureOrderEditor } from './vendure-order-editor';

/** What the edit use case is built over, in `inject` order. */
type EditDeps = [
  CodOrderRows,
  CodOrderEditProjection,
  FoundParcelLinks,
  VendureOrderEditor,
  PricingRepricer,
  TypeOrmManualDiscounts,
  OrderTimelineWriter,
  OrderEditedOutbox,
  ActingAdministrator,
  OrderFlowSignals,
  SnowflakeIdGeneratorPort,
];

/** The order edit use case over its adapters (D4302, D4303, D4309, D4310). */
export const EDIT_PROVIDERS: Provider[] = [
  CodOrderEditProjection,
  FoundParcelLinks,
  VendureOrderEditor,
  PricingRepricer,
  TypeOrmManualDiscounts,
  OrderEditedOutbox,
  {
    provide: OrderEditService,
    useFactory: (
      ...[
        orders,
        projection,
        linked,
        editor,
        repricer,
        discounts,
        timeline,
        publisher,
        administrator,
        signals,
        ids,
      ]: EditDeps
    ) =>
      new OrderEditService({
        orders,
        projection,
        linked,
        editor,
        repricer,
        discounts,
        timeline,
        publisher,
        administrator,
        signals,
        ids,
      }),
    inject: [
      CodOrderRows,
      CodOrderEditProjection,
      FoundParcelLinks,
      VendureOrderEditor,
      PricingRepricer,
      TypeOrmManualDiscounts,
      ORDER_TIMELINE_WRITER,
      OrderEditedOutbox,
      ActingAdministrator,
      ORDER_OPS_SIGNALS,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
];

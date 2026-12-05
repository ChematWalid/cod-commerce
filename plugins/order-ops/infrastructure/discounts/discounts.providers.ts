import type { Provider } from '@nestjs/common';
import { DeliveryOptionsService } from '../../application/delivery/delivery-options.service';
import { ManualDiscountService } from '../../application/discounts/manual-discount.service';
import { ORDER_TIMELINE_WRITER } from '../../application/order-timeline-writer';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { ActingAdministrator } from '../acting-administrator.adapter';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { DeliveryPricingQuotes } from '../delivery/shipping-quote.adapter';
import { GeoStopdeskDirectory } from '../delivery/stopdesk-directory.adapter';
import { CodOrderEditProjection } from '../edit/cod-order-projection.adapter';
import { OrderEditedOutbox } from '../edit/order-edited.outbox';
import { VendureOrderEditor } from '../edit/vendure-order-editor';
import { TypeOrmManualDiscounts } from './manual-discount.repository';

/** What the manual discount use case is built over, in `inject` order: the order edit's own adapters (D4303). */
type DiscountDeps = [
  CodOrderRows,
  CodOrderEditProjection,
  VendureOrderEditor,
  TypeOrmManualDiscounts,
  OrderTimelineWriter,
  OrderEditedOutbox,
  ActingAdministrator,
];

/** Manual discounts and the order form's delivery options (P4.S3 Task 6); the edit adapters come from EDIT_PROVIDERS. */
export const DISCOUNT_PROVIDERS: Provider[] = [
  DeliveryPricingQuotes,
  GeoStopdeskDirectory,
  {
    provide: ManualDiscountService,
    useFactory: (...[orders, projection, editor, rows, timeline, publisher, administrator]: DiscountDeps) =>
      new ManualDiscountService({ orders, projection, editor, rows, timeline, publisher, administrator }),
    inject: [
      CodOrderRows,
      CodOrderEditProjection,
      VendureOrderEditor,
      TypeOrmManualDiscounts,
      ORDER_TIMELINE_WRITER,
      OrderEditedOutbox,
      ActingAdministrator,
    ],
  },
  {
    provide: DeliveryOptionsService,
    useFactory: (
      orders: CodOrderRows,
      projection: CodOrderEditProjection,
      quotes: DeliveryPricingQuotes,
      desks: GeoStopdeskDirectory,
    ) => new DeliveryOptionsService({ orders, projection, quotes, desks }),
    inject: [CodOrderRows, CodOrderEditProjection, DeliveryPricingQuotes, GeoStopdeskDirectory],
  },
];

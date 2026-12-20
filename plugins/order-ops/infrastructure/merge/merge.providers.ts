import type { Provider } from '@nestjs/common';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { OrderMergeService } from '../../application/merge/order-merge.service';
import { ORDER_TIMELINE_WRITER } from '../../application/order-timeline-writer';
import type { OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { ActingAdministrator } from '../acting-administrator.adapter';
import { CodOrderRows } from '../cod-order-rows.adapter';
import { CodOrderEditProjection } from '../edit/cod-order-projection.adapter';
import { PricingRepricer } from '../edit/pricing-repricer.adapter';
import { VendureOrderEditor } from '../edit/vendure-order-editor';
import { SettingsActivityAdapter } from '../settings-activity.adapter';
import { VendureOrderMoves } from '../vendure/order-move.adapter';

/** What the merge use case is built over, in `inject` order. */
type MergeDeps = [
  CodOrderRows,
  VendureOrderMoves,
  CodOrderEditProjection,
  VendureOrderEditor,
  PricingRepricer,
  OrderEditService,
  OrderTimelineWriter,
  ActingAdministrator,
  SettingsActivityAdapter,
];

/** The duplicate merge use case (P4.S5b) over the order actions' and the edit's adapters. */
export const MERGE_PROVIDERS: Provider[] = [
  {
    provide: OrderMergeService,
    useFactory: (
      ...[orders, moves, projection, editor, repricer, edits, timeline, administrator, activity]: MergeDeps
    ) =>
      new OrderMergeService({ orders, moves, projection, editor, repricer, edits, timeline, administrator, activity }),
    inject: [
      CodOrderRows,
      VendureOrderMoves,
      CodOrderEditProjection,
      VendureOrderEditor,
      PricingRepricer,
      OrderEditService,
      ORDER_TIMELINE_WRITER,
      ActingAdministrator,
      SettingsActivityAdapter,
    ],
  },
];

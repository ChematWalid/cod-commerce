import { z } from 'zod';
import { IMPORT_FORMATS } from '../catalog-import/constants';
import { idSchema } from '../ids/id-schema';
import { ORDER_EXPORT_COLUMNS, ORDER_EXPORT_SCOPES, type OrderExportColumnKey } from '../orders/order-export';

/** The columns only the deliveries export writes; the others are the order export's. */
export const DELIVERY_EXPORT_COLUMNS = [
  { key: 'carrier', headerId: 'order-ops.export.carrier' },
  { key: 'trackingNumber', headerId: 'order-ops.export.tracking-number' },
  { key: 'trackingStatus', headerId: 'order-ops.export.tracking-status' },
  { key: 'carrierLabel', headerId: 'order-ops.export.carrier-label' },
  { key: 'dispatchedAt', headerId: 'order-ops.export.dispatched-at' },
  { key: 'deliveredAt', headerId: 'order-ops.export.delivered-at' },
  { key: 'daysInStage', headerId: 'order-ops.export.days-in-stage' },
  { key: 'late', headerId: 'order-ops.export.late' },
  { key: 'payoutState', headerId: 'order-ops.export.payout-state' },
] as const;

export type DeliveryExportColumnKey = (typeof DELIVERY_EXPORT_COLUMNS)[number]['key'];

export const DELIVERY_EXPORT_TEMPLATE_IDS = ['deliveries', 'follow-up', 'cash-reconciliation'] as const;
export type DeliveryExportTemplateId = (typeof DELIVERY_EXPORT_TEMPLATE_IDS)[number];

/** The deliveries export's templates, columns in file order. Cash reconciliation names no buyer. */
export const DELIVERY_EXPORT_TEMPLATES: readonly {
  readonly id: DeliveryExportTemplateId;
  readonly columns: readonly (OrderExportColumnKey | DeliveryExportColumnKey)[];
}[] = [
  {
    id: 'deliveries',
    columns: [
      ...ORDER_EXPORT_COLUMNS.map((column) => column.key),
      'carrier',
      'trackingNumber',
      'trackingStatus',
      'carrierLabel',
      'dispatchedAt',
      'deliveredAt',
    ],
  },
  {
    id: 'follow-up',
    columns: [
      'orderNumber',
      'customerName',
      'phoneNational',
      'wilaya',
      'commune',
      'carrier',
      'trackingNumber',
      'trackingStatus',
      'daysInStage',
      'late',
    ],
  },
  {
    id: 'cash-reconciliation',
    columns: ['orderNumber', 'carrier', 'trackingNumber', 'deliveredAt', 'total', 'collect', 'shipping', 'payoutState'],
  },
];

/**
 * `POST /orders/tracking/export`: one store, the tracking page's URL state (order and tracking filters alike, read as
 * the list reads it), a template and a format.
 */
export const trackingExportBodySchema = z
  .strictObject({
    storeId: idSchema,
    scope: z.enum(ORDER_EXPORT_SCOPES),
    template: z.enum(DELIVERY_EXPORT_TEMPLATE_IDS),
    format: z.enum(IMPORT_FORMATS),
    query: z.record(z.string(), z.unknown()).optional(),
  })
  .refine((body) => body.scope === 'all' || Boolean(body.query?.['ids']), {
    message: 'a page export names the ids it shows',
    path: ['query', 'ids'],
  });

export type TrackingExportBody = z.output<typeof trackingExportBodySchema>;

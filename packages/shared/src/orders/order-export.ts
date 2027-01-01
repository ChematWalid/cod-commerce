import { z } from 'zod';
import { type ExportJobStatus, IMPORT_FORMATS, type ImportFormat } from '../catalog-import/constants';
import { idSchema } from '../ids/id-schema';
import { orderListQuerySchema } from './order-list';

/** Up to this many rows an order export is written during the request; above, it is a job on `imports-exports`. */
export const ORDER_EXPORT_SYNC_MAX_ROWS = 500;
/** Most rows one order export writes; above, the request is refused. */
export const ORDER_EXPORT_MAX_ROWS = 20_000;
/** How long the presigned download link of an order export lives. */
export const ORDER_EXPORT_DOWNLOAD_TTL_SECONDS = 3600;

/**
 * Every column an order export may write, in the `Everything` order. `headerId` is the i18n id the writer translates
 * into the header, so a column is renamed in the `.po` files only. `phoneNational` is the buyer phone as typed at home
 * (trunk prefix, no country code), the form couriers dial. `collect` is what the courier collects or collected; a file
 * whose orders all collect their total leaves it out, as it does `refusedUnits` when no buyer refused any.
 */
export const ORDER_EXPORT_COLUMNS = [
  { key: 'orderNumber', headerId: 'order-ops.export.order-number' },
  { key: 'createdAt', headerId: 'order-ops.export.created-at' },
  { key: 'status', headerId: 'order-ops.export.status' },
  { key: 'customerName', headerId: 'order-ops.export.customer-name' },
  { key: 'phoneNational', headerId: 'order-ops.export.phone' },
  { key: 'wilaya', headerId: 'order-ops.export.wilaya' },
  { key: 'commune', headerId: 'order-ops.export.commune' },
  { key: 'address', headerId: 'order-ops.export.address' },
  { key: 'deliveryType', headerId: 'order-ops.export.delivery-type' },
  { key: 'itemCount', headerId: 'order-ops.export.item-count' },
  { key: 'subtotal', headerId: 'order-ops.export.subtotal' },
  { key: 'discount', headerId: 'order-ops.export.discount' },
  { key: 'shipping', headerId: 'order-ops.export.shipping' },
  { key: 'total', headerId: 'order-ops.export.total' },
  { key: 'collect', headerId: 'order-ops.export.collect' },
  { key: 'refusedUnits', headerId: 'order-ops.export.refused-units' },
  { key: 'offers', headerId: 'order-ops.export.offers' },
] as const;

/** The key of one of the {@link ORDER_EXPORT_COLUMNS}. */
export type OrderExportColumnKey = (typeof ORDER_EXPORT_COLUMNS)[number]['key'];

/** The ids of the export templates. */
export const ORDER_EXPORT_TEMPLATE_IDS = ['everything', 'delivery-sheet', 'accounting'] as const;
/** One of the {@link ORDER_EXPORT_TEMPLATE_IDS}. */
export type OrderExportTemplateId = (typeof ORDER_EXPORT_TEMPLATE_IDS)[number];

/** A named choice of export columns, in file order. */
export interface OrderExportTemplate {
  readonly id: OrderExportTemplateId;
  readonly columns: readonly OrderExportColumnKey[];
}

/**
 * The export templates. The delivery sheet is what a courier needs (number, buyer, phone, place, COD amount); the
 * accounting sheet has money and counts only, no buyer name, phone or address.
 */
export const ORDER_EXPORT_TEMPLATES: readonly OrderExportTemplate[] = [
  { id: 'everything', columns: ORDER_EXPORT_COLUMNS.map((column) => column.key) },
  {
    id: 'delivery-sheet',
    columns: [
      'orderNumber',
      'customerName',
      'phoneNational',
      'wilaya',
      'commune',
      'address',
      'deliveryType',
      'total',
      'collect',
    ],
  },
  {
    id: 'accounting',
    columns: [
      'orderNumber',
      'createdAt',
      'status',
      'itemCount',
      'subtotal',
      'discount',
      'shipping',
      'total',
      'collect',
      'refusedUnits',
      'offers',
    ],
  },
];

/** One export row: every {@link OrderExportColumnKey} as text or a whole number (money in DZD units, ADR 0006). */
export type OrderExportRow = Readonly<Record<OrderExportColumnKey, string | number>>;

/** `all`: every order the list query finds; `page`: the one page the query's cursor and limit name. */
export const ORDER_EXPORT_SCOPES = ['all', 'page'] as const;

/**
 * `POST /orders/export` (D4209): one store, the list's query (the page's URL state, D4214) narrowed to it, a template
 * and a file format. `page` names the orders the page shows in `query.ids`.
 */
export const orderExportBodySchema = z
  .strictObject({
    storeId: idSchema,
    scope: z.enum(ORDER_EXPORT_SCOPES),
    template: z.enum(ORDER_EXPORT_TEMPLATE_IDS),
    format: z.enum(IMPORT_FORMATS),
    query: orderListQuerySchema.optional(),
  })
  .refine((body) => body.scope === 'all' || (body.query?.ids?.length ?? 0) > 0, {
    message: 'a page export names the ids it shows',
    path: ['query', 'ids'],
  });

/** A valid {@link orderExportBodySchema} body. */
export type OrderExportBody = z.output<typeof orderExportBodySchema>;

/** An order export as the API answers it; `downloadUrl` is a fresh presigned link once the file is written. */
export interface OrderExportView {
  readonly id: string;
  readonly status: ExportJobStatus;
  readonly format: ImportFormat;
  readonly rowCount: number;
  readonly downloadUrl: string | null;
  readonly errorCode: string | null;
}

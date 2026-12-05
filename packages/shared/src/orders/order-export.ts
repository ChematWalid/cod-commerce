/** Up to this many rows an order export is written during the request; above, it is a job on `imports-exports`. */
export const ORDER_EXPORT_SYNC_MAX_ROWS = 500;
/** Most rows one order export writes; above, the request is refused. */
export const ORDER_EXPORT_MAX_ROWS = 20_000;
/** How long the presigned download link of an order export lives. */
export const ORDER_EXPORT_DOWNLOAD_TTL_SECONDS = 3600;

/**
 * Every column an order export may write, in the `Everything` order. `headerId` is the i18n id the writer translates
 * into the header, so a column is renamed in the `.po` files only. `phoneNational` is the buyer phone as typed at home
 * (trunk prefix, no country code), the form couriers dial.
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
    columns: ['orderNumber', 'customerName', 'phoneNational', 'wilaya', 'commune', 'address', 'deliveryType', 'total'],
  },
  {
    id: 'accounting',
    columns: ['orderNumber', 'createdAt', 'status', 'itemCount', 'subtotal', 'discount', 'shipping', 'total', 'offers'],
  },
];

/** One export row: every {@link OrderExportColumnKey} as text or a whole number (money in DZD units, ADR 0006). */
export type OrderExportRow = Readonly<Record<OrderExportColumnKey, string | number>>;

import {
  apiStatusOf,
  BUSINESS_TIME_ZONE,
  BUYER_PHONE_FORMAT,
  type CodOrderState,
  dateTimeOf,
  dayOf,
  ORDER_EXPORT_COLUMNS,
  ORDER_EXPORT_TEMPLATES,
  type OrderExportColumnKey,
  type OrderExportRow,
  ORDER_EXPORT_TEMPLATE_IDS,
  type OrderExportTemplateId,
  orderListQuerySchema,
} from '@cod/shared';
import { z } from 'zod';

/** The scripts place names are written in: Arabic, or the Latin (French) spelling. */
export const PLACE_NAME_SCRIPTS = ['ar', 'fr'] as const;
/** One of the {@link PLACE_NAME_SCRIPTS}. */
export type PlaceNameScript = (typeof PLACE_NAME_SCRIPTS)[number];

/**
 * What a queued export's worker writes again, as its row stores it (D4207): the template, the store's list query (its
 * search text may name a buyer, so the row is read by its business only), the header already translated, the script.
 */
export const orderExportJobRequestSchema = z.object({
  template: z.enum(ORDER_EXPORT_TEMPLATE_IDS),
  query: orderListQuerySchema,
  header: z.array(z.string()),
  script: z.enum(PLACE_NAME_SCRIPTS),
});

/** A valid {@link orderExportJobRequestSchema} request. */
export type OrderExportJobRequest = z.output<typeof orderExportJobRequestSchema>;

/** The base of a download's name, followed by `-<storeId>-<date>.<extension>`: ascii only, no store text (D2208). */
const DOWNLOAD_BASE = 'orders';

/** A download's name without its extension: `orders-<storeId>-<YYYY-MM-DD>`. */
export const downloadNameOf = (storeId: string, at: Date): string =>
  `${DOWNLOAD_BASE}-${storeId}-${dayOf(at, BUSINESS_TIME_ZONE)}`;

/** One order as an export reads it: a list row, its place names, its lines subtotal and the offers it applied. */
export interface OrderExportSource {
  readonly orderNumber: string | null;
  readonly createdAt: Date;
  readonly status: CodOrderState;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaName: string;
  readonly communeName: string;
  readonly address: string | null;
  readonly deliveryType: string;
  readonly itemCount: number;
  /** The lines before order discounts and delivery, whole DZD. */
  readonly subtotal: number;
  readonly discountTotal: number;
  /** What the courier collects: lines − discounts + delivery, whole DZD. */
  readonly total: number;
  /** Each applied offer's promo code, or its id when it had none. */
  readonly offers: readonly string[];
}

/** One spreadsheet cell, as the format writers take it; the writers guard text against formulas themselves. */
export type OrderExportCell = string | number;

const OFFER_SEPARATOR = ', ';

/** The buyer phone as dialled at home (`+213555123456` → `0555123456`); a foreign number stays E.164. */
export function nationalPhoneOf(phoneE164: string): string {
  const countryPrefix = `+${BUYER_PHONE_FORMAT.countryCode}`;
  if (!phoneE164.startsWith(countryPrefix)) return phoneE164;
  return BUYER_PHONE_FORMAT.trunkPrefix + phoneE164.slice(countryPrefix.length);
}

/** Every column of one order (`Everything`); money stays whole DZD, delivery is what the total holds beyond the lines. */
export function orderExportRowOf(source: OrderExportSource): OrderExportRow {
  return {
    orderNumber: source.orderNumber ?? '',
    createdAt: dateTimeOf(source.createdAt, BUSINESS_TIME_ZONE),
    status: apiStatusOf(source.status),
    customerName: source.customerName,
    phoneNational: nationalPhoneOf(source.phoneE164),
    wilaya: source.wilayaName,
    commune: source.communeName,
    address: source.address ?? '',
    deliveryType: source.deliveryType,
    itemCount: source.itemCount,
    subtotal: source.subtotal,
    discount: source.discountTotal,
    shipping: source.total - source.subtotal + source.discountTotal,
    total: source.total,
    offers: source.offers.join(OFFER_SEPARATOR),
  };
}

/** The columns of a template, in file order; the shared schema only lets known template ids through. */
export function templateColumnsOf(template: OrderExportTemplateId): readonly OrderExportColumnKey[] {
  return ORDER_EXPORT_TEMPLATES.find((known) => known.id === template)?.columns ?? [];
}

/** The i18n ids of the columns' headers, in the same order. */
export function headerIdsOf(columns: readonly OrderExportColumnKey[]): readonly string[] {
  return columns.map((key) => ORDER_EXPORT_COLUMNS.find((column) => column.key === key)?.headerId ?? key);
}

/** The row's cells for `columns`, in their order. */
export const cellsOf = (row: OrderExportRow, columns: readonly OrderExportColumnKey[]): OrderExportCell[] =>
  columns.map((column) => row[column]);

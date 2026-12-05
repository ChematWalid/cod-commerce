import {
  apiStatusOf,
  BUYER_PHONE_FORMAT,
  type CodOrderState,
  ORDER_EXPORT_COLUMNS,
  ORDER_EXPORT_TEMPLATES,
  type OrderExportColumnKey,
  type OrderExportRow,
  type OrderExportTemplateId,
} from '@cod/shared';

/** The script place names are written in: Arabic, or the Latin (French) spelling. */
export type PlaceNameScript = 'ar' | 'fr';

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
    createdAt: source.createdAt.toISOString(),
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

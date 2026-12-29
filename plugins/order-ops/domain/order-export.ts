import {
  apiStatusOf,
  BUSINESS_TIME_ZONE,
  DELIVERY_EXPORT_COLUMNS,
  DELIVERY_EXPORT_TEMPLATE_IDS,
  DELIVERY_EXPORT_TEMPLATES,
  type DeliveryExportColumnKey,
  type DeliveryExportTemplateId,
  type PayoutFilter,
  type PermissionKey,
  type TrackingListQuery,
  trackingListQuerySchema,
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

const TEMPLATES: readonly { readonly id: ExportTemplateId; readonly columns: readonly ExportColumnKey[] }[] = [
  ...ORDER_EXPORT_TEMPLATES,
  ...DELIVERY_EXPORT_TEMPLATES,
];
const COLUMNS: readonly { readonly key: ExportColumnKey; readonly headerId: string }[] = [
  ...ORDER_EXPORT_COLUMNS,
  ...DELIVERY_EXPORT_COLUMNS,
];

const PAYOUT_COLUMN = 'payoutState' satisfies ExportColumnKey;

/**
 * What a queued export's worker writes again, as its row stores it (D4207): the template, the store's list query (its
 * search text may name a buyer, so the row is read by its business only), the header already translated, the script.
 */
export const orderExportJobRequestSchema = z
  .object({
    template: z.enum([...ORDER_EXPORT_TEMPLATE_IDS, ...DELIVERY_EXPORT_TEMPLATE_IDS]),
    query: orderListQuerySchema,
    /** The tracking page's filters; a deliveries export only. */
    tracking: trackingListQuerySchema.optional(),
    header: z.array(z.string()),
    script: z.enum(PLACE_NAME_SCRIPTS),
    columns: z.array(z.enum(COLUMNS.map(({ key }) => key))).optional(),
  })
  .transform(({ columns, ...request }) => ({ ...request, columns: columns ?? templateColumnsOf(request.template) }));

/** A valid {@link orderExportJobRequestSchema} request. */
export type OrderExportJobRequest = z.output<typeof orderExportJobRequestSchema>;

/** A template of either export: orders, or deliveries (P5.S2). */
export type ExportTemplateId = OrderExportTemplateId | DeliveryExportTemplateId;
export type ExportColumnKey = OrderExportColumnKey | DeliveryExportColumnKey;

export const isDeliveryTemplate = (template: unknown): template is DeliveryExportTemplateId =>
  (DELIVERY_EXPORT_TEMPLATE_IDS as readonly unknown[]).includes(template);

/** What a member must hold on the whole store to run the export (D4203, D5205). */
export const exportPermissionsOf = ({
  template,
  query,
}: Pick<OrderExportJobRequest, 'template' | 'query'>): readonly PermissionKey[] => [
  'orders.view',
  'orders.view-all',
  ...(isDeliveryTemplate(template) ? (['tracking.view', 'tracking.view-all'] as const) : []),
  ...(query.stock === undefined ? [] : (['orders.stock-warnings.view'] as const)),
];

/** A download's name without its extension: `orders-` or `deliveries-<storeId>-<YYYY-MM-DD>`, ascii only (D2208). */
export const downloadNameOf = (storeId: string, at: Date, deliveries = false): string =>
  `${deliveries ? 'deliveries' : 'orders'}-${storeId}-${dayOf(at, BUSINESS_TIME_ZONE)}`;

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
  /** Lines − discounts + delivery, whole DZD. */
  readonly total: number;
  /** What the courier collects, or really collected once the parcel ended with cash. */
  readonly collect: number;
  /** Each applied offer's promo code, or its id when it had none. */
  readonly offers: readonly string[];
  /** The parcel's copies on the order; read for a deliveries export only. */
  readonly tracking?: DeliveryFacts;
}

export interface DeliveryFacts {
  readonly carrierAccountId: string | null;
  readonly trackingNumber?: string | null;
  readonly trackingStatus: string | null;
  readonly rawTrackingStatus?: string | null;
  readonly trackingStatusSince?: Date | null;
  readonly dispatchedAt?: Date | null;
  readonly deliveredAt?: Date | null;
  readonly lateSince?: Date | null;
  readonly payoutState?: PayoutFilter | null;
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
    collect: source.collect,
    offers: source.offers.join(OFFER_SEPARATOR),
  };
}

/** The columns of a template, in file order; the shared schemas only let known template ids through. */
export function templateColumnsOf(template: ExportTemplateId): readonly ExportColumnKey[] {
  return TEMPLATES.find((known) => known.id === template)?.columns ?? [];
}

/** The columns an export of `template` writes for its requester (D6342). */
export const exportColumnsOf = (template: ExportTemplateId, seesPayout: boolean): readonly ExportColumnKey[] =>
  templateColumnsOf(template).filter((column) => seesPayout || column !== PAYOUT_COLUMN);

/** Whether an export's file says which orders their carrier paid: by its column, or by the filter that found them. */
export const tellsPayout = ({
  columns,
  tracking,
}: Pick<OrderExportJobRequest, 'columns'> & { readonly tracking?: Pick<TrackingListQuery, 'payout'> }): boolean =>
  columns.includes(PAYOUT_COLUMN) || tracking?.payout !== undefined;

/** The i18n ids of the columns' headers, in the same order. */
export function headerIdsOf(columns: readonly ExportColumnKey[]): readonly string[] {
  return columns.map((key) => COLUMNS.find((column) => column.key === key)?.headerId ?? key);
}

/** The row's cells for `columns`, in their order. */
export const cellsOf = (
  row: Readonly<Partial<Record<ExportColumnKey, OrderExportCell>>>,
  columns: readonly ExportColumnKey[],
): OrderExportCell[] => columns.map((column) => row[column] ?? '');

/** The header and the rows of an export file, a cell per column. */
export interface ExportTable {
  readonly header: readonly string[];
  readonly rows: readonly (readonly OrderExportCell[])[];
}

/** `table` without its `collect` column when every order collects its total. */
export function withoutIdleCollect(columns: readonly ExportColumnKey[], table: ExportTable): ExportTable {
  const collect = columns.indexOf('collect');
  const total = columns.indexOf('total');
  if (collect < 0 || table.rows.some((row) => row[collect] !== row[total])) return table;
  const others = <T>(cells: readonly T[]): T[] => cells.filter((_cell, index) => index !== collect);
  return {
    // A job queued before the column existed kept its header without it.
    header: table.header.length === columns.length ? others(table.header) : table.header,
    rows: table.rows.map(others),
  };
}

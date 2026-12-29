import { z } from 'zod';
import { ORDER_LIST_TEXT_MAX_LENGTH } from '../orders/order-list';
import type { ReturnKind, ReturnLine } from '../events/return-processed';
import type { PackOfUnits } from './api';

/** The tabs of the returns page; planned and void returns are in none. */
export const RETURN_VIEWS = ['to-process', 'processed', 'all'] as const;
export type ReturnView = (typeof RETURN_VIEWS)[number];

/** By the day a return was opened. */
export const RETURN_SORTS = ['newest', 'oldest'] as const;
export type ReturnSort = (typeof RETURN_SORTS)[number];

/** The most open returns one scanned code answers. */
export const RETURN_SCAN_MAX = 5;

/**
 * The returns page's own filters; the order filters (`q`, stores, wilayas, product, paging) are read by
 * `orderListQuerySchema` from the same query. No `view` lists both, as `all` does.
 */
export const returnsListQuerySchema = z
  .object({
    view: z.enum(RETURN_VIEWS).optional(),
    openedFrom: z.iso.date().optional(),
    openedTo: z.iso.date().optional(),
    sort: z.enum(RETURN_SORTS).optional(),
  })
  // Refused as the orders list refuses a reversed range.
  .refine(({ openedFrom, openedTo }) => !openedFrom || !openedTo || openedFrom <= openedTo, {
    message: 'the range is reversed',
    path: ['openedTo'],
  });

/** What a scanner typed: a tracking number or an order number. */
export const returnScanQuerySchema = z.object({ code: z.string().trim().min(1).max(ORDER_LIST_TEXT_MAX_LENGTH) });

/** Units a return expects back that were sold in a pack. */
export interface PackedUnitsBack extends PackOfUnits {
  readonly quantity: number;
}

/** The units of one variant a return expects back. */
export interface ReturnRowItem {
  readonly productId: string | null;
  readonly variantId: string;
  /** A variant deleted since keeps its name; null when the catalogue has none. */
  readonly label: string | null;
  readonly quantity: number;
  /** The packs that units of it came in, and how many in each; the rest were sold alone. */
  readonly packs: readonly PackedUnitsBack[];
}

/** The awaited units of one variant once staff said that a paid one arrived, by kind. */
export interface PaidFirstCounts {
  readonly paidArrived: number;
  readonly paidAwaited: number;
  readonly refusedArrived: number;
  readonly refusedAwaited: number;
}

/** Where the units of one variant went; `short` only while a paid one is awaited and another counted as refused (D6622). */
export interface ReturnResultLine extends ReturnLine {
  readonly short?: { readonly countedAsRefused: number; readonly paidAwaited: number };
  /** Only while staff's word that the paid ones arrived first changes the count. */
  readonly paidFirst?: PaidFirstCounts;
}

/** One return as the list, the drawer and a scan show it. */
export interface ReturnRow {
  readonly id: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly kind: ReturnKind;
  /** Of the parcel that brings the goods back: the exchange's for an exchange, else the order's own. */
  readonly carrier: { readonly name: string; readonly system: string } | null;
  readonly trackingNumber: string | null;
  readonly openedAt: string;
  /** Null while it waits to be processed. */
  readonly processedAt: string | null;
  readonly items: readonly ReturnRowItem[];
  /** Where the units went; null until processed. */
  readonly result: readonly ReturnResultLine[] | null;
  /** Whether cancelling it would be accepted now, from a member who holds `orders.returns.create`. */
  readonly cancellable: boolean;
}

/** A keyset page of returns. */
export interface ReturnsPage {
  readonly items: readonly ReturnRow[];
  readonly pageInfo: {
    readonly startCursor: string | null;
    readonly endCursor: string | null;
    readonly hasNextPage: boolean;
    readonly hasPreviousPage: boolean;
  };
}

/** A tab's count, read no further than the orders list's cap. */
export interface ReturnViewCount {
  readonly view: ReturnView;
  readonly count: number;
  readonly capped: boolean;
}

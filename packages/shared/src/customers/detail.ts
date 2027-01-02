import { z } from 'zod';
import type { SpamBlockReason } from '../spam/contracts';
import type { OrderStatus } from '../statuses/order-statuses';
import { CUSTOMERS_PAGE_DEFAULT, CUSTOMERS_PAGE_MAX, isWithinOffset } from './contracts';
import type { CustomerKpis } from './kpis';

/** `GET /customers/:id`: which page of the "All orders" table (offset paging, like the list). */
export const customerDetailQuerySchema = z
  .strictObject({
    ordersPage: z.coerce.number().int().min(1).default(1),
    ordersLimit: z.coerce.number().int().min(1).max(CUSTOMERS_PAGE_MAX).default(CUSTOMERS_PAGE_DEFAULT),
  })
  .refine((query) => isWithinOffset(query.ordersPage, query.ordersLimit), {
    message: 'a page past the deepest',
    path: ['ordersPage'],
  });

/** A parsed detail query. */
export type CustomerDetailQuery = z.output<typeof customerDetailQuerySchema>;

/** One order of the customer's tables; only orders in the viewer's order reach (D4703). */
export interface CustomerOrderView {
  readonly id: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  /** The API's lowercase status. */
  readonly status: OrderStatus;
  readonly createdAt: string;
  readonly itemCount: number;
  /** Whole DZD. */
  readonly total: number;
  /** The cash really collected; absent while the parcel is out and when it is the total. */
  readonly collected?: number;
  /** The buyer kept only a part of the parcel; absent on any other order. */
  readonly isPartlyAccepted?: true;
}

/** A page of a customer's orders and how many match. */
export interface CustomerOrderPage {
  readonly items: readonly CustomerOrderView[];
  readonly total: number;
}

/** An address the customer used: wilaya, commune, home or desk, and on how many of the viewer's orders. */
export interface CustomerAddressView {
  readonly wilayaCode: string;
  readonly communeOns: number;
  /** `home` or `stopdesk`. */
  readonly deliveryType: string;
  readonly count: number;
}

/** The cash of orders made for parcels found at a carrier: part of `kpis.spent`, business-wide like it. */
export interface CustomerFoundParcels {
  readonly amount: number;
  readonly count: number;
  /** Those within the viewer's order reach only. */
  readonly orders: readonly { readonly id: string; readonly orderNumber: string | null }[];
}

/**
 * `GET /customers/:id` (D4703): the header, KPIs (business-wide counters), the note, the standing, and the order
 * tables and addresses within the viewer's order reach. `phone` is masked unless `phoneVisible`; a masked viewer gets
 * no number to call or message.
 */
export interface CustomerDetailView {
  readonly id: string;
  readonly name: string | null;
  readonly phone: string;
  readonly phoneVisible: boolean;
  readonly wilayaCode: string | null;
  readonly communeOns: number | null;
  readonly firstOrderAt: string | null;
  readonly lastOrderAt: string | null;
  readonly kpis: CustomerKpis;
  /** Null when no found parcel brought in cash. */
  readonly foundParcels: CustomerFoundParcels | null;
  readonly internalNote: string;
  /** The ban standing; absent for a caller who may not learn it (D4718). */
  readonly isBanned?: boolean;
  readonly banReason?: SpamBlockReason | null;
  readonly bannedAt?: string | null;
  /** Whether the caller may block or unblock this customer, as the block endpoint decides (D4704). */
  readonly mayBlock: boolean;
  /** Whether the caller may write the internal note, as `PATCH /customers/:id` decides. */
  readonly mayEditNote: boolean;
  readonly inProgress: CustomerOrderPage;
  readonly orders: CustomerOrderPage & { readonly page: number; readonly limit: number };
  readonly addresses: readonly CustomerAddressView[];
  /**
   * The block dialog's counts (D4705): the buyer's orders not shipped yet, business-wide ("the N orders already
   * placed stay as they are"), and how many of them the caller may cancel (its `orders.cancel` reach); null unless
   * `mayBlock`. The cancel policy rides along, as the block's cancels need it (issue 619).
   */
  readonly block: ({ readonly ordersPlaced: number; readonly cancellable: number } & BlockCancelPolicy) | null;
}

/** What a block's cancels must carry: the business's live cancel reasons, and whether one is required. */
export interface BlockCancelPolicy {
  /** True when the business requires a reason and has one to choose. */
  readonly reasonRequired: boolean;
  readonly cancelReasons: readonly { readonly id: string; readonly name: string; readonly askForNote: boolean }[];
}

/** `POST /customers/:id/unblock`: whether a ban was lifted. */
export interface CustomerUnblockView {
  readonly unbanned: boolean;
}

/** `PATCH /customers/:id`: the note as stored. */
export interface CustomerNoteView {
  readonly id: string;
  readonly internalNote: string;
}

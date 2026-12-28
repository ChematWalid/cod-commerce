import type { OrderStatus, SettlementState } from '@cod/shared';

/** A custom status as `customStatuses` returns it; `kind` and `color` are the shared names, as strings. */
export interface CustomStatusDto {
  readonly id: string;
  readonly kind: string;
  readonly name: string;
  readonly description: string;
  readonly color: string;
  readonly isActive: boolean;
}

/** A cancel reason as `cancelReasons` returns it, with its order count over the caller's stores. */
export interface CancelReasonDto {
  readonly id: string;
  readonly name: string;
  readonly color: string;
  readonly askForNote: boolean;
  readonly archived: boolean;
  readonly sortOrder: number;
  readonly orderCount: number | null;
}

export interface OrderSettingsDto {
  readonly requireCancelReason: boolean;
  readonly useLabelStatuses: boolean;
  readonly carrierSilenceDays: number | null;
}

/** A buyer phone's ban as the list row carries it (issue 525); the row has none when the caller may not learn it. */
export interface OrderStandingDto {
  readonly isBanned: boolean;
  readonly banReason: string | null;
}

/** The columns of a `GET /orders` row the list shows; `status` is the `cod_order` state as served. */
export interface OrderListRowDto {
  readonly id: string;
  readonly orderId: string;
  readonly orderNumber: string | null;
  readonly storeId: string;
  readonly status: string;
  readonly customStatusId: string | null;
  readonly isDuplicate: boolean;
  readonly isLost: boolean;
  readonly buyerOrdersBefore: number;
  readonly assigneeId: string | null;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly deliveryType: string;
  readonly phoneE164: string;
  readonly customerName: string;
  readonly itemCount: number;
  readonly total: number;
  /** The cash the courier collects: the total, less the credit on an exchange. */
  readonly collect: number;
  /** Where an exchange's money stands; null on an order that is no exchange. */
  readonly exchangeState: SettlementState | null;
  readonly createdAt: string;
  readonly scheduledAt: string | null;
  readonly standing: OrderStandingDto | null;
}

/** Where a keyset page sits: its end cursors and whether rows lie either side. */
export interface OrderPageInfoDto {
  readonly startCursor: string | null;
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

/** `GET /orders`: a page of rows. */
export interface OrderListPageDto {
  readonly items: readonly OrderListRowDto[];
  readonly pageInfo: OrderPageInfoDto;
}

/** One entry of `GET /orders/counts`; `capped` when the real count is higher. */
export interface OrderTabCountDto {
  readonly tab: string;
  readonly count: number;
  readonly capped: boolean;
}

/** An offer as the filter lists it. */
export interface OfferOptionDto {
  readonly id: string;
  readonly title: string;
}

/** A product match under the product search. */
export interface ProductOptionDto {
  readonly id: string;
  readonly title: string;
}

/** A pre-confirm check's warning: what to look at, and the lines it concerns. */
export interface PreConfirmWarningDto {
  readonly checkId: string;
  readonly message: string;
  readonly lines: readonly string[];
}

export interface PreConfirmDto {
  readonly warnings: readonly PreConfirmWarningDto[];
  readonly blocked?: { readonly checkId: string; readonly reason: string };
}

/** What an order action answers: the order as it now stands (status in the API vocabulary). */
export interface OrderActionResultDto {
  readonly id: string;
  readonly status: OrderStatus;
  readonly customStatus: { readonly id: string; readonly name: string; readonly color: string } | null;
  readonly scheduledAt: string | null;
  readonly warnings: readonly PreConfirmWarningDto[];
}

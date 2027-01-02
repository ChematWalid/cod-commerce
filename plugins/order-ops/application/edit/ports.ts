import type {
  AgreedDeliveries,
  AgreedGoods,
  CodOrderState,
  LineProblem,
  Quote,
  QuoteRequestInput,
  ShippingPriceSource,
  TenantScope,
} from '@cod/shared';
import type { NewEditItem, RecordedPack, SoldLine, StoredEditItem } from '../../domain/edit/cart';
import type { EditBuyer } from '../../domain/edit/buyer';
import type { OrderKey } from '../../domain/ports/order-detail.port';

/** One offer an order holds, with the code that activated it (D2445): the source of its usage on every re-price. */
export interface HeldOffer {
  readonly offerId: string;
  readonly code?: string;
}

/** An order as an edit reads it from the `cod_order` read model (D4310), under its row lock. */
export interface EditableOrder {
  /** The public id (ADR 0003). */
  readonly id: string;
  /** The Vendure order id. */
  readonly orderId: string;
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly total: number;
  /** The engine's and the manual order discounts, whole DZD. */
  readonly discountTotal: number;
  /** The channel the order is priced on (its placement's). */
  readonly channel: QuoteRequestInput['channel'];
  readonly buyer: EditBuyer;
  readonly shippingPriceSource: ShippingPriceSource;
  readonly appliedOffers: readonly HeldOffer[];
  readonly buyerOrdersBefore: number;
  /** Its goods reached the buyer or came back: its lines and price never change again (P5.S3). */
  readonly hasFixedLines: boolean;
  readonly hasParcelInDoubt: boolean;
  readonly hasUnsettledParcel: boolean;
  /** It gives goods of another order back, so it is never merged (P5.S3). */
  readonly isExchange: boolean;
  readonly isForFoundParcel: boolean;
  readonly items: readonly StoredEditItem[];
  readonly recordedContents: readonly RecordedPack[];
}

export type MergedGoods = Pick<EditableOrder, 'items' | 'recordedContents'>;

export type AcceptedPack = Pick<RecordedPack, 'variantId' | 'contents'>;

/** The `cod_order` columns an edit rewrites; `itemCount` and `searchText` follow from them and the lines. */
export interface EditedOrderFields {
  readonly total: number;
  readonly discountTotal: number;
  readonly hasDiscount: boolean;
  readonly offerIds: readonly string[];
  readonly appliedOffers: readonly HeldOffer[];
  readonly buyerOrdersBefore: number;
  readonly buyer: EditBuyer;
  readonly shippingPriceSource: ShippingPriceSource;
}

/** The read model's edit path, owned by order intake (D4310), in the caller's transaction. */
export interface OrderEditProjection {
  /** The business's order `id`, locked; null for none. */
  find(scope: TenantScope, id: string): Promise<EditableOrder | null>;
  /**
   * Rewrites the row's totals, offers and buyer, and replaces its lines; null keeps them.
   *
   * @throws {OrderEditRefusedError} `ORDER_NOT_EDITABLE` when its lines were fixed since the order was read.
   */
  save(scope: TenantScope, id: string, fields: EditedOrderFields, items: readonly NewEditItem[] | null): Promise<void>;
  /** Moves the order to the guest customer of `phoneE164` (one per business and phone, ADR 0009 §7). */
  relinkGuest(scope: TenantScope, storeId: string, id: string, phoneE164: string): Promise<void>;
}

export interface LinkedOrder {
  readonly id: string;
  readonly orderId: string;
  readonly storeId: string;
}

export interface LinkedOrders {
  lockAround(
    scope: TenantScope,
    order: LinkedOrder & { readonly foundParcelOfOrderId: string | null },
  ): Promise<readonly LinkedOrder[]>;
  followPhone(scope: TenantScope, from: LinkedOrder, to: LinkedOrder, phoneE164: string): Promise<void>;
}

/** What an edit asks the engine: the order's cart as stored and as edited, priced with its own uses given back. */
export interface RepriceRequest {
  readonly current: QuoteRequestInput;
  readonly next: QuoteRequestInput;
  readonly storedTotal: number;
  readonly appliedOffers: readonly HeldOffer[];
  readonly buyerOrdersBefore: number;
  readonly acceptedContents: readonly AcceptedPack[];
  readonly held: AgreedGoods;
  readonly agreedDelivery: AgreedDeliveries;
}

/** The edited cart fully priced, with what the order stores; `before` is null when the stored cart has no price today. */
export interface PricedEdit {
  readonly available: true;
  readonly before: Quote | null;
  readonly after: Quote;
  readonly hasDeliveryPrice: boolean;
  /** JSON of the edited cart's order discounts. */
  readonly quoteDiscounts: string;
  readonly appliedOffers: readonly HeldOffer[];
  /** The edited cart's buyer count before the order; null without a phone. */
  readonly buyerOrdersBefore: number | null;
}

/** The engine's answer: priced, or what it refused of the edited cart (D2425). */
export type RepricedEdit =
  | PricedEdit
  | {
      readonly available: false;
      readonly lineProblems: readonly LineProblem[];
    };

/** The offers engine, on the order's store (ADR 0004). */
export interface OrderRepricer {
  reprice(scope: TenantScope, storeId: string, request: RepriceRequest): Promise<RepricedEdit>;
  /**
   * Gives the order's `held` uses back and takes the `taken` ones, in the caller's transaction.
   *
   * @throws {OrderEditRefusedError} `ORDER_CHANGED` when an offer or code reached its limit meanwhile.
   */
  moveUses(scope: TenantScope, storeId: string, held: readonly HeldOffer[], taken: readonly HeldOffer[]): Promise<void>;
  /** Locks every use count the store's re-priced orders holding `held` may move, before any stock lock (D4905). */
  lockUses(scope: TenantScope, storeId: string, held: readonly HeldOffer[]): Promise<void>;
}

/** The Vendure order as the edit found it under the shared order-row lock. */
export interface LockedOrder {
  /** The shipping the order charges now (`quotedShipping`), whole DZD. */
  readonly quotedShipping: number;
  /** A fulfilment not cancelled: Vendure has recorded the sale of its units. */
  readonly hasLiveFulfilment: boolean;
  /** Exactly one live COD payment, still `Authorized`: its amount can follow the edit. */
  readonly paymentEditable: boolean;
  /** The order's stored `quoteDiscounts` JSON (the engine's and the manual item); null for none. */
  readonly quoteDiscounts: string | null;
  readonly variantIds: readonly string[];
}

export interface OrderPacksEdit {
  readonly lines: readonly NewEditItem[];
  readonly recorded: readonly RecordedPack[];
}

/** The Vendure side of an edit (D4302 path b): lines, order fields, stock and the COD payment. */
export interface OrderLinesEdit {
  readonly lines: readonly SoldLine[];
  readonly packs: OrderPacksEdit | null;
  readonly quotedShipping: number;
  readonly quoteDiscounts: string;
  /** The total Vendure must arrive at; anything else rolls the edit back. */
  readonly expectedTotal: number;
}

/** Edits the Vendure order in place, on its store channel, in the caller's transaction. */
export interface OrderEditor {
  /** Reads the order; `forUpdate` first takes the order-row lock every order-ops move takes (a preview does not). */
  lock(scope: TenantScope, storeId: string, orderId: string, forUpdate: boolean): Promise<LockedOrder>;
  lockStock(scope: TenantScope, storeId: string, variantIds: Iterable<string>): Promise<void>;
  /** @throws {OrderEditRefusedError} `EDIT_VARIANT_UNAVAILABLE` when a line of a deleted variant would gain units. */
  assertCanGain(scope: TenantScope, storeId: string, variantIds: Iterable<string>): Promise<void>;
  /** @throws {OrderEditRefusedError} `ORDER_OUT_OF_STOCK` before any write when a variant lacks the added units. */
  apply(scope: TenantScope, storeId: string, orderId: string, edit: OrderLinesEdit): Promise<void>;
}

export interface EditItemIds {
  next(): string;
}

/** The sum of an order's manual discount rows (D4303), whole DZD; its store lets the read seek the index. */
export interface ManualDiscountTotals {
  totalOf(scope: TenantScope, order: OrderKey): Promise<number>;
}

/** What `order.edited` announces (D4310): ids and totals only. */
export interface OrderEdited {
  readonly orderId: string;
  readonly codOrderId: string;
  readonly storeId: string;
  readonly totalBefore: number;
  readonly totalAfter: number;
}

/** The order a contact edit names (D4310): ids only; a consumer re-reads the phone from `cod_order`. */
export type OrderContactEdited = Pick<OrderEdited, 'orderId' | 'codOrderId' | 'storeId'>;

/** Writes the edit's outbox events in the caller's transaction. */
export interface OrderEditedPublisher {
  publish(scope: TenantScope, edited: OrderEdited): Promise<void>;
  /** `order.contact_edited`: the buyer's name, phone or address changed. */
  contactEdited(scope: TenantScope, edited: OrderContactEdited): Promise<void>;
}

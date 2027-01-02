import {
  type DashboardOrderClient,
  type LineProblem,
  type OrderEditInput,
  type Quote,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import type {
  EditableOrder,
  EditedOrderFields,
  EditItemIds,
  HeldOffer,
  LinkedOrder,
  LinkedOrders,
  LockedOrder,
  ManualDiscountTotals,
  OrderContactEdited,
  OrderEdited,
  OrderEditedPublisher,
  OrderEditor,
  OrderEditProjection,
  OrderLinesEdit,
  OrderRepricer,
  RepricedEdit,
  RepriceRequest,
} from '../../application/edit/ports';
import type { OrderEditCaller } from '../../application/edit/edit-request';
import type { EditItem, NewEditItem, RecordedPack, StoredEditItem } from '../../domain/edit/cart';
import type { OrderTimelineEntry, OrderTimelineWriter } from '../../domain/ports/order-event-store.port';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { OrderEditRefusedError } from '../../domain/edit/errors';
import { aQuote, aQuoteLine } from './quote-fakes';

export const anEditCaller = (over: Partial<OrderEditCaller> = {}): OrderEditCaller => ({
  scope: { businessId: toBusinessId('1') },
  storeIds: ['1'],
  itemStoreIds: ['1'],
  detailStoreIds: ['1'],
  discountStoreIds: [],
  ...over,
});

export const aLine = (
  variantId: string,
  quantity: number,
  unitPrice: number,
  over: Partial<EditItem> = {},
): EditItem => ({
  variantId,
  productId: `7${variantId}`,
  quantity,
  unitPrice,
  totalPrice: unitPrice * quantity,
  offerIds: [],
  kind: 'cart',
  originalUnitPrice: unitPrice,
  giftOfferId: null,
  addonOfferId: null,
  parentVariantId: null,
  contents: null,
  ...over,
});

export const anItem = (
  variantId: string,
  quantity: number,
  unitPrice: number,
  { packed = [], ...over }: Partial<StoredEditItem> = {},
): StoredEditItem => ({ ...aLine(variantId, quantity, unitPrice, over), packed });

export const aRecordedPack = (contents: RecordedPack['contents'], listPrice = 2_000): RecordedPack => ({
  variantId: '90',
  contents,
  products: new Map(contents.map(({ variantId }) => [variantId, { productId: '71', listPrice }])),
});

export const BUYER = {
  customerName: 'Amina B.',
  phoneE164: '+213555123456',
  wilayaCode: '16' as const,
  communeOns: '1601',
  address: null,
  deliveryType: 'home' as const,
  buyerNote: null,
};

/** Store 1's pending order `1001`: one unit of variant 7 at 2,500 plus 600 shipping. */
export const anEditableOrder = (over: Partial<EditableOrder> = {}): EditableOrder => ({
  id: '1001',
  orderId: '91001',
  storeId: '1',
  status: 'Pending',
  total: 3_100,
  discountTotal: 0,
  channel: 'storefront',
  buyer: BUYER,
  shippingPriceSource: 'quote',
  appliedOffers: [],
  buyerOrdersBefore: 0,
  hasFixedLines: false,
  hasParcelInDoubt: false,
  hasUnsettledParcel: false,
  isExchange: false,
  isForFoundParcel: false,
  recordedContents: [],
  items: [anItem('7', 1, 2_500)],
  ...over,
});

/** An edit of order `1001` to `quantity` units of variant 7, the buyer unchanged, expecting `expectedTotal`. */
export const anEditInput = (
  quantity: number,
  expectedTotal: number,
  over: Partial<OrderEditInput> = {},
): OrderEditInput & { client: DashboardOrderClient } => ({
  lines: [{ variantId: '7', quantity }],
  client: {
    name: BUYER.customerName,
    phone: BUYER.phoneE164,
    wilayaCode: BUYER.wilayaCode,
    communeOns: BUYER.communeOns,
    address: null,
    deliveryType: 'home',
    note: null,
  },
  expectedTotal,
  ...over,
});

/**
 * Every edit port in memory, recording each write in `writes` (in call order) so a test sees what was written and when.
 * The engine prices a cart at 2,500 per unit of variant 7 (10 % off from two units) with `shipping`.
 */
export class InMemoryEditPorts
  implements
    OrderEditProjection,
    LinkedOrders,
    OrderRepricer,
    OrderEditor,
    ManualDiscountTotals,
    OrderTimelineWriter,
    OrderEditedPublisher,
    EditItemIds
{
  private lastId = 0;
  order: EditableOrder | null = anEditableOrder();
  locked: LockedOrder = {
    quotedShipping: 600,
    hasLiveFulfilment: false,
    paymentEditable: true,
    quoteDiscounts: null,
    variantIds: ['7'],
  };
  manualDiscount = 0;
  shipping = 600;
  lineProblems: LineProblem[] = [];
  hasPriceToday = true;
  hasDeliveryPrice = true;
  deletedVariantIds: readonly string[] = [];
  readonly writes: string[] = [];
  readonly requests: RepriceRequest[] = [];
  readonly saved: { fields: EditedOrderFields; items: readonly NewEditItem[] | null }[] = [];
  readonly applied: OrderLinesEdit[] = [];
  readonly entries: OrderTimelineEntry[] = [];
  readonly published: OrderEdited[] = [];
  readonly contactEdits: OrderContactEdited[] = [];
  readonly relinked: string[] = [];
  linkedOrders: readonly LinkedOrder[] = [];
  readonly followed: string[] = [];
  readonly moved: { held: readonly HeldOffer[]; taken: readonly HeldOffer[] }[] = [];

  next(): string {
    return `item-${String((this.lastId += 1))}`;
  }

  find(_scope: TenantScope, id: string): Promise<EditableOrder | null> {
    return Promise.resolve(this.order?.id === id ? this.order : null);
  }

  save(
    _scope: TenantScope,
    _id: string,
    fields: EditedOrderFields,
    items: readonly NewEditItem[] | null,
  ): Promise<void> {
    this.writes.push('save');
    this.saved.push({ fields, items });
    return Promise.resolve();
  }

  relinkGuest(_scope: TenantScope, _storeId: string, _id: string, phoneE164: string): Promise<void> {
    this.writes.push('relink');
    this.relinked.push(phoneE164);
    return Promise.resolve();
  }

  lockAround(): Promise<readonly LinkedOrder[]> {
    return Promise.resolve(this.linkedOrders);
  }

  followPhone(_scope: TenantScope, from: LinkedOrder, to: LinkedOrder, phoneE164: string): Promise<void> {
    this.followed.push(`${to.id} takes ${phoneE164} of ${from.id}`);
    return Promise.resolve();
  }

  reprice(_scope: TenantScope, _storeId: string, request: RepriceRequest): Promise<RepricedEdit> {
    this.requests.push(request);
    const { lineProblems } = this;
    if (lineProblems.length > 0) return Promise.resolve({ available: false, lineProblems });
    return Promise.resolve({
      available: true,
      before: this.hasPriceToday ? this.priced(request.current) : null,
      after: this.priced(request.next),
      hasDeliveryPrice: this.hasDeliveryPrice,
      quoteDiscounts: '[]',
      appliedOffers: [{ offerId: '501', amount: 200 }],
      buyerOrdersBefore: request.buyerOrdersBefore,
    });
  }

  moveUses(
    _scope: TenantScope,
    _storeId: string,
    held: readonly HeldOffer[],
    taken: readonly HeldOffer[],
  ): Promise<void> {
    this.writes.push('uses');
    this.moved.push({ held, taken });
    return Promise.resolve();
  }

  lockUses(): Promise<void> {
    this.writes.push('lock-uses');
    return Promise.resolve();
  }

  lockStock(): Promise<void> {
    this.writes.push('lock-stock');
    return Promise.resolve();
  }

  assertCanGain(_scope: TenantScope, _storeId: string, variantIds: Iterable<string>): Promise<void> {
    const isRefused = [...variantIds].some((variantId) => this.deletedVariantIds.includes(variantId));
    return isRefused ? Promise.reject(new OrderEditRefusedError(C.EDIT_VARIANT_UNAVAILABLE)) : Promise.resolve();
  }

  lock(_scope: TenantScope, _storeId: string, _orderId: string, forUpdate: boolean): Promise<LockedOrder> {
    if (forUpdate) this.writes.push('lock');
    return Promise.resolve(this.locked);
  }

  apply(_scope: TenantScope, _storeId: string, _orderId: string, edit: OrderLinesEdit): Promise<void> {
    this.writes.push('vendure');
    this.applied.push(edit);
    return Promise.resolve();
  }

  totalOf(): Promise<number> {
    return Promise.resolve(this.manualDiscount);
  }

  append(_scope: TenantScope, entry: OrderTimelineEntry): Promise<void> {
    this.writes.push('timeline');
    this.entries.push(entry);
    return Promise.resolve();
  }

  publish(_scope: TenantScope, edited: OrderEdited): Promise<void> {
    this.writes.push('outbox');
    this.published.push(edited);
    return Promise.resolve();
  }

  contactEdited(_scope: TenantScope, edited: OrderContactEdited): Promise<void> {
    this.writes.push('contact');
    this.contactEdits.push(edited);
    return Promise.resolve();
  }

  /** Variant 7 at 2,500 a unit, 2,250 from two units; any other variant at 1,000. */
  private priced(request: RepriceRequest['next']): Quote {
    const lines = request.lines.map(({ variantId, quantity }) => {
      const unit = variantId !== '7' ? 1_000 : quantity >= 2 ? 2_250 : 2_500;
      return aQuoteLine(variantId, quantity, unit);
    });
    return aQuote(lines, this.shipping);
  }
}

import {
  type DashboardOrderClient,
  type OrderEditInput,
  type PackProblem,
  type Quote,
  type QuoteLine,
  type TenantScope,
  toBusinessId,
} from '@cod/shared';
import type {
  EditableOrder,
  EditedOrderFields,
  HeldOffer,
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
import type { EditItem } from '../../domain/edit/cart';
import type { OrderTimelineEntry, OrderTimelineWriter } from '../../domain/ports/order-event-store.port';

export const anEditCaller = (over: Partial<OrderEditCaller> = {}): OrderEditCaller => ({
  scope: { businessId: toBusinessId('1') },
  storeIds: ['1'],
  itemStoreIds: ['1'],
  detailStoreIds: ['1'],
  discountStoreIds: [],
  ...over,
});

/** A priced line of `quantity` units of `variantId` at `unitPrice`. */
export const aQuoteLine = (variantId: string, quantity: number, unitPrice: number, over: Partial<QuoteLine> = {}) => ({
  key: `${variantId}:${String(quantity)}`,
  productId: `7${variantId}`,
  variantId,
  quantity,
  originalPrice: unitPrice,
  unitPrice,
  totalPrice: unitPrice * quantity,
  discounts: [],
  ...over,
});

/** A quote of `lines` with `shipping` and `discountTotal` of order discounts: `total` follows (D2415). */
export function aQuote(lines: readonly QuoteLine[], shipping: number, discountTotal = 0): Quote {
  const subtotal = lines.reduce((sum, line) => sum + line.totalPrice, 0);
  return {
    currency: 'DZD',
    lines: [...lines],
    discounts: [],
    subtotal,
    discountTotal,
    delivery: {
      resolved: true,
      fee: shipping,
      overweightFee: 0,
      waived: false,
      price: shipping,
      freeShipping: false,
      speed: null,
    },
    total: subtotal - discountTotal + shipping,
    savings: 0,
    nudge: null,
    applied: [],
    skipped: [],
    rejectedCodes: [],
    rejectedAddons: [],
    suggestions: [],
    quoteToken: null,
    expiresAt: null,
    available: true,
    orderPricingMode: 'quote',
    unavailableVariantIds: [],
    packProblems: [],
  };
}

/** A cart line row of the read model. */
export const anItem = (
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
  isExchange: false,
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
    OrderRepricer,
    OrderEditor,
    ManualDiscountTotals,
    OrderTimelineWriter,
    OrderEditedPublisher
{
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
  unavailable: string[] = [];
  packProblems: PackProblem[] = [];
  readonly writes: string[] = [];
  readonly requests: RepriceRequest[] = [];
  readonly saved: { fields: EditedOrderFields; items: readonly EditItem[] | null }[] = [];
  readonly applied: OrderLinesEdit[] = [];
  readonly entries: OrderTimelineEntry[] = [];
  readonly published: OrderEdited[] = [];
  readonly contactEdits: OrderContactEdited[] = [];
  readonly relinked: string[] = [];
  readonly moved: { held: readonly HeldOffer[]; taken: readonly HeldOffer[] }[] = [];

  find(_scope: TenantScope, id: string): Promise<EditableOrder | null> {
    return Promise.resolve(this.order?.id === id ? this.order : null);
  }

  save(_scope: TenantScope, _id: string, fields: EditedOrderFields, items: readonly EditItem[] | null): Promise<void> {
    this.writes.push('save');
    this.saved.push({ fields, items });
    return Promise.resolve();
  }

  relinkGuest(_scope: TenantScope, _storeId: string, _id: string, phoneE164: string): Promise<void> {
    this.writes.push('relink');
    this.relinked.push(phoneE164);
    return Promise.resolve();
  }

  reprice(_scope: TenantScope, _storeId: string, request: RepriceRequest): Promise<RepricedEdit> {
    this.requests.push(request);
    const { unavailable: unavailableVariantIds, packProblems } = this;
    if (unavailableVariantIds.length + packProblems.length > 0)
      return Promise.resolve({ available: false, unavailableVariantIds, packProblems });
    return Promise.resolve({
      available: true,
      before: this.priced(request.current),
      after: this.priced(request.next),
      quoteDiscounts: '[]',
      appliedOffers: [{ offerId: '501' }],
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

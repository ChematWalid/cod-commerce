import { Injectable } from '@nestjs/common';
import type { PackedUnits } from '@cod/shared';
import {
  CustomerService,
  EntityNotFoundError,
  isGraphQlErrorResult,
  type Order,
  OrderService,
  ProductVariant,
  type RequestContext,
  ShippingMethodService,
} from '@vendure/core';
import {
  COD_PAYMENT_METHOD_CODE,
  COD_SHIPPING_METHOD_CODE,
  ORDER_COUNTRY_CODE,
  PACK_CONTENTS_STEP,
  STOCK_REFUSAL_STEP,
} from '../domain/constants';
import { OrderBuildRefusedError, OrderTotalMismatchError } from '../domain/errors';
import type {
  BuiltOrder,
  OrderBuildRequest,
  OrderRecipient,
  ProductIdsByVariant,
  QuotedLine,
} from '../domain/order-build';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { OrderWriterPort } from '../domain/ports/order-writer.port';
import { toRequestContext } from './request-context';
import { COD_PENDING_STATE } from './vendure/cod-order-process';
import { ensureGuestCustomer } from './vendure/guest-customer';
import { isPackContentLine } from './vendure/order-custom-fields';
import { markIntakeContext } from './vendure/intake-context';
import { SaleableStockCheck } from './vendure/saleable-stock';

/** The error result `addItemsToOrder` answers for a line short of stock (not exported by `@vendure/core`). */
const INSUFFICIENT_STOCK_RESULT = 'InsufficientStockError';

/** The relations the built order is read back with: its lines' products and their translations (all languages). */
const PRODUCT_RELATIONS = [
  'lines',
  'lines.productVariant',
  'lines.productVariant.product',
  'lines.productVariant.product.translations',
] as const;

export type NewOrderLine = Parameters<OrderService['addItemsToOrder']>[2][number];

export const soldLineOf = ({ variantId, quantity, unitPrice, giftOfferId, addon }: QuotedLine): NewOrderLine => ({
  productVariantId: variantId,
  quantity,
  customFields: {
    quotedUnitPrice: unitPrice,
    giftOfferId: giftOfferId ?? null,
    addonOfferId: addon?.offerId ?? null,
    addonParentVariantId: addon?.parentVariantId ?? null,
    isPackContent: null,
  },
});

export const contentLineOf = ({ variantId, quantity }: PackedUnits): NewOrderLine => ({
  productVariantId: variantId,
  quantity,
  customFields: {
    quotedUnitPrice: 0,
    giftOfferId: null,
    addonOfferId: null,
    addonParentVariantId: null,
    isPackContent: true,
  },
});

/** What Vendure answers for a refused step: an order, or an error result carrying a message. */
type StepResult = Order | { readonly message: string; readonly errorCode: string };

/** The order of a step, or the step's refusal as a typed error. */
function orderOf(step: string, result: StepResult): Order {
  if (isGraphQlErrorResult(result)) throw new OrderBuildRefusedError(step, result.message);
  return result;
}

function refuseMissingVariant(error: unknown): never {
  if (error instanceof EntityNotFoundError && error.variables['entityName'] === ProductVariant.name)
    throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, `variant ${String(error.variables['id'])} is no longer sold`);
  throw error;
}

/**
 * {@link OrderWriterPort} over Vendure's order services (ADR 0004/0009). The quote becomes custom fields that the
 * order mechanics read, so Vendure's own recalculation produces the token's total; nothing writes a total directly.
 */
@Injectable()
export class VendureOrderWriter implements OrderWriterPort {
  constructor(
    private readonly orders: OrderService,
    private readonly customers: CustomerService,
    private readonly shippingMethods: ShippingMethodService,
    private readonly stock: SaleableStockCheck,
  ) {}

  async ensureGuest(ctx: OperationContext, businessId: string, recipient: OrderRecipient): Promise<string> {
    const customer = await ensureGuestCustomer(this.customers, toRequestContext(ctx), businessId, recipient);
    return String(customer.id);
  }

  /**
   * Moves the placed order `orderId` to the business's guest customer of `recipient`'s phone (D3408), through Vendure
   * so the order's history records the change. `ctx` must be on the order's channel.
   */
  async moveToGuest(
    ctx: OperationContext,
    businessId: string,
    orderId: string,
    recipient: OrderRecipient,
  ): Promise<void> {
    const customerId = await this.ensureGuest(ctx, businessId, recipient);
    await this.orders.updateOrderCustomer(toRequestContext(ctx), { orderId, customerId });
  }

  async openOrder(ctx: OperationContext, lines: readonly QuotedLine[]): Promise<string> {
    const requestContext = toRequestContext(ctx);
    const { id } = await this.orders.create(requestContext);
    await this.addLines(requestContext, id, lines.map(soldLineOf));
    return String(id);
  }

  async setContents(ctx: OperationContext, orderId: string, contents: readonly PackedUnits[]): Promise<void> {
    const requestContext = toRequestContext(ctx);
    const order = await this.orders.findOne(requestContext, orderId, ['lines']);
    if (order === undefined) throw new OrderBuildRefusedError(PACK_CONTENTS_STEP, 'the order is gone');
    if (order.lines.some(isPackContentLine))
      throw new OrderBuildRefusedError(PACK_CONTENTS_STEP, 'the order already holds the products of its packs');
    if (contents.length > 0) await this.addLines(requestContext, orderId, contents.map(contentLineOf));
  }

  async arrangeOrder(ctx: OperationContext, id: string, request: OrderBuildRequest): Promise<BuiltOrder> {
    const requestContext = toRequestContext(ctx);
    await this.orders.updateCustomFields(requestContext, id, {
      quotedShipping: request.shipping,
      quoteDiscounts: request.quoteDiscounts,
      intakeChannel: request.channel,
      buyerNote: request.note ?? null,
    });
    await this.attachCustomer(requestContext, id, request.customerId);
    await this.orders.setShippingAddress(requestContext, id, shippingAddressOf(request.recipient));
    orderOf(
      'setShippingMethod',
      await this.orders.setShippingMethod(requestContext, id, [await this.codMethodId(requestContext)]),
    );
    const arranging = await this.orders.transitionToState(requestContext, id, 'ArrangingPayment');
    if (isGraphQlErrorResult(arranging)) await this.refuseShortStock(requestContext, id);
    const arranged = orderOf('ArrangingPayment', arranging);
    if (arranged.totalWithTax !== request.total)
      throw new OrderTotalMismatchError(request.total, arranged.totalWithTax);
    const withProducts = await this.orders.findOne(requestContext, id, [...PRODUCT_RELATIONS]);
    if (withProducts === undefined) throw new OrderBuildRefusedError('ArrangingPayment', 'the order is gone');
    return {
      orderId: id,
      totalWithTax: arranged.totalWithTax,
      productIds: productIdsOf(withProducts),
      productNames: productNamesOf(withProducts.lines),
    };
  }

  /** Every translated name of the products `orderId` holds now (lines an edit left at quantity 0 are skipped), for its search text. */
  async productNamesOf(ctx: OperationContext, orderId: string): Promise<string[]> {
    const order = await this.orders.findOne(toRequestContext(ctx), orderId, [...PRODUCT_RELATIONS]);
    if (order === undefined) throw new OrderBuildRefusedError('productNamesOf', 'the order is gone');
    return productNamesOf(order.lines.filter((line) => line.quantity > 0));
  }

  /** Re-checks stock under the stock-level lock (a lost race refuses at `stock`), then adds the COD payment. */
  async addCodPayment(ctx: OperationContext, orderId: string): Promise<void> {
    const requestContext = toRequestContext(ctx);
    const order = await this.orders.findOne(requestContext, orderId);
    if (order === undefined) throw new OrderBuildRefusedError('addCodPayment', 'the order is gone');
    await this.stock.assertStillSaleable(requestContext, order);
    markIntakeContext(requestContext);
    const paid = await this.orders.addPaymentToOrder(requestContext, orderId, {
      method: COD_PAYMENT_METHOD_CODE,
      metadata: {},
    });
    orderOf('addCodPayment', paid);
  }

  async transitionPending(ctx: OperationContext, orderId: string): Promise<void> {
    orderOf('Pending', await this.orders.transitionToState(toRequestContext(ctx), orderId, COD_PENDING_STATE));
  }

  async setOrderNumber(ctx: OperationContext, orderId: string, orderNumber: string): Promise<void> {
    await this.orders.updateCustomFields(toRequestContext(ctx), orderId, { orderNumber });
  }

  private async addLines(ctx: RequestContext, orderId: Order['id'], items: NewOrderLine[]): Promise<void> {
    const { errorResults } = await this.orders.addItemsToOrder(ctx, orderId, items).catch(refuseMissingVariant);
    const [refused] = errorResults;
    if (refused === undefined) return;
    const step = refused.__typename === INSUFFICIENT_STOCK_RESULT ? STOCK_REFUSAL_STEP : 'addItems';
    throw new OrderBuildRefusedError(step, refused.message);
  }

  /**
   * Vendure refuses `ArrangingPayment` for a stock shortfall among other reasons, in words only. The locked stock
   * re-check tells a shortfall (refused at `stock`, a fresh quote) from a setup fault, which stays a 500 (D3434).
   */
  private async refuseShortStock(ctx: RequestContext, orderId: Order['id']): Promise<void> {
    const order = await this.orders.findOne(ctx, orderId);
    if (order !== undefined) await this.stock.assertStillSaleable(ctx, order);
  }

  private async attachCustomer(ctx: RequestContext, orderId: Order['id'], customerId: string): Promise<void> {
    const customer = await this.customers.findOne(ctx, customerId);
    if (customer === undefined) throw new OrderBuildRefusedError('ensureGuest', 'the guest customer is gone');
    await this.orders.addCustomerToOrder(ctx, orderId, customer);
  }

  /** The id of the channel's "COD delivery" method (D3407); a channel without one was never provisioned. */
  private async codMethodId(ctx: RequestContext): Promise<string> {
    const { items } = await this.shippingMethods.findAll(ctx, { filter: { code: { eq: COD_SHIPPING_METHOD_CODE } } });
    const [method] = items;
    if (method === undefined)
      throw new OrderBuildRefusedError('setShippingMethod', 'the store has no COD delivery method');
    return String(method.id);
  }
}

/** The product of each variant the order holds (its lines come with their variants). */
function productIdsOf(order: Order): ProductIdsByVariant {
  return Object.fromEntries(
    order.lines.map((line) => [String(line.productVariant.id), String(line.productVariant.productId)]),
  );
}

/** Every translated name of the products of `lines`, read with {@link PRODUCT_RELATIONS}. */
const productNamesOf = (lines: Order['lines']): string[] =>
  lines.flatMap((line) => line.productVariant.product.translations.map((translation) => translation.name));

/**
 * The Vendure address of a COD parcel: the commune and wilaya codes, and the buyer's own words when given. Vendure
 * requires a first street line, so the commune code stands in when the buyer typed none; `cod_order.address` is null
 * then, which is what tells the two apart (#352).
 */
function shippingAddressOf(recipient: OrderRecipient) {
  return {
    fullName: recipient.name,
    streetLine1: recipient.address ?? recipient.townOns,
    city: recipient.townOns,
    province: recipient.provinceCode,
    countryCode: ORDER_COUNTRY_CODE,
    phoneNumber: recipient.phoneE164,
  };
}

import { Injectable } from '@nestjs/common';
import {
  defaultShippingEligibilityChecker,
  type ID,
  isGraphQlErrorResult,
  LanguageCode,
  manualFulfillmentHandler,
  PaymentMethod,
  PaymentMethodService,
  Promotion,
  PromotionService,
  type RequestContext,
  ShippingMethod,
  ShippingMethodService,
} from '@vendure/core';
import {
  COD_PAYMENT_ELIGIBILITY_CODE,
  COD_PAYMENT_HANDLER_CODE,
  COD_PAYMENT_METHOD_CODE,
  COD_SHIPPING_METHOD_CODE,
  QUOTE_DISCOUNTS_ACTION_CODE,
  QUOTE_DISCOUNTS_CONDITION_CODE,
  QUOTE_SHIPPING_CALCULATOR_CODE,
} from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { StoreChannelContexts } from './store-channel-contexts';

/** Every COD order is eligible for its delivery method: the price is the quote's, never a threshold. */
const NO_ORDER_MINIMUM = '0';

/** The merchant-facing names of the provisioned rows, in the platform's languages. */
const names = (en: string, fr: string, ar: string) => [
  { languageCode: LanguageCode.en, name: en, description: '' },
  { languageCode: LanguageCode.fr, name: fr, description: '' },
  { languageCode: LanguageCode.ar, name: ar, description: '' },
];

/** The rows one provisioning run created on a channel; all false when the channel already had them. */
export interface ChannelProvisioning {
  readonly shippingMethod: boolean;
  readonly paymentMethod: boolean;
  readonly promotion: boolean;
}

/**
 * Gives a store channel the order mechanics' Vendure rows (D3407): the "COD delivery" shipping method (`quote-shipping`),
 * the COD payment method (eligible on intake contexts only) and the "Quote discounts" promotion. Idempotent by code
 * and channel. Each row belongs to the store channel alone: Vendure also assigns new rows to the default channel, and
 * a second "Quote discounts" promotion there would apply the discounts twice to a default-channel recalculation.
 */
@Injectable()
export class OrderChannelProvisioning {
  constructor(
    private readonly contexts: StoreChannelContexts,
    private readonly shippingMethods: ShippingMethodService,
    private readonly paymentMethods: PaymentMethodService,
    private readonly promotions: PromotionService,
  ) {}

  /** Provisions `channelId` in the transaction `ctx` carries, whatever channel `ctx` is on. */
  async provision(ctx: RequestContext, channelId: ID): Promise<ChannelProvisioning> {
    const onChannel = await this.contexts.onChannel(ctx, channelId);
    return {
      shippingMethod: await this.ensureShippingMethod(onChannel),
      paymentMethod: await this.ensurePaymentMethod(onChannel),
      promotion: await this.ensurePromotion(onChannel),
    };
  }

  private async ensureShippingMethod(ctx: RequestContext): Promise<boolean> {
    const existing = await this.shippingMethods.findAll(ctx, { filter: { code: { eq: COD_SHIPPING_METHOD_CODE } } });
    if (existing.totalItems > 0) return false;
    const created = await this.shippingMethods.create(ctx, {
      code: COD_SHIPPING_METHOD_CODE,
      fulfillmentHandler: manualFulfillmentHandler.code,
      checker: {
        code: defaultShippingEligibilityChecker.code,
        arguments: [
          { name: 'orderMinimum', value: NO_ORDER_MINIMUM },
          { name: 'useTaxInclusive', value: 'true' },
        ],
      },
      calculator: { code: QUOTE_SHIPPING_CALCULATOR_CODE, arguments: [] },
      translations: names('COD delivery', 'Livraison contre remboursement', 'التوصيل مع الدفع عند الاستلام'),
    });
    await this.contexts.keepOnStoreChannel(ctx, ShippingMethod, created.id);
    return true;
  }

  private async ensurePaymentMethod(ctx: RequestContext): Promise<boolean> {
    const existing = await this.paymentMethods.findAll(ctx, { filter: { code: { eq: COD_PAYMENT_METHOD_CODE } } });
    if (existing.totalItems > 0) return false;
    const created = await this.paymentMethods.create(ctx, {
      code: COD_PAYMENT_METHOD_CODE,
      enabled: true,
      handler: { code: COD_PAYMENT_HANDLER_CODE, arguments: [] },
      checker: { code: COD_PAYMENT_ELIGIBILITY_CODE, arguments: [] },
      translations: names('Cash on delivery', 'Paiement à la livraison', 'الدفع عند الاستلام'),
    });
    await this.contexts.keepOnStoreChannel(ctx, PaymentMethod, created.id);
    return true;
  }

  private async ensurePromotion(ctx: RequestContext): Promise<boolean> {
    const { items } = await this.promotions.findAll(ctx);
    const isQuoteDiscounts = (promotion: Promotion): boolean =>
      promotion.conditions.some((condition) => condition.code === QUOTE_DISCOUNTS_CONDITION_CODE);
    if (items.some(isQuoteDiscounts)) return false;
    const created = await this.promotions.createPromotion(ctx, {
      enabled: true,
      conditions: [{ code: QUOTE_DISCOUNTS_CONDITION_CODE, arguments: [] }],
      actions: [{ code: QUOTE_DISCOUNTS_ACTION_CODE, arguments: [] }],
      translations: names('Quote discounts', 'Remises du devis', 'تخفيضات العرض'),
    });
    if (isGraphQlErrorResult(created)) throw new OrderBuildRefusedError('provision', created.message);
    await this.contexts.keepOnStoreChannel(ctx, Promotion, created.id);
    return true;
  }
}

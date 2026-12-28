import { type CustomFieldConfig, LanguageCode, type OrderLine, type RuntimeVendureConfig } from '@vendure/core';

/*
 * The custom fields the quote becomes Vendure totals through (ADR 0004 "How the quote becomes Vendure totals", D3406).
 * None is public (the Shop API never sees or sets them) and all are read-only in the Admin API: only the intake writes
 * them, through the services, so no client can move a total around the token (re-pricing goes through the pricing
 * service, ADR 0004).
 */

declare module '@vendure/core/dist/entity/custom-entity-fields' {
  interface CustomOrderLineFields {
    /** The line's unit price after line-level offers (`l[].unitPrice`, `a[]`); absent on a dashboard-made line. */
    quotedUnitPrice?: number | null;
    /** On a gift line (`l[].g`, D2504): the offer that gifted it, so it never merges with a paid line (#353). */
    giftOfferId?: string | null;
    /** On an add-on line (`a[]`, D2506): the add-on offer it came from, so it never merges with a cart line (#353). */
    addonOfferId?: string | null;
    /** On an add-on line: the cart variant it rides with; null on an any-order add-on and on every other line. */
    addonParentVariantId?: string | null;
    isPackContent?: boolean | null;
  }
  interface CustomOrderFields {
    /** The quote's shipping `sh`. */
    quotedShipping?: number | null;
    /** The quote's order discounts `d[]` as JSON (no json custom field type exists). */
    quoteDiscounts?: string | null;
    /** The business's display number (`#00000001`), set once the order is pending (ADR 0009 §6). */
    orderNumber?: string | null;
    /** Where the order came from: the route that took it, never the client (D3402). */
    intakeChannel?: string | null;
    /** The buyer's note for the delivery as typed at checkout (#352); null when none was given. */
    buyerNote?: string | null;
  }
}

const label = (en: string, fr: string, ar: string): Pick<CustomFieldConfig, 'label'> => ({
  label: [
    { languageCode: LanguageCode.en, value: en },
    { languageCode: LanguageCode.fr, value: fr },
    { languageCode: LanguageCode.ar, value: ar },
  ],
});

/** Shared by every field: written by the intake only. */
const INTAKE_ONLY = { nullable: true, public: false, readonly: true } as const;

/** The order line fields. */
export const ORDER_LINE_CUSTOM_FIELDS: CustomFieldConfig[] = [
  {
    name: 'quotedUnitPrice',
    type: 'int',
    min: 0,
    ...INTAKE_ONLY,
    ...label('Quoted unit price', 'Prix unitaire devisé', 'سعر الوحدة المعروض'),
  },
  {
    name: 'giftOfferId',
    type: 'string',
    ...INTAKE_ONLY,
    ...label('Gift offer', 'Offre cadeau', 'عرض الهدية'),
  },
  {
    name: 'addonOfferId',
    type: 'string',
    ...INTAKE_ONLY,
    ...label('Add-on offer', 'Offre complémentaire', 'العرض الإضافي'),
  },
  {
    name: 'addonParentVariantId',
    type: 'string',
    ...INTAKE_ONLY,
    ...label('Add-on parent variant', 'Variante parente', 'المتغير الأصلي للإضافة'),
  },
  {
    name: 'isPackContent',
    type: 'boolean',
    ...INTAKE_ONLY,
    ...label('Product in a pack', "Produit d'un pack", 'منتج داخل حزمة'),
  },
];

/** The order fields. */
export const ORDER_CUSTOM_FIELDS: CustomFieldConfig[] = [
  {
    name: 'quotedShipping',
    type: 'int',
    min: 0,
    ...INTAKE_ONLY,
    ...label('Quoted shipping', 'Livraison devisée', 'سعر التوصيل المعروض'),
  },
  {
    name: 'quoteDiscounts',
    type: 'text',
    ...INTAKE_ONLY,
    ...label('Quote discounts', 'Remises du devis', 'تخفيضات العرض'),
  },
  { name: 'orderNumber', type: 'string', ...INTAKE_ONLY, ...label('Order number', 'Numéro de commande', 'رقم الطلب') },
  {
    name: 'intakeChannel',
    type: 'string',
    ...INTAKE_ONLY,
    ...label('Order channel', 'Canal de commande', 'قناة الطلب'),
  },
  {
    name: 'buyerNote',
    type: 'text',
    ...INTAKE_ONLY,
    ...label('Buyer note', "Note de l'acheteur", 'ملاحظة المشتري'),
  },
];

/** Adds the quote fields to Vendure's `Order` and `OrderLine`. */
export function addOrderCustomFields(config: RuntimeVendureConfig): void {
  config.customFields.OrderLine.push(...ORDER_LINE_CUSTOM_FIELDS);
  config.customFields.Order.push(...ORDER_CUSTOM_FIELDS);
}

/** Whether a Vendure line holds the stock of products inside packs: the buyer's order shows the pack, never this line. */
export const isPackContentLine = ({ customFields }: Pick<OrderLine, 'customFields'>): boolean =>
  customFields.isPackContent === true;

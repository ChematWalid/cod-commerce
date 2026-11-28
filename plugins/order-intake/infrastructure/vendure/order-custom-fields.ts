import { type CustomFieldConfig, LanguageCode, type RuntimeVendureConfig } from '@vendure/core';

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
];

/** Adds the quote fields to Vendure's `Order` and `OrderLine`. */
export function addOrderCustomFields(config: RuntimeVendureConfig): void {
  config.customFields.OrderLine.push(...ORDER_LINE_CUSTOM_FIELDS);
  config.customFields.Order.push(...ORDER_CUSTOM_FIELDS);
}

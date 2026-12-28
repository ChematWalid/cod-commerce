import {
  cartLineKeyOf,
  dashboardOrderClientSchema,
  MAX_LINE_QUANTITY,
  type PackedUnits,
  quoteLineOf,
  wholeNumberOf,
} from '@cod/shared';
import type { OrderDetailDto } from '../../order-detail/dto';
import type { ClientDto, PickerProductDto, PickerVariantDto, PrefillDto } from '../dto';

/** How a parcel reaches the buyer; the same two values the server accepts. */
export type DeliveryType = 'home' | 'stopdesk';

/** One cart line as the form holds it: what to show, and the variant and quantity the server prices. */
export interface LineDraft {
  readonly variantId: string;
  readonly productId: string | null;
  /** Null when the variant is gone from the catalogue. */
  readonly name: string | null;
  readonly sku: string | null;
  /** The catalogue's price, shown as a hint only: the server prices the cart. Null when not known. */
  readonly listPrice: number | null;
  readonly quantity: number;
  /** What is in one pack, as the server gave it; null for a product that is not a pack. */
  readonly contents: readonly PackedUnits[] | null;
}

/** Everything the three order forms (create, duplicate, edit) let the agent change. */
export interface OrderForm {
  readonly name: string;
  readonly phone: string;
  readonly wilayaCode: string;
  readonly communeOns: string;
  readonly address: string;
  readonly deliveryType: DeliveryType;
  readonly note: string;
  readonly lines: readonly LineDraft[];
  /** A typed delivery price in whole DZD; empty keeps the store's price. Only an edit by an allowed caller sends it. */
  readonly shippingOverride: string;
}

/** The fields a form can mark; each has its own message (`order-ops.form-error-<field>`). */
export type FormField = 'name' | 'phone' | 'wilaya' | 'commune' | 'address' | 'note' | 'lines' | 'shipping';

/** The buyer fields of the shared schema, by the form field that holds each. */
const FIELD_OF_CLIENT_KEY: Readonly<Record<string, FormField>> = {
  name: 'name',
  phone: 'phone',
  wilayaCode: 'wilaya',
  communeOns: 'commune',
  address: 'address',
  note: 'note',
};

export const FIELD_ERROR_IDS: Readonly<Record<FormField, string>> = {
  name: 'order-ops.form-error-name',
  phone: 'order-ops.form-error-phone',
  wilaya: 'order-ops.form-error-wilaya',
  commune: 'order-ops.form-error-commune',
  address: 'order-ops.form-error-address',
  note: 'order-ops.form-error-note',
  lines: 'order-ops.form-error-lines',
  shipping: 'order-ops.form-error-shipping',
};

export const EMPTY_FORM: OrderForm = {
  name: '',
  phone: '',
  wilayaCode: '',
  communeOns: '',
  address: '',
  deliveryType: 'home',
  note: '',
  lines: [],
  shippingOverride: '',
};

const deliveryTypeOf = (value: string): DeliveryType => (value === 'stopdesk' ? 'stopdesk' : 'home');

const formOfClient = (client: ClientDto): Omit<OrderForm, 'lines' | 'shippingOverride'> => ({
  name: client.name,
  phone: client.phone,
  wilayaCode: client.wilayaCode,
  communeOns: client.communeOns,
  address: client.address ?? '',
  deliveryType: deliveryTypeOf(client.deliveryType),
  note: client.note ?? '',
});

export const lineKeyOf = ({ variantId, contents }: Pick<LineDraft, 'variantId' | 'contents'>): string =>
  cartLineKeyOf({ variantId, contents });

/** Merges lines of the same variant with the same contents, as the server does. */
export function mergedLines(lines: readonly LineDraft[]): readonly LineDraft[] {
  const merged = new Map<string, LineDraft>();
  for (const line of lines) {
    const key = lineKeyOf(line);
    const held = merged.get(key);
    const quantity = Math.min((held?.quantity ?? 0) + line.quantity, MAX_LINE_QUANTITY);
    merged.set(key, { ...(held ?? line), quantity });
  }
  return [...merged.values()];
}

/**
 * The edit form of an order: its buyer and its cart lines. Add-on lines stay the order's own (the server keeps the
 * stored add-ons); a gift line's units count in the cart line of its variant, as the server rebuilds the cart.
 */
export function formOfOrder(order: OrderDetailDto): OrderForm {
  const { buyer } = order;
  const lines = order.items
    .filter((item) => item.kind !== 'addon')
    .map((item) => ({
      variantId: item.variantId,
      productId: item.productId,
      name: item.name,
      sku: item.sku,
      listPrice: item.unitPrice,
      quantity: item.quantity,
      contents: item.contents,
    }));
  return {
    ...formOfClient({ ...buyer, phone: buyer.phone ?? '' }),
    lines: mergedLines(lines),
    shippingOverride: '',
  };
}

/** The duplicate form: the prefill's buyer and items, named from the source order's own lines. */
export function formOfPrefill(prefill: PrefillDto, source: OrderDetailDto): OrderForm {
  const known = new Map(source.items.map((item) => [item.variantId, item]));
  const lines = prefill.items.map((item) => {
    const line = known.get(item.variantId);
    return {
      variantId: item.variantId,
      productId: item.productId,
      name: line?.name ?? null,
      sku: line?.sku ?? null,
      listPrice: line?.unitPrice ?? null,
      quantity: item.quantity,
      contents: item.contents,
    };
  });
  return { ...formOfClient(prefill.client), lines: mergedLines(lines), shippingOverride: '' };
}

/** Vendure variant names already start with the product title ("title - size"); only a name that does not gets it prefixed. */
const variantLineName = (product: PickerProductDto, variant: PickerVariantDto): string => {
  if (variant.name === '' || variant.name === product.title) return product.title;
  return variant.name.startsWith(`${product.title} `) ? variant.name : `${product.title} · ${variant.name}`;
};

/** The line a picked variant adds: one unit. */
export const lineOfVariant = (product: PickerProductDto, variant: PickerVariantDto): LineDraft => ({
  variantId: variant.id,
  productId: product.id,
  name: variantLineName(product, variant),
  sku: variant.sku === '' ? null : variant.sku,
  listPrice: variant.price,
  quantity: 1,
  contents: null,
});

/** The buyer as the server takes it: text trimmed, an empty address or note as null. */
export const clientOf = (form: OrderForm): ClientDto => ({
  name: form.name.trim(),
  phone: form.phone.trim(),
  wilayaCode: form.wilayaCode,
  communeOns: form.communeOns,
  address: form.address.trim() === '' ? null : form.address.trim(),
  deliveryType: form.deliveryType,
  note: form.note.trim() === '' ? null : form.note.trim(),
});

/** The cart as the server takes it: the variant, the quantity and what is in a pack, never a price (ADR 0004). */
export const itemsOf = (form: OrderForm) => form.lines.map(quoteLineOf);

/** The typed delivery price: null when empty, undefined when it is not a whole number of dinars. */
export const shippingOverrideOf = (form: OrderForm): number | null | undefined => wholeNumberOf(form.shippingOverride);

/**
 * The fields to mark. The buyer's rules are the shared schema's own (the one the server checks), so a rule changed
 * there changes here with no copy; this adds only the cart and the typed delivery price.
 */
export function fieldErrorsOf(form: OrderForm): ReadonlySet<FormField> {
  const errors = new Set<FormField>();
  const parsed = dashboardOrderClientSchema.safeParse(clientOf(form));
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = FIELD_OF_CLIENT_KEY[String(issue.path[0])];
      if (field !== undefined) errors.add(field);
    }
  }
  if (form.lines.length === 0) errors.add('lines');
  if (shippingOverrideOf(form) === undefined) errors.add('shipping');
  return errors;
}

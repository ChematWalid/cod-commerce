import {
  cartLineKeyOf,
  dashboardOrderClientSchema,
  MAX_LINE_QUANTITY,
  type PackedUnits,
  type ProductType,
  quoteLineOf,
  wholeNumberOf,
} from '@cod/shared';
import type { OrderDetailDto, OrderDetailItemDto } from '../../order-detail/dto';
import type { ClientDto, PickerProductDto, PickerVariantDto, PrefillDto } from '../dto';

export type DeliveryType = 'home' | 'stopdesk';

export interface LineDraft {
  readonly variantId: string;
  readonly productId: string | null;
  readonly name: string | null;
  readonly sku: string | null;
  readonly listPrice: number | null;
  readonly quantity: number;
  readonly contents: readonly PackedUnits[] | null;
  readonly packedNames: PackedNames;
  readonly isPack: boolean;
}

export type PackedNames = Readonly<Record<string, string>>;

export interface PackChoice {
  readonly contents: readonly PackedUnits[];
  readonly packedNames: PackedNames;
}

export interface OrderForm {
  readonly name: string;
  readonly phone: string;
  readonly wilayaCode: string;
  readonly communeOns: string;
  readonly address: string;
  readonly deliveryType: DeliveryType;
  readonly note: string;
  readonly lines: readonly LineDraft[];
  readonly shippingOverride: string;
}

export type FormField = 'name' | 'phone' | 'wilaya' | 'commune' | 'address' | 'note' | 'lines' | 'shipping';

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

export const withPackChoice = (
  lines: readonly LineDraft[],
  changed: LineDraft,
  choice: PackChoice,
): readonly LineDraft[] => mergedLines(lines.map((line) => (line === changed ? { ...line, ...choice } : line)));

export const packedGoodsOf = ({ contents, packedNames }: LineDraft) =>
  (contents ?? []).map(({ variantId, quantity }) => ({ variantId, quantity, label: packedNames[variantId] ?? null }));

const packedNamesOf = (items: readonly OrderDetailItemDto[]): PackedNames =>
  Object.fromEntries(
    items.flatMap(({ components }) =>
      components.flatMap(({ variantId, name }) => (name === null ? [] : [[variantId, name] as const])),
    ),
  );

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
      packedNames: packedNamesOf([item]),
      isPack: item.isPack,
    }));
  return {
    ...formOfClient({ ...buyer, phone: buyer.phone ?? '' }),
    lines: mergedLines(lines),
    shippingOverride: '',
  };
}

export function formOfPrefill(prefill: PrefillDto, source: OrderDetailDto): OrderForm {
  const known = new Map(source.items.map((item) => [item.variantId, item]));
  const packedNames = packedNamesOf(source.items);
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
      packedNames: item.contents === null ? {} : packedNames,
      isPack: line?.isPack ?? item.contents !== null,
    };
  });
  return { ...formOfClient(prefill.client), lines: mergedLines(lines), shippingOverride: '' };
}

const variantLineName = (product: PickerProductDto, variant: PickerVariantDto): string => {
  if (variant.name === '' || variant.name === product.title) return product.title;
  return variant.name.startsWith(`${product.title} `) ? variant.name : `${product.title} · ${variant.name}`;
};

const PACK_TYPE: ProductType = 'pack';

export const lineOfVariant = (product: PickerProductDto, variant: PickerVariantDto): LineDraft => ({
  variantId: variant.id,
  productId: product.id,
  name: variantLineName(product, variant),
  sku: variant.sku === '' ? null : variant.sku,
  listPrice: variant.price,
  quantity: 1,
  contents: null,
  packedNames: {},
  isPack: product.type === PACK_TYPE,
});

export const clientOf = (form: OrderForm): ClientDto => ({
  name: form.name.trim(),
  phone: form.phone.trim(),
  wilayaCode: form.wilayaCode,
  communeOns: form.communeOns,
  address: form.address.trim() === '' ? null : form.address.trim(),
  deliveryType: form.deliveryType,
  note: form.note.trim() === '' ? null : form.note.trim(),
});

export const itemsOf = (form: OrderForm) => form.lines.map(quoteLineOf);

export const shippingOverrideOf = (form: OrderForm): number | null | undefined => wholeNumberOf(form.shippingOverride);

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

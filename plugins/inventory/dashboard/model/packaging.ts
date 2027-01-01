import {
  createPackagingBodySchema,
  MONEY_MAX_DZD,
  type PackagingChange,
  type PackagingDetails,
  type PackagingView,
} from '@cod/shared';
import { STOCK_KEYS as K } from '../constants';
import { typedNumberOf } from './numbers';

export type PackagedProduct = PackagingView['products'][number];
export type PackagingAction = 'adjust' | 'edit' | 'archive' | 'restore';

export interface PackagingRights {
  readonly canEdit: boolean;
  readonly canAdjust: boolean;
  readonly canPrice: boolean;
  readonly canPickProducts: boolean;
}

export const packagingRightsOf = (held: ReadonlySet<string>): PackagingRights => ({
  canEdit: held.has(K.editPackaging),
  canAdjust: held.has(K.adjustPackaging),
  canPrice: held.has(K.viewPrices) && held.has(K.editPrices),
  canPickProducts: held.has(K.viewProducts),
});

export const packagingActionsOf = (
  { isArchived }: Pick<PackagingView, 'isArchived'>,
  { canEdit, canAdjust }: PackagingRights,
): readonly PackagingAction[] => [
  ...(canAdjust ? (['adjust'] as const) : []),
  ...(canEdit ? (['edit', isArchived ? 'restore' : 'archive'] as const) : []),
];

export const inUseFirst = (packages: readonly PackagingView[]): readonly PackagingView[] =>
  [...packages].sort((one, other) => Number(one.isArchived) - Number(other.isArchived));

export interface PackagingForm {
  readonly name: string;
  readonly price: string;
  readonly lowQuantity: string;
  readonly quantity: string;
  readonly isFromWallet: boolean;
  readonly products: readonly PackagedProduct[];
}

export const EMPTY_PACKAGING_FORM: PackagingForm = {
  ...{ name: '', price: '', lowQuantity: '', quantity: '', isFromWallet: true, products: [] },
};

const textOf = (value: number | null | undefined): string => (value == null ? '' : String(value));

export const packagingFormOf = ({ name, price, lowQuantity, products }: PackagingView): PackagingForm => ({
  ...EMPTY_PACKAGING_FORM,
  ...{ name, price: textOf(price), lowQuantity: textOf(lowQuantity), products },
});

export type PackagingProblems = Partial<Record<'name' | 'price' | 'lowQuantity' | 'quantity', string>>;

export function packagingProblemsOf(form: PackagingForm): PackagingProblems {
  const isNamed = createPackagingBodySchema.safeParse({ name: form.name }).success;
  return {
    ...(isNamed ? {} : { name: 'inventory.packaging-name-needed' }),
    ...(typedNumberOf(form.price, MONEY_MAX_DZD) === undefined ? { price: 'inventory.price-invalid' } : {}),
    ...(typedNumberOf(form.lowQuantity) === undefined ? { lowQuantity: 'inventory.number-invalid' } : {}),
    ...(typedNumberOf(form.quantity) === undefined ? { quantity: 'inventory.number-invalid' } : {}),
  };
}

export const firstCountIsBought = (form: PackagingForm): boolean =>
  (typedNumberOf(form.quantity) ?? 0) > 0 && (typedNumberOf(form.price, MONEY_MAX_DZD) ?? 0) > 0;

export function newPackagingOf(form: PackagingForm): PackagingDetails | null {
  const parsed = createPackagingBodySchema.safeParse({
    name: form.name,
    price: typedNumberOf(form.price, MONEY_MAX_DZD) ?? undefined,
    lowQuantity: typedNumberOf(form.lowQuantity) ?? null,
    quantity: typedNumberOf(form.quantity) ?? 0,
    productIds: form.products.map(({ id }) => id),
    isAlreadyPaid: firstCountIsBought(form) && !form.isFromWallet,
  });
  return parsed.success ? parsed.data : null;
}

const idsIn = (products: readonly PackagedProduct[]): string =>
  products
    .map(({ id }) => id)
    .sort()
    .join();

export function packagingChangeOf(packaging: PackagingView, form: PackagingForm): PackagingChange | null {
  const name = form.name.trim();
  const price = typedNumberOf(form.price, MONEY_MAX_DZD) ?? null;
  const lowQuantity = typedNumberOf(form.lowQuantity) ?? null;
  const isPriceKept = packaging.price === undefined || price === packaging.price;
  const change: PackagingChange = {
    ...(name === packaging.name ? {} : { name }),
    ...(isPriceKept ? {} : { price }),
    ...(lowQuantity === packaging.lowQuantity ? {} : { lowQuantity }),
    ...(idsIn(form.products) === idsIn(packaging.products)
      ? {}
      : { productIds: form.products.map(({ id }) => id) as NonNullable<PackagingChange['productIds']> }),
  };
  return Object.keys(change).length === 0 ? null : change;
}

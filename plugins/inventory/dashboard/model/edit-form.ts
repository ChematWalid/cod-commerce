import { MONEY_MAX_DZD, type StockItemView } from '@cod/shared';
import { STOCK_KEYS } from '../constants';
import { typedNumberOf } from './numbers';

export interface EditForm {
  readonly price: string;
  readonly lowQuantity: string;
}

export interface EditBody {
  readonly price?: number;
  readonly lowQuantity?: number | null;
}

export const editableFieldsOf = (held: ReadonlySet<string>): ReadonlySet<keyof EditForm> =>
  new Set<keyof EditForm>([
    ...(held.has(STOCK_KEYS.viewPrices) && held.has(STOCK_KEYS.editPrices) ? (['price'] as const) : []),
    ...(held.has(STOCK_KEYS.editLowStock) ? (['lowQuantity'] as const) : []),
  ]);

type Terms = Pick<StockItemView, 'price' | 'lowQuantity'>;

const textOf = (value: number | null | undefined): string => (value == null ? '' : String(value));

export const editFormOf = ({ price, lowQuantity }: Terms): EditForm => ({
  price: textOf(price),
  lowQuantity: textOf(lowQuantity),
});

export type EditErrors = Partial<Record<keyof EditForm, string>>;

export function editErrorsOf(form: EditForm, item: Terms): EditErrors {
  const price = typedNumberOf(form.price, MONEY_MAX_DZD);
  const isErased = price === null && typeof item.price === 'number';
  const priceProblem = price === undefined ? 'inventory.price-invalid' : 'inventory.price-erased';
  return {
    ...(price === undefined || isErased ? { price: priceProblem } : {}),
    ...(typedNumberOf(form.lowQuantity) === undefined ? { lowQuantity: 'inventory.number-invalid' } : {}),
  };
}

export function editBodyOf(form: EditForm, item: Terms): EditBody | null {
  const price = typedNumberOf(form.price, MONEY_MAX_DZD) ?? undefined;
  const lowQuantity = typedNumberOf(form.lowQuantity) ?? null;
  const body: EditBody = {
    ...(price === undefined || price === item.price ? {} : { price }),
    ...(lowQuantity === (item.lowQuantity ?? null) ? {} : { lowQuantity }),
  };
  return Object.keys(body).length === 0 ? null : body;
}

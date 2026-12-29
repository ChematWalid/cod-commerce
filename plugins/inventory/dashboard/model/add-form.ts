import { type AddStockBatchBody, type AddStockRow, MONEY_MAX_DZD } from '@cod/shared';
import { typedNumberOf } from './numbers';

export const ADD_FIELDS = ['quantity', 'price', 'lowQuantity'] as const;
export type AddField = (typeof ADD_FIELDS)[number];
export type AddFields = Readonly<Record<AddField, string>>;
export type AddForm = Readonly<Record<string, AddFields>>;
export type AddErrors = Readonly<Record<string, Partial<Record<AddField, string>>>>;

export const NO_FIELDS: AddFields = { quantity: '', price: '', lowQuantity: '' };

const MAX_OF: Partial<Record<AddField, number>> = { price: MONEY_MAX_DZD };

export const fieldsOf = (form: AddForm, variantId: string): AddFields => form[variantId] ?? NO_FIELDS;

const isFilled = (text: string): boolean => text.trim() !== '';

export function appliedToAll(form: AddForm, variantIds: readonly string[], shared: AddFields): AddForm {
  const filled = Object.fromEntries(Object.entries(shared).filter(([, text]) => isFilled(text)));
  return Object.fromEntries(variantIds.map((id) => [id, { ...fieldsOf(form, id), ...filled }]));
}

const problemOf = (field: AddField, fields: AddFields): string | undefined => {
  const value = typedNumberOf(fields[field], MAX_OF[field]);
  if (value === undefined) return field === 'price' ? 'inventory.price-invalid' : 'inventory.number-invalid';
  const isMissing = field === 'quantity' && value === null;
  return isMissing && ADD_FIELDS.some((other) => isFilled(fields[other])) ? 'inventory.quantity-missing' : undefined;
};

export function addErrorsOf(form: AddForm): AddErrors {
  const wrong = Object.entries(form).flatMap(([variantId, fields]) => {
    const problems = ADD_FIELDS.flatMap((field) => {
      const problem = problemOf(field, fields);
      return problem === undefined ? [] : [[field, problem] as const];
    });
    return problems.length === 0 ? [] : [[variantId, Object.fromEntries(problems)] as const];
  });
  return Object.fromEntries(wrong);
}

export const addRowsOf = (form: AddForm): AddStockRow[] =>
  Object.entries(form).flatMap(([variantId, fields]) => {
    const quantity = typedNumberOf(fields.quantity);
    if (typeof quantity !== 'number') return [];
    const price = typedNumberOf(fields.price, MONEY_MAX_DZD) ?? undefined;
    const lowQuantity = typedNumberOf(fields.lowQuantity) ?? undefined;
    return [{ variantId, quantity, price, lowQuantity }];
  });

export const takesCost = (form: AddForm): boolean =>
  Object.values(form).some(({ price }) => (typedNumberOf(price, MONEY_MAX_DZD) ?? 0) > 0);

export const addBodyOf = (form: AddForm, isFromWallet: boolean): AddStockBatchBody => ({
  inventories: addRowsOf(form),
  isAlreadyPaid: !isFromWallet && takesCost(form),
});

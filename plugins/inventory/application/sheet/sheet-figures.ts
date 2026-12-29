import type { SheetChange } from '../../domain/sheet-verdict';

export type VariantTerms = Pick<SheetChange, 'lowQuantity' | 'price'>;

const TERMS = ['lowQuantity', 'price'] as const;

export function differsFrom(taken: VariantTerms | undefined, change: SheetChange): boolean {
  return TERMS.some(
    (term) => taken?.[term] !== undefined && change[term] !== undefined && taken[term] !== change[term],
  );
}

export const withoutTaken = (change: SheetChange, taken: VariantTerms | undefined): SheetChange => ({
  ...change,
  lowQuantity: taken?.lowQuantity === undefined ? change.lowQuantity : undefined,
  price: taken?.price === undefined ? change.price : undefined,
});

export const termsTakenWith = (taken: VariantTerms | undefined, change: SheetChange): VariantTerms => ({
  lowQuantity: change.lowQuantity ?? taken?.lowQuantity,
  price: change.price ?? taken?.price,
});

export const changesNothing = (change: SheetChange): boolean =>
  Object.values(change).every((figure) => figure === undefined);

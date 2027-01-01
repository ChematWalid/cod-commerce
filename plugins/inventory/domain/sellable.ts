export interface SellableChange {
  readonly before: number;
  readonly after: number;
}

export type SaleState = 'sold-out' | 'on-sale';

const saleStateOf = (units: number): SaleState => (units > 0 ? 'on-sale' : 'sold-out');

export function saleStateEntered({ before, after }: SellableChange): SaleState | null {
  const state = saleStateOf(after);
  return state === saleStateOf(before) ? null : state;
}

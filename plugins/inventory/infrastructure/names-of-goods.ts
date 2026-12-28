import type { ReturnableOrder } from '@cod/plugin-order-intake';

export const namesOfGoods = ({ items }: Pick<ReturnableOrder, 'items'>): ReadonlyMap<string, string | null> =>
  new Map(items.map(({ variantId, label }) => [variantId, label]));

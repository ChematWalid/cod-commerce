import type { ReturnableOrder } from '@cod/plugin-order-intake';
import { linesAndPackedGoodsOf } from '@cod/shared';

export const namesOfGoods = ({ items }: Pick<ReturnableOrder, 'items'>): ReadonlyMap<string, string | null> =>
  new Map(linesAndPackedGoodsOf(items).map(({ variantId, label }) => [variantId, label]));

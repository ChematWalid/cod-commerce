import { hasPackedGoods } from '@cod/shared';
import type { CodOrderItemRow, CodOrderItemComponentRow } from './rows';

export interface OrderUnit {
  readonly id: string;
  readonly itemId: string;
  readonly componentId: string | null;
  readonly productId: string | null;
  readonly variantId: string;
  readonly quantity: number;
  readonly total: number;
}

export type ItemWithComponents = Pick<CodOrderItemRow, 'id' | 'productId' | 'variantId' | 'quantity' | 'totalPrice'> & {
  readonly components: readonly Pick<
    CodOrderItemComponentRow,
    'id' | 'productId' | 'variantId' | 'quantity' | 'shareTotal'
  >[];
};

const ownUnitOf = ({ id, productId, variantId, quantity, totalPrice }: ItemWithComponents): OrderUnit => ({
  ...{ id, itemId: id, componentId: null, productId, variantId, quantity },
  total: totalPrice,
});

const packedUnitsOf = ({ id: itemId, components }: ItemWithComponents): OrderUnit[] =>
  components.map(({ id, productId, variantId, quantity, shareTotal }) => ({
    ...{ id, itemId, componentId: id, productId, variantId, quantity },
    total: shareTotal,
  }));

/** The units an order is made of: its lines, and in place of a pack's line the products recorded in it. */
export const orderUnitsOf = (items: readonly ItemWithComponents[]): readonly OrderUnit[] =>
  items.flatMap((item) => (hasPackedGoods(item) ? packedUnitsOf(item) : [ownUnitOf(item)]));

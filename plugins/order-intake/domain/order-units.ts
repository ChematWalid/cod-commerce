import { hasPackedGoods, type PaidItem } from '@cod/shared';
import type { CodOrderItemRow, CodOrderItemComponentRow } from './rows';

export interface OrderUnit extends PaidItem {
  readonly itemId: string;
  readonly componentId: string | null;
  readonly productId: string | null;
}

type Accepted = Pick<PaidItem, 'acceptedQuantity'>;
type StoredUnits = 'id' | 'productId' | 'variantId' | 'quantity';

export type ItemWithComponents = Pick<CodOrderItemRow, StoredUnits | 'totalPrice'> &
  Accepted & {
    readonly components: readonly (Pick<CodOrderItemComponentRow, StoredUnits | 'shareTotal'> & Accepted)[];
  };

const ownUnitOf = (item: ItemWithComponents): OrderUnit => {
  const { id, productId, variantId, quantity, acceptedQuantity, totalPrice: total } = item;
  return { id, itemId: id, componentId: null, productId, variantId, quantity, acceptedQuantity, total };
};

const packedUnitsOf = ({ id: itemId, components }: ItemWithComponents): OrderUnit[] =>
  components.map(({ id, productId, variantId, quantity, acceptedQuantity, shareTotal }) => ({
    ...{ id, itemId, componentId: id, productId, variantId, quantity, acceptedQuantity },
    total: shareTotal,
  }));

/** The units of a line or of a pack's product the buyer refused; absent when none was. */
export interface RefusedUnits {
  readonly refusedQuantity?: number;
}

export const refusedUnitsOf = ({
  quantity,
  acceptedQuantity,
}: Pick<PaidItem, 'quantity' | 'acceptedQuantity'>): RefusedUnits =>
  acceptedQuantity === null || acceptedQuantity === quantity ? {} : { refusedQuantity: quantity - acceptedQuantity };

/** The units an order is made of: its lines, and in place of a pack's line the products recorded in it. */
export const orderUnitsOf = (items: readonly ItemWithComponents[]): readonly OrderUnit[] =>
  items.flatMap((item) => (hasPackedGoods(item) ? packedUnitsOf(item) : [ownUnitOf(item)]));

export const refusedCountOf = (items: readonly ItemWithComponents[]): number =>
  orderUnitsOf(items).reduce((sum, unit) => sum + (refusedUnitsOf(unit).refusedQuantity ?? 0), 0);

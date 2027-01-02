import type { StockItem } from '../../domain/ports/stock-desk.port';

export const freshItem = (variantId: string): StockItem => ({
  ...{ id: `9${variantId}`, variantId, damagedQty: 0, shelfCounts: 0, lowQuantity: null, unitCost: null },
});

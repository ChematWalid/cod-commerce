import type { Movement } from './movement-types';
import type { GoodsBack } from './ports/return-stock.port';

/**
 * The opposite of what a return moved. Damaged units leave their bucket by hand only for the shelf, so those no longer
 * there come off the shelf.
 */
export function movementsOfReversal(
  { shelfMoved, damagedMoved, missingQty }: Pick<GoodsBack, 'shelfMoved' | 'damagedMoved' | 'missingQty'>,
  damagedNow: number,
): readonly Movement[] {
  const offDamaged = Math.min(damagedMoved, damagedNow);
  const offShelf = shelfMoved + damagedMoved - offDamaged;
  const movements: readonly Movement[] = [
    {
      reason: 'return_reversed',
      bucket: 'shelf',
      direction: offShelf > 0 ? 'out' : 'in',
      quantity: Math.abs(offShelf),
    },
    { reason: 'return_reversed', bucket: 'damaged', direction: 'out', quantity: offDamaged },
    { reason: 'return_reversed', bucket: 'carrier', direction: 'none', quantity: missingQty },
  ];
  return movements.filter(({ quantity }) => quantity > 0);
}

import type { Movement } from '../movement-types';
import { damagedChangeOf, signedQuantity, totalAfter } from '../movement';

export interface PackagingCounts {
  readonly availableQty: number;
  readonly damagedQty: number;
}

export interface Packaging extends PackagingCounts {
  readonly id: string;
  readonly name: string;
  readonly unitPrice: number | null;
  readonly lowQuantity: number | null;
  readonly archivedAt: Date | null;
}

export const countsAfter = ({ availableQty, damagedQty }: PackagingCounts, movement: Movement): PackagingCounts => ({
  availableQty: totalAfter(availableQty, movement.bucket === 'shelf' ? signedQuantity(movement) : 0),
  damagedQty: totalAfter(damagedQty, damagedChangeOf(movement)),
});

export const isLow = ({ availableQty, lowQuantity, archivedAt }: Packaging): boolean =>
  archivedAt === null && lowQuantity !== null && availableQty <= lowQuantity;

export const hasBecomeLow = (before: Packaging, after: Packaging): boolean => !isLow(before) && isLow(after);

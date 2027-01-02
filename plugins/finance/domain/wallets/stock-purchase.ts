import type { CorrectedStockEntry, StockMovementRecordedPayload } from '@cod/shared';
import type { LedgerItem } from './ledger-types';

type MovementFacts =
  | 'itemType'
  | 'itemId'
  | 'itemName'
  | 'bucket'
  | 'direction'
  | 'quantity'
  | 'unitCost'
  | 'isAlreadyPaid'
  | 'recordedAt';

export interface HeardMovement extends Pick<StockMovementRecordedPayload, MovementFacts> {
  readonly movementId: string;
  readonly storeId: string;
  readonly reason: string;
  readonly corrects: CorrectedStockEntry | null;
}

export interface StockPurchase {
  readonly movementId: string;
  readonly storeId: string;
  readonly recordedAt: Date;
  readonly cost: number;
  readonly item: LedgerItem;
}

export interface StockPurchaseCorrection {
  readonly movementId: string;
  readonly entryId: string;
  readonly entryRecordedAt: Date;
  readonly storeId: string;
  readonly recordedAt: Date;
  readonly amount: number;
  readonly item: LedgerItem;
}

export const stockKeyOf = (movementId: string): string => `stock:${movementId}`;

const PURCHASE_REASON: StockMovementRecordedPayload['reason'] = 'received';

export function purchaseOf(movement: HeardMovement): StockPurchase | null {
  const { movementId, storeId, itemType, itemId, itemName, quantity, unitCost, recordedAt } = movement;
  const { reason, direction, bucket, isAlreadyPaid } = movement;
  if (isAlreadyPaid) return null;
  if (reason !== PURCHASE_REASON || direction !== 'in' || bucket !== 'shelf' || unitCost === null) return null;
  const cost = quantity * unitCost;
  if (cost === 0) return null;
  const item = { itemType, itemId, itemName, quantity };
  return { movementId, storeId, recordedAt: new Date(recordedAt), cost, item };
}

export function correctionOf(movement: HeardMovement): StockPurchaseCorrection | null {
  const { movementId, storeId, itemType, itemId, itemName, unitCost, corrects, recordedAt } = movement;
  if (corrects === null || corrects.isAlreadyPaid || unitCost === null || unitCost === 0) return null;
  return {
    movementId,
    entryId: corrects.movementId,
    entryRecordedAt: new Date(corrects.recordedAt),
    storeId,
    recordedAt: new Date(recordedAt),
    amount: -corrects.units * unitCost,
    item: { itemType, itemId, itemName, quantity: Math.abs(corrects.units) },
  };
}

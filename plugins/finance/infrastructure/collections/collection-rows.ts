import type { Collection, NewCollection } from '../../domain/collections/collection';
import { periodOf } from '../../domain/collections/coverage';
import type { StandingCoverage } from '../../domain/ports/collections.port';
import type { CarrierCollectionDifferenceEntity } from './carrier-collection-difference.entity';
import type { CarrierCollectionOrderEntity } from './carrier-collection-order.entity';
import type { CarrierCollectionEntity } from './carrier-collection.entity';

const textOf = (id: number | null): string | null => (id === null ? null : String(id));

export const collectionRowOf = (id: string, collection: NewCollection) => ({
  id,
  carrierAccountId: collection.carrierAccountId,
  walletId: collection.walletId,
  coveredAmount: String(collection.coveredAmount),
  charges: String(collection.charges),
  expectedAmount: String(collection.expectedAmount),
  receivedAmount: String(collection.receivedAmount),
  difference: String(collection.difference),
  orderCount: collection.orders.length,
  ...periodOf(collection.orders),
  isOpeningBalance: collection.isOpeningBalance,
  note: collection.note,
  actorId: collection.actorId,
  occurredAt: collection.occurredAt,
  createdAt: collection.createdAt,
});

export const collectionOf = (
  row: CarrierCollectionEntity,
  lines: readonly CarrierCollectionDifferenceEntity[],
): Collection => ({
  id: row.id,
  carrierAccountId: row.carrierAccountId,
  walletId: row.walletId,
  coveredAmount: Number(row.coveredAmount),
  charges: Number(row.charges),
  expectedAmount: Number(row.expectedAmount),
  receivedAmount: Number(row.receivedAmount),
  difference: Number(row.difference),
  lines: lines
    .filter(({ collectionId }) => collectionId === row.id)
    .map(({ category, amount }) => ({ category, amount: Number(amount) })),
  orderCount: row.orderCount,
  startDate: row.startDate,
  endDate: row.endDate,
  isOpeningBalance: row.isOpeningBalance,
  note: row.note,
  actorId: textOf(row.actorId),
  occurredAt: row.occurredAt,
  createdAt: row.createdAt,
  undoneAt: row.undoneAt,
  undoneById: textOf(row.undoneById),
  undoNote: row.undoNote,
});

export const coverageOf = (row: CarrierCollectionOrderEntity): StandingCoverage => ({
  id: row.id,
  collectionId: row.collectionId,
  storeId: String(row.storeId),
  amount: Number(row.amount),
  isUnpaid: row.isUnpaid,
});

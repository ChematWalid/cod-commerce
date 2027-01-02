import type { CollectionView } from '@cod/shared';
import type { Collection } from '../../domain/collections/collection';
import { differenceKindOf } from '../../domain/collections/difference';

const isoOf = (at: Date | null): string | null => at?.toISOString() ?? null;

export const collectionView = ({ lines, ...collection }: Collection): CollectionView => ({
  ...collection,
  differences: lines,
  differenceCategory: differenceKindOf(lines),
  startDate: isoOf(collection.startDate),
  endDate: isoOf(collection.endDate),
  occurredAt: collection.occurredAt.toISOString(),
  createdAt: collection.createdAt.toISOString(),
  undoneAt: isoOf(collection.undoneAt),
});

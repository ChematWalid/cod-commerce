import type { TenantScope } from '@cod/shared';
import { isMovedToOption } from '../domain/option-move';
import type { HistoryEntry, StockHistory } from '../domain/ports/stock-reads.port';

export async function otherOptions(
  history: Pick<StockHistory, 'sidesOf'>,
  scope: TenantScope,
  entries: readonly HistoryEntry[],
): Promise<ReadonlyMap<string, string>> {
  const moved = entries.filter(isMovedToOption);
  const sides = await history.sidesOf(scope, moved);
  return new Map(
    moved.flatMap(({ id, transferId, direction }) => {
      const other = sides.find((side) => side.transferId === transferId && side.direction !== direction);
      return other === undefined ? [] : [[id, other.itemName] as const];
    }),
  );
}

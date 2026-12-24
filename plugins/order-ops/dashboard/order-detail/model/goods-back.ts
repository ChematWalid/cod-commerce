import type { ReturnableItem, ReturnableStatus } from '@cod/shared';
import type { PickLine, Picks } from './line-picks';

/** The lines that still have units to give back. */
export const goodsBackLinesOf = (items: readonly ReturnableItem[]): PickLine[] =>
  items
    .filter(({ left }) => left > 0)
    .map(({ itemId, label, left }) => ({ itemId, label, max: left, unitPrice: null }));

/** What the form starts with: nothing, or the goods a refused exchange was to bring back. */
export const suggestedPicksOf = (items: readonly ReturnableItem[]): Picks =>
  Object.fromEntries(items.filter(({ suggested }) => suggested > 0).map((item) => [item.itemId, item.suggested]));

/** Every unit left: what the server takes for an order that came back itself. */
export const everyUnitOf = (lines: readonly PickLine[]): Picks =>
  Object.fromEntries(lines.map(({ itemId, max }) => [itemId, max]));

const STATUS_IDS: Readonly<Record<ReturnableStatus, string | null>> = {
  ok: null,
  'not-delivered': 'order-ops.returns-not-delivered',
  'in-progress': 'order-ops.returns-in-progress',
  'nothing-left': 'order-ops.goods-back-nothing-left',
};

/** Why nothing can come back now; null when something can. */
export const goodsBackStatusId = (status: ReturnableStatus): string | null => STATUS_IDS[status];

import { type ReturnableItem, type ReturnableOrderView, type ReturnableStatus, returnedUnitIdOf } from '@cod/shared';
import type { PickLine, Picks } from './line-picks';

/** The lines that still have units to give back. */
export const goodsBackLinesOf = (items: readonly ReturnableItem[]): PickLine[] =>
  items
    .filter(({ left }) => left > 0)
    .map((item) => {
      const { itemId, componentId, pack, label, left } = item;
      return { id: returnedUnitIdOf(item), itemId, componentId, pack, label, max: left, unitPrice: null };
    });

/** What the form starts with: nothing, or the goods a refused exchange was to bring back. */
export const suggestedPicksOf = (items: readonly ReturnableItem[]): Picks =>
  Object.fromEntries(
    items.filter(({ suggested }) => suggested > 0).map((item) => [returnedUnitIdOf(item), item.suggested]),
  );

/** The units the form holds: what staff touched, or the server's own answer, which stands when it takes all. */
export const picksOf = (view: ReturnableOrderView | undefined, touched: Picks | null): Picks =>
  (view?.takesAll === true ? null : touched) ?? suggestedPicksOf(view?.items ?? []);

const STATUS_IDS: Readonly<Record<ReturnableStatus, string | null>> = {
  ok: null,
  'not-delivered': 'order-ops.returns-not-delivered',
  'in-progress': 'order-ops.returns-in-progress',
  'nothing-left': 'order-ops.goods-back-nothing-left',
};

/** Why nothing can come back now; null when something can. */
export const goodsBackStatusId = (status: ReturnableStatus): string | null => STATUS_IDS[status];

import { useState } from 'react';
import {
  emptySelection,
  type OrderSelection,
  pageSelectionState,
  selectedOn,
  selectionWithin,
  toggleOrder,
  togglePage,
} from '../model/order-selection';
import type { RowSelection } from '../components/selection-cells';

/**
 * The orders ticked on the page shown, cleared when the page, the filters or the store change (`listKey`). The clear is
 * written to state, not only hidden, so going back to an earlier list never brings old ticks back.
 */
export function useOrderSelection(listKey: string, pageIds: readonly string[]) {
  const [stored, setStored] = useState<OrderSelection>(() => emptySelection(listKey));
  const selection = selectionWithin(stored, listKey);
  // React's "adjust state when a prop changes": the render re-runs at once with the cleared selection.
  if (selection !== stored) setStored(selection);
  const change = (next: (current: OrderSelection) => OrderSelection): void => {
    setStored((current) => next(selectionWithin(current, listKey)));
  };
  const ids = selectedOn(selection, pageIds);
  const rowSelection: RowSelection = {
    ids: new Set(ids),
    pageState: pageSelectionState(selection, pageIds),
    onToggle: (id, on) => {
      change((current) => toggleOrder(current, id, on));
    },
    onTogglePage: (on) => {
      change((current) => togglePage(current, pageIds, on));
    },
  };
  return {
    /** The ticked orders that are still on the page. */
    ids,
    rowSelection,
    /** Keeps only `keep` ticked: after a bulk change, the orders it refused. */
    keepOnly: (keep: readonly string[]): void => {
      change((current) => ({ ...current, ids: keep }));
    },
    clear: (): void => {
      change((current) => ({ ...current, ids: [] }));
    },
  };
}

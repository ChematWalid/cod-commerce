/** How much of the page shown is ticked, for the header checkbox. */
export type PageSelectionState = 'all' | 'some' | 'none';

/**
 * The orders ticked on the list and the list they were ticked on (`listKey`: the store and the whole URL state, the
 * page cursor included). A selection belongs to one page: a new tab, filter, search, page or store starts it empty.
 */
export interface OrderSelection {
  readonly listKey: string;
  readonly ids: readonly string[];
}

/** Nothing ticked on the list `listKey`. */
export const emptySelection = (listKey: string): OrderSelection => ({ listKey, ids: [] });

/** `selection` while it belongs to the list shown, else an empty selection of that list. */
export const selectionWithin = (selection: OrderSelection, listKey: string): OrderSelection =>
  selection.listKey === listKey ? selection : emptySelection(listKey);

/** Ticks or unticks one order; an order is listed once, in the order ticked. */
export function toggleOrder(selection: OrderSelection, id: string, on: boolean): OrderSelection {
  const without = selection.ids.filter((held) => held !== id);
  return { ...selection, ids: on ? [...without, id] : without };
}

/** Ticks every order of the page shown, or unticks them all. */
export const togglePage = (selection: OrderSelection, pageIds: readonly string[], on: boolean): OrderSelection => ({
  ...selection,
  ids: on ? [...pageIds] : [],
});

/** Whether every, some or none of the page's orders are ticked; an empty page counts as none. */
export function pageSelectionState(selection: OrderSelection, pageIds: readonly string[]): PageSelectionState {
  const held = new Set(selection.ids);
  const ticked = pageIds.filter((id) => held.has(id)).length;
  if (ticked === 0) return 'none';
  return ticked === pageIds.length ? 'all' : 'some';
}

/** The ticked orders that are still on the page (a refetch can drop one), in page order. */
export function selectedOn(selection: OrderSelection, pageIds: readonly string[]): readonly string[] {
  const held = new Set(selection.ids);
  return pageIds.filter((id) => held.has(id));
}

import type { HeldOrderView } from '@cod/shared';

/** How much of the shown rows are ticked. */
export type SelectionState = 'none' | 'some' | 'all';

/** The most orders a bulk action takes: one loaded page, so a tick never reaches rows the reader has not seen. */
export const BULK_MAX = 100;

export const NO_SELECTION: ReadonlySet<string> = new Set();

/** The ticked orders among the shown ones: a tick on a row that has since gone (discarded, placed) counts for nothing. */
export const selectedOf = (orders: readonly HeldOrderView[], ticked: ReadonlySet<string>): readonly HeldOrderView[] =>
  orders.filter(({ id }) => ticked.has(id));

export function selectionStateOf(orders: readonly HeldOrderView[], ticked: ReadonlySet<string>): SelectionState {
  const count = selectedOf(orders, ticked).length;
  if (count === 0) return 'none';
  return count === orders.length ? 'all' : 'some';
}

/** `ticked` with the order `id` on or off; a tick past {@link BULK_MAX} is not taken (the count line says so). */
export function withToggled(ticked: ReadonlySet<string>, id: string, on: boolean): ReadonlySet<string> {
  if (on && ticked.size >= BULK_MAX) return ticked;
  const next = new Set(ticked);
  if (on) next.add(id);
  else next.delete(id);
  return next;
}

/** Every shown order ticked, or none. */
export const withAll = (orders: readonly HeldOrderView[], on: boolean): ReadonlySet<string> =>
  on ? new Set(orders.slice(0, BULK_MAX).map(({ id }) => id)) : NO_SELECTION;

/** The distinct devices of the orders, each once; an order without a known device adds none. */
export const deviceKeysOf = (orders: readonly HeldOrderView[]): readonly string[] => [
  ...new Set(orders.flatMap(({ device }) => (device === null ? [] : [device.key]))),
];

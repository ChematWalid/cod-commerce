import type { ExchangeOutcome, GoodsPlace, ReturnKind, ReturnState } from '@cod/shared';
import { RETURNS_IN_PROGRESS, RETURNS_WITHOUT_UNITS } from './constants';
import type { ChosenUnits } from './units';

/**
 * Whether staff may cancel a return (R2, R18): while open, one they opened themselves, or an undelivered parcel's whose
 * goods the buyer has. `place` is where the goods of the return's own order are.
 */
export const isCancellable = (
  { kind, state }: { readonly kind: ReturnKind; readonly state: ReturnState },
  place: GoodsPlace,
): boolean => state === 'open' && (kind === 'after-delivery' || (kind === 'undelivered' && place === 'delivered'));

/** What a planned return becomes once its exchange ended (D5322). */
export const PLANNED_BECOMES: Readonly<Record<ExchangeOutcome, ReturnState>> = {
  pending: 'planned',
  delivered: 'open',
  void: 'void',
};

/** Whether the return holds its order: no other may be opened beside it (D5301), unless it is of refused units (D6609). */
export const isInProgress = ({ kind, state }: { readonly kind: ReturnKind; readonly state: ReturnState }): boolean =>
  kind !== 'refused' && RETURNS_IN_PROGRESS.includes(state);

export const holdsUnits = ({ state }: { readonly state: ReturnState }): boolean =>
  !RETURNS_WITHOUT_UNITS.includes(state);

export const returnOfExchange = <T extends { readonly state: ReturnState; readonly exchangeOrderId: string | null }>(
  returns: readonly T[],
  exchangeOrderId: string,
): T | undefined => returns.find((record) => record.exchangeOrderId === exchangeOrderId && record.state !== 'reversed');

/** A return as the suggestion reads it. */
interface PastReturn {
  readonly kind: ReturnKind;
  readonly state: ReturnState;
  readonly exchangeOrderId: string | null;
  readonly items: readonly ChosenUnits[];
}

/**
 * The order's last return, when it was planned for an exchange that did not happen: if that exchange was refused, its
 * goods may have come back anyway (D5323). A return opened by mistake and cancelled does not count as later.
 */
export function lastFailedExchangeOf<T extends PastReturn>(returns: readonly T[]): T | undefined {
  const last = returns.findLast(
    (record) => record.kind !== 'refused' && (record.kind === 'exchange' || holdsUnits(record)),
  );
  return last?.kind === 'exchange' && last.state === 'void' ? last : undefined;
}

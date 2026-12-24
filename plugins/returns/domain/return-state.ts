import type { CodOrderState, ExchangeOutcome, ReturnKind, ReturnState } from '@cod/shared';
import { RETURNS_IN_PROGRESS } from './constants';
import type { ChosenUnits } from './units';

/** Where an order's goods are: with the merchant's side, with the buyer, or on their way. */
export type GoodsPlace = 'back' | 'delivered' | 'away';

/** The facts that place an order's goods. */
export interface GoodsFacts {
  readonly status: CodOrderState;
  readonly deliveredAt: Date | null;
  readonly returnedAt: Date | null;
}

/** Where the order's goods are. What the parcel did wins over the status, which staff may have moved by hand (R18). */
export function goodsPlaceOf({ status, deliveredAt, returnedAt }: GoodsFacts): GoodsPlace {
  if (returnedAt !== null) return 'back';
  if (deliveredAt !== null) return 'delivered';
  if (status === 'Returned') return 'back';
  return status === 'Delivered' ? 'delivered' : 'away';
}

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

/** Whether the return holds its order: no other may be opened beside it (D5301). */
export const isInProgress = ({ state }: { readonly state: ReturnState }): boolean =>
  RETURNS_IN_PROGRESS.includes(state);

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
  const last = returns.findLast(({ kind, state }) => kind === 'exchange' || state !== 'void');
  return last?.kind === 'exchange' && last.state === 'void' ? last : undefined;
}

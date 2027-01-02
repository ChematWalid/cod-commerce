import type { CodOrderState, OrderActorKind } from '@cod/shared';
import type { EditKind } from '../signals/classify';
import type { NO_PRICE_TODAY } from '../signals/constants';

/** The injection token of the order-ops signals. */
export const ORDER_OPS_SIGNALS = Symbol('ORDER_OPS_SIGNALS');

/** Runs `work` in a span called `name`; the span ends with it, in error when it throws. */
export interface SpanRunner {
  traced<T>(name: string, work: () => Promise<T>, attributes?: Readonly<Record<string, string>>): Promise<T>;
}

export type RepriceDrift = number | typeof NO_PRICE_TODAY;

/** How an order edit ended. `drift` is null when the engine never priced it. */
export interface EditEnded {
  readonly outcome: string;
  readonly kinds: readonly EditKind[];
  readonly seconds: number;
  /** The absolute DZD between the stored total and today's price of the stored cart, when priced. */
  readonly drift: RepriceDrift | null;
  /** The edit is the agent's upsell Switch: only the quantity of a one-variant cart changed. */
  readonly upsellSwitch: boolean;
  readonly error?: unknown;
}

/** How a call ended: its outcome label, and the error behind a refusal or a failure. */
export interface CallEnded {
  readonly outcome: string;
  readonly error?: unknown;
}

/** Which dashboard flow placed an order. */
export type PlacementSource = 'create' | 'duplicate' | 'exchange';

/** The signals of the order edit, discounts, upsell and dashboard placements (P4.S3, issue 507). */
export interface OrderFlowSignals extends SpanRunner {
  editEnded(ended: EditEnded): void;
  discountEnded(op: 'add' | 'remove', ended: CallEnded): void;
  upsellOptionsEnded(ended: CallEnded): void;
  mergeEnded(ended: CallEnded): void;
  placementEnded(source: PlacementSource, ended: CallEnded, seconds: number): void;
}

/** One order move as the process hook records it. */
export interface MoveSignal {
  readonly from: CodOrderState;
  readonly to: CodOrderState;
  readonly actorKind: OrderActorKind;
  readonly firstConfirm: boolean;
  /** The reason group of a cancel (`none` when it had no reason), the action's source for a cancel. */
  readonly cancelGroup: string;
  readonly cancelSource: OrderActorKind;
}

/** What one pre-confirm check answered: `failed` is a check that threw. */
export type PreConfirmSignalResult = 'ok' | 'warn' | 'block' | 'failed';

/** The signals of the order moves and actions (P4.S1, issue 507). */
export interface OrderMoveSignals extends SpanRunner {
  moved(move: MoveSignal): void;
  /** A cancel gave back (`released`) or a restore took again (`retaken`) `offers` offer and `codes` code uses. */
  usesMoved(direction: 'released' | 'retaken', offers: number, codes: number): void;
  /** A restore was refused in the move's effects (D4969): `reason` is the refusal code, offer limit or stock. */
  restoreRefused(reason: string): void;
  preConfirmed(checkId: string, result: PreConfirmSignalResult): void;
  actionEnded(action: string, ok: boolean, seconds: number): void;
  /** Postgres rolled an action back on a lock conflict of SQLSTATE `code`, answered as the move conflict (#607). */
  dbConflicted(code: string): void;
}

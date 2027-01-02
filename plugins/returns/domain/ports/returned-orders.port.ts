import type {
  ArrivedFirst,
  CashFacts,
  PaidItem,
  PayoutState,
  PermissionKey,
  ReturnKind,
  SoldPack,
  TenantScope,
} from '@cod/shared';
import type { Failure } from '../errors';
import type { ReturnTotals } from '../split';
import type { OrderedUnit } from '../units';
import type { ReturnRecord } from './returns-store.port';

/** An order whose goods may come back. `id` is its public id. */
export interface ReturnedOrder extends CashFacts {
  readonly id: string;
  /** Vendure's id. */
  readonly orderId: string;
  readonly createdAt: Date;
  readonly storeId: string;
  readonly assigneeId: string | null;
  readonly exchangeOfOrderId: string | null;
  readonly shippingPrice: number;
  /** The end of the order's parcel; null without one. */
  readonly endId: string | null;
  /** What stands of a partial acceptance, or of cash on a parcel that came back; null for neither. */
  readonly acceptanceId: string | null;
  readonly acceptanceVersion: string | null;
  readonly payoutState: PayoutState | null;
  /** `label` is null unless the order was read with `names`, and for a variant deleted since. */
  readonly items: readonly (OrderedUnit & PaidItem & Readonly<{ label: string | null; pack: SoldPack | null }>)[];
}

/** Who acts: the stores where they hold the asked permission; on the `assigned` ones, only their own orders (D4117). */
export interface ReturnCaller {
  readonly scope: TenantScope;
  readonly storeIds: readonly string[];
  readonly assigned?: { readonly storeIds: readonly string[]; readonly administratorId: string };
}

/** The orders returns belong to. */
export interface ReturnedOrders<C> {
  /**
   * Runs `work` in one transaction as the caller of `ctx`, within the stores where they hold `permission` and
   * `orders.view`; with `also`, where they hold that key too.
   *
   * @throws {ReturnRefusalError} `NOT_FOUND` when there is none.
   */
  run<T>(
    ctx: C,
    permission: PermissionKey,
    work: (caller: ReturnCaller) => Promise<T>,
    also?: PermissionKey,
  ): Promise<T>;
  /**
   * The business's order `id` in one of `storeIds`, or null. With `lock` it stays locked until the transaction ends,
   * and its returns are read and written only then. Ask for `names` only to show them.
   */
  find(
    scope: TenantScope,
    storeIds: readonly string[],
    id: string,
    options?: { readonly lock?: boolean; readonly names?: boolean },
  ): Promise<ReturnedOrder | null>;
  /** Whether the business's order `id` of `storeId` exchanges another one: one small row, no lines. */
  isExchange(scope: TenantScope, storeId: string, id: string): Promise<boolean>;
  /** The stores where the caller of `ctx` holds `permission`. */
  storesWith(ctx: C, permission: PermissionKey): Promise<ReadonlySet<string>>;
  /** The administrator behind the request; null for a platform administrator with no profile. */
  actorOf(scope: TenantScope): Promise<number | null>;
}

/** The member who moved a return, and the units of one they processed. */
export interface StaffMove {
  readonly actorId: number | null;
  readonly units?: ReturnTotals;
}

export interface ChosenFirst {
  readonly variantId: string;
  readonly first: ArrivedFirst;
  readonly actorId: number | null;
}

/** Where a return's history is kept: ids, codes and counts only. */
export interface ReturnJournal {
  /** One row of the order's timeline: the return reached `record.state`, by a member or, without `staff`, by its parcel. */
  moved(scope: TenantScope, record: ReturnRecord, staff?: StaffMove): Promise<void>;
  /** One row of the business's activity log, for what a member asked. */
  asked(scope: TenantScope, record: ReturnRecord): Promise<void>;
  chosen(scope: TenantScope, record: ReturnRecord, choice: ChosenFirst): Promise<void>;
  /** One row on each of both orders: the exchange was delivered and its `record` could not reopen (R19). */
  conflicted(scope: TenantScope, record: ReturnRecord): Promise<void>;
  /** One row on each order of an exchange just placed, naming the other, and one of the activity log. */
  exchanged(scope: TenantScope, original: ReturnedOrder, exchangeOrderId: string): Promise<void>;
  exchangeFound(scope: TenantScope, original: ReturnedOrder, exchangeOrderId: string): Promise<void>;
}

/** Why an ended parcel opened no return: a fact that no retry changes. */
export type OpenSkipReason = 'not-found' | 'not-returned' | 'already-opened' | 'in-progress' | 'nothing-left';

/** A return that could not be opened: what would have opened, and why not. */
export type OpenFailure = Failure & {
  /** Absent when the request failed before the caller's business was known. */
  readonly businessId?: string | undefined;
  readonly codOrderId: string;
  /** `unknown`: a delivered parcel that failed before its order was known to be an exchange. */
  readonly kind: ReturnKind | 'unknown';
};

export interface OpenReturnSignals {
  openFailed(failure: OpenFailure): void;
  skipped(scope: TenantScope, codOrderId: string, reason: OpenSkipReason): void;
  /** Tells once, after the commit, that the exchange of `record` was delivered and its return could not reopen. */
  conflicted(scope: TenantScope, record: ReturnRecord): Promise<void>;
  reversed(scope: TenantScope, record: ReturnRecord): Promise<void>;
}

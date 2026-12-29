import type { ReturnKind, ReturnLine, ReturnState, TenantScope } from '@cod/shared';
import type { ArrivedLine, ExpectedUnits, RefusedMark, ReturnedUnits } from '../units';

/** One return and the units it expects. */
export interface ReturnRecord {
  readonly id: string;
  readonly storeId: string;
  /** The order whose goods come back: the original, for an exchange. */
  readonly codOrderId: string;
  readonly kind: ReturnKind;
  readonly state: ReturnState;
  readonly parcelId: string | null;
  readonly exchangeOrderId: string | null;
  readonly openedAt: Date | null;
  readonly openedById: number | null;
  readonly processedAt: Date | null;
  readonly conflictAt: Date | null;
  readonly items: readonly ReturnedUnits[];
}

/** A return to add. */
export type NewReturn = Omit<ReturnRecord, 'id' | 'processedAt' | 'conflictAt' | 'items'> & {
  readonly items: readonly ExpectedUnits[];
};

/** Who processed a return, when, and the parcel that brought it. */
export interface ProcessClaim {
  readonly parcelId: string | null;
  readonly at: Date;
  readonly actorId: number;
}

export interface ArrivedChoice {
  readonly returnId: string;
  readonly variantId: string;
  readonly isPaidFirst: boolean;
}

/** The business's returns, in the caller's transaction. Whoever writes holds the lock of the return's order (D5301). */
export interface ReturnsStore {
  /** Return `id`, or null when the business has none. */
  find(scope: TenantScope, id: string): Promise<ReturnRecord | null>;
  /** Every return of the order, oldest first. */
  ofOrder(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRecord[]>;
  ofExchange(scope: TenantScope, exchangeOrderId: string): Promise<readonly ReturnRecord[]>;
  insert(scope: TenantScope, draft: NewReturn): Promise<ReturnRecord>;
  /** Changes return `id` while it is `from`; false, writing nothing, when it is not. */
  change(
    scope: TenantScope,
    id: string,
    from: ReturnState,
    patch: Partial<Pick<ReturnRecord, 'state' | 'parcelId' | 'openedAt' | 'conflictAt'>>,
  ): Promise<boolean>;
  /** Turns return `id` from open to processed; false, writing nothing, when it is not open. */
  claim(scope: TenantScope, id: string, claim: ProcessClaim): Promise<boolean>;
  /** Writes how many units of a return were refused ones; a changed count forgets which kind staff said arrived first. */
  markRefused(scope: TenantScope, mark: RefusedMark): Promise<void>;
  /** Forgets every refused unit marked on the returns of the order, and which kind staff said arrived first. */
  clearRefused(scope: TenantScope, codOrderId: string): Promise<void>;
  linesOf(scope: TenantScope, returnId: string): Promise<readonly ArrivedLine[]>;
  choose(scope: TenantScope, choice: ArrivedChoice): Promise<void>;
  /** Writes where the units of each variant of `record` went, in the transaction that claimed it. */
  addLines(scope: TenantScope, record: ReturnRecord, lines: readonly ReturnLine[]): Promise<void>;
}

import type { ContradictedReturn, PermissionKey, TenantScope, UndoneReturn } from '@cod/shared';
import type { Failure } from '../errors';
import type { ReturnCaller, ReturnedOrder } from './returned-orders.port';

/** A member who may record or correct what buyers kept, on the stores where they hold either key. */
export interface AcceptanceMember {
  readonly caller: ReturnCaller;
  readonly may: (permission: PermissionKey, storeId: string) => boolean;
  /** Whether they may know that an order is in a collection (D6606). */
  readonly seesPayout: boolean;
}

export interface AcceptanceMembers<C> {
  /** Runs `work` in one transaction. @throws {ReturnRefusalError} `NOT_FOUND` for who holds neither key on any store. */
  run<T>(ctx: C, work: (member: AcceptanceMember) => Promise<T>): Promise<T>;
}

/** What stands on an order after a change; every unit kept whole is null in `kept`. */
export interface StandingAcceptance {
  readonly acceptanceId: string | null;
  readonly acceptanceVersion: string;
  readonly acceptedTotal: number | null;
  readonly returnedCash: number | null;
  readonly keptEverything: boolean;
  readonly units: readonly {
    readonly itemId: string;
    readonly componentId: string | null;
    readonly acceptedQuantity: number | null;
  }[];
}

export interface AcceptedOrders {
  write(tx: TenantScope, codOrderId: string, standing: StandingAcceptance): Promise<void>;
}

/** The parcels of an order, for what it means that one may still arrive (D6624). */
export interface AcceptedParcels {
  mayStillArrive(scope: TenantScope, codOrderId: string): Promise<boolean>;
  takenOf(scope: TenantScope, codOrderId: string): Promise<string | null>;
  /** Gives the end of the order's parcel its id, when it was recorded before ends had one; locks the order. */
  nameEnd(tx: TenantScope, codOrderId: string): Promise<void>;
}

export type AcceptanceAction = 'record' | 'correct' | 'undo';

export interface AcceptanceChange {
  readonly action: AcceptanceAction;
  readonly changeId: string;
  readonly order: ReturnedOrder;
  readonly standing: Omit<StandingAcceptance, 'units'>;
  readonly refusedUnits: number;
  readonly actorId: number | null;
  readonly at: Date;
}

export interface AcceptanceJournal {
  accepted(tx: TenantScope, change: AcceptanceChange): Promise<void>;
}

export interface AcceptanceFacts extends Pick<AcceptanceChange, 'changeId' | 'at'> {
  readonly order: Pick<ReturnedOrder, 'id' | 'orderId' | 'storeId'>;
  readonly standing: Pick<StandingAcceptance, 'acceptanceId'>;
}

export interface AcceptanceEvents {
  accepted(tx: TenantScope, facts: AcceptanceFacts): Promise<void>;
}

export interface UndoneStockPreview {
  of(tx: TenantScope, storeId: string, returns: readonly UndoneReturn[]): Promise<readonly ContradictedReturn[]>;
}

export type AcceptanceEnd =
  | { readonly outcome: 'ok' | 'unchanged'; readonly acceptanceId: string | null; readonly refusedUnits: number }
  | Failure;

export interface AcceptanceSignals<C> {
  accepting<T>(work: () => Promise<T>): Promise<T>;
  /** Runs once per request, after its commit or rollback. */
  acceptanceEnded(ctx: C, codOrderId: string, action: AcceptanceAction, end: AcceptanceEnd): void;
}

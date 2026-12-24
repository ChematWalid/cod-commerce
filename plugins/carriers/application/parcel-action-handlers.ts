import type { ParcelActionKind, TenantScope } from '@cod/shared';
import type { ParcelActionEnd, ParcelActionOutcomes } from '../domain/parcel-action';

/** The carrier's answer for one parcel, to be applied. */
export interface ParcelActionAnswer<K extends ParcelActionKind> {
  readonly parcelId: string;
  readonly outcome: ParcelActionOutcomes[K];
  /** The administrator who asked; null for a superadmin. */
  readonly requestedById: string | null;
  readonly createdAt: Date;
}

/** What one kind of action means for the order; tracking owns these rules (P5.S2). */
export interface ParcelActionHandler<K extends ParcelActionKind> {
  /**
   * Asked by the worker just before the carrier is: null when the parcel may still be acted on, else how its action
   * ends without a call. The action itself is open while this runs.
   */
  check(scope: TenantScope, parcelId: string): Promise<ParcelActionEnd | null>;
  /**
   * Applies the answer inside `scope`'s transaction, one per parcel, taking its locks in `ORDER_LOCK_ORDER`; the action
   * row comes last. It runs again when it throws, and all it wrote is undone, so it calls nothing outside the database.
   */
  settle(scope: TenantScope, answer: ParcelActionAnswer<K>): Promise<ParcelActionEnd>;
}

/** The rules of each kind of action, registered in `onModuleInit`. */
export class ParcelActionHandlers {
  private readonly handlers = new Map<ParcelActionKind, ParcelActionHandler<ParcelActionKind>>();

  /** @throws when the kind has a handler already. */
  register<K extends ParcelActionKind>(kind: K, handler: ParcelActionHandler<K>): void {
    if (this.handlers.has(kind)) throw new Error(`Parcel action "${kind}" has a handler already`);
    this.handlers.set(kind, handler);
  }

  /** @throws when no plugin registered one. */
  of(kind: ParcelActionKind): ParcelActionHandler<ParcelActionKind> {
    const handler = this.handlers.get(kind);
    if (handler === undefined) throw new Error(`Parcel action "${kind}" has no handler`);
    return handler;
  }
}

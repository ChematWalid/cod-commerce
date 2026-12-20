import type { TenantScope } from '@cod/shared';
import type {
  ActingAdministratorPort,
  NewOrderComment,
  OrderCommentKey,
  OrderCommentRow,
  OrderCommentStore,
} from '../../domain/ports/order-comment-store.port';
import type {
  MergedOrderLookup,
  NewOrderEvent,
  OrderEventQuery,
  OrderEventRow,
  OrderEventStore,
} from '../../domain/ports/order-event-store.port';

interface Kept<T> {
  readonly businessId: string;
  readonly row: T;
  deletedAt: Date | null;
}

/** The comment and timeline stores in memory, per business, with administrator 7 as every comment's author. */
export class InMemoryNotes implements OrderCommentStore, OrderEventStore, ActingAdministratorPort, MergedOrderLookup {
  readonly comments: Kept<OrderCommentRow>[] = [];
  readonly events: Kept<OrderEventRow>[] = [];
  private lastId = 5000;

  idOf(): Promise<number> {
    return Promise.resolve(7);
  }

  list(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<readonly OrderCommentRow[]> {
    const live = this.comments.filter(
      (kept) =>
        kept.businessId === scope.businessId &&
        kept.deletedAt === null &&
        kept.row.codOrderId === codOrderId &&
        storeIds.includes(kept.row.storeId),
    );
    return Promise.resolve(live.map((kept) => kept.row));
  }

  countOf(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<number> {
    const all = this.comments.filter(
      ({ businessId, row }) =>
        businessId === scope.businessId && row.codOrderId === codOrderId && storeIds.includes(row.storeId),
    );
    return Promise.resolve(all.length);
  }

  insert(scope: TenantScope, comment: NewOrderComment): Promise<string> {
    const id = this.nextId();
    this.comments.push({ businessId: scope.businessId, row: { ...comment, id }, deletedAt: null });
    return Promise.resolve(id);
  }

  async softDelete(scope: TenantScope, storeIds: readonly string[], key: OrderCommentKey, at: Date) {
    const live = await this.list(scope, storeIds, key.codOrderId);
    const kept = this.comments.find((candidate) => candidate.row.id === key.id && live.includes(candidate.row));
    if (kept === undefined) return false;
    kept.deletedAt = at;
    return true;
  }

  append(scope: TenantScope, event: NewOrderEvent): Promise<void> {
    this.events.push({ businessId: scope.businessId, row: { ...event, id: this.nextId() }, deletedAt: null });
    return Promise.resolve();
  }

  listOf(
    scope: TenantScope,
    storeIds: readonly string[],
    codOrderId: string,
    { limit, kind }: OrderEventQuery,
  ): Promise<readonly OrderEventRow[]> {
    const rows = this.events
      .filter(({ businessId, row }) => businessId === scope.businessId && row.codOrderId === codOrderId)
      .map((kept) => kept.row)
      .filter((row) => storeIds.includes(row.storeId) && (kind === undefined || row.kind === kind))
      .sort((left, right) => left.occurredAt.getTime() - right.occurredAt.getTime());
    return Promise.resolve(rows.slice(-limit));
  }

  isMergedAway(scope: TenantScope, codOrderId: string): Promise<boolean> {
    const linked = this.events.some(
      ({ businessId, row }) =>
        businessId === scope.businessId && row.codOrderId === codOrderId && row.payload?.['mergedInto'] !== undefined,
    );
    return Promise.resolve(linked);
  }

  private nextId(): string {
    this.lastId += 1;
    return String(this.lastId);
  }
}

import type { TenantScope } from '@cod/shared';
import { DEFAULT_ORDER_SETTINGS } from '../../domain/constants';
import { NameTakenError } from '../../domain/errors';
import type {
  CancelReasonPatch,
  CancelReasonRow,
  CancelReasonStore,
  NewCancelReason,
} from '../../domain/ports/cancel-reason-store.port';
import type { CancelReasonUsagePort } from '../../domain/ports/cancel-reason-usage.port';
import type {
  CustomStatusPatch,
  CustomStatusRow,
  CustomStatusStore,
  NewCustomStatus,
} from '../../domain/ports/custom-status-store.port';
import type { OrderSettingsRow, OrderSettingsStore } from '../../domain/ports/order-settings-store.port';
import type { SettingsActivity, SettingsActivityPort } from '../../domain/ports/settings-activity.port';

/** Rows per business, with the store's unique-name rule; ids count up from 1. */
class InMemoryRows<Row extends { id: string; name: string }> {
  private readonly rows = new Map<string, Row[]>();
  private lastId = 0;

  constructor(private readonly sameName: (a: Row, b: Row) => boolean) {}

  all(scope: TenantScope): Row[] {
    return this.rows.get(scope.businessId) ?? [];
  }

  insert(scope: TenantScope, row: Omit<Row, 'id'>): string {
    this.lastId += 1;
    const created = { ...row, id: String(this.lastId) } as Row;
    this.assertFree(scope, created);
    this.rows.set(scope.businessId, [...this.all(scope), created]);
    return created.id;
  }

  update(scope: TenantScope, id: string, patch: Partial<Row>): boolean {
    const current = this.all(scope).find((row) => row.id === id);
    if (current === undefined) return false;
    const updated = { ...current, ...patch };
    this.assertFree(scope, updated);
    this.rows.set(
      scope.businessId,
      this.all(scope).map((row) => (row.id === id ? updated : row)),
    );
    return true;
  }

  private assertFree(scope: TenantScope, row: Row): void {
    if (this.all(scope).some((other) => other.id !== row.id && this.sameName(other, row))) throw new NameTakenError();
  }
}

/** {@link CancelReasonStore} in memory. */
export class InMemoryCancelReasonStore implements CancelReasonStore {
  readonly rows = new InMemoryRows<CancelReasonRow>((a, b) => a.name === b.name);

  list(scope: TenantScope): Promise<readonly CancelReasonRow[]> {
    const sorted = [...this.rows.all(scope)].sort((a, b) => a.sortOrder - b.sortOrder || Number(a.id) - Number(b.id));
    return Promise.resolve(sorted);
  }

  find(scope: TenantScope, id: string): Promise<CancelReasonRow | null> {
    return Promise.resolve(this.rows.all(scope).find((row) => row.id === id) ?? null);
  }

  insert(scope: TenantScope, reason: NewCancelReason): Promise<string> {
    return Promise.resolve(this.rows.insert(scope, { ...reason, archived: false }));
  }

  update(scope: TenantScope, id: string, patch: CancelReasonPatch): Promise<boolean> {
    return Promise.resolve(this.rows.update(scope, id, patch));
  }
}

/** {@link CustomStatusStore} in memory. */
export class InMemoryCustomStatusStore implements CustomStatusStore {
  readonly rows = new InMemoryRows<CustomStatusRow>((a, b) => a.kind === b.kind && a.name === b.name);

  list(scope: TenantScope): Promise<readonly CustomStatusRow[]> {
    return Promise.resolve(this.rows.all(scope));
  }

  find(scope: TenantScope, id: string): Promise<CustomStatusRow | null> {
    return Promise.resolve(this.rows.all(scope).find((row) => row.id === id) ?? null);
  }

  insert(scope: TenantScope, status: NewCustomStatus): Promise<string> {
    return Promise.resolve(this.rows.insert(scope, status));
  }

  update(scope: TenantScope, id: string, patch: CustomStatusPatch): Promise<boolean> {
    return Promise.resolve(this.rows.update(scope, id, patch));
  }
}

/** {@link OrderSettingsStore} in memory; counts its saves. */
export class InMemoryOrderSettingsStore implements OrderSettingsStore {
  private readonly rows = new Map<string, OrderSettingsRow>();
  saves = 0;

  get(scope: TenantScope): Promise<OrderSettingsRow> {
    return Promise.resolve(this.rows.get(scope.businessId) ?? DEFAULT_ORDER_SETTINGS);
  }

  async save(scope: TenantScope, patch: Partial<OrderSettingsRow>): Promise<void> {
    this.saves += 1;
    this.rows.set(scope.businessId, { ...(await this.get(scope)), ...patch });
  }
}

/** {@link CancelReasonUsagePort} answering the counts it was given. */
export class FixedCancelReasonUsage implements CancelReasonUsagePort {
  counts = new Map<string, number>();
  askedStoreIds: readonly string[] = [];

  countByReason(_scope: TenantScope, storeIds: readonly string[]): Promise<ReadonlyMap<string, number>> {
    this.askedStoreIds = storeIds;
    return Promise.resolve(this.counts);
  }
}

/** {@link SettingsActivityPort} keeping what it was asked to record. */
export class RecordingSettingsActivity implements SettingsActivityPort {
  readonly recorded: SettingsActivity[] = [];

  record(_scope: TenantScope, activity: SettingsActivity): Promise<void> {
    this.recorded.push(activity);
    return Promise.resolve();
  }
}

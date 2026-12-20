import {
  ACTIVITY_ACTIONS,
  ACTIVITY_ENTITY_TYPES,
  type CancelReasonActivityDiff,
  type CancelReasonCreate,
  type CancelReasonPatch,
  SUGGESTED_CANCEL_REASONS,
  toSnowflake,
  type TenantScope,
} from '@cod/shared';
import { changedFieldsOf, pickFields } from '../domain/changed-fields';
import { CancelReasonUnknownError } from '../domain/errors';
import type { CancelReasonRow, CancelReasonStore } from '../domain/ports/cancel-reason-store.port';
import type { CancelReasonUsagePort } from '../domain/ports/cancel-reason-usage.port';
import type { OrderSettingsStore } from '../domain/ports/order-settings-store.port';
import type { SettingsActivityPort } from '../domain/ports/settings-activity.port';

/** A cancel reason as the settings screen lists it: with how many orders of the caller's stores record it. */
export interface CancelReasonView extends CancelReasonRow {
  readonly orderCount: number;
}

/** What the cancel reasons read and write through. */
export interface CancelReasonsPorts {
  readonly reasons: CancelReasonStore;
  readonly settings: OrderSettingsStore;
  readonly usage: CancelReasonUsagePort;
  readonly activity: SettingsActivityPort;
  readonly clock: () => Date;
}

/** The fields a patch may change, as the activity row names them; archiving is its own action. */
const EDITABLE_FIELDS = ['name', 'color', 'askForNote'] as const;

/** The action and summary of each write's activity row; the log's reader translates the action. */
const MOVES = {
  created: { action: ACTIVITY_ACTIONS.CANCEL_REASON_CREATED, summary: 'Cancel reason created' },
  updated: { action: ACTIVITY_ACTIONS.CANCEL_REASON_UPDATED, summary: 'Cancel reason updated' },
  archived: { action: ACTIVITY_ACTIONS.CANCEL_REASON_ARCHIVED, summary: 'Cancel reason archived' },
} as const;

const nextSortOrderOf = (rows: readonly CancelReasonRow[]): number =>
  rows.reduce((highest, row) => Math.max(highest, row.sortOrder + 1), 0);

/**
 * A business's cancel reasons (second-pass.md "Status settings"): business-wide rows, `storeId` null. Every write
 * records one activity row per reason in the caller's transaction (D4113).
 */
export class CancelReasonsService {
  constructor(private readonly ports: CancelReasonsPorts) {}

  /** Every reason of the business, archived ones too, each with its order count over `storeIds`. */
  async list(scope: TenantScope, storeIds: readonly string[]): Promise<CancelReasonView[]> {
    const rows = await this.ports.reasons.list(scope);
    const counts = await this.ports.usage.countByReason(scope, storeIds);
    return rows.map((row) => ({ ...row, orderCount: counts.get(row.id) ?? 0 }));
  }

  /** Adds a reason after the business's last one. @throws {NameTakenError} for a name the business uses. */
  async create(scope: TenantScope, input: CancelReasonCreate): Promise<CancelReasonRow> {
    const sortOrder = nextSortOrderOf(await this.ports.reasons.list(scope));
    return this.insert(scope, { ...input, sortOrder });
  }

  /**
   * Changes the fields `patch` sets; a patch that changes nothing writes nothing.
   *
   * @throws {CancelReasonUnknownError} for no such reason of the business.
   * @throws {NameTakenError} for a name the business uses.
   */
  async update(scope: TenantScope, id: string, patch: CancelReasonPatch): Promise<CancelReasonRow> {
    const current = await this.found(scope, id);
    const changedFields = changedFieldsOf(current, patch, EDITABLE_FIELDS);
    if (changedFields.length === 0) return current;
    await this.ports.reasons.update(scope, id, pickFields(patch, changedFields));
    const updated = { ...current, ...pickFields(patch, changedFields) };
    await this.record(scope, 'updated', { cancelReasonId: toSnowflake(id), name: updated.name, changedFields });
    return updated;
  }

  /**
   * Archives the reason: it stays on the orders that record it and is never chosen again. Always an archive, never a
   * delete, so no order loses its reason; archiving an archived reason writes nothing.
   *
   * @throws {CancelReasonUnknownError} for no such reason of the business.
   */
  async archive(scope: TenantScope, id: string): Promise<CancelReasonRow> {
    const current = await this.found(scope, id);
    if (current.archived) return current;
    await this.ports.reasons.update(scope, id, { archived: true });
    const changedFields = ['archived' as const];
    await this.record(scope, 'archived', { cancelReasonId: toSnowflake(id), name: current.name, changedFields });
    return { ...current, archived: true };
  }

  /**
   * "Use suggested reasons": adds the seven suggested reasons the first time, then answers the list. A later call, or
   * one that waited on a concurrent first call, adds nothing; a suggested name the business already has is skipped.
   *
   * @throws {OrderSettingsConflictError} when a concurrent first call made the business's settings row first: the
   * caller retries, and the retry finds the reasons seeded.
   */
  async seedSuggested(scope: TenantScope, storeIds: readonly string[]): Promise<CancelReasonView[]> {
    const settings = await this.ports.settings.get(scope);
    if (settings.suggestedSeededAt === null) await this.seed(scope);
    return this.list(scope, storeIds);
  }

  private async seed(scope: TenantScope): Promise<void> {
    // The save locks the business's settings row first: a concurrent seed waits here, then reads these reasons.
    await this.ports.settings.save(scope, { suggestedSeededAt: this.ports.clock() });
    const rows = await this.ports.reasons.list(scope);
    const taken = new Set(rows.map((row) => row.name));
    const missing = SUGGESTED_CANCEL_REASONS.filter((reason) => !taken.has(reason.name));
    const first = nextSortOrderOf(rows);
    // One after the other: the inserts share the caller's transaction, which runs one statement at a time.
    await missing.reduce<Promise<unknown>>(
      (previous, reason, index) => previous.then(() => this.insert(scope, { ...reason, sortOrder: first + index })),
      Promise.resolve(),
    );
  }

  private async insert(scope: TenantScope, reason: Omit<CancelReasonRow, 'id' | 'archived'>): Promise<CancelReasonRow> {
    const id = await this.ports.reasons.insert(scope, reason);
    const changedFields = [...EDITABLE_FIELDS];
    await this.record(scope, 'created', { cancelReasonId: toSnowflake(id), name: reason.name, changedFields });
    return { ...reason, id, archived: false };
  }

  private async found(scope: TenantScope, id: string): Promise<CancelReasonRow> {
    const row = await this.ports.reasons.find(scope, id);
    if (row === null) throw new CancelReasonUnknownError();
    return row;
  }

  private record(scope: TenantScope, move: keyof typeof MOVES, diff: CancelReasonActivityDiff): Promise<void> {
    const entityType = ACTIVITY_ENTITY_TYPES.CANCEL_REASON;
    return this.ports.activity.record(scope, { ...MOVES[move], entityType, diff });
  }
}

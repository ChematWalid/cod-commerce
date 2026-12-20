import { SUGGESTED_CANCEL_REASONS, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CancelReasonsService } from '../../application/cancel-reasons.service';
import { CancelReasonUnknownError, NameTakenError } from '../../domain/errors';
import {
  FixedCancelReasonUsage,
  InMemoryCancelReasonStore,
  InMemoryOrderSettingsStore,
  RecordingSettingsActivity,
} from '../fakes/in-memory-settings';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const NOW = new Date('2026-12-04T10:00:00Z');
const STORES = ['11', '12'];

describe('CancelReasonsService', () => {
  let reasons: InMemoryCancelReasonStore;
  let settings: InMemoryOrderSettingsStore;
  let usage: FixedCancelReasonUsage;
  let activity: RecordingSettingsActivity;
  let service: CancelReasonsService;

  beforeEach(() => {
    reasons = new InMemoryCancelReasonStore();
    settings = new InMemoryOrderSettingsStore();
    usage = new FixedCancelReasonUsage();
    activity = new RecordingSettingsActivity();
    service = new CancelReasonsService({ reasons, settings, usage, activity, clock: () => NOW });
  });

  it('adds a reason after the last one and records its creation', async () => {
    // Arrange
    await service.create(A, { name: 'first', color: 'red', askForNote: false });

    // Act
    const created = await service.create(A, { name: 'second', color: 'blue', askForNote: true });

    // Assert
    expect(created).toMatchObject({ name: 'second', sortOrder: 1, archived: false, askForNote: true });
    expect(activity.recorded[1]).toEqual({
      action: 'orders.cancel-reason.created',
      summary: 'Cancel reason created',
      entityType: 'cancel-reason',
      diff: { cancelReasonId: created.id, name: 'second', changedFields: ['name', 'color', 'askForNote'] },
    });
  });

  it('lists each reason with its order count over the given stores', async () => {
    // Arrange
    const used = await service.create(A, { name: 'used', color: 'red', askForNote: false });
    await service.create(A, { name: 'unused', color: 'red', askForNote: false });
    usage.counts.set(used.id, 3);

    // Act
    const listed = await service.list(A, STORES);

    // Assert
    expect(listed.map(({ name, orderCount }) => ({ name, orderCount }))).toEqual([
      { name: 'used', orderCount: 3 },
      { name: 'unused', orderCount: 0 },
    ]);
    expect(usage.askedStoreIds).toEqual(STORES);
  });

  it('records only the fields a patch changes, and nothing for a patch that changes nothing', async () => {
    // Arrange
    const reason = await service.create(A, { name: 'late', color: 'red', askForNote: false });

    // Act
    const updated = await service.update(A, reason.id, { name: 'late', color: 'teal' });
    const unchanged = await service.update(A, reason.id, { color: 'teal' });

    // Assert
    expect(updated.color).toBe('teal');
    expect(unchanged).toEqual(updated);
    expect(activity.recorded.map((row) => row.diff.changedFields)).toEqual([
      ['name', 'color', 'askForNote'],
      ['color'],
    ]);
  });

  it("refuses another business's reason as an unknown one", async () => {
    // Arrange
    const foreign = await service.create(B, { name: 'b', color: 'red', askForNote: false });

    // Act
    const update = service.update(A, foreign.id, { name: 'stolen' });
    const archive = service.archive(A, foreign.id);

    // Assert
    await expect(update).rejects.toBeInstanceOf(CancelReasonUnknownError);
    await expect(archive).rejects.toBeInstanceOf(CancelReasonUnknownError);
  });

  it('archives a reason once', async () => {
    // Arrange
    const reason = await service.create(A, { name: 'old', color: 'gray', askForNote: false });

    // Act
    const archived = await service.archive(A, reason.id);
    const again = await service.archive(A, reason.id);

    // Assert
    expect(archived.archived).toBe(true);
    expect(again.archived).toBe(true);
    expect(activity.recorded.map((row) => row.action)).toEqual([
      'orders.cancel-reason.created',
      'orders.cancel-reason.archived',
    ]);
  });

  it('answers name taken for a name the business uses', async () => {
    // Arrange
    await service.create(A, { name: 'twice', color: 'red', askForNote: false });

    // Act
    const second = service.create(A, { name: 'twice', color: 'blue', askForNote: false });

    // Assert
    await expect(second).rejects.toBeInstanceOf(NameTakenError);
  });

  it('seeds the seven suggested reasons once, in order', async () => {
    // Act
    const first = await service.seedSuggested(A, STORES);
    const second = await service.seedSuggested(A, STORES);

    // Assert
    expect(first.map((row) => row.name)).toEqual(SUGGESTED_CANCEL_REASONS.map((reason) => reason.name));
    expect(first.map((row) => row.sortOrder)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(second).toEqual(first);
    expect(activity.recorded).toHaveLength(SUGGESTED_CANCEL_REASONS.length);
    expect((await settings.get(A)).suggestedSeededAt).toEqual(NOW);
  });

  it('skips a suggested name the business already has and seeds after its reasons', async () => {
    // Arrange
    const other = SUGGESTED_CANCEL_REASONS[6]?.name ?? '';
    await service.create(A, { name: other, color: 'red', askForNote: false });

    // Act
    const seeded = await service.seedSuggested(A, STORES);

    // Assert
    expect(seeded).toHaveLength(SUGGESTED_CANCEL_REASONS.length);
    expect(seeded.filter((row) => row.name === other)).toHaveLength(1);
    expect(seeded[1]?.sortOrder).toBe(1);
  });
});

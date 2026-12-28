import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CustomStatusesService } from '../../application/custom-statuses.service';
import { OrderSettingsService } from '../../application/order-settings.service';
import { CustomStatusUnknownError, NameTakenError } from '../../domain/errors';
import {
  InMemoryCustomStatusStore,
  InMemoryOrderSettingsStore,
  RecordingSettingsActivity,
} from '../fakes/in-memory-settings';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const STATUS = { name: 'Called twice', description: '', color: 'amber', kind: 'order', isActive: true } as const;

describe('CustomStatusesService', () => {
  let activity: RecordingSettingsActivity;
  let service: CustomStatusesService;

  beforeEach(() => {
    activity = new RecordingSettingsActivity();
    service = new CustomStatusesService({ statuses: new InMemoryCustomStatusStore(), activity });
  });

  it('adds a status on no base state and records every field', async () => {
    // Act
    const created = await service.create(A, STATUS);

    // Assert
    expect(created).toMatchObject(STATUS);
    expect(activity.recorded).toEqual([
      {
        action: 'orders.custom-status.created',
        summary: 'Custom status created',
        entityType: 'custom-status',
        diff: {
          customStatusId: created.id,
          name: STATUS.name,
          changedFields: ['name', 'description', 'color', 'kind', 'isActive'],
        },
      },
    ]);
  });

  it('keeps one name per kind, and the same name for a label', async () => {
    // Arrange
    await service.create(A, STATUS);

    // Act
    const sameKind = service.create(A, STATUS);
    const label = await service.create(A, { ...STATUS, kind: 'label' });

    // Assert
    await expect(sameKind).rejects.toBeInstanceOf(NameTakenError);
    expect(label.kind).toBe('label');
    expect(await service.list(A)).toHaveLength(2);
    expect(await service.list(B)).toEqual([]);
  });

  it('records only the changed fields and refuses a foreign id', async () => {
    // Arrange
    const created = await service.create(A, STATUS);

    // Act
    const updated = await service.update(A, created.id, { isActive: false, color: 'amber' });
    const unchanged = await service.update(A, created.id, { isActive: false });
    const foreign = service.update(B, created.id, { name: 'stolen' });

    // Assert
    expect(updated.isActive).toBe(false);
    expect(unchanged).toEqual(updated);
    expect(activity.recorded.at(-1)?.diff.changedFields).toEqual(['isActive']);
    expect(activity.recorded).toHaveLength(2);
    await expect(foreign).rejects.toBeInstanceOf(CustomStatusUnknownError);
  });
});

describe('OrderSettingsService', () => {
  let settings: InMemoryOrderSettingsStore;
  let activity: RecordingSettingsActivity;
  let service: OrderSettingsService;

  beforeEach(() => {
    settings = new InMemoryOrderSettingsStore();
    activity = new RecordingSettingsActivity();
    service = new OrderSettingsService({ settings, activity });
  });

  it('answers the defaults before the first save', async () => {
    // Act
    const read = await service.get(A);

    // Assert
    expect(read).toEqual({ requireCancelReason: false, useLabelStatuses: false, carrierSilenceDays: null });
  });

  it('saves a change with its changed fields and writes nothing for the same settings', async () => {
    // Act
    const saved = await service.put(A, { requireCancelReason: true, useLabelStatuses: false });
    await service.put(A, { requireCancelReason: true, useLabelStatuses: false });

    // Assert
    expect(saved).toEqual({ requireCancelReason: true, useLabelStatuses: false, carrierSilenceDays: null });
    expect(await service.get(B)).toEqual({
      ...{ requireCancelReason: false, useLabelStatuses: false, carrierSilenceDays: null },
    });
    expect(settings.saves).toBe(1);
    expect(activity.recorded).toEqual([
      {
        action: 'orders.settings.updated',
        summary: 'Order settings updated',
        entityType: 'order-settings',
        diff: { changedFields: ['requireCancelReason'] },
      },
    ]);
  });
});

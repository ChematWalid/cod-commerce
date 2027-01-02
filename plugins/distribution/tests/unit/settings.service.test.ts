import { type AssignmentSettings, DISTRIBUTION_DEFAULTS, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsService } from '../../application/settings.service';
import { DISTRIBUTION_ERROR_CODES as C } from '../../domain/constants';
import { AssignmentSettingsInvalidError } from '../../domain/errors';
import type { DistributionActivity } from '../../domain/ports/distribution-activity.port';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };
const READ_AT = '2027-01-02T10:00:00.000Z';
const SAVED_AT = '2027-01-02T11:00:00.000Z';

describe('SettingsService', () => {
  let stored: AssignmentSettings | null | 'invalid';
  let saved: AssignmentSettings[];
  let activity: DistributionActivity[];
  let service: SettingsService;
  let locks: number;

  beforeEach(() => {
    stored = null;
    saved = [];
    locks = 0;
    activity = [];
    service = new SettingsService({
      settings: {
        find: () => {
          if (stored === 'invalid') return Promise.reject(new AssignmentSettingsInvalidError());
          return Promise.resolve(stored === null ? null : { settings: stored, turnPointer: '9', updatedAt: READ_AT });
        },
        save: (_scope, settings) => {
          saved.push(settings);
          return Promise.resolve(SAVED_AT);
        },
      },
      lock: {
        lockBusiness: () => {
          locks += 1;
          return Promise.resolve();
        },
      },
      activity: {
        record: (_scope, row) => {
          activity.push(row);
          return Promise.resolve();
        },
      },
    });
  });

  it('answers the defaults before the first save', async () => {
    // Act and assert
    expect(await service.get(SCOPE)).toEqual({ ...DISTRIBUTION_DEFAULTS, updatedAt: null });
  });

  it('saves a change and records the names of the changed fields only', async () => {
    // Act
    const answer = await service.put(SCOPE, { ...DISTRIBUTION_DEFAULTS, mode: 'evenly', reclaimMinutes: 30 }, null);

    // Assert
    expect(saved).toHaveLength(1);
    expect([answer.updatedAt, locks]).toEqual([SAVED_AT, 1]);
    expect(activity).toEqual([
      {
        action: 'orders.assignment-settings.updated',
        entityType: 'assignment-settings',
        summary: 'Order distribution settings updated',
        diff: { changedFields: ['mode', 'reclaimMinutes'] },
      },
    ]);
  });

  it('writes nothing for a save that changes nothing', async () => {
    // Arrange
    stored = { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' };

    // Act
    await service.put(SCOPE, { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' }, READ_AT);

    // Assert
    expect(saved).toEqual([]);
    expect(activity).toEqual([]);
  });

  it.each([
    ['saved since they were read', '2027-01-02T09:00:00.000Z'],
    ['first saved since they were read', null],
  ])('refuses settings %s, and writes nothing', async (_case, expectedUpdatedAt) => {
    stored = { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' };

    const late = service.put(SCOPE, { ...DISTRIBUTION_DEFAULTS, mode: 'evenly' }, expectedUpdatedAt);

    await expect(late).rejects.toMatchObject({ code: C.OUTDATED });
    expect([saved, activity]).toEqual([[], []]);
  });

  it('lets a save replace a stored row that no longer parses', async () => {
    // Arrange
    stored = 'invalid';

    // Act
    await service.put(SCOPE, DISTRIBUTION_DEFAULTS, null);

    // Assert
    expect(saved).toEqual([DISTRIBUTION_DEFAULTS]);
    expect(activity[0]?.diff).toEqual({ changedFields: ['mode', 'reclaimMinutes', 'maxHops', 'workingHours'] });
  });
});

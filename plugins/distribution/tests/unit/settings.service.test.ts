import { type AssignmentSettings, DISTRIBUTION_DEFAULTS, type TenantScope, toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { SettingsService } from '../../application/settings.service';
import { AssignmentSettingsInvalidError } from '../../domain/errors';
import type { DistributionActivity } from '../../domain/ports/distribution-activity.port';

const SCOPE: TenantScope = { businessId: toBusinessId('1') };

describe('SettingsService', () => {
  let stored: AssignmentSettings | null | 'invalid';
  let saved: AssignmentSettings[];
  let activity: DistributionActivity[];
  let service: SettingsService;

  beforeEach(() => {
    stored = null;
    saved = [];
    activity = [];
    service = new SettingsService({
      settings: {
        find: () => {
          if (stored === 'invalid') return Promise.reject(new AssignmentSettingsInvalidError());
          return Promise.resolve(stored === null ? null : { settings: stored, turnPointer: '9' });
        },
        save: (_scope, settings) => {
          saved.push(settings);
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
    expect(await service.get(SCOPE)).toEqual(DISTRIBUTION_DEFAULTS);
  });

  it('saves a change and records the names of the changed fields only', async () => {
    // Act
    await service.put(SCOPE, { ...DISTRIBUTION_DEFAULTS, mode: 'evenly', reclaimMinutes: 30 });

    // Assert
    expect(saved).toHaveLength(1);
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
    await service.put(SCOPE, { ...DISTRIBUTION_DEFAULTS, mode: 'in-turn' });

    // Assert
    expect(saved).toEqual([]);
    expect(activity).toEqual([]);
  });

  it('lets a save replace a stored row that no longer parses', async () => {
    // Arrange
    stored = 'invalid';

    // Act
    await service.put(SCOPE, DISTRIBUTION_DEFAULTS);

    // Assert
    expect(saved).toEqual([DISTRIBUTION_DEFAULTS]);
    expect(activity[0]?.diff).toEqual({ changedFields: ['mode', 'reclaimMinutes', 'maxHops', 'workingHours'] });
  });
});

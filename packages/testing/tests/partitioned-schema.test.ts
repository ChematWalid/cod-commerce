import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { withPartitionedSchemas } from '../src/partitioned-schema';

class Maintenance {
  readonly asked: string[] = [];
  maintain(now: Date): Promise<void> {
    this.asked.push(now.toISOString());
    return Promise.resolve();
  }
}

describe('withPartitionedSchemas', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('makes the partitions from the day the suite began, though its server starts after midnight (issue 660)', async () => {
    // Arrange
    const maintenance = new Maintenance();
    const services = {
      rawConnection: { query: () => Promise.resolve([]) },
      maintain: maintenance.maintain.bind(maintenance),
    };
    const server = {
      init: (): Promise<void> => {
        vi.setSystemTime('2026-12-24T00:00:19Z');
        return Promise.resolve();
      },
      app: { get: (): never => services as never },
    };
    vi.setSystemTime('2026-12-23T23:59:18Z');
    withPartitionedSchemas(server, [], Maintenance);

    // Act
    await server.init();

    // Assert
    expect(maintenance.asked).toEqual(['2026-12-23T23:59:18.000Z']);
  });
});

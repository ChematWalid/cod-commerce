import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadEnv, type ServerRole } from '../../src/config/env';
import { buildDbConfig } from '../../src/config/db.config';
import { TEST_ENV } from '../support/deployed-env.fixture';

const BUYER_VALUE = '+213555000111';
const QUERY = 'SELECT 1 FROM cod_order WHERE id = $1';

/** Everything `role`'s query logger writes for a failed and a slow query with a buyer's value in it. */
function linesOf(role: ServerRole): string {
  const spies = (['error', 'warn', 'info', 'verbose', 'debug'] as const).map((level) =>
    vi.spyOn(Logger, level).mockImplementation(() => undefined),
  );
  const { logger } = buildDbConfig(loadEnv({ ...TEST_ENV, ROLE: role }), role);
  if (typeof logger !== 'object') throw new Error('The role has no query logger of its own');
  const fault = Object.assign(new Error(`invalid input syntax: "${BUYER_VALUE}"`), { code: '22P02' });
  logger.logQueryError(fault, QUERY, [BUYER_VALUE]);
  logger.logQuerySlow(900, QUERY, [BUYER_VALUE]);
  return JSON.stringify(spies.map((spy) => spy.mock.calls));
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('the query log', () => {
  it.each<ServerRole>(['api', 'worker', 'migrate'])(
    'names the statement and the error code, never a value, as %s (#593)',
    (role) => {
      // Act
      const lines = linesOf(role);

      // Assert
      expect(lines).toContain(QUERY);
      expect(lines).toContain('22P02');
      expect(lines).not.toContain(BUYER_VALUE);
    },
  );
});

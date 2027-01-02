import { expect, it } from 'vitest';
import { errorIdOf, mayRetry, ProfitApiError } from '../../dashboard/model/errors';

it('a member who asked too often reads to wait a moment, and may try again', () => {
  const refused = new ProfitApiError(429, 'rate-limited');

  expect([errorIdOf(refused), mayRetry(refused)]).toEqual(['shell.error-too-many', true]);
});

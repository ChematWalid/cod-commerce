import { AUTH_ERROR_CODES } from '@cod/shared';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createAccountFlowKit } from './account-flow-kit';
import { codeOf, PASSWORD, uniqueIp } from './register-test-kit';

const OK = 'OK';
const LOCK_WAIT = { timeout: 20_000, interval: 50 };
const FORGOT =
  'mutation ($email: String!) { requestPasswordReset(emailAddress: $email) { ... on Success { success } } }';
const CHANGE = `mutation ($current: String!, $next: String!) {
  changeAccountPassword(currentPassword: $current, newPassword: $next) { success }
}`;

const kit = createAccountFlowKit();
const { client } = kit;

beforeAll(async () => {
  await kit.start();
});

afterAll(async () => {
  await kit.server.destroy();
});

const resetLink = async (email: string, mailsSoFar: number): Promise<string> => {
  await client.graphql(FORGOT, { email }, { ip: uniqueIp() });
  return kit.tokenInMail(email, mailsSoFar + 1);
};

const reset = async (token: string, password: string): Promise<string> => {
  const response = await client.rest('/auth/reset-password', { token, password }, { ip: uniqueIp() });
  return response.ok ? OK : (((await response.json()) as { code?: string }).code ?? String(response.status));
};

const untilWaitingForALock = async (requests: number): Promise<void> => {
  await vi.waitFor(async () => {
    const waiting = await kit.sql(
      `SELECT 1 FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    expect(waiting).toHaveLength(requests);
  }, LOCK_WAIT);
};

async function whilePasswordIsHeld<T>(email: string, work: () => Promise<T>): Promise<T> {
  const holder = kit.server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
  await holder.startTransaction();
  try {
    await holder.query('SELECT 1 FROM "authentication_method" WHERE "identifier" = $1 FOR UPDATE', [email]);
    return await work();
  } finally {
    await holder.rollbackTransaction();
    await holder.release();
  }
}

describe('two requests that change one account at the same moment', () => {
  it('lets one of two reset links win and refuses the other as used', async () => {
    const { email } = await kit.owner();
    const first = await resetLink(email, 1);
    const second = await resetLink(email, 2);
    expect(first).not.toBe(second);

    const resets = await whilePasswordIsHeld(email, async () => {
      const winner = reset(first, 'synthetic-password-of-the-first');
      await untilWaitingForALock(1);
      const late = reset(second, 'synthetic-password-of-the-second');
      await untilWaitingForALock(2);
      return [winner, late];
    });

    expect(await Promise.all(resets)).toEqual([OK, AUTH_ERROR_CODES.INVALID_TOKEN]);
    expect((await client.login(email, 'synthetic-password-of-the-first', { ip: uniqueIp() })).code).toBe(OK);
  });

  it('lets a password change finish and then refuses the reset link it ended', async () => {
    const { email, session } = await kit.owner();
    const link = await resetLink(email, 1);

    const [change, late] = await whilePasswordIsHeld(email, async () => {
      const changing = client.graphql(CHANGE, { current: PASSWORD, next: 'synthetic-changed-password' }, session);
      await untilWaitingForALock(1);
      const resetting = reset(link, 'synthetic-password-of-the-reset');
      await untilWaitingForALock(2);
      return [changing, resetting] as const;
    });

    expect(codeOf(await change)).toBeUndefined();
    expect(await late).toBe(AUTH_ERROR_CODES.INVALID_TOKEN);
    expect((await client.login(email, 'synthetic-changed-password', { ip: uniqueIp() })).code).toBe(OK);
  });
});

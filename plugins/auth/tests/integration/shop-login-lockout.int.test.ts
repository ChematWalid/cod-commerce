import { RATE_LIMITED_CODE } from '@cod/plugin-rate-limit';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, uniqueIp } from './register-test-kit';
import {
  createShopThrottleKit,
  FORGOT,
  NEXT_PASSWORD,
  PAIR_LIMIT,
  RESET,
  SHOP_LOGIN,
  WRONG_PASSWORD,
} from './shop-throttle-kit';

/** A reset token of the default strategy's shape, issued long ago: its owner exists, but it is expired. */
const EXPIRED_TOKEN = `${Buffer.from('2000-01-01T00:00:00.000Z').toString('base64')}_syntheticexpired`;

const { kit, shop, customerEmail, resetTokenOf, storeResetToken } = createShopThrottleKit();

/** Locks the (email, ip) pair with failed Shop logins. */
async function lockOut(email: string, ip: string): Promise<void> {
  await Promise.all(
    Array.from({ length: PAIR_LIMIT }, () => shop(SHOP_LOGIN, { email, password: WRONG_PASSWORD }, { ip })),
  );
}

beforeAll(async () => {
  await kit.start();
});

afterAll(async () => {
  await kit.server.destroy();
});

describe('Shop login lockout (#149, D3421, D3460)', () => {
  it('a customer locked out by failed Shop logins can still reset their password and is signed in', async () => {
    // Arrange
    const email = await customerEmail();
    const ip = uniqueIp();
    await lockOut(email, ip);
    await shop(FORGOT, { e: email }, { ip: uniqueIp() });

    // Act
    const reset = await shop(RESET, { t: await resetTokenOf(email), p: NEXT_PASSWORD }, { ip });
    const login = await shop(SHOP_LOGIN, { email, password: NEXT_PASSWORD }, { ip });

    // Assert
    expect(reset.code).toBeUndefined();
    expect(reset.token).not.toBeNull();
    expect(login.token).not.toBeNull();
  });

  it('shop login is throttled per account and IP', async () => {
    // Arrange
    const email = await customerEmail();
    const ip = uniqueIp();
    const fail = () => shop(SHOP_LOGIN, { email, password: WRONG_PASSWORD }, { ip });
    await Promise.all(Array.from({ length: PAIR_LIMIT }, fail));

    // Act
    const locked = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip });
    const elsewhere = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip: uniqueIp() });

    // Assert
    expect(locked.code).toBe(RATE_LIMITED_CODE);
    expect(locked.retryAfterSeconds).toBeGreaterThan(0);
    expect(Number(locked.retryAfterHeader)).toBeGreaterThan(0);
    expect(locked.token).toBeNull();
    expect(elsewhere.token).not.toBeNull();
  });

  it('an expired reset token clears no lockout', async () => {
    // Arrange
    const email = await customerEmail();
    const ip = uniqueIp();
    await lockOut(email, ip);
    await storeResetToken(email, EXPIRED_TOKEN);

    // Act
    const reset = await shop(RESET, { t: EXPIRED_TOKEN, p: NEXT_PASSWORD }, { ip });
    const login = await shop(SHOP_LOGIN, { email, password: PASSWORD }, { ip });

    // Assert
    expect(reset.token).toBeNull();
    expect(login.code).toBe(RATE_LIMITED_CODE);
    expect(login.token).toBeNull();
  });
});

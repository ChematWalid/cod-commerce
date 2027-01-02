import { toBusinessId } from '@cod/shared';
import { expect, it } from 'vitest';
import { MemberThrottle } from '../../api/member-throttle';
import { RateLimitedError } from '../../api/rate-limited.error';
import type { RateLimiter } from '../../domain/rate-limiter';

const MEMBER = { businessId: toBusinessId('9'), userId: '4' };

function throttle(allowed: boolean) {
  const spent: string[][] = [];
  const consume = (policy: string, key: string) => {
    spent.push([policy, key]);
    return Promise.resolve({ allowed, retryAfterSeconds: 7 });
  };
  return { spent, throttle: new MemberThrottle({ consume } as unknown as RateLimiter) };
}

it('spends the budget of one member of one business', async () => {
  const { spent, throttle: budget } = throttle(true);

  await budget.spend('finance-preview-actor', MEMBER);

  expect(spent).toEqual([['finance-preview-actor', '9:4']]);
});

it('refuses past the budget with the wait, in the words of the caller when it has its own', async () => {
  const { throttle: budget } = throttle(false);
  const own = (seconds: number) => new Error(`wait ${String(seconds)}`);

  await expect(budget.spend('finance-preview-actor', MEMBER)).rejects.toMatchObject({ retryAfterSeconds: 7 });
  await expect(budget.spend('finance-preview-actor', MEMBER)).rejects.toBeInstanceOf(RateLimitedError);
  await expect(budget.spend('finance-preview-actor', MEMBER, own)).rejects.toThrow('wait 7');
});

import { RateLimiter } from '@cod/plugin-rate-limit';
import type { INestApplicationContext } from '@nestjs/common';
import { vi } from 'vitest';

export const takeEveryCall = (app: Pick<INestApplicationContext, 'get'>): void => {
  vi.spyOn(app.get(RateLimiter), 'consumeRule').mockResolvedValue({
    allowed: true,
    retryAfterSeconds: 0,
    exhausted: false,
  });
};

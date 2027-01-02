import { Injectable } from '@nestjs/common';
import { ConfigService, Logger } from '@vendure/core';
import { faultLine } from './error-class';

const LOG_CONTEXT = 'SessionCacheEvictor';

export const SESSION_EVICTION_TIMEOUT_MS = 1000;

class SessionEvictionTimeoutError extends Error {
  override readonly name = 'SessionEvictionTimeoutError';
}

/** Takes sessions out of Vendure's session cache. Never throws: one that stays behind is logged and ends with the cache's own expiry. */
@Injectable()
export class SessionCacheEvictor {
  constructor(private readonly config: ConfigService) {}

  async evict(tokens: readonly string[]): Promise<void> {
    await Promise.all(tokens.map((token) => this.evictOne(token)));
  }

  private async evictOne(token: string): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new SessionEvictionTimeoutError());
      }, SESSION_EVICTION_TIMEOUT_MS);
    });
    try {
      const { sessionCacheStrategy } = this.config.authOptions;
      await Promise.race([Promise.resolve(sessionCacheStrategy.delete(token)), timeout]);
    } catch (error: unknown) {
      Logger.error(faultLine('tenancy.session_cache.evict_failed', error), LOG_CONTEXT);
    } finally {
      clearTimeout(timer);
    }
  }
}

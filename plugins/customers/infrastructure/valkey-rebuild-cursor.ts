import { PlatformJobsPlugin, PlatformValkey } from '@cod/plugin-platform-jobs';
import { Inject, Injectable } from '@nestjs/common';
import type { RebuildCursor } from '../application/ports/customer-projection.port';
import { CUSTOMER_REBUILD_CURSOR_TTL_SECONDS, CUSTOMER_REBUILD_TASK_ID } from '../domain/constants';

/**
 * {@link RebuildCursor} in one Valkey key. A Valkey outage reads as "no place" (the rebuild starts over) and loses the
 * write: both only cost a repeat of idempotent work, never a skipped business.
 */
@Injectable()
export class ValkeyRebuildCursor implements RebuildCursor {
  constructor(@Inject(PlatformValkey) private readonly valkey: PlatformValkey) {}

  private get key(): string {
    const options = PlatformJobsPlugin.options;
    if (options === undefined) throw new Error('PlatformJobsPlugin is registered without options');
    return `${options.appEnv}:${CUSTOMER_REBUILD_TASK_ID}:cursor`;
  }

  async get(): Promise<string | undefined> {
    const value = await this.valkey.run((redis) => redis.get(this.key));
    return value ?? undefined;
  }

  async set(businessId: string | undefined): Promise<void> {
    if (businessId === undefined) {
      await this.valkey.run((redis) => redis.del(this.key));
      return;
    }
    await this.valkey.run((redis) => redis.set(this.key, businessId, 'EX', CUSTOMER_REBUILD_CURSOR_TTL_SECONDS));
  }
}

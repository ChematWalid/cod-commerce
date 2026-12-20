import { PlatformJobsPlugin, PlatformValkey } from '@cod/plugin-platform-jobs';
import { Inject, Injectable } from '@nestjs/common';
import type { RebuildCursor } from '../application/ports/customer-projection.port';
import { CUSTOMER_REBUILD_CURSOR_TTL_SECONDS, CUSTOMER_REBUILD_TASK_ID } from '../domain/constants';

/**
 * {@link RebuildCursor} in one Valkey key. An outage reads as "no place" (the rebuild starts over) and loses a save, so
 * a business already rebuilt is rebuilt again; a lost clear leaves the place for the next run, which resumes after it
 * (the businesses before it wait one more pass, D4931). No business is skipped for good.
 */
@Injectable()
export class ValkeyRebuildCursor implements RebuildCursor {
  constructor(@Inject(PlatformValkey) private readonly valkey: PlatformValkey) {}

  private get key(): string {
    const options = PlatformJobsPlugin.options;
    if (options === undefined) throw new Error('PlatformJobsPlugin is registered without options');
    return `${options.appEnv}:${CUSTOMER_REBUILD_TASK_ID}:cursor`;
  }

  /** The last finished business, or `undefined` for none or while Valkey is down. */
  async get(): Promise<string | undefined> {
    const value = await this.valkey.run((redis) => redis.get(this.key));
    return value ?? undefined;
  }

  /** Remembers `businessId`; `undefined` clears the place, even during a Valkey back-off. */
  async set(businessId: string | undefined): Promise<void> {
    if (businessId === undefined) {
      await this.valkey.runCleanup((redis) => redis.del(this.key));
      return;
    }
    await this.valkey.run((redis) => redis.set(this.key, businessId, 'EX', CUSTOMER_REBUILD_CURSOR_TTL_SECONDS));
  }
}

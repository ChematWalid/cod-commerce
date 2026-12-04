import { Inject, Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Logger } from '@vendure/core';
import { Redis } from 'ioredis';
import { REPLAY_CACHE_KEY_PART, REPLAY_CACHE_TIMEOUT_MS, REPLAY_CACHE_TTL_SECONDS } from '../domain/constants';
import type { ReplayGuardPort, ReplayRewritePort } from '../domain/ports/intake-effects.port';
import { ORDER_INTAKE_OPTIONS, type OrderIntakePluginOptions } from './plugin-options';

const LOG_CONTEXT = 'OrderIntakeReplayCache';

/**
 * {@link ReplayGuardPort} on Valkey (D3409): `{APP_ENV}:quote:used:<hash>` holds the claim reference for an hour,
 * written with `NX` after commit only. The client fails fast (no offline queue, a short command timeout), so an outage
 * costs one short wait and the claim tables answer; a fault is logged by class name, never thrown.
 */
@Injectable()
export class ValkeyReplayGuard implements ReplayGuardPort, ReplayRewritePort, OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(@Inject(ORDER_INTAKE_OPTIONS) private readonly options: OrderIntakePluginOptions) {
    this.redis = new Redis(options.redisUrl, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      commandTimeout: REPLAY_CACHE_TIMEOUT_MS,
      connectionName: 'order-intake-replay',
    });
    this.redis.on('error', (error: Error) => {
      this.report('connection', error);
    });
  }

  async peek(quoteHash: string): Promise<string | null> {
    try {
      return await this.redis.get(this.keyOf(quoteHash));
    } catch (error: unknown) {
      this.report('read', error);
      return null;
    }
  }

  async remember(quoteHash: string, ref: string): Promise<void> {
    try {
      await this.redis.set(this.keyOf(quoteHash), ref, 'EX', REPLAY_CACHE_TTL_SECONDS, 'NX');
    } catch (error: unknown) {
      this.report('write', error);
    }
  }

  async rewrite(quoteHash: string, ref: string): Promise<void> {
    try {
      await this.redis.set(this.keyOf(quoteHash), ref, 'EX', REPLAY_CACHE_TTL_SECONDS);
    } catch (error: unknown) {
      this.report('rewrite', error);
    }
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }

  private keyOf(quoteHash: string): string {
    return `${this.options.appEnv}:${REPLAY_CACHE_KEY_PART}:${quoteHash}`;
  }

  private report(operation: string, error: unknown): void {
    const kind = error instanceof Error ? error.name : typeof error;
    Logger.warn(`The replay cache ${operation} failed (${kind}); the claim tables answer`, LOG_CONTEXT);
  }
}

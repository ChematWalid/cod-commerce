import { failFastRedis, OutageLog, readyWithin } from '@cod/shared/valkey';
import type { Redis } from 'ioredis';
import type { FlagClock, FlagLogger } from '../application/ports';
import {
  FLAG_INVALIDATE_CHANNEL_SUFFIX,
  FLAG_SNAPSHOT_KEY_SUFFIX,
  FLAG_VALKEY_COMMAND_TIMEOUT_MS,
  FLAG_VALKEY_TTL_SECONDS,
} from '../domain/constants';
import type { FlagCachePort } from '../domain/ports/flag-cache.port';
import type { FlagSnapshot } from '../domain/snapshot';

/** What {@link ValkeyFlagCache} needs. */
export interface ValkeyFlagCacheOptions {
  readonly redisUrl: string;
  /** `APP_ENV`: it starts the key and the channel, so environments sharing a Valkey never read each other's flags. */
  readonly appEnv: string;
  readonly clock: FlagClock;
  readonly logger: FlagLogger;
}

/**
 * The shared snapshot (D116): the key `{APP_ENV}:flags:snapshot` with a 24 h life, and the channel
 * `{APP_ENV}:flags:invalidate` on which a committed change is announced. Two clients, because a subscribing connection
 * can run no other command. A Valkey fault never throws: reads answer `undefined`, writes `false`, and the fault is
 * logged at most every 30 s. The subscriber also announces itself after a reconnect, since notices sent while it was
 * away are lost.
 */
export class ValkeyFlagCache implements FlagCachePort {
  private readonly commands: Redis;
  private readonly subscriber: Redis;
  private readonly key: string;
  private readonly channel: string;
  private readonly listeners: (() => void)[] = [];
  private readonly outage: OutageLog;

  constructor(options: ValkeyFlagCacheOptions) {
    this.outage = new OutageLog({
      consequence: 'Valkey unavailable for feature flags, the database answers instead',
      logger: options.logger,
      now: () => options.clock.now(),
    });
    this.key = `${options.appEnv}:${FLAG_SNAPSHOT_KEY_SUFFIX}`;
    this.channel = `${options.appEnv}:${FLAG_INVALIDATE_CHANNEL_SUFFIX}`;
    this.commands = failFastRedis(options.redisUrl, {
      name: 'platform-flags',
      timeoutMs: FLAG_VALKEY_COMMAND_TIMEOUT_MS,
    });
    this.subscriber = failFastRedis(options.redisUrl, { name: 'platform-flags-subscriber' });
    for (const client of [this.commands, this.subscriber]) {
      client.on('error', (error: Error) => {
        this.outage.report(error);
      });
    }
    this.subscriber.on('message', () => {
      this.notify();
    });
    this.subscriber.on('ready', () => {
      this.join();
    });
  }

  async read(): Promise<FlagSnapshot | undefined> {
    try {
      const raw = await this.commands.get(this.key);
      return raw === null ? undefined : (JSON.parse(raw) as FlagSnapshot);
    } catch (error: unknown) {
      this.outage.report(error);
      return undefined;
    }
  }

  async write(snapshot: FlagSnapshot): Promise<boolean> {
    try {
      await this.commands.set(this.key, JSON.stringify(snapshot), 'EX', FLAG_VALKEY_TTL_SECONDS);
      return true;
    } catch (error: unknown) {
      this.outage.report(error);
      return false;
    }
  }

  async invalidate(): Promise<boolean> {
    try {
      await this.commands.del(this.key);
      await this.commands.publish(this.channel, 'invalidate');
      return true;
    } catch (error: unknown) {
      this.outage.report(error);
      return false;
    }
  }

  /** Calls `listener` for every change notice, and after each (re)connection of the subscriber. */
  subscribe(listener: () => void): void {
    this.listeners.push(listener);
  }

  /** Subscribes to the channel (again, after a reconnect) and says so, since notices sent in between are lost. */
  private join(): void {
    this.subscriber.subscribe(this.channel).then(
      () => {
        this.notify();
      },
      (error: unknown) => {
        this.outage.report(error);
      },
    );
  }

  /** Resolves when the command client is connected, or after `timeoutMs`, whichever is first. */
  async whenReady(timeoutMs: number): Promise<void> {
    await Promise.all([this.commands, this.subscriber].map((client) => readyWithin(client, timeoutMs)));
  }

  async close(): Promise<void> {
    await Promise.all(
      [this.commands, this.subscriber].map((client) =>
        client.quit().catch(() => {
          // Not connected: nothing to close gently.
          client.disconnect();
        }),
      ),
    );
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

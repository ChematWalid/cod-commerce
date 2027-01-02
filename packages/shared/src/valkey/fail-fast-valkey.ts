import type { Redis } from 'ioredis';
import { OutageLog, type OutageLogOptions } from './outage-log';
import { readyWithin } from './ready-within';

export const OUTAGE_RETRY_MS = 2000;
export const STARTUP_WAIT_MS = 1000;
export const HUNG_SOCKET_TIMEOUTS = 5;

const IOREDIS_TIMEOUT_MESSAGE = 'Command timed out';

export type FailFastValkeyOptions = OutageLogOptions;

/** Runs commands that answer `undefined` while Valkey is unavailable, and replaces a socket that stopped answering. */
export class FailFastValkey<Client extends Redis> {
  private readonly redis: Client;
  private readonly options: FailFastValkeyOptions;
  private readonly outage: OutageLog;
  private retryAtMs = 0;
  private timeoutsInARow = 0;

  constructor(redis: Client, options: FailFastValkeyOptions) {
    this.redis = redis;
    this.options = options;
    this.outage = new OutageLog(options);
    redis.on('error', (error: Error) => {
      this.outage.report(error);
    });
  }

  async run<T>(command: (redis: Client) => Promise<T>): Promise<T | undefined> {
    return this.options.now() < this.retryAtMs ? undefined : this.runDuringBackOff(command);
  }

  async runDuringBackOff<T>(command: (redis: Client) => Promise<T>): Promise<T | undefined> {
    try {
      const result = await command(this.redis);
      this.timeoutsInARow = 0;
      return result;
    } catch (error: unknown) {
      this.retryAtMs = this.options.now() + OUTAGE_RETRY_MS;
      this.outage.report(error);
      this.replaceHungSocket(error);
      return undefined;
    }
  }

  waitForStart(): Promise<void> {
    return readyWithin(this.redis, STARTUP_WAIT_MS);
  }

  async close(): Promise<void> {
    await this.redis.quit().catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : 'unknown error';
      this.options.logger.error(`Valkey connection did not close cleanly on shutdown; forcing it closed: ${reason}`);
      this.redis.disconnect();
    });
  }

  private replaceHungSocket(error: unknown): void {
    if (!(error instanceof Error) || error.message !== IOREDIS_TIMEOUT_MESSAGE) return;
    this.timeoutsInARow += 1;
    if (this.timeoutsInARow < HUNG_SOCKET_TIMEOUTS || this.redis.status !== 'ready') return;
    this.timeoutsInARow = 0;
    this.redis.disconnect(true);
  }
}

import { Redis } from 'ioredis';

export interface FailFastRedisOptions {
  readonly name: string;
  readonly timeoutMs?: number;
}

/** A client that refuses a command at once while Valkey is down, and after `timeoutMs` when Valkey does not answer. */
export function failFastRedis(url: string, { name, timeoutMs }: FailFastRedisOptions): Redis {
  return new Redis(url, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 0,
    connectionName: name,
    ...(timeoutMs === undefined ? {} : { commandTimeout: timeoutMs }),
  });
}

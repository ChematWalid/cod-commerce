export { failFastRedis, type FailFastRedisOptions } from './fail-fast-redis';
export {
  FailFastValkey,
  type FailFastValkeyOptions,
  HUNG_SOCKET_TIMEOUTS,
  OUTAGE_RETRY_MS,
  STARTUP_WAIT_MS,
} from './fail-fast-valkey';
export { OUTAGE_LOG_INTERVAL_MS, OutageLog, type OutageLogOptions, type ValkeyLogger } from './outage-log';
export { readyWithin } from './ready-within';

import { quietly } from '@cod/shared';
import { type Counter, metrics } from '@opentelemetry/api';
import { RATE_LIMIT_FAILOPEN_METRIC, RATE_LIMIT_METER_NAME } from '../domain/constants';

let failOpens: Counter | undefined;

/** Counts requests allowed with no limit because Valkey is unreachable; 0 at boot so the first outage shows. */
export function countFailOpen(count: number): void {
  quietly(() => {
    failOpens ??= metrics
      .getMeter(RATE_LIMIT_METER_NAME)
      .createCounter(RATE_LIMIT_FAILOPEN_METRIC, { description: 'Requests allowed unchecked, Valkey unreachable' });
    failOpens.add(count);
  });
}

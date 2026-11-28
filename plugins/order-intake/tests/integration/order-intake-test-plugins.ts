import { RateLimitPlugin } from '@cod/plugin-rate-limit';
import { TenancyPlugin } from '@cod/plugin-tenancy';
import { OrderIntakePlugin } from '../../order-intake.plugin';

const TEST_REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6380';

/**
 * The order intake plugin and the modules it imports, configured the way the server does: tenancy (whose guards use
 * the rate limiter) scopes the read-model tables. One snowflake worker id per test file.
 */
export const orderIntakeTestPlugins = (
  snowflakeWorkerId: number,
): [typeof RateLimitPlugin, typeof TenancyPlugin, typeof OrderIntakePlugin] => [
  RateLimitPlugin.init({ redisUrl: TEST_REDIS_URL, clientIpHeader: '' }),
  TenancyPlugin.init({ redisUrl: TEST_REDIS_URL, platformDomain: 'localhost', snowflakeWorkerId }),
  OrderIntakePlugin,
];

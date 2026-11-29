import { DefaultLogger, type VendureConfig } from '@vendure/core';
// Not in the package index; `SchedulerService` tests for exactly this class.
import { NoopSchedulerStrategy } from '@vendure/core/dist/scheduler/noop-scheduler-strategy';
import { buildAuthConfig } from './auth.config';
import { buildDbConfig } from './db.config';
import { DzdMoneyStrategy } from './dzd-money-strategy';
import type { AppEnv, ServerRole } from './env';
import { assertPooledJobQueue, buildJobQueueConfig } from './job-queue.config';
import { VENDURE_LOG_LEVELS } from './log-levels';
import { errorHandlersOf } from './observability.config';
import { buildPlugins } from './plugins.config';

/**
 * The Vendure config of one server role. It only composes the per-concern builders. The built-in health
 * checks stay empty because `PlatformHealthPlugin` serves the probes (ADR 0013).
 *
 * @throws Error when `activeQueues` is set without the pooled job queue strategy (ADR 0013 addendum).
 */
export function buildVendureConfig(env: AppEnv, role: ServerRole): VendureConfig {
  const config: VendureConfig = {
    apiOptions: {
      port: env.API_PORT,
      trustProxy: env.TRUSTED_PROXY_HOPS,
      cors: { origin: env.CORS_ORIGINS, credentials: true },
      // A GraphQL multipart upload is a "simple" request a cross-site or sibling-subdomain form can send with the
      // session cookie (#312). Apollo then requires a non-simple header (`apollo-require-preflight`, which the
      // dashboard's API client always sends, or `x-apollo-operation-name`) and answers 400 without it.
      csrfPrevention: true,
    },
    authOptions: buildAuthConfig(env),
    // Payment handlers arrive with their plugins; Vendure requires the list.
    paymentOptions: { paymentMethodHandlers: [] },
    dbConnectionOptions: buildDbConfig(env, role),
    entityOptions: { moneyStrategy: new DzdMoneyStrategy() },
    jobQueueOptions: buildJobQueueConfig(env, role),
    systemOptions: { healthChecks: [], errorHandlers: errorHandlersOf(env) },
    logger: new DefaultLogger({ level: VENDURE_LOG_LEVELS[env.LOG_LEVEL] }),
    plugins: buildPlugins(env, role),
    // `DefaultSchedulerPlugin` replaces this in its own configuration step; `buildPlugins` puts a plugin last that
    // puts it back for `migrate` (D122, audit SRV-12).
    ...(role === 'migrate' ? { schedulerOptions: { schedulerStrategy: new NoopSchedulerStrategy() } } : {}),
  };
  assertPooledJobQueue(config);
  return config;
}
